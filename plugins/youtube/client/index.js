// The youtube plugin, in the browser (public/plugins.js loads it while the plugin is on): her desk (./desk.js),
// what she says on her floors when her desk does something, and the plugin's settings in ⚙ › Plugins (your
// YouTube account, the OAuth app's file and the tool for the videos without captions). Everything of the office it uses comes in ctx.

import { createDesk, el } from './desk.js';
import { PRESETS as TRANSCRIBE, HOWTO } from './tool.js';

// what her desk does, as she says it (desk.react.<kind>), and how long she looks busy after it
const BUSY = { request: 8000, skillAsk: 8000 };

export default {
  activate(ctx) {
    ctx.css('desk.css');
    const desk = createDesk(ctx);
    let watch = null;
    const draft = {};
    return {
      /** A click on her: her desk, for the department where she was clicked. */
      open: (opts = {}) => desk.open(opts),
      onState: () => desk.refresh(),
      onEvent(ev = {}) {
        const text = ctx.t(`desk.react.${ev.kind}`, { text: ev.text || '', n: ev.n || 0 });
        if (text === `plugins.${ctx.id}.desk.react.${ev.kind}`) return null;
        return { say: text, ms: 5000, working: BUSY[ev.kind] || 0 };
      },
      /**
       * Her settings: your account (the Google sign-in, so she reads your playlists, also the private ones), where
       * the app's credentials come from (the environment, or the JSON file Google Cloud gives you) and the address
       * Google sends you back to.
       */
      async settings(box, ui) {
        const S = (k, v) => ctx.t(`settings.${k}`, v);
        const draw = () => this.settings(box, ui);
        const s = await ctx.api('');
        box.innerHTML = '';
        if (!s.ok) { box.append(el('p', { class: 'hint' }, s.error || '?')); return; }
        const cfg = await ctx.api('/settings');
        const file = el('input', { type: 'text', value: cfg.clientFile || '', placeholder: '~/Downloads/client_secret_….json', spellcheck: 'false' });
        // after the sign-in in its own tab, the account shows up here
        const waitForIt = () => {
          let n = 0;
          clearInterval(watch);
          watch = setInterval(async () => {
            const now = await ctx.api('');
            if (now.connected || ++n > 90 || !box.isConnected) { clearInterval(watch); if (now.connected && box.isConnected) { ui.msg(S('connectedNow', { channel: now.channel?.title || '—' }), true); draw(); } }
          }, 2000);
        };
        const picker = el('div');
        box.append(
          el('p', { class: 'hint' }, S('hint')),
          ui.card(S('account'),
            s.connected
              ? [el('p', {}, '✔ ', S('connected', { channel: s.channel?.title || '—' })),
                el('div', { class: 's-row' }, el('button', { type: 'button', class: 'btn ghost', onclick: async () => { await ctx.api('/logout', {}); ui.msg(S('disconnected'), true); draw(); } }, S('disconnect')))]
              : [el('p', { class: 'hint' }, s.configured ? S('notConnected') : S('needClient')),
                el('div', { class: 's-row' }, el('a', { class: `btn${s.configured ? '' : ' disabled'}`, href: `/v1/plugins/${ctx.id}/api/login`, target: '_blank', rel: 'noopener', 'aria-disabled': String(!s.configured), onclick: (e) => { if (!s.configured) e.preventDefault(); else waitForIt(); } }, S('connect')))],
            s.key ? el('p', { class: 'hint' }, S('keyOn')) : null),
          ui.card(S('client'),
            el('p', { class: 'hint' }, s.from === 'env' ? S('fromEnv') : s.from === 'file' ? S('fromFile', { type: s.type || '?' }) : S('noClient')),
            el('label', { class: 'b-field' }, el('span', {}, S('file')), file),
            s.clientFile && s.clientFileOk === false ? el('p', { class: 'hint bad' }, S('fileBad')) : null,
            el('div', { class: 's-row' }, el('button', { type: 'button', class: 'btn', onclick: async () => { const out = await ctx.api('/settings', { clientFile: file.value.trim() }, 'PUT'); ui.msg(out.ok ? ctx.tr('settings.saved') : out.error || '?', !!out.ok); if (out.ok) draw(); } }, ctx.tr('settings.save'))),
            el('p', { class: 'hint' }, S('redirect')), el('pre', { class: 's-code' }, s.redirect),
            el('p', { class: 'hint' }, S('howTo'))),
          ui.card(S('transcribe'), el('p', { class: 'hint' }, S('transcribeHint')), picker),
        );
        const t = await ctx.api('/transcribe');
        ctx.lib.toolPicker(picker, {
          tool: t.ok ? t.tool : null, presets: TRANSCRIBE, howto: HOWTO, id: ctx.id, draft,
          labels: Object.fromEntries(Object.keys(TRANSCRIBE).map((id) => [id, S(`presets.${id}`)])),
          save: (tool) => ctx.api('/transcribe', { tool }, 'PUT'),
        });
      },
      deactivate() { clearInterval(watch); desk.destroy(); },
    };
  },
};
