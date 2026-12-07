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
        browser=p.chromium.launch(args=["--no-sandbox"])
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
        page.locator("#la-device").select_option("cpu")
        page.locator("#la-test-device").click()
        page.wait_for_function("document.querySelector('#la-status').dataset.tone==='success' || document.querySelector('#la-status').dataset.tone==='error'",timeout=360000)
        status=page.locator("#la-status").inner_text()
        assert "adapter update passed" in status,status
        print("Real browser CPU device test:",status,flush=True)
        assert "WASM CPU session passed" in page.locator("#la-diagnostics").text_content()
        # A second test must reuse cache instead of requesting model graph bytes.
        requests=[];page.on("request",lambda r:requests.append(r.url))
        page.locator("#la-test-device").click()
        page.wait_for_function("document.querySelector('#la-status').dataset.tone==='success' || document.querySelector('#la-status').dataset.tone==='error'",timeout=360000)
        assert "adapter update passed" in page.locator("#la-status").inner_text()
        assert not any("aurora100-probe/" in u and ".onnx" in u for u in requests),requests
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
