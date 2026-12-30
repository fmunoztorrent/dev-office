// «More» (the last button of the dock): everything the game can do that is not in sight, each with its name and what it
// is for, in words. It is the list of the game's actions (interface.js), so a new one is here by itself; what is for
// whoever programs comes folded, at the end. Nothing to configure and nothing hidden: only out of the way.
import { t } from './i18n.js';
import { h, sheetDialog } from './dom.js';
import { TWICE } from './interface.js';

const GROUPS = ['work', 'people', 'company', 'screen', 'machine'];

/**
 * What goes in it, by group: every action that can be done now, except the ones already in sight (`shown`) and the ones
 * another one opens. `away`: the page is not on the office's computer; what is only done there goes together, at the end.
 */
export function moreOf(actions, shown = [], away = false) {
  const here = actions.filter((a) => !a.hidden && !shown.includes(a.id) && !TWICE[a.id]?.every((id) => actions.some((b) => b.id === id)));
  const there = (a) => away && a.at === 'computer';
  return [...GROUPS.map((id) => ({ id, actions: here.filter((a) => a.group === id && !there(a)) })), { id: 'computer', actions: here.filter(there) }].filter((g) => g.actions.length);
}

/**
 * @param actions  () => the game's actions as they are now (interface.js state().actions)
 * @param run      (id) => does one
 * @param shown    the ids that have their own button in sight
 * @param away     () => whether the page is not on the office's computer (where.js)
 */
export function createMore({ actions, run, shown, away = () => false }) {
  const box = sheetDialog({ id: 'more', app: 'guide', who: 'manager', className: 'more-dlg', title: () => t('more.title'), closeLabel: () => t('settings.close') });
  const item = (a) => h('button', { type: 'button', class: 'more-item', 'data-action': a.id, onclick: () => { box.close(); run(a.id); } },
    h('span', { class: 'more-icon', 'aria-hidden': 'true', text: a.icon }),
    h('span', { class: 'more-text' }, h('b', { text: a.label }), h('span', { text: a.hint })),
    a.count ? h('span', { class: 'more-count', text: String(a.count) }) : null);
  const list = (g) => h('div', { class: 'more-list' }, g.actions.map(item));
  return {
    open() {
      const { body, foot } = box.open();
      foot.hidden = true;
      body.replaceChildren(...moreOf(actions(), shown, away()).map((g) => (g.id === 'machine'
        ? h('details', { class: 'more-group' }, h('summary', { text: t(`more.groups.${g.id}`) }), list(g))
        : h('section', { class: 'more-group' }, h('h3', { text: g.id === 'computer' ? `🖥 ${t('where.mark')}` : t(`more.groups.${g.id}`) }), list(g)))));
      body.scrollTop = 0;
    },
    get isOpen() { return box.isOpen; },
  };
}
