// The tool picker the office lends its plugins (ctx.lib.toolPicker): a persona plugin's tool on its settings
// page. A preset, none, or your own (a command, a REST call or an MCP server, public/tool-kit.js), with a live
// preview of what the agent reads. What you type is a draft until saved, so a redraw does not lose it.

import { t } from './i18n.js';
import { VIAS, cleanTool, howTo } from './tool-kit.js';

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else if (k === 'checked') n.checked = !!v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
}
const option = (value, label, selected) => el('option', { value, selected: selected || undefined }, label);

/** A tool error ({ key, ...vars } from cleanTool) in words. */
export const toolError = (e) => (e && typeof e === 'object' ? t(`toolkit.err.${e.key}`, e) : String(e || ''));

/**
 * Draws the picker in `box`.
 *   tool      the saved tool (or null)
 *   presets   { id: definition } and labels { id: words }
 *   howto     { head, vars, after, setup } for the preview (public/tool-kit.js, howTo)
 *   id        the plugin's id (the preview's file name)
 *   save      async (value) → { ok, error? }: a preset's id, null (none) or a definition
 *   draft     an object kept by the caller across redraws (the draft lives in draft.tool)
 */
export function toolPicker(box, { tool = null, presets = {}, labels = {}, howto = {}, id = '', save, draft = {} }) {
  const T = (k, v) => t(`toolkit.${k}`, v);
  const draw = () => toolPicker(box, { tool, presets, labels, howto, id, save, draft });
  const f = draft.tool || (tool ? structuredClone(tool) : null);
  const pick = f ? f.preset || 'custom' : 'off';
  const preview = el('pre', { class: 's-code s-tools-preview' }, howTo(f, howto));
  const live = () => { const r = cleanTool(f, presets); preview.textContent = howTo(r.ok ? r.tool : f, howto); };
  const bind = (k, parse = (x) => x) => (e) => { f[k] = parse(e.target.value); draft.tool = f; live(); };
  const headers = (txt) => Object.fromEntries(txt.split('\n').map((l) => l.split(/:(.*)/s)).filter(([k]) => k?.trim()).map(([k, v]) => [k.trim(), (v || '').trim()]));
  const field = (label, input) => el('label', { class: 'b-field' }, el('span', {}, label), input);
  const msg = el('p', { class: 'hint', role: 'status' });
  const commit = async (value) => {
    const r = await save(value);
    if (!r?.ok) { msg.textContent = toolError(r?.error); return; }
    delete draft.tool;
    tool = r.tool ?? null;
    draw();
    box.querySelector('[role=status]').textContent = T('saved');
  };
  const select = el('select', { 'aria-label': T('preset'), onchange: (e) => {
    const v = e.target.value;
    if (v === 'custom') { draft.tool = { via: 'cli', name: '', command: '' }; draw(); } else commit(v === 'off' ? null : v);
  } }, option('off', T('off'), pick === 'off'), Object.keys(presets).map((p) => option(p, labels[p] || p, pick === p)), option('custom', T('custom'), pick === 'custom'));
  const fields = !f ? [] : [
    field(T('via'), el('select', { onchange: (e) => { draft.tool = { ...f, via: e.target.value, preset: undefined }; draw(); } }, VIAS.map((v) => option(v, T(`vias.${v}`), v === f.via)))),
    field(T('name'), el('input', { type: 'text', value: f.name || '', maxlength: 40, oninput: bind('name') })),
    f.via === 'cli' ? field(T('command'), el('textarea', { rows: 3, class: 's-code', spellcheck: 'false', value: f.command || '', oninput: bind('command') })) : null,
    f.via === 'http' ? [
      field(T('method'), el('select', { onchange: bind('method') }, ['GET', 'POST', 'PUT', 'PATCH'].map((m) => option(m, m, m === (f.method || 'POST'))))),
      field(T('url'), el('input', { type: 'text', value: f.url || '', oninput: bind('url') })),
      field(T('headers'), el('textarea', { rows: 2, class: 's-code', spellcheck: 'false', value: Object.entries(f.headers || {}).map(([k, v]) => `${k}: ${v}`).join('\n'), oninput: bind('headers', headers) })),
      el('p', { class: 'hint' }, T('headersHint')),
      field(T('body'), el('textarea', { rows: 3, class: 's-code', spellcheck: 'false', value: f.body || '', oninput: bind('body') })),
      field(T('result'), el('input', { type: 'text', value: f.result || '', oninput: bind('result') })),
    ] : null,
    f.via === 'mcp' ? [
      field(T('mcpUrl'), el('input', { type: 'text', value: f.url || '', placeholder: 'https://…/mcp', oninput: bind('url') })),
      field(T('mcpCommand'), el('input', { type: 'text', value: f.command || '', placeholder: 'npx', oninput: bind('command') })),
      field(T('mcpArgs'), el('input', { type: 'text', value: (f.args || []).join(' '), oninput: bind('args', (x) => x.split(/\s+/).filter(Boolean)) })),
      field(T('mcpServer'), el('input', { type: 'text', value: f.server || '', placeholder: 'claude_ai_Buffer', spellcheck: 'false', oninput: bind('server') })),
      field(T('tool'), el('input', { type: 'text', value: f.tool || '', oninput: bind('tool') })),
    ] : null,
    field(T('notes'), el('textarea', { rows: 3, value: f.notes || '', oninput: bind('notes') })),
    el('label', { class: 's-check' }, el('input', { type: 'checkbox', checked: f.paid !== false, onchange: (e) => { f.paid = e.target.checked; draft.tool = f; live(); } }), el('span', {}, T('paid'))),
    field(T('cost'), el('input', { type: 'text', value: f.cost || '', placeholder: T('costPh'), maxlength: 300, oninput: bind('cost') })),
    el('div', { class: 's-row' }, el('button', { type: 'button', class: 'btn', onclick: () => commit(f) }, t('settings.save'))),
  ];
  box.replaceChildren(field(T('preset'), select), ...fields.flat(Infinity).filter(Boolean), msg, el('p', { class: 'hint' }, T('preview', { id })), preview);
}
