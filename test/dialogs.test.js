// What the game opens, as an engine gets it (public/dialogs.js): every dialog says what it is, and its parts and its
// forms are found by the contract, never by the names of the page's classes.
import './es.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ACTIONS, NO_UI } from '../public/interface.js';
import { FORM_WORDS, NAMED, PARTS, WORDS, createDialogs, describeDialog, formOf } from '../public/dialogs.js';

const ROOT = path.join(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const scripts = [...fs.readdirSync(path.join(ROOT, 'public')).filter((f) => f.endsWith('.js')).map((f) => `public/${f}`),
  ...fs.readdirSync(path.join(ROOT, 'plugins')).flatMap((id) => { const d = `plugins/${id}/client`; return fs.existsSync(path.join(ROOT, d)) ? fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`) : []; })];
const html = read('public/index.html'), css = read('public/style.css'), code = scripts.map(read).join('\n');

/** Enough of an element for dialogs.js: a tag, its attributes and its children. */
class El {
  constructor(tag, attrs = {}, ...children) {
    this.tagName = tag.toUpperCase(); this.attrs = attrs; this.children = children; this.hidden = !!attrs.hidden; this.id = attrs.id || '';
    this.dataset = new Proxy(attrs, { get: (a, k) => a[`data-${String(k)}`], set: (a, k, v) => { a[`data-${String(k)}`] = v; return true; } });
    for (const c of children) c.parentElement = this;
  }
  get textContent() { return (this.attrs.text || '') + this.children.map((c) => c.textContent).join(''); }
  one(sel) {
    const not = [...sel.matchAll(/:not\(([^)]*)\)/g)].map((m) => m[1]), s = sel.replace(/:not\([^)]*\)/g, '');
    const tag = /^[a-z][\w-]*/i.exec(s)?.[0], cls = [...s.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
    const at = [...s.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)], mine = (this.attrs.class || '').split(' ');
    return (!tag || tag.toUpperCase() === this.tagName) && cls.every((c) => mine.includes(c)) && at.every(([, k, v]) => (v === undefined ? k in this.attrs : this.attrs[k] === v)) && !not.some((n) => this.one(n));
  }
  matches(sel) {
    const deep = /^:is\((.*)\) (\w+)$/.exec(sel);
    if (deep) { if (!this.one(deep[2])) return false; for (let e = this.parentElement; e; e = e.parentElement) if (e.matches(deep[1])) return true; return false; }
    return sel.split(',').some((s) => this.one(s.trim()));
  }
  get all() { return this.children.flatMap((c) => [c, ...c.all]); }
  querySelectorAll(sel) { return this.all.filter((e) => e.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  contains(e) { return e === this || this.all.includes(e); }
  click() { this.pressed = true; }
}
const el = (...a) => new El(...a);

test('cada diálogo dice qué es: uno nuevo no llega sin nombre a un motor', () => {
  // (without one on purpose: a person's own, or a window of the settings, which has no button of its own)
  const NONE = new Set(['task-reply', 'crew', 'request', 's-repo-dialog', 'pick-repo']);
  const known = new Set([...ACTIONS.map((a) => a.id), 'experts']);
  for (const [tag, id] of html.matchAll(/<dialog id="([\w-]+)"[^>]*>/g)) {
    const app = /data-app="([\w-]+)"/.exec(tag)?.[1];
    assert.ok(known.has(app), `#${id}: data-app`);
    assert.match(tag, /data-who="(manager|frontend|backend|qa)"/, id);
  }
  const made = [...code.matchAll(/(?:sheetDialog|(?:el|h)\('dialog',)\s*\(?\{ id: '([\w-]+)'([^\n]*)/g)];
  assert.ok(made.length >= 9, String(made.length));
  for (const [, id, rest] of made) if (!NONE.has(id)) assert.ok(/(?:'data-app'|\bapp): '[\w-]+'/.test(rest) || new RegExp(`id: '${id}'[\\s\\S]{0,9000}?dataset\\.app = '`).test(code), `#${id}: data-app`);
});

test('las partes de un diálogo existen en la página, y un formulario usa sólo palabras del contrato', () => {
  for (const [part, where] of Object.entries({ ...PARTS, ...NAMED })) for (const c of where.matchAll(/\.([\w-]+)/g)) assert.ok(new RegExp(`class="[^"]*\\b${c[1]}\\b|class(?:Name =|:) '[^']*\\b${c[1]}\\b`).test(html + code), `${part}: .${c[1]}`);
  for (const c of WORDS.where.matchAll(/\.([\w-]+)/g)) assert.ok(css.includes(`.${c[1]}`) || code.includes(c[1]), `.${c[1]}`);
  const forms = [...html.matchAll(/data-form(?:="([^"]*)")?[ >]/g), ...code.matchAll(/'data-form': '([^']*)'/g)];
  assert.ok(forms.length >= 9, String(forms.length));
  for (const [, words = ''] of forms) for (const w of words.split(' ').filter(Boolean)) assert.ok(FORM_WORDS.includes(w), w);
});

test('lo que recibe un motor: el diálogo, sus partes y su formulario, sin contar lo que agregó él', () => {
  const send = el('button', { type: 'submit', class: 'btn' }), leave = el('button', { class: 'btn ghost' }), more = el('button', { class: 'btn ghost' });
  const label = el('span'), field = el('textarea'), told = el('p', { role: 'status' }), gone = el('label', { hidden: true });
  const form = el('div', { class: 'brief-body', 'data-form': 'extra stays' }, label, field, told, gone, el('div', { 'data-engine': '' }));
  const foot = el('footer', { class: 'brief-foot' }, el('button', { 'data-engine': '', class: 'btn' }), more, leave, send);
  const x = el('button', { class: 'brief-x' }), d = el('dialog', { id: 'brief', 'data-app': 'brief', 'data-who': 'manager' }, el('header', { class: 'brief-head' }, el('h2', { text: ' ✉️ Encargo ' }), x), form, foot);
  const out = describeDialog(d, (app) => `para ${app}`);
  assert.deepEqual([out.id, out.app, out.group, out.who, out.about, out.title], ['brief', 'brief', 'work', 'manager', 'para brief', '✉️ Encargo']);
  for (const part of Object.keys(PARTS)) assert.equal(out.parts[part].attrs['data-part'], part);
  assert.equal(out.forms.length, 1);
  const f = out.forms[0];
  assert.ok(f.foot === foot && f.send === send && f.leave === leave && f.stays && !f.each && !f.keep);
  assert.deepEqual(f.parts, [{ el: label, lead: true }, { el: field, lead: false }]);
  out.close();
  assert.ok(x.pressed, 'se cierra como su propia ✕');
  // a form of its own row of buttons, and one that nobody can send
  const go = el('button', { class: 'primary' }), row = el('div', { 'data-form-foot': '' }, el('button'), go), own = el('form', { 'data-form': '' }, field, row);
  assert.ok(formOf(own).send === go && formOf(own).foot === row && formOf(own).parts.length === 1);
  assert.equal(formOf(el('div', { 'data-form': '' }, el('input'))), null);
  // a dialog of a plugin that says nothing: it has no app, and nothing breaks
  const bare = describeDialog(el('dialog'));
  assert.deepEqual([bare.id, bare.app, bare.who, bare.about, bare.title, bare.forms], ['dialog', '', null, '', '', []]);
});

test('los botones, las pestañas y las opciones también tienen un nombre que no cambia', () => {
  const [go, back, drop, own] = ['btn', 'btn ghost', 'btn ghost danger', 'btn'].map((c, i) => el('button', { class: c, ...(i === 3 ? { 'data-engine': '' } : {}) }));
  const tabs = el('nav', { class: 'mr-tabs' }), pick = el('div', { class: 'pr-opts' });
  describeDialog(el('dialog', {}, tabs, pick, el('footer', { class: 'brief-foot' }, back, drop, own, go)));
  assert.deepEqual([go, back, drop].map((b) => [b.attrs['data-part'], b.attrs['data-tone']]), [['action', 'main'], ['action', 'quiet'], ['action', 'danger']]);
  assert.deepEqual([tabs, pick].map((e) => e.attrs['data-part']), ['tabs', 'choices']);
  assert.equal(own.attrs['data-part'], undefined, 'lo que agregó el motor es suyo');
});

test('sin página no hay diálogos, y quien pregunta no se cae', () => {
  for (const d of [createDialogs({ page: null }), NO_UI.dialogs]) {
    assert.deepEqual(d.open(), []);
    assert.equal(typeof d.on(() => {}), 'function');
    assert.ok(d.words.where && d.words.raw);
  }
});
