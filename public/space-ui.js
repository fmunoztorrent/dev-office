// Your space in the web view (server/space.js): all you made or changed from the game, by kind, and where it is kept.
// One thing to do in sight: touching something opens it. Nothing is changed here: each thing is, in its own place.

import { h, sheetDialog } from './dom.js';
import { t } from './i18n.js';
import { failed } from './net.js';

const S = (k, v) => t(`space.ui.${k}`, v);

/** @param go  (open) => opens something: 'crew:<id>', 'app:<id>' */
export function createSpace({ go, make }) {
  const box = sheetDialog({ id: 'space', app: 'space', who: 'manager', className: 'space-dlg', title: () => `🗄️ ${S('title')}`, closeLabel: () => t('settings.close') });
  const leave = (fn) => () => { box.close(); fn(); };
  const inside = (x) => [h('b', { text: `${x.icon} ${x.name}`.trim() }), [x.note, x.over ? S('over', { name: x.over }) : ''].some(Boolean) ? h('span', { text: [x.note, x.over ? S('over', { name: x.over }) : ''].filter(Boolean).join(' · ') }) : null];
  const item = (x) => h('li', {}, x.open ? h('button', { type: 'button', class: 'space-item', onclick: leave(() => go(x.open)) }, ...inside(x)) : h('div', { class: 'space-item' }, ...inside(x)));

  function render(out) {
    if (!out.ok && out.error) { box.body.replaceChildren(h('p', { class: 'b-problem', role: 'status', text: out.error })); return; }
    const kinds = [...new Set(out.items.map((x) => x.kind))];
    box.body.replaceChildren(
      h('p', { class: 'space-about', text: S('about') }),
      ...(kinds.length ? kinds.map((k) => h('section', { class: 'space-part' }, h('h3', { text: S(`kind.${k}`) }), h('ul', {}, out.items.filter((x) => x.kind === k).map(item)))) : [h('p', { class: 'space-none', text: S('none') })]),
      out.place ? h('details', { class: 'crew-more' }, h('summary', { text: S('where') }), h('p', { text: S('folder') }), h('code', { class: 'space-place', text: out.place })) : '',
    );
    box.foot.replaceChildren(h('button', { type: 'button', class: kinds.length ? 'btn ghost' : 'btn', text: t('crew.ui.make'), onclick: leave(make) }));
  }
  return {
    async open() {
      box.open();
      render(await fetch('/v1/space').then((r) => r.json()).catch(failed));
    },
  };
}
