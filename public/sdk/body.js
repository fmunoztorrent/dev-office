// The contract of a 3D body: the file someone brings (made in VRoid Studio, Blender, Mixamo…) so that a character of the
// office is drawn with it. It says what the file must have, checks it, and hands it over already understood: which node
// is each bone, which shapes are each face, which way it looks and how tall it is. What an engine gets is the same
// whatever the file was.
//
//   the file     one binary glTF 2.0 with everything inside: a VRM (1.0 or 0.x) or a .glb whose bones have known names
//   the body     a person: the 15 bones of BONES (the ones a VRM must have), with their weights on the mesh
//   the weight   LIMITS: what a phone with ten of them can draw
//   the pose     arms out (a T or an A). Its animations, if any, are not used: the office moves it (it types, walks, sits)
//   never        code, addresses, or files outside of it: it is data, read here and drawn
//
//   checkBody(bytes)  → { ok, errors: [{ code, … }], warnings: [{ code, … }], about }    about: what to say of it, as JSON
//   readBody(bytes)   → { ok, errors, warnings, about, gltf, read(accessor), image(i) }   what an engine draws it from
//
// Plain JavaScript over bytes, without DOM or dependencies: the office, the CLI, an engine (host.kit.readBody) and anyone's
// tools make the same check. Types: body.d.ts. The guide: docs/bodies.md.

export const BODY_SDK = 1;

/** The bones it must have, as VRM names them. */
export const BONES = Object.freeze(['hips', 'spine', 'head',
  'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot']);
/** And the ones that are used if it has them. */
export const MORE_BONES = Object.freeze(['chest', 'upperChest', 'neck', 'leftShoulder', 'rightShoulder', 'leftToes', 'rightToes', 'leftEye', 'rightEye']);
/** Its faces: what it does with it. All of them optional: without them it neither blinks nor moves its mouth. */
export const FACES = Object.freeze(['blink', 'talk', 'happy', 'sad']);

/** What it may weigh: over `most`, it is not a body for the office; over `light`, it is told (a phone will feel it). */
export const LIMITS = Object.freeze({
  bytes: { light: 10 * 1024 * 1024, most: 20 * 1024 * 1024 },
  triangles: { light: 30000, most: 70000 },
  texture: { light: 2048, most: 4096 }, // the side of its largest picture, in pixels
  materials: { light: 8, most: 32 },
  joints: { light: 128, most: 512 },
});

/** The extensions a file may need to be read. Any other it requires (a compression, mostly) is one the office cannot open. */
const KNOWN = new Set(['VRM', 'VRMC_vrm', 'VRMC_springBone', 'VRMC_node_constraint', 'VRMC_materials_mtoon', 'VRMC_materials_hdr_emissiveMultiplier',
  'KHR_materials_unlit', 'KHR_materials_emissive_strength', 'KHR_texture_transform']);
/** Bones by the names other tools give them (without their prefix, in lowercase, only letters and digits). */
const ALIASES = {
  hips: 'hips', pelvis: 'hips', spine: 'spine', spine1: 'chest', spine2: 'upperChest', chest: 'chest', upperchest: 'upperChest', neck: 'neck', head: 'head',
};
for (const [s, S] of [['left', 'l'], ['right', 'r']]) {
  for (const [bone, names] of Object.entries({
    Shoulder: ['shoulder'], UpperArm: ['arm', 'upperarm'], LowerArm: ['forearm', 'lowerarm'], Hand: ['hand'],
    UpperLeg: ['upleg', 'upperleg', 'thigh'], LowerLeg: ['leg', 'lowerleg', 'shin', 'calf'], Foot: ['foot'], Toes: ['toebase', 'toes'],
  })) for (const n of names) for (const k of [`${s}${n}`, `${n}${s}`, `${n}${S}`]) ALIASES[k] ??= `${s}${bone}`;
}
const boneNamed = (name) => ALIASES[String(name || '').replace(/^.*[:|]/, '').replace(/^mixamorig\d*/i, '').toLowerCase().replace(/[^a-z0-9]/g, '')] || null;
/** Faces by the names of a glb's shapes. */
const SHAPES = { blink: /^(blink|eyes?_?closed?)$/i, talk: /^(aa?|mouth_?open|jaw_?open|viseme_aa)$/i, happy: /^(happy|joy|smile|mouth_?smile)$/i, sad: /^(sad|sorrow|frown|mouth_?frown)$/i };

const COMPONENT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const words = (v, max = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const webPage = (v) => (typeof v === 'string' && /^https?:\/\/[^\s"'<>]+$/.test(v) && v.length < 500 ? v : null);

/** A refusal: `code` (docs/bodies.md lists them) and what it is about. */
class Bad extends Error { constructor(code, about = {}) { super(code); Object.assign(this, { code, about }); } }
const bad = (code, about) => { throw new Bad(code, about); };

/** The two parts of a .glb: its JSON and its bytes. */
function open(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) bad('format');
  if (view.getUint32(4, true) !== 2) bad('format');
  let at = 12, gltf = null, bin = null;
  while (at + 8 <= bytes.byteLength) {
    const size = view.getUint32(at, true), type = view.getUint32(at + 4, true);
    if (at + 8 + size > bytes.byteLength) bad('broken', { what: 'chunk' });
    const part = bytes.subarray(at + 8, at + 8 + size);
    if (type === 0x4e4f534a && !gltf) { try { gltf = JSON.parse(new TextDecoder().decode(part)); } catch { bad('broken', { what: 'json' }); } } else if (type === 0x004e4942 && !bin) bin = part;
    at += 8 + size + ((4 - (size % 4)) % 4);
  }
  if (!isObj(gltf)) bad('broken', { what: 'json' });
  return { gltf, bin: bin || new Uint8Array(0) };
}

/** Reads an accessor of the file as numbers, whatever way they are kept. Never outside of its bytes. */
function reader(gltf, bin) {
  const slice = (index, from, count, size, Type, step = 0) => {
    const v = gltf.bufferViews?.[index];
    if (!v || (v.buffer || 0) !== 0) bad('broken', { what: 'bufferView' });
    const each = size * Type.BYTES_PER_ELEMENT, stride = step || each, start = (v.byteOffset || 0) + (from || 0);
    if (!(count >= 0) || !(start >= 0) || (count && start + stride * (count - 1) + each > Math.min(bin.byteLength, (v.byteOffset || 0) + v.byteLength))) bad('broken', { what: 'accessor' });
    const out = new Type(count * size), raw = new Uint8Array(out.buffer);
    if (stride === each) raw.set(bin.subarray(start, start + each * count));
    else for (let i = 0; i < count; i++) raw.set(bin.subarray(start + i * stride, start + i * stride + each), i * each);
    return out;
  };
  return (i) => {
    const a = gltf.accessors?.[i], Type = COMPONENT[a?.componentType], size = SIZE[a?.type];
    if (!a || !Type || !size || !Number.isInteger(a.count) || a.count < 0 || a.count > 4e6) bad('broken', { what: 'accessor' });
    const array = a.bufferView === undefined ? new Type(a.count * size) : slice(a.bufferView, a.byteOffset, a.count, size, Type, gltf.bufferViews?.[a.bufferView]?.byteStride);
    if (a.sparse) {
      const { count, indices, values } = a.sparse, At = COMPONENT[indices?.componentType];
      if (!At || !(count <= a.count)) bad('broken', { what: 'sparse' });
      const where = slice(indices.bufferView, indices.byteOffset, count, 1, At), what = slice(values?.bufferView, values?.byteOffset, count, size, Type);
      for (let n = 0; n < count; n++) { if (where[n] >= a.count) bad('broken', { what: 'sparse' }); for (let q = 0; q < size; q++) array[where[n] * size + q] = what[n * size + q]; }
    }
    return { array, size, count: a.count, normalized: !!a.normalized };
  };
}

/** The size of a PNG or a JPEG, from its first bytes: { w, h } or null. */
export function pictureSize(b) {
  const at = (i) => (b[i] << 8) | b[i + 1];
  if (b[0] === 0x89 && b[1] === 0x50 && b.length > 24) return { w: at(16) * 65536 + at(18), h: at(20) * 65536 + at(22) };
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: at(i + 5), w: at(i + 7) };
    i += m === 0xff ? 1 : m === 0x01 || (m >= 0xd0 && m <= 0xd8) ? 2 : 2 + at(i + 2);
  }
  return null;
}

/** Where each node is when nobody moves it, from the feet of the whole model: [x, y, z] by node. Also who its parent is. */
function rest(gltf) {
  const nodes = list(gltf.nodes), parent = nodes.map(() => -1), where = nodes.map(() => null);
  nodes.forEach((n, i) => { for (const c of list(n?.children)) { if (!nodes[c] || parent[c] !== -1 || c === i) bad('broken', { what: 'nodes' }); parent[c] = i; } });
  const local = (n) => {
    if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix;
    const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [a, b, c] = n.scale || [1, 1, 1], [p, q, r] = n.translation || [0, 0, 0];
    return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
      2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, p, q, r, 1];
  };
  const times = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const world = (i, deep = 0) => {
    if (where[i]) return where[i];
    if (deep > nodes.length) bad('broken', { what: 'nodes' }); // a circle
    const own = local(nodes[i] || {});
    where[i] = parent[i] < 0 ? own : times(world(parent[i], deep + 1), own);
    return where[i];
  };
  return { parent, at: (i) => world(i).slice(12, 15) };
}

function bonesOf(gltf, kind) {
  const out = {}, put = (name, node) => { if ((BONES.includes(name) || MORE_BONES.includes(name)) && Number.isInteger(node) && gltf.nodes?.[node] && out[name] === undefined) out[name] = node; };
  if (kind === 'vrm1') for (const [name, b] of Object.entries(gltf.extensions.VRMC_vrm.humanoid?.humanBones || {})) put(name, b?.node);
  else if (kind === 'vrm0') for (const b of list(gltf.extensions.VRM.humanoid?.humanBones)) put(b?.bone, b?.node);
  else {
    // only what moves a mesh: another node may have the same name
    const joints = new Set(list(gltf.skins).flatMap((s) => list(s.joints)));
    list(gltf.nodes).forEach((n, i) => { if (joints.has(i)) put(boneNamed(n?.name), i); });
  }
  return out;
}

/** The faces: { blink: [{ mesh, target, weight }] … }, with `weight` from 0 to 1. */
function facesOf(gltf, kind) {
  const out = {}, add = (face, mesh, target, weight) => {
    const m = gltf.meshes?.[mesh], n = list(m?.primitives?.[0]?.targets).length;
    if (m && Number.isInteger(target) && target >= 0 && target < n && weight > 0) (out[face] ||= []).push({ mesh, target, weight: Math.min(1, weight) });
  };
  if (kind === 'vrm1') {
    const preset = gltf.extensions.VRMC_vrm.expressions?.preset || {};
    for (const [face, name] of Object.entries({ blink: 'blink', talk: 'aa', happy: 'happy', sad: 'sad' })) for (const b of list(preset[name]?.morphTargetBinds)) add(face, gltf.nodes?.[b?.node]?.mesh, b?.index, b?.weight);
  } else if (kind === 'vrm0') {
    const groups = list(gltf.extensions.VRM.blendShapeMaster?.blendShapeGroups);
    for (const [face, name] of Object.entries({ blink: 'blink', talk: 'a', happy: 'joy', sad: 'sorrow' })) for (const g of groups) if (String(g?.presetName).toLowerCase() === name) for (const b of list(g.binds)) add(face, b?.mesh, b?.index, b?.weight / 100);
  } else {
    list(gltf.meshes).forEach((m, i) => list(m?.extras?.targetNames).forEach((name, n) => { for (const f of FACES) if (SHAPES[f].test(String(name))) add(f, i, n, 1); }));
  }
  return out;
}

/** Whose it is and what they let you do with it, as the file says it (`null`: it does not say). */
function creditOf(gltf, kind) {
  if (kind === 'vrm1') {
    const m = gltf.extensions.VRMC_vrm.meta || {};
    return { name: words(m.name), author: words(list(m.authors).filter((x) => typeof x === 'string').join(', ')), license: webPage(m.licenseUrl), use: { onlyAuthor: 'author', onlySeparatelyLicensedPerson: 'allowed', everyone: 'everyone' }[m.avatarPermission || 'onlyAuthor'] || 'author', share: m.allowRedistribution === true };
  }
  if (kind === 'vrm0') {
    const m = gltf.extensions.VRM.meta || {};
    return { name: words(m.title), author: words(m.author), license: webPage(m.otherLicenseUrl) || words(m.licenseName), use: { OnlyAuthor: 'author', ExplicitlyLicensedPerson: 'allowed', Everyone: 'everyone' }[m.allowedUserName] || null, share: /^(CC0|CC_BY)/.test(String(m.licenseName)) };
  }
  return { name: null, author: words(gltf.asset?.copyright), license: null, use: null, share: null };
}

/**
 * Opens a body and checks it against the contract.
 * @param input  its bytes (Uint8Array or ArrayBuffer)
 */
export function readBody(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input), errors = [], warnings = [];
  const no = (code, about = {}) => errors.push({ code, ...about });
  try {
    if (bytes.byteLength > LIMITS.bytes.most) bad('bytes', { is: bytes.byteLength, most: LIMITS.bytes.most });
    const { gltf, bin } = open(bytes), read = reader(gltf, bin);
    for (const x of list(gltf.extensionsRequired)) if (!KNOWN.has(x)) no('extension', { name: String(x).slice(0, 60) });
    // everything inside: nothing of it is asked to anyone
    if (list(gltf.buffers).length > 1 || [...list(gltf.buffers), ...list(gltf.images)].some((x) => x?.uri !== undefined)) no('outside');
    if (errors.length) return { ok: false, errors, warnings, about: null };

    const kind = isObj(gltf.extensions?.VRMC_vrm) ? 'vrm1' : isObj(gltf.extensions?.VRM) ? 'vrm0' : 'glb';
    const bones = bonesOf(gltf, kind), missing = BONES.filter((b) => bones[b] === undefined);
    if (missing.length) bad('bones', { missing });
    if (new Set(Object.values(bones)).size !== Object.keys(bones).length) bad('twice');
    // one hangs from the other, as in a body
    const { parent, at } = rest(gltf), under = (a, b) => { for (let i = parent[bones[a]]; i >= 0; i = parent[i]) if (i === bones[b]) return true; return false; };
    const chain = [['spine', 'hips'], ['head', 'spine']];
    for (const s of ['left', 'right']) chain.push([`${s}UpperArm`, 'spine'], [`${s}LowerArm`, `${s}UpperArm`], [`${s}Hand`, `${s}LowerArm`], [`${s}UpperLeg`, 'hips'], [`${s}LowerLeg`, `${s}UpperLeg`], [`${s}Foot`, `${s}LowerLeg`]);
    for (const [a, b] of chain) if (!under(a, b)) no('chain', { bone: a, of: b });

    // what is drawn: its triangles, the bones that move it, its pictures
    const w = { bytes: bytes.byteLength, triangles: 0, texture: 0, materials: list(gltf.materials).length, joints: 0 };
    let moved = false;
    for (const m of list(gltf.meshes)) {
      for (const p of list(m?.primitives)) {
        if ((p.mode ?? 4) !== 4 || p.attributes?.POSITION === undefined) bad('broken', { what: 'mesh' });
        const points = gltf.accessors?.[p.attributes.POSITION]?.count || 0;
        w.triangles += Math.floor((p.indices === undefined ? points : gltf.accessors?.[p.indices]?.count || 0) / 3);
        if (p.attributes.JOINTS_0 !== undefined && p.attributes.WEIGHTS_0 !== undefined) moved = true;
      }
    }
    for (const s of list(gltf.skins)) { w.joints = Math.max(w.joints, list(s.joints).length); if (list(s.joints).some((j) => !gltf.nodes?.[j])) bad('broken', { what: 'skin' }); }
    if (!moved || !w.joints) no('skin');
    const image = (i) => {
      const x = gltf.images?.[i], v = gltf.bufferViews?.[x?.bufferView], from = v?.byteOffset || 0;
      if (!v || from + v.byteLength > bin.byteLength || !(v.byteLength > 0)) bad('broken', { what: 'image' });
      return { bytes: bin.subarray(from, from + v.byteLength), type: x.mimeType };
    };
    // (a preview of the file for a gallery is not drawn)
    const used = new Set(list(gltf.textures).map((x) => x?.source).filter(Number.isInteger));
    for (const i of used) { const s = pictureSize(image(i).bytes); if (!s) no('picture', { n: i }); else w.texture = Math.max(w.texture, s.w, s.h); }
    for (const k of ['triangles', 'texture', 'materials', 'joints']) if (w[k] > LIMITS[k].most) no(k, { is: w[k], most: LIMITS[k].most });
    for (const k of Object.keys(LIMITS)) if (w[k] > LIMITS[k].light && w[k] <= LIMITS[k].most) warnings.push({ code: k, is: w[k], light: LIMITS[k].light });

    // how it stands
    const p = Object.fromEntries(Object.entries(bones).map(([k, n]) => [k, at(n)])), feet = Math.min(p.leftFoot[1], p.rightFoot[1]);
    const front = Math.sign(p.leftUpperLeg[0] - p.rightUpperLeg[0]) || 1, tall = p.head[1] - feet;
    if (!(tall > 0) || !(p.hips[1] > feet + tall * 0.2) || !(p.head[1] > p.hips[1] + tall * 0.1)) no('standing');
    else {
      for (const s of ['left', 'right']) {
        const a = p[`${s}UpperArm`], b = p[`${s}Hand`], out = Math.abs(b[0] - a[0]), long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        if (out < long * 0.35) { warnings.push({ code: 'arms' }); break; }
      }
    }
    const faces = facesOf(gltf, kind);
    if (!faces.blink) warnings.push({ code: 'face' });
    if (gltf.extensions?.VRMC_springBone || list(gltf.extensions?.VRM?.secondaryAnimation?.boneGroups).some((g) => list(g?.bones).length)) warnings.push({ code: 'springs' });
    if (errors.length) return { ok: false, errors, warnings, about: null };
    // (the top of the head is a head over the bone it turns on; in its own units)
    const about = { sdk: BODY_SDK, kind, ...creditOf(gltf, kind), front, tall: +(tall * 1.19).toFixed(4), hips: +(p.hips[1] - feet).toFixed(4), bones, faces, weight: w };
    return { ok: true, errors, warnings, about, gltf, read, image };
  } catch (err) {
    // (whatever is wrong in a file someone brings is the file's fault, and it is told as such)
    errors.push(err instanceof Bad ? { code: err.code, ...err.about } : { code: 'broken', what: String(err?.message || '').slice(0, 120) });
    return { ok: false, errors, warnings, about: null };
  }
}

/** Only the check, without what is needed to draw it. It also reads every number it points to, once. */
export function checkBody(input) {
  const r = readBody(input);
  if (!r.ok) return { ok: false, errors: r.errors, warnings: r.warnings, about: null };
  try {
    for (const m of r.gltf.meshes) for (const p of m.primitives) for (const i of [p.indices, ...Object.values(p.attributes), ...list(p.targets).flatMap((x) => Object.values(x))]) if (i !== undefined) r.read(i);
    for (const s of r.gltf.skins) if (s.inverseBindMatrices !== undefined) r.read(s.inverseBindMatrices);
  } catch (err) { return { ok: false, errors: [{ code: 'broken', what: err.about?.what || '' }], warnings: [], about: null }; }
  return { ok: true, errors: [], warnings: r.warnings, about: r.about };
}
