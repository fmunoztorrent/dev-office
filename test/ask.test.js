// Questions about an input (the YouTube article attached to the direct prompt): telling a question from
// work, building the agent's text with the input and the conversation so far, and the answer endpoint.
import './es.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { intentOf, readIntent, triageIntent, composeAsk, waitingAsks, ASK_MAX } from '../public/ask.js';
import { startServer } from '../server/server.js';

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('intentOf: una pregunta es una pregunta y pedir trabajo es trabajo, con input adjunto o directo del dock', () => {
  const ask = [
    '¿Qué dice sobre los prompts?', '¿Cuáles son las conclusiones?', 'Qué significa esto?',
    'Resume el artículo', 'Hazme un resumen', 'Hazme una tabla', 'Escribe un resumen del artículo',
    'Genera una comparación', 'Dime los puntos clave', 'Explícame por qué', 'Cuál es la idea principal',
    'what does it say about X?', 'summarize it', 'Can you explain this?', '¿Puedes explicarme qué dice?',
    '¿Puedes resumirlo?', '¿Cómo creo un post con esto?', '¿Qué puedes hacer con esto?', '¿Qué puedes crear con esto?',
    'hazme una lista de ideas', 'dame una comparación', '¿Qué pasa si publica esto?', '¿Cómo crear un post?',
    // also without a question mark, the ones the dock reads as a question to answer in the thread
    'Qué hace el login', 'Me explicas cómo funciona este archivo', 'Cuéntame qué hace el login',
    'Necesito saber cómo está armado el repo', 'Quiero un resumen del proyecto', 'Dame el código del login',
    'Explain how the login works', 'Show me the files of the project', 'I want to know how it works',
    'y cómo se usa esto', 'Necesito que me expliques qué hace',
    'Perfecto, hazme un resumen', 'Ahora dame una tabla', 'Please explain why', 'Ok, ¿qué hago?',
    'Perfecto, qué hace el login',
    'Responde algo', 'Respóndeme algo a ver si se levanta la ventana de chat', 'Contéstame algo', 'Answer me something',
  ];
  const work = [
    'Crea un post sobre esto', 'Haz un hilo para LinkedIn con estas ideas', 'Impleméntalo en el repo',
    'Arregla el bug que menciona', 'Genera una imagen', 'Añade estas conclusiones al archivo',
    'Actualiza el README con esto', 'Escribe un artículo nuevo', 'Publica esto en Buffer', 'Mándaselo a Tomás',
    'Hazlo', 'Aplícalo', '¿Puedes crear un post?', 'Por favor, añade esto al archivo', 'Con esto crea un post',
    'Crea una skill con esto', 'Guárdalo como skill', 'Using this, make a post', 'Puedes crear un post?',
    'Quiero que crees un post', 'Hazme un plan para implementarlo en el repo',
    'Corre los tests', 'Necesito un login nuevo', 'Quiero un botón nuevo', 'Haz que funcione',
    'Necesito que me arregles el login', 'Instala las dependencias', 'Run the tests', 'Test the login',
    // work asked after chatting: a conversational lead-in is not a question
    'Perfecto, ejecuta el plan', 'Ahora ejecuta el plan', 'Ok, ejecuta el plan',
    'Perfecto, ahora ejecuta el plan', 'Ahora sí, ejecuta el plan', 'Vale, ejecuta el plan',
    'Realiza el plan', 'Lleva a cabo el plan', 'Procede con el plan', 'Perfecto, hazlo',
    'Quiero que el sistema distinga pregunta con encargo y se comporte acorde', 'Necesito que la tienda cobre con tarjeta',
    'Now execute the plan', 'Perfect, do it', 'Please execute the plan', "Let's execute the plan",
  ];
  for (const text of ask) {
    assert.equal(intentOf(text), 'ask', `${text} (con input)`);
    assert.equal(intentOf(text, { attached: false }), 'ask', `${text} (sin input)`);
  }
  for (const text of work) {
    assert.equal(intentOf(text), 'do', `${text} (con input)`);
    assert.equal(intentOf(text, { attached: false }), 'do', `${text} (sin input)`);
  }
  // when in doubt: with an input it is a question; a direct prompt with no input is work
  assert.equal(intentOf('El login está roto'), 'ask');
  assert.equal(intentOf('El login está roto', { attached: false }), 'do');
  assert.equal(intentOf('gracias', { attached: false }), 'ask');
});

test('readIntent: las reglas claras no consultan al modelo; lo ambiguo queda para el triage', () => {
  assert.deepEqual(readIntent('Perfecto, ejecuta el plan', { attached: false }), { intent: 'do', certain: true });
  assert.deepEqual(readIntent('¿Qué hace el login?', { attached: false }), { intent: 'ask', certain: true });
  assert.deepEqual(readIntent('El login está roto', { attached: false }), { intent: 'do', certain: false });
  assert.deepEqual(readIntent('El login está roto', { attached: true }), { intent: 'ask', certain: false });
  assert.equal(readIntent('Quiero que me ayudes con el login').certain, false);
  // «cuando» that tells what happens is not «¿cuándo…?»
  assert.equal(readIntent('Cuando pregunto algo a los po envían directamente una tarea').certain, false);
  assert.equal(readIntent('Cuándo sale la versión').certain, true);
});

test('triageIntent: pregunta al servidor y cae a la regla si falla o no contesta', async () => {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { json: async () => ({ ok: true, intent: 'ask', confidence: 0.9, source: 'model' }) }; };
  assert.equal(await triageIntent('El login está roto', { attached: false, fallback: 'do', fetch, timeoutMs: 50 }), 'ask');
  assert.deepEqual(calls, [{ url: '/v1/triage', body: { text: 'El login está roto', attached: false } }]);
  assert.equal(await triageIntent('El login está roto', { attached: false, fallback: 'do', fetch: async () => { throw new Error('down'); }, timeoutMs: 50 }), 'do');
  assert.equal(await triageIntent('El login está roto', { attached: false, fallback: 'do', fetch: async () => ({ json: async () => ({ ok: false, error: 'off' }) }), timeoutMs: 50 }), 'do');
  assert.equal(await triageIntent('El login está roto', { attached: false, fallback: 'ask', fetch: async () => ({ json: async () => ({ ok: true, intent: 'raro' }) }), timeoutMs: 50 }), 'ask');
});

test('composeAsk: adjunta el input, lo preguntado y respondido, y la pregunta nueva; recorta lo largo y dice dónde sigue', () => {
  const input = { kind: 'article', id: 42, title: 'Prompts que funcionan', label: 'el artículo', body: '# Prompts\n\nUsa ejemplos cortos.' };
  const text = composeAsk('¿Y lo segundo?', input, { history: [{ q: '¿Qué dice?', a: 'Habla de prompts.' }] });
  assert.ok(text.includes('Input: el artículo «Prompts que funcionan» (id en el archivo 42)'));
  assert.ok(text.includes('│ # Prompts\n│ \n│ Usa ejemplos cortos.'));
  assert.ok(text.includes('Pregunta 1: ¿Qué dice?'));
  assert.ok(text.includes('Respuesta 1: Habla de prompts.'));
  assert.ok(text.includes('Nueva pregunta:\n¿Y lo segundo?'));
  assert.ok(!text.includes('… (el resto está en el archivo'), 'cabe entero: no hace falta el id');
  // a very long article is clipped by whole lines and names where the rest is; the question stays whole
  const long = { ...input, body: Array.from({ length: 5000 }, (_, i) => `Línea ${i} ${'x'.repeat(40)}`).join('\n') };
  const cut = composeAsk('Lo importante: sus tres reglas.', long, { history: [{ q: '¿Qué dice?', a: 'Habla de prompts.' }] });
  assert.ok(cut.length <= ASK_MAX, `${cut.length} <= ${ASK_MAX}`);
  assert.ok(cut.includes('│ Línea 0 '));
  assert.ok(cut.includes('… (el resto está en el archivo: get_knowledge 42)'));
  assert.ok(cut.includes('Lo importante: sus tres reglas.'));
  assert.ok(cut.includes('Pregunta 1: ¿Qué dice?'));
  const kept = cut.split('\n').filter((l) => l.startsWith('│ Línea '));
  assert.ok(kept.length > 2 && kept.length < 5000);
  assert.ok(kept.every((l) => l.endsWith('x'.repeat(40))), 'corta por líneas, no a mitad de una');
  // history that does not fit keeps the latest exchanges and still leaves room for the input and the question
  const history = Array.from({ length: 500 }, (_, i) => ({ q: `pregunta ${i}`, a: `respuesta ${i} ${'y'.repeat(500)}` }));
  const many = composeAsk('¿Y ahora?', input, { history });
  assert.ok(many.length <= ASK_MAX, `${many.length} <= ${ASK_MAX}`);
  assert.ok(many.includes('Respuesta 499:'), 'lo último que se habló sigue');
  assert.ok(many.includes('Input: el artículo «Prompts que funcionan»'));
  assert.ok(many.includes('¿Y ahora?'));
  // what you ask alone does not fit
  assert.equal(composeAsk('x'.repeat(ASK_MAX + 1), input), null);
  // no input (a question straight from the dock): no Input line, but still the conversation and the question
  const plain = composeAsk('¿Cómo funciona el login?', null, { history: [{ q: '¿Qué hace?', a: 'Valida usuarios.' }] });
  assert.ok(plain.includes('Responde a la pregunta.'));
  assert.ok(!plain.includes('Input:'));
  assert.ok(plain.includes('Pregunta 1: ¿Qué hace?'));
  assert.ok(plain.includes('Respuesta 1: Valida usuarios.'));
  assert.ok(plain.includes('Nueva pregunta:\n¿Cómo funciona el login?'));
  const alone = composeAsk('¿Qué hace el login?', null);
  assert.ok(alone.includes('Responde a la pregunta.'));
  assert.ok(alone.endsWith('Nueva pregunta:\n¿Qué hace el login?'));
});

test('POST /v1/instructions mode answer: responde con el input y la conversación, en sólo lectura, sin contarlo como trabajo', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dto-ask-')));
  dirs.push(dir);
  const seen = [];
  const spawn = (exe, argv, opts) => {
    seen.push({ exe, argv, opts });
    const child = new EventEmitter();
    child.pid = 99999999;
    child.kill = () => {};
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    setImmediate(() => { child.stdout.emit('data', 'La idea principal es X.\n'); child.emit('close', 0); });
    return child;
  };
  const find = (bin) => (['claude'].includes(bin) ? '/usr/bin/claude' : null);
  const server = await startServer({ port: 0, socket: null, db: ':memory:', weather: false, launchers: { find, run: async () => '', spawn } });
  try {
    const input = { kind: 'article', id: 7, title: 'Prompts', label: 'el artículo', body: 'Usa ejemplos cortos.' };
    const text = composeAsk('¿Cuál es la idea principal?', input, { history: [{ q: '¿De qué trata?', a: 'De prompts.' }] });
    const r = await fetch(`${server.url}/v1/instructions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'answer', text, agent: 'claude-code', model: 'sonnet', cwd: dir }) });
    const out = await r.json();
    assert.equal(r.status, 200, JSON.stringify(out));
    assert.equal(out.ok, true);
    assert.equal(out.answer, 'La idea principal es X.');
    assert.equal(out.agent, 'claude-code');
    assert.equal(out.model, 'sonnet');
    assert.ok(seen[0].argv.includes(text), 'la instrucción lleva el input, la conversación y la pregunta');
    assert.equal(seen[0].opts.cwd, dir, 'corre en la carpeta elegida');
    assert.equal(seen[0].opts.env.DEV_TEAM_OFFICE_BTW, '1', 'no se cuenta como trabajo en el juego');
  } finally { await server.close(); }
});

test('el modal de preguntas y la conexión con el prompt: hilo con más inputs y trabajo aparte', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const dlg = html.slice(html.indexOf('<dialog id="ask"'), html.indexOf('</dialog>', html.indexOf('<dialog id="ask"')));
  for (const id of ['ask-title', 'ask-who', 'ask-input', 'ask-thread', 'ask-text', 'ask-note', 'ask-send', 'ask-close']) assert.match(dlg, new RegExp(`id="${id}"`), id);
  assert.match(dlg, /data-i18n="ui\.ask\.title"/);
  const main = fs.readFileSync(new URL('../public/main.js', import.meta.url), 'utf8');
  assert.match(main, /import \{ createAsk \} from '\.\/ask-ui\.js'/);
  assert.match(main, /onAsk: \(q\) => askUi\.open\(q\)/);
  const prompt = fs.readFileSync(new URL('../public/prompt-ui.js', import.meta.url), 'utf8');
  assert.match(prompt, /readIntent\(body, \{ attached: !!input \}\)/);
  assert.match(prompt, /triageIntent\(body, \{ attached: !!input, fallback: read\.intent \}\)/);
  assert.match(prompt, /onAsk\(asked\)/);
  assert.match(prompt, /input: input \? \{ \.\.\.input \} : null/, 'sin input, el hilo no recibe un input vacío');
  const ask = fs.readFileSync(new URL('../public/ask-ui.js', import.meta.url), 'utf8');
  assert.match(ask, /fetch\('\/v1\/instructions'/);
  assert.match(ask, /mode: 'answer'/);
  assert.match(ask, /composeAsk\(body, st\.input, \{ history: st\.history \}\)/);
  assert.match(ask, /st\.history\.push\(\{ q: body, a: out\.answer \}\)/);
  assert.match(ask, /fetch\('\/v1\/prompt'/);
  assert.match(ask, /dlg\.close\(\)/, 'al pasar a trabajo se cierra el hilo para que la oficina tome el requerimiento');
  assert.match(ask, /readIntent\(body, \{ attached: true \}\)/);
  assert.match(ask, /triageIntent\(body, \{ attached: true, fallback: read\.intent \}\)/);
  assert.match(ask, /titlePlain/);
  assert.match(ask, /placeholderPlain/);
  assert.match(ask, /e\.key === 'Enter' && \(e\.metaKey \|\| e\.ctrlKey\)/, 'Ctrl/Cmd+Enter envía');
  assert.doesNotMatch(ask, /e\.key === 'Enter' && !e\.shiftKey/, 'Enter solo hace una línea nueva');
  assert.match(ask, /title: body/, 'la pregunta visible se guarda como título del prompt');
  const promptUi = fs.readFileSync(new URL('../public/prompt-ui.js', import.meta.url), 'utf8');
  assert.match(promptUi, /title: body/, 'el prompt directo guarda su título visible');
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.ask-dlg \.ask-thread\s*\{/);
});

test('waitingAsks: al reconectarse, lo que se contestó mientras no estabas llega a la línea que esperaba', () => {
  const q = '¿Qué estás haciendo?';
  const ask = (id, createdAt, status = 'answered') => ({ id, question: q, createdAt, status, answer: `respuesta ${id}` });
  const known = { status: 'asking', ask: 'btw-1', question: q, ts: 1_000_000 };
  const lost = { status: 'asking', ask: 'pending', question: q, ts: 1_100_000 }; // its confirmation was lost too
  const done = { status: 'answered', ask: 'btw-0', question: q, ts: 900_000 };
  const asks = [ask('btw-2', 1_100_300), ask('btw-1', 1_000_200), ask('btw-0', 900_100)]; // the newest first, as the office gives them
  assert.deepEqual(waitingAsks([done, known, lost], asks).map(([l, a]) => [l.ask, a.id]), [['btw-1', 'btw-1'], ['pending', 'btw-2']]);
  // an old answer to the same words is not this one's
  assert.deepEqual(waitingAsks([lost], [ask('btw-0', 900_100)]), []);
  // nothing waits, or an office that says nothing of its asks
  assert.deepEqual(waitingAsks([done], asks), []);
  assert.deepEqual(waitingAsks([known], undefined), []);
});
