"""Import a Build-A-Beast .bab package into Blender.

Usage: run inside Blender's Scripting workspace, or:
  blender --background --python blender_bab_import.py -- path/to/beast.bab
"""
import json
import sys
import tempfile
import zipfile
from pathlib import Path

import bpy


def import_bab(path: str) -> None:
    with zipfile.ZipFile(path) as zf:
        names = zf.namelist()
        if "beast.glb" not in names:
            raise ValueError(f"{path} is not a Build-A-Beast .bab package")
        sheet = json.loads(zf.read("beast.json")) if "beast.json" in names else {}
        with tempfile.TemporaryDirectory() as tmp:
            glb = Path(tmp) / "beast.glb"
            glb.write_bytes(zf.read("beast.glb"))
            bpy.ops.import_scene.gltf(filepath=str(glb))
    for obj in bpy.context.selected_objects:
        obj["bab_name"] = sheet.get("name", "")
        obj["bab_format"] = sheet.get("format", "build-a-beast")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    if not argv:
        raise SystemExit("usage: blender_bab_import.py -- beast.bab")
    import_bab(argv[0])
