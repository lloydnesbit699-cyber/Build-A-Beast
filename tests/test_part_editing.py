from playwright.sync_api import sync_playwright
import base64, json, pathlib, re, tempfile

ROOT = pathlib.Path.home() / "workspace/build-a-beast-modular"
PAGE = ROOT / "dist/Build-A-Beast.html"
OUT = ROOT / "tests/output"
OUT.mkdir(parents=True, exist_ok=True)

# Two triangles sharing an edge, with the shared corners duplicated
# in the file so Repair has a real crack to weld.
OFF = """OFF
6 2 0
-1 -1 0
1 -1 0
1 1 0
-1 -1 0
1 1 0
-1 1 0
3 0 1 2
3 3 4 5
"""

def objects(page):
    txt = page.locator('#counts').inner_text()
    return int(re.match(r'(\d+)', txt).group(1))

def sel_name(page):
    return page.locator('#sel-name').inner_text()

def sel_count(page):
    return page.locator('#sel-count').inner_text()

def err_text(page):
    loc = page.locator('#err')
    return loc.inner_text()[:120] if loc.is_visible() else ''

with tempfile.TemporaryDirectory() as td:
    fixture = pathlib.Path(td) / 'wing.off'
    fixture.write_text(OFF)
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path='/home/hatch/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome', args=['--no-sandbox'])
        page = b.new_page(viewport={'width':1280,'height':800})
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(PAGE.as_uri()); page.wait_for_timeout(2500)
        assert 'Build-A-Beast' in page.title(), page.title()

        page.set_input_files('#file-load', str(fixture)); page.wait_for_timeout(1200)
        assert 'wing' in sel_name(page), sel_name(page)
        assert objects(page) == 1

        page.click('#sphere-selected'); page.wait_for_timeout(400)
        for cid in ['sel-repair', 'sel-smooth']:
            page.click('#' + cid); page.wait_for_timeout(500)
            assert 'Nothing' not in err_text(page), (cid, err_text(page))
            print(cid, 'ok', sel_name(page))

        page.click('#sel-symmetrize'); page.wait_for_timeout(500)
        assert 'symmetrized' in sel_name(page), sel_name(page)
        print('symmetrize ok', sel_name(page))

        page.click('#btn-undo'); page.wait_for_timeout(400)
        # Undo clears the selection, so the tray name is stale; the
        # counts line is the honest state (imported part back).
        assert '1 mannequins' in page.locator('#counts').inner_text(), page.locator('#counts').inner_text()
        page.click('#btn-redo'); page.wait_for_timeout(400)
        assert '1 strokes' in page.locator('#counts').inner_text(), page.locator('#counts').inner_text()
        print('symmetrize undo/redo ok')

        # Save proves edited geometry persists in the scene file.
        with page.expect_download() as dl:
            page.evaluate("document.getElementById('btn-save').click()")
        saved = pathlib.Path(td) / 'scene.json'
        dl.value.save_as(str(saved))
        data = json.loads(saved.read_text())
        items = data.get('items') or data.get('objects') or []
        assert items, data.keys()
        assert any(i.get('editedGeo') for i in items), items[0].keys()
        sym = [i for i in items if i.get('editedGeo')][0]
        assert len(sym.get('cutChildren') or []) >= 2, 'symmetrized part should carry both sides'
        print('save editedGeo ok')

        # Crossing pen lines connect into one part.
        page.evaluate("document.querySelector('[data-tool=\"pen\"]').click()")
        page.wait_for_timeout(300)
        before = objects(page)
        page.evaluate("""() => {
          const el = document.querySelector('#canvas-wrap canvas');
          const r = el.getBoundingClientRect();
          function ev(type, x, y){ return new PointerEvent(type, {clientX:x, clientY:y, pointerId:7, pointerType:'mouse', button:0, buttons: type==='pointerup'?0:1, bubbles:true}); }
          function stroke(x0,y0,x1,y1){
            el.dispatchEvent(ev('pointerdown', x0, y0));
            for (let i=1;i<=8;i++) el.dispatchEvent(ev('pointermove', x0+(x1-x0)*i/8, y0+(y1-y0)*i/8));
            el.dispatchEvent(ev('pointerup', x1, y1));
          }
          const cx = r.left + r.width*0.5, cy = r.top + r.height*0.55;
          stroke(cx-140, cy-40, cx+140, cy+40);
          stroke(cx-140, cy+40, cx+140, cy-40);
        }""")
        page.wait_for_timeout(800)
        assert objects(page) == before + 1, (before, objects(page), page.locator('#counts').inner_text())
        assert 'Pen stroke' in sel_name(page), sel_name(page)
        print('crossing lines connected ok', page.locator('#counts').inner_text())
        page.screenshot(path=str(OUT / 'cross-connected.png'))

        # Separate lines, spread one away, then move it back into touch.
        page.click('#sphere-selected'); page.wait_for_timeout(400)
        page.click('#sel-separate-lines'); page.wait_for_timeout(600)
        assert objects(page) == before + 2, (before, objects(page))
        assert '2 parts selected' in sel_count(page), sel_count(page)
        print('separate lines ok')

        page.evaluate("document.querySelector('[data-tool=\"orbit\"]').click()")
        page.wait_for_timeout(300)
        box = page.locator('#canvas-wrap canvas').bounding_box()
        cx = box['x'] + box['width'] * 0.5; cy = box['y'] + box['height'] * 0.55
        def pointer(kind, x, y):
            page.evaluate("""([kind,x,y]) => {
              const el = document.querySelector('#canvas-wrap canvas');
              el.dispatchEvent(new PointerEvent(kind, {clientX:x, clientY:y, pointerId:9, pointerType:'mouse', button:0, buttons: kind==='pointerup'?0:1, bubbles:true}));
            }""", [kind, x, y])
        def tap(x, y):
            pointer('pointerdown', x, y); page.wait_for_timeout(120); pointer('pointerup', x, y); page.wait_for_timeout(300)
        def drag(x0, y0, x1, y1):
            pointer('pointerdown', x0, y0); page.wait_for_timeout(120)
            for i in range(1, 7):
                pointer('pointermove', x0 + (x1-x0)*i/6, y0 + (y1-y0)*i/6); page.wait_for_timeout(60)
            pointer('pointerup', x1, y1); page.wait_for_timeout(500)

        tap(cx-140, cy-40)
        assert '1 part selected' in sel_count(page), sel_count(page)
        page.evaluate("document.querySelector('[data-tool=\"move\"]').click()")
        page.wait_for_timeout(300)
        drag(cx-140, cy-40, cx-230, cy-130)
        assert objects(page) == before + 2, (before, objects(page), 'spread should stay separate')
        print('spread apart ok')
        page.screenshot(path=str(OUT / 'lines-spread.png'))

        drag(cx-230, cy-130, cx-140, cy-40)
        assert objects(page) == before + 1, (before, objects(page), 'touch should reconnect')
        print('move back into touch reconnects ok')
        page.screenshot(path=str(OUT / 'lines-reconnected.png'))

        real_errs = [e for e in errs if 'setPointerCapture' not in e]
        assert not real_errs, real_errs[:3]
        print('ALL PASS')
        b.close()
