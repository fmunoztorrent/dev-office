// The product-owner plugin, in the browser. A click on Martina (the plugin's own persona, the head of product) opens
// your products, each with its PO (name, folder, the agent that works there, whether it has a session open), and a new
// product added by its folder and its agent. A click on a product's PO (another persona of the plugin, at her own desk)
// opens her product and your conversation: a question is answered there, without a task; work goes to its agent. Everything of the office it uses comes in ctx; the
// installed agents come from /v1/launchers.

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) n[k] = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return n;
};
const AGENTS = { pi: 'Pi', 'claude-code': 'Claude Code', opencode: 'OpenCode', codex: 'Codex' };

export default {
  activate(ctx) {
    ctx.css('po.css');
    const U = (k, v) => ctx.t(`ui.${k}`, v);
    // view: '' (Martina: every product) or a PO's slug (her product). launchers: the installed agents, asked once per
    // open and never waited for (listing models is slow)
    let dialog = null, office = null, view = '', launchers = null, adding = false;

    function make() {
      const d = el('dialog', { id: 'po-dlg', 'data-app': 'board', class: 'brief po-dlg', 'aria-labelledby': 'po-title' },
        el('div', { class: 'work-card' },
          el('header', { class: 'brief-head' }, el('span', { class: 'pin', 'aria-hidden': 'true' }), el('h2', { id: 'po-title' }), el('button', { type: 'button', class: 'brief-x', 'aria-label': ctx.tr('settings.close'), onclick: () => d.close() }, '✕')),
          el('div', { class: 'brief-body', id: 'po-body' })));
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
      document.body.append(d);
      return d;
    }

    const agentLine = (p, installed, l) => [
      el('span', { class: 'po-agent', text: `${AGENTS[p.harness] || p.harness}${p.live ? ` · ${U('live')}` : ''}` }),
      el('span', { class: 'po-path', title: p.path, text: p.path }),
      !p.exists ? el('span', { class: 'po-warn', text: U('gone') }) : !installed.has(p.harness) && l.launchers ? el('span', { class: 'po-warn', text: U('notInstalled', { agent: AGENTS[p.harness] || p.harness }) }) : null,
    ];

    async function draw() {
      const box = dialog.querySelector('#po-body');
      const title = dialog.querySelector('#po-title');
      const s = await ctx.api('');
      const l = launchers || {};
      // what you had typed survives a redraw (the installed agents arrive after the first one)
      const kept = Object.fromEntries([...box.querySelectorAll('[data-keep]')].map((f) => [f.dataset.keep, f.value]));
      const caret = document.activeElement?.selectionStart ?? null;
      const wasAt = box.querySelector('.po-thread');
      const up = wasAt && wasAt.dataset.of === view && wasAt.scrollHeight - wasAt.scrollTop - wasAt.clientHeight > 40 ? wasAt.scrollTop : null;
      const focused = box.contains(document.activeElement) ? document.activeElement.dataset?.keep || null : null;
      if (!s.ok) { box.replaceChildren(el('p', { class: 'hint', text: s.error || '?' })); return; }
      const installed = new Set((l.launchers || []).filter((x) => x.available).map((x) => x.id));
      const list = s.products || [];
      const mine = view && list.find((p) => p.po.slug === view);
      if (view && !mine) view = '';
      const parts = mine ? product(mine, kept, installed, l) : products(list, s, kept, installed, l);
      title.textContent = mine ? `🧭 ${U('poTitle', { name: mine.po.name, product: mine.name })}` : `🧭 ${U('title', { name: ctx.persona()?.look?.name || '' })}`;
      box.replaceChildren(...parts.filter(Boolean));
      const back = focused && box.querySelector(`[data-keep="${focused}"]`);
      const thread = box.querySelector('.po-thread');
      if (thread) { thread.dataset.of = view; thread.scrollTop = up ?? thread.scrollHeight; }
      if (back) { back.focus(); if (caret !== null) try { back.setSelectionRange(caret, caret); } catch { /* a select */ } } else if (mine && !focused) box.querySelector('[data-keep="text"]')?.focus();
    }

    /** Her answer (Markdown). */
    const reply = (x) => { const n = el('div', { class: 'po-msg po-reply' }); n.innerHTML = ctx.lib.renderMarkdown(x.a); return n; };

    /** A PO's view: her product, your conversation and what you say to her. */
    function product(p, kept, installed, l) {
      const note = el('p', { class: 'hint', role: 'status' });
      const tell = (text, bad = false) => { note.textContent = text; note.className = bad ? 'b-problem' : 'hint'; };
      const text = el('textarea', { rows: '3', placeholder: U('placeholder'), 'aria-label': U('placeholder'), 'data-keep': 'text' });
      text.value = kept.text || '';
      const post = (body) => ctx.api(`/products/${encodeURIComponent(p.id)}/prompt`, body);
      const said = (p.talk || []).flatMap((x) => [
        el('div', { class: 'po-msg po-you', title: ctx.hhmm(x.at), text: x.q }),
        x.status === 'sent' ? el('p', { class: 'po-sys', text: `✔ ${U('task')}` })
          : x.status === 'asking' ? el('div', { class: 'po-msg po-reply po-thinking', text: U('thinking') })
            : x.status === 'failed' ? el('div', { class: 'po-msg po-reply po-bad', text: U('failed', { error: x.error }) }) : reply(x),
        // not what you meant (or now you want it done): the same words, as work
        x.status === 'answered' || x.status === 'failed' ? el('button', { type: 'button', class: 'btn ghost po-make', text: U('makeTask'), onclick: async (e) => {
          e.target.disabled = true;
          const out = await post({ line: x.id });
          if (!out.ok) { e.target.disabled = false; tell(out.error || '?', true); }
        } }) : null,
      ]);
      const thread = said.length ? el('div', { class: 'po-thread', role: 'log', tabindex: '0', 'aria-label': U('talk', { name: p.po.name }) }, said) : null;
      const fresh = el('input', { type: 'checkbox' });
      const go = el('button', { type: 'submit', class: 'btn', text: U('send') });
      const ask = el('form', { class: 'po-ask', onsubmit: async (e) => {
        e.preventDefault();
        if (!text.value.trim()) { tell(U('empty'), true); return; }
        go.disabled = true;
        tell(U('deciding'));
        const out = await post({ text: text.value, fresh: fresh.checked });
        go.disabled = false;
        if (!out.ok) { tell(out.error || '?', true); return; }
        // the conversation changed meanwhile, so the box on screen may be a newer one
        const box = dialog.querySelector('[data-keep="text"]');
        if (box) box.value = '';
        text.value = '';
        draw();
      } },
      el('label', { class: 'note' }, text),
      el('div', { class: 's-row' }, el('label', { class: 's-check' }, fresh, ' ', U('fresh')), go));
      text.onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ask.requestSubmit(); };
      return [
        el('div', { class: 'po-card' }, el('b', { text: p.name }), ...agentLine(p, installed, l)),
        el('p', { class: 'hint', text: U('poHint', { name: p.po.name, product: p.name }) }),
        thread, ask, note,
        el('button', { type: 'button', class: 'btn ghost po-back', onclick: () => { view = ''; draw(); } }, `← ${U('all')}`),
      ];
    }

    /** Martina's view: every product with its PO, and a new one. */
    function products(list, s, kept, installed, l) {
      const rows = list.map((p) => el('li', { class: 'po-item' },
        el('button', { type: 'button', class: 'po-pick', title: U('open', { name: p.po.name }), onclick: () => { view = p.po.slug; draw(); } },
          // its name and agent, its PO, its folder
          ...((([agent, ...rest]) => [el('b', { text: p.name }), agent, el('span', { class: 'po-who', text: `PO · ${p.po.name}` }), ...rest])(agentLine(p, installed, l)))),
        el('button', { type: 'button', class: 'btn ghost po-x', title: U('remove'), 'aria-label': U('remove'), onclick: async () => { if (!confirm(U('removeAsk', { name: p.name, po: p.po.name }))) return; await ctx.api(`/products/${encodeURIComponent(p.id)}`, undefined, 'DELETE'); draw(); } }, '✕')));

      // what you ask the head of product: the impact on the architecture and she talks with the manager
      const askText = el('textarea', { rows: '3', placeholder: U('askPh'), 'aria-label': U('askPh'), 'data-keep': 'ask' });
      askText.value = kept.ask || '';
      const askNote = el('p', { class: 'hint', role: 'status' });
      const askGo = el('button', { type: 'submit', class: 'btn', text: U('askSend') });
      const askForm = el('form', { class: 'po-ask po-head-ask', onsubmit: async (e) => {
        e.preventDefault();
        const text = askText.value.trim();
        if (!text) { askNote.textContent = U('empty'); askNote.className = 'b-problem'; return; }
        askGo.disabled = true;
        const out = await ctx.api('/ask', { text, office: office || undefined });
        askGo.disabled = false;
        if (!out.ok) { askNote.textContent = out.error || '?'; askNote.className = 'b-problem'; return; }
        askText.value = '';
        askNote.className = 'hint';
        askNote.textContent = U('askSent');
        ctx.lib.openImpactGraph?.(out.map, { title: text });
      } },
      el('label', { class: 'note' }, askText),
      el('div', { class: 's-row' }, askGo), askNote);
      const askCard = el('section', { class: 'po-card po-ask-card' },
        el('b', { text: U('askTitle') }), el('p', { class: 'hint', text: U('askHint', { name: ctx.persona()?.look?.name || '' }) }), askForm);

      // a new product: its name, its folder, its agent (Pi by default) and, if you like, its PO's name
      const field = (key, attrs) => { const f = el('input', { type: 'text', 'data-keep': key, ...attrs }); f.value = kept[key] || ''; return f; };
      const pname = field('name', { placeholder: U('namePh'), maxlength: '60' });
      const folder = field('folder', { placeholder: '/Users/…/my-product', spellcheck: 'false' });
      const po = field('po', { placeholder: U('poPh'), maxlength: '40' });
      const agent = el('select', { 'data-keep': 'agent' }, ...(s.harnesses || []).map((h) => el('option', { value: h, text: `${AGENTS[h] || h}${l.launchers && !installed.has(h) ? ` (${U('missing')})` : ''}` })));
      agent.value = kept.agent || 'pi';
      const addNote = el('p', { class: 'hint', role: 'status' });
      const add = el('form', { class: 'po-add', 'data-form': '', onsubmit: async (e) => {
        e.preventDefault();
        const out = await ctx.api('/products', { name: pname.value, path: folder.value, harness: agent.value, po: po.value, office: office || undefined });
        if (!out.ok) { addNote.textContent = out.error || '?'; addNote.className = 'b-problem'; return; }
        pname.value = folder.value = po.value = '';
        addNote.textContent = '';
        adding = false;
        draw();
      } },
      el('label', { class: 'b-field' }, el('span', { text: U('name') }), pname),
      el('label', { class: 'b-field' }, el('span', { text: U('folder') }), folder),
      el('label', { class: 'b-field' }, el('span', { text: U('agent') }), agent),
      el('label', { class: 'b-field' }, el('span', { text: U('po') }), po),
      el('div', { class: 's-row', 'data-form-foot': '' }, el('button', { type: 'submit', class: 'btn ghost', text: `＋ ${U('add')}` })), addNote);

      return [
        askCard,
        el('p', { class: 'hint', text: U('hint') }),
        list.length ? el('ul', { class: 'po-list' }, rows) : el('p', { class: 'hint', text: U('none') }),
        // a new product's form stays open across a redraw (the installed agents arrive after the first one)
        el('details', { class: 'po-new', open: adding || !list.length || Object.values(kept).some(Boolean), ontoggle: (e) => { adding = e.target.open; } }, el('summary', { text: U('new') }), add),
      ];
    }

    return {
      /** A click on Martina: every product; on a product's PO: her product. */
      open(opts = {}) {
        office = opts.office || null;
        view = opts.persona || '';
        adding = false;
        dialog ||= make();
        if (!dialog.open) dialog.showModal();
        launchers = null;
        fetch('/v1/launchers').then((r) => r.json()).then((out) => { launchers = out; if (dialog?.open) draw(); }).catch(() => {});
        draw();
      },
      onState() { if (dialog?.open) draw(); },
      // the PO who passed it on says so, at her desk; the head of product goes to talk with the manager
      onEvent(ev = {}) {
        if (['asked', 'answered', 'unanswered'].includes(ev.kind)) return { say: ctx.t(ev.kind), ms: 4000, ...(ev.kind === 'asked' ? { working: 6000 } : {}), persona: ev.persona || '' };
        if (ev.kind === 'sent') return { say: ctx.t('said', { name: ev.product || '' }), ms: 4000, working: 6000, persona: ev.persona || '' };
        if (ev.kind === 'ask') return {
          meet: {
            with: 'manager',
            lines: [[ctx.persona()?.look?.name || '', U('askSaid', { text: ev.text || '' })], ['manager', U('askReply')]],
          },
        };
        return null;
      },
      deactivate() { dialog?.remove(); dialog = null; },
    };
  },
};
