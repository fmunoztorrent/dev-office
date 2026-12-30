// The user's space: everything they made or changed from the game, in one list, and the folder of this computer where it
// is kept. Whatever is made from the game is theirs and lives only there (docs/space.md): the folders the office comes
// with (characters/, apps/, plugins/, engines/) are never written, so an update never takes anything of theirs.
//
//   <the office's folder>/office.db         characters, apps, changes over what came, screens, organizations, skills and tools
//   <the office's folder>/plugins/<id>      the characters with a program of their own, turned on
//   <the office's folder>/plugin-drafts/    the same, while they are made
//   <the office's folder>/peers/<work>/     the files another office of yours, or that lends you someone, gave you
//
// It only reads: each thing is made, changed and undone by its own feature. A new kind of thing the user can make is one
// more line here (test/space.test.js).

import path from 'node:path';

/** What there can be, in the order it is shown. */
export const SPACE = Object.freeze(['character', 'change', 'app', 'program', 'way', 'screen', 'organization', 'office', 'skill', 'tool']);

/** { place: the folder (null: a database in memory), items: [{ kind, id, name, icon, note, over, open }] }. */
export function spaceOf({ store, kernel, apps, plugins, workshop, layouts, orgs, mine, peers = null }) {
  const items = [];
  const add = (kind, id, name, { icon = '', note = '', over = '', open = null } = {}) => items.push({ kind, id, name: String(name || id), icon, note, over, open });
  const who = (c) => ({ icon: c.icon, note: c.name, over: c.over?.name || '', open: `crew:${c.id}` });
  for (const c of kernel.list()) if (c.yours || c.changed) add(c.yours ? 'character' : 'change', c.id, c.look.name, who(c));
  for (const a of apps.list()) if (a.yours || a.changed) add(a.yours ? 'app' : 'change', a.id, a.name, { icon: a.icon, open: `app:${a.id}` });
  const all = plugins.list();
  for (const p of all) if (!p.builtin) add('program', p.id, p.persona?.look?.name || p.name, { icon: p.icon, note: p.name });
  for (const d of workshop.list()) add('program', d.id, d.look?.name || d.name, { icon: d.icon, note: d.name, open: `crew:${d.id}` });
  for (const p of all) if (plugins.changedOf(p.id)) add('way', p.id, p.persona?.look?.name || p.name, { icon: p.icon });
  for (const s of layouts.list()) add('screen', s.id, s.name);
  for (const o of orgs.list()) add('organization', o.id, o.name);
  for (const o of peers?.list() || []) add('office', o.id, o.name, { icon: '🌐', open: `peer:${o.id}` });
  for (const x of mine.store.listMine()) add(x.kind, String(x.id), x.title || x.name);
  items.sort((a, b) => SPACE.indexOf(a.kind) - SPACE.indexOf(b.kind));
  return { place: store.file && store.file !== ':memory:' ? path.dirname(store.file) : null, items };
}
