// The graphic-design plugin, in the browser: her settings page (⚙ › Plugins › Graphic designer): the image tool
// she uses, with the office's tool picker (ctx.lib.toolPicker). A click on her persona opens her quick actions
// (the office's own dialog: plugin.json `actions`).

import { PRESETS, HOWTO } from './tool.js';

export default {
  activate(ctx) {
    const draft = {};
    return {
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
