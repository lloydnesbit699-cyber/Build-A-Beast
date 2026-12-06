from pathlib import Path
root=Path(__file__).resolve().parent
shell=(root/'src/shell.html').read_text()
engine=(root/'src/engine/app.js').read_text()
plugin=(root/'src/plugins/map-editor.js').read_text()
app=engine.replace('  tick();', plugin+'  tick();', 1)
assets=(root/'src/library/assets.json').read_text()
library=(root/'src/library/library.htmlfrag').read_text().replace('{{ASSETS_JSON}}', assets)
out=shell.replace('{{APP_JS}}', app).replace('{{LIBRARY}}', library).replace('{{THREE_B64}}', (root/'src/vendor/three-bundle.b64').read_text())
dist=root/'dist/Build-A-Beast.html'
dist.parent.mkdir(parents=True, exist_ok=True)
dist.write_text(out)
print(dist, dist.stat().st_size)
