// The map room: the company's room of the office (top right, where the archive's shelves are), with everything
// that covers more than one department in one place. Its tabs, on top of each of its dialogs:
//
//   orders      your order (only words: the planning routes it), how your latest orders are going and the company
//   directives  the company's directives (its standards), to read
//   archive     what the company knows (notes, decisions, documents, skills, connectors…)
//   map         the company's architecture (⚙ › Map)
//   daily       the company's daily: every department's at once
//
// It used to be the executive floor, a floor of its own above the offices: now it is a room you click.

import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
export const MAP_TABS = ['orders', 'directives', 'archive', 'map', 'daily'];
const ICON = { orders: '🏛', directives: '📜', archive: '📚', map: '🗺', daily: '🗣' };
// the tabs that are a dialog of the room (the others open somewhere else and leave the room)
const DIALOG = { orders: 'order', directives: 'directives', archive: 'archive' };

/**
 * @param open  { orders, directives, archive, map, daily }: what opens each tab
 */
export function createMapRoom(open) {
  const st = { last: 'orders' };

  /** The tabs, under the header of each of the room's dialogs (made once, labels on every open). */
  for (const [tab, id] of Object.entries(DIALOG)) {
    const dialog = $(id);
    const head = dialog?.querySelector('.brief-head');
    if (!head) continue;
    const nav = document.createElement('nav');
    nav.className = 'mr-tabs';
    nav.dataset.here = tab;
    for (const to of MAP_TABS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.tab = to;
      b.onclick = () => go(to, dialog);
      nav.append(b);
    }
    head.after(nav);
  }

  /** The labels in the interface's language, and which tab is here. */
  function label() {
    for (const nav of document.querySelectorAll('.mr-tabs')) {
      for (const b of nav.querySelectorAll('button')) {
        const on = b.dataset.tab === nav.dataset.here;
        b.textContent = `${ICON[b.dataset.tab]} ${t(`maproom.tab.${b.dataset.tab}`)}`;
        b.classList.toggle('on', on);
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      }
      nav.setAttribute('aria-label', t('maproom.title'));
    }
  }

  /** From a tab of the room to another: its dialog closes and the other opens. */
  function go(tab, from) {
    if (from?.id === DIALOG[tab]) return;
    from?.close();
    show(tab);
  }

  function show(tab) {
    if (DIALOG[tab]) st.last = tab;
    label();
    open[tab]?.();
  }

  /** Opens the room: the tab you were on last (or the one asked for). */
  return { open: (tab = st.last) => show(MAP_TABS.includes(tab) ? tab : 'orders'), get last() { return st.last; } };
}
