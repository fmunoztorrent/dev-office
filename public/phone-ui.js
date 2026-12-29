// The expert phone (📞 in the HUD): when the company has experts (⚙ › Company › Characters › Experts), you can call
// one whenever you need them. The dialog lists them with their quick actions and a free text; a call
// dispatches its task to the project agent that knows their skill (POST /v1/experts/:id/run).

import { t } from './i18n.js';
import { netError } from './net.js';
import { drawSprite } from './sprite.js';
import { skillButton } from './skill-ui.js';

const $ = (id) => document.getElementById(id);
const P = (k, v) => t(`ui.phone.${k}`, v);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/**
 * @param getExperts   () => the experts ([{ id, skill, topic, look, actions }])
 * @param personOf     (expert) => the expert's look, to draw their portrait
 */
export function createPhone({ getExperts, personOf }) {
  const dlg = $('phone');
  const list = $('phone-list');
  const note = $('phone-note');

  /** Sends a call: the task goes to the agent of the project that knows the skill. { ok, text: what to say of it } */
  async function dispatch(x, text) {
    let out;
    try { out = await (await fetch(`/v1/experts/${encodeURIComponent(x.id)}/run`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: text }) })).json(); } catch (err) { out = { ok: false, error: netError(err) }; }
    return { ok: !!out?.ok, text: out?.ok ? P('sent', { name: x.look?.name || x.skill, agent: out.agent || '' }) : out?.error || '✖' };
  }
  async function call(x, prompt, button) {
    const text = String(prompt || '').trim();
    if (!text) { note.textContent = P('empty'); return; }
    button.disabled = true;
    note.textContent = P('calling', { name: x.look?.name || x.skill });
    const out = await dispatch(x, text);
    button.disabled = false;
    note.textContent = out.text;
    note.classList.toggle('bad', !out.ok);
  }

  function card(x) {
    const cfg = personOf(x) || {};
    const box = el('section', 'phone-card');
    box.dataset.expert = x.id;
    const portrait = el('canvas', 'phone-portrait');
    try { drawSprite(portrait, cfg, { P: 3, bg: '#c7d6e6', id: x.id }); } catch { /* no canvas: the name is enough */ }
    const who = el('div', 'phone-who');
    who.append(el('b', '', cfg.name || x.skill), el('span', '', cfg.title || ''), el('small', '', `🎓 ${x.skill}`));
    const head = el('div', 'phone-head');
    head.append(portrait, who);
    box.append(head);
    const actions = el('div', 'phone-actions');
    const ask = el('input', 'phone-input');
    ask.type = 'text';
    ask.placeholder = P('placeholder');
    ask.maxLength = 600;
    const go = el('button', 'btn', P('call'));
    go.type = 'button';
    for (const a of x.actions || []) {
      const b = el('button', 'btn ghost', a.label);
      b.type = 'button';
      b.onclick = () => call(x, a.prompt, b);
      actions.append(b);
    }
    go.onclick = () => call(x, ask.value, go).then(() => { ask.value = ''; });
    ask.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } };
    const row = el('div', 'phone-row');
    row.append(ask, go);
    box.append(actions, row, skillButton(x.skill, 'btn ghost phone-skill'));
    return box;
  }

  function render() {
    const xs = getExperts();
    list.replaceChildren(...(xs.length ? xs.map(card) : [el('p', 'quiet', P('none'))]));
    note.textContent = '';
    note.classList.remove('bad');
  }

  /** The button only shows when there is someone to call. */
  function refresh() {
    // (the roster calls them now: its experts' rows)
    if (dlg.open) render();
  }

  /** Opens the phone (with `id`, scrolled to that expert). */
  function open(id = null) {
    if (!getExperts().length) return;
    render();
    if (!dlg.open) dlg.showModal();
    if (id) list.querySelector(`[data-expert="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'start' });
  }

  $('phone-close').onclick = () => dlg.close();
  return { open, refresh, /** Calls one without the dialog: { ok, text }. */ call: dispatch };
}
