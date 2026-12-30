// The company's offices (departments) and their people: areas, the daily, the retro, who is who, and a folder's instructions.
import { refuse, reply, result } from '../router.js';
import { lastTask, suggestLearnings, saveRetro, learningsOf } from '../retro.js';
import { characters, passersBy } from '../cast.js';
import { cardOf } from '../../public/sdk/abilities.js';
import { normRole } from '../roles.js';
import { defaultLook } from '../../public/sim.js';
import { exportCharacter, parseCharacter, changedLook } from '../../public/character.js';
import { t } from '../../public/i18n.js';

export function officeRoutes(route, { store, company, view, valid, setupDept, officesChanged, floor, say, standup, narrator, hub, archive, plugins, kernel, peers, bus, registry, areasPublic }) {
  const unknown = (id) => refuse(404, t('err.unknownOffice', { office: id }));
  /** A route of an office that has to exist. */
  const inOffice = (fn) => (c) => (company.has(c.params.id) ? fn(c, c.params.id) : unknown(c.params.id));

  route('GET', '/v1/offices', () => ({ offices: company.list(), view: view() }));
  route('POST', '/v1/offices', async ({ body }) => {
    const b = await body(), out = store.createOffice(b);
    if (out.ok) {
      if (out.office.kind !== 'dev') out.setup = setupDept(out.office, b);
      officesChanged();
      out.office = company.info(out.office.id);
      floor('exec', 'department', { text: out.office.name }); // operations takes note of the new department
    }
    return result(out, 201);
  });
  route('GET', '/v1/offices/:id', ({ params: { id } }) => { const o = company.info(id); return o ? { office: o } : unknown(id); });
  route('PUT PATCH', '/v1/offices/:id', async ({ params: { id }, body }) => {
    const b = await body(), before = store.getOffice(id)?.kind, out = store.updateOffice(id, b);
    if (out.ok) {
      if (out.office.kind !== 'dev' && out.office.kind !== before) out.setup = setupDept(out.office, b);
      officesChanged();
      out.office = company.info(id);
    }
    return result(out);
  });
  route('DELETE', '/v1/offices/:id', ({ params: { id } }) => {
    const old = store.getOffice(id), out = store.deleteOffice(id);
    if (out.ok) {
      const detached = plugins.officeDeleted(old || { id }, out.detached || []);
      if (detached.length) {
        out.detached = detached;
        out.notice = t('settings.plugins.detached', { names: detached.map((x) => x.name).join(', ') });
        say(out.notice);
      } else delete out.detached;
      officesChanged();
    }
    return result(out);
  });

  // the daily now (it also happens by itself every morning): what happened since the last one; the company's, every department's at once
  route('POST', '/v1/standup', () => reply(200, standup.runAll({ from: t('events.you') })));
  route('POST', '/v1/offices/:id/standup', inOffice((_, id) => reply(200, standup.run(id, { from: t('events.you') }))));
  // what someone did lately, in one sentence (the narrator): ?role=<role>&sub=<subagent>&name=&title=
  route('GET', '/v1/offices/:id/narrate', inOffice(async ({ q }, id) => reply(200, await narrator.line(id, { role: normRole(q('role')) || q('role'), subId: q('sub') || null, name: q('name') || '', title: q('title') || '' }))));
  // the retro of a project (the rug, at the meeting table): its last task and the learnings the office suggests; the ones
  // you keep ({ learnings, task? }) go to the archive, and the team gathers
  route('GET', '/v1/offices/:id/retro', inOffice((_, id) => { const task = lastTask({ hub, store, office: id }); return { task, suggestions: suggestLearnings(task) }; }));
  route('POST', '/v1/offices/:id/retro', inOffice(async ({ body }, id) => {
    const b = await body();
    const out = saveRetro({ archive, office: id, officeName: company.info(id)?.name, task: b.task && typeof b.task === 'object' ? b.task : lastTask({ hub, store, office: id }), learnings: b.learnings, from: t('events.you') });
    if (out.ok) company.ingest('generic', { session: 'office', office: id, kind: 'retro', text: t('retro.event', { n: out.saved }), lines: learningsOf(b.learnings).slice(0, 6) });
    return result(out);
  }));

  // who is who: what each character does and what can be asked of them (server/cast.js); `cards`, the same in one shape for
  // everyone, for whoever puts them to work (public/sdk/abilities.js)
  route('GET', '/v1/characters', ({ q }) => {
    const id = q('office'), who = (list) => ({ characters: list, cards: list.map(cardOf), others: passersBy() });
    return id && !store.getOffice(id) ? unknown(id) : who(characters({ store, plugins, kernel, peers, office: id || null }));
  });
  // a character as JSON, to share it (public/character.js): it is exported, or one is imported in its place
  const cast = (fn) => async (c) => { const role = normRole(c.params.role); return role ? fn(c, role, valid(c.q('office'))) : refuse(404, t('err.unknownRole', { role: c.params.role })); };
  route('GET', '/v1/characters/:role', cast((_, role, id) => reply(200, exportCharacter(role, { ...defaultLook(role), ...(store.getAppearance(id)[role] || {}) }))));
  route('PUT', '/v1/characters/:role', cast(async ({ body }, role, id) => {
    const c = parseCharacter(await body());
    if (!c.ok) return { ok: false, error: t(`err.character.${c.error}`) };
    const look = changedLook(role, c.look), r = store.setAppearance({ [role]: Object.keys(look).length ? look : null }, id);
    if (!r.ok) return r;
    bus.emit('appearance', id, r.appearance);
    return { role, appearance: r.appearance[role] || {} };
  }));

  // a project folder's instructions (also with each agent of ⚙ › Repositories): { path, instructions }
  route('PUT', '/v1/projects/instructions', async ({ body }) => {
    const b = await body(), out = store.setProjectInstructions(b.path, b.instructions);
    if (out.ok) registry.changed();
    return result(out);
  });

  // the company's areas: each one groups projects (⚙ › Company)
  route('GET', '/v1/areas', () => ({ areas: areasPublic() }));
  const area = (out, good) => { if (out.ok) officesChanged(); return result(out, good); };
  route('POST', '/v1/areas', async ({ body }) => area(store.createArea(await body()), 201));
  route('PUT', '/v1/areas/:id', async ({ params, body }) => area(store.updateArea(params.id, await body())));
  route('DELETE', '/v1/areas/:id', ({ params }) => area(store.deleteArea(params.id)));
}
