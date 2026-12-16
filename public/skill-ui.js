// A skill's instructions (its SKILL.md) in a modal: from an expert's card (the 📞 phone and the sheet of
// one who is visiting) and from their editor in ⚙ › Plugins. The text is fetched when it is opened
// (GET /v1/skills/:name) and shown as safe Markdown.

import { t } from './i18n.js';
import { netError } from './net.js';
import { renderMarkdown } from './markdown.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** The skill's text to read: without its front matter (name and description) and the office's own mark. */
const readable = (md) => String(md).replace(/^﻿?---\n[\s\S]*?\n---\n?/, '').replace(/^\s*<!--[\s\S]*?-->\s*/, '');

let modal = null;

/** The one modal, made the first time (the page is not given one: it is the same for every card). */
function dialog() {
  if (modal) return modal;
  const dlg = el('dialog', 'brief skill-modal');
  dlg.setAttribute('aria-labelledby', 'skill-modal-title');
  const head = el('header', 'brief-head');
  const pin = el('span', 'pin');
  pin.setAttribute('aria-hidden', 'true');
  const title = el('h2');
  title.id = 'skill-modal-title';
  const close = el('button', 'brief-x', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', t('settings.close'));
  close.onclick = () => dlg.close();
  head.append(pin, title, close);
  const body = el('div', 'brief-body skill-body');
  dlg.append(head, body);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // the backdrop
  document.body.append(dlg);
  modal = { dlg, title, body };
  return modal;
}

/** Opens the modal with a skill's instructions (by its name). */
export async function openSkill(skill) {
  const m = dialog();
  m.title.textContent = t('ui.skill.title', { skill });
  m.body.replaceChildren(el('p', 'quiet', t('ui.skill.loading')));
  if (!m.dlg.open) m.dlg.showModal();
  let out;
  try { out = await (await fetch(`/v1/skills/${encodeURIComponent(skill)}`)).json(); } catch (err) { out = { ok: false, error: netError(err) }; }
  if (!out?.ok) { m.body.replaceChildren(el('p', 'quiet bad', out?.error || t('ui.skill.none'))); return; }
  const text = el('div', 'skill-read');
  text.innerHTML = renderMarkdown(readable(out.skill.body));
  m.body.replaceChildren(
    el('small', 'skill-where', out.skill.file || t('ui.skill.noFile', { where: out.skill.where })),
    text,
    ...(out.skill.truncated ? [el('p', 'quiet', t('ui.skill.truncated'))] : []));
}

/** A button that opens a skill's instructions. */
export function skillButton(skill, cls = 'btn ghost') {
  const b = el('button', cls, t('ui.skill.open'));
  b.type = 'button';
  b.onclick = () => openSkill(skill);
  return b;
}
