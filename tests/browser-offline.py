"""Exercise the real page and ES modules without localhost navigation.
Only SHA-256 is bridged to Python in the insecure about:blank context.
No network, Civitai access, or paid calls. The production app is unchanged.
"""
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
from pathlib import Path
from io import BytesIO
import hashlib, base64, re, json
root=Path(__file__).resolve().parents[1]
def module_url(path):
    src=path.read_text()
    src=re.sub(r"(from\s*['\"])(\./[^'\"]+)(['\"])",lambda m:m[1]+module_url(path.parent/m[2])+m[3],src)
    return 'data:text/javascript;base64,'+base64.b64encode(src.encode()).decode()
def png(kind):
    im=Image.new('RGB',(480,480),('#527685' if kind==0 else '#efbd7f' if kind==1 else '#686065'));d=ImageDraw.Draw(im)
    if kind==0:
        d.polygon([(95,135),(170,190),(190,310),(115,250)],fill='#e0ae62');d.ellipse((120,130,380,380),fill='#e0ae62');d.ellipse((215,60,365,225),fill='#e0ae62');d.ellipse((300,105,325,130),fill='#262d31');d.polygon([(350,140),(405,160),(350,180)],fill='#eeccb0')
    elif kind==1:
        for i in range(8):d.rectangle((i*60,0,i*60+27,480),fill='#4b435a')
    else:
        for i in range(8):d.rectangle((0,i*60,480,i*60+25),fill='#d9f0dd')
    b=BytesIO();im.save(b,format='PNG');return b.getvalue()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);page=browser.new_page(viewport={'width':1360,'height':1080},accept_downloads=True);page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.expose_function('testSha256',lambda data:list(hashlib.sha256(bytes(data)).digest()))
    page.evaluate("""()=>{if(!crypto.subtle)Object.defineProperty(crypto,'subtle',{value:{digest:async(_,data)=>new Uint8Array(await testSha256(Array.from(new Uint8Array(data.buffer||data,data.byteOffset||0,data.byteLength)))).buffer}})}""")
    html=(root/'index.html').read_text();html=re.sub(r'<link[^>]+href="./src/style.css"[^>]*>',lambda _: '<style>'+(root/'src/style.css').read_text()+'</style>',html);html=re.sub(r'<script type="module" src="./src/app.js"></script>','',html);page.set_content(html)
    page.evaluate('(url)=>import(url).then(()=>true)',module_url(root/'src/app.js'))
    assert page.locator('[data-stage="3"]').is_disabled()
    assert page.locator('#upload-continue').evaluate("e=>getComputedStyle(e).animationName==='none'")
    for width,height in [(1280,720),(1360,640)]:
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_timeout(220)
        box=page.locator('[data-panel="0"] [data-go="1"]').bounding_box()
        assert box['y']+box['height']<=height,(width,height,box)
    page.screenshot(path=str(root/'dataset-preflight-upload-preview.png'))
    page.set_viewport_size({'width':1360,'height':1080})

    im=png(0);files=[('01-bird.png','image/png',im),('01-bird.txt','text/plain',b'gold bird, side view, illustration'),('02-bird-copy.png','image/png',im),('02-bird-copy.txt','text/plain',b'bird'),('03-stripes.png','image/png',png(1)),('04-pattern.png','image/png',png(2)),('04-pattern.txt','text/plain',b'abstract, striped, design, ABSTRACT')]
    # Exercise the new drop target, including the data-transfer file fallback.
    page.evaluate('''files=>{const dt=new DataTransfer();for(const f of files)dt.items.add(new File([Uint8Array.from(atob(f.data),c=>c.charCodeAt(0))],f.name,{type:f.mime}));const target=document.querySelector('#upload-dropzone');target.dispatchEvent(new DragEvent('dragenter',{dataTransfer:dt,bubbles:true,cancelable:true}));if(!target.classList.contains('dragging'))throw Error('Drop highlight missing');target.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));}''',[dict(name=n,mime=m,data=base64.b64encode(b).decode()) for n,m,b in files]);page.wait_for_function("document.querySelector('#status').textContent.includes('Loaded 4 images')")
    assert not page.locator('#upload-dropzone').evaluate("e=>e.classList.contains('dragging')")
    next_button=page.locator('#upload-continue')
    assert next_button.evaluate("e=>!e.disabled&&getComputedStyle(e).animationName==='upload-continue-pulse'")
    assert next_button.evaluate("e=>getComputedStyle(e,'::before').animationName==='upload-continue-ring'")
    assert page.locator('#upload-dropzone').evaluate("e=>getComputedStyle(e).animationName==='none'")
    assert page.locator('[data-panel="0"]').evaluate("e=>getComputedStyle(e).animationName==='none'")
    # Sample both ends of the animation to verify the actual shadow changes.
    assert next_button.evaluate("e=>{const a=e.getAnimations().find(a=>a.animationName==='upload-continue-pulse');a.pause();a.currentTime=0;const start=getComputedStyle(e).boxShadow;a.currentTime=900;const peak=getComputedStyle(e).boxShadow;a.play();return start!==peak}")
    page.emulate_media(reduced_motion='reduce')
    assert next_button.evaluate("e=>getComputedStyle(e).animationName==='none'&&getComputedStyle(e).boxShadow!=='none'")
    page.emulate_media(reduced_motion='no-preference')
    assert '1\nDuplicates removed' in page.locator('#caption-audit-stats').inner_text();assert '1 repeated tag removed' in page.locator('#auto-clean-status').inner_text()
    page.locator('#trigger-word').fill('gold bird');page.locator('#trigger-word').press('Tab')
    assert '3\nMissing trigger' in page.locator('#caption-audit-stats').inner_text()
    page.locator('#audit-review').click();assert page.locator('[data-panel="2"]').is_visible();assert page.locator('#filter').input_value()=='captions';assert page.locator('.tile').count()==3
    assert not next_button.evaluate("e=>e.classList.contains('upload-ready-aura')");page.locator('[data-stage="0"]').click();assert next_button.evaluate("e=>e.classList.contains('upload-ready-aura')");page.locator('#trigger-word').fill('');page.locator('#trigger-word').press('Tab')
    assert '1\nDuplicates removed' in page.locator('#caption-audit-stats').inner_text()
    page.screenshot(path=str(root/'dataset-preflight-caption-preview.png'),full_page=True)
    page.locator('[data-stage="3"]').click();assert page.locator('#grade-plan-preview').inner_text().startswith('4 images ready for AI review');assert page.locator('#grade-repeat,#grade-limit,#grade-maxquote,#grade-reservation').count()==0
    assert page.locator('[data-stage="1"]').is_enabled() and page.locator('[data-stage="2"]').is_enabled()
    page.wait_for_timeout(250)
    assert page.locator('[data-stage="1"] .step-num').evaluate("e=>getComputedStyle(e).borderTopColor")=='rgb(176, 255, 0)'
    assert page.locator('[data-stage="2"] .step-num').evaluate("e=>getComputedStyle(e).borderTopColor")=='rgb(176, 255, 0)'
    assert page.locator('.caption-audit #caption-min').count()==1
    page.locator('[data-stat="repeated-tags"]').click();assert page.locator('#filter').input_value()=='repeated-tags';assert page.locator('.tile').count()==1;assert page.locator('.tile mark').inner_text()=='ABSTRACT'
    page.locator('[data-stat="duplicate-images"]').click();assert page.locator('.tile').count()==2
    page.locator('[data-stat="all"]').click();assert page.locator('[data-panel="0"]').is_visible();assert page.locator('[data-stat="all"]').get_attribute('aria-pressed')=='true'
    page.locator('[data-stage="3"]').click()
    page.screenshot(path=str(root/'dataset-preflight-settings-preview.png'),full_page=True)
    page.locator('[data-stage="2"]').click();page.locator('[data-filter="all"]').click()
    page.locator('[data-stage="1"]').click();assert page.locator('.dupe-group').count()>=1
    assert page.get_by_text('Group 1',exact=False).count()>=1
    # Verify overlay geometry without relying on screenshot inspection.
    frame=page.locator('.dupe-image-frame').first.bounding_box();check=page.locator('.dupe-image-frame input').first.bounding_box();info=page.locator('.dupe-image-info').first.bounding_box()
    assert check['x']>frame['x']+frame['width']/2 and check['y']<frame['y']+15
    assert abs(check['width']-26)<.1 and abs(check['height']-26)<.1
    assert page.locator('.dupe-image-frame input').first.evaluate("e=>{const s=getComputedStyle(e);return [s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft].every(v=>v==='0px')}")
    checked=page.locator('.dupe-image-frame input:checked').first
    assert checked.evaluate("e=>{const s=getComputedStyle(e,'::after');return s.position==='absolute'&&s.width==='8px'&&s.height==='14px'&&s.borderRightWidth==='3px'&&s.borderBottomWidth==='3px'}")
    assert info['x']>frame['x']+frame['width']/2 and info['y']>frame['y']+frame['height']/2
    before=page.locator('.dupe-group').first.locator('input[type=checkbox]').evaluate_all('(els)=>els.map(e=>e.checked)')
    page.locator('.dupe-preview').first.click();assert page.locator('#inspect-dialog').is_visible();assert page.locator('#inspect-position').inner_text().startswith('Duplicate 1 / 2')
    assert page.locator('#inspect-keep-label').evaluate("e=>e.parentElement.classList.contains('inspect-comparison')")
    assert page.locator('#inspect-position').evaluate("e=>e.parentElement.classList.contains('inspect-comparison')")
    enlarged_check=page.locator('#inspect-keep');assert enlarged_check.is_visible() and enlarged_check.is_checked()==before[0]
    enlarged_check.set_checked(not before[0]);assert page.locator('#inspect-dialog').is_visible()
    assert page.locator('.dupe-group').first.locator('input[type=checkbox]').nth(0).is_checked()!=before[0]
    enlarged_check.set_checked(before[0])
    page.locator('#inspect-next').click();assert page.locator('#inspect-image').get_attribute('alt')=='02-bird-copy.png'
    assert enlarged_check.is_checked()==before[1]
    enlarged_check.set_checked(not before[1]);assert page.locator('#inspect-dialog').is_visible()
    page.keyboard.press('q');assert page.locator('#inspect-image').get_attribute('alt')=='01-bird.png'
    assert enlarged_check.is_checked()==before[0]
    page.locator('#inspect-next').click();assert enlarged_check.is_checked()!=before[1]
    enlarged_check.set_checked(before[1]);page.locator('#inspect-image').click();assert not page.locator('#inspect-dialog').is_visible()
    page.locator('.dupe-preview').first.click();assert enlarged_check.is_checked()==before[0]
    page.locator('#inspect-image').focus();page.keyboard.press('Enter');assert not page.locator('#inspect-dialog').is_visible()
    page.locator('.dupe-preview').first.click();page.keyboard.press('Escape');assert not page.locator('#inspect-dialog').is_visible()
    assert page.locator('.dupe-group').first.locator('input[type=checkbox]').evaluate_all('(els)=>els.map(e=>e.checked)')==before
    page.locator('[data-stage="1"]').click();page.locator('.dupe-item img').first.click(button='right',force=True);assert page.locator('#image-menu').is_visible();page.keyboard.press('Escape');assert not page.locator('#image-menu').is_visible()
    # Both bulk buttons apply identical current choices without requiring native dialogs; undo is atomic.
    bulk=page.locator('[data-dupe-bulk]');assert bulk.count()==2
    top_continue=page.locator('#dupe-continue-top')
    assert top_continue.is_hidden()
    assert page.locator('#dupe-success').is_hidden()
    assert bulk.first.inner_text()=='Remove all selected images (1)'
    group=page.locator('.dupe-group').first;checks=group.locator('input[type=checkbox]')
    checks.nth(0).check();assert 'Leave at least one' in page.locator('#dupe-bulk-count').inner_text()
    bulk.first.click();assert 'No changes applied' in page.locator('#workflow-status').inner_text()
    checks.nth(0).uncheck();checks.nth(1).uncheck();assert bulk.first.is_disabled();checks.nth(1).check()
    page.locator('[data-stage="0"]').click();page.locator('[data-stage="1"]').click();assert checks.evaluate_all('(els)=>els.map(e=>e.checked)')==before
    page.evaluate("()=>{window.savedConfirm=window.confirm;window.confirm=()=>false}") # emulates sandbox-suppressed confirm
    bulk.last.click();assert page.locator('.dupe-item').count()==1;assert '01-bird.png' in group.inner_text();assert 'resolved' in group.inner_text();assert checks.first.is_disabled();assert bulk.last.is_disabled();assert page.locator('#dupe-undo').is_visible();assert page.locator('[data-dupe-undo]').last.is_visible()
    assert top_continue.is_visible() and top_continue.is_enabled()
    assert page.locator('#dupe-success-title').inner_text()=='ALL DUPLICATES RESOLVED.'
    assert page.locator('#dupe-success').is_visible()
    page.locator('[data-dupe-undo]').last.click();assert checks.count()==2
    assert top_continue.is_hidden()
    assert page.locator('#dupe-success').is_hidden()
    bulk.first.click();assert page.locator('.dupe-item').count()==1;assert '01-bird.png' in group.inner_text()
    page.evaluate("()=>{window.confirm=window.savedConfirm}")
    page.locator('#dupe-undo').click();assert checks.nth(1).is_enabled();assert bulk.first.is_enabled()
    # Pointer just outside an ordinary button gives a partial gradient; hover gives full border.
    ordinary=page.locator('#dupe-scan');ordinary.scroll_into_view_if_needed();rect=ordinary.bounding_box()
    page.mouse.move(rect['x']+rect['width']/2,rect['y']-45);page.wait_for_timeout(250)
    assert ordinary.evaluate("b=>b.classList.contains('proximity-border') && Number(b.style.getPropertyValue('--near-alpha'))>0 && Number(b.style.getPropertyValue('--near-alpha'))<1")
    assert 'radial-gradient' in ordinary.evaluate("b=>getComputedStyle(b,'::after').backgroundImage")
    ordinary.hover();page.wait_for_timeout(250);assert ordinary.evaluate("b=>getComputedStyle(b,'::after').opacity")=='1'
    assert ordinary.evaluate("b=>getComputedStyle(b,'::after').backgroundImage")=='none'
    page.mouse.move(1,1);page.wait_for_timeout(250);assert ordinary.evaluate("b=>getComputedStyle(b,'::after').opacity")=='0'
    bulk.first.scroll_into_view_if_needed();page.screenshot(path=str(root/'dataset-preflight-duplicates-0.9.5.png'),full_page=True)
    page.locator('.dupe-group').first.get_by_role('button',name='Remove selected images',exact=True).click();assert group.locator('.dupe-item').count()==1;assert '01-bird.png' in group.inner_text();assert group.get_by_role('button',name='↶ Undo').is_visible()
    # A stale explicit removal filter must not leak into normal review after duplicate cleanup.
    page.evaluate("()=>document.querySelector('#filter').value='poor'")
    top_continue.click();assert page.locator('[data-panel="2"]').is_visible();assert page.locator('.tile.poor').count()==0
    page.wait_for_function("window.scrollY===0 && document.documentElement.scrollTop===0")
    assert page.locator('#filter').input_value()=='all'
    # Resolved duplicates clear the badge and duplicate filter; unrelated caption issues survive.
    page.locator('[data-filter="all"]').click()
    assert page.locator('.tile .duplicate-label').count()==0
    assert 'No basic flags' in page.locator('.tile[data-id="1"]').inner_text()
    assert page.locator('.tile[data-id="2"]').count()==0
    assert page.locator('.tile').count()==3
    assert page.locator('#filter option[value=duplicates]').get_attribute('hidden') is not None
    page.locator('[data-stat="duplicate-images"]').click();assert page.locator('.tile').count()==1;assert page.locator('.tile .removed-duplicate-label').inner_text()=='Removed duplicate';assert 'Short caption' in page.locator('.tile[data-id="2"]').inner_text()
    page.locator('[data-stat="poor"]').click();assert page.locator('.tile.poor').count()==1
    page.locator('[data-filter="all"]').click()
    page.locator('#undo-review').click();page.locator('#filter').select_option('duplicates');assert page.locator('.tile').count()==2
    assert page.locator('.tile .duplicate-label').all_text_contents()==['Duplicate','Duplicate']
    assert page.locator('.tile .duplicate-label').first.evaluate('e=>getComputedStyle(e).color')==page.locator('.stat b').first.evaluate('e=>getComputedStyle(e).color')
    assert page.locator('.tile .duplicate-label').first.is_visible()
    page.locator('[data-view="quick"]').click();assert page.locator('#quick-info .duplicate-label').inner_text()=='Duplicate'
    # A decision in duplicate-filtered Quick Review resolves the pair and clears the queue.
    page.locator('#quick-frame [data-quick="poor"]').click(force=True);assert page.locator('#quick-frame [data-quick="poor"] strong').inner_text()=='CONFIRM';page.locator('#quick-frame [data-quick="poor"]').click(force=True);assert page.locator('#quick-empty').is_visible()
    page.locator('#viewer-undo').click();assert page.locator('#quick-info .duplicate-label').is_visible()
    page.locator('#inspect-close').click();page.locator('[data-stage="1"]').click()
    page.locator('[data-dupe-bulk]').first.click();page.locator('[data-stage="2"]').click();page.locator('[data-filter="all"]').click()
    assert page.locator('.tile .duplicate-label').count()==0
    tile=page.locator('.tile').filter(has_text='01-bird.png');tile.locator('.glass-keep').click();assert tile.locator('.glass-keep').get_attribute('aria-pressed')=='true'
    page.locator('[data-filter="captions"]').click();assert page.locator('.tile').count()==1
    assert page.locator('[data-stage="3"]').is_enabled()
    # Secondary AI navigation preserves local decisions and requires separate consent.
    skip_ai=page.locator('#skip-to-ai')
    assert skip_ai.is_visible() and skip_ai.is_enabled()
    before_skip=page.locator('#stats .stat b').all_text_contents()
    skip_ai.click()
    assert page.locator('[data-panel="3"]').is_visible()
    assert skip_ai.is_hidden()
    assert page.locator('#ai-review-gate').is_visible()
    assert not page.locator('#grade-consent').is_checked()
    assert page.locator('#grade-prepare').is_disabled()
    assert page.locator('#stats .stat b').all_text_contents()==before_skip
    page.locator('[data-stage="2"]').click()
    assert skip_ai.is_visible()
    # Jump forward and back through the numbered circles without approving spend.
    page.locator('[data-stage="4"] .step-num').click();assert page.locator('[data-panel="4"]').is_visible()
    assert page.locator('[data-stage="4"]').get_attribute('aria-current')=='step'
    page.locator('[data-stage="3"] .step-num').click();assert page.locator('[data-panel="3"]').is_visible()
    assert page.locator('#ai-review-gate').is_visible();assert page.locator('#grade-prepare').is_disabled()
    assert page.locator('#ai-review-gate').evaluate("el=>el.classList.contains('needs-attention')")
    assert page.locator('#ai-consent-step').evaluate("el=>el.classList.contains('needs-attention')")
    page.locator('#ai-review-confirm').check();assert page.locator('#ai-review-gate').is_visible()
    assert page.locator('#ai-review-confirm').is_checked()
    assert not page.locator('#ai-review-gate').evaluate("el=>el.classList.contains('needs-attention')")
    assert page.locator('#review-confirm').is_checked()
    page.locator('#ai-review-confirm').uncheck()
    assert page.locator('#ai-review-gate').is_visible()
    assert page.locator('#ai-review-gate').evaluate("el=>el.classList.contains('needs-attention')")
    assert not page.locator('#review-confirm').is_checked()
    assert page.locator('#grade-prepare').is_disabled()
    page.locator('#ai-review-confirm').check()
    assert page.locator('#review-confirm').is_checked()
    page.locator('#grade-consent').check();assert not page.locator('#ai-consent-step').evaluate("el=>el.classList.contains('needs-attention')")
    assert 'Open this app inside Civitai' in page.locator('#grade-readiness').inner_text();assert page.locator('#grade-prepare').is_disabled()
    page.locator('#grade-consent').uncheck()
    page.locator('[data-stage="2"]').click();page.locator('#review-confirm').uncheck();page.locator('[data-stage="3"]').click()
    assert page.locator('#ai-review-gate').is_visible()
    assert page.locator('#ai-filter-label').is_hidden()
    assert page.locator('#grade-model-preset').input_value()=='google/gemini-3.1-flash-lite'
    page.locator('input[name=model-choice][value="openai/gpt-4o"]').check()
    assert page.locator('#grade-models').input_value()=='openai/gpt-4o'
    assert page.locator('#grade-model-preset option').count()==26
    assert page.locator('#grade-model-preset option[value="custom"]').count()==0
    assert page.locator('#grade-models').get_attribute('type')=='hidden'
    assert page.locator('.model-card').count()==26
    model_box=page.locator('.model-selector').bounding_box();caption_box=page.locator('#caption-permissions').bounding_box()
    assert caption_box['x']>=model_box['x']+model_box['width']-1,(model_box,caption_box)
    assert abs(caption_box['y']-model_box['y'])<30,(model_box,caption_box)
    assert page.locator('.cost-low').count()==9
    assert page.locator('.cost-medium').count()==8
    assert page.locator('.cost-high').count()==9
    for model in ["google/gemini-3.1-flash-lite","google/gemini-3.5-flash","google/gemini-3.5-flash-lite","google/gemini-3.8-flash","x-ai/grok-4.1-fast","x-ai/grok-4.20","x-ai/grok-4.5","x-ai/grok-4.6","x-ai/grok-4.7","qwen/qwen3-vl-32b-instruct","qwen/qwen3.8-flash","qwen/qwen3.8-omni-flash","qwen/qwen3.8-27b","qwen/qwen4-max","openai/gpt-4o","openai/gpt-4.1-mini","openai/gpt-6-luna","openai/gpt-6.2-sol","openai/gpt-6.2-astra","anthropic/claude-haiku-4.5","anthropic/claude-haiku-5.5","anthropic/claude-sonnet-4.6","anthropic/claude-sonnet-5.5","anthropic/claude-opus-5.5","mistralai/mistral-small-3.2-24b-instruct","mistralai/mistral-small-2603"]:
        page.locator('input[name=model-choice][value="'+model+'"]').check()
        assert page.locator('#grade-models').input_value()==model
    page.locator('#grade-nsfw').check()
    assert page.locator('#grade-model-preset option:disabled').count()==26
    assert page.locator('#grade-prepare').is_disabled()
    assert page.locator('#mature-model-note').is_visible()
    assert page.locator('#model-cards input:disabled').count()==26
    page.locator('#grade-nsfw').uncheck()
    assert page.locator('#grade-model-preset option:disabled').count()==0
    assert page.locator('#grade-model-preset').input_value()=='mistralai/mistral-small-2603'
    page.locator('input[name=model-choice][value="x-ai/grok-4.1-fast"]').check()
    assert page.locator('#caption-permissions input[type=radio]').count()==3
    page.locator('input[name=caption-permission][value=edit]').check();assert page.locator('#grade-caption-mode').input_value()=='edit'
    page.locator('input[name=caption-permission][value=image-only]').check();assert page.locator('#grade-caption-mode').input_value()=='image-only'
    page.locator('input[name=caption-permission][value=compare]').check();assert page.locator('#grade-caption-mode').input_value()=='compare'
    page.locator('[data-stage="0"] .step-num').click();assert page.locator('[data-panel="0"]').is_visible()
    page.locator('[data-stage="2"] .step-num').click();assert page.locator('[data-panel="2"]').is_visible()
    page.locator('[data-filter="all"]').click()
    assert page.locator('.tile.protected').count()==1
    assert int(page.locator('.stat').filter(has_text='AI eligible').locator('b').inner_text())==page.locator('.tile:not(.protected):not(.poor)').count()
    assert page.locator('[data-panel="2"] h2').inner_text()=='WHAT MAKES THE CUT.'
    assert page.locator('.pipeline .complete').count()<4 # visiting a stage is not completing it
    page.locator('#thumb-size').select_option('large');assert page.locator('#rows').get_attribute('data-size')=='large'
    page.locator('#thumb-size').select_option('standard')
    third=page.locator('.tile').filter(has_text='03-stripes.png');third.focus();page.keyboard.press('p');assert third.locator('.glass-poor strong').inner_text()=='CONFIRM'
    assert third.evaluate('(n)=>n===document.activeElement')
    page.keyboard.press('Escape');assert third.locator('.glass-poor strong').inner_text()=='REMOVE'
    page.keyboard.press('Delete');assert third.count()==1
    page.keyboard.press('Delete');assert third.count()==0
    page.locator('[data-stat="poor"]').click()
    assert third.locator('.decision-status').inner_text()=='REMOVED'
    third.get_by_role('button',name='Restore image').click()
    page.locator('[data-filter="all"]').click();third.focus()
    assert third.locator('.decision-status').count()==0
    page.keyboard.press('Enter');assert page.locator('#inspect-dialog').is_visible();page.wait_for_function("document.querySelector('#quick-image').naturalWidth===480");page.keyboard.press('Escape');assert not page.locator('#inspect-dialog').is_visible()
    page.locator('.tile').filter(has_text='01-bird.png').focus();page.keyboard.press('e');assert page.locator('.tile').filter(has_text='03-stripes.png').evaluate('(n)=>n===document.activeElement')
    page.screenshot(path=str(root/'dataset-preflight-review-preview.png'),full_page=True)
    page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path=str(root/'dataset-preflight-mobile-preview.png'),full_page=True);page.set_viewport_size({'width':1360,'height':1080})
    # Shared review state, quick overlays, waterfall selection and menu.
    page.locator('[data-view="quick"]').click();assert page.locator('#inspect-dialog.review-viewer').is_visible();assert page.locator('#quick-frame').is_visible()
    assert 'S / Backspace / ↓ Skip' in page.locator('#view-hint').inner_text()
    assert 'Inspect' not in page.locator('#view-hint').inner_text()
    assert page.locator('#quick-inspect,[data-quick-inspect],#quick-restart,[data-view="waterfall"]').count()==0
    centered="()=>{const r=document.querySelector('#quick-frame').getBoundingClientRect();return Math.abs(r.top+r.height/2-innerHeight/2)<3}"
    assert page.locator('#inspect-dialog.review-viewer').is_visible()
    page.evaluate("window.scrollTo(0,0)")
    assert page.locator('#inspect-dialog.review-viewer').is_visible()
    page.locator('.rail-image[data-image-id="3"]').click()
    assert page.locator('#inspect-dialog.review-viewer').is_visible()
    assert page.locator('#quick-image').get_attribute('alt')=='03-stripes.png'
    page.locator('.rail-image[data-image-id="1"]').click()
    assert page.locator('#inspect-dialog.review-viewer').is_visible()
    page.wait_for_function("document.querySelector('#quick-image').naturalWidth===480")
    assert page.locator('#quick-image').get_attribute('alt')=='01-bird.png'
    assert page.locator('.rail-image[data-image-id="2"]').count()==0
    # Stale rail selection must not override the active image.
    page.locator('.rail-image[data-image-id="3"]').click(modifiers=['Control'])
    page.keyboard.press('Control+Delete')
    assert page.locator('#quick-image').get_attribute('alt')=='01-bird.png'
    assert page.locator('#inspect-remove [data-remove-text]').inner_text()=='CONFIRM'
    page.keyboard.press('Control+Delete')
    assert page.locator('#quick-image').get_attribute('alt')=='03-stripes.png'
    assert page.locator('.rail-image[data-image-id="1"]').count()==0
    assert page.locator('.rail-image[data-image-id="3"]').get_attribute('data-review-state')=='untouched'
    page.keyboard.press('Control+z')
    page.keyboard.press('w');assert page.locator('#inspect-dialog.review-viewer').is_visible()
    assert page.locator('#quick-image').get_attribute('alt')=='01-bird.png'
    page.locator('#inspect-close').click() if page.locator('#inspect-dialog.review-viewer').is_visible() else None
    assert page.locator('.tile[data-id="1"] .decision-status').inner_text()=='KEEP'
    if page.locator('#selection-clear').is_visible(): page.locator('#selection-clear').click()
    before=page.locator('.tile').evaluate_all("els=>els.map(el=>el.dataset.reviewState)")
    page.locator('[data-view="quick"]').focus()
    page.keyboard.press('Delete')
    assert page.locator('.tile').evaluate_all("els=>els.map(el=>el.dataset.reviewState)")==before
    page.locator('[data-view="quick"]').click()
    assert page.locator('#quick-image').get_attribute('alt')=='01-bird.png'
    frame=page.locator('#quick-frame');frame.scroll_into_view_if_needed();bounds=frame.bounding_box();left=frame.locator('[data-quick="poor"]');right=frame.locator('[data-quick="keep"]');bottom=frame.locator('[data-quick="auto"]')
    assert abs(left.bounding_box()['height']/bounds['height']-.75)<.01
    assert abs(right.bounding_box()['height']/bounds['height']-.75)<.01
    assert abs(left.bounding_box()['width']/bounds['width']-.4)<.01
    assert abs(right.bounding_box()['width']/bounds['width']-.4)<.01
    assert abs(bottom.bounding_box()['height']/bounds['height']-.25)<.01
    assert frame.evaluate("el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.left+r.width*.1,r.top+r.height*.9).closest('button')?.dataset.quick==='auto'}")
    page.mouse.move(bounds['x']+bounds['width']*.8,bounds['y']+bounds['height']*.4);page.wait_for_timeout(300)
    assert right.evaluate("el=>Number(getComputedStyle(el).opacity)>.95")
    page.screenshot(path=str(root/'dataset-preflight-quick-preview.png'),full_page=True)
    # Explicit single-image changes work even when browser confirmation is unavailable.
    page.evaluate('()=>{window.savedConfirm=window.confirm;window.confirm=()=>false}');page.keyboard.press('ArrowLeft');page.keyboard.press('ArrowLeft');assert page.locator('#quick-image').get_attribute('alt')=='03-stripes.png'
    assert page.locator('.rail-image[data-image-id="1"]').count()==0
    page.keyboard.press('Control+z');assert page.locator('#quick-image').get_attribute('alt')=='01-bird.png'
    assert page.locator('.rail-image[data-image-id="1"]').get_attribute('data-review-state')=='keep'
    page.evaluate('()=>{window.confirm=window.savedConfirm}')
    page.keyboard.press('d');assert page.locator('#quick-image').get_attribute('alt')=='03-stripes.png'
    assert page.locator('.rail-image[data-image-id="1"]').get_attribute('data-review-state')=='untouched'
    page.keyboard.press('Control+z')
    page.keyboard.press('s');page.keyboard.press('Control+z')
    page.keyboard.press('e');assert page.locator('#quick-image').get_attribute('alt')=='03-stripes.png'
    page.keyboard.press('Backspace');assert page.locator('#quick-image').get_attribute('alt')=='04-pattern.png'
    page.keyboard.press('Control+z');assert page.locator('#quick-image').get_attribute('alt')=='03-stripes.png'
    page.keyboard.press('ArrowDown');page.keyboard.press('ArrowDown');assert page.locator('#quick-empty').is_visible()
    page.locator('#quick-continue').click()
    assert not page.locator('#inspect-dialog').is_visible()
    assert page.locator('[data-panel="3"]').is_visible()
    assert page.locator('[data-stage="3"]').get_attribute('aria-current')=='step'
    assert page.locator('#grade-prepare').is_disabled()
    page.locator('[data-stage="2"]').click()
    assert page.locator('#rows').is_visible()
    assert page.locator('#rows').evaluate("el=>el.classList.contains('waterfall')")
    page.locator('#selection-clear').click() if page.locator('#selection-clear').is_visible() else None
    assert page.locator('#selected-actions').is_hidden()
    assert 'D Keep' in page.locator('#view-hint').inner_text() and 'Backspace / S Clear mark' in page.locator('#view-hint').inner_text()
    page.locator('.tile[data-id="3"] img').click()
    assert page.locator('#inspect-dialog.review-viewer').is_visible()
    assert page.locator('#quick-image').get_attribute('alt')=='03-stripes.png'
    page.wait_for_function("document.querySelector('#quick-image').naturalWidth===480")
    assert page.locator('#duplicate-view').is_hidden()
    page.locator('#inspect-close').click();assert not page.locator('#inspect-dialog').is_visible()
    assert page.locator('#selected-actions').is_hidden()
    page.locator('.tile[data-id="3"] img').click(modifiers=['Control'])
    page.locator('.tile[data-id="4"] img').click(modifiers=['Control']);assert page.locator('.tile.picked').count()==2
    assert not page.locator('#inspect-dialog').is_visible()
    assert page.locator('#selected-actions').is_visible()
    assert page.locator('#selection-count').inner_text()=='2 selected'
    before=page.locator('.tile').evaluate_all("els=>els.map(el=>el.dataset.reviewState)")
    page.evaluate("()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',ctrlKey:true,repeat:true,bubbles:true,cancelable:true}))")
    assert page.locator('.tile').evaluate_all("els=>els.map(el=>el.dataset.reviewState)")==before
    page.locator('#remove-selected').click()
    assert page.locator('#remove-selected').inner_text()=='CONFIRM (2)'
    page.wait_for_function("!document.querySelector('#remove-selected').classList.contains('remove-confirm')", timeout=4500)
    assert page.locator('#remove-selected').inner_text()!='CONFIRM (2)'
    assert page.locator('.tile[data-id="3"],.tile[data-id="4"]').count()==2
    page.locator('#remove-selected').click()
    assert page.locator('#remove-selected').inner_text()=='CONFIRM (2)'
    page.locator('#remove-selected').click()
    assert page.locator('.tile[data-id="3"],.tile[data-id="4"]').count()==0
    assert page.locator('#selected-actions').is_hidden()
    page.keyboard.press('Control+z')
    page.locator('.tile[data-id="3"] img').click(modifiers=['Control'])
    page.locator('.tile[data-id="4"] img').click(modifiers=['Control'])
    page.keyboard.press('Delete');page.keyboard.press('Delete');assert page.locator('.tile[data-id="3"],.tile[data-id="4"]').count()==0
    page.keyboard.press('Control+z')
    if page.locator('#selection-clear').is_visible(): page.locator('#selection-clear').click()
    page.locator('.tile[data-id="3"] img').click(modifiers=['Control']);assert page.locator('.tile.picked').count()==1
    page.locator('.tile[data-id="4"] img').click(modifiers=['Shift']);assert page.locator('.tile.picked').count()==2
    assert not page.locator('#inspect-dialog').is_visible()
    page.locator('.tile[data-id="3"]').click(button='right');assert page.locator('#image-menu').is_visible()
    assert page.locator('.menu-title').text_content()=='2 images selected'
    page.locator('#image-menu').get_by_role('menuitem',name='Remove from dataset').click();assert page.locator('#remove-selected').inner_text()=='CONFIRM (2)';page.locator('#remove-selected').click();assert page.locator('.tile[data-id="3"],.tile[data-id="4"]').count()==0
    page.locator('#undo-review').click();assert page.locator('.tile[data-id="3"].poor').count()==0;assert page.locator('.tile[data-id="4"].poor').count()==0
    page.locator('.tile[data-id="3"] img').click()
    page.keyboard.press('d');assert not page.locator('#inspect-dialog').is_visible()
    assert page.locator('.tile[data-id="3"].protected').count()==1
    page.keyboard.press('Control+z');assert page.locator('.tile[data-id="3"].protected').count()==0
    page.screenshot(path=str(root/'dataset-preflight-waterfall-preview.png'),full_page=True)
    page.locator('[data-stage="1"]').click();assert page.locator('.dupe-item').count()==1
    page.locator('[data-stage="2"]').click();page.locator('.tile[data-id="1"] .glass-inspect').click();assert page.locator('#inspect-dialog').is_visible();page.locator('#quick-image').click(button='right');assert page.locator('#image-menu').is_visible();page.keyboard.press('Escape');assert page.locator('#inspect-dialog').is_visible();page.keyboard.press('Escape');assert not page.locator('#inspect-dialog').is_visible()
    page.locator('#review-confirm').check();page.locator('[data-stage="3"]').click();assert page.locator('#grade-prepare').is_disabled()
    page.locator('[data-go="4"]').click()
    page.wait_for_function("window.scrollY===0 && document.documentElement.scrollTop===0")
    assert page.locator('#pipeline').is_visible()
    assert page.locator('#final-count').inner_text().startswith('1 proposed / 4 imported');assert page.locator('#rows').is_visible();assert page.locator('#rows').is_visible();assert page.locator('#final-grid').evaluate("el=>Boolean(el.compareDocumentPosition(document.querySelector('.zip-panel')) & Node.DOCUMENT_POSITION_FOLLOWING)")
    page.locator('#mode').select_option('random');page.locator('#percent').fill('0');page.locator('#select').click();assert page.locator('#final-count').inner_text().startswith('1 proposed / 4 imported');assert page.locator('.tile.selected').filter(has_text='01-bird.png').count()==1
    # Test review-mode overlays and download a real archive from the app.
    assert page.locator('#overlay-mode').count()==0;assert page.locator('[data-view=gallery]').count()==0;page.locator('#inspect-close').click() if page.locator('#inspect-dialog.review-viewer').is_visible() else None
    # Results are read-only even if AI was skipped. No invented scores or editing controls.
    assert page.locator('#shared-grid.results-gallery').is_visible()
    assert not page.locator('[data-view="quick"]').is_visible()
    assert not page.locator('.review-launch-row').is_visible()
    assert page.locator('#rows .glass-action').count()==0
    assert page.locator('#rows .decision-bar').count()==0
    assert page.locator('#rows .image-score-empty').count()==page.locator('#rows .tile-glass-frame').count()
    tile=page.locator('.tile[data-id="3"]')
    tile.focus();page.keyboard.press('d');assert tile.get_attribute('data-review-state')=='untouched'
    tile.locator('.inspect-trigger').click()
    assert page.locator('#inspect-dialog.results-viewer').is_visible()
    assert not page.locator('#inspect-actions').is_visible()
    assert page.locator('#quick-frame .glass-action:visible').count()==0
    assert page.locator('#quick-frame .image-score-empty').count()==1
    page.keyboard.press('d');assert page.locator('#quick-frame').get_attribute('data-review-state')=='untouched'
    page.locator('#inspect-close').click()
    # Manual editing remains available at the earlier review stage.
    page.locator('[data-stage="2"]').click()
    assert page.locator('.tile[data-id="3"] .glass-keep').count()==1
    page.locator('.tile[data-id="3"] .glass-keep').click(force=True)
    assert page.locator('.tile[data-id="3"].protected').count()==1
    page.locator('#undo-review').click();assert page.locator('.tile[data-id="3"].protected').count()==0
    page.locator('[data-stage="4"]').click()
    with page.expect_download() as dl:
        page.locator('#zip-all').click()
    import zipfile
    with zipfile.ZipFile(dl.value.path()) as z:
        assert z.testzip() is None
        assert len([n for n in z.namelist() if n.endswith('.png')])==4
        assert z.read('Keep/01-bird.png')==im
        assert z.read('Keep/01-bird.txt')==b'gold bird, side view, illustration'
        assert z.read('Unselected/04-pattern.txt')==b'abstract, striped, design'
        report=json.loads(z.read('Reports/preflight-report.json'));assert len(report['items'])==4
        assert {x['category'] for x in report['items']}=={'Keep','Removed','Unselected'}
    # Two distinct exact-match groups; both bulk buttons must remove only checked copies
    # even when native confirm always returns false (as in a sandbox without allow-modals).
    page.locator('[data-stage="0"]').click()
    page.once('dialog',lambda d:d.accept())
    page.locator('#files').set_input_files([dict(name=n,mimeType='image/png',buffer=png(k)) for n,k in [('a.png',0),('b.png',0),('c.png',1),('d.png',1)]])
    page.wait_for_function("document.querySelector('#status').textContent.includes('Loaded 4 images')")
    page.locator('[data-stage="1"]').click()
    assert page.locator('.dupe-group').count()==2
    assert page.locator('.dupe-item').count()==4
    page.evaluate("()=>{window.confirm=()=>false}")
    for index in [0,1]:
        bulk=page.locator('[data-dupe-bulk]').nth(index)
        assert bulk.inner_text()=='Remove all selected images (2)'
        bulk.click()
        assert page.locator('.dupe-group').count()==2
        assert page.locator('.dupe-item').count()==2
        assert page.locator('.dupe-preview img').evaluate_all('(els)=>els.map(e=>e.alt)')==['a.png','c.png']
        assert page.locator('.stat').filter(has_text='Removed').locator('b').inner_text()=='2'
        page.locator('[data-dupe-undo]').nth(0 if index==0 else page.locator('[data-dupe-undo]').count()-1).click()
        assert page.locator('.dupe-item').count()==4
        assert page.locator('.stat').filter(has_text='Removed').locator('b').inner_text()=='0'
    # Bulk actions respect the current filter and preserve protected/removed images.
    page.locator('[data-stage="2"]').click();page.locator('[data-filter="all"]').click()
    assert page.locator('.tile .glass-inspect').count()==4
    tile=page.locator('.tile[data-id="1"]');frame=tile.locator('.tile-glass-frame').bounding_box();top=tile.locator('.glass-inspect').bounding_box()
    assert abs(top['height']/frame['height']-.25)<.015
    assert tile.get_attribute('data-review-state')=='untouched'
    tile.locator('.glass-inspect').click();assert page.locator('#inspect-actions').is_visible()
    page.locator('#inspect-skip').click();assert tile.get_attribute('data-review-state')=='untouched'
    assert tile.locator('.decision-status').count()==0
    assert tile.locator('.glass-action').count()==3
    tile.locator('.glass-keep').click();assert tile.evaluate("e=>e.classList.contains('protected')")
    tile.locator('.glass-keep').click();assert tile.get_attribute('data-review-state')=='untouched'
    tile.locator('.glass-poor').click();assert tile.locator('.glass-poor strong').inner_text()=='CONFIRM'
    tile.locator('.glass-poor').click();assert tile.count()==0
    page.locator('[data-stat="poor"]').click()
    assert tile.locator('.decision-status').inner_text()=='REMOVED'
    tile.get_by_role('button',name='Restore image').click()
    page.locator('[data-filter="all"]').click()
    tile.locator('.glass-keep').click();assert tile.get_attribute('data-review-state')=='keep'
    second=page.locator('.tile[data-id="2"]')
    second.locator('.glass-poor').click()
    second.locator('.glass-poor').click();assert second.count()==0
    assert page.locator('#keep-all,#remove-all,#clear-all-marks').count()==0
    tile.click(button='right')
    page.locator('#image-menu').get_by_role('menuitem',name='Clear all marks').click()
    assert tile.get_attribute('data-review-state')=='untouched'
    assert second.count()==0
    page.locator('#undo-review').click()
    assert tile.get_attribute('data-review-state')=='keep'
    assert second.count()==0
    # Extreme aspect ratios must never clip an action label or its arrow.
    page.locator('[data-stage="0"]').click()
    page.evaluate("()=>{window.confirm=()=>true}")
    extreme=[]
    for i,(w,h) in enumerate([(1200,30),(30,1200),(480,480),(640,480),(480,640)]):
        im=Image.new('RGB',(w,h),(30+i*40,80,120))
        buf=BytesIO();im.save(buf,format='PNG')
        extreme.append(dict(name=f'ratio-{i}.png',mimeType='image/png',buffer=buf.getvalue()))
    page.locator('#files').set_input_files(extreme)
    page.wait_for_function("document.querySelector('#status').textContent.includes('Loaded 5 images')")
    page.locator('[data-stage="2"]').click()
    page.locator('#inspect-close').click() if page.locator('#inspect-dialog.review-viewer').is_visible() else None
    assert page.locator('.tile').count()==5
    geometry="""els=>els.flatMap(b=>{const r=b.getBoundingClientRect();return [...b.children].flatMap(c=>{const q=c.getBoundingClientRect();return q.left<r.left-1||q.right>r.right+1||q.top<r.top-1||q.bottom>r.bottom+1?[b.className+': '+c.textContent]:[]})})"""
    for width,height in [(1360,1080),(390,844),(320,640)]:
        page.set_viewport_size({'width':width,'height':height})
        for size in page.locator('#thumb-size option').evaluate_all('els=>els.map(e=>e.value)'):
            page.locator('#thumb-size').select_option(size)
            for img in page.locator('.tile img').all():
                img.scroll_into_view_if_needed()
                img.evaluate('e=>e.decode()')
            actions=page.locator('.tile .glass-action')
            assert actions.count()==15
            assert not actions.evaluate_all(geometry),(width,height,size,actions.evaluate_all(geometry))
        page.locator('[data-view="quick"]').click()
        viewer=page.locator('#inspect-dialog.review-viewer')
        assert viewer.is_visible()
        rect=viewer.bounding_box()
        fraction=.8 if width>760 and height>620 else .96
        assert abs(rect['width']-width*fraction)<2 and abs(rect['height']-height*fraction)<2,(width,height,rect)
        assert abs(rect['x']+rect['width']/2-width/2)<2 and abs(rect['y']+rect['height']/2-height/2)<2
        assert viewer.evaluate("e=>getComputedStyle(e,'::backdrop').backdropFilter.includes('blur')")
        assert viewer.evaluate("e=>parseFloat(getComputedStyle(e).borderRadius)>0")
        for i in range(1,6):
            page.locator(f'.rail-image[data-image-id="{i}"]').click()
            page.locator('#quick-image').evaluate('e=>e.decode()')
            actions=page.locator('#quick-frame .glass-action')
            assert actions.count()==3
            assert not actions.evaluate_all(geometry),(width,height,i,actions.evaluate_all(geometry))
        page.locator('#inspect-close').click() if page.locator('#inspect-dialog.review-viewer').is_visible() else None
    assert not errors,errors
    browser.close()
print('PASS: offline Chromium actual UI; import, auto duplicate scan, manual Poor, protected Keep, missing/short captions, review gate, no standalone paid calls, final subset protection; keyboard decisions, original-resolution inspect dialog, thumbnail sizing, mobile overflow and step headlines; quick review overlay geometry, keyboard advance, protection confirmation, undo, waterfall multi-selection, shared context menu across duplicate, waterfall and inspection views; enlarged duplicate click-to-close and synchronized checkbox, keyboard navigation and retention choice round trip.')
