// The contract of a 3D body (public/sdk/body.js): what the office takes, what it says of it, and every refusal.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BONES, LIMITS, checkBody, pictureSize, readBody } from '../public/sdk/body.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createSim } from '../public/sim.js';
import { buildScene } from '../public/scene.js';
import { t as t9n } from '../public/i18n.js';
import { exportCharacter, parseCharacter } from '../public/character.js';
import { bodyReport } from '../server/bodies.js';
import { startServer } from '../server/server.js';
import { glb, makeBody, png } from './fixtures/body.mjs';

const codes = (bytes) => checkBody(bytes).errors.map((e) => e.code);

test('a VRM 1.0, a VRM 0.x and a .glb with known names are the same body', () => {
  const all = ['vrm1', 'vrm0', 'glb'].map((k) => checkBody(makeBody(k)));
  for (const r of all) { assert.deepEqual(r.errors, []); assert.equal(r.ok, true); }
  const [one, zero, plain] = all.map((r) => r.about);
  assert.deepEqual([one.kind, zero.kind, plain.kind], ['vrm1', 'vrm0', 'glb']);
  assert.deepEqual([one.front, zero.front, plain.front], [1, -1, 1]);
  for (const a of [zero, plain]) { assert.deepEqual(a.bones, one.bones); assert.deepEqual(a.faces, one.faces); assert.equal(a.tall, one.tall); }
  for (const b of BONES) assert.ok(Number.isInteger(one.bones[b]), b);
  assert.deepEqual([one.name, one.author, one.use, one.share], ['Boxy', 'The office', 'everyone', true]);
  assert.deepEqual([plain.use, plain.share], [null, null]); // it does not say
  assert.ok(one.tall > 1.6 && one.tall < 1.8, String(one.tall));
  // all of it is JSON: it is kept and sent as it is
  assert.deepEqual(JSON.parse(JSON.stringify(one)), one);
});

test('an engine reads its numbers and its pictures from it', () => {
  const b = readBody(makeBody()), p = b.gltf.meshes[0].primitives[0];
  assert.equal(b.read(p.attributes.POSITION).size, 3);
  assert.equal(b.read(p.indices).array.length % 3, 0);
  assert.deepEqual(pictureSize(b.image(0).bytes), { w: 8, h: 8 });
});

test('a sparse shape is read whole', () => {
  // a file with its own bytes: which point (2) and where it goes
  const bytes = Buffer.alloc(16); bytes.writeUInt16LE(2, 0); [1.5, 2.5, 3.5].forEach((v, i) => bytes.writeFloatLE(v, 4 + i * 4));
  const whole = makeBody(), size = new DataView(whole.buffer).getUint32(12, true), gltf = JSON.parse(new TextDecoder().decode(whole.subarray(20, 20 + size))), bin = Buffer.from(whole.subarray(28 + size)), at = bin.length;
  gltf.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: 2 }, { buffer: 0, byteOffset: at + 4, byteLength: 12 });
  const n = gltf.accessors.push({ componentType: 5126, type: 'VEC3', count: 4, sparse: { count: 1, indices: { bufferView: gltf.bufferViews.length - 2, componentType: 5123 }, values: { bufferView: gltf.bufferViews.length - 1 } } }) - 1;
  assert.deepEqual([...readBody(glb(gltf, Buffer.concat([bin, bytes]))).read(n).array], [0, 0, 0, 0, 0, 0, 1.5, 2.5, 3.5, 0, 0, 0]);
});

test('what it needs and does not have is said by its name', () => {
  const lacks = checkBody(makeBody('vrm1', (g) => { delete g.extensions.VRMC_vrm.humanoid.humanBones.leftHand; }));
  assert.deepEqual(lacks.errors, [{ code: 'bones', missing: ['leftHand'] }]);
  assert.deepEqual(codes(makeBody('vrm1', (g) => { g.extensions.VRMC_vrm.humanoid.humanBones.leftHand.node = 0; })), ['twice']);
  assert.deepEqual(codes(makeBody('vrm1', (g) => { const h = g.extensions.VRMC_vrm.humanoid.humanBones; [h.leftHand, h.leftUpperArm] = [h.leftUpperArm, h.leftHand]; })), ['chain', 'chain']);
  assert.deepEqual(codes(makeBody('vrm1', (g) => { g.skins = []; for (const p of g.meshes[0].primitives) delete p.attributes.JOINTS_0; })), ['skin']);
  assert.deepEqual(codes(makeBody('vrm1', (g) => { g.nodes[0].rotation = [1, 0, 0, 0]; })), ['standing']);
});

test('nothing outside of the file, nor what the office cannot open', () => {
  assert.deepEqual(codes(makeBody('vrm1', (g) => { g.images[0] = { uri: 'https://example.com/a.png' }; })), ['outside']);
  assert.deepEqual(checkBody(makeBody('vrm1', (g) => { g.extensionsRequired = ['KHR_draco_mesh_compression']; })).errors, [{ code: 'extension', name: 'KHR_draco_mesh_compression' }]);
  assert.deepEqual(codes(new TextEncoder().encode('{"asset":{"version":"2.0"}}   ')), ['format']);
});

test('a broken file is refused, never a crash', () => {
  const whole = makeBody();
  for (const cut of [0, 3, 12, 19, 40, 900, whole.length - 200]) assert.equal(checkBody(whole.slice(0, cut)).ok, false, String(cut));
  for (const wrong of [
    (g) => { g.accessors[0].count = 1e6; }, (g) => { g.bufferViews[0].byteOffset = 1e9; }, (g) => { g.bufferViews[0].byteOffset = -8; }, (g) => { g.nodes[2].children = [0]; }, (g) => { g.nodes[0].children = [99]; },
    (g) => { g.skins[0].joints[0] = 99; }, (g) => { g.meshes[0].primitives[0].mode = 1; }, (g) => { g.accessors[0].componentType = 7; }, (g) => { g.nodes = 7; }, (g) => { g.meshes = [null]; },
  ]) assert.equal(checkBody(makeBody('vrm1', wrong)).ok, false, String(wrong));
  assert.equal(checkBody(glb([], Buffer.alloc(4))).ok, false);
});

test('what weighs too much is refused with its number; what is heavy is told', () => {
  const many = checkBody(makeBody('vrm1', (g) => { g.materials = Array.from({ length: LIMITS.materials.most + 1 }, () => ({})); }));
  assert.deepEqual(many.errors, [{ code: 'materials', is: 33, most: 32 }]);
  const some = checkBody(makeBody('vrm1', (g) => { g.materials.push({}, {}, {}, {}); }));
  assert.equal(some.ok, true);
  assert.deepEqual(some.warnings, [{ code: 'materials', is: 9, light: 8 }]);
  assert.deepEqual(codes(new Uint8Array(LIMITS.bytes.most + 1)), ['bytes']);
});

test('without faces or with the arms down it is a body too, and it says so', () => {
  const r = checkBody(makeBody('glb', (g) => { delete g.meshes[0].extras; }));
  assert.deepEqual([r.ok, r.warnings.map((w) => w.code)], [true, ['face']]);
});

test('the size of a picture, from its first bytes', () => {
  assert.deepEqual(pictureSize(png(16, [1, 2, 3])), { w: 16, h: 16 });
  assert.deepEqual(pictureSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 32, 0, 64, 1, 0])), { w: 64, h: 32 });
  assert.equal(pictureSize(Uint8Array.from([1, 2, 3])), null);
});

const temp = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dto-bodies-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };

test('the office checks a body, keeps it by what it contains, and a character wears it', async (t) => {
  const dir = temp(t), app = await startServer({ port: 0, socket: null, db: path.join(dir, 'office.db'), weather: false, kernel: { autostart: false } });
  t.after(() => app.close());
  const ask = async (method, p, body) => { const r = await fetch(`${app.url}${p}`, { method, body, headers: typeof body === 'string' ? { 'content-type': 'application/json' } : {} }); return { status: r.status, ...(await r.json()) }; };
  const bytes = makeBody('glb'), added = await ask('POST', '/v1/bodies?name=my_friend.glb', bytes);
  assert.equal(added.status, 201);
  assert.equal(added.body.name, 'my friend'); // its file's: it does not say its own
  const { id } = added.body;
  assert.equal((await ask('POST', '/v1/bodies?name=other.glb', bytes)).body.id, id); // the same one, once
  assert.equal((await ask('GET', '/v1/bodies')).bodies.length, 1);
  const file = await fetch(`${app.url}/bodies/${id}.glb`);
  assert.equal(file.headers.get('content-type'), 'model/gltf-binary');
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);

  const bad = await ask('POST', '/v1/bodies?name=x.glb', new Uint8Array(100));
  assert.deepEqual([bad.status, bad.ok, bad.errors.length], [422, false, 1]);
  assert.equal((await fetch(`${app.url}/bodies/..%2f..%2foffice.db`)).status, 404);

  const put = await ask('PUT', '/v1/settings', JSON.stringify({ appearance: { qa: { body: id } } }));
  assert.equal(put.ok, true);
  assert.equal((await ask('GET', '/v1/characters/qa')).body, id);
  assert.equal((await ask('PUT', '/v1/settings', JSON.stringify({ appearance: { qa: { body: '../x' } } }))).ok, false);

  // a character made of data wears one too; it is not of their recipe
  const who = (await ask('GET', '/v1/crew')).crew[0].id;
  assert.equal((await ask('PUT', `/v1/crew/${who}/body`, JSON.stringify({ body: 'ffffffffffffffff' }))).status, 404);
  const worn = await ask('PUT', `/v1/crew/${who}/body`, JSON.stringify({ body: id }));
  assert.equal(worn.character.look.body, id);
  assert.equal(worn.character.recipe.look.body, undefined);

  assert.equal((await ask('DELETE', `/v1/bodies/${id}`)).bodies.length, 0);
  assert.equal((await fetch(`${app.url}/bodies/${id}.glb`)).status, 404);
});

test('the scene says who wears one, and another body does not move them from their place', () => {
  const sim = createSim({ extras: false, present: true }), id = '0123456789abcdef', x = { id: 'crew:a', look: { name: 'Ana', body: id } };
  sim.setResidents([x]);
  const them = () => buildScene(sim).visitors[0], before = them();
  assert.equal(before.cfg.body, id);
  assert.equal(buildScene(sim).team.qa.cfg.body, null);
  sim.setResidents([{ ...x, look: { name: 'Ana' } }]);
  assert.deepEqual([them().cfg.body, them().x, them().y], [null, before.x, before.y]);
});

test('a shared character carries the fingerprint of its body, never the file', () => {
  const id = '0123456789abcdef';
  assert.equal(parseCharacter(exportCharacter('qa', { body: id })).look.body, id);
  assert.equal('body' in exportCharacter('qa', {}), false);
  assert.equal(parseCharacter({ ...exportCharacter('qa', {}), body: 'https://example.com/x.vrm' }).look.body, undefined);
});

test('every refusal and every warning is said in words', () => {
  for (const code of ['format', 'broken', 'bytes', 'extension', 'outside', 'bones', 'twice', 'chain', 'skin', 'standing', 'picture', 'triangles', 'texture', 'materials', 'joints']) assert.ok(!t9n(`body.errors.${code}`).startsWith('body.'), code);
  for (const code of [...Object.keys(LIMITS), 'arms', 'face', 'springs']) assert.ok(!t9n(`body.warnings.${code}`).startsWith('body.'), code);
  assert.match(bodyReport(makeBody('vrm1', (g) => { delete g.extensions.VRMC_vrm.humanoid.humanBones.head; })).errors[0], /head/);
});

test('from a terminal, `bodies check` needs no office', (t) => {
  const dir = temp(t), good = path.join(dir, 'a.vrm'), wrong = path.join(dir, 'b.vrm'), cli = fileURLToPath(new URL('../bin/dev-team-office.js', import.meta.url));
  fs.writeFileSync(good, makeBody()); fs.writeFileSync(wrong, 'no');
  const run = (...a) => spawnSync(process.execPath, [cli, 'bodies', ...a], { encoding: 'utf8', env: { ...process.env, HOME: dir, DEV_TEAM_OFFICE_DB: path.join(dir, 'o.db'), DEV_TEAM_OFFICE_URL: 'http://127.0.0.1:9', DEV_TEAM_OFFICE_LANG: 'en' } });
  assert.deepEqual([run('check', good).status, run('check', wrong).status], [0, 1]);
  const add = run('add', good, '--role', 'qa');
  assert.equal(add.status, 0, add.stderr);
  assert.match(run('list').stdout, /Boxy · The office/);
});
