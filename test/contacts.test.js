// The contacts (public/contacts-ui.js): everyone in one list, as the chats of a phone, and what a conversation says.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inOrder } from '../public/contacts-ui.js';
import { createConversation, greetingOf, linesOf, moodOfLine, nowOf } from '../public/conversation.js';
import { buildScene } from '../public/scene.js';
import { createSim } from '../public/sim.js';
import en from '../public/locales/en.js';
import es from '../public/locales/es.js';
import { ACTIONS } from '../public/interface.js';

const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

test('primero quien espera tu respuesta, después con quien hablaste último, y el resto como viene', () => {
  const people = [{ id: 'manager' }, { id: 'qa', last: { ts: 5 } }, { id: 'backend' }, { id: 'crew:a', waits: true }, { id: 'plugin:x', last: { ts: 9 } }];
  assert.deepEqual(inOrder(people).map((p) => p.id), ['crew:a', 'plugin:x', 'qa', 'manager', 'backend']);
  assert.equal(people[0].id, 'manager', 'la lista que le dan no cambia');
});

test('una conversación hecha de pedidos: lo más viejo arriba, lo tuyo y luego lo suyo; lo que cancelaste no está', () => {
  const w = (id, status, createdAt, more = {}) => ({ id, status, createdAt, updatedAt: createdAt + 1, asked: `pedido ${id}`, title: id, answers: [], ...more });
  const lines = linesOf([w('c', 'working', 30, { progress: 'leyendo' }), w('b', 'cancelled', 20), w('a', 'done', 10, { asked: '' })]);
  assert.deepEqual(lines.map((x) => [x.who, x.text || x.work.id]), [['you', 'a'], ['them', 'a'], ['you', 'pedido c'], ['them', 'c']], 'sin texto, su título');
  assert.equal(new Set(lines.map((x) => x.key)).size, lines.length);
  // how far they are does not draw the line again (it blinked, several times a second): it is written in its place
  const [, later] = linesOf([w('c', 'working', 30, { progress: 'escribiendo' })]), [, asks] = linesOf([w('c', 'asking', 30)]);
  assert.deepEqual([later.key, later.sign], [lines[3].key, lines[3].sign]);
  assert.equal(asks.key, later.key); assert.notEqual(asks.sign, later.sign, 'cuando pregunta, sí');
  assert.deepEqual(linesOf([]), []);
});

test('la gente está en un solo lugar: nadie tiene su propio botón aparte', () => {
  const ids = ACTIONS.map((a) => a.id);
  assert.ok(ids.includes('contacts'));
  for (const gone of ['crew', 'experts']) assert.ok(!ids.includes(gone), gone);
  // and from there you reach what each of them had: creating someone, their card, an expert's quick actions
  const main = read('main.js');
  for (const way of ['crewUi.talk()', 'crewUi.open(crewOf(c.id))', 'phone.open(x.id)', 'plugins.open(']) assert.ok(main.slice(main.indexOf('function everyone()')).includes(way), way);
});

test('lo que dice la gente entra como texto o como el Markdown seguro, nunca como HTML', () => {
  const sets = (f) => [...read(f).matchAll(/innerHTML\s*=\s*([^;]+);/g)].map((m) => m[1]);
  assert.deepEqual(sets('conversation.js'), ['renderMarkdown(text)']);
  assert.deepEqual([...sets('contacts-ui.js'), ...sets('face-ui.js')], []);
});

test('al volver la conexión, lo que estás mirando se pregunta de nuevo: nunca se queda en «Pensándolo»', () => {
  // (a phone that locks loses what was said meanwhile; the state it gets on the way back has to reach the open screen)
  const back = read('main.js').split('requests.set(st.works);')[1].slice(0, 200);
  assert.match(back, /appsUi\.set\(st\.appRuns\);\s+contacts\.again\(\);/);
  assert.match(read('contacts-ui.js'), /again: \(\) => \{ if \(dlg\?\.open\) load\(\); \}/);
  assert.match(read('main.js'), /plugins\.set\(st\.plugins \|\| \[\]\);\s+plugins\.again\(\);/);
  assert.match(read('plugins.js'), /again: \(\) => shown\?\.refresh\(\)/);
  const set = (f) => { const s = read(f); return s.slice(s.indexOf('    set(list) {'), s.indexOf('    hear,', s.indexOf('    set(list) {'))); };
  assert.match(set('apps-ui.js'), /was\?\.open\) call\('GET', `app-runs\/\$\{was\.id\}`\)[\s\S]*hear\(out\.run\)/);
  assert.match(set('request-ui.js'), /shown\?\.open\) callWorks\('GET', at\(shown\)\)[\s\S]*hear\(out\.work\)/);
});

test('a quien acabas de contratar ya está en la lista cuando se abre su conversación', () => {
  // (the office tells who works a few seconds later: from a phone, their chat did not open)
  const started = /function started\(c\) \{([\s\S]*?)\n  \}/.exec(read('crew-ui.js'))[1];
  assert.ok(started.indexOf('crew = [') >= 0 && started.indexOf('crew = [') < started.indexOf('onHired('), started);
  assert.equal(read('crew-ui.js').match(/started\(out\.character\)/g).length, 2, 'las dos formas de contratar');
});

const work = (id, status, at, more = {}) => ({ id, status, createdAt: at, updatedAt: at, asked: `pedido ${id}`, title: id, answers: [], open: ['working', 'asking'].includes(status), seen: true, ...more });

test('en persona se oye lo que importa ahora: su pregunta, lo que está pensando o lo último que dijo', () => {
  const lines = linesOf([work('b', 'working', 20), work('a', 'asking', 10)]);
  assert.deepEqual([nowOf(lines).you.text, nowOf(lines).them.work.id], ['pedido a', 'a'], 'su pregunta va primero');
  assert.equal(nowOf(linesOf([work('b', 'working', 20), work('a', 'done', 10)])).them.work.id, 'b');
  const you = { who: 'you', text: 'hola' };
  assert.deepEqual(nowOf([{ who: 'them', text: 'x' }, you]), { you, them: null }, 'todavía no contesta');
  assert.deepEqual(nowOf([]), { you: null, them: null });
  assert.deepEqual([{ who: 'them', status: 'asking' }, { who: 'them', pick: [1] }, { who: 'them', text: 'x' }, you, undefined].map(moodOfLine), ['thinking', 'asking', '', '', '']);
});

test('te recibe contando lo último que hizo, y dice si hay más que contar', () => {
  const now = 10_000_000, person = { name: 'Nora', can: true }, did = { ts: now, kind: 'worked', text: 'leí 3 archivos', more: ['Leyendo cart.js'] };
  const greets = (works, p = person, d = null) => { const g = greetingOf({ person: p, lines: linesOf(works), did: d }); return g && [g.key, g.vars.what, g.tells]; };
  assert.deepEqual(greets([]), ['free', '', '']);
  assert.deepEqual(greets([], person, did), ['worked', 'leí 3 archivos', 'did']);
  assert.deepEqual(greets([], person, { ...did, more: [] }), ['worked', 'leí 3 archivos', ''], 'si no hay más, no lo ofrece');
  assert.deepEqual(greets([], { ...person, busy: true, now: 'el login' }, did), ['busy', 'el login', 'did']);
  assert.deepEqual(greets([], { ...person, now: 'Descansando' }), ['free', '', ''], 'cómo está no es en qué trabaja');
  assert.deepEqual(greets([work('a', 'done', now)]), ['did', 'pedido a', 'talk']);
  assert.deepEqual(greets([work('a', 'failed', now)]), ['failed', 'pedido a', 'talk']);
  assert.deepEqual(greets([work('a', 'working', now)]), ['doing', 'pedido a', 'talk']);
  assert.equal(greets([work('a', 'asking', now)]), null, 'su pregunta va primero');
  // the newest of what you asked and what they did by themselves; how yours ended, if you have not seen it, before all
  assert.equal(greets([work('a', 'done', 1000)], person, did)[0], 'worked');
  assert.equal(greets([work('a', 'done', now - 1000)], person, did)[0], 'did', 'es lo mismo, contado dos veces');
  assert.equal(greets([work('a', 'done', 1000, { seen: false })], person, did)[0], 'did');
  assert.deepEqual(greets([work('a', 'done', now)], { ...person, notes: [{ title: 'Llegó un correo.', items: [{ text: 'x' }] }] }), ['told', 'Llegó un correo', 'note']);
  const talked = (...lines) => greetingOf({ person, lines })?.key ?? null, you = { who: 'you', text: 'hola', ts: 1 };
  assert.equal(talked(you, { who: 'them', text: 'dime', ts: 2 }), 'back');
  assert.equal(talked(you, { who: 'them', text: '', status: 'asking', ts: 2 }), null, 'te está contestando');
  assert.deepEqual([greets([], { name: 'N', does: {} })[0], greets([], { name: 'N' })[0]], ['button', 'away']);
  for (const l of [es, en]) {
    for (const k of ['told', 'busy', 'doing', 'did', 'failed', 'worked', 'seen', 'back', 'free', 'button', 'away']) assert.ok(l.contacts.meet[k].length, k);
    assert.deepEqual(Object.keys(l.did), Object.keys(l.story), 'cada verbo se puede contar en primera persona');
  }
});

test('hablar en persona y por los contactos es la misma conversación, y se llega tocando a cualquiera', () => {
  const main = read('main.js');
  assert.equal(main.match(/createConversation\(/g).length, 1, 'una sola');
  assert.match(main, /createFace\(\{\s+sheet: \$\('sheet'\), talk: conversation/);
  assert.match(main, /createContacts\(\{\s+people: everyone, talk: conversation/);
  assert.match(main, /const pressPerson = \(id\) => select\(/, 'el equipo y los personajes, igual');
  for (const f of ['contacts-ui.js', 'face-ui.js']) assert.doesNotMatch(read(f), /\/v1\/works|requests\./, `${f} no guarda su propia conversación`);
});

test('quien piensa lo que le dijiste lo muestra en la oficina, con cualquier motor', () => {
  const sim = createSim({ present: true }), id = Object.keys(sim.agents)[0];
  const see = (chat) => buildScene(sim, { now: 5000, chat }).team[id];
  assert.deepEqual([see({ [id]: 'thinking' }).chat, see({ [id]: 'thinking' }).bubble.text], ['thinking', '…']);
  assert.equal(see({ [id]: 'asking' }).chat, 'asking');
  assert.deepEqual([see({}).chat, see({}).bubble?.text === '…'], ['', false]);
});

test('al contestarle se pone en eso al instante; si no llegó, te lo vuelve a preguntar', async () => {
  const was = globalThis.fetch, listeners = [], person = { id: 'crew:lupe', via: 'work' };
  const w = work('w-1', 'asking', 10, { character: person.id, question: { text: '¿Playa o montaña?', options: ['Playa'] } });
  const talk = createConversation({ find: () => person, lines: () => [], say: () => {}, requests: { listen: (fn) => listeners.push(fn), hear: (x) => listeners.forEach((fn) => fn(x)), of: () => [], seen: () => {} } });
  let reply;
  try {
    listeners[0](w);
    globalThis.fetch = () => new Promise((done) => { reply = (status, body) => done({ ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body, text: async () => JSON.stringify(body) }); });
    const lost = talk.write(person, 'Playa');
    assert.equal(talk.works(person.id)[0].status, 'working', 'sin esperar a la oficina');
    reply(409, { ok: false, error: 'no llegó' });
    assert.equal(await lost, 'no llegó');
    assert.equal(talk.works(person.id)[0].question.text, w.question.text);
    const sent = talk.write(person, 'Playa');
    reply(200, { ok: true, work: { ...w, status: 'working', question: null, answers: [{ answer: 'Playa' }] } });
    assert.equal(await sent, '');
    assert.equal(talk.works(person.id)[0].answers.length, 1);
  } finally { globalThis.fetch = was; }
});

test('de lo que te entrega dices si te gustó, y te propone cómo seguir: sólo en lo último, y nunca si espera tu respuesta', async (t) => {
  const calls = [], real = globalThis.fetch;
  const of = (...x) => work(...x.slice(0, 3), { character: 'crew:x', ...x[3] });
  let works = [of('a', 'done', 1000, { next: ['Hazlo más corto'] })];
  globalThis.fetch = async (url, o = {}) => {
    calls.push([o.method || 'GET', url, o.body && JSON.parse(o.body)]);
    const out = /react$/.test(url) ? { ok: calls.at(-1)[2].mark !== 'up', error: 'sin conexión', work: works[0] } : o.method === 'POST' ? { ok: true, work: of('b', 'working', 2000) } : { works };
    return { ok: true, status: 200, json: async () => out };
  };
  t.after(() => { globalThis.fetch = real; });
  const p = { id: 'crew:x', name: 'Nora', via: 'work' }, c = createConversation({ find: () => p, lines: () => [], say() {}, requests: { hear() {}, seen() {}, listen() {} } });
  await c.load(p.id);
  const last = () => c.of(p).at(-1), a = c.after(last());
  assert.deepEqual([a.mark, a.next.map((x) => x.label), a.wrong], [null, ['Hazlo más corto'], []]);
  let failed = ''; await c.after(last(), (e) => { failed = e; }).like();
  assert.deepEqual([failed, c.after(last()).mark], ['sin conexión', null], 'si no llegó, no queda marcado');
  await c.after(last()).dislike();
  const sorry = c.after(last());
  assert.deepEqual([sorry.mark, sorry.wrong.length > 2], ['down', true]);
  await sorry.wrong[0].run(); await new Promise((r) => setTimeout(r, 5));
  const sent = calls.filter(([m, u]) => m === 'POST' && !/react$/.test(u)).at(-1)[2];
  assert.equal(sent.after, 'a', 'sigue desde lo que te entregó');
  works = [of('b', 'asking', 2000), of('a', 'done', 1000)]; // (the newest first, as the office gives them)
  await c.load(p.id);
  assert.deepEqual(c.of(p).filter((x) => x.who === 'them').map((x) => c.after(x)?.next?.length ?? null), [0, null]);
});

test('en persona, todo lo de la charla pasa ahí: nada abre los contactos, un diálogo ni el teléfono', () => {
  const face = read('face-ui.js');
  assert.doesNotMatch(face, /contacts\.open|openContacts|showModal|\.launch\(/);
  for (const l of [es, en]) for (const k of ['liked', 'not', 'bye', 'glad', 'sorry', 'noted']) assert.ok(l.contacts.meet[k]?.length, k);
});
