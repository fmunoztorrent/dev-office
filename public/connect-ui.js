// The agents of this computer that the office cannot see yet: a line at the top that says so, and how to connect them,
// step by step, for someone who has never opened a terminal. The office does not run it for you: it changes how each
// agent is set up, so it is yours to do. On a phone there is nothing to connect (its gate never says it).
import { t } from './i18n.js';
import { h, sheetDialog } from './dom.js';

const HIDDEN = 'dto.setupNoteHidden';
const keyOf = (list) => list.map((a) => a.id).sort().join(',');
/** The command that connects them. */
export const fixOf = (list) => (list.length === 1 ? list[0].fix : `dev-team-office setup --only ${list.map((a) => a.id).join(',')}`);

/** @param note  the line's element. @param look  () => asks again which ones are missing (a promise of the list) */
export function createConnect({ note, look }) {
  const box = sheetDialog({ id: 'connect', app: 'sources', who: 'manager', className: 'connect-dlg', title: () => t('connect.title'), closeLabel: () => t('settings.close') });
  let gaps = [], timer = null;
  const text = h('span', { class: 'setup-note-text' });
  const how = h('button', { type: 'button', class: 'attention-go', onclick: () => open() });
  const hide = h('button', { type: 'button', class: 'setup-note-x', text: '✕', onclick: () => { try { localStorage.setItem(HIDDEN, keyOf(gaps)); } catch { /* only for now */ } note.hidden = true; } });
  note.replaceChildren(text, how, hide);

  function open() {
    if (!gaps.length) return;
    const { body, foot } = box.open();
    foot.hidden = true;
    const names = gaps.map((a) => a.label), line = fixOf(gaps);
    const copy = h('button', { type: 'button', class: 'btn', text: t('connect.copy') });
    copy.onclick = () => navigator.clipboard?.writeText(line).then(() => { copy.textContent = t('connect.copied'); setTimeout(() => { copy.textContent = t('connect.copy'); }, 1500); }).catch(() => {});
    const [first, paste, back] = [0, 1, 2].map((i) => t(`connect.steps.${i}`));
    body.replaceChildren(
      h('p', { text: t('connect.lead', { agents: names.length === 1 ? names[0] : t('narrate.list', { first: names.slice(0, -1).join(', '), last: names.at(-1) }) }) }),
      h('ol', { class: 'connect-steps' }, h('li', { text: first }), h('li', {}, paste, h('div', { class: 'connect-line' }, h('code', { text: line }), copy)), h('li', { text: back })),
      h('p', { class: 'hint', text: t('connect.what') }));
  }
  function set(list) {
    gaps = Array.isArray(list) ? list.filter((a) => a?.id && a?.label) : [];
    let hidden = null;
    try { hidden = localStorage.getItem(HIDDEN); } catch { /* a private window */ }
    note.hidden = !gaps.length || hidden === keyOf(gaps);
    text.textContent = t('connect.note'); how.textContent = t('connect.how');
    hide.title = t('connect.hide'); hide.setAttribute('aria-label', hide.title);
    clearInterval(timer);
    if (!gaps.length) { if (box.isOpen) box.close(); return; }
    timer = setInterval(() => look().then(set).catch(() => {}), box.isOpen ? 5_000 : 60_000);
  }
  return { set, open, refresh: () => set(gaps), get missing() { return gaps.length; } };
}
