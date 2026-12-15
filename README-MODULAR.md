# Build-A-Beast modular source

Modules:
- `src/shell.html` — page shell with build placeholders
- `src/vendor/three-bundle.b64` — bundled Three.js/addons payload
- `src/engine/app.js` — editor engine (scene, tools, save/load)
- `src/plugins/map-editor.js` — light map editor plugin (terrain, water, trees, rocks, layer select)
- `src/library/assets.json` — embedded core library assets (112)
- `src/library/library.htmlfrag` — library panel template
- `src/exporters/` — Godot and live-site exporter contracts (stage 1)

Build: `python3 build.py` writes `dist/Build-A-Beast.html` (single-file portable build).
Large-edit rules: edit modules, never the dist file; keep assets in `assets.json`; keep plugins self-contained; exporters consume scene JSON + GLB.
