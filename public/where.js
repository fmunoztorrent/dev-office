// «On the computer»: from a phone that is away from the office, some things are only looked at and done on the computer
// where it runs (what says which programs, folders and permissions there are). They are not hidden: they say so, and where
// they are, so you know what to do when you sit down.
//
// Whatever shows the game from outside says it with `data-away` on the page (<html data-away>).

import { h, sheetDialog } from './dom.js';
import { t } from './i18n.js';

/** Is this screen away from the computer of the office? */
export const isAway = (page = globalThis.document?.documentElement) => !!page?.hasAttribute('data-away');

export function createWhere() {
  const dialog = sheetDialog({ id: 'where', app: 'settings', who: 'manager', title: () => t('where.title'), closeLabel: () => t('settings.close'), className: 'where-dlg' });
  /** @param label  what it is; `path`: where it is there, step by step */
  return ({ label, path }) => {
    const { body, foot } = dialog;
    body.replaceChildren(
      h('p', { class: 'where-lead', text: t('where.lead', { what: label }) }),
      h('p', { class: 'hint', text: t('where.path') }), h('p', { class: 'where-path' }, ...path.flatMap((x, i) => [i ? h('span', { 'aria-hidden': 'true', text: '›' }) : null, h('b', { text: x })])));
    foot.replaceChildren(h('button', { type: 'button', class: 'btn', text: t('where.ok'), onclick: () => dialog.close() }));
    dialog.open();
  };
}
