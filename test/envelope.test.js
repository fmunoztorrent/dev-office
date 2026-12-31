// The automatic envelopes of a prompt (server/envelope.js): what you said is a brief, a notice is not.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personWords } from '../server/envelope.js';
import { adapt } from '../server/adapters.js';
import { Office } from '../server/office.js';

const REMINDER = '<system-reminder>\nThe date has changed.\n</system-reminder>';
const wake = (inner) => `<wake reason="mention" current-time="2026-12-26T05:23:31Z">\n  <project id="p" name="Tienda" type="project">\n    <thread ts="m1">${inner}</thread>\n  </project>\n  <system-note>Thread state.</system-note>\n</wake>`;
const message = (text, attrs = 'from="human" trust="principal"') => `<message trigger="true" ${attrs} author="Ana" id="m1">${text}</message>`;
const relay = (inner) => `A message from this project’s coordinator session — a Claude session.\n\n<coordinator-relay>\n<relay from="coordinator">\n${inner}\n<note>Revisa el carrito.</note>\n</relay>\n</coordinator-relay>`;
const cited = '<cited id="m0" author="user" name="Ana">arregla el carrito</cited>';

test('de un sobre automático queda sólo lo que escribió la persona', () => {
  assert.equal(personWords(wake(message('agrega &lt;b&gt; al título &amp;amp; listo'))), 'agrega <b> al título &amp; listo');
  assert.equal(personWords(`${relay(cited)}\n${wake(message('Your task', 'from="system" trust="principal"'))}\n${wake(message('no quiero ruido'))}`), 'no quiero ruido', 'su mensaje gana sobre lo citado');
  assert.equal(personWords(relay(cited)), 'arregla el carrito', 'sin mensaje propio, lo que cita');
  assert.equal(personWords(`${REMINDER}\n${REMINDER}\nhola\n${REMINDER}`), 'hola');
});

test('un aviso sin nada de la persona no dice nada', () => {
  for (const p of [REMINDER, wake(''), relay(''), `${REMINDER}\n${wake('')}`, wake(message('CI pasó', 'from="bot" trust="relay"'))]) assert.equal(personWords(p), '');
});

test('lo que escribe la persona sobre esas etiquetas queda entero', () => {
  for (const p of ['¿qué es <wake reason="mention">x</wake>?', '<wake reason="mention"> ¿qué es esto?', '<wake>x</wake> no lleva motivo', `mira ${REMINDER} en medio`, 'A message from Ana\ncambia el título']) assert.equal(personWords(p), p);
});

test('en la oficina: el aviso no es un trabajo ni cambia el que hay; tu mensaje sí', () => {
  for (const source of ['claude-code', 'codex']) {
    const office = new Office();
    const say = (prompt, extra = {}) => office.ingest(source, { session_id: 's1', cwd: '/p', hook_event_name: 'UserPromptSubmit', prompt, ...extra });
    say('Agrega cupones');
    say(wake(''), { devteam_context: { used: 10, max: 100 } });
    assert.equal(office.sessions.get('s1').title, 'Agrega cupones');
    assert.equal(office.sessions.get('s1').context.used, 10);
    assert.deepEqual(office.log.filter((e) => e.kind === 'task').map((e) => e.text), ['Agrega cupones']);
    say(wake(message('ahora el carrito')));
    assert.equal(office.sessions.get('s1').title, 'ahora el carrito');
    assert.ok(!JSON.stringify(office.log).includes('<wake'));
  }
});

test('la entrega de un subagente se reconoce detrás de un recordatorio', () => {
  const [ev] = adapt('claude-code', { session_id: 's1', hook_event_name: 'UserPromptSubmit', prompt: `${REMINDER}\n<agent-message from="a1">\nListo\n</agent-message>` });
  assert.deepEqual([ev.kind, ev.agentId, ev.output], ['subagent_end', 'a1', 'Listo']);
});
