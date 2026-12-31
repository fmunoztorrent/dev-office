// The routes as a table (server/router.js): what finds one, what a handler may return and what is refused.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Router, HttpError, compile, reply, result } from '../server/router.js';

const fakeRes = () => ({ writeHead(status) { this.status = status; }, end(text) { this.body = text ? JSON.parse(text) : null; } });
const ask = async (router, method, path) => { const res = fakeRes(); const hit = await router.handle({ req: { method }, res, path }); return hit ? res : null; };

test('una ruta se encuentra por su método y su camino; sus partes llegan con su nombre', async () => {
  const router = new Router().use((route, { say }) => {
    route('GET', '/v1/things', () => ({ things: [say] }));
    route('GET', '/v1/things/:id', ({ params }) => ({ id: params.id }));
    route('GET', '/v1/things/:id/files/:n(\\d+)', ({ params }) => ({ ...params }));
    route('POST', '/v1/things', () => reply(201, { ok: true }));
    route('DELETE', '/v1/things/:id', () => result({ ok: false, status: 409, error: 'en uso' }));
    route('PUT', '/v1/things/:id', () => { throw new HttpError(404, 'no está'); });
    route('GET', '/v1/raw', ({ res }) => { res.writeHead(204); res.end(); });
  }, { say: 'hola' });
  assert.deepEqual((await ask(router, 'GET', '/v1/things')).body, { ok: true, things: ['hola'] });
  assert.deepEqual((await ask(router, 'GET', '/v1/things/a%20b')).body, { ok: true, id: 'a b' });
  assert.deepEqual((await ask(router, 'GET', '/v1/things/x/files/12')).body, { ok: true, id: 'x', n: '12' });
  assert.equal(await ask(router, 'GET', '/v1/things/x/files/doce'), null);
  assert.equal((await ask(router, 'POST', '/v1/things')).status, 201);
  const refused = await ask(router, 'DELETE', '/v1/things/1');
  assert.deepEqual([refused.status, refused.body.error], [409, 'en uso']);
  await assert.rejects(ask(router, 'PUT', '/v1/things/1'), (e) => e.status === 404);
  await assert.rejects(ask(router, 'GET', '/v1/things/%E0%A4%A'), (e) => e.status === 400, 'un camino mal escrito no bota la oficina');
  assert.equal((await ask(router, 'GET', '/v1/raw')).status, 204);
  assert.equal(await ask(router, 'PATCH', '/v1/things'), null);
  assert.equal(await ask(router, 'GET', '/v1/thingsx'), null);
  assert.equal(router.all().length, 7);
});

test('dos partes de la oficina no pueden contestar lo mismo, y una ruta sin quien la atienda no se agrega', () => {
  const router = new Router().use((route) => route('GET', '/v1/a', () => ({})), {});
  assert.throws(() => router.route('GET', '/v1/a', () => ({})), /already there/);
  assert.throws(() => router.route('GET', '/v1/b'), /no handler/);
  assert.equal(compile('/v1/a.b').re.test('/v1/aXb'), false, 'un punto es un punto');
});
