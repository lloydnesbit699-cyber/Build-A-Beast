# RAA fork — Crumbs Vault adaptations (2026-12-13)

Upstream: Reverse Animate Anything (GameFXAI), MIT license — see LICENSE, attribution retained.
Fork base commit: 211ee2e. Only one file changed: `tools/transfer_dragon_rig.mjs`
(see `FORK.patch`). Test evidence: `../raa-fork-test/` (inputs, outputs, verify.mjs, proof PNG).

## Why
Upstream's creature transfer was calibrated on one wyvern source (~60 m wingspan) and one
AI target (~0.5 units): hardcoded landmark coordinates, required `Body`/`Translate` node
names, skin attached to node 0 regardless of where the mesh lived. On a Gobkit fox it
produced a skeleton clustered at landmark scale inside a much larger mesh (7/16 bones
carrying weight, bend displacement ~0.016 in posed units).

## Adaptations
1. **Landmark auto-calibration.** Source/target world bounds are measured from the actual
   meshes. Wyvern/Biped sources keep the calibrated landmark set, rescaled from reference
   bounds to the real bounds (wing-slice/tail measurements taken in reference space).
   Generic sources derive landmarks from their own joint world positions mapped through
   source→target bounds, plus bounds corners/center to stabilise TPS extrapolation.
   Identity source==target therefore reproduces the skeleton exactly; cross-mesh is a
   bounds-affine anatomical warp (assumes same orientation/proportions family).
2. **Node-0 skin fix.** Target mesh node/mesh indices come from the GLTFLoader
   associations for the actual (largest) target mesh; JOINTS_0/WEIGHTS_0 and the skin
   attach there. Skin is appended, not assumed to be slot 0; scene index honoured.
3. **Naming relaxed.** Source body = largest skinned mesh (a `*Face*` mesh still joins the
   reference cloud if present); skeleton root = joints' common ancestor (climbing to a
   non-mesh wrapper when one exists). No `Body`/`Translate` names required.
4. **Scale-relative constants.** Spatial-hash cell, k-NN sigma/epsilon, bbox clamp margin
   scale with source bounds diagonal; Laplacian smoothing passes scale with mesh density
   (18 at 42K verts → 2 at ~300 verts) so small meshes are not over-smoothed.
5. **Region gating** (wyvern absolute coordinates) applies only to Biped sources; generic
   sources rely on k-NN locality in warped space. Generic bone regions are name-keyword
   based, for reporting only.

## Verified (2026-12-13, scratch only)
- **Fox→fox identity** (CC0 Gobkit fox, original file untouched as source — mesh named
  "Boar", no Translate node; stripped target with mesh at node 1): rest pose max vert
  deviation 2.5e-7, bone positions max deviation 1.3e-14 vs original, weights normalized
  (sum 1.000000, zero zero-rows), 11/16 bones carry weight — identical to the original
  rig (Root/Hips/Head/Hands carry none there either), dominant-bone agreement 388/388
  (100%), texture image hash identical, fresh three.js load OK, Spine+Head bend moves
  324/388 verts, max displacement 1.362.
- **Fox→pig cross-mesh** (same Gobkit family): rest deviation 2.3e-7, 11/16 bones active,
  dominant-bone agreement vs pig's own rig 380/394 (96.4%), texture identical, bend max
  displacement 1.026, 385/394 verts move.
- Repo tests: 6/6 pass (`npm test`, python venv with numpy/opencv; video-motion side only).

## Honest limits
- Cross-mesh warp is bounds-affine: different orientation, pose, or proportion family
  (long neck vs no neck, wings vs arms) will misplace bones; no anatomical landmark
  detection yet. Same-family creatures are the proven zone.
- Bone orientations are copied from source unchanged (non-uniform bounds scaling makes
  them approximate).
- Wyvern rescaled-landmark path is code-reviewed but untested (no wyvern assets shipped).
- Humanoid retargeter untouched; still needs Biped + .slanim contract.
- Verification used the glTF skinning formula directly; three.js `applyBoneTransform`
  on these Gobkit files returns mesh-local-scale coordinates (mesh node scale 100) and
  is not a rest-pose oracle.
