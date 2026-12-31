// The company's map: its repositories' components and relations, the infrastructure, the systems, and all of it as one graph.
import path from 'node:path';
import { refuse, result } from '../router.js';
import { companyMap } from '../components.js';
import { architecture, refreshArchitecture } from '../architecture.js';
import { detectKind, suggestUses, orderParts, ARTIFACT_KINDS } from '../systems.js';
import { knownResources, RESOURCE_KINDS } from '../resources.js';
import { explainInfra } from '../explore.js';
import { RELATION_HOWS } from '../store.js';
import { t } from '../../public/i18n.js';

export function mapRoutes(route, { store, officeName, officesChanged, systemsPublic, systemsChanged }) {
  const saved = (out) => result(out, out.created ? 201 : 200);
  /** A registered project by its id or its folder. */
  const project = (ref) => store.listAgents().find((a) => a.id === ref || a.path === ref);

  // departments → projects → components (detected from each folder, and the declared ones)
  route('GET', '/v1/map', () => {
    const departments = companyMap(store, { name: (o) => officeName(o.id) });
    return { departments, resources: knownResources({ declared: store.listResources(), projects: departments.flatMap((o) => o.projects) }) };
  });
  // the whole map as one graph (with what uses what) and its review (server/architecture.js)
  route('GET', '/v1/architecture', () => architecture(store, { name: (o) => officeName(o.id), areaName: (a) => a.name || t('areas.default') }));

  // the infrastructure: queues, topics, databases, third-party APIs, schedulers… (server/resources.js)
  const saveResource = async (b, id) => {
    const agents = store.listAgents(), folder = (ref) => agents.find((a) => a.id === ref)?.path || ref; // a link's project may be a registered project's id
    const links = (list) => (Array.isArray(list) ? list.map((l) => ({ ...l, project: folder(l?.project) })) : undefined);
    return saved(store.saveResource({ ...b, ...(id ? { id } : {}), links: links(b.links), addLinks: links(b.addLinks) }));
  };
  route('GET', '/v1/resources', () => ({ resources: store.listResources(), kinds: RESOURCE_KINDS }));
  route('POST', '/v1/resources', async ({ body }) => saveResource(await body()));
  route('PUT', '/v1/resources/:id', async ({ params, body }) => saveResource(await body(), params.id));
  route('DELETE', '/v1/resources/:id', ({ params }) => result(store.deleteResource(params.id)));
  // what a repository does with a technology it uses: where, how and what for (server/explore.js)
  route('GET', '/v1/resources/explain', ({ q }) => {
    const a = store.getAgent(q('repo') || '');
    return a ? { repo: a.id, ...explainInfra(a.path, q('tech') || '') } : refuse(404, t('err.unknownAgent'));
  });

  route('POST', '/v1/components', async ({ body }) => {
    const b = await body(), a = project(b.project);
    return a ? result(store.addComponent({ project: a.path, name: b.name, path: b.path, description: b.description }), 201) : { ok: false, error: t('err.unknownProject', { project: b.project || '?' }) };
  });
  route('DELETE', '/v1/components/:id', ({ params }) => result(store.deleteComponent(params.id)));

  // what each repository uses of another: declared, or found exploring the folders (yours stay yours)
  const changed = (out, how = result) => { if (out.ok) systemsChanged(); return how(out); };
  route('GET', '/v1/relations', ({ q }) => ({ relations: store.listRelations(q('agent') || null), hows: RELATION_HOWS }));
  route('POST', '/v1/relations', async ({ body }) => changed(store.saveRelation(await body()), saved));
  route('POST', '/v1/relations/explore', () => { const out = refreshArchitecture(store); if (out.added.length) systemsChanged(); return out; });
  route('DELETE', '/v1/relations/:id', ({ params }) => changed(store.deleteRelation(params.id)));

  // the systems (a product or business project) and their artifacts (server/systems.js)
  route('GET', '/v1/systems', () => ({ systems: systemsPublic(), kinds: ARTIFACT_KINDS }));
  // what each artifact seems to be, what it would use and the order: a proposal for the form
  route('POST', '/v1/systems/suggest', async ({ body }) => {
    const b = await body();
    const parts = (Array.isArray(b.parts) ? b.parts : []).map((x) => {
      const a = project(x.project), dir = a ? (x.path ? path.join(a.path, x.path) : a.path) : null;
      return { ...x, kind: x.kind || (dir ? detectKind(dir) : 'other'), uses: Array.isArray(x.uses) ? x.uses : [] };
    });
    const proposed = suggestUses(parts.map((x) => (b.redo ? { ...x, uses: [] } : x))), order = orderParts(proposed);
    return { parts: proposed, order: order.ok ? order.order : null, error: order.ok ? undefined : order.error };
  });
  // a system as they were before (a script from an earlier version): it becomes a project and relations
  route('POST', '/v1/systems', async ({ body }) => changed(store.saveSystem(await body()), (out) => { if (out.ok) officesChanged(); return saved(out); }));
  route('PUT DELETE', '/v1/systems/:id', ({ params }) => { const out = store.deleteSystem(params.id); return result({ ...out, status: out.status || 410 }); });
}
