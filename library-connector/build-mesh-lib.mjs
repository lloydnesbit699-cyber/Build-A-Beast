// Build mesh.lib — Lloyd's structure law (2026-12-14): one directory,
// only category folders under it, files directly inside, NO subfolders.
// Originals stay exactly where they were (preserved, nothing deleted);
// mesh.lib entries are hardlinks where possible (same volume, no extra
// disk), copies for zip entries. Dedupe by SHA-256 inside each folder.
// Mobile/non-mobile rides as a filename suffix, never a subfolder.
//
//   node build-mesh-lib.mjs            (catalog from localhost:8791)
// Env: BAB_MESH_LIB (default ../mesh.lib), BAB_LIBRARY_PORT (8791)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BAB = path.resolve(HERE, '..');
const MESH_LIB = process.env.BAB_MESH_LIB || path.join(BAB, 'mesh.lib');
const PORT = Number(process.env.BAB_LIBRARY_PORT || 8791);
const CATEGORIES = ['Flora', 'Fauna', 'Beasts', 'Creatures', 'Human',
  'Non-human', 'Building', 'Materials', 'Tiles', 'Textures', 'Colors'];

const ROOTS = {
  'library3d:': path.join(BAB, 'library-3d'),
  'kaevora:': path.join(HERE, 'kaevora'),
  'river:': path.join(BAB, 'living-river-merged', 'assets'),
  '': path.join(BAB, 'keeper-haul'),
};
function sourceFile(it) {
  for (const [prefix, root] of Object.entries(ROOTS)) {
    if (prefix && it.path.startsWith(prefix))
      return path.join(root, it.path.slice(prefix.length));
  }
  return path.join(ROOTS[''], it.path);
}

// Minimal zip entry reader (same shape as the library server's).
function zipEntry(buf, wanted) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65536); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && off + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) break;
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen);
    if (name === wanted) {
      const ln = buf.readUInt16LE(localOff + 26);
      const le = buf.readUInt16LE(localOff + 28);
      const start = localOff + 30 + ln + le;
      const comp = buf.subarray(start, start + compSize);
      return method === 0 ? Buffer.from(comp) : zlib.inflateRawSync(comp);
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const seen = new Map(); // folder -> Map(hash -> filename)
const counts = {};
let deduped = 0, linked = 0, copied = 0, failed = [];

function place(folder, fileName, getBytes, srcPath) {
  const dir = path.join(MESH_LIB, folder);
  fs.mkdirSync(dir, { recursive: true });
  if (!seen.has(folder)) seen.set(folder, new Map());
  const folderSeen = seen.get(folder);
  let bytes = null;
  const hash = srcPath && !getBytes
    ? sha(fs.readFileSync(srcPath))
    : sha(bytes = getBytes());
  if (folderSeen.has(hash)) { deduped++; return; }
  let dest = path.join(dir, fileName);
  if (fs.existsSync(dest)) {
    const ext = path.extname(fileName);
    dest = path.join(dir, fileName.slice(0, -ext.length) + ' (' + hash.slice(0, 8) + ')' + ext);
  }
  if (srcPath && !getBytes) {
    try { fs.linkSync(srcPath, dest); linked++; }
    catch { fs.copyFileSync(srcPath, dest); copied++; }
  } else {
    fs.writeFileSync(dest, bytes); copied++;
  }
  folderSeen.set(hash, path.basename(dest));
  counts[folder] = (counts[folder] || 0) + 1;
}

const catalog = await (await fetch(`http://127.0.0.1:${PORT}/api/catalog?refresh=1`)).json();
for (const it of catalog.items) {
  const folders = (it.tags || []).filter((t) => CATEGORIES.includes(t));
  if (!folders.length) {
    // Props & Other has no folder in Lloyd's law: food grows (Flora),
    // everything else props-wise is a built thing (Building).
    folders.push(it.category === 'Food' ? 'Flora' : 'Building');
  }
  const ext = path.extname(it.file);
  const base = it.file.slice(0, it.file.length - ext.length);
  const fileName = base + (it.mobile ? ' [mobile]' : ' [non-mobile]') + ext;
  const src = sourceFile(it);
  try {
    if (it.entry) {
      const zipBuf = fs.readFileSync(src);
      for (const f of folders) place(f, fileName, () => zipEntry(zipBuf, it.entry), null);
    } else {
      for (const f of folders) place(f, fileName, null, src);
    }
  } catch (err) {
    failed.push(it.name + ': ' + err.message);
  }
}

// Real texture files from the keeper-haul textures shelf.
const texRoot = path.join(BAB, 'keeper-haul', 'textures');
const texExts = new Set(['.jpg', '.jpeg', '.png', '.hdr', '.webp']);
function walkTex(dir) {
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const d of names) {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) walkTex(full);
    else if (texExts.has(path.extname(d.name).toLowerCase())) {
      try {
        place('Textures', d.name, null, full);
        if (/_color|colormap|albedo|diffuse/i.test(d.name)) place('Colors', d.name, null, full);
        if (/ambientcg/i.test(full)) place('Materials', d.name, null, full);
      } catch (err) { failed.push(d.name + ': ' + err.message); }
    }
  }
}
walkTex(texRoot);

const manifest = {
  built: new Date().toISOString(), meshLib: MESH_LIB,
  catalogItems: catalog.items.length, counts, deduped, linked, copied, failed,
};
fs.writeFileSync(path.join(HERE, 'mesh-lib-manifest.json'), JSON.stringify(manifest, null, 1));
console.log(JSON.stringify(manifest, null, 1));
