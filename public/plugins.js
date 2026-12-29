// The persona plugins in the browser (server/plugins.js is the office's side). The office says which plugins
// there are, which are on and in which departments; for each one that is on and has a browser part, this loads
// it (/plugins/<id>/client/index.js, its texts and its stylesheets) and lends it what it needs (ctx). Turned off,
// it is unloaded: its stylesheets and its dialogs go with it. The game only asks this module:
//
//   personasFor(office)   the personas who work on that floor (public/sim.js `setResidents`): each plugin's own and
//                         its others ('plugin:<id>:<slug>'), each one at her own desk
//   pluginOf(expertId)    the plugin of a persona ('plugin:<id>' or 'plugin:<id>:<slug>' → '<id>'), or null
//   slugOf(expertId)      which of its personas ('' its own)
//   open(id, opts)        what a click on its persona opens (its own dialog)
//   event(id, event)      something it said (over WebSocket): what its persona says, if anything
//   settings(id, box, ui) its own settings, in ⚙ › Plugins
//
// Its persona's work (public/works-ui.js): the persona dialog lists what she did and who can go on from it; a
// plugin's browser part may add its own part to each of its works (`work(box, work)`) and use `lib.nextSteps` for
// what it keeps elsewhere.
//
// A plugin's browser part exports `{ activate(ctx) → { open, onState, onEvent, onWork, work, settings, deactivate } }` (all
// optional). It never imports the office's modules: everything comes in ctx, so a plugin of yours lives
// anywhere and keeps working across versions.

import { t, addLocales } from './i18n.js';
import { netError } from './net.js';
import { renderMarkdown } from './markdown.js';
import { silencesOffice } from './purpose.js';
import { toolPicker, toolError } from './tool-picker.js';
import { cleanTool, howTo } from './tool-kit.js';
import { worksList, nextSteps, HOUSEKEEPING } from './works-ui.js';
import { openImpactGraph } from './impact-ui.js';

const PERSONA_ID = /^plugin:([a-z][a-z0-9-]+)(?::([a-z0-9][a-z0-9-]*))?$/;
/** The plugin of a persona's expert id ('plugin:youtube', 'plugin:social-media:clara' → its id), or null. */
export const pluginOf = (expertId) => PERSONA_ID.exec(String(expertId ?? ''))?.[1] || null;
/** Which of its personas an expert id is ('' its own, 'clara' another one). */
export const slugOf = (expertId) => PERSONA_ID.exec(String(expertId ?? ''))?.[2] || '';

/** The way back: the expert id of a persona. */
const idOf = (plugin, slug = '') => `plugin:${plugin}${slug ? `:${slug}` : ''}`;

/** The personas of the plugins that are on and work in an office (their look, title and skill): its own and its others. */
export function personasFor(list, officeId) {
  return (Array.isArray(list) ? list : []).filter((p) => p.running && p.persona).flatMap((p) => [
    ...(p.departments.includes(officeId) ? [p.persona] : []),
    ...(p.others || []).filter((x) => x.offices?.includes(officeId)),
  ]);
}

/** Which one of itself a plugin is (`rev`: its folder's fingerprint), and where its files are for that one: all its modules are read again when it changes. */
const verOf = (p) => p?.rev || p?.version || '';
const baseOf = (p) => `/plugins/${p.id}/@${encodeURIComponent(verOf(p))}`;

/** All the personas of the plugins that are on (the game knows their looks). */
export const allPersonas = (list) => (Array.isArray(list) ? list : []).filter((p) => p.running && p.persona).flatMap((p) => [p.persona, ...(p.others || [])]);

/**
 * @param getOffices () => the company's offices
 * @param hhmm       (ts) => a date and time in the office's zone
 * @param onChange   () => the list changed (the game redraws its residents, ⚙ › Plugins its cards)
 * @param onError    (text) => a plugin that did not load, said where you see it
 * @param onSeen     (work) => you opened one of her works
 * @param screens    how you want each character's screen (screen-ui.js)
 * @param openPrompt (opts) => the office's direct prompt dialog, with an input attached ({ input })
 */
export function createPlugins({ getOffices = () => [], hhmm = (ts) => new Date(ts).toLocaleString(), onChange = () => {}, onError = () => {}, openPrompt = () => {}, warningFor = () => '', onSeen = () => {}, screens = null } = {}) {
  let list = [];
  let shown = null; // the persona dialog's works, while it is open ({ refresh })
  const loaded = new Map(); // id → { live, links: [<link>], version }
  const loading = new Map(); // id → its promise (the list can come twice while it loads)

  const api = (id) => (sub, body, method = body === undefined ? 'GET' : 'POST') =>
    fetch(`/v1/plugins/${id}/api${sub}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
      .then((r) => r.json()).catch((err) => ({ ok: false, error: netError(err) }));

  function context(p) {
    const links = [];
    return {
      links,
      ctx: {
        id: p.id,
        /** Its texts (plugins.<id>.…) and the office's. */
        t: (key, vars) => t(`plugins.${p.id}.${key}`, vars), tr: t,
        /** Its own routes on the office: api('/desk') → GET /v1/plugins/<id>/api/desk. */
        api: api(p.id),
        lib: { netError, renderMarkdown, silencesOffice, toolPicker, toolError, cleanTool, howTo, nextSteps, openImpactGraph, openPrompt: (o) => openPrompt(o) },
        offices: () => getOffices(),
        persona: () => list.find((x) => x.id === p.id)?.persona || null,
        /** What the office last said of it (its snapshot). */
        state: () => list.find((x) => x.id === p.id)?.state || null,
        hhmm,
        /** Its screen as you want it (plugin.json `screen`): its elements with data-block, in your order. */
        screen: {
          dress: (root, slug = '') => screens?.dress(root, idOf(p.id, slug)),
          blocks: (slug = '') => screens?.blocksOf(idOf(p.id, slug)) || null,
        },
        /** Why an agent (claude-code, pi…) cannot take work as it is, in words, or '' (server/health.js). */
        warning: (harness) => warningFor(harness),
        /** A stylesheet of its browser part (client/<file>): it goes when the plugin does. */
        css(file) {
          const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${baseOf(p)}/client/${file}` });
          link.dataset.plugin = p.id;
          document.head.append(link);
          links.push(link);
        },
      },
    };
  }

  async function load(p) {
    if (loaded.has(p.id)) return loaded.get(p.id);
    if (loading.has(p.id)) return loading.get(p.id);
    const job = (async () => {
      const texts = await Promise.all(['en', 'es'].map((l) => import(`${baseOf(p)}/locales/${l}.js`).then((m) => [l, m.default]).catch(() => null)));
      addLocales(`plugins.${p.id}`, Object.fromEntries(texts.filter(Boolean)));
      const mod = (await import(`${baseOf(p)}/client/index.js`)).default || {};
      const { ctx, links } = context(p);
      const live = (typeof mod.activate === 'function' ? await mod.activate(ctx) : null) || {};
      const entry = { live, links, version: verOf(p) };
      loaded.set(p.id, entry);
      return entry;
    })();
    loading.set(p.id, job);
    try { return await job; } catch (err) { onError(t('plugin.err.load', { id: p.id, error: err.message })); return null; } finally { loading.delete(p.id); }
  }

  function unload(id) {
    const e = loaded.get(id);
    if (!e) return;
    loaded.delete(id);
    try { e.live.deactivate?.(); } catch { /* it goes anyway */ }
    for (const l of e.links) l.remove();
  }

  /** The office's list (hello, or a change): loads the browser parts of the ones that are on, unloads the rest. */
  async function set(next) {
    list = Array.isArray(next) ? next : [];
    const on = new Set(list.filter((p) => p.running && p.client).map((p) => p.id));
    for (const id of [...loaded.keys()]) if (!on.has(id) || loaded.get(id).version !== verOf(list.find((p) => p.id === id))) unload(id);
    onChange();
    await Promise.all(list.filter((p) => on.has(p.id)).map(load));
    for (const p of list) if (on.has(p.id) && p.state) loaded.get(p.id)?.live.onState?.(p.state);
    onChange();
  }

  /**
   * Her quick actions, from her floor (a plugin without a dialog of its own): pick one (its prompt goes first) and/or
   * write what you need; it goes to the agent of the department you are on (POST /v1/plugins/<id>/brief).
   */
  function briefDialog(p, { office = null, persona = '' } = {}) {
    const B = (k, v) => t(`plugin.brief.${k}`, v);
    // one of its personas: her work goes to her agent
    const who = (persona && (p.others || []).find((x) => x.slug === persona)) || p.persona;
    const slug = who === p.persona ? '' : persona;
    const name = who.look?.name || p.name;
    const el = (tag, attrs = {}, ...kids) => { const n = Object.assign(document.createElement(tag), attrs); n.append(...kids.flat().filter((k) => k !== null && k !== undefined)); return n; };
    document.getElementById('plugin-brief')?.remove();
    const here = (slug ? who.offices || [] : p.departments).includes(office) ? office : null;
    // the action you want first comes first, and picked
    const first = screens?.mainOf(idOf(p.id, slug)) || '', actions = [...who.actions].sort((a, b) => (b.id === first) - (a.id === first));
    let action = actions[0]?.id === first ? first : '';
    const text = el('textarea', { rows: 4, maxLength: 8000, placeholder: action ? `${actions[0].label}…` : B('placeholder') });
    const msg = el('p', { className: 'b-problem', role: 'status' });
    const acts = actions.map((a) => {
      const b = el('button', { type: 'button', className: 's-mini', textContent: a.label });
      b.onclick = () => { action = action === a.id ? '' : a.id; for (const x of acts) x.setAttribute('aria-pressed', String(x === b && !!action)); text.focus(); };
      b.setAttribute('aria-pressed', String(a.id === action));
      return b;
    });
    const send = el('button', { type: 'submit', className: 'btn', textContent: B('send') });
    const close = el('button', { type: 'button', className: 'brief-x', textContent: '✕' });
    close.setAttribute('aria-label', t('settings.close'));
    // what she did, and who goes on from it (a work's plugin may add its own part: the community manager's networks)
    const block = (id, n) => { n.dataset.block = id; return n; };
    const works = block('works', el('section', { className: 'pw' })), now = block('now', el('div', { className: 'rq-opens' }));
    const sent = (out, step) => onError(t('works.ui.sent', { name: step?.name || name, title: out.work?.title || '' }), true);
    shown = worksList(works, { plugin: p.id, persona: slug, office: here, hhmm, onSent: sent, onSeen, now, extra: (w) => { const e = loaded.get(w.plugin); return e?.live.work ? (box, x) => e.live.work(box, x) : null; } });
    const dlg = el('dialog', { id: 'plugin-brief', className: 'brief floors-dlg' },
      el('form', { method: 'dialog' },
        el('header', { className: 'brief-head' }, el('span', { className: 'pin' }), el('h2', { textContent: `${p.icon} ${name} · ${who.look?.title || p.name}` }), close),
        el('div', { className: 'brief-body' },
          now,
          here ? null : el('p', { className: 'fl-dim', textContent: B('none') }),
          block('actions', el('div', { className: 's-row' }, acts)),
          block('words', el('label', { className: 'note' }, text)),
          msg,
          works),
        el('footer', { className: 'brief-foot' }, send)));
    // nobody does her work yet: pick one of the agent CLIs installed here (a folder of her own), right here
    const idle = slug ? !who.worker : !(p.workers || []).length;
    if (idle) {
      const pick = el('select', {}, el('option', { value: '', textContent: B('loadingAgents') }));
      pick.setAttribute('aria-label', B('pickAgent'));
      const use = el('button', { type: 'button', className: 'btn ghost', textContent: B('useAgent'), disabled: true });
      const box = el('div', { className: 'pb-agent' }, el('p', { className: 'b-problem', textContent: B('noAgent', { name }) }), el('div', { className: 's-row' }, pick, use));
      fetch('/v1/launchers').then((r) => r.json()).then((out) => {
        const ok = (out.launchers || []).filter((l) => l.available);
        pick.replaceChildren(...(ok.length ? ok.map((l) => el('option', { value: l.id, textContent: l.name || l.id })) : [el('option', { value: '', textContent: B('noAgents') })]));
        use.disabled = !ok.length;
      }).catch(() => {});
      use.onclick = async () => {
        use.disabled = true;
        const url = slug ? `/v1/plugins/${p.id}/personas/${slug}` : `/v1/plugins/${p.id}`;
        const r = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: `cli:${pick.value}` }) }).then((x) => x.json()).catch((err) => ({ ok: false, error: netError(err) }));
        use.disabled = false;
        if (!r.ok) { msg.textContent = r.error || '?'; return; }
        if (slug) who.worker = r.persona?.agent || 'set'; else p.workers = r.plugin?.workers || ['set'];
        box.remove();
        onError(B('agentSet', { name, agent: pick.selectedOptions[0]?.textContent || pick.value }), true);
      };
      dlg.querySelector('.brief-body').prepend(box);
    }
    // her agent cannot work as it is: said before you write anything
    const warned = warningFor((p.personas || []).find((x) => x.slug === slug)?.harness);
    if (warned) dlg.querySelector('.brief-body').prepend(el('p', { className: 'agent-warning', textContent: `⚠ ${name}: ${warned}` }));
    close.onclick = () => dlg.close();
    dlg.addEventListener('close', () => { dlg.remove(); shown = null; });
    dlg.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      send.disabled = true;
      try {
        const r = await fetch(`/v1/plugins/${p.id}/brief`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, text: text.value, office: here, persona: slug }) }).then((x) => x.json());
        if (!r.ok) { msg.textContent = r.error || '?'; return; }
        onError(B('sent', { office: getOffices().find((o) => o.id === r.office)?.name || r.office, name }), true);
        // it stays open: the new work shows up first, working
        text.value = ''; action = ''; for (const x of acts) x.setAttribute('aria-pressed', 'false'); msg.textContent = '';
        shown?.refresh();
      } catch (err) { msg.textContent = netError(err); } finally { send.disabled = false; }
    };
    dlg.dataset.app = 'brief';
    document.body.append(dlg);
    screens?.dress(dlg, idOf(p.id, slug));
    dlg.showModal();
    text.focus();
  }

  return {
    set,
    get list() { return list; },
    /** The connection came back: what you are looking at may have ended meanwhile. */
    again: () => shown?.refresh(),
    personasFor: (officeId) => personasFor(list, officeId),
    allPersonas: () => allPersonas(list),
    pluginOf,
    slugOf,
    /** What its persona adds to her card when you hover her in the office (its client's `tip(slug)`: lines of text). */
    tip(expertId) {
      const id = pluginOf(expertId);
      if (!id) return [];
      const e = loaded.get(id);
      if (!e) { const p = list.find((x) => x.id === id && x.running && x.client); if (p) load(p).catch(() => {}); return []; }
      try { const lines = e.live.tip?.(slugOf(expertId)); return Array.isArray(lines) ? lines.filter((x) => typeof x === 'string' && x).slice(0, 12) : []; } catch { return []; }
    },
    /** Opens what its persona opens: its own dialog, or her quick actions (false if it has neither). */
    async open(id, opts = {}) {
      const e = loaded.get(id) || (list.find((p) => p.id === id && p.running && p.client) ? await load(list.find((p) => p.id === id)) : null);
      if (e?.live.open) { await e.live.open(opts); return true; }
      const p = list.find((x) => x.id === id && x.running);
      if (!p?.persona?.actions?.length) return false;
      briefDialog(p, opts);
      return true;
    },
    /** Something it said: its state again (it redraws) or news (what its persona says: { say, ms, working }). */
    event(id, event = {}) {
      const e = loaded.get(id);
      if (event.kind === 'state') {
        const p = list.find((x) => x.id === id);
        if (p) p.state = event.state;
        e?.live.onState?.(event.state);
        return null;
      }
      if (event.kind === 'say') return { say: String(event.text || ''), ms: event.ms || 5000 };
      // one of her works changed: the dialog redraws (a child of another persona's work too), she says how it went
      if (event.kind === 'work') {
        shown?.refresh();
        try { e?.live.onWork?.(event.work); } catch { /* hers */ }
        const w = event.work;
        // the persona who made it says it (another one of its personas: at her own desk)
        if (w && !w.removed && ['asking', 'done', 'failed'].includes(w.status) && !HOUSEKEEPING.has(w.kind)) return { say: t(`works.say.${w.status}`, { title: w.title }), ms: 6000, persona: w.persona || '' };
        return null;
      }
      try { return e?.live.onEvent?.(event) || null; } catch { return null; }
    },
    /** Its own settings in a box of ⚙ › Plugins (false if it has none). */
    async settings(id, box, ui) {
      const e = loaded.get(id);
      if (!e?.live.settings) return false;
      await e.live.settings(box, ui);
      return true;
    },
    hasSettings: (id) => !!loaded.get(id)?.live.settings,
  };
}
