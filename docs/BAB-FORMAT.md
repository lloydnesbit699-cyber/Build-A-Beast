# .bab — Build-A-Beast package format

A `.bab` file is Build-A-Beast's own export. It is a plain ZIP archive
(stored entries, no compression tricks) with two files inside:

- `beast.glb` — the beast as a standard binary glTF model. Any 3D tool
  that imports glTF (Blender, Godot, Unity, Unreal, three.js) can open
  this directly: unzip the `.bab` (or rename it to `.zip`) and import
  `beast.glb`.
- `beast.json` — the build sheet: format name and version, beast name,
  export time, and per-part records (name, kind, color, position,
  rotation, scale, locomotion settings, tattoo count). Build-A-Beast
  reads this back on import; other tools may use it as metadata.

MIME type: `application/vnd.crumbsvault.bab+zip`.

Build-A-Beast imports `.bab` through Load / Import, alongside .glb and
the other model formats. A reference Blender importer lives at
`tools/blender_bab_import.py`.
