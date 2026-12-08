"""Real CPU browser smoke and review UX checks, using only synthetic images."""
from playwright.sync_api import sync_playwright
from PIL import Image
from io import BytesIO
from pathlib import Path
import hashlib, json, os, subprocess, urllib.request, time
root=Path(__file__).resolve().parents[1]
port=5189
url=f"http://127.0.0.1:{port}"
server=subprocess.Popen(["node","serve.mjs"],cwd=root,env={**os.environ,"APP_ROOT":str(root/"dist"),"PORT":str(port)})
try:
    for _ in range(50):
        try:
            urllib.request.urlopen(url,timeout=1).close();break
        except Exception:time.sleep(.1)
    else:raise RuntimeError("Local app server unavailable")
    with sync_playwright() as p:
        browser=p.chromium.launch(args=["--no-sandbox"], executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
        page=browser.new_page(viewport={"width":1440,"height":1000},accept_downloads=True)
        page.set_default_timeout(120000)
        errors=[];external=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("request",lambda r:external.append(r.url) if r.url.startswith(("http://","https://")) and not r.url.startswith(url+"/") else None)
        page.on("dialog",lambda d:d.accept())
        page.goto(url)
        files=[];records=[]
        for i,color in enumerate([(36,72,120),(160,80,60),(55,110,70)]):
            b=BytesIO();Image.new("RGB",(320,320),color).save(b,format="PNG");im=b.getvalue();name=f"synthetic-{i}"
            caption=f"pattern {i}".encode()
            files.extend([{"name":name+".png","mimeType":"image/png","buffer":im},{"name":name+".txt","mimeType":"text/plain","buffer":caption}])
            records.append({"image":name+".png","sha256":hashlib.sha256(im).hexdigest(),"caption_sha256":hashlib.sha256(caption).hexdigest(),"group":1+i//2,"status":["green","yellow","red"][i],"reason":"Synthetic UI test","mean_vs_sham":.001-i*.001,"manual_keep":False})
        page.locator("#files").set_input_files(files)
        page.wait_for_function("document.querySelector('#status').textContent.includes('Loaded 3 images')")
        page.locator('[data-stage="3"]').click()
        assert page.locator("#la-public").is_visible()
        assert not page.locator("#probe-start").is_visible()
        assert page.locator("#la-start").is_disabled()
        assert page.locator("#la-start").inner_text() == "Start Scan"
        assert not page.locator("#la-method").is_visible()
        page.locator("#la-research summary").click()
        page.locator("#la-use-research").check()
        page.locator("#la-device").select_option("cpu")
        page.locator("#la-method").select_option("influence")
        assert page.locator("#la-conditioning").is_visible()
        assert "8 frozen evaluations" in page.locator("#la-mode-description").inner_text()
        page.locator("#la-mode").select_option("deep")
        assert "16 frozen evaluations" in page.locator("#la-mode-description").inner_text()
        page.locator("#la-mode").select_option("quick")
        page.locator("#la-method").select_option("training")
        assert not page.locator("#la-conditioning").is_visible()
        assert page.locator("#la-test-device").count()==0
        # Exercise the real internal device diagnostic without adding a public action.
        page.locator("#la-refresh").click()
        page.wait_for_function("!document.querySelector('#la-download').disabled")
        page.locator("#la-download").click()
        page.wait_for_function("document.querySelector('#la-status').textContent.includes('verified and cached') || document.querySelector('#la-status').dataset.tone==='error'",timeout=360000)
        assert "verified and cached" in page.locator("#la-status").inner_text()
        run_device="""async () => {
          const {getManifest}=await import('/src/local-analysis-assets.js');
          const {runLocalWorker}=await import('/src/aurora100-runner.js');
          const signal=new AbortController().signal;
          return runLocalWorker({manifest:await getManifest(signal),rows:[],device:'cpu',mode:'quick',task:'device-test',signal});
        }"""
        result=page.evaluate(run_device)
        assert result["backend"]=="cpu" and "passed reference check" in result["backend_detail"],result
        assert result["self_test"]["relative_rms"] and all(v<=.01 for v in result["self_test"]["relative_rms"].values())
        assert isinstance(result["adapter_after"],(float,int))
        assert {"block12","gradient","null_velocity","null_features","null_block12"} <= set(result["self_test"]["relative_rms"])
        print("Real browser CPU device test:",result,flush=True)
        requests=[];page.on("request",lambda r:requests.append(r.url))
        again=page.evaluate(run_device)
        assert again["backend"]=="cpu"
        assert not any("aurora100-probe/" in u and ".onnx" in u for u in requests),requests
        # Full real WASM frozen worker run, local synthetic inputs, no external data.
        frozen=page.evaluate("""async () => {
          const {getManifest}=await import('/src/local-analysis-assets.js');
          const {runLocalWorker}=await import('/src/aurora100-runner.js');
          const signal=new AbortController().signal,rows=[];
          const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
          const digest=async b=>hex(await crypto.subtle.digest('SHA-256',b));
          for(let i=0;i<10;i++){
            const c=new OffscreenCanvas(256,256),g=c.getContext('2d');
            g.fillStyle='rgb('+20*i+',100,140)';g.fillRect(0,0,256,256);
            g.fillStyle='#ffffff';g.fillRect(20+i*5,25,60,80);
            const file=await c.convertToBlob({type:'image/png'}),caption='geometric pattern';
            rows.push({path:'synthetic-'+i+'.png',imageHash:await digest(await file.arrayBuffer()),captionHash:await digest(new TextEncoder().encode(caption)),caption,decision:i===0?'keep':'auto',file});
          }
          return runLocalWorker({manifest:await getManifest(signal),rows,device:'cpu',mode:'quick',task:'frozen-influence',conditioning:'null',signal});
        }""")
        assert frozen["complete"] and frozen["method"]=="frozen-influence-v1" and len(frozen["records"])==10
        assert frozen["calls"]=={"encode":10,"text":0,"denoiser":80,"optimizer":0},frozen["calls"]
        assert all(r["sha256"] not in bank for r in frozen["records"] for bank in r["reference_images"])
        assert frozen["records"][0]["manual_keep"]
        print("PASS: real WASM frozen influence worker; 80 denoiser calls, zero updates",flush=True)
        report={"schema":"preflight-local-analysis-v1","complete":True,"model":"synthetic UI fixture","records":records}
        page.locator("#la-import").set_input_files({"name":"evidence.json","mimeType":"application/json","buffer":json.dumps(report).encode()})
        page.wait_for_function("!document.querySelector('#la-view').disabled")
        page.locator("#la-view").click()
        assert page.locator("#la-gallery article").count()==3
        page.locator("#la-color").select_option("red")
        assert page.locator("#la-gallery article").count()==1
        page.locator("#la-reset-filters").click()
        page.locator("#la-group").select_option("1")
        assert page.locator("#la-gallery article").count()==2
        page.locator("#la-reset-filters").click()
        page.locator("#la-search").fill("synthetic-2")
        assert page.locator("#la-gallery article").count()==1
        page.locator("#la-gallery button[aria-label^='Keep']").click()
        assert "protected" in page.locator("#la-gallery article").inner_text()
        assert page.locator("#la-gallery button[aria-label^='Remove']").is_disabled()
        with page.expect_download() as d:page.locator("#la-export").click()
        evidence=json.loads(Path(d.value.path()).read_text())
        assert len(evidence["records"])==3
        assert sum(r["decision"]=="keep" for r in evidence["review_decisions"])==1
        page.locator('[data-stage="3"]').click()
        page.locator("#la-use-research").uncheck()
        page.locator("#la-research summary").click()
        scan_files=[]
        for i in range(10):
            img=Image.new("RGB",(320,320),(36+i*17,72,120))
            img.paste((240,230,220),(20+i*5,20,100+i*5,150))
            b=BytesIO();img.save(b,format="PNG")
            scan_files.extend([{"name":f"scan-{i}.png","mimeType":"image/png","buffer":b.getvalue()},
                               {"name":f"scan-{i}.txt","mimeType":"text/plain","buffer":b"geometric pattern"}])
        page.locator("#files").set_input_files(scan_files)
        page.wait_for_function("document.querySelector('#status').textContent.includes('Loaded 10 images')")
        page.locator('[data-stage="3"]').click()
        assert page.locator("#la-start").inner_text()=="Start Scan"
        page.locator("#la-start").click()
        page.wait_for_function("document.querySelector('#la-status').textContent.startsWith('Analysis complete') || document.querySelector('#la-status').dataset.tone==='error'",timeout=240000)
        assert page.locator("#la-status").inner_text().startswith("Analysis complete"),page.locator("#la-status").inner_text()
        page.locator("#la-view").click()
        assert page.locator("#la-gallery article").count()==10
        with page.expect_download() as d:page.locator("#la-export").click()
        scan=json.loads(Path(d.value.path()).read_text())
        assert scan["method"]=="frozen-influence-adaptive-v1" and scan["calls"]["optimizer"]==0
        assert scan["calls"]["denoiser"]==80 and scan["backend"] in {"cpu","gpu"}
        assert all(r["decision"]=="auto" for r in scan["review_decisions"])
        print("PASS: automatic Start Scan, "+scan["backend"]+", 80 denoiser calls, zero updates, evidence export.",flush=True)
        page.locator('[data-stage="3"]').click()
        page.locator("#la-research summary").click()
        page.locator("#la-clear").click()
        page.wait_for_function("document.querySelector('#la-status').textContent.includes('cache cleared')")
        assert not external,external
        assert not errors,errors
        browser.close()
        print("PASS: real browser CPU backend, cache reuse, gallery filters, manual protection, JSON export, cache clear; no external HTTP requests.",flush=True)
finally:
    server.terminate()
    try:server.wait(timeout=10)
    except subprocess.TimeoutExpired:server.kill()
