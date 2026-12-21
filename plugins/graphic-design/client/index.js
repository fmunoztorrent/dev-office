// The graphic-design plugin, in the browser: her settings page (⚙ › Plugins › Graphic designer): the image tool
// she uses, with the office's tool picker (ctx.lib.toolPicker), and her prompt gallery (the prompts you keep). A click on her persona opens her quick actions
// (the office's own dialog: plugin.json `actions`).

import { PRESETS, HOWTO } from './tool.js';

const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };

/** The prompt gallery: each prompt (its name, its whole text on a click, edit, remove) and the form to keep one. */
async function gallery(ctx, box, ui) {
  const G = (key, vars) => ctx.t(`gallery.${key}`, vars);
  const say = (text, good) => (ui.msg ? ui.msg(text, good) : null);
  const list = make('div', { className: 's-gallery' });
  const name = make('input', { type: 'text', maxLength: 80, placeholder: G('namePh'), ariaLabel: G('name') });
  const text = make('textarea', { rows: 10, maxLength: 8000, placeholder: G('textPh'), ariaLabel: G('text') });
  let editing = null;
  const save = make('button', { type: 'button', className: 'btn', textContent: G('save') });
  const cancel = make('button', { type: 'button', className: 's-mini', textContent: G('cancel'), hidden: true });
  const reset = () => { editing = null; name.value = ''; text.value = ''; cancel.hidden = true; save.textContent = G('save'); };
  const draw = (prompts) => {
    list.replaceChildren(...(prompts.length ? prompts.map((p) => make('details', { className: 's-prompt' },
      make('summary', { textContent: p.name }),
      make('pre', { textContent: p.text }),
      make('div', { className: 's-row' },
        make('button', { type: 'button', className: 's-mini', textContent: G('edit'), onclick: () => { editing = p.id; name.value = p.name; text.value = p.text; cancel.hidden = false; save.textContent = G('update'); name.focus(); } }),
        make('button', { type: 'button', className: 's-mini danger', textContent: G('remove'), onclick: async () => {
          if (!confirm(G('removeAsk', { name: p.name }))) return;
          const r = await ctx.api(`/prompts/${encodeURIComponent(p.id)}`, undefined, 'DELETE');
          if (!r.ok) return say(r.error);
          if (editing === p.id) reset();
          draw(r.prompts); say(G('removed', { name: p.name }), true);
        } })))) : [make('p', { className: 'hint', textContent: G('empty') })]));
  };
  save.onclick = async () => {
    const r = await ctx.api('/prompts', { name: name.value, text: text.value, ...(editing ? { id: editing } : {}) }, 'PUT');
    if (!r.ok) return say(r.error);
    say(G('saved', { name: name.value.trim() }), true);
    reset(); draw(r.prompts);
  };
  cancel.onclick = reset;
  box.append(make('h4', { textContent: G('title') }), make('p', { className: 'hint', textContent: G('hint') }), list,
    make('div', { className: 's-prompt-form' }, name, text, make('div', { className: 's-row' }, save, cancel)));
  const r = await ctx.api('/prompts');
  draw(r.ok ? r.prompts : []);
}

/** Her tool's balance: its credits as her agent last read them, and a button to read them again (it spends nothing). */
async function balanceBox(ctx, box, slug) {
  const q = slug ? `?persona=${encodeURIComponent(slug)}` : '';
  const b = await ctx.api(`/balance${q}`);
  if (!box.isConnected || !b.ok || !b.tool) { box.replaceChildren(); return; }
  const B = (k, v) => ctx.t(`balance.${k}`, v);
  const msg = make('p', { className: 'hint bad', role: 'status' });
  const go = make('button', { type: 'button', className: 's-mini', textContent: `🔄 ${b.at ? B('reread') : B('read')}` });
  go.onclick = async () => {
    go.disabled = true;
    const out = await ctx.api('/balance', { persona: slug || '' });
    if (!out.ok) { msg.textContent = out.error || '?'; go.disabled = false; return; }
    balanceBox(ctx, box, slug);
  };
  const what = b.checking ? B('reading') : b.credits !== null ? [B('credits', { n: b.credits }), b.plan, b.note].filter(Boolean).join(' · ') : b.error || B('unread');
  box.replaceChildren(make('div', { className: 's-row s-balance' }, make('b', { textContent: `${B('label')}: ` }), make('span', { textContent: what }), b.at && !b.checking ? make('span', { className: 'hint', textContent: ` (${B('at', { at: ctx.hhmm(b.at) })})` }) : null, b.checking ? null : go), msg);
}

export default {
  activate(ctx) {
    const draft = {};
    // what her card shows when you hover her: her tool's credits (asked once, again after a read of them or an image)
    const seen = new Map(); // slug → the balance, or 'asking'
    let openBalance = null; // { box, slug } while her settings' balance box is on screen
    const ask = (slug) => {
      seen.set(slug, 'asking');
      ctx.api(`/balance${slug ? `?persona=${encodeURIComponent(slug)}` : ''}`).then((b) => seen.set(slug, b.ok ? b : {})).catch(() => seen.delete(slug));
    };
    return {
      tip(slug = '') {
        const b = seen.get(slug);
        if (!b) { ask(slug); return []; }
        if (b === 'asking' || !b.tool) return [];
        if (b.checking) return [ctx.t('balance.reading')];
        return [`${ctx.t('balance.label')}: ${b.credits !== null && b.credits !== undefined ? ctx.t('balance.credits', { n: b.credits }) : ctx.t('balance.unread')}`];
      },
      onWork(w) { if (w?.plugin === ctx.id) seen.delete(w.persona || ''); },
      // the credits changed (an image finished and the balance was read): redraw the open balance box too
      onState() {
        seen.clear();
        if (openBalance?.box?.isConnected) balanceBox(ctx, openBalance.box, openBalance.slug);
      },
      // ui.persona: which of its personas ('' its own); ui.servers: the MCP servers her agent already has
      async settings(box, ui = {}) {
        const q = ui.persona ? `?persona=${encodeURIComponent(ui.persona)}` : '';
        const s = await ctx.api(q);
        if (!s.ok) { box.textContent = s.error || '?'; return; }
        const labels = Object.fromEntries(Object.keys(PRESETS).map((id) => [id, ctx.t(`presets.${id}`)]));
        const hint = document.createElement('p');
        hint.className = 'hint';
        hint.textContent = ctx.t('settings.hint');
        const picker = document.createElement('div');
        const credits = document.createElement('div');
        box.replaceChildren(hint, credits, picker);
        balanceBox(ctx, credits, ui.persona || '');
        openBalance = { box: credits, slug: ui.persona || '' };
        // another persona: the plugin's tool, unless her agent calls it differently
        const theirs = ui.persona ? await ctx.api('') : null;
        const name = theirs?.tool ? labels[theirs.tool.preset] || theirs.tool.name : null;
        ctx.lib.toolPicker(picker, {
          tool: s.tool, presets: PRESETS, labels, howto: HOWTO, id: ui.persona ? `${ctx.id}.${ui.persona}` : ctx.id, draft: (draft[ui.persona || ''] ||= {}),
          inherit: ui.persona ? { on: !!s.inherited, label: name ? ctx.tr('toolkit.inherit', { name }) : ctx.tr('toolkit.inheritNone') } : null,
          servers: ui.servers || [],
          save: (tool) => ctx.api(q, { tool }, 'PUT'),
        });
        // the gallery is hers whichever persona's page this is: every persona of hers starts from it
        const shelf = document.createElement('div');
        box.append(shelf);
        await gallery(ctx, shelf, ui);
      },
    };
  },
};
