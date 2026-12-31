// A 3D body made here, to test the contract (public/sdk/body.js) and to look at one in an engine without anyone's file: a
// small person of boxes, with their bones, their weights, two faces (blink, talk) and a picture for their skin.
//
//   node test/fixtures/body.mjs out.vrm [vrm1|vrm0|glb]     writes it

import fs from 'node:fs';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

/** Where each bone is, for someone 1.7 m tall with their arms out, looking at +z (left is +x). */
const AT = { hips: [0, 0.92, 0], spine: [0, 1.02, 0], chest: [0, 1.16, 0], neck: [0, 1.42, 0], head: [0, 1.5, 0] };
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck' };
for (const [s, k] of [['left', 1], ['right', -1]]) {
  Object.assign(AT, { [`${s}Shoulder`]: [0.05 * k, 1.36, 0], [`${s}UpperArm`]: [0.17 * k, 1.36, 0], [`${s}LowerArm`]: [0.43 * k, 1.36, 0], [`${s}Hand`]: [0.67 * k, 1.36, 0], [`${s}UpperLeg`]: [0.09 * k, 0.88, 0], [`${s}LowerLeg`]: [0.09 * k, 0.48, 0], [`${s}Foot`]: [0.09 * k, 0.08, 0] });
  Object.assign(PARENT, { [`${s}Shoulder`]: 'chest', [`${s}UpperArm`]: `${s}Shoulder`, [`${s}LowerArm`]: `${s}UpperArm`, [`${s}Hand`]: `${s}LowerArm`, [`${s}UpperLeg`]: 'hips', [`${s}LowerLeg`]: `${s}UpperLeg`, [`${s}Foot`]: `${s}LowerLeg` });
}
const NAMES = Object.keys(AT);
/** What Mixamo calls them. */
const MIXAMO = { chest: 'Spine1' };
for (const [s, S] of [['left', 'Left'], ['right', 'Right']]) Object.assign(MIXAMO, { [`${s}Shoulder`]: `${S}Shoulder`, [`${s}UpperArm`]: `${S}Arm`, [`${s}LowerArm`]: `${S}ForeArm`, [`${s}Hand`]: `${S}Hand`, [`${s}UpperLeg`]: `${S}UpLeg`, [`${s}LowerLeg`]: `${S}Leg`, [`${s}Foot`]: `${S}Foot` });

/** Its boxes: [bone, middle, size, material]; `face`: the shape that closes or opens it. */
const boxes = () => {
  const b = [
    ['hips', [0, 0.94, 0], [0.3, 0.2, 0.19], 2], ['spine', [0, 1.09, 0], [0.29, 0.16, 0.18], 1], ['chest', [0, 1.27, 0], [0.34, 0.24, 0.2], 1], ['neck', [0, 1.44, 0], [0.09, 0.1, 0.09], 0],
    ['head', [0, 1.61, 0.01], [0.23, 0.25, 0.23], 0], ['head', [0, 1.73, -0.01], [0.26, 0.09, 0.27], 3], ['head', [0, 1.6, -0.12], [0.26, 0.26, 0.06], 3],
    ['head', [0.055, 1.62, 0.125], [0.035, 0.045, 0.012], 4, 'blink'], ['head', [-0.055, 1.62, 0.125], [0.035, 0.045, 0.012], 4, 'blink'], ['head', [0, 1.54, 0.125], [0.07, 0.012, 0.012], 4, 'talk'],
  ];
  for (const [s, k] of [['left', 1], ['right', -1]]) {
    b.push([`${s}UpperArm`, [0.3 * k, 1.36, 0], [0.27, 0.095, 0.095], 1], [`${s}LowerArm`, [0.55 * k, 1.36, 0], [0.25, 0.08, 0.08], 0], [`${s}Hand`, [0.73 * k, 1.36, 0], [0.13, 0.035, 0.085], 0], [`${s}Hand`, [0.69 * k, 1.355, 0.055], [0.035, 0.03, 0.05], 0],
      [`${s}UpperLeg`, [0.09 * k, 0.68, 0], [0.13, 0.42, 0.14], 2], [`${s}LowerLeg`, [0.09 * k, 0.28, 0], [0.11, 0.42, 0.12], 2], [`${s}Foot`, [0.09 * k, 0.04, 0.05], [0.11, 0.08, 0.25], 4]);
  }
  return b;
};
const COLORS = [[1, 1, 1, 1], [0.1, 0.45, 0.42, 1], [0.12, 0.14, 0.22, 1], [0.35, 0.12, 0.05, 1], [0.03, 0.03, 0.04, 1]];

/** A picture of one color, as PNG. */
export function png(side, [r, g, b]) {
  const crc = (d) => { let c = -1; for (const x of d) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return (c ^ -1) >>> 0; };
  const chunk = (type, d) => { const t = Buffer.concat([Buffer.from(type), d]), o = Buffer.alloc(t.length + 8); o.writeUInt32BE(d.length); t.copy(o, 4); o.writeUInt32BE(crc(t), t.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(side); head.writeUInt32BE(side, 4); head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({ length: side }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: side }, () => [r, g, b]).flat())])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** A .glb from its two parts. */
export function glb(gltf, bin) {
  const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]), j = pad(Buffer.from(JSON.stringify(gltf)), 32), d = pad(Buffer.from(bin), 0), n = (...v) => { const o = Buffer.alloc(v.length * 4); v.forEach((x, i) => o.writeUInt32LE(x, i * 4)); return o; };
  return new Uint8Array(Buffer.concat([n(0x46546c67, 2, 28 + j.length + d.length, j.length, 0x4e4f534a), j, n(d.length, 0x004e4942), d]));
}

/**
 * @param kind    'vrm1' (looks at +z), 'vrm0' (at -z) or 'glb' (Mixamo's names)
 * @param change  (gltf) => { … }: something else in it, or wrong
 */
export function makeBody(kind = 'vrm1', change = () => {}) {
  const turn = kind === 'vrm0' ? -1 : 1, at = Object.fromEntries(NAMES.map((n) => [n, [AT[n][0] * turn, AT[n][1], AT[n][2] * turn]]));
  const parts = [], views = [], accessors = [];
  let size = 0;
  const view = (b) => { const d = Buffer.from(b.buffer, b.byteOffset, b.byteLength); views.push({ buffer: 0, byteOffset: size, byteLength: d.length }); parts.push(d, Buffer.alloc((4 - (d.length % 4)) % 4)); size += d.length + ((4 - (d.length % 4)) % 4); return views.length - 1; };
  const put = (array, componentType, type, count, extra = {}) => accessors.push({ bufferView: view(array), componentType, type, count, ...extra }) - 1;

  const primitives = COLORS.map((_, material) => {
    const pos = [], nor = [], uv = [], joints = [], weights = [], index = [], faces = { blink: [], talk: [] };
    for (const [bone, mid, dim, m, face] of boxes()) {
      if (m !== material) continue;
      for (let axis = 0; axis < 3; axis++) for (const s of [1, -1]) {
        const u = (axis + 1) % 3, v = (axis + 2) % 3, from = pos.length / 3;
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const p = [...mid], n = [0, 0, 0];
          p[axis] += (s * dim[axis]) / 2; p[u] += (a * dim[u]) / 2; p[v] += (b * dim[v]) / 2; n[axis] = s;
          pos.push(p[0] * turn, p[1], p[2] * turn); nor.push(n[0] * turn, n[1], n[2] * turn); uv.push((a + 1) / 2, (b + 1) / 2); joints.push(NAMES.indexOf(bone), 0, 0, 0); weights.push(1, 0, 0, 0);
          faces.blink.push(0, face === 'blink' ? (mid[1] - p[1]) * 0.85 : 0, 0); faces.talk.push(0, face === 'talk' ? (p[1] - mid[1]) * 4 : 0, 0);
        }
        index.push(...(s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => i + from));
      }
    }
    const count = pos.length / 3, lo = [0, 1, 2].map((q) => Math.min(...pos.filter((_, i) => i % 3 === q))), hi = [0, 1, 2].map((q) => Math.max(...pos.filter((_, i) => i % 3 === q)));
    const vec = (a, t = 'VEC3', extra) => put(new Float32Array(a), 5126, t, count, extra);
    return {
      material, indices: put(new Uint16Array(index), 5123, 'SCALAR', index.length),
      attributes: { POSITION: vec(pos, 'VEC3', { min: lo, max: hi }), NORMAL: vec(nor), TEXCOORD_0: vec(uv, 'VEC2'), JOINTS_0: put(new Uint8Array(joints), 5121, 'VEC4', count), WEIGHTS_0: vec(weights, 'VEC4') },
      targets: [{ POSITION: vec(faces.blink) }, { POSITION: vec(faces.talk) }],
    };
  });
  const back = new Float32Array(NAMES.flatMap((n) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[n][0], -at[n][1], -at[n][2], 1]));
  const nodes = NAMES.map((n) => ({ name: kind === 'glb' ? `mixamorig:${MIXAMO[n] || n[0].toUpperCase() + n.slice(1)}` : `J_${n}`, translation: at[n].map((v, q) => v - (PARENT[n] ? at[PARENT[n]][q] : 0)), children: NAMES.map((c, i) => [c, i]).filter(([c]) => PARENT[c] === n).map(([, i]) => i) }));
  for (const n of nodes) if (!n.children.length) delete n.children;
  const body = nodes.push({ name: 'Body', mesh: 0, skin: 0 }) - 1, picture = view(png(8, [236, 188, 150]));
  const gltf = {
    asset: { version: '2.0', generator: 'dev-team-office test' }, scene: 0, scenes: [{ nodes: [0, body] }], nodes,
    meshes: [{ primitives, extras: { targetNames: ['Blink', 'mouthOpen'] } }], skins: [{ joints: NAMES.map((_, i) => i), inverseBindMatrices: put(back, 5126, 'MAT4', NAMES.length) }],
    materials: COLORS.map((c, i) => ({ pbrMetallicRoughness: { baseColorFactor: c, metallicFactor: 0, ...(i ? {} : { baseColorTexture: { index: 0 } }) } })),
    textures: [{ source: 0 }], images: [{ bufferView: picture, mimeType: 'image/png' }],
  };
  const bones = NAMES.map((n, i) => [n, i]);
  if (kind === 'vrm1') {
    gltf.extensionsUsed = ['VRMC_vrm'];
    gltf.extensions = { VRMC_vrm: { specVersion: '1.0', meta: { name: 'Boxy', authors: ['The office'], licenseUrl: 'https://vrm.dev/licenses/1.0/', avatarPermission: 'everyone', allowRedistribution: true }, humanoid: { humanBones: Object.fromEntries(bones.map(([n, node]) => [n, { node }])) }, expressions: { preset: { blink: { morphTargetBinds: [{ node: body, index: 0, weight: 1 }] }, aa: { morphTargetBinds: [{ node: body, index: 1, weight: 1 }] } } } } };
  } else if (kind === 'vrm0') {
    gltf.extensionsUsed = ['VRM'];
    gltf.extensions = { VRM: { meta: { title: 'Boxy', author: 'The office', allowedUserName: 'Everyone', licenseName: 'CC0' }, humanoid: { humanBones: bones.map(([bone, node]) => ({ bone, node })) }, blendShapeMaster: { blendShapeGroups: [{ presetName: 'blink', binds: [{ mesh: 0, index: 0, weight: 100 }] }, { presetName: 'a', binds: [{ mesh: 0, index: 1, weight: 100 }] }] } } };
  }
  gltf.accessors = accessors; gltf.bufferViews = views; gltf.buffers = [{ byteLength: size }];
  change(gltf);
  return glb(gltf, Buffer.concat(parts));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) fs.writeFileSync(process.argv[2], makeBody(process.argv[3] || 'vrm1'));
