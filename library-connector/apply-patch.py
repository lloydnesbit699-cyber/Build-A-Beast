#!/usr/bin/env python3
"""Apply the BAB Library Connector patch to a Build-A-Beast.html copy.

Idempotent. Two insertions, both marker-guarded:
1. Import/save hooks right after window.babAddUserAsset (same scope as
   importModelBuffer / placeImported / exportGLB / selected).
2. The connector panel script before </body>.

Usage: apply-patch.py <Build-A-Beast.html> [output.html]
Without output, patches in place (caller backs up first).
"""
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
MARKER = "BAB-LIBRARY-CONNECTOR"

HOOKS = """
  // BAB-LIBRARY-CONNECTOR hooks (2026-12-12): library server panel loads
  // models through the same import path as the file picker, and saves the
  // selected part back to the Harley library as .glb.
  window.__babImportFromLibrary = function(buf, fileName, mtlText){
    return importModelBuffer(buf, fileName, bufToB64(buf), mtlText || null)
      .then(function(g){ if (g) placeImported(g); return g; });
  };
  window.__babExportSelectedForLibrary = function(){
    var obj = selected;
    if (!obj) return Promise.resolve(null);
    var name = (obj.userData && obj.userData.name) || 'Mesh';
    return exportGLB([obj], safeFileName(name), false, true).then(function(buf){
      if (!buf) return null;
      return { buf: buf, fileName: safeFileName(name).replace(/\.glb$/i, '') + '.glb' };
    });
  };
"""

ANCHOR = """  window.babAddUserAsset = function(blob, fileName){
    return blob.arrayBuffer().then(function(buf){
      return importModelBuffer(buf, fileName, bufToB64(buf), null);
    }).then(function(g){ if (g) placeImported(g); return !!g; });
  };"""


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    src = pathlib.Path(sys.argv[1])
    dst = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else src
    html = src.read_text(encoding="utf-8", errors="replace")
    if MARKER in html:
        print(f"{src}: connector patch already present, nothing to do")
        if dst != src:
            dst.write_text(html, encoding="utf-8")
        return 0
    if ANCHOR not in html:
        print("ERROR: babAddUserAsset anchor not found — BAB structure changed; "
              "re-check hooks before patching. Nothing written.")
        return 1
    if "</body>" not in html:
        print("ERROR: no </body> found. Nothing written.")
        return 1
    panel = (HERE / "bab-library-panel.js").read_text(encoding="utf-8")
    html = html.replace(ANCHOR, ANCHOR + HOOKS, 1)
    html = html.replace(
        "</body>",
        "<script>\n/* BAB-LIBRARY-CONNECTOR panel */\n" + panel + "\n</script>\n</body>",
        1,
    )
    dst.write_text(html, encoding="utf-8")
    print(f"patched -> {dst} ({dst.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
