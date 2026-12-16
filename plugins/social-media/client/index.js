// The social-media plugin, in the browser: his settings page (⚙ › Plugins › Community manager): the publishing tool
// he uses, with the office's tool picker (ctx.lib.toolPicker). A click on his persona opens his quick actions and
// what he did (the office's own dialog); under each post of his, your networks (what his agent read from the tool)
// to tick the ones it goes to, when, and "Publish" (`work`).

import { PRESETS, HOWTO } from './tool.js';

// how each network is called (what Buffer's list_channels says as `service`)
const NETWORKS = { linkedin: 'LinkedIn', instagram: 'Instagram', x: 'X', twitter: 'X', facebook: 'Facebook', threads: 'Threads', tiktok: 'TikTok', youtube: 'YouTube', mastodon: 'Mastodon', bluesky: 'Bluesky', pinterest: 'Pinterest', googlebusiness: 'Google Business' };
const network = (s) => NETWORKS[String(s || '').toLowerCase()] || s || '?';

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') n[k] = v;
    else if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return n;
}

export default {
  activate(ctx) {
    const draft = {};
    const P = (k, v) => ctx.t(`ui.${k}`, v);

    /** Under a post: your networks to tick, when, and "Publish" (only what you tick, only when you click). */
    async function publisher(box, w) {
      const c = await ctx.api('/channels');
      if (!box.isConnected) return;
      const redraw = () => publisher(box, w);
      const msg = el('p', { class: 'b-problem', role: 'status' });
      const read = (label) => el('button', { type: 'button', class: 's-mini', onclick: async (e) => {
        e.target.disabled = true;
        const out = await ctx.api('/channels', {});
        if (!out.ok) { msg.textContent = out.error || '?'; e.target.disabled = false; return; }
        redraw();
      } }, label);
      if (!c.ok) { box.replaceChildren(el('p', { class: 'hint bad', text: c.error || '?' })); return; }
      if (!c.tool) { box.replaceChildren(el('p', { class: 'hint' }, ctx.t('err.noTool'), ' ', el('a', { href: '#settings/plugins/social-media' }, P('setup')))); return; }
      const head = el('p', { class: 'pw-label', text: P('where') });
      if (c.reading) { box.replaceChildren(head, el('p', { class: 'hint', text: P('reading') })); return; }
      if (!c.list.length) { box.replaceChildren(head, c.error ? el('p', { class: 'hint bad', text: c.error }) : el('p', { class: 'hint', text: P('unread') }), el('div', { class: 's-row' }, read(`🔎 ${P('read')}`)), msg); return; }
      const ticks = c.list.map((ch) => el('label', { class: 's-check' }, el('input', { type: 'checkbox', value: ch.id }), ` ${network(ch.service)} · ${ch.name}`));
      const when = el('select', { 'aria-label': P('when') }, ['queue', 'now', 'draft'].map((x) => el('option', { value: x }, P(`whenOpt.${x}`))));
      const go = el('button', { type: 'button', class: 'btn', text: `📣 ${P('publish')}` });
      go.onclick = async () => {
        const ids = ticks.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
        if (!ids.length) { msg.textContent = ctx.t('err.noChannels'); return; }
        const names = c.list.filter((ch) => ids.includes(ch.id)).map((ch) => `${network(ch.service)} · ${ch.name}`).join(', ');
        if (when.value === 'now' && !confirm(P('nowAsk', { names }))) return;
        go.disabled = true;
        const out = await ctx.api(`/posts/${encodeURIComponent(w.id)}/publish`, { channels: ids, when: when.value });
        go.disabled = false;
        msg.textContent = out.ok ? P('sent', { names }) : out.error || '?';
      };
      box.replaceChildren(head, el('div', { class: 's-checks' }, ticks),
        el('div', { class: 's-row' }, el('label', {}, `${P('when')} `, when), go, read(`🔄 ${P('reread')}`)),
        el('p', { class: 'hint', text: P('readAt', { at: ctx.hhmm(c.at) }) }), msg);
    }

    return {
      work(box, w) { if (w.kind === 'post' && w.status === 'done') publisher(box, w); },
      async settings(box) {
        const s = await ctx.api('');
        if (!s.ok) { box.textContent = s.error || '?'; return; }
        const labels = Object.fromEntries(Object.keys(PRESETS).map((id) => [id, ctx.t(`presets.${id}`)]));
        const hint = document.createElement('p');
        hint.className = 'hint';
        hint.textContent = ctx.t('settings.hint');
        const picker = document.createElement('div');
        box.replaceChildren(hint, picker);
        ctx.lib.toolPicker(picker, {
          tool: s.tool, presets: PRESETS, labels, howto: HOWTO, id: ctx.id, draft,
          save: (tool) => ctx.api('', { tool }, 'PUT'),
        });
      },
    };
  },
};
