// Shrinks a sculpted model (the dragon, the giant's cat, the dwarf) for the game: simplifies the dense hide, keeps the small pieces, stores normals, colours and weights as bytes.
// node tools/pack-dragon.mjs <in.glb> <out.glb>
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as S } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
await S.ready;
const KEEP = { hide: 16000, jaw: 2200, trim: 16000, film: 6000, head: 11000, sit: 8000, loaf: 7000, walk: 8500, curl: 7000, crouch: 8000, leap: 8000,
  // the dwarf
  body_tunic: 900, body_belt: 500, body_gold: 120, foot_boot: 500, arm_tunic: 360, arm_belt: 260, arm_skin: 360, head_skin: 900, head_nose: 420, head_beard: 1500, head_stache: 600, head_brow: 300,
  head_white: 260, head_dark: 160, head_lid: 260, head_iron: 800, head_gold: 600, head_horn: 500, head_lamp: 260, head_light: 160 }, N = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }, T = { 5126: Float32Array, 5125: Uint32Array, 5121: Uint8Array };
const [src, out] = process.argv.slice(2), b = readFileSync(src), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)), at = 28 + n;
const read = i => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], A = T[a.componentType], s = b.byteOffset + at + v.byteOffset; return new A(b.buffer.slice(s, s + a.count * N[a.type] * A.BYTES_PER_ELEMENT)); };
const blob = [], views = [], accessors = []; let len = 0, tris = 0;
const put = (arr, type, componentType, target, more = {}) => {
  const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - buf.length % 4) % 4;
  views.push({ buffer: 0, byteOffset: len, byteLength: buf.length, ...(target ? { target } : {}) }); blob.push(buf, Buffer.alloc(pad)); len += buf.length + pad;
  accessors.push({ bufferView: views.length - 1, componentType, type, count: arr.length / N[type], ...more }); return accessors.length - 1;
};
const meshes = g.meshes.map((m, material) => {
  const { attributes: a, indices } = m.primitives[0], pos = read(a.POSITION), nor = read(a.NORMAL), col = read(a.COLOR_0), joint = read(a.JOINTS_0), weight = read(a.WEIGHTS_0);
  let idx = read(indices);
  if (KEEP[m.name]) {
    const attr = new Float32Array(pos.length / 3 * 6); for (let i = 0; i < pos.length / 3; i++) for (let k = 0; k < 3; k++) { attr[i * 6 + k] = nor[i * 3 + k]; attr[i * 6 + 3 + k] = col[i * 4 + k]; }
    [idx] = S.simplifyWithAttributes(idx, pos, 3, attr, 6, [.35, .35, .35, .5, .5, .5], null, KEEP[m.name] * 3, m.name === 'hide' ? .02 : .004, []);
  }
  const map = new Map(), order = [], I = new Uint16Array(idx.length);
  idx.forEach((v, i) => { let j = map.get(v); if (j === undefined) { j = order.length; map.set(v, j); order.push(v); } I[i] = j; });
  const c = order.length, P = new Float32Array(c * 3), O = new Int8Array(c * 4), C = new Uint8Array(c * 4), J = new Uint8Array(c * 4), W = new Uint8Array(c * 4), lo = [9, 9, 9], hi = [-9, -9, -9];
  order.forEach((v, i) => {
    for (let k = 0; k < 3; k++) { P[i * 3 + k] = pos[v * 3 + k]; lo[k] = Math.min(lo[k], P[i * 3 + k]); hi[k] = Math.max(hi[k], P[i * 3 + k]); O[i * 4 + k] = Math.round(nor[v * 3 + k] * 127); C[i * 4 + k] = Math.round(Math.min(1, col[v * 4 + k]) * 255); }
    C[i * 4 + 3] = 255; let left = 255, top = 0;
    for (let k = 0; k < 4; k++) { J[i * 4 + k] = joint[v * 4 + k]; W[i * 4 + k] = Math.round(weight[v * 4 + k] * 255); left -= W[i * 4 + k]; if (W[i * 4 + k] > W[i * 4 + top]) top = k; }
    W[i * 4 + top] += left;
    for (let k = 0; k < 4; k++) if (!W[i * 4 + k]) J[i * 4 + k] = 0;
  });
  tris += I.length / 3; console.log(m.name, read(indices).length / 3, '->', I.length / 3, 'tris', c, 'verts');
  const strided = arr => { const i = put(arr, 'VEC4', arr instanceof Int8Array ? 5120 : 5121, 34962, { normalized: true }); return i; };
  const normal = strided(O); accessors[normal].type = 'VEC3'; views.at(-1).byteStride = 4;
  return { name: m.name, primitives: [{ material, indices: put(I, 'SCALAR', 5123, 34963), attributes: { POSITION: put(P, 'VEC3', 5126, 34962, { min: lo, max: hi }), NORMAL: normal, COLOR_0: strided(C), JOINTS_0: put(J, 'VEC4', 5121, 34962), WEIGHTS_0: strided(W) } }] };
});
const skins = [{ ...g.skins[0], inverseBindMatrices: put(read(g.skins[0].inverseBindMatrices), 'MAT4', 5126) }];
const json = Buffer.from(JSON.stringify({ ...g, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], meshes, skins, accessors, bufferViews: views, buffers: [{ byteLength: len }] }));
const j = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]), h = Buffer.alloc(20), h2 = Buffer.alloc(8);
h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + len, 8); h.writeUInt32LE(j.length, 12); h.writeUInt32LE(0x4E4F534A, 16); h2.writeUInt32LE(len, 0); h2.writeUInt32LE(0x004E4942, 4);
writeFileSync(out, Buffer.concat([h, j, h2, ...blob])); console.log('total', tris, 'tris', 28 + j.length + len, 'bytes');
