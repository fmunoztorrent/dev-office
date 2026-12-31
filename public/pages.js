// A dialog in pages, where there is no room for all of it at once: on a phone (or in a frame as narrow as one, frame.js)
// what is side by side on a computer is not one long page to scroll, it is one screen at a time, as an app has them.
//
//   a list and what you pick from it   createPages({ dialog, pages: { list: […], detail: […] }, back: 'list' }): the list,
//                                      and picking opens the detail over it, with ← (or Esc) to come back
//   parts of the same thing            createPages({ …, label: (id) => text }): a tab for each part, always in sight
//
// Only style.css knows how narrow is narrow (`.page-off`, `.page-back` and `.page-tabs`, under its own @media): on a wide
// screen this changes nothing. It moves nothing in the dialog either: what is of another page is out of sight.

/** The page to be in: the one asked for; with nothing to pick in the list, what the detail says about that. */
export const pageFor = (id, ids, back, empty) => (!ids.includes(id) ? ids[0] : back && id === back && empty ? ids.find((x) => x !== back) : id);

/**
 * @param pages  { id: [element, …] }, in order. What is in none of them is there in every page.
 * @param back   the page ← goes to (the list); `items` is what it lists (by default, its first element)
 * @param label  (id) => what its tab says
 * @param word   () => how ← is read aloud
 * @param onBack () => you came back with ← or Esc: what was half done in the other page is let go
 */
export function createPages({ dialog, pages, back = '', items = pages[back]?.[0], label = null, word = () => '', onBack = () => {} }) {
  const ids = Object.keys(pages), doc = dialog.ownerDocument, head = dialog.querySelector('header');
  let at = ids[0], arrow = null, nav = null, from = null;
  dialog.setAttribute('data-pages', '');
  if (back) {
    arrow = doc.createElement('button');
    arrow.type = 'button'; arrow.className = 'page-back'; arrow.textContent = '←'; arrow.onclick = () => { onBack(); go(back); };
    head.prepend(arrow);
    // (Esc goes one step back, as ← does; where both pages are in sight it closes, as always)
    dialog.addEventListener('cancel', (e) => { if (e.target === dialog && arrow.getClientRects().length) { e.preventDefault(); onBack(); go(back); } });
  }
  if (label) {
    nav = doc.createElement('nav');
    nav.className = 'page-tabs'; nav.setAttribute('role', 'tablist');
    nav.append(...ids.map((id) => { const b = doc.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.onclick = () => go(id); return b; }));
    nav.onkeydown = (e) => { const to = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (to) { e.preventDefault(); const n = (ids.indexOf(at) + to + ids.length) % ids.length; go(ids[n]); nav.children[n].focus(); } };
    head.after(nav);
  }

  function draw() {
    for (const id of ids) for (const e of pages[id]) e.classList.toggle('page-off', id !== at && !pages[at].includes(e));
    if (arrow) { arrow.hidden = at === back || !items.childElementCount; arrow.setAttribute('aria-label', word()); arrow.title = word(); }
    if (nav) ids.forEach((id, i) => { const b = nav.children[i], on = id === at; if (b.textContent !== label(id)) b.textContent = label(id); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  }
  function go(id) {
    const next = pageFor(id, ids, back, !!back && !items.childElementCount), moved = next !== at;
    // (coming back, you are on the one you came from)
    if (moved && arrow && next !== back) from = [...items.children].indexOf(doc.activeElement?.closest?.('li'));
    at = next; draw();
    if (!moved || !arrow?.getClientRects) return;
    if (at !== back) { for (const e of pages[at]) { e.scrollTop = 0; if (e.parentElement !== dialog) e.parentElement.scrollTop = 0; } if (arrow.getClientRects().length) arrow.focus({ preventScroll: true }); }
    else if (from >= 0) { const li = items.children[from]; (li?.querySelector('button') || li)?.focus?.(); }
  }
  draw();
  return { go, get at() { return at; }, /** What it lists, or what its tabs say, changed. */ refresh() { at = pageFor(at, ids, back, !!back && !items.childElementCount); draw(); } };
}
