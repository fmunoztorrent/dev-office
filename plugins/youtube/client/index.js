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
        const D = (k, v) => ctx.t(`desk.ui.${k}`, v);
        const draw = () => this.settings(box, ui);
        const [s, cfg, deskSnap] = await Promise.all([ctx.api(''), ctx.api('/settings'), ctx.api('/desk')]);
        box.innerHTML = '';
        if (!s.ok) { box.append(el('p', { class: 'hint' }, s.error || '?')); return; }
        const lc = await fetch('/v1/launchers').then((r) => r.json()).catch(() => ({}));
        const dep = deskSnap.ok ? deskSnap.department : null;
        const curAgent = dep?.agent || null;
        const curCfg = dep?.config || {};
        const launchers = (lc.launchers || []).filter((x) => x.available && x.id !== 'antigravity');
        const pick = el('select', { 'aria-label': D('pickAgent') }, el('option', { value: '' }, D('loadingAgents')));
        const model = el('select', { 'aria-label': D('model') }, el('option', { value: '' }, D('ownModel')));
        const effort = el('select', { 'aria-label': D('effort') }, el('option', { value: '' }, D('effortOwn')),
          ['low', 'medium', 'high', 'xhigh', 'max'].map((x) => el('option', { value: x }, x)));
        effort.value = curCfg.effort || '';
        const fillModels = (keep) => {
          const me = launchers.find((x) => x.id === pick.value);
          const list = me?.models || [];
          const opts = [el('option', { value: '' }, D('ownModel')), ...list.map((x) => el('option', { value: x.id }, x.id))];
          if (keep && !list.some((x) => x.id === keep)) opts.push(el('option', { value: keep }, keep));
          model.replaceChildren(...opts);
          model.value = keep || '';
        };
        pick.replaceChildren(...(launchers.length ? launchers.map((x) => el('option', { value: x.id }, x.name || x.id)) : [el('option', { value: '' }, D('noAgents'))]));
        if (curAgent?.harness && launchers.some((x) => x.id === curAgent.harness)) pick.value = curAgent.harness;
        fillModels(curCfg.model || curAgent?.model || '');
        pick.onchange = () => fillModels('');
        const saveAgent = el('button', { type: 'button', class: 'btn', disabled: !launchers.length || !pick.value }, S('agentSave'));
        saveAgent.onclick = async () => {
          if (!pick.value) return;
          saveAgent.disabled = true;
          const out = await fetch(`/v1/plugins/${encodeURIComponent(ctx.id)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: `cli:${pick.value}` }) }).then((r) => r.json()).catch((e) => ({ ok: false, error: e.message }));
          if (!out.ok) { saveAgent.disabled = false; ui.msg(out.error || '?'); return; }
          const saved = await ctx.api('/agent', { model: model.value, effort: effort.value }, 'PUT');
          saveAgent.disabled = false;
          if (!saved.ok) { ui.msg(saved.error || '?'); return; }
          ui.msg(S('agentSaved'), true);
          draw();
        };
        const field = (label, input) => el('label', { class: 'b-field' }, el('span', {}, label), input);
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
          ui.card(S('agent'),
            el('p', { class: 'hint' }, S('agentHint')),
            field(D('pickAgent'), pick), field(D('model'), model), field(D('effort'), effort),
            el('div', { class: 's-row' }, saveAgent)),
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
