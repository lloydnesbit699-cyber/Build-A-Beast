#!/usr/bin/env node
/**
 * Custom 123-Bone Skeleton Reconstruction & Anatomical Weight-Transfer Pipeline
 *
 * Fits a full 123-joint wyvern skeleton taken from a rigged source creature GLB directly inside
 * an AI-generated, unrigged 3D creature GLB (for example a Tripo dragon) using a symmetric 3D
 * Thin-Plate Spline (RBF) anatomical landmark warp, region-gated normal-weighted k-NN surface
 * weight transfer from the source rig's skinned vertices, and welded-topology Laplacian weight
 * smoothing.
 *
 * Preserves 100% of the target GLB's original textures, UVs, normals, and mesh by injecting the
 * fitted skeleton, inverseBindMatrices, JOINTS_0, and WEIGHTS_0 directly into the GLB binary
 * without re-encoding textures.
 *
 * Usage:
 *   node tools/transfer_dragon_rig.mjs [targetRaw.glb] [outputRigged.glb] [sourceRig.glb]
 *   RAA_SOURCE_GLB=... RAA_TARGET_GLB=... RAA_OUTPUT_GLB=... node tools/transfer_dragon_rig.mjs
 *
 * The landmark pairs were calibrated on one wyvern source rig and one AI target mesh; check the
 * landmarks and rest pose against any new mesh before transferring weights.
 *
 * FORK (Crumbs Vault, 2026-12-13; upstream MIT, attribution retained):
 *  1. Landmark auto-calibration — wyvern landmarks are rescaled from reference bounds to the
 *     actual source/target mesh bounds; non-wyvern (generic) sources derive landmarks from
 *     their own bone world positions mapped through source->target bounds.
 *  2. Skin attaches to the actual target mesh node (was hardcoded node 0 / meshes[0]).
 *  3. Naming relaxed — source mesh/root detected structurally (largest skinned mesh,
 *     joint common ancestor), no required Body/Translate names.
 *  Plus scale-relative grid/sigma/smoothing so small meshes are not over-smoothed,
 *  and region gating only for the calibrated wyvern rig.
 */
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { printLinks } from '../src/links.js';

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });

// Inputs: positional args [targetRaw.glb] [outputRigged.glb] [sourceRig.glb], or RAA_* env vars.
const SOURCE_GLB = process.argv[4] || process.env.RAA_SOURCE_GLB || 'assets/source-creature/model.glb';
const TARGET_RAW_GLB = process.argv[2] || process.env.RAA_TARGET_GLB || 'assets/target/target-raw.glb';
const OUTPUT_RIGGED_GLB = process.argv[3] || process.env.RAA_OUTPUT_GLB || 'assets/target/target-direct-rig.glb';

printLinks();

// ── Linear algebra: Gaussian elimination with partial pivoting ──
function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => Float64Array.from([...row, b[i]]));
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) { maxVal = v; pivot = r; }
    }
    if (maxVal < 1e-12) throw new Error(`Singular RBF matrix at col ${col}`);
    if (pivot !== col) { const tmp = M[col]; M[col] = M[pivot]; M[pivot] = tmp; }
    const diag = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = M[i][n];
  return x;
}

// ── 3D Biharmonic Thin-Plate Spline RBF (phi(r) = r + affine) ──
function fitRBF3D(srcPts, dstPts, lambda = 1e-5) {
  const n = srcPts.length;
  // Normalize src coordinates for rock-solid numerical conditioning
  const mean = [0, 0, 0];
  for (const p of srcPts) { mean[0] += p[0]; mean[1] += p[1]; mean[2] += p[2]; }
  mean[0] /= n; mean[1] /= n; mean[2] /= n;
  let scale = 0;
  for (const p of srcPts) {
    const d = Math.hypot(p[0] - mean[0], p[1] - mean[1], p[2] - mean[2]);
    if (d > scale) scale = d;
  }
  if (scale < 1e-6) scale = 1;
  const norm = srcPts.map(p => [(p[0] - mean[0]) / scale, (p[1] - mean[1]) / scale, (p[2] - mean[2]) / scale]);

  const N = n + 4;
  const A = Array.from({ length: N }, () => new Float64Array(N));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) {
        A[i][j] = lambda;
      } else {
        const dx = norm[i][0] - norm[j][0];
        const dy = norm[i][1] - norm[j][1];
        const dz = norm[i][2] - norm[j][2];
        A[i][j] = Math.hypot(dx, dy, dz);
      }
    }
    A[i][n] = 1;
    A[i][n + 1] = norm[i][0];
    A[i][n + 2] = norm[i][1];
    A[i][n + 3] = norm[i][2];
    A[n][i] = 1;
    A[n + 1][i] = norm[i][0];
    A[n + 2][i] = norm[i][1];
    A[n + 3][i] = norm[i][2];
  }

  const coeffs = [0, 1, 2].map(axis => {
    const rhs = new Float64Array(N);
    for (let i = 0; i < n; i++) rhs[i] = dstPts[i][axis];
    return solveLinearSystem(A, rhs);
  });

  return function evalRBF(p) {
    const nx = (p[0] - mean[0]) / scale;
    const ny = (p[1] - mean[1]) / scale;
    const nz = (p[2] - mean[2]) / scale;
    let ox = coeffs[0][n] + coeffs[0][n + 1] * nx + coeffs[0][n + 2] * ny + coeffs[0][n + 3] * nz;
    let oy = coeffs[1][n] + coeffs[1][n + 1] * nx + coeffs[1][n + 2] * ny + coeffs[1][n + 3] * nz;
    let oz = coeffs[2][n] + coeffs[2][n + 1] * nx + coeffs[2][n + 2] * ny + coeffs[2][n + 3] * nz;
    for (let i = 0; i < n; i++) {
      const r = Math.hypot(nx - norm[i][0], ny - norm[i][1], nz - norm[i][2]);
      ox += coeffs[0][i] * r;
      oy += coeffs[1][i] * r;
      oz += coeffs[2][i] * r;
    }
    return [ox, oy, oz];
  };
}

// ── Classify source bone name into anatomical region ──
function classifySourceBone(name) {
  if (/^Bip001_L_(Thigh|Calf|Foot|Toe)/i.test(name)) return 'LEG_L';
  if (/^Bip001_R_(Thigh|Calf|Foot|Toe)/i.test(name)) return 'LEG_R';
  if (/^Bip001_L_(Clavicle|UpperArm|Forearm|Hand|Finger)|^Bone_L_(Rear|Front)_WingMB|^Bone_L_Elbow$|^Bip001_Xtra0[1-7](?!.*Opp)/i.test(name)) return 'WING_L';
  if (/^Bip001_R_(Clavicle|UpperArm|Forearm|Hand|Finger)|^Bone_R_(Rear|Front)_WingMB|^Bone_L_Elbow001$|^Bip001_Xtra0[1-7].*Opp/i.test(name)) return 'WING_R';
  if (/^Bip001_Tail/i.test(name)) return 'TAIL';
  if (/^Bip001_(Neck|Head|Ponytail|Xtra09)|^Bone_Neck/i.test(name)) return 'NECK_HEAD';
  return 'TORSO';
}

// Generic (non-wyvern) bone region by name keywords; used for reporting/fallback only.
function classifyGenericBone(name) {
  const n = name.toLowerCase();
  const side = /left|_l_|\.l\b|l$/.test(n) ? '_L' : /right|_r_|\.r\b|r$/.test(n) ? '_R' : '';
  if (/leg|thigh|calf|foot|toe|knee|ankle|hind/.test(n)) return 'LEG' + side;
  if (/wing|arm|hand|finger|claw|elbow|wrist|shoulder|clavicle/.test(n)) return 'WING' + side;
  if (/tail/.test(n)) return 'TAIL';
  if (/neck|head|jaw|mouth|ear|eye|horn|snout|ponytail/.test(n)) return 'NECK_HEAD';
  return 'TORSO';
}
let GENERIC_MODE = false;

// ── Classify target vertex into allowed source regions ──
// Returns null in generic mode: k-NN locality in warped space gates instead of
// wyvern-calibrated absolute coordinates, which mis-gate any other creature.
function allowedRegionsForTarget(pt, kPt) {
  if (GENERIC_MODE) return null;
  const [x, y, z] = pt;
  // Clear left/right wing outside body core and above legs
  if (x > 0.085 && y > 0.145) return new Set(['WING_L', 'TORSO']);
  if (x < -0.085 && y > 0.145) return new Set(['WING_R', 'TORSO']);
  // Clear left/right hind legs below hip crease
  if (y < 0.140 && z > -0.03 && z < 0.155) {
    if (x > 0.005) return new Set(['LEG_L', 'TORSO']);
    if (x < -0.005) return new Set(['LEG_R', 'TORSO']);
    return new Set(['LEG_L', 'LEG_R', 'TORSO']);
  }
  // Clear tail behind pelvis
  if (z < -0.025 && Math.abs(x) < 0.085) return new Set(['TAIL', 'TORSO']);
  // Clear neck & head forward of chest
  if (z > 0.215 && Math.abs(x) < 0.115) return new Set(['NECK_HEAD', 'TORSO']);
  // Torso junction: allow local side + torso + adjacent spine/neck/tail (never opposite wing/leg)
  const set = new Set(['TORSO', 'NECK_HEAD', 'TAIL']);
  if (x >= -0.01) { set.add('WING_L'); set.add('LEG_L'); }
  if (x <= 0.01) { set.add('WING_R'); set.add('LEG_R'); }
  return set;
}

// ── Measure dynamic mesh statistics for target landmark calibration ──
function measureWingSlice(pts, xMin, xMax) {
  const slice = pts.filter(p => p[0] >= xMin && p[0] <= xMax && p[1] > 0.145);
  if (!slice.length) return null;
  let zMin = 1e9, zMax = -1e9, yMin = 1e9, yMax = -1e9, yLead = 0, nLead = 0, yTrail = 0, nTrail = 0, ySum = 0;
  for (const p of slice) {
    if (p[2] < zMin) zMin = p[2];
    if (p[2] > zMax) zMax = p[2];
    if (p[1] < yMin) yMin = p[1];
    if (p[1] > yMax) yMax = p[1];
    ySum += p[1];
  }
  const zSpan = Math.max(1e-4, zMax - zMin);
  for (const p of slice) {
    if (p[2] >= zMax - 0.18 * zSpan) { yLead += p[1]; nLead++; }
    if (p[2] <= zMin + 0.18 * zSpan) { yTrail += p[1]; nTrail++; }
  }
  return {
    xMid: 0.5 * (xMin + xMax),
    zMin, zMax,
    yAvg: ySum / slice.length,
    yLead: nLead ? yLead / nLead : ySum / slice.length,
    yTrail: nTrail ? yTrail / nTrail : ySum / slice.length,
  };
}

function measureTailCenterY(pts, zVal, halfWin = 0.025) {
  const slice = pts.filter(p => Math.abs(p[0]) < 0.045 && Math.abs(p[2] - zVal) < halfWin);
  if (!slice.length) return 0.165;
  let ySum = 0;
  for (const p of slice) ySum += p[1];
  return ySum / slice.length;
}

async function loadGLB(filePath) {
  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
  gltf.scene.updateMatrixWorld(true);
  return { gltf, buf };
}

function readGLBChunks(buf) {
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error('Not a valid GLB');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binOff);
  const bin = buf.slice(binOff + 8, binOff + 8 + binLen);
  return { json, bin };
}

function writeGLB(json, binBuf, outPath) {
  // Pad binary buffer to 4 bytes with 0x00
  const binPad = (4 - (binBuf.length % 4)) % 4;
  const paddedBin = binPad ? Buffer.concat([binBuf, Buffer.alloc(binPad)]) : binBuf;
  json.buffers[0].byteLength = paddedBin.length;

  const jsonStr = JSON.stringify(json);
  const jsonRaw = Buffer.from(jsonStr, 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const paddedJson = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;

  const totalLen = 12 + 8 + paddedJson.length + 8 + paddedBin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // glTF
  header.writeUInt32LE(2, 4);          // version 2
  header.writeUInt32LE(totalLen, 8);

  const jsonChunkHdr = Buffer.alloc(8);
  jsonChunkHdr.writeUInt32LE(paddedJson.length, 0);
  jsonChunkHdr.writeUInt32LE(0x4e4f534a, 4); // JSON

  const binChunkHdr = Buffer.alloc(8);
  binChunkHdr.writeUInt32LE(paddedBin.length, 0);
  binChunkHdr.writeUInt32LE(0x004e4942, 4); // BIN

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.concat([header, jsonChunkHdr, paddedJson, binChunkHdr, paddedBin]));
}

async function main() {
  console.log('=== Custom 123-Bone Creature Skeleton & Weight-Transfer Pipeline ===');
  for (const [label, file] of [['source rig', SOURCE_GLB], ['target mesh', TARGET_RAW_GLB]]) {
    if (!fs.existsSync(file)) {
      console.error(`Missing ${label} GLB: ${file}\nUsage: node tools/transfer_dragon_rig.mjs [targetRaw.glb] [outputRigged.glb] [sourceRig.glb]\n   or: RAA_SOURCE_GLB=... RAA_TARGET_GLB=... RAA_OUTPUT_GLB=... node tools/transfer_dragon_rig.mjs`);
      process.exit(1);
    }
  }
  console.log('Source rig:', SOURCE_GLB);
  console.log('Target mesh:', TARGET_RAW_GLB);
  console.log('Output GLB:', OUTPUT_RIGGED_GLB);

  const { gltf: sourceGltf } = await loadGLB(SOURCE_GLB);
  const { gltf: targetGltf, buf: targetRawBuf } = await loadGLB(TARGET_RAW_GLB);

  // 1. Extract source skinned meshes structurally: largest skinned mesh is the body;
  // a second mesh named *Face* (if any) joins the reference cloud. No required names.
  const skinnedMeshes = [];
  sourceGltf.scene.traverse(o => { if (o.isSkinnedMesh) skinnedMeshes.push(o); });
  if (!skinnedMeshes.length) throw new Error('No skinned mesh found in source rig');
  skinnedMeshes.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count);
  const kBody = skinnedMeshes.find(o => o.name.includes('Body')) || skinnedMeshes[0];
  const kFace = skinnedMeshes.find(o => o !== kBody && o.name.includes('Face')) || null;
  console.log(`Source body mesh: "${kBody.name}"${kFace ? `, face mesh: "${kFace.name}"` : ''}`);

  const kJoints = kBody.skeleton.bones; // 123 skinned joints
  const kJointIndexByBone = new Map(kJoints.map((b, i) => [b, i]));
  const kJointIndexByName = new Map(kJoints.map((b, i) => [b.name, i]));
  GENERIC_MODE = !kJoints.some(b => /^Bip001/.test(b.name));
  const kBoneRegion = kJoints.map(b => GENERIC_MODE ? classifyGenericBone(b.name) : classifySourceBone(b.name));
  console.log(GENERIC_MODE ? 'Generic source rig: landmarks derived from bone positions + mesh bounds' : 'Wyvern/Biped source rig: calibrated landmarks rescaled to mesh bounds');

  // Build full source reference vertex cloud (Body + Face)
  const kRefVerts = [];
  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const normMat = new THREE.Matrix3();

  function ingestSourceMesh(mesh, boneIndexMapper) {
    if (!mesh) return;
    mesh.updateMatrixWorld(true);
    normMat.getNormalMatrix(mesh.matrixWorld);
    const pos = mesh.geometry.attributes.position;
    const nor = mesh.geometry.attributes.normal;
    const jAttr = mesh.geometry.attributes.skinIndex;
    const wAttr = mesh.geometry.attributes.skinWeight;
    for (let i = 0; i < pos.count; i++) {
      tmpV.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      tmpN.fromBufferAttribute(nor, i).applyMatrix3(normMat).normalize();
      const j0 = boneIndexMapper(jAttr.getX(i));
      const j1 = boneIndexMapper(jAttr.getY(i));
      const j2 = boneIndexMapper(jAttr.getZ(i));
      const j3 = boneIndexMapper(jAttr.getW(i));
      const w0 = wAttr.getX(i), w1 = wAttr.getY(i), w2 = wAttr.getZ(i), w3 = wAttr.getW(i);
      // Dominant bone decides vertex anatomical region
      let bestJ = j0, bestW = w0;
      if (w1 > bestW) { bestJ = j1; bestW = w1; }
      if (w2 > bestW) { bestJ = j2; bestW = w2; }
      if (w3 > bestW) { bestJ = j3; bestW = w3; }
      kRefVerts.push({
        p: [tmpV.x, tmpV.y, tmpV.z],
        n: [tmpN.x, tmpN.y, tmpN.z],
        j: [j0, j1, j2, j3],
        w: [w0, w1, w2, w3],
        region: kBoneRegion[bestJ] || 'TORSO',
      });
    }
  }
  ingestSourceMesh(kBody, idx => idx);
  if (kFace) {
    const faceMap = kFace.skeleton.bones.map(b => kJointIndexByName.get(b.name) ?? 0);
    ingestSourceMesh(kFace, idx => faceMap[idx] ?? 0);
  }
  console.log(`Source reference skinned vertices: ${kRefVerts.length} (Body + Face), joints: ${kJoints.length}`);

  // 2. Extract target mesh vertices & build welded spatial graph
  let tMesh = null;
  targetGltf.scene.traverse(o => {
    if (o.isMesh && (!tMesh || o.geometry.attributes.position.count > tMesh.geometry.attributes.position.count)) tMesh = o;
  });
  if (!tMesh) throw new Error('Target mesh not found');
  // glTF indices of the actual target mesh node/mesh (fork fix: was hardcoded node 0 / meshes[0])
  const tAssoc = targetGltf.parser && targetGltf.parser.associations
    ? targetGltf.parser.associations.get(tMesh) : null;
  const tNodeIdx = tAssoc && tAssoc.nodes !== undefined ? tAssoc.nodes : 0;
  const tMeshIdx = tAssoc && tAssoc.meshes !== undefined ? tAssoc.meshes : 0;
  console.log(`Target mesh node: "${tMesh.name}" (node ${tNodeIdx}, mesh ${tMeshIdx})`);
  tMesh.updateMatrixWorld(true);
  const tPosAttr = tMesh.geometry.attributes.position;
  const tNorAttr = tMesh.geometry.attributes.normal;
  const tIdxAttr = tMesh.geometry.index;
  const tVertCount = tPosAttr.count;

  const tVerts = new Array(tVertCount);
  const tNormals = new Array(tVertCount);
  const weldMap = new Map();
  const uniqueVerts = []; // { p, n, renderIndices: [] }
  const renderToUnique = new Int32Array(tVertCount);

  normMat.getNormalMatrix(tMesh.matrixWorld);
  for (let i = 0; i < tVertCount; i++) {
    tmpV.fromBufferAttribute(tPosAttr, i).applyMatrix4(tMesh.matrixWorld);
    tmpN.fromBufferAttribute(tNorAttr, i).applyMatrix3(normMat).normalize();
    tVerts[i] = [tmpV.x, tmpV.y, tmpV.z];
    tNormals[i] = [tmpN.x, tmpN.y, tmpN.z];
    const key = `${Math.round(tmpV.x * 1e5)},${Math.round(tmpV.y * 1e5)},${Math.round(tmpV.z * 1e5)}`;
    let uid = weldMap.get(key);
    if (uid === undefined) {
      uid = uniqueVerts.length;
      weldMap.set(key, uid);
      uniqueVerts.push({ p: [tmpV.x, tmpV.y, tmpV.z], n: [tmpN.x, tmpN.y, tmpN.z], nCount: 1, renderIndices: [i] });
    } else {
      const u = uniqueVerts[uid];
      u.n[0] += tmpN.x; u.n[1] += tmpN.y; u.n[2] += tmpN.z; u.nCount++;
      u.renderIndices.push(i);
    }
    renderToUnique[i] = uid;
  }
  for (const u of uniqueVerts) {
    const l = Math.hypot(u.n[0], u.n[1], u.n[2]) || 1;
    u.n[0] /= l; u.n[1] /= l; u.n[2] /= l;
  }
  console.log(`Target mesh: ${tVertCount} render verts -> ${uniqueVerts.length} welded unique verts`);

  // Build welded adjacency graph for Laplacian smoothing
  const adjSets = Array.from({ length: uniqueVerts.length }, () => new Set());
  const idxArr = tIdxAttr ? tIdxAttr.array : null;
  const triCount = idxArr ? idxArr.length / 3 : tVertCount / 3;
  for (let t = 0; t < triCount; t++) {
    const a = renderToUnique[idxArr ? idxArr[t * 3] : t * 3];
    const b = renderToUnique[idxArr ? idxArr[t * 3 + 1] : t * 3 + 1];
    const c = renderToUnique[idxArr ? idxArr[t * 3 + 2] : t * 3 + 2];
    if (a !== b) { adjSets[a].add(b); adjSets[b].add(a); }
    if (b !== c) { adjSets[b].add(c); adjSets[c].add(b); }
    if (c !== a) { adjSets[c].add(a); adjSets[a].add(c); }
  }
  const adjList = adjSets.map(s => Array.from(s));

  // 3. Landmark pairs (source <-> target), auto-calibrated to actual mesh bounds.
  // Source/target world bounds from the reference vertex cloud and target verts.
  const srcBox = new THREE.Box3();
  for (const rv of kRefVerts) srcBox.expandByPoint(new THREE.Vector3(...rv.p));
  const dstBox = new THREE.Box3();
  for (const u of uniqueVerts) dstBox.expandByPoint(new THREE.Vector3(...u.p));
  const mapBox = (pt, from, to) => [0,1,2].map(a => {
    const span = (from.max.getComponent(a) - from.min.getComponent(a)) || 1;
    const f = (pt[a] - from.min.getComponent(a)) / span;
    return to.min.getComponent(a) + f * (to.max.getComponent(a) - to.min.getComponent(a));
  });
  console.log('Source bounds:', srcBox.min.toArray().map(v=>+v.toFixed(3)), 'to', srcBox.max.toArray().map(v=>+v.toFixed(3)));
  console.log('Target bounds:', dstBox.min.toArray().map(v=>+v.toFixed(3)), 'to', dstBox.max.toArray().map(v=>+v.toFixed(3)));

  if (GENERIC_MODE) {
    // Landmarks = each joint's world position, mapped through bounds; plus bounds
    // corners/center so the TPS does not extrapolate wildly outside the skeleton.
    // Identity source==target reproduces the skeleton exactly.
    const gpairs = [];
    const seen = [];
    const addPair = (sp) => {
      if (seen.some(q => Math.hypot(q[0]-sp[0], q[1]-sp[1], q[2]-sp[2]) < 1e-6)) return;
      seen.push(sp);
      gpairs.push([sp, mapBox(sp, srcBox, dstBox)]);
    };
    for (const b of kJoints) {
      const wp = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
      addPair([wp.x, wp.y, wp.z]);
    }
    for (const fx of [0,1]) for (const fy of [0,1]) for (const fz of [0,1]) {
      addPair([0,1,2].map(a => srcBox.min.getComponent(a) + [fx,fy,fz][a] * (srcBox.max.getComponent(a)-srcBox.min.getComponent(a))));
    }
    addPair(srcBox.getCenter(new THREE.Vector3()).toArray());
    var pairs = gpairs;
  } else {
  // Wyvern path: calibrated landmarks live in reference space; rescale reference
  // bounds -> actual source/target bounds instead of using absolute coordinates.
  const REF_SRC = new THREE.Box3(new THREE.Vector3(-29.5, 0, -22), new THREE.Vector3(29.5, 7.6, 10.75));
  const REF_DST = new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.448), new THREE.Vector3(0.5, 0.355, 0.452));
  const uPtsRef = uniqueVerts.map(u => mapBox(u.p, dstBox, REF_DST));
  const uPts = uPtsRef;
  const wInner = measureWingSlice(uPts, 0.12, 0.16);
  const wWrist = measureWingSlice(uPts, 0.21, 0.25);
  const wMid   = measureWingSlice(uPts, 0.31, 0.36);
  const wOuter = measureWingSlice(uPts, 0.40, 0.44);
  const wTip   = measureWingSlice(uPts, 0.46, 0.50);

  var pairs = [];
  function addCenter(kPt, tPt) { pairs.push([mapBox(kPt, REF_SRC, srcBox), mapBox(tPt, REF_DST, dstBox)]); }
  function addSym(kPt, tPt) {
    addCenter(kPt, tPt);
    addCenter([-kPt[0], kPt[1], kPt[2]], [-tPt[0], tPt[1], tPt[2]]);
  }

  // Spine & Torso
  addCenter([0, 3.88, -3.01], [0, 0.165, 0.036]);   // Pelvis
  addCenter([0, 4.00, -1.35], [0, 0.178, 0.085]);   // Spine1
  addCenter([0, 4.09, -0.23], [0, 0.195, 0.130]);   // Spine2
  addCenter([0, 4.44,  1.19], [0, 0.215, 0.174]);   // Spine3 (Chest)
  addCenter([0, 2.35,  1.50], [0, 0.125, 0.195]);   // Lower chest / sternum

  // Neck, Head, Jaw, Snout
  addCenter([0, 5.67,  2.62], [0, 0.240, 0.215]);   // Neck
  addCenter([0, 6.55,  4.56], [0, 0.275, 0.255]);   // Neck1
  addCenter([0, 6.55,  6.67], [0, 0.298, 0.300]);   // Neck2
  addCenter([0, 6.14,  8.62], [0, 0.295, 0.355]);   // Head
  addCenter([0, 5.20,  9.35], [0, 0.242, 0.382]);   // Lower jaw / chin
  addCenter([0, 5.95, 10.75], [0, 0.255, 0.452]);   // Snout tip
  addCenter([0, 7.60,  8.20], [0, 0.355, 0.335]);   // Horn crown / top of head

  // Tail (8 evenly distributed landmarks from pelvis to tail tip)
  const tailSteps = 8;
  for (let i = 1; i <= tailSteps; i++) {
    const f = i / tailSteps;
    const kz = -3.01 + f * (-22.00 - (-3.01));
    const ky = 4.03 + f * (4.08 - 4.03);
    const tz = 0.036 + f * (-0.448 - 0.036);
    const ty = measureTailCenterY(uPts, tz, 0.03);
    addCenter([0, ky, kz], [0, ty, tz]);
  }

  // Hind Legs (symmetric digitigrade wyvern legs)
  addSym([0.65, 3.88, -3.01], [0.036, 0.165, 0.036]); // Thigh / Hip
  addSym([1.07, 1.90, -3.47], [0.058, 0.096, 0.080]); // Knee / Calf
  addSym([0.59, 1.93, -4.88], [0.049, 0.060, 0.035]); // Ankle / Foot
  addSym([0.78, 0.34, -4.49], [0.056, 0.030, 0.056]); // Metatarsal / Toe root
  addSym([0.95, 0.02, -3.70], [0.068, 0.008, 0.096]); // Front claws (ground)

  // Wings (symmetric shoulder -> elbow -> wrist -> leading/trailing membrane -> wingtip)
  addSym([0.45, 4.81,  2.04], [0.030, 0.215, 0.175]); // Clavicle
  addSym([1.90, 4.62,  1.73], [0.068, 0.219, 0.162]); // UpperArm
  addSym([5.01, 4.39,  0.38], [0.140, 0.234, 0.130]); // Elbow / Forearm
  addSym([5.00, 4.50, -1.80], [0.140, wInner ? wInner.yTrail : 0.215, wInner ? wInner.zMin : -0.04]); // Inner rear membrane
  addSym([7.37, 4.44,  3.89], [0.220, 0.278, 0.135]); // Wrist / Hand
  addSym([11.5, 4.51, -4.36], [0.235, wWrist ? wWrist.yTrail : 0.215, wWrist ? wWrist.zMin : -0.15]); // Trailing edge near wrist
  addSym([15.5, 4.44,  6.05], [0.335, wMid   ? wMid.yLead   : 0.275, wMid   ? wMid.zMax   :  0.20]); // Leading edge mid
  addSym([16.5, 4.51, -2.50], [0.335, wMid   ? wMid.yTrail  : 0.255, wMid   ? wMid.zMin   : -0.05]); // Trailing edge mid
  addSym([23.0, 4.39,  5.89], [0.420, wOuter ? wOuter.yLead  : 0.255, wOuter ? wOuter.zMax  :  0.19]); // Leading edge outer
  addSym([21.5, 4.51, -1.72], [0.420, wOuter ? wOuter.yTrail : 0.245, wOuter ? wOuter.zMin  : -0.06]); // Trailing edge outer
  addSym([29.5, 4.39,  5.10], [0.488, wTip   ? wTip.yAvg     : 0.255, wTip   ? 0.5*(wTip.zMin+wTip.zMax) : 0.14]); // Wingtip

  } // end wyvern landmark branch
  const srcLandmarks = pairs.map(p => p[0]);
  const dstLandmarks = pairs.map(p => p[1]);
  const F_StoT = fitRBF3D(srcLandmarks, dstLandmarks, 1e-5);
  const G_TtoS = fitRBF3D(dstLandmarks, srcLandmarks, 1e-5);

  let maxErr = 0;
  for (let i = 0; i < pairs.length; i++) {
    const mapped = F_StoT(srcLandmarks[i]);
    const e = Math.hypot(mapped[0] - dstLandmarks[i][0], mapped[1] - dstLandmarks[i][1], mapped[2] - dstLandmarks[i][2]);
    if (e > maxErr) maxErr = e;
  }
  console.log(`Fitted 3D TPS-RBF on ${pairs.length} symmetric anatomical landmarks (max residual: ${(maxErr * 1000).toFixed(4)} mm)`);

  // 4. Collect source skeleton node tree rooted at the joints' common ancestor
  // (structurally detected; upstream required a node named `Translate`).
  const neededNodes = new Set();
  let translateNode = null;
  {
    const ancestorSets = kJoints.map(b => {
      const set = new Set(); let cur = b;
      while (cur) { set.add(cur); cur = cur.parent; }
      return set;
    });
    // Deepest node that is an ancestor of every joint (and is itself a joint or
    // sits directly above the joint tree; never the scene root if avoidable).
    let cur = kJoints[0];
    while (cur) {
      if (ancestorSets.every(set => set.has(cur))) { translateNode = cur; break; }
      cur = cur.parent;
    }
    // Prefer including a named wrapper above the root joint when it has no mesh
    // and only wraps the skeleton (upstream's Translate role), else root joint.
    if (translateNode && translateNode.parent && translateNode.parent !== sourceGltf.scene
        && !translateNode.parent.isMesh
        && translateNode.parent.children.every(c => ancestorSets.some(set => set.has(c)) || c === translateNode)) {
      // only climb if parent is not also ancestor of the body mesh
      let meshUnderParent = false;
      translateNode.parent.traverse(o => { if (o === kBody) meshUnderParent = true; });
      if (!meshUnderParent) translateNode = translateNode.parent;
    }
  }
  if (!translateNode) throw new Error('Skeleton root (joint common ancestor) not found in source rig');
  console.log(`Skeleton root: "${translateNode.name}"`);

  for (const b of kJoints) {
    let cur = b;
    while (cur) {
      neededNodes.add(cur);
      if (cur === translateNode) break;
      cur = cur.parent;
    }
  }
  // Order skeleton nodes topologically (parent before child)
  const skelNodes = [];
  function dfs(node) {
    if (!neededNodes.has(node)) return;
    skelNodes.push(node);
    for (const ch of node.children) dfs(ch);
  }
  dfs(translateNode);
  console.log(`Extracted source skeleton hierarchy: ${skelNodes.length} nodes (${kJoints.length} skinned joints)`);

  // Compute fitted world positions & world orientations for every skeleton node in target space
  const fittedWorldPos = new Map();
  const fittedWorldQuat = new Map();
  const fittedWorldMat = new Map();
  const fittedLocalPos = new Map();
  const fittedLocalQuat = new Map();

  // Helper: clamp wing/tail/leg/neck bone inside target bounding shell if RBF overshoots slightly
  const tBox = new THREE.Box3().setFromObject(tMesh);

  for (const node of skelNodes) {
    const kPos = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
    const kQuat = new THREE.Quaternion();
    const kScale = new THREE.Vector3();
    node.matrixWorld.decompose(new THREE.Vector3(), kQuat, kScale);
    // Keep clean positive right-handed rotation (for the 2 mirrored 3dsMax helper leaf bones, keep their rotation without -1 scale)
    kQuat.normalize();

    let tPosArr;
    if (node === translateNode && !GENERIC_MODE) {
      // Wyvern Translate sits at ground origin [0, 0, 0]
      tPosArr = [0, 0, 0];
    } else {
      tPosArr = F_StoT([kPos.x, kPos.y, kPos.z]);
      // Gently clamp within target mesh bounding box (with tiny 2mm margin)
      const margin = 0.001 * tBox.getSize(new THREE.Vector3()).length();
      tPosArr[0] = Math.max(tBox.min.x + margin, Math.min(tBox.max.x - margin, tPosArr[0]));
      tPosArr[1] = Math.max(tBox.min.y + margin, Math.min(tBox.max.y - margin, tPosArr[1]));
      tPosArr[2] = Math.max(tBox.min.z + margin, Math.min(tBox.max.z - margin, tPosArr[2]));
    }
    const tPos = new THREE.Vector3(...tPosArr);
    fittedWorldPos.set(node, tPos);
    fittedWorldQuat.set(node, kQuat);
    const wm = new THREE.Matrix4().compose(tPos, kQuat, new THREE.Vector3(1, 1, 1));
    fittedWorldMat.set(node, wm);
  }

  // Convert fitted world transforms -> exact local transforms (parent-first)
  for (const node of skelNodes) {
    const wm = fittedWorldMat.get(node);
    if (node === translateNode) {
      fittedLocalPos.set(node, fittedWorldPos.get(node).clone());
      fittedLocalQuat.set(node, fittedWorldQuat.get(node).clone());
    } else {
      const pwm = fittedWorldMat.get(node.parent);
      const localM = pwm.clone().invert().multiply(wm);
      const lp = new THREE.Vector3(), lq = new THREE.Quaternion(), ls = new THREE.Vector3();
      localM.decompose(lp, lq, ls);
      lq.normalize();
      fittedLocalPos.set(node, lp);
      fittedLocalQuat.set(node, lq);
    }
  }

  // Print key fitted bone coordinates for verification
  const checkBones = GENERIC_MODE ? kJoints.map(b => b.name) : ['Translate', 'Bip001', 'Bip001_Pelvis', 'Bip001_Spine3', 'Bip001_Neck', 'Bip001_Head', 'Bip001_Ponytail1', 'Bip001_Tail', 'Bip001_Tail8', 'Bip001_L_UpperArm', 'Bip001_L_Forearm', 'Bip001_L_Hand', 'Bip001_Xtra0103', 'Bip001_Xtra01Opp03', 'Bip001_L_Thigh', 'Bip001_L_Calf', 'Bip001_L_Foot', 'Bip001_L_Toe12'];
  console.log('Key fitted bone world positions in target space (meters):');
  for (const bn of checkBones) {
    const nd = skelNodes.find(n => n.name === bn);
    if (nd) {
      const p = fittedWorldPos.get(nd);
      console.log('  ' + bn.padEnd(20) + JSON.stringify(p.toArray().map(v => +v.toFixed(4))));
    }
  }

  // 5. Build 3D Spatial Hash Grid of the source rig's skinned reference vertices
  const srcDiag = srcBox.getSize(new THREE.Vector3()).length() || 1;
  const cellSize = srcDiag / 40; // scale-relative (upstream: 1.5 for a 60 m wingspan)
  const grid = new Map();
  function cellKey(cx, cy, cz) { return `${cx},${cy},${cz}`; }
  for (let i = 0; i < kRefVerts.length; i++) {
    const p = kRefVerts[i].p;
    const key = cellKey(Math.floor(p[0] / cellSize), Math.floor(p[1] / cellSize), Math.floor(p[2] / cellSize));
    let bucket = grid.get(key);
    if (!bucket) { bucket = []; grid.set(key, bucket); }
    bucket.push(i);
  }

  // 6. Compute Region-Gated, Normal-Weighted k-NN Skin Weights for every unique target vertex
  console.log('Transferring skin weights across 42K welded vertices (region-gated k-NN, k=12)...');
  const K = 12;
  const uWeights = new Array(uniqueVerts.length); // Map<jointIdx, weight>
  const uRegions = new Array(uniqueVerts.length);

  for (let u = 0; u < uniqueVerts.length; u++) {
    const pt = uniqueVerts[u].p;
    const nt = uniqueVerts[u].n;
    const kp = G_TtoS(pt);
    const allowed = allowedRegionsForTarget(pt, kp);
    uRegions[u] = allowed;

    const cx = Math.floor(kp[0] / cellSize);
    const cy = Math.floor(kp[1] / cellSize);
    const cz = Math.floor(kp[2] / cellSize);

    // Expanding shell search until we have >= K allowed candidates
    const cands = [];
    for (let rad = 1; rad <= 6; rad++) {
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dy = -rad; dy <= rad; dy++) {
          for (let dz = -rad; dz <= rad; dz++) {
            if (rad > 1 && Math.abs(dx) < rad && Math.abs(dy) < rad && Math.abs(dz) < rad) continue;
            const bucket = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
            if (!bucket) continue;
            for (const idx of bucket) {
              const rv = kRefVerts[idx];
              if (allowed && !allowed.has(rv.region)) continue;
              const d2 = (rv.p[0] - kp[0]) ** 2 + (rv.p[1] - kp[1]) ** 2 + (rv.p[2] - kp[2]) ** 2;
              cands.push({ idx, d2 });
            }
          }
        }
      }
      if (cands.length >= K * 2) break;
    }

    // Fallback: global scan over allowed regions if an extruded spike was very far
    if (cands.length < K) {
      for (let idx = 0; idx < kRefVerts.length; idx++) {
        const rv = kRefVerts[idx];
        if (allowed && !allowed.has(rv.region)) continue;
        const d2 = (rv.p[0] - kp[0]) ** 2 + (rv.p[1] - kp[1]) ** 2 + (rv.p[2] - kp[2]) ** 2;
        cands.push({ idx, d2 });
      }
    }

    cands.sort((a, b) => a.d2 - b.d2);
    const topK = cands.slice(0, K);
    const minD2 = Math.max(1e-6, topK[0].d2);
    const sigma2 = Math.max((0.008 * srcDiag) ** 2, minD2 * 2.5);

    const wMap = new Map();
    let wTotal = 0;
    for (const c of topK) {
      const rv = kRefVerts[c.idx];
      const nDot = Math.max(0, nt[0] * rv.n[0] + nt[1] * rv.n[1] + nt[2] * rv.n[2]);
      const normalFactor = 0.35 + 0.65 * nDot;
      const distFactor = Math.exp(-c.d2 / (2 * sigma2)) / (c.d2 + (0.003 * srcDiag) ** 2);
      const contrib = distFactor * normalFactor;
      for (let m = 0; m < 4; m++) {
        const bw = rv.w[m];
        if (bw <= 1e-6) continue;
        const j = rv.j[m];
        const add = contrib * bw;
        wMap.set(j, (wMap.get(j) || 0) + add);
        wTotal += add;
      }
    }
    if (wTotal > 0) {
      for (const [j, val] of wMap) wMap.set(j, val / wTotal);
    } else {
      wMap.set(0, 1.0);
    }
    uWeights[u] = wMap;
  }

  // 7. Mesh-Topology Laplacian Weight Smoothing (18 passes on dense 42K Quad graph
  // so joint falloff spans ~15-20mm across elbows, shoulders, neck, tail, and wing spars)
  const SMOOTH_ITERS = Math.max(2, Math.min(18, Math.round(18 * Math.sqrt(uniqueVerts.length / 42000))));
  console.log(`Running ${SMOOTH_ITERS} passes of mesh-topology Laplacian weight smoothing (density-scaled)...`);
  const SELF_WEIGHT = 0.45;
  let currW = uWeights;
  for (let iter = 0; iter < SMOOTH_ITERS; iter++) {
    const nextW = new Array(uniqueVerts.length);
    for (let u = 0; u < uniqueVerts.length; u++) {
      const nbs = adjList[u];
      if (!nbs.length) { nextW[u] = currW[u]; continue; }
      const out = new Map();
      for (const [j, v] of currW[u]) out.set(j, v * SELF_WEIGHT);
      const nbShare = (1 - SELF_WEIGHT) / nbs.length;
      for (const nb of nbs) {
        for (const [j, v] of currW[nb]) {
          out.set(j, (out.get(j) || 0) + v * nbShare);
        }
      }
      // Prune tiny entries during smoothing to keep memory & speed tight
      const entries = Array.from(out.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
      let s = 0;
      for (const [, v] of entries) s += v;
      const clean = new Map();
      for (const [j, v] of entries) clean.set(j, v / (s || 1));
      nextW[u] = clean;
    }
    currW = nextW;
  }

  // Prune to top-4 bones per unique vertex & write identical weights to all coincident UV-seam render verts
  const jointsOut = new Uint16Array(tVertCount * 4);
  const weightsOut = new Float32Array(tVertCount * 4);
  const usedBoneVerts = new Int32Array(kJoints.length);
  let zeroWeightCount = 0;

  for (let u = 0; u < uniqueVerts.length; u++) {
    const entries = Array.from(currW[u].entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
    let s = 0;
    for (const [, v] of entries) s += v;
    if (s < 1e-6) {
      zeroWeightCount++;
      entries.length = 0;
      entries.push([0, 1.0]);
      s = 1.0;
    }
    const j4 = [0, 0, 0, 0];
    const w4 = [0, 0, 0, 0];
    for (let m = 0; m < entries.length; m++) {
      j4[m] = entries[m][0];
      w4[m] = entries[m][1] / s;
      if (w4[m] > 0.01) usedBoneVerts[j4[m]]++;
    }
    for (const rIdx of uniqueVerts[u].renderIndices) {
      const base = rIdx * 4;
      jointsOut[base] = j4[0]; jointsOut[base + 1] = j4[1]; jointsOut[base + 2] = j4[2]; jointsOut[base + 3] = j4[3];
      weightsOut[base] = w4[0]; weightsOut[base + 1] = w4[1]; weightsOut[base + 2] = w4[2]; weightsOut[base + 3] = w4[3];
    }
  }
  const activeJointCount = usedBoneVerts.filter(c => c > 0).length;
  console.log(`Skin weights finalized: zero-weight=${zeroWeightCount}, active source bones=${activeJointCount}/${kJoints.length}`);

  // 8. Compute exact InverseBindMatrices (123 x mat4) in target mesh local space
  const invMeshWorld = tMesh.matrixWorld.clone().invert();
  const ibmFloat = new Float32Array(kJoints.length * 16);
  for (let i = 0; i < kJoints.length; i++) {
    const jointWorld = fittedWorldMat.get(kJoints[i]);
    // IBM = inv(jointWorld) * meshWorld (glTF spec: v_skinned = sum(w * jointWorld * IBM * v_meshLocal))
    const ibm = jointWorld.clone().invert().multiply(tMesh.matrixWorld);
    ibm.toArray(ibmFloat, i * 16);
  }

  // 9. Inject skeleton, skin, IBM, JOINTS_0, WEIGHTS_0 directly into the target GLB binary!
  const { json, bin } = readGLBChunks(targetRawBuf);

  // Align original bin to 4 bytes before appending new accessors
  const pad0 = (4 - (bin.length % 4)) % 4;
  const parts = [bin];
  if (pad0) parts.push(Buffer.alloc(pad0));
  let curOffset = bin.length + pad0;

  function appendBufferView(typedArray, target) {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const pad = (4 - (raw.length % 4)) % 4;
    const bvIdx = json.bufferViews.length;
    json.bufferViews.push({
      buffer: 0,
      byteOffset: curOffset,
      byteLength: raw.length,
      ...(target ? { target } : {}),
    });
    parts.push(raw);
    if (pad) parts.push(Buffer.alloc(pad));
    curOffset += raw.length + pad;
    return bvIdx;
  }

  const bvJoints = appendBufferView(jointsOut, 34962);  // ARRAY_BUFFER
  const bvWeights = appendBufferView(weightsOut, 34962); // ARRAY_BUFFER
  const bvIBM = appendBufferView(ibmFloat, undefined);

  const accJoints = json.accessors.length;
  json.accessors.push({
    bufferView: bvJoints,
    componentType: 5123, // UNSIGNED_SHORT
    count: tVertCount,
    type: 'VEC4',
  });
  const accWeights = json.accessors.length;
  json.accessors.push({
    bufferView: bvWeights,
    componentType: 5126, // FLOAT
    count: tVertCount,
    type: 'VEC4',
  });
  const accIBM = json.accessors.length;
  json.accessors.push({
    bufferView: bvIBM,
    componentType: 5126, // FLOAT
    count: kJoints.length,
    type: 'MAT4',
  });

  // Attach JOINTS_0 & WEIGHTS_0 to the target mesh primitive
  const prim = json.meshes[tMeshIdx].primitives[0];
  prim.attributes.JOINTS_0 = accJoints;
  prim.attributes.WEIGHTS_0 = accWeights;

  // Append source skeleton nodes to json.nodes
  const nodeIndexByObj = new Map();
  const baseNodeIdx = json.nodes.length;
  for (let i = 0; i < skelNodes.length; i++) {
    nodeIndexByObj.set(skelNodes[i], baseNodeIdx + i);
  }
  for (const node of skelNodes) {
    const lp = fittedLocalPos.get(node);
    const lq = fittedLocalQuat.get(node);
    const children = node.children.filter(c => nodeIndexByObj.has(c)).map(c => nodeIndexByObj.get(c));
    const entry = {
      name: node.name,
      translation: [lp.x, lp.y, lp.z],
      rotation: [lq.x, lq.y, lq.z, lq.w],
      scale: [1, 1, 1],
      extras: { slName: node.name },
    };
    if (children.length) entry.children = children;
    json.nodes.push(entry);
  }

  // Add Translate root to scene 0 nodes
  const translateIdx = nodeIndexByObj.get(translateNode);
  json.scenes[json.scene ?? 0].nodes.push(translateIdx);

  // Add skin 0 and attach to mesh node 0
  const skinJointIndices = kJoints.map(b => nodeIndexByObj.get(b));
  json.skins = json.skins || [];
  json.skins.push({
    name: GENERIC_MODE ? 'TransferredRig' : 'Target_DirectRig_123',
    inverseBindMatrices: accIBM,
    skeleton: translateIdx,
    joints: skinJointIndices,
  });
  const skinIdx = json.skins.length - 1;
  json.nodes[tNodeIdx].skin = skinIdx;

  const finalBin = Buffer.concat(parts);
  writeGLB(json, finalBin, OUTPUT_RIGGED_GLB);
  console.log(`Wrote ${OUTPUT_RIGGED_GLB} (${(fs.statSync(OUTPUT_RIGGED_GLB).size / 1e6).toFixed(2)} MB)`);

  // 10. Self-verify fresh reload via Three.js GLTFLoader!
  const { gltf: check } = await loadGLB(OUTPUT_RIGGED_GLB);
  let verifiedMesh = null;
  check.scene.traverse(o => { if (o.isSkinnedMesh) verifiedMesh = o; });
  if (!verifiedMesh) throw new Error('Verification failed: no SkinnedMesh found on reload!');
  const vBox = new THREE.Box3().setFromObject(check.scene);
  console.log('=== FRESH RELOAD VERIFICATION PASSED ===');
  console.log(`SkinnedMesh: ${verifiedMesh.name}, verts: ${verifiedMesh.geometry.attributes.position.count}, bones: ${verifiedMesh.skeleton.bones.length}`);
  console.log('BBox:', vBox.min.toArray().map(n => +n.toFixed(4)), 'to', vBox.max.toArray().map(n => +n.toFixed(4)));
}

main().catch(err => { console.error(err); process.exit(1); });
