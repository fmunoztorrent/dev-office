// Talking aloud (public/voice.js): what is said of an answer, who answers you with a voice, and what happens when the
// browser cannot, will not, or you do not let it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askOnce, createVoice, pieces, sayable, toneOf } from '../public/voice.js';

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
/** Whatever shows the page brings its own voice: what it was told to say, and an ear the test speaks into. */
const app = () => {
  const said = [], ear = {};
  return { said, ear, world: { navigator: { language: 'es-CL' }, officeVoice: { speak: async (x) => { said.push(x); }, quiet: () => { said.push('quiet'); }, listen: (o, on) => { Object.assign(ear, on, { lang: o.lang }); return () => { ear.stopped = true; }; } } } };
};

test('se dicen las palabras: ni marcas, ni código, ni direcciones, y de lo largo el comienzo', () => {
  assert.equal(sayable('# Hola\n\n**Dos** [ideas](https://x.y):\n\n- una\n- dos\n\n```js\nx()\n```\nhttps://a.b/c'), 'Hola. Dos ideas: una. dos.');
  const long = sayable('Esta es una frase completa. '.repeat(100));
  assert.ok(long.length <= 700 && long.endsWith('completa.'));
  assert.ok(sayable('palabra '.repeat(300)).endsWith('…'));
  assert.deepEqual([sayable(null), sayable('```x```')], ['', '']);
  const cut = pieces(`${'muy larga '.repeat(60)}. Fin.`);
  assert.ok(cut.length > 1 && cut.every((x) => x.length <= 180));
});

test('cada uno suena siempre igual, y no todos igual', () => {
  assert.deepEqual(toneOf('crew:bruno'), toneOf('crew:bruno'));
  const tones = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((x) => JSON.stringify(toneOf(x))));
  assert.ok(tones.size > 3);
  for (const x of 'abcdefghijk') { const { pitch, rate } = toneOf(x); assert.ok(pitch >= 0.8 && pitch <= 1.25 && rate >= 0.95 && rate <= 1.1); }
});

test('te contestan con voz si les hablaste; escribiendo, no; siempre o nunca, si lo eliges', async () => {
  let mode = 'reply'; const { said, world } = app(), v = createVoice({ mode: () => mode, lang: () => 'es', world });
  v.heard('b', 'k1', 'lo de antes'); await tick();
  assert.deepEqual(said, [], 'lo que ya estaba dicho no se repite al llegar');
  v.talkedTo('b', false); v.heard('b', 'k2', 'escrito'); await tick(); assert.equal(said.length, 0);
  v.talkedTo('b', true); v.heard('b', 'k3', 'hablado'); await tick(); v.heard('b', 'k3', 'hablado'); await tick();
  assert.deepEqual(said.map((x) => x.text), ['hablado']); assert.equal(said[0].lang, 'es-CL');
  v.heard('b', 'k4', 'otra cosa'); await tick(); assert.equal(said.length, 1, 'una pregunta, una respuesta');
  mode = 'always'; v.heard('b', 'k5', 'siempre'); await tick(); assert.equal(said.at(-1).text, 'siempre');
  mode = 'off'; v.talkedTo('b', true); v.heard('b', 'k6', 'nunca'); v.say('b', 'hola'); await tick(); assert.equal(said.at(-1).text, 'siempre');
});

test('lo que dices llega como texto; parar, callarse o no dejarlo termina una sola vez', async () => {
  const { ear, world } = app(), v = createVoice({ lang: () => 'es', world }), got = [];
  const on = { onText: (x) => got.push(x), onEnd: (x) => got.push(x) };
  v.listen(on); await tick(); ear.text('hola '); ear.text('hola Bruno'); ear.end(); ear.end(); ear.text('tarde');
  assert.deepEqual(got, ['hola', 'hola Bruno', { text: 'hola Bruno', error: null }]); assert.equal(v.listening, false);
  for (const [code, says] of [['denied', 'denied'], ['no-speech', 'nothing'], ['raro', 'failed']]) { got.length = 0; v.listen(on); await tick(); ear.end(code); assert.equal(got.at(-1).error, says); }
  got.length = 0; const stop = v.listen(on); await tick(); ear.text('a medias'); stop();
  assert.deepEqual([got.at(-1), ear.stopped], [{ text: 'a medias', error: null }, true], 'lo dicho hasta ahí se queda');
});

test('en un navegador: en este aparato si puede; si no, sólo si lo permites, y se pregunta una vez', async () => {
  const made = [];
  const ears = (how) => class { static available = async () => how; static install = async () => { made.push('install'); }; start() { made.push(this.processLocally ? 'here' : 'web'); setTimeout(() => { this.onresult({ results: [[{ transcript: 'hola' }]] }); this.onend(); }); } abort() {} };
  const listen = async (how, allow) => { let end; createVoice({ lang: () => 'es', allow, world: { SpeechRecognition: ears(how), navigator: { language: 'en-US' } } }).listen({ onEnd: (x) => { end = x; } }); await tick(15); return end; };
  let asked = 0; const no = async () => { asked++; return false; };
  assert.deepEqual(await listen('available', no), { text: 'hola', error: null });
  assert.equal(asked, 0);
  assert.equal((await listen('unavailable', no)).error, 'no');
  assert.deepEqual([asked, made], [1, ['here']], 'sin tu sí no se oye nada');
  await listen('downloadable', async () => true);
  assert.deepEqual(made, ['here', 'install', 'web']);
  const all = new Map(), store = { getItem: (k) => all.get(k) ?? null, setItem: (k, v) => all.set(k, v) }; let n = 0;
  const allow = askOnce({ store, ask: async () => { n++; return n > 1; } });
  assert.deepEqual([await allow(), await allow(), await allow(), n], [false, true, true, 2]);
  const mute = createVoice({ world: {} }); await mute.speak('a', 'hola'); mute.hush();
  assert.deepEqual([mute.canListen(), mute.canSpeak()], [false, false]);
});

test('las voces del navegador llegan un instante después de abrir: el juego se entera', () => {
  let all = [], came = null, told = 0;
  const v = createVoice({ lang: () => 'es', world: { navigator: { language: 'es-CL' }, speechSynthesis: { getVoices: () => all, addEventListener: (e, fn) => { came = [e, fn]; }, cancel() {} } } });
  v.on(() => told++);
  assert.equal(v.canSpeak(), false); assert.equal(came[0], 'voiceschanged');
  all = [{ lang: 'es-MX', localService: true }]; came[1]();
  assert.deepEqual([v.canSpeak(), told], [true, 1]);
});
