// 🗺 The architecture, drawn (⚙ › Map): the company's map as a diagram you can walk, level by level
// (public/architecture.js scopes it and lays it out; server/architecture.js builds the graph).
//
//   the company     every area with its projects, and what each project uses of another
//   an area         its projects with their repositories, and from outside what they use or is used by them
//   a project       its repositories in the order a change goes (and the ones of others it uses)
//   a repository    its internal architecture: its modules and what imports what (or, with fewer than
//                   two modules, itself with what it uses, who uses it, its infrastructure and stack)
//
// Click a node to see what it uses, who uses it and what a change of it reaches; open it to go one level
// down. A repository's panel relates it to another one (or 🔗 and a click on the other); 🔍 explores the
// folders and finds what their code says. Below, the review: what on the map deserves a look.

import { t, has } from './i18n.js';
import { archView, layoutArch, archNeighbors, archCrumbs, scopeOf, edgeLabelSize, MODULE_ICON } from './architecture.js';
import { KIND_ICON, RESOURCE_ICON } from './impact.js';
import { tildeHome } from './targets.js';

const SVG = 'http://www.w3.org/2000/svg';
const A = (k, v) => t(`arch.${k}`, v);
const TYPE_ICON = { area: '🏛', project: '🧩', repo: '📦', resource: '🗄', module: '🧩' };
const HARNESS = { pi: 'Pi', 'claude-code': 'Claude Code', opencode: 'OpenCode', codex: 'Codex', antigravity: 'Antigravity' };
const LANE_ICON = { area: '🏛', project: '🧩', infra: '🗄', self: '📦', module: '🧩' };
const PLUGIN_ICON = { youtube: '🎬', 'graphic-design': '🎨', 'social-media': '📣', 'product-owner': '🧭' };
const GENERIC_REPO = /^(api|app|apps|web|www|server|backend|frontend|core|service|services|repo|repository|main|src|lib|bot|worker|client|mobile|site)$/i;
const HOWS = ['calls', 'uses', 'consumes', 'reads'];
// short labels for the arrows: the long "calls its API" stays in the panel
const SHORT_HOW = { calls: 'calls', uses: 'uses', consumes: 'consumes', reads: 'reads', publishes: 'publishes', writes: 'writes', schedules: 'schedules', owns: 'owns' };

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return e;
}
function svg(tag, attrs = {}, ...children) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v); }
  e.append(...children.flat().filter(Boolean));
  return e;
}

/** A readable name for a repository: a persona's folder is what she does, not the agent's name. */
export function repoMeta(r) {
  const norm = String(r?.path || '').replace(/\\/g, '/');
  const plug = norm.match(/(?:^|\/)plugin-agents\/([^/]+)(?:\/|$)/);
  if (plug) {
    const slug = plug[1].split('.')[0];
    const key = `arch.pluginRole.${slug}`;
    const role = has(key) ? t(key) : String(slug).replace(/[-_.]+/g, ' ').replace(/\b\p{L}/gu, (c) => c.toUpperCase());
    const sub = [r.name || slug, r.moduleCount ? A('modulesN', { n: r.moduleCount }) : ''].filter(Boolean).join(' · ');
    return { label: role, icon: PLUGIN_ICON[slug] || '🧩', sub, plugin: slug };
  }
  const base = norm.replace(/\/+$/, '').split('/').pop() || '';
  const label = r.name && GENERIC_REPO.test(r.name) && base && base !== r.name && !GENERIC_REPO.test(base) ? base.replace(/[-_.]+/g, ' ').replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : (r.name || base);
  const sub = [r.kind && r.kind !== 'other' ? t(`system.kinds.${r.kind}`) : '', r.moduleCount ? A('modulesN', { n: r.moduleCount }) : ''].filter(Boolean).join(' · ');
  return { label, icon: KIND_ICON[r.kind] || '📁', sub };
}
const clip = (s, n) => { const x = String(s ?? ''); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
const sameScope = (a, b) => a?.type === b?.type && (a?.id || '') === (b?.id || '');

/**
 * @param api      (method, path, body) => the office's answer
 * @param onGo     (section, { edit }) => open another settings section, on that thing's form
 * @param say      (text, ok) => a line in the settings' footer
 */
export function createArchitecture({ api, onGo, onScope = null, say = () => {}, embedded = false } = {}) {
  const st = { graph: null, scope: { type: 'company' }, stack: null, selected: null, zoom: 1, fit: true, box: null, error: '', connect: null, exploring: false, explain: new Map() };
  let modal = null;

  const labels = () => ({
    kind: (k) => t(`system.kinds.${k}`), resKind: (k) => t(`infra.kinds.${k}`), how: (h) => (SHORT_HOW[h] ? A(`text.how.${SHORT_HOW[h]}`) : t(`infra.how.${h}`)),
    infra: A('lane.infra'), repos: (n) => A('stats.repos', { n }),
    modules: (n) => A('modulesN', { n }), internal: A('lane.internal'), moduleKind: (k) => A(`moduleKind.${k}`), files: (n) => A('filesN', { n }),
    imports: (n, via) => (via === 'reference' ? A('usesN', { n }) : A('importsN', { n })),
    repo: (r) => { const m = repoMeta(r); return { label: m.label, icon: m.icon, sub: m.sub }; },
  });
  // a repository shows its stack unless you say otherwise; the bigger levels only the named infrastructure
  const stackOn = () => (st.stack === null ? st.scope.type === 'repo' : st.stack);

  async function load() {
    const r = await api('GET', '/v1/architecture');
    st.error = r.ok ? '' : r.error || '?';
    if (r.ok) st.graph = r;
    // the level being watched is gone (a repository removed, a project deleted): back to the company
    if (st.graph && archCrumbs(st.graph, st.scope).at(-1).type !== st.scope.type) { st.scope = { type: 'company' }; onScope?.(st.scope); }
    draw();
  }

  /** Draws the section into `box` (and reloads the map). */
  function render(box) {
    st.box = box;
    draw();
    load();
  }

  function go(scope, selected = null) {
    if (!scope) return;
    st.scope = scope;
    st.selected = selected;
    st.connect = null;
    onScope?.(scope);
    draw();
  }

  /** Opens a level's diagram in a modal over the map: the thing you are about to review, in full. */
  function openDiagram(scope, node = null) {
    if (!scope) return;
    if (embedded) return go(scope);
    if (!modal) modal = createDiagramModal();
    if (!modal.dlg.open) modal.dlg.showModal();
    modal.viewer.go(scope);
    modal.viewer.render(modal.body);
  }

  function reveal(scope, node = null) {
    if (!scope) return;
    if (embedded) return go(scope);
    return openDiagram(scope, node);
  }

  function createDiagramModal() {
    const dlg = el('dialog', { class: 'brief settings arch-dialog', 'aria-labelledby': 'arch-dialog-title' });
    const title = el('b', { id: 'arch-dialog-title', class: 'arch-dialog-name' });
    const sub = el('span', { class: 'hint arch-dialog-sub' });
    const full = el('button', { type: 'button', class: 's-mini arch-dialog-full', 'aria-pressed': 'false' });
    const close = el('button', { type: 'button', class: 'brief-x', 'aria-label': A('close'), title: A('close'), onclick: () => dlg.close() }, '✕');
    const head = el('div', { class: 'arch-dialog-head' },
      el('div', { class: 'arch-dialog-title' }, title, sub),
      el('div', { class: 'arch-dialog-actions' }, full, close));
    const body = el('div', { class: 'arch-dialog-body' });
    dlg.append(head, body);
    document.body.append(dlg);
    const setHead = (scope) => {
      const tgt = !scope || scope.type === 'company' ? null : nodeOf(`${scope.type}:${scope.id}`);
      title.textContent = A('modal.title', { name: tgt ? nodeLabel(tgt) : A('company') });
      sub.textContent = tgt
        ? [A(`types.${tgt.type}`), tgt.type === 'repo' ? repoMeta(tgt).sub : ''].filter(Boolean).join(' · ')
        : A('diagram');
    };
    const viewer = createArchitecture({ api, say, embedded: true, onScope: setHead, onGo: (section, opts) => { dlg.close(); onGo?.(section, opts); } });
    const setFull = (on) => {
      const next = on === undefined ? !dlg.classList.contains('is-full') : !!on;
      dlg.classList.toggle('is-full', next);
      full.textContent = next ? `⤡ ${A('exitFullscreen')}` : `⤢ ${A('fullscreen')}`;
      full.setAttribute('aria-pressed', String(next));
      requestAnimationFrame(() => viewer.refit());
    };
    full.onclick = () => setFull();
    setFull(false);
    // Escape leaves full screen first; a second Escape closes the modal
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dlg.classList.contains('is-full')) { e.preventDefault(); e.stopPropagation(); setFull(false); }
    }, true);
    dlg.addEventListener('cancel', (e) => { if (dlg.classList.contains('is-full')) { e.preventDefault(); setFull(false); } });
    dlg.addEventListener('close', () => { if (dlg.classList.contains('is-full')) setFull(false); body.replaceChildren(); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    return { dlg, title, sub, body, viewer };
  }

  const nodeOf = (id) => st.graph?.nodes.find((n) => n.id === id) || null;
  const nodeLabel = (n) => (n?.type === 'repo' ? repoMeta(n).label : n?.name || '');
  const iconOf = (n) => (n.type === 'resource' ? RESOURCE_ICON[n.kind] || '⚙️' : n.type === 'repo' ? repoMeta(n).icon : n.type === 'module' ? MODULE_ICON[n.kind] || TYPE_ICON.module : TYPE_ICON[n.type]);
  const crumbLabel = (c) => (c.type === 'company' ? `🏢 ${A('company')}` : c.type === 'repo' ? `${TYPE_ICON[c.type]} ${nodeLabel(nodeOf(`repo:${c.id}`)) || c.name}` : `${TYPE_ICON[c.type]} ${c.name}`);

  /** Relates two repositories (from → to) and draws the map again. */
  async function relate(from, to, how = 'calls', note = '') {
    const r = await api('POST', '/v1/relations', { from: from.replace(/^repo:/, ''), to: to.replace(/^repo:/, ''), how, note });
    if (!r.ok) { say(r.error, false); return false; }
    say(A('related', { from: nodeLabel(nodeOf(from)) || '', to: nodeLabel(nodeOf(to)) || '' }), true);
    await load();
    return true;
  }
  async function unrelate(id) {
    const r = await api('DELETE', `/v1/relations/${encodeURIComponent(id)}`);
    if (!r.ok) return say(r.error, false);
    await load();
  }
  /** 🔍 Explores the folders: the relations their code says, on the map as found ones. */
  async function explore() {
    st.exploring = true; draw();
    const r = await api('POST', '/v1/relations/explore', {});
    st.exploring = false;
    if (!r.ok) { say(r.error, false); return draw(); }
    say(r.added.length ? A('explored', { n: r.added.length }) : A('exploredNone'), true);
    await load();
  }

  function draw() {
    const box = st.box;
    if (!box?.isConnected) return;
    if (!st.graph) { box.replaceChildren(el('p', { class: 'hint' }, st.error || t('settings.loading'))); return; }
    const g = st.graph;
    const view = archView(g, st.scope, { stack: stackOn(), labels: labels() });
    const layout = layoutArch(view);
    if (st.selected && !selectedInView(view)) st.selected = null;
    const keep = box.querySelector('.arch-canvas');
    const scroll = keep ? [keep.scrollLeft, keep.scrollTop] : null;
    box.replaceChildren(...[
      header(g, view),
      el('div', { class: 'arch-body' }, canvas(layout, view), detail(g, view)),
      embedded ? null : review(g),
    ].filter(Boolean));
    const now = box.querySelector('.arch-canvas');
    // until you zoom by hand, the whole width of the picture fits in its frame (down to a readable size)
    if (st.fit && now?.clientWidth) {
      const z = Math.max(0.6, Math.min(1, Math.floor(((now.clientWidth - 14) / (layout.width + 20)) * 100) / 100));
      if (z !== st.zoom) { st.zoom = z; return draw(); }
    }
    if (scroll && now) { now.scrollLeft = scroll[0]; now.scrollTop = scroll[1]; }
  }

  /** The node selected (a graph id) is in this view, or it is the level itself (an area, a project). */
  const selectedInView = (view) => view.nodes.some((n) => n.ref === st.selected || n.id === st.selected) || ['area', 'project'].includes(nodeOf(st.selected)?.type);

  // ------------------------------------------------------------ where you are, and where you can go

  function header(g, view) {
    const crumbs = archCrumbs(g, st.scope);
    const s = g.stats;
    const hasModules = view.nodes.some((n) => n.type === 'module');
    const stat = (n, key) => el('span', { class: 'arch-stat' }, el('b', {}, String(n)), ` ${A(`stats.${key}`, { n })}`);
    const jump = el('select', { class: 'arch-jump', 'aria-label': A('jump'), onchange: (e) => { const [type, ...rest] = e.target.value.split(':'); if (type) go(type === 'company' ? { type } : { type, id: rest.join(':') }); } },
      el('option', { value: '' }, A('jump')),
      el('option', { value: 'company' }, `🏢 ${A('company')}`),
      group(A('types.area'), g.nodes.filter((n) => n.type === 'area' && n.projects.length), 'area'),
      group(A('types.project'), g.nodes.filter((n) => n.type === 'project'), 'project'),
      group(A('types.repo'), g.nodes.filter((n) => n.type === 'repo'), 'repo'));
    return el('div', { class: 'arch-head' },
      el('nav', { class: 'arch-crumbs', 'aria-label': A('crumbs') }, crumbs.map((c, i) => [
        i ? el('span', { class: 'arch-sep', 'aria-hidden': 'true' }, '›') : null,
        i === crumbs.length - 1 ? el('b', { 'aria-current': 'page' }, crumbLabel(c)) : el('button', { type: 'button', class: 'arch-crumb', onclick: () => go(c.type === 'company' ? { type: 'company' } : { type: c.type, id: c.id }) }, crumbLabel(c)),
      ])),
      jump,
      el('button', { type: 'button', class: 'btn arch-explore', disabled: st.exploring || !s.repos ? true : undefined, title: A('exploreHint'), onclick: explore }, st.exploring ? A('exploring') : `🔍 ${A('explore')}`),
      embedded ? null : el('div', { class: 'arch-stats' }, stat(s.areas, 'areas'), stat(s.projects, 'projects'), stat(s.repos, 'repos'), stat(s.relations, 'relations'), stat(s.resources, 'resources'), hasModules ? stat(view.nodes.length, 'modules') : null),
      el('div', { class: 'arch-tools' },
        hasModules ? null : el('label', { class: 'b-check' }, el('input', { type: 'checkbox', checked: stackOn() ? true : undefined, onchange: (e) => { st.stack = e.target.checked; draw(); } }), A('stack', { n: s.stack })),
        el('span', { class: 'arch-zoom' },
          el('button', { type: 'button', class: 's-mini', 'aria-label': A('zoomOut'), onclick: () => { st.fit = false; st.zoom = Math.max(0.5, Math.round((st.zoom - 0.1) * 10) / 10); draw(); } }, '−'),
          el('span', { class: 'hint' }, `${Math.round(st.zoom * 100)}%`),
          el('button', { type: 'button', class: 's-mini', 'aria-label': A('zoomIn'), onclick: () => { st.fit = false; st.zoom = Math.min(1.6, Math.round((st.zoom + 0.1) * 10) / 10); draw(); } }, '+'),
          el('button', { type: 'button', class: 's-mini', 'aria-pressed': String(st.fit), title: A('fit'), 'aria-label': A('fit'), onclick: () => { st.fit = true; draw(); } }, '↔')),
        embedded ? null : el('button', { type: 'button', class: 's-mini arch-full', title: A('fullscreen'), onclick: () => { const n = st.selected ? nodeOf(st.selected) : (st.scope.type === 'company' ? null : nodeOf(`${st.scope.type}:${st.scope.id}`)); openDiagram(st.scope, n); } }, `⤢ ${A('fullscreen')}`),
        el('span', { class: 'arch-legend' },
          hasModules
            ? [el('span', { class: 'arch-key node k-module' }, A('types.module')), el('span', { class: 'arch-key imports' }, A('legend.imports'))]
            : [
              ['area', 'project', 'repo', 'resource'].map((type) => el('span', { class: `arch-key node k-${type}` }, A(`types.${type}`))),
              el('span', { class: 'arch-key uses' }, A('legend.uses')), el('span', { class: 'arch-key found' }, A('legend.found')), el('span', { class: 'arch-key link' }, A('legend.link')),
              el('span', { class: 'arch-key ext' }, A('legend.external')),
            ])),
      st.connect ? el('p', { class: 'arch-connect', role: 'status' }, `🔗 ${A('connecting', { name: nodeLabel(nodeOf(st.connect)) || '' })} `,
        el('button', { type: 'button', class: 's-mini', onclick: () => { st.connect = null; draw(); } }, A('cancel'))) : null);
  }
  const group = (label, list, type) => (list.length ? el('optgroup', { label }, list.map((n) => el('option', { value: `${type}:${n.key}`, selected: sameScope(st.scope, { type, id: n.key }) ? true : undefined }, type === 'repo' ? nodeLabel(n) : n.name))) : null);

  // ------------------------------------------------------------ the diagram

  function canvas(l, view) {
    const pad = 10;
    const W = l.width + pad * 2, H = l.height + pad * 2;
    const s = svg('svg', { class: `arch-svg${l.edges.length <= 10 ? ' few' : ''}${st.connect ? ' connecting' : ''}`, width: Math.round(W * st.zoom), height: Math.round(H * st.zoom), viewBox: `${-pad} ${-pad} ${W} ${H}`, role: 'group', 'aria-label': A('diagram') });
    s.append(svg('defs', {},
      svg('marker', { id: 'arch-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0 L8 4 L0 8 z' })),
      svg('marker', { id: 'arch-arrow-found', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0 L8 4 L0 8 z' })),
      svg('marker', { id: 'arch-arrow-imports', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0 L8 4 L0 8 z' })),
      svg('marker', { id: 'arch-arrow-on', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0 L8 4 L0 8 z' }))));
    for (const lane of l.lanes) {
      // an area's or a project's lane opens it (unless it is the level you are on)
      const [kind, key] = lane.id.split(':');
      const open = (lane.kind === 'area' || lane.kind === 'project') && !(st.scope.type === kind && st.scope.id === key);
      const labelText = `${LANE_ICON[lane.kind] || ''} ${lane.label}`;
      const chipW = Math.max(72, Math.ceil(labelText.length * 6.2) + 20);
      const label = svg('text', { class: `arch-lane-t${open ? ' link' : ''}`, x: 19, y: lane.y + 22 }, document.createTextNode(labelText));
      const head = svg('g', { class: `arch-lane-head${open ? ' link' : ''}`, ...(open ? { tabindex: 0, role: 'link', onclick: () => go({ type: kind, id: key }), onkeydown: (e) => { if (e.key === 'Enter') go({ type: kind, id: key }); } } : {}) },
        svg('rect', { class: 'arch-lane-chip', x: 8, y: lane.y + 6, width: chipW, height: 22, rx: 11 }, open ? svg('title', {}, document.createTextNode(A('open'))) : null),
        label);
      s.append(svg('g', { class: `arch-lane k-${lane.kind}${lane.own ? ' own' : ''}` },
        svg('rect', { class: 'arch-lane-bg', x: 0, y: lane.y, width: lane.w, height: lane.h, rx: 6 }), head,
        lane.empty ? svg('text', { class: 'arch-lane-empty', x: 14, y: lane.y + 46 }, document.createTextNode(A('lane.empty'))) : null));
    }
    const sel = st.selected;
    const selView = sel ? view.nodes.filter((n) => n.ref === sel || n.id === sel).map((n) => n.id) : [];
    const near = new Set(selView);
    // what is picked and not drawn as a box (the project you are in): nothing dims
    const dimming = selView.length > 0;
    for (const e of l.edges) if (selView.includes(e.from) || selView.includes(e.to)) { near.add(e.from); near.add(e.to); }
    // hovering a box lights its neighborhood (its edges and the boxes they reach) without changing the selection
    const hover = (id) => {
      for (const el of s.querySelectorAll('.arch-node')) {
        const hit = !!id && (el.getAttribute('data-id') === id || !!nearHover.get(id)?.has(el.getAttribute('data-id')));
        el.classList.toggle('hover-near', hit);
        el.classList.toggle('hover-far', !!id && !hit);
      }
      for (const el of s.querySelectorAll('.arch-edge')) {
        const on = !!id && (el.getAttribute('data-from') === id || el.getAttribute('data-to') === id);
        el.classList.toggle('hover-on', on);
        el.classList.toggle('hover-far', !!id && !on);
      }
    };
    const nearHover = new Map();
    if (l.edges.length) {
      const add = (a, b) => { if (!nearHover.has(a)) nearHover.set(a, new Set()); nearHover.get(a).add(b); };
      for (const e of l.edges) { add(e.from, e.to); add(e.to, e.from); }
    }
    const edges = svg('g', { class: 'arch-edges' });
    for (const e of l.edges) {
      const on = selView.includes(e.from) || selView.includes(e.to);
      const tip = [nameIn(l, e.from), e.label, nameIn(l, e.to)].join(' ') + (e.found ? ` · ${A('legend.found')}` : '');
      const label = e.label ? clip(e.label, 22) : '';
      const box = label ? edgeLabelSize(label) : null;
      const marker = on ? 'arch-arrow-on' : e.found ? 'arch-arrow-found' : e.kind === 'imports' ? 'arch-arrow-imports' : 'arch-arrow';
      edges.append(svg('g', { class: `arch-edge k-${e.kind}${e.found ? ' found' : ''}${on ? ' on' : ''}${dimming && !on ? ' dim' : ''}`, 'data-from': e.from, 'data-to': e.to },
        svg('path', { d: e.d, 'marker-end': `url(#${marker})` }, svg('title', {}, document.createTextNode(tip))),
        box ? svg('g', { class: 'arch-edge-lbl' },
          svg('rect', { x: e.lx - box.w / 2, y: e.ly - 20, width: box.w, height: box.h, rx: 5 }),
          svg('text', { class: 'arch-edge-t', x: e.lx, y: e.ly - 8, 'text-anchor': 'middle' }, document.createTextNode(label))) : null));
    }
    s.append(edges);
    for (const n of l.nodes) {
      const on = selView.includes(n.id);
      const max = 24;
      const target = st.connect && n.type === 'repo' && n.ref !== st.connect;
      const g = svg('g', {
        class: `arch-node t-${n.type} s-${n.state}${on ? ' on' : ''}${target ? ' target' : ''}${dimming && !near.has(n.id) && !st.connect ? ' dim' : ''}`, transform: `translate(${n.x} ${n.y})`, tabindex: 0, role: 'button', 'data-id': n.id,
        'aria-label': [n.label, n.sub].filter(Boolean).join(' · '), 'aria-pressed': String(on),
      },
        svg('rect', { class: 'arch-card', width: n.w, height: n.h, rx: 5 }),
        svg('rect', { class: 'arch-accent', x: 1, y: 4, width: 4, height: n.h - 8, rx: 2 }),
        svg('circle', { class: 'arch-ic-bg', cx: 20, cy: n.h / 2, r: 12 }),
        svg('text', { class: 'arch-ic', x: 20, y: n.h / 2 + 5, 'text-anchor': 'middle' }, document.createTextNode(n.icon || '')),
        svg('text', { class: 'arch-t1', x: 38, y: n.sub ? 20 : 27 }, document.createTextNode(clip(n.label, max))),
        n.sub ? svg('text', { class: 'arch-t2', x: 38, y: 36 }, document.createTextNode(clip(n.sub, 27))) : null,
        n.n ? svg('g', { class: 'arch-turn' }, svg('circle', { cx: n.w - 13, cy: 13, r: 9 }), svg('text', { x: n.w - 13, y: 17, 'text-anchor': 'middle' }, document.createTextNode(String(n.n)))) : null,
        n.shared ? svg('text', { class: 'arch-shared', x: n.w - (n.n ? 34 : 12), y: 17, 'text-anchor': 'end' }, document.createTextNode('⇄'), svg('title', {}, document.createTextNode(A('shared')))) : null,
        svg('title', {}, document.createTextNode([n.label, n.sub, A(`state.${n.state}`)].filter(Boolean).join(' · '))));
      // relating: a click on another repository finishes it
      const pick = async () => {
        if (st.connect) { if (target) { const from = st.connect; st.connect = null; await relate(from, n.ref); st.selected = from; draw(); } return; }
        st.selected = on ? null : n.ref || n.id; draw();
      };
      // a box that is a level of its own (a project, a repository) opens its diagram on a click;
      // Shift+click only picks it, to see what it uses, who uses it and what a change of it reaches
      const sc = scopeOf(nodeOf(n.ref));
      const deeper = !!sc && !sameScope(sc, st.scope);
      const open = () => {
        if (st.connect || !sc) return;
        if (embedded) return go(sc);
        openDiagram(sc, nodeOf(n.ref));
      };
      const activate = (selectOnly = false) => {
        if (st.connect) return pick();
        if (deeper && !selectOnly) return open();
        return pick();
      };
      g.onclick = (e) => activate(e.shiftKey);
      g.ondblclick = open;
      g.onmouseenter = () => { if (!st.connect) hover(n.id); };
      g.onmouseleave = () => { if (!st.connect) hover(null); };
      g.onfocus = () => { if (!st.connect) hover(n.id); };
      g.onblur = () => { if (!st.connect) hover(null); };
      g.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(e.shiftKey); }
        else if (e.key === 'Escape' && st.connect) { st.connect = null; draw(); }
      };
      s.append(g);
    }
    return el('div', { class: 'arch-canvas', tabindex: 0, 'aria-label': A('diagram') }, s);
  }
  const nameIn = (l, id) => l.nodes.find((n) => n.id === id)?.label || id;

  // ------------------------------------------------------------ what is selected (or the level itself)

  function detail(g, view) {
    const id = st.selected || (st.scope.type === 'company' ? null : `${st.scope.type}:${st.scope.id}`);
    const n = id ? nodeOf(id) : null;
    if (!n) return el('aside', { class: 'arch-detail' }, el('h3', {}, `🏢 ${A('company')}`), el('p', { class: 'hint' }, A('pick')), areasList(g));
    const nb = archNeighbors(g, n.id);
    const partLabel = (name) => {
      const part = (n.parts || []).find((p) => p.name === name);
      const rn = part ? nodeOf(part.node) : null;
      return rn?.type === 'repo' ? nodeLabel(rn) : name;
    };
    const link = (x, extra = null) => el('li', {}, el('button', { type: 'button', class: 'arch-ref', onclick: () => focus(x) }, `${iconOf(x)} ${nodeLabel(x)}`), extra);
    const facts = [
      n.type === 'repo' && n.kind && n.kind !== 'other' ? [A('f.kind'), t(`system.kinds.${n.kind}`)] : null,
      n.type === 'module' ? [A('f.kind'), A(`moduleKind.${n.kind}`)] : null,
      n.type === 'resource' ? [A('f.kind'), `${t(`infra.kinds.${n.kind}`)}${n.tech && n.tech !== n.name ? ` · ${n.tech}` : ''}`] : null,
      n.type === 'resource' && n.location ? [A('f.where'), n.location] : null,
      n.type === 'resource' ? [A('f.state'), A(`state.${n.state === 'planned' ? 'planned' : n.source === 'detected' ? 'detected' : 'declared'}`)] : null,
      nb.area && n.type !== 'area' ? [A('f.area'), nb.area.name] : null,
      nb.project ? [A('f.project'), nb.project.name] : null,
      n.type === 'module' && nb.repo ? [A('f.repo'), nodeLabel(nb.repo)] : null,
      n.path ? [A('f.path'), tildeHome(n.path)] : null,
      n.type === 'repo' && n.harness ? [A('f.agent'), HARNESS[n.harness] || n.harness] : null,
      n.type === 'repo' && n.moduleCount ? [A('f.modules'), String(n.moduleCount)] : null,
      n.type === 'project' ? [A('f.order'), n.order.map(partLabel).join(' → ') || '—'] : null,
      n.type === 'repo' && n.exists === false ? [A('f.state'), A('state.missing')] : null,
    ].filter(Boolean);
    const scope = scopeOf(n);
    const edit = { area: ['company', `area:${n.key}`], project: ['company', n.key], repo: ['repos', n.key], resource: n.key ? ['infra', n.key] : ['infra', null] }[n.type];
    return el('aside', { class: 'arch-detail' },
      el('h3', {}, `${iconOf(n)} ${nodeLabel(n)}`),
      el('p', { class: 'arch-type' }, A(`types.${n.type}`), n.shared ? el('span', { class: 's-tag', title: A('sharedHint') }, `⇄ ${A('shared')}`) : null),
      el('div', { class: 's-row arch-actions' },
        scope && !sameScope(scope, st.scope) ? el('button', { type: 'button', class: 's-mini', onclick: () => reveal(scope, n) }, `⤢ ${A('open')}`) : null,
        n.type === 'module' ? el('button', { type: 'button', class: 's-mini', onclick: () => go({ type: 'repo', id: n.repo }) }, `📦 ${A('openRepo')}`) : null,
        edit ? el('button', { type: 'button', class: 's-mini', onclick: () => onGo?.(edit[0], { edit: edit[1], adopt: n.type === 'resource' && !n.key ? n : null }) }, n.type === 'resource' && !n.key ? A('declare') : `✎ ${A('edit')}`) : null,
        st.selected ? el('button', { type: 'button', class: 's-mini', onclick: () => { st.selected = null; draw(); } }, A('unselect')) : null),
      el('dl', { class: 'arch-facts' }, facts.map(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
      n.instructions ? el('p', { class: 's-dept-text' }, n.instructions) : null,
      n.type === 'repo' ? repoInternals(n) : null,
      n.type === 'module' ? moduleDetail(n, nb) : null,
      n.type === 'repo' ? relations(n, nb) : null,
      nb.reach.length > nb.usedBy.length ? [el('h4', {}, `${A('reach')} (${nb.reach.length})`), el('p', { class: 'hint' }, nb.reach.map((x) => nodeLabel(x)).join(' · '))] : null,
      nb.infra.length ? [el('h4', {}, `${A('infra')} (${nb.infra.length})`), el('ul', { class: 'arch-list' }, nb.infra.map((x) => link(x.node, el('span', { class: 'hint' }, ` · ${t(`infra.how.${x.how}`)}`))))] : null,
      n.type === 'resource' ? usage(n, nb) : null,
      n.type === 'project' ? [el('h4', {}, `${A('repos')} (${nb.repos.length})`), el('ol', { class: 'arch-list' }, nb.repos.map((x) => link(x.node, el('span', { class: 'hint' }, `${x.shared ? ` ⇄ ${A('shared')}` : ''}${x.uses.length ? ` → ${x.uses.map(partLabel).join(', ')}` : ''}`))))] : null,
      n.type === 'area' ? [el('h4', {}, `${A('projects')} (${nb.projects.length})`), el('ul', { class: 'arch-list' }, nb.projects.map((x) => link(x, el('span', { class: 'hint' }, ` ${x.order.join(' → ')}`))))] : null,
      n.type === 'repo' && nb.projects.length > 1 ? [el('h4', {}, A('composes')), el('ul', { class: 'arch-list' }, nb.projects.map((x) => link(x)))] : null);
    function focus(x) {
      if (!x) return;
      // already in this picture: just select it; otherwise go to where it is
      if (view.nodes.some((v) => v.ref === x.id || v.id === x.id)) { st.selected = x.id; draw(); } else go(scopeOf(x) || { type: 'company' }, x.type === 'resource' ? x.id : null);
    }
    function selectModule(m) {
      if (view.nodes.some((v) => v.ref === m.id || v.id === m.id)) { st.selected = m.id; draw(); }
      else go({ type: 'repo', id: n.key }, m.id);
    }
    /** A repository's internal architecture: its modules, so one can be picked from the panel. */
    function repoInternals(r) {
      const mods = g.nodes.filter((x) => x.type === 'module' && x.repo === r.key);
      if (!mods.length) return null;
      return [
        el('h4', {}, `${A('internals.modules')} (${mods.length})`),
        el('ul', { class: 'arch-list' }, mods.map((m) => el('li', {},
          el('button', { type: 'button', class: 'arch-ref', onclick: () => selectModule(m) }, `${iconOf(m)} ${m.name}`),
          el('span', { class: 'hint' }, ` · ${A('filesN', { n: m.files })}`)))),
        el('p', { class: 'hint' }, A('internals.pick')),
      ];
    }
    /** A module: what it imports and what imports it, inside the repository. */
    function moduleDetail(m, nb) {
      const row = (x) => el('li', {},
        el('button', { type: 'button', class: 'arch-ref', onclick: () => focus(x.node) }, `${iconOf(x.node)} ${x.node.name}`),
        el('span', { class: 'hint' }, ` · ${x.via === 'reference' ? A('usesN', { n: x.count }) : A('importsN', { n: x.count })}`));
      return [
        el('h4', {}, `${A('internals.imports')} (${nb.imports.length})`),
        nb.imports.length ? el('ul', { class: 'arch-list' }, nb.imports.map(row)) : el('p', { class: 'hint' }, A('internals.importsNone')),
        el('h4', {}, `${A('internals.importedBy')} (${nb.importedBy.length})`),
        nb.importedBy.length ? el('ul', { class: 'arch-list' }, nb.importedBy.map(row)) : el('p', { class: 'hint' }, A('internals.importedByNone')),
      ];
    }
    /** A repository's relations: what it uses and who uses it, how and what for; relate it to another one. */
    function relations(r, nb) {
      const repos = g.nodes.filter((x) => x.type === 'repo' && x.id !== r.id);
      const row = (x, out) => el('li', { class: `arch-rel${x.source === 'found' ? ' found' : ''}` },
        el('button', { type: 'button', class: 'arch-ref', onclick: () => focus(x.node) }, `${iconOf(x.node)} ${nodeLabel(x.node)}`),
        el('span', { class: 'hint' }, ` · ${A(`how.${x.how}`)}${x.note ? ` · ${x.note}` : ''}`),
        x.source === 'found' ? el('span', { class: 's-tag kind', title: x.evidence }, `🔍 ${A('found')}`) : null,
        x.source === 'found' && x.relation ? el('button', { type: 'button', class: 's-mini', title: A('confirmHint'), onclick: () => relate(out ? r.id : x.node.id, out ? x.node.id : r.id, x.how, x.note) }, `✓ ${A('confirm')}`) : null,
        x.relation ? el('button', { type: 'button', class: 's-x', 'aria-label': A('unrelate', { name: nodeLabel(x.node) }), onclick: () => unrelate(x.relation) }, '✕') : null,
        x.evidence ? el('div', { class: 'arch-evidence' }, x.evidence) : null);
      const to = el('select', { 'aria-label': A('relateTo') }, el('option', { value: '' }, A('relateTo')), repos.map((x) => el('option', { value: x.id }, nodeLabel(x))));
      const how = el('select', { 'aria-label': A('relateHow') }, HOWS.map((h) => el('option', { value: h }, A(`how.${h}`))));
      const note = el('input', { type: 'text', maxlength: 300, placeholder: A('relateNote'), 'aria-label': A('relateNote') });
      return [
        el('h4', {}, `${A('uses')} (${nb.uses.length})`),
        nb.uses.length ? el('ul', { class: 'arch-list' }, nb.uses.map((x) => row(x, true))) : el('p', { class: 'hint' }, A('usesNone')),
        el('h4', {}, `${A('usedBy')} (${nb.usedBy.length})`),
        nb.usedBy.length ? el('ul', { class: 'arch-list' }, nb.usedBy.map((x) => row(x, false))) : el('p', { class: 'hint' }, A('usedByNone')),
        el('div', { class: 'arch-relate' },
          el('span', { class: 'hint' }, A('relateTitle', { name: nodeLabel(r) })),
          to, how, note,
          el('div', { class: 's-row' },
            el('button', { type: 'button', class: 's-mini', onclick: async () => { if (!to.value) return say(A('relatePick'), false); await relate(r.id, to.value, how.value, note.value); } }, `＋ ${A('relate')}`),
            el('button', { type: 'button', class: 's-mini', title: A('connectHint'), onclick: () => { st.connect = r.id; draw(); } }, `🔗 ${A('connect')}`))),
      ];
    }
    /** A resource: where it is, how each repository uses it and what for (read from their folders). */
    function usage(res, nb) {
      const tech = res.tech || res.name;
      const users = nb.users.filter((x) => x.node.type === 'repo');
      if (!users.length) return null;
      const box = el('div', { class: 'arch-usage' });
      const fill = () => box.replaceChildren(...users.map((u) => {
        const x = st.explain.get(`${u.node.key}|${tech}`);
        return el('div', { class: 'arch-use' },
          el('b', {}, `${iconOf(u.node)} ${nodeLabel(u.node)}`), el('span', { class: 'hint' }, ` · ${t(`infra.how.${u.how}`)}`),
          !x ? el('p', { class: 'hint' }, '…')
            : !x.how.length && !x.where.length ? el('p', { class: 'hint' }, A('usageNone'))
              : el('dl', { class: 'arch-facts arch-uses' },
                x.purpose.length ? [el('dt', {}, A('usage.for')), el('dd', {}, [...x.purpose.map((p) => A(`purpose.${p}`)), ...(x.details.length ? [x.details.join(', ')] : [])].join(' · '))] : null,
                x.where.length ? [el('dt', {}, A('usage.where')), el('dd', {}, x.where.map((w) => el('div', { class: 'arch-evidence' }, w.evidence)))] : null,
                x.how.length ? [el('dt', {}, A('usage.how')), el('dd', {}, x.how.map((w) => el('div', { class: 'arch-evidence' }, w.evidence)))] : null));
      }));
      fill();
      for (const u of users) {
        const key = `${u.node.key}|${tech}`;
        if (st.explain.has(key)) continue;
        api('GET', `/v1/resources/explain?repo=${encodeURIComponent(u.node.key)}&tech=${encodeURIComponent(tech)}`).then((r) => { st.explain.set(key, r.ok ? r : { how: [], where: [], purpose: [], details: [] }); if (box.isConnected) fill(); });
      }
      return [el('h4', {}, A('usage.title')), box];
    }
  }

  const areasList = (g) => el('ul', { class: 'arch-list' }, g.nodes.filter((a) => a.type === 'area' && a.projects.length).map((a) => el('li', {},
    el('button', { type: 'button', class: 'arch-ref', onclick: () => go({ type: 'area', id: a.key }) }, `🏛 ${a.name}`),
    el('span', { class: 'hint' }, ` · ${a.projects.map((k) => nodeOf(`project:${k}`)?.name).filter(Boolean).join(', ')}`))));

  // ------------------------------------------------------------ the review

  function review(g) {
    const list = g.findings;
    const show = (f) => {
      const n = f.node ? nodeOf(f.node) : null;
      if (!n) return;
      if (n.type === 'area' || n.type === 'project') return reveal(scopeOf(n), n);
      if (n.type === 'resource') { if (n.techOnly) st.stack = true; return go(n.users.length === 1 ? scopeOf(nodeOf(n.users[0].id)) : { type: 'company' }, n.id); }
      reveal(scopeOf(n), n);
    };
    return el('section', { class: 'arch-review' },
      el('h3', {}, `${A('review')} (${list.length})`),
      list.length ? el('ul', { class: 'arch-findings' }, list.map((f) => el('li', { class: `lv-${f.level}`, ...(f.node ? { 'data-show': '1', onclick: (e) => { if (!e.target.closest('button')) show(f); } } : {}) },
        el('span', { class: 'arch-lv', 'aria-hidden': 'true' }, f.level === 'warn' ? '⚠' : 'ℹ'),
        el('span', {}, A(`findings.${f.code}`, f.vars)),
        f.code === 'noRelations' ? el('button', { type: 'button', class: 's-mini', onclick: explore }, `🔍 ${A('explore')}`) : null,
        f.node ? el('button', { type: 'button', class: 's-mini', onclick: () => show(f) }, A('show')) : null)))
        : el('p', { class: 'arch-clean' }, `✓ ${A('clean')}`));
  }

  return { render, reload: load, go, refit: () => { st.fit = true; draw(); } };
}
