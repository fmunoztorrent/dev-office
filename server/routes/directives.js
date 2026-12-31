// The orders that reach several offices or projects at once: their impact before they go, the CEO's order (only words),
// a brief to a system, and what each part leaves for the ones that use it.
import { refuse, reply, result } from '../router.js';
import { clip } from '../roles.js';
import { t } from '../../public/i18n.js';

export function directiveRoutes(route, { directives, overview, floor, officesChanged, registry, bus, company }) {
  /** What an answer made on the map (a department, a project) is told to everyone. */
  const made = (out, { tell = false } = {}) => {
    if (out.created?.length) { officesChanged(); if (tell) for (const o of out.created) floor('exec', 'department', { text: o.name }); }
    if (out.registered?.length) { registry.changed(); bus.emit('offices', company.list()); }
  };

  route('GET', '/v1/directives', ({ q }) => ({ directives: directives.list(Number(q('limit')) || 12), overview: overview() }));
  route('POST', '/v1/directives', async ({ body }) => {
    const b = await body();
    const out = directives.create({ text: b.text, title: b.title, offices: b.offices, targets: b.targets ?? b.projects, systems: b.systems, answers: b.answers, ask: b.ask !== false, exact: !!b.exact, from: b.from });
    made(out, { tell: true });
    return reply(out.ok ? 201 : out.needsAnswers ? 409 : 400, out);
  });
  // the impact before it goes: the departments, projects and components it touches, and what is not on the map
  // (with `think`, the model chosen in ⚙ › Models adds its analysis: it takes a while)
  route('POST', '/v1/directives/plan', async ({ body }) => {
    const b = await body(), args = { text: b.text, offices: b.offices, targets: b.targets ?? b.projects, systems: b.systems };
    const out = b.think ? await directives.think(args) : directives.plan(args);
    if (out.ok) floor('exec', b.think ? 'think' : 'impact', { text: clip(b.text, 80), total: out.map.targets.length, unknown: out.map.unknown.length, ok: out.insight?.ok });
    return result(out);
  });
  route('GET', '/v1/directives/:id', ({ params }) => { const d = directives.get(params.id); return d ? { directive: d } : refuse(404, t('err.unknownDirective')); });
  route('POST', '/v1/directives/:id/cancel', ({ params }) => result(directives.cancel(params.id)));
  // your answers for a single brief (the brief dialog's 🗺): on the map, and the lines its brief carries
  route('POST', '/v1/impact/answers', async ({ body }) => {
    const b = await body(), out = directives.answer({ text: b.text, targets: b.targets, systems: b.systems, answers: b.answers, target: b.target });
    made(out);
    return result(out);
  });
  // the CEO's order: only words; the planning decides where it goes (DirectiveDesk.order)
  route('POST', '/v1/orders', async ({ body }) => { const b = await body(), out = await directives.order({ text: b.text, from: b.from }); return reply(out.ok ? 201 : out.noArea || out.purpose ? 422 : 400, out); });
  // a brief to a system: a directive to its artifacts, in the order of what each one uses
  route('POST', '/v1/systems/:id/brief', async ({ params, body }) => { const b = await body(); return result(directives.create({ text: b.text, title: b.title, systems: [params.id], exact: true, ask: false, from: b.from }), 201); });
  // what an artifact leaves for the ones that use it (the MCP tool `handoff`)
  route('POST', '/v1/handoff', async ({ body }) => { const b = await body(); return result(directives.handoff({ cwd: b.cwd, text: b.text })); });
}
