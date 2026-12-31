// Measures the design of what is open on the page (the buen-diseno skill). Paste all of it in the page's JavaScript: it
// returns what it found, as text. It only reads: it changes nothing. auditDesign('selector') looks at another part.
globalThis.auditDesign = (where) => {
  const phone = innerWidth < 700, MIN = phone ? 40 : 28, NEAR = 6;
  const root = (typeof where === 'string' ? document.querySelector(where) : where)
    || [...document.querySelectorAll('dialog[open]')].pop() || document.querySelector('.sheet:not([hidden])') || document.body;
  const css = (e) => getComputedStyle(e), box = (e) => e.getBoundingClientRect(), n = Math.round;
  const seen = (e) => { const r = box(e); return r.width > 0 && r.height > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const words = (e) => (e.textContent.trim() || e.getAttribute('aria-label') || e.title || e.placeholder || '').replace(/\s+/g, ' ').slice(0, 28);
  const name = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).join('.')}` : ''} «${words(e)}»`;
  const out = {}, found = (rule, what) => (out[rule] ??= new Set()).add(what);
  const all = [...root.querySelectorAll('*')].filter(seen), buttons = all.filter((e) => e.matches('button, a.btn, [role="button"]'));
  const fields = all.filter((e) => e.matches('input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"]), select, textarea'));

  // a finger's size (what ::before or ::after adds around it counts)
  for (const b of buttons) {
    const r = box(b);
    let w = r.width, h = r.height;
    for (const p of ['::before', '::after']) { const s = getComputedStyle(b, p); if (s.content !== 'none' && s.position === 'absolute') { w = Math.max(w, parseFloat(s.width) || 0); h = Math.max(h, parseFloat(s.height) || 0); } }
    // (a bar all across is easy to touch with less height)
    if (w < MIN - 0.5 || h < (w > 200 ? 28 : MIN) - 0.5) found(`botón de menos de ${MIN} px`, `${name(b)} ${n(w)}×${n(h)}`);
    if (!words(b)) found('botón sin nombre (aria-label)', name(b));
  }
  // the same kind, the same button
  const kinds = {};
  for (const b of buttons) { const k = ['btn ghost', 'btn danger', 'btn', 's-mini'].find((c) => c.split(' ').every((x) => b.classList.contains(x))); if (k) (kinds[k] ??= []).push(b); }
  for (const [k, list] of Object.entries(kinds)) {
    const looks = new Map();
    for (const b of list) { const s = css(b), key = `letra ${s.fontSize}/${s.fontWeight}, radio ${s.borderRadius}`; if (!looks.has(key)) looks.set(key, name(b)); }
    if (looks.size > 1) found('botones del mismo tipo, distintos', `.${k.replace(' ', '.')}: ${[...looks].map(([a, b]) => `${a} (${b})`).join(' | ')}`);
  }
  // one main action
  for (const box of new Set((kinds.btn || []).map((b) => b.closest('form, section, footer, dialog') || root))) {
    const main = (kinds.btn || []).filter((b) => (b.closest('form, section, footer, dialog') || root) === box);
    if (main.length > 1) found('más de un botón principal juntos', main.map(name).join(' + '));
  }
  // in a row, the same height; one next to another, some air
  const things = [...buttons, ...fields];
  // (what scrolls goes under what does not: they are not neighbors)
  const pane = (e) => { for (let p = e.parentElement; p && p !== root; p = p.parentElement) if (/auto|scroll/.test(css(p).overflowY)) return p; return root; };
  const panes = new Map(things.map((e) => [e, pane(e)]));
  for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) {
    const a = things[i], b = things[j];
    if (a.contains(b) || b.contains(a) || panes.get(a) !== panes.get(b)) continue;
    const p = box(a), q = box(b), overX = Math.min(p.right, q.right) - Math.max(p.left, q.left), overY = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (a.parentElement === b.parentElement && buttons.includes(a) && buttons.includes(b) && overY > 8 && Math.abs(p.height - q.height) > 2) found('en una fila, altos distintos', `${name(a)} ${n(p.height)} px y ${name(b)} ${n(q.height)} px`);
    const gap = overX > 8 && overY <= 0 ? -overY : overY > 8 && overX <= 0 ? -overX : null;
    if (gap !== null && gap < NEAR) found(`a menos de ${NEAR} px`, `${name(a)} y ${name(b)}: ${n(gap)} px`);
  }
  // cut, out of the edge, or empty and taking room
  const frame = box(root);
  for (const e of all) {
    const s = css(e), r = box(e), own = [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim());
    if (own && s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && !/auto|scroll/.test(s.overflowX)) found('texto cortado', name(e));
    let slides = false;
    for (let p = e.parentElement; p && root.contains(p); p = p.parentElement) if (/auto|scroll|hidden/.test(css(p).overflowX)) { slides = true; break; }
    if (r.right > frame.right + 1 && !slides) found('se sale por la derecha', name(e));
    if (!e.children.length && !e.textContent.trim() && r.height > 10 && r.width > 60 && e.matches('p, ul, ol, div, section') && !e.matches('[contenteditable], [role="progressbar"], [role="progressbar"] *, .progress *')) found('vacío, y ocupa lugar', `${name(e)} ${n(r.width)}×${n(r.height)}`);
  }
  // the size the pixel font needs, in a font that does not
  for (const e of [...buttons, ...fields]) { const s = css(e); if (!/VT323|pixel/i.test(s.fontFamily.split(',')[0]) && parseFloat(s.fontSize) >= 18) found('letra demasiado grande para un control', `${name(e)} ${s.fontSize}`); }
  if (phone) for (const e of fields) if (parseFloat(css(e).fontSize) < 16) found('campo con letra de menos de 16 px (el teléfono agranda la página)', name(e));
  // the same thing twice
  const said = new Map();
  for (const b of buttons) { const t = words(b).toLowerCase(); if (t.length > 3 && !b.closest('li, tr')) said.set(t, (said.get(t) || 0) + 1); }
  for (const [t, times] of said) if (times > 1) found('dos botones que dicen lo mismo', `«${t}» ×${times}`);

  const rules = Object.entries(out);
  if (things.length < 2 && !rules.length) return `#${root.id || root.className}: casi no hay controles que medir. ¿Terminó de cargar? Espera y repite.`;
  return `${root === document.body ? 'la página' : `#${root.id || root.className}`} a ${innerWidth}×${innerHeight}: ${buttons.length} botones, ${fields.length} campos\n`
    + (rules.length ? rules.map(([r, set]) => `✖ ${r} (${set.size})\n${[...set].slice(0, 8).map((x) => `   ${x}`).join('\n')}${set.size > 8 ? `\n   … y ${set.size - 8} más` : ''}`).join('\n') : '✓ nada que corregir en lo que se puede medir');
};
auditDesign();
