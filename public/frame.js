// Where what the game opens goes when a graphics engine gives it a place of its own (host.ui.frame): a screen inside its
// world, instead of the middle of the page. The engine says the box (its size and how it lies on the canvas); what is
// in it is still the game's: its dialogs, its cards and its settings, with the layout they have on a phone, as wide as
// that box is. Taken away, everything is where it always was.
//
//   checkFrame(spec)          what an engine may ask for, or null
//   narrowRules(sheets, w)    the rules the page keeps for screens that narrow, for what is inside the box (tested in Node)
//   createFrame({ at, sheets })  puts it on the page

/** What goes in it: the dialogs, someone's card, the activity and the settings. */
const FRAMED = 'dialog, .cfg, .screen .sheet, .screen .feed';

/** { width, height, radius?, transform? }, in pixels of the canvas: `transform`, a CSS one from its top left corner. null: it is not one. */
export function checkFrame(spec) {
  const { width, height, radius = 0, transform = 'none' } = spec || {};
  if (!(width >= 240) || !(height >= 240) || !Number.isFinite(width + height)) return null;
  // (they end up in a style: a number, and a transform without anything else after it)
  if (!/^(none|([a-z0-9]+\([-\d.,\s a-z%]*\)\s*)+)$/i.test(transform)) return null;
  return { width: Math.round(width), height: Math.round(height), radius: (Array.isArray(radius) ? radius : [radius]).slice(0, 4).map((r) => `${Math.max(0, +r || 0).toFixed(1)}px`).join(' '), transform: transform.trim() };
}

/** Is it a condition only about the page being narrow, and is `width` narrow for it? */
export const narrow = (media, width) => String(media).split(',').some((m) => { const x = /^\s*(?:(?:only )?screen and )?\(\s*max-width:\s*([\d.]+)px\s*\)\s*$/.exec(m); return !!x && width <= +x[1]; });

/**
 * The page's rules for a screen as narrow as `width`, as text, only for what is framed: the page around it is still wide.
 * They weigh what they always did (:where), so an engine's own look still goes over them.
 * @param sheets  document.styleSheets, or anything with cssRules
 */
export function narrowRules(sheets, width) {
  const out = [];
  const walk = (rules, on) => {
    for (const r of rules || []) {
      const media = r.media?.mediaText;
      if (media !== undefined && r.cssRules) walk(r.cssRules, on || narrow(media, width));
      else if (on && r.selectorText && r.style?.cssText) out.push(`:where(${FRAMED}):is(${r.selectorText}), :where(${FRAMED}) :is(${r.selectorText}) { ${r.style.cssText} }`);
    }
  };
  for (const s of sheets) { try { walk(s.cssRules, narrow(s.media?.mediaText || '', width)); } catch { /* a sheet of another site: it does not let itself be read */ } }
  return out.join('\n');
}

/**
 * Where a `position: fixed` at 0, 0 is, as getBoundingClientRect counts: 0, 0, but on an iPhone with its keyboard up (it
 * scrolls the page and leaves what is fixed where it was).
 */
export const fixedAt = (see, page) => (see ? { x: see.pageLeft - page.scrollX - see.offsetLeft, y: see.pageTop - page.scrollY - see.offsetTop } : { x: 0, y: 0 });

/** @param at  () => where the canvas starts, as getBoundingClientRect says: { x, y } */
export function createFrame({ at, page = document.documentElement }) {
  let now = null, sheet = null, wide = 0;
  const put = (k, v) => page.style.setProperty(`--frame-${k}`, v);
  return {
    get on() { return !!now; },
    /** Gives it a place, moves it, or (null) takes it away. true: it is there. */
    set(spec) {
      const next = checkFrame(spec);
      if (!next) {
        if (now) { now = null; page.removeAttribute('data-framed'); sheet?.remove(); sheet = null; for (const k of ['w', 'h', 'r', 'at', 'x', 'y']) page.style.removeProperty(`--frame-${k}`); }
        return false;
      }
      const box = at(), from = fixedAt(globalThis.visualViewport, globalThis), x = box.x - from.x, y = box.y - from.y;
      if (!now) page.setAttribute('data-framed', '');
      if (!now || wide !== next.width) {
        wide = next.width; sheet?.remove();
        sheet = Object.assign(document.createElement('style'), { textContent: narrowRules(document.styleSheets, wide) });
        document.head.append(sheet);
      }
      if (now?.width !== next.width) put('w', `${next.width}px`);
      if (now?.height !== next.height) put('h', `${next.height}px`);
      if (now?.radius !== next.radius) put('r', next.radius);
      if (now?.transform !== next.transform) put('at', next.transform);
      if (now?.x !== x) put('x', `${x}px`);
      if (now?.y !== y) put('y', `${y}px`);
      now = { ...next, x, y };
      return true;
    },
  };
}
