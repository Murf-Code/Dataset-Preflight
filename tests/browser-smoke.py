from playwright.sync_api import sync_playwright
from PIL import Image
from io import BytesIO
import json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
# Intercept the app's local URL to test actual modules without external network.
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(accept_downloads=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def route(r):
        rel=r.request.url.removeprefix('http://localhost:5173/').split('?')[0] or 'index.html'
        f=root/rel
        if f.is_file(): r.fulfill(path=str(f),content_type={'.html':'text/html','.js':'text/javascript','.css':'text/css'}.get(f.suffix,'application/octet-stream'))
        else: r.abort()
    page.route('http://localhost:5173/**',route)
    page.goto('http://localhost:5173/')
    b=BytesIO();Image.new('RGB',(320,320),(40,80,120)).save(b,format='PNG');im=b.getvalue()
    page.locator('#files').set_input_files([{'name':'a.png','mimeType':'image/png','buffer':im},{'name':'a.txt','mimeType':'text/plain','buffer':b'fox'},{'name':'b.png','mimeType':'image/png','buffer':im}])
    page.wait_for_function("document.querySelector('#status').textContent.includes('Loaded 2 images')")
    assert page.locator('.tile').count()==2
    assert page.get_by_text('Exact duplicate bytes',exact=False).count()==2
    with page.expect_download() as dl:page.locator('#manifest').click()
    m=json.loads(Path(dl.value.path()).read_text())
    assert m['items'][0]['caption']=='fox'
    bundle={'schema':'preflight-ratings-v1','source':'synthetic test only','items':[dict(id=x['id'],imageHash=x['imageHash'],captionHash=x['captionHash'],rating=i) for i,x in enumerate(m['items'])]}
    page.locator('#ratings').set_input_files({'name':'ratings.json','mimeType':'application/json','buffer':json.dumps(bundle).encode()})
    page.wait_for_function("document.querySelector('#engine').textContent.includes('synthetic test only')")
    page.locator('#mode').select_option('rating');page.locator('#percent').fill('50');page.locator('#select').click()
    assert page.locator('.tile.selected').count()==1
    with page.expect_download() as dl:page.locator('#export').click()
    report=json.loads(Path(dl.value.path()).read_text());assert sum(i['proposed'] for i in report['items'])==1
    assert not errors,errors
    browser.close()
print('PASS: Chromium file import, duplicate flags, manifest download, hash-matched ratings import, Gaussian selection and review JSON export.')
