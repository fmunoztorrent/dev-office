// A malformed address (`//`) is answered, and the office stays up: it used to end the server's process.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { openStore } from '../server/store.js';
import { startServer } from '../server/server.js';

const raw = (port, text) => new Promise((resolve, reject) => {
  const s = net.connect(port, '127.0.0.1', () => s.write(text));
  let out = '';
  s.on('data', (d) => (out += d)).on('close', () => resolve(out)).on('error', reject);
});

test('una dirección mal formada no bota la oficina, ni por HTTP ni al abrir un WebSocket', async (t) => {
  const store = openStore(':memory:');
  const srv = await startServer({ port: 0, socket: null, weather: false, store, log: () => {} });
  t.after(() => srv.close());
  const port = new URL(srv.url).port;
  assert.match(await raw(port, `GET // HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`), /^HTTP\/1\.1 400/);
  await raw(port, `GET // HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
  assert.equal((await fetch(`${srv.url}/v1/health`)).status, 200);
});
