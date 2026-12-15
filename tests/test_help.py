from playwright.sync_api import sync_playwright
import pathlib
ROOT = pathlib.Path.home() / "workspace/build-a-beast-modular"
PAGE = ROOT / "dist/Build-A-Beast.html"
OUT = ROOT / "tests/output"; OUT.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/home/hatch/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome', args=['--no-sandbox'])
    page = b.new_page(viewport={'width':1280,'height':800})
    errs=[]; page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(PAGE.as_uri()); page.wait_for_timeout(2500)
    assert 'Build-A-Beast' in page.title(), page.title()
    # Tools cluster no longer carries the long paragraphs
    page.click('[data-tray="tray-tools"]'); page.wait_for_timeout(500)
    tools_text = page.locator('#tray-tools').inner_text()
    assert 'Cut 3D works on shapes' not in tools_text, tools_text[:200]
    assert 'Getting around:' not in tools_text
    print('tools paragraphs removed ok')
    page.screenshot(path=str(OUT/'tools-no-paragraphs.png'))
    # Help sphere carries the explanations in one locale
    page.click('[data-tray="tray-help"]'); page.wait_for_timeout(600)
    help_text = page.locator('#tray-help').inner_text().lower()
    for needle in ['repair part', 'files you can import', '.glb / .gltf', '.xyz / .pts / .pcd', 'the .bab format', 'beast.json', "what's new", 'separate lines']:
        assert needle in help_text, needle
    print('help content ok')
    page.screenshot(path=str(OUT/'help-sphere.png'))
    # Hints toggle
    page.click('#btn-hints'); page.wait_for_timeout(400)
    assert page.locator('#btn-hints').get_attribute('aria-pressed') == 'true'
    assert page.locator('#hint-bubble').is_visible(), 'hint bubble should show'
    print('hints on:', page.locator('#hint-bubble').inner_text()[:80])
    page.click('#btn-hints'); page.wait_for_timeout(300)
    assert not page.locator('#hint-bubble').is_visible()
    print('hints toggle ok')
    # Tour
    page.click('#btn-tour'); page.wait_for_timeout(500)
    assert page.locator('#tour-box').is_visible()
    first = page.locator('#tour-text').inner_text()
    assert 'Tour 1 of' in first, first
    page.click('#tour-next'); page.wait_for_timeout(400)
    second = page.locator('#tour-text').inner_text()
    assert 'Tour 2 of' in second, second
    page.click('#tour-done'); page.wait_for_timeout(300)
    assert not page.locator('#tour-box').is_visible()
    print('tour ok')
    page.screenshot(path=str(OUT/'tour-done.png'))
    real=[e for e in errs if 'setPointerCapture' not in e]
    assert not real, real[:3]
    print('ALL PASS')
    b.close()
