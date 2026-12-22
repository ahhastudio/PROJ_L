// hero.glb -> small static preview (positions 16 bit, normals/ao 8 bit)
import { readFileSync, writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const [src, out, root, ratio] = process.argv.slice(2);
const { MeshoptSimplifier: S } = await import(pathToFileURL(root + '/node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js')); await S.ready;
const b = readFileSync(src), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)), at = 28 + n;
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const read = (i) => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], T = a.componentType === 5125 ? Uint32Array : Float32Array; const s = at + v.byteOffset; return new T(b.buffer.slice(b.byteOffset + s, b.byteOffset + s + a.count * N[a.type] * 4)); };
const parts = [], views = [], acc = [], meshes = [], nodes = [], mats = []; let len = 0, tris = 0;
const put = (arr, type, comp, target, stride, more = {}) => { const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - buf.length % 4) % 4; views.push({ buffer: 0, byteOffset: len, byteLength: buf.length, target, ...(stride ? { byteStride: stride } : {}) }); parts.push(buf, Buffer.alloc(pad)); len += buf.length + pad; acc.push({ bufferView: views.length - 1, componentType: comp, type, ...more }); return acc.length - 1; };
for (const m of g.meshes) {
  const p = m.primitives[0], pos = read(p.attributes.POSITION), nor = read(p.attributes.NORMAL), col = read(p.attributes.COLOR_0), idx = read(p.indices);
  const k = m.name === 'hair' ? .5 : m.name === 'face' ? Math.min(1, ratio * 1.8) : +ratio;
  const [ind] = S.simplifyWithAttributes(idx, pos, 3, nor, 3, [.5, .5, .5], null, Math.floor(idx.length * k / 3) * 3, .02, []);
  const map = new Map(), order = []; const I = new Uint32Array(ind.length);
  ind.forEach((v, i) => { let j = map.get(v); if (j === undefined) { j = order.length; map.set(v, j); order.push(v); } I[i] = j; });
  const c = order.length, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const v of order) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], pos[v * 3 + a]); hi[a] = Math.max(hi[a], pos[v * 3 + a]); }
  const s = hi.map((h, a) => (h - lo[a]) || 1), P = new Uint16Array(c * 4), O = new Int8Array(c * 4), C = new Uint8Array(c * 4);
  order.forEach((v, i) => { for (let a = 0; a < 3; a++) { P[i * 4 + a] = Math.round((pos[v * 3 + a] - lo[a]) / s[a] * 65535); O[i * 4 + a] = Math.round(nor[v * 3 + a] * 127); C[i * 4 + a] = Math.round(Math.min(1, col[v * 4]) * 255); } C[i * 4 + 3] = 255; });
  // non-uniform quantisation scale lives on the node; normals are stored for that node, so pre-multiply by the scale
  for (let i = 0; i < c; i++) { const w = [0, 1, 2].map((a) => nor[order[i] * 3 + a] * s[a]), l = Math.hypot(...w) || 1; for (let a = 0; a < 3; a++) O[i * 4 + a] = Math.round(w[a] / l * 127); }
  const small = c < 65536;
  const attributes = { POSITION: put(P, 'VEC3', 5123, 34962, 8, { count: c, normalized: true, min: [0, 0, 0], max: [65535, 65535, 65535] }), NORMAL: put(O, 'VEC3', 5120, 34962, 4, { count: c, normalized: true }), COLOR_0: put(C, 'VEC4', 5121, 34962, 4, { count: c, normalized: true }) };
  meshes.push({ name: m.name, primitives: [{ attributes, indices: put(small ? new Uint16Array(I) : I, 'SCALAR', small ? 5123 : 5125, 34963, 0, { count: I.length }), material: mats.length }] });
  mats.push({ name: m.name }); nodes.push({ name: m.name, mesh: meshes.length - 1, translation: lo, scale: s }); tris += I.length / 3;
  console.log(m.name, idx.length / 3, '->', I.length / 3, 'tris', c, 'verts');
}
const json = { asset: { version: '2.0', generator: 'lazy hero preview' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials: mats, accessors: acc, bufferViews: views, buffers: [{ byteLength: len }] };
let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - j.length % 4) % 4, 32)]);
const h = Buffer.alloc(20); h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + len, 8); h.writeUInt32LE(j.length, 12); h.writeUInt32LE(0x4E4F534A, 16);
const h2 = Buffer.alloc(8); h2.writeUInt32LE(len, 0); h2.writeUInt32LE(0x004E4942, 4);
writeFileSync(out, Buffer.concat([h, j, h2, ...parts])); console.log('total', tris, 'tris', 28 + j.length + len, 'bytes');
