// Bake Kae'Vora island terrain to GLB for the BAB library connector.
// Height + zone-color math copied verbatim from kae-vora-full-scale/index.html
// (2026-12-12 build). Terrain + river ribbon only; scatter (trees/tufts),
// sea plane, and sky are not baked. Exported in map units (340 across);
// BAB auto-scales imported parts, so in BAB it lands as a tabletop island.
import fs from 'node:fs';

const LAND_R = 68;
function noise2(x, z) { return Math.sin(x * 0.11 + z * 0.073) * 0.6 + Math.sin(x * 0.031 - z * 0.052) * 0.9 + Math.sin((x + z) * 0.021) * 0.7; }
function riverX(z) { return Math.sin(z * 0.045) * 5 + Math.sin(z * 0.013) * 3; }
function getHeight(x, z) {
  var d = Math.sqrt((x / LAND_R) * (x / LAND_R) + (z / LAND_R) * (z / LAND_R));
  if (d >= 1.35) return -9 + noise2(x * 0.4, z * 0.4) * 0.5;
  var dome = Math.max(0, 1 - d * d), h = -7 + dome * 15;
  if (z < -18) h += 3.5 * Math.min(1, (-z - 18) / 22);
  if (z > 20) h += Math.sin(x * 0.16) * Math.cos(z * 0.13) * 2.2;
  if (x < -22 && z < -14) h += 3;
  if (x > 24 && z < -16) h = h * 0.55 + 3.2;
  if (x > 20 && Math.abs(z) < 20) h += Math.sin(z * 0.09) * 1.1;
  if (x < -22 && Math.abs(z) < 16) h -= 2.6;
  var ridgeFall = Math.exp(-Math.pow(z / 34, 2));
  h += Math.exp(-Math.pow((Math.abs(x) - 10.5) / 6.5, 2)) * 24 * ridgeFall;
  var carve = Math.exp(-Math.pow((x - riverX(z)) / 5.2, 2)) * Math.exp(-Math.pow(z / 52, 2));
  h -= carve * 13; h += noise2(x, z) * 1.15 * dome;
  h += (Math.sin(x * 1.35 + z * 0.7) * 0.16 + Math.sin(x * 0.53 - z * 1.12) * 0.2 + Math.sin((x - z) * 2.3) * 0.07) * dome;
  if (d > 0.82) { var t = (d - 0.82) / 0.30; h = h * (1 - t) + (-1.2) * t; }
  return h;
}
const ZONES = [
  { color: 0x2e6b34 }, { color: 0xdfe9ec }, { color: 0x8d9bb5 },
  { color: 0x5d7a3a }, { color: 0x8a8378 }, { color: 0xc2a24d },
  { color: 0x9a7b4f }, { color: 0xd9b96a }, { color: 0x1f7a4d },
];
function zoneAt(x, z) { var c = x < -15 ? 0 : (x > 15 ? 2 : 1), r = z < -15 ? 0 : (z > 15 ? 2 : 1); return ZONES[r * 3 + c]; }
function hexRGB(hex) { return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]; }
function lerpC(c, hex, t) { const o = hexRGB(hex); return [c[0] + (o[0] - c[0]) * t, c[1] + (o[1] - c[1]) * t, c[2] + (o[2] - c[2]) * t]; }
function zoneColor(x, z, h, slope) {
  var c = hexRGB(zoneAt(x, z).color);
  var fx = Math.abs(Math.abs(x) - 15), fz = Math.abs(Math.abs(z) - 15), fade = Math.min(fx, fz);
  if (fade < 10) { var o = zoneAt(x + (x < 0 ? 14 : -14) * (fx < fz ? 1 : 0), z + (z < 0 ? 14 : -14) * (fz <= fx ? 1 : 0)); c = lerpC(c, o.color, (10 - fade) / 10 * 0.45); }
  if (h > 15) c = lerpC(c, 0xf4f7f7, Math.min(1, (h - 15) / 14));
  else if (h > 8) c = lerpC(c, 0x8d8578, 0.55);
  if (h < 1.6 && h > -2.2) c = lerpC(c, 0xe6d29a, 0.75);
  if (h <= -2.2) c = lerpC(c, 0x27586b, Math.min(1, (-h - 2) / 7));
  if (slope > 0.55) c = lerpC(c, 0x7b7268, 0.5);
  return c;
}

// Terrain grid. Original build: SIZE 340, SEG 280. Bake at SEG 220
// (48k verts) — same shape, friendlier file for BAB import/autosave.
const SIZE = 340, SEG = 170, N = SEG + 1;
const pos = new Float32Array(N * N * 3);
const col = new Float32Array(N * N * 3);
const idx = new Uint32Array(SEG * SEG * 6);
let minY = 1e9, maxY = -1e9;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = -SIZE / 2 + SIZE * i / SEG, z = -SIZE / 2 + SIZE * j / SEG;
  const h = getHeight(x, z);
  const k = j * N + i;
  pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
  if (h < minY) minY = h; if (h > maxY) maxY = h;
  const s = Math.min(1, Math.abs(getHeight(x + 2.2, z) - h) / 2.2 + Math.abs(getHeight(x, z + 2.2) - h) / 2.2);
  const c = zoneColor(x, z, h, s);
  // glTF vertex colors are linear; convert from sRGB hex values.
  for (let a = 0; a < 3; a++) col[k * 3 + a] = Math.pow(c[a], 2.2);
}
let q = 0;
for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
  const a = j * N + i, b = a + 1, c2 = a + N, d = c2 + 1;
  idx[q++] = a; idx[q++] = c2; idx[q++] = b;
  idx[q++] = b; idx[q++] = c2; idx[q++] = d;
}
// Smooth normals from heightfield gradient.
const nor = new Float32Array(N * N * 3);
const step = SIZE / SEG;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = -SIZE / 2 + SIZE * i / SEG, z = -SIZE / 2 + SIZE * j / SEG;
  const dx = (getHeight(x + step, z) - getHeight(x - step, z)) / (2 * step);
  const dz = (getHeight(x, z + step) - getHeight(x, z - step)) / (2 * step);
  const inv = 1 / Math.hypot(dx, 1, dz), k = (j * N + i) * 3;
  nor[k] = -dx * inv; nor[k + 1] = inv; nor[k + 2] = -dz * inv;
}
// River ribbon (same construction as the build).
const rp = [], rc = [], ri = [];
const riverCol = hexRGB(0x3fa7c7).map((v) => Math.pow(v, 2.2));
for (let j = 0; j <= 60; j++) {
  const zz = -52 + 104 * j / 60, cx = riverX(zz), y = Math.max(getHeight(cx, zz), -0.6) + 0.55;
  rp.push(cx - 2.6, y, zz, cx + 2.6, y, zz);
  rc.push(...riverCol, ...riverCol);
  if (j < 60) { const a = j * 2; ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
}
const rPos = new Float32Array(rp), rCol = new Float32Array(rc), rIdx = new Uint32Array(ri);
const rNor = new Float32Array(rPos.length);
for (let i = 0; i < rPos.length; i += 3) rNor[i + 1] = 1;

// ---- minimal GLB writer ----
function pad4(buf, fill = 0) { const r = buf.length % 4; return r ? Buffer.concat([buf, Buffer.alloc(4 - r, fill)]) : buf; }
const binParts = [];
const views = [], accessors = [];
function addBuffer(typed, target) {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const offset = binParts.reduce((a, b) => a + b.length, 0);
  binParts.push(pad4(buf));
  views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) });
  return views.length - 1;
}
function addAccessor(view, compType, count, type, min, max) {
  accessors.push({ bufferView: view, componentType: compType, count, type, ...(min ? { min, max } : {}) });
  return accessors.length - 1;
}
const tPosA = addAccessor(addBuffer(pos, 34962), 5126, N * N, 'VEC3', [-SIZE / 2, minY, -SIZE / 2], [SIZE / 2, maxY, SIZE / 2]);
const tNorA = addAccessor(addBuffer(nor, 34962), 5126, N * N, 'VEC3');
const tColA = addAccessor(addBuffer(col, 34962), 5126, N * N, 'VEC3');
const tIdxA = addAccessor(addBuffer(idx, 34963), 5125, idx.length, 'SCALAR');
const rPosA = addAccessor(addBuffer(rPos, 34962), 5126, rPos.length / 3, 'VEC3',
  [Math.min(...rp.filter((_, i) => i % 3 === 0)), Math.min(...rp.filter((_, i) => i % 3 === 1)), -52],
  [Math.max(...rp.filter((_, i) => i % 3 === 0)), Math.max(...rp.filter((_, i) => i % 3 === 1)), 52]);
const rNorA = addAccessor(addBuffer(rNor, 34962), 5126, rPos.length / 3, 'VEC3');
const rColA = addAccessor(addBuffer(rCol, 34962), 5126, rPos.length / 3, 'VEC3');
const rIdxA = addAccessor(addBuffer(rIdx, 34963), 5125, rIdx.length, 'SCALAR');

const bin = Buffer.concat(binParts);
const gltf = {
  asset: { version: '2.0', generator: 'BAB library connector — KaeVora island bake 2026-12-12' },
  scene: 0, scenes: [{ nodes: [0] }],
  nodes: [{ name: "Kae'Vora Island", mesh: 0 }],
  meshes: [{
    name: "Kae'Vora Island terrain",
    primitives: [
      { attributes: { POSITION: tPosA, NORMAL: tNorA, COLOR_0: tColA }, indices: tIdxA, material: 0 },
      { attributes: { POSITION: rPosA, NORMAL: rNorA, COLOR_0: rColA }, indices: rIdxA, material: 0 },
    ],
  }],
  materials: [{ name: 'zone vertex colors', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.96 }, doubleSide: true }],
  buffers: [{ byteLength: bin.length }],
  bufferViews: views, accessors,
};
const jsonBuf = pad4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + bin.length, 8);
const jsonHead = Buffer.alloc(8); jsonHead.writeUInt32LE(jsonBuf.length, 0); jsonHead.writeUInt32LE(0x4e4f534a, 4);
const binHead = Buffer.alloc(8); binHead.writeUInt32LE(bin.length, 0); binHead.writeUInt32LE(0x004e4942, 4);
const out = process.argv[2] || 'kaevora-island.glb';
fs.writeFileSync(out, Buffer.concat([header, jsonHead, jsonBuf, binHead, bin]));
console.log(`wrote ${out}: ${fs.statSync(out).size} bytes, verts ${N * N}, height ${minY.toFixed(1)}..${maxY.toFixed(1)} map units`);
