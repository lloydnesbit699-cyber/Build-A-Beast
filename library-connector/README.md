# BAB Library Connector

Built 2026-12-12 at Lloyd's tap ("Build the library connector next"),
plus his same-evening additions: River Quest connected through it,
save-to-library through the connector, and Kae'Vora's island importable.

## What it is

- `bab-library-server.mjs` — dependency-free Node server on Harley,
  port 8791. Serves Build-A-Beast at `/`, a catalog at `/api/catalog`,
  model bytes at `/api/file`, and accepts saves at `POST /api/save`.
  Binds all interfaces so Lloyd's phone can reach it over Tailscale;
  it is only reachable on his LAN/tailnet. Nothing is hosted publicly
  and raw assets never leave his machines.
- Catalog sources:
  - `Build-A-Beast\keeper-haul` — the first-20 keeper packs. Models
    inside pack ZIPs are listed individually and served straight out
    of the ZIP (no unpacking). License badge per item in plain words
    (CC0 mostly; Rocketbox MIT, Mannequiny CC-BY, Khronos per-model,
    Quaternius Fantasy Races/Bestiary QAL, NASA public domain).
  - River Quest assets (`briermergedlive\...\living-river-merged\assets`),
    labeled **River Quest**.
  - `kaevora\kaevora-island.glb` — Kae'Vora island baked from the
    procedural terrain (see below), labeled **Kae'Vora Island**.
  - `keeper-haul\my-library` — models Lloyd saves from BAB through
    the connector, labeled **My Library**.
- FBX/Blend/3DS/USDZ are listed under "Needs export" with a plain
  explanation — BAB has no loader for them; export .glb from Blender.
  The server only ever serves model/image extensions (never .pem,
  .js, .json, etc.), and paths are confined to the library roots.
- `bab-library-panel.js` + `apply-patch.py` — the BAB-side panel.
  It lives inside the existing Library panel (bottom-left corner),
  adds no new overlay, search + pack filter + Models/Pictures/Needs
  export chips, tap-to-load through BAB's existing import path, and a
  "Save selected part to Harley Library" button (exports the selected
  part as .glb to `my-library`). Patch is idempotent and refuses to
  apply if BAB's structure changed.

## Kae'Vora island bake — fidelity, plainly

The island is procedural terrain, not a mesh file. `export-kaevora-island.mjs`
re-runs the exact height + zone-color math from the kae-vora-full-scale
build and bakes terrain + river ribbon to GLB with vertex colors
(170 segments vs the build's 280, so BAB autosave can hold it).
Not baked: trees/scatter, grass tufts, sea, sky. Exported in map
units; BAB auto-scales imported parts, so in BAB the island lands as
a tabletop island part he can Bigificate, not a full walkable world.

## Rig transfer (2026-12-13, Lloyd's tap)

- `rig-transfer/` — forked creature rig-transfer engine (MIT, attribution
  in `rig-transfer/LICENSE` + `FORK-README.md`) with a minimal bundled
  runtime. Server endpoint `POST /api/rig-transfer`: pick a rigged .glb
  source from the library and an unrigged .glb target (library item or the
  part selected in BAB, sent as raw .glb body); transfer runs server-side
  on Harley, result is verified (bones + JOINTS/WEIGHTS present) and saved
  to `keeper-haul\my-library` as "<target> rigged.glb", then the panel
  loads it into the scene. One transfer at a time; plain-words errors;
  source without a skeleton is refused plainly.
- Panel UI lives inside the existing Library panel (icon sphere + pick
  chips, no new rail/tray/pill CSS) and states the honest limit: works
  best when both creatures share a similar build and pose.
- Undo: restore the backed-up `bab-library-server.mjs` /
  `bab-library-panel.js` / `Build-A-Beast.html` in
  `Build-A-Beast\backups\` (dated 20261213-prerig) and restart the
  BABLibraryConnectorStart task; delete `library-connector\rig-transfer\`.

## Use

- Harley: double-click **BAB Library** on the Desktop. It starts the
  server if needed and opens BAB. Open the Library (bottom-left);
  "Harley Library" is at the bottom of the panel.
- Phone: with Tailscale connected on the phone, open
  `http://100.93.79.39:8791/` — same BAB, same library. If the
  Tailscale app asks him to sign in, that tap is his.
- Save: pick a part in BAB, open Library, tap
  "Save selected part to Harley Library". It appears under
  My Library next time, on Harley and phone both.

## Sequencing note (2026-12-12)

The server + catalog + island bake deploy independently. The BAB
panel patch must be applied to the newest live BAB file AFTER the
mobile-fix build lands, so it never overwrites that work:
`python apply-patch.py <live Build-A-Beast.html>` (back up first).
