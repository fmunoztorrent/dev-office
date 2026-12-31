// What a plugin's persona did, in the browser (server/works.js is the office's side): each work with what its agent
// delivered (its text, its images and files), what came out of it (the works made from it) and who can go on from
// it ("Next:": the actions of the plugins that are on that take its kind). The persona dialog shows them as a gallery
// (an image's thumbnail, or a post's or an article's card) and a click opens one with all of that. Handing it over sends one brief to the
// next persona's agent with this work attached (POST /v1/works). The persona dialog (public/plugins.js) draws a
// plugin's works here; a plugin's own dialog uses `nextSteps` for what it keeps elsewhere (the YouTube researcher's
// articles, in the archive) and may add its own part to each of its works (`extra(box, work)`: the community
// manager's "publish on…").

import { t } from './i18n.js';
import { netError } from './net.js';
import { renderMarkdown } from './markdown.js';
import { filesOf, talkPart } from './request-ui.js';

/** The works a plugin asks itself (reading your networks, its tool's balance): not shown as something she made. */
export const HOUSEKEEPING = new Set(['channels', 'balance']);

const W = (k, v) => t(`works.ui.${k}`, v);
const kindName = (k) => { const s = t(`works.kind.${k}`); return s === `works.kind.${k}` ? k : s; };

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') n[k] = v;
    else if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return n;
}

const call = (method, url, body) => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  .then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

/**
 * "Next:" — who can go on from a work (or an archive entry): a button per action that takes its kind; a click opens
 * a short form (anything else you want, how many) and hands it over.
 *   kind     the kind of what it starts from (post, image, article…)
 *   source   { work } or { knowledge }
 *   next     the list, if you have it (a work brings its own); else it is asked for
 *   onSent   (out, step) => after it was handed over (a flash, a redraw)
 */
export async function nextSteps(box, { kind, source, office = null, next = null, filterKinds = null, onSent = () => {} } = {}) {
  const all = next || (await call('GET', `/v1/works/next?kind=${encodeURIComponent(kind)}`)).next || [];
  const list = filterKinds ? all.filter((s) => filterKinds.includes(s.makes)) : all;
  box.replaceChildren();
  if (!list.length) return box;
  const form = el('div', { class: 'pw-hand', hidden: true });
  const open = (step) => {
    const more = el('textarea', { rows: 2, maxlength: 8000, placeholder: W('more') });
    const count = step.count ? el('select', { 'aria-label': W('count') }, Array.from({ length: step.count }, (_, i) => el('option', { value: i + 1 }, String(i + 1)))) : null;
    const msg = el('p', { class: 'b-problem', role: 'status' });
    const go = el('button', { type: 'button', class: 'btn', text: W('go') });
    go.onclick = async () => {
      go.disabled = true;
      const out = await call('POST', '/v1/works', { plugin: step.plugin, persona: step.persona || '', action: step.action, source, text: more.value, count: count ? Number(count.value) : undefined, office });
      go.disabled = false;
      if (!out.ok) { msg.textContent = out.error || '?'; return; }
      form.hidden = true;
      onSent(out, step);
    };
    form.replaceChildren(...[
      el('p', { class: 'pw-step' }, `${step.icon} ${step.name ? `${step.name} · ` : ''}${step.label}`),
      count ? el('label', { class: 'pw-count' }, `${W('count')} `, count) : null,
      el('label', { class: 'note' }, more), msg, el('div', { class: 's-row' }, go)].filter(Boolean));
    form.hidden = false;
    more.focus();
  };
  box.append(el('div', { class: 'pw-next' }, el('span', { class: 'pw-label', text: W('next') }),
    list.map((step) => el('button', { type: 'button', class: 's-mini', onclick: () => open(step) }, `${step.icon} ${step.name ? `${step.name} · ` : ''}${step.label}`))), form);
  return box;
}

/**
 * One work: what it is, how it is going, what it delivered, what came out of it and who goes on from it.
 *   extra    (box, work) => the part its plugin adds, or null
 *   hhmm     (ts) => the time, in the office's zone
 */
function workCard(w, { office = null, extra = null, hhmm = (ts) => new Date(ts).toLocaleTimeString(), onChange = () => {}, onSent = () => {} } = {}) {
  const status = t(`works.status.${w.status}`);
  const editForm = el('div', { class: 'pw-edit-form', hidden: true });
  const head = el('div', { class: 'pw-head' },
    el('span', { class: 'pw-kind', text: `${w.icon} ${kindName(w.kind)}` }),
    el('b', { class: 'pw-title', text: w.title }),
    el('span', { class: `pw-status ${w.status}`, text: `${status} · ${hhmm(w.updatedAt)}` }),
    el('button', { type: 'button', class: 'pw-edit-btn s-mini', title: W('edit'), 'aria-label': W('edit'), text: '✎', onclick: () => {
      const open = editForm.hidden;
      titleIn.value = w.title;
      noteIn.value = w.data?.note || '';
      editForm.hidden = !open;
    } }),
    el('button', { type: 'button', class: 'pw-forget', title: W('forget'), 'aria-label': W('forget'), text: '✕', onclick: async () => {
      if (!confirm(W('forgetAsk', { title: w.title }))) return;
      const out = await call('DELETE', `/v1/works/${encodeURIComponent(w.id)}`);
      if (out.ok) onChange();
    } }));
  const titleIn = el('input', { type: 'text', maxlength: 200, placeholder: W('editTitle'), 'aria-label': W('editTitle'), value: w.title });
  const noteIn = el('textarea', { rows: 2, maxlength: 2000, placeholder: W('editNote'), 'aria-label': W('editNote') });
  noteIn.value = w.data?.note || '';
  const editMsg = el('p', { class: 'b-problem', role: 'status' });
  const saveBtn = el('button', { type: 'button', class: 'btn', text: W('editSave') });
  saveBtn.onclick = async () => {
    saveBtn.disabled = true;
    const out = await call('PATCH', `/v1/works/${encodeURIComponent(w.id)}`, { title: titleIn.value, note: noteIn.value });
    saveBtn.disabled = false;
    if (!out.ok) { editMsg.textContent = out.error || '?'; return; }
    w = out.work; // update local copy so re-open shows fresh values
    head.querySelector('.pw-title').textContent = w.title;
    editMsg.textContent = W('editSaved');
    setTimeout(() => { if (editMsg.isConnected) editMsg.textContent = ''; }, 2000);
  };
  editForm.append(
    el('label', { class: 'b-field' }, el('span', {}, W('editTitle')), titleIn),
    el('label', { class: 'b-field' }, el('span', {}, W('editNote')), noteIn),
    editMsg,
    el('div', { class: 's-row' }, saveBtn,
      el('button', { type: 'button', class: 'btn ghost', text: W('editCancel'), onclick: () => { editForm.hidden = true; editMsg.textContent = ''; } })));
  const text = w.text ? el('div', { class: 'pw-text md', html: renderMarkdown(w.text) }) : null;
  const toggle = text && w.text.length > 400 ? el('button', { type: 'button', class: 'link', text: W('show') }) : null;
  if (toggle) { text.classList.add('cut'); toggle.onclick = () => { const cut = text.classList.toggle('cut'); toggle.textContent = W(cut ? 'show' : 'hide'); }; }
  const kids = w.children?.length ? el('div', { class: 'pw-kids' }, el('span', { class: 'pw-label', text: W('made') }),
    w.children.map((c) => el('div', { class: 'pw-kid' },
      el('span', { text: `${c.icon} ${c.who} · ${c.title}` }), el('span', { class: `pw-status ${c.status}`, text: t(`works.status.${c.status}`) }),
      c.status === 'failed' && c.error ? el('span', { class: 'hint bad', text: c.error }) : null,
      filesOf(c)))) : null;
  const own = el('div', { class: 'pw-extra' });
  if (extra) { try { extra(own, w); } catch { /* its part, not the card's */ } }
  const next = el('div');
  if (w.next?.length) nextSteps(next, { kind: w.kind, source: { work: w.id }, office, next: w.next, onSent });
  return el('li', { class: `pw-work ${w.status}`, 'data-work': w.id },
    head, editForm,
    w.data?.note ? el('p', { class: 'pw-note fl-dim', text: w.data.note }) : null,
    w.status === 'failed' && w.error ? el('p', { class: 'hint bad', text: w.error }) : null,
    w.canResume ? resumeRow(w, onChange) : null,
    // while it goes on, how; what it asks you and your answer (the same for every character)
    talkPart(w, { changed: onChange }), w.open ? null : [text, toggle, filesOf(w)], kids, own, next);
}

/** A work that failed is taken up again from its card: the same task, once more. */
function resumeRow(w, onChange) {
  const msg = el('span', { class: 'hint bad', role: 'status' });
  const go = el('button', { type: 'button', class: 'btn', text: `↻ ${W('resume')}` });
  go.onclick = async () => {
    go.disabled = true;
    const out = await call('POST', `/v1/tasks/${encodeURIComponent(w.taskId)}/resume`);
    if (out.ok) { onChange(); return; }
    go.disabled = false;
    msg.textContent = out.error || '?';
  };
  return el('div', { class: 's-row pw-resume' }, go, msg);
}

/** A work's first image: its own, or one of what came out of it (a post's picture). */
export function coverOf(w) {
  const all = [...(w.files || []), ...(w.children || []).flatMap((c) => c.files || [])];
  return all.find((f) => f.image) || null;
}
/** A work's text in one plain line (no Markdown marks), for its card in the gallery. */
export function excerptOf(text = '', max = 140) {
  const plain = String(text).replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#+\s*/gm, '').replace(/[*_`>#|-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

/** One work in the gallery: its image (or its card: icon, excerpt), its title and how it is going. */
function tile(w, onOpen) {
  const cover = coverOf(w);
  const status = t(`works.status.${w.status}`);
  return el('li', {}, el('button', { type: 'button', class: `pw-tile ${w.status}${cover ? ' img' : ''}`, title: `${w.title} · ${status}`, onclick: () => onOpen(w.id) },
    cover ? el('img', { src: cover.url, alt: w.title, loading: 'lazy' })
      : el('span', { class: 'pw-tile-card' }, el('span', { class: 'pw-tile-icon', text: w.icon || '📄' }), el('span', { class: 'pw-tile-text', text: excerptOf(w.text) || kindName(w.kind) })),
    el('span', { class: 'pw-tile-title', text: w.title }),
    el('span', { class: `pw-dot ${w.status}`, 'aria-label': status })));
}

/**
 * A plugin's works, newest first (GET /v1/works?plugin=), as a gallery; a click on one opens it whole (workCard),
 * with a way back. `extra(w)` gives the part a work's plugin adds to it (or null). What still goes on is shown whole in
 * `now`, wherever the dialog puts it: her question is never behind a click. Returns { refresh } so the dialog
 * redraws them when one changes.
 */
export function worksList(box, { plugin, persona, office = null, extra = () => null, hhmm, onSent = () => {}, onSeen = () => {}, now = null, limit = 30 } = {}) {
  const grid = el('ul', { class: 'pw-grid' });
  const detail = el('div', { class: 'pw-detail' });
  box.replaceChildren(el('h3', { class: 'pw-h', text: W('title') }), grid, detail);
  let later = null, works = [], opened = null;
  // while you write or tick something in it, a change waits (a redraw would take what you were doing)
  const busy = () => { const a = document.activeElement; return (box.contains(a) || now?.contains(a)) && /^(TEXTAREA|SELECT|INPUT)$/.test(a?.tagName || ''); };
  const openOne = (id) => { opened = id; draw(); };
  function draw() {
    const w = opened && works.find((x) => x.id === opened), rest = now ? works.filter((x) => !x.open) : works;
    now?.replaceChildren(...works.filter((x) => x.open).map((x) => el('section', { class: 'rq-open' }, el('h4', {}, `${W('asked')}: ${x.asked || x.title}`), talkPart(x, { changed: refresh }))));
    if (opened && !w) opened = null;
    grid.hidden = !!w;
    detail.hidden = !w;
    if (w) {
      onSeen(w);
      detail.replaceChildren(
        el('button', { type: 'button', class: 'link pw-back', text: `← ${W('gallery')}`, onclick: () => openOne(null) }),
        el('ul', { class: 'pw-list' }, workCard(w, { office, extra: extra(w), hhmm, onChange: refresh, onSent: (r, step) => { onSent(r, step); refresh(); } })));
      return;
    }
    grid.replaceChildren(...(rest.length ? rest.map((x) => tile(x, openOne)) : [el('li', { class: 'hint pw-none', text: W('none') })]));
  }
  async function refresh() {
    clearTimeout(later);
    if (busy()) { later = setTimeout(refresh, 3000); return; }
    // one persona's (its own: ''), or all of the plugin's
    const out = await call('GET', `/v1/works?plugin=${encodeURIComponent(plugin)}${persona === undefined ? '' : `&persona=${encodeURIComponent(persona)}`}&limit=${limit}`);
    if (!box.isConnected) return;
    if (!out.ok) { grid.hidden = false; detail.hidden = true; grid.replaceChildren(el('li', { class: 'hint bad', text: out.error || '?' })); return; }
    // reading your channels or her tool's balance is the plugin's business, not something she made
    works = out.works.filter((w) => !HOUSEKEEPING.has(w.kind));
    draw();
  }
  refresh();
  return { refresh };
}
