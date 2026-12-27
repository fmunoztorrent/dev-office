// Choosing the 3D body of a character, and bringing one in from a file: the field that ⚙ › Company › Characters and the
// characters' dialog show. What a file must have is the contract (public/sdk/body.js); the office checks it and says why not.

import { t } from './i18n.js';

const B = (key, vars) => t(`body.${key}`, vars);
const ask = (method, path, body) => fetch(path, { method, body, headers: body ? { 'content-type': 'model/gltf-binary' } : {} }).then((r) => r.json()).catch(() => ({ ok: false, error: t('body.offline') }));
let all = null; // the ones this office has (asked for once, and after each change)

/** What there is to know of one before using it: whose it is, what they allow, and how much it weighs. */
function bodyWords(b) {
  const mb = (b.weight.bytes / 1048576).toFixed(1);
  return [b.author ? B('by', { author: b.author }) : null, b.use ? B(`use.${b.use}`) : B('use.unknown'), B('weighs', { mb, triangles: b.weight.triangles.toLocaleString() })].filter(Boolean).join(' · ');
}

/**
 * @param el      the page's element maker: (tag, attrs, …children)
 * @param value   the id of the one they wear, or nothing
 * @param onPick  (id | false, what to say, whether it went well)
 */
export function bodyField({ el, value, onPick, name = '' }) {
  const box = el('div', { class: 'body-field' }), label = B('label');
  const file = el('input', { type: 'file', accept: '.vrm,.glb,model/gltf-binary', hidden: true, 'aria-hidden': 'true', tabindex: '-1' });
  const draw = () => {
    const now = (all || []).find((b) => b.id === value);
    const select = el('select', { 'aria-label': name ? `${label}: ${name}` : label }, el('option', { value: '' }, B('drawn')), (all || []).map((b) => el('option', { value: b.id }, b.name)), value && all && !now ? el('option', { value }, B('gone')) : null);
    select.value = value || '';
    select.onchange = () => { value = select.value || false; onPick(value); draw(); };
    const bring = el('button', { type: 'button', class: 's-mini', onclick: () => file.click() }, B('import'));
    const out = now ? el('button', { type: 'button', class: 's-mini', title: B('removeTitle', { name: now.name }), onclick: async () => {
      if (!confirm(B('removeAsk', { name: now.name }))) return;
      const r = await ask('DELETE', `/v1/bodies/${now.id}`);
      if (!r.ok) return onPick(value, r.error, false);
      all = r.bodies; value = false; onPick(false, B('removed', { name: now.name }), true); draw();
    } }, B('remove')) : null;
    const link = now && /^https?:/.test(now.license || '') ? el('a', { href: now.license, target: '_blank', rel: 'noopener noreferrer' }, B('license')) : null;
    box.replaceChildren(el('div', { class: 'body-row' }, select, bring, out), el('p', { class: 'hint' }, now ? bodyWords(now) : B(value && all ? 'goneHint' : 'hint'), link ? ' · ' : null, link), file);
  };
  file.onchange = async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    box.setAttribute('aria-busy', 'true'); onPick(value, B('reading', { name: f.name }), true);
    const r = await ask('POST', `/v1/bodies?name=${encodeURIComponent(f.name)}`, f);
    box.removeAttribute('aria-busy');
    if (!r.ok) return onPick(value, r.error, false);
    all = r.bodies; value = r.body.id;
    onPick(value, [B('added', { name: r.body.name }), ...(r.warnings || [])].join(' '), true); draw();
  };
  draw();
  if (!all) ask('GET', '/v1/bodies').then((r) => { all = r.bodies || []; draw(); });
  return box;
}
