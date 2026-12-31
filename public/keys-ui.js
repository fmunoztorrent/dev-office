// What a character's program needs of this computer, to fill in: its keys (typed here, kept by the system's keychain and
// never shown again: server/keys.js) and the programs to install. The same in the character's own card (public/crew-ui.js)
// and in ⚙ › Plugins. A page that is not on the computer never draws it.

import { t } from './i18n.js';

const K = (k, v) => t(`keys.ui.${k}`, v);

/**
 * @param el       the caller's own maker of elements
 * @param needs    { keys, programs } as the office says them (server/preflight.js)
 * @param send     (method, path, body) → what the office answers
 * @param changed  () => a key was saved or removed
 * @param say      (text, bad) => a line about it
 * @returns {{ box: HTMLElement | null, save: () => Promise<boolean> }}  `save`: keeps what is typed and not saved yet
 */
export function needsForm({ el, plugin, needs, send, changed = () => {}, say = () => {} }) {
  const typed = [];
  const where = (x) => (/^https:\/\//.test(x.url) ? el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, K('get')) : null);
  const at = (x) => `/v1/keys/${plugin}/${x.id}`;
  const field = (x) => {
    const input = el('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', maxlength: 2000, 'aria-label': x.label });
    typed.push({ x, input });
    return el('label', { class: 'note' }, el('span', {}, x.label, x.optional ? ` (${K('optional')})` : ''), x.help || x.url ? el('small', { class: 'key-help' }, x.help, x.help && x.url ? ' ' : null, where(x)) : null, input);
  };
  const row = (x) => {
    if (!x.has) return field(x);
    const line = el('p', { class: 'key-row' }, el('span', {}, `✓ ${x.label} · ${K('saved')}`));
    line.append(el('button', { type: 'button', class: 's-mini', onclick: () => { const f = field(x); line.replaceWith(f); f.querySelector('input').focus(); } }, K('change')),
      el('button', { type: 'button', class: 's-mini', onclick: async () => { if (!confirm(K('removeAsk', { label: x.label }))) return; const out = await send('DELETE', at(x)); if (!out.ok) say(out.error, true); changed(); } }, K('remove')));
    return line;
  };
  const program = (x) => el('p', { class: 'key-row' }, el('span', {}, x.has ? `✓ ${K('installed', { name: x.label })}` : `${K('install', { name: x.label })}${x.optional ? ` (${K('optional')})` : ''}`), x.has ? null : where(x));
  const { keys = [], programs = [] } = needs || {};
  if (!keys.length && !programs.length) return { box: null, save: async () => true };
  return {
    box: el('div', { class: 'key-form' }, keys.map(row), programs.map(program), keys.some((x) => !x.has) ? el('p', { class: 'fl-dim' }, K('place')) : null),
    async save() {
      for (const { x, input } of typed) {
        if (!input.isConnected || !input.value.trim()) continue;
        const out = await send('PUT', at(x), { value: input.value });
        if (!out.ok) { say(out.error, true); input.focus(); return false; }
        input.value = '';
      }
      return true;
    },
  };
}
