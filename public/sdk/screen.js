// The screen of a character: what opens when you touch them, told as blocks. Whoever makes the character says which blocks
// there are; whoever uses it says how they want them (a layout). The two are never mixed: a layout only names blocks, so an
// update of the character changes no layout, and a layout changes nothing the character brings.
//
//   SCREENS                    the blocks of the screens the game draws itself (the team's card, a persona's, one made of data)
//   checkScreen(screen)        what a character declares: { blocks: [{ id, label, keep?, folded?, folds? }] }
//   checkLayout(layout)        what is yours: { order, hidden, folded, main }
//   arrange(blocks, layout)    the two together: the blocks in their order, each one with its `state`
//   fitLayout(blocks, layout)  a layout without what is not there, or cannot be; null when it is as it came
//
// `keep`: what waits for you, or what you allow, is there. It can be moved, and never hidden nor folded. No DOM and nothing
// of the office here: the page, the office, the plugin SDK and an engine read the same file. Types: screen.d.ts.

export const SCREEN_VERSION = 1;
export const SCREEN = Object.freeze({ blocks: 12, label: 40, layout: 24 });
export const STATES = Object.freeze(['shown', 'folded', 'hidden']);

const b = (id, more = {}) => Object.freeze({ id, ...more });
/** Their labels are the office's (screens.blocks.<screen>.<id>). */
export const SCREENS = Object.freeze({
  team: Object.freeze([b('lately'), b('actions', { keep: true }), b('talk'), b('say')]),
  persona: Object.freeze([b('now', { keep: true }), b('actions'), b('words', { keep: true }), b('works')]),
  crew: Object.freeze([b('about'), b('do', { keep: true }), b('results', { keep: true }), b('how', { folded: true })]),
});

const ID = /^[a-z][a-z0-9-]{0,39}$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && ID.test(v);
const isLabel = (v) => typeof v === 'string' && !!v.trim() && v.length <= SCREEN.label;

/** What a character declares: { ok, errors }. It never throws, whatever it is given. */
export function checkScreen(screen) {
  if (!isObj(screen) || !Array.isArray(screen.blocks) || !screen.blocks.length || screen.blocks.length > SCREEN.blocks) return { ok: false, errors: [`screen: { blocks: a list of 1 to ${SCREEN.blocks} }`] };
  const errors = [], ids = new Set();
  screen.blocks.forEach((x, i) => {
    const at = `screen.blocks[${i}]`;
    if (!isObj(x)) { errors.push(`${at}: an object`); return; }
    if (!isId(x.id)) errors.push(`${at}.id: a-z, 0-9 and -`);
    else if (ids.has(x.id)) errors.push(`${at}.id "${x.id}" twice`);
    ids.add(x.id);
    const words = isObj(x.label) ? Object.values(x.label) : [x.label];
    if (!words.length || !words.every(isLabel)) errors.push(`${at}.label: what it is called, up to ${SCREEN.label} letters`);
    for (const k of ['keep', 'folded', 'folds']) if (x[k] !== undefined && typeof x[k] !== 'boolean') errors.push(`${at}.${k}: true or false`);
    if (x.folded === true && (x.keep === true || x.folds === false)) errors.push(`${at}.folded: not one that is kept in sight or does not fold`);
  });
  return { ok: !errors.length, errors };
}

/** What is yours of a screen: { ok, errors }. A block it names may be gone: that is not an error. */
export function checkLayout(layout) {
  if (!isObj(layout)) return { ok: false, errors: ['layout: { order, hidden, folded, main }'] };
  const errors = [];
  for (const k of ['order', 'hidden', 'folded']) {
    const v = layout[k];
    if (v === undefined) continue;
    if (!Array.isArray(v) || v.length > SCREEN.layout || !v.every(isId) || new Set(v).size !== v.length) errors.push(`${k}: the ids of up to ${SCREEN.layout} blocks, each one once`);
  }
  if (layout.main !== undefined && layout.main !== '' && !isId(layout.main)) errors.push('main: the id of an action, or nothing');
  return { ok: !errors.length, errors };
}

const list = (v) => (Array.isArray(v) ? v : []);
const canFold = (x) => !x.keep && x.folds !== false;

/**
 * The blocks as they are shown: [{ ...block, state }]. One your layout does not name (an update brought it) goes after the
 * one it came after, as its maker wanted it. Never an empty screen: with everything hidden, everything is shown.
 */
export function arrange(blocks, layout = null) {
  const own = isObj(layout) ? layout : {}, byId = new Map(list(blocks).map((x) => [x.id, x]));
  const order = [...new Set(list(own.order))].filter((id) => byId.has(id)), named = new Set(order);
  const hidden = new Set(list(own.hidden)), folded = new Set(list(own.folded));
  list(blocks).forEach((x, i) => { if (!order.includes(x.id)) order.splice(i ? order.indexOf(blocks[i - 1].id) + 1 : 0, 0, x.id); });
  const out = order.map((id) => {
    const x = byId.get(id), folds = canFold(x) && (named.has(id) ? folded.has(id) : folded.has(id) || !!x.folded);
    return { ...x, state: hidden.has(id) && !x.keep ? 'hidden' : folds ? 'folded' : 'shown' };
  });
  return out.some((x) => x.state !== 'hidden') ? out : out.map((x) => ({ ...x, state: 'shown' }));
}

/** A layout with every block named and nothing that cannot be; null when that is how the character came. `mains`: the ids `main` may be. */
export function fitLayout(blocks, layout, mains = []) {
  const now = arrange(blocks, layout), was = arrange(blocks), main = list(mains).includes(layout?.main) ? layout.main : '';
  const of = (state) => now.filter((x) => x.state === state).map((x) => x.id);
  if (!main && now.every((x, i) => x.id === was[i].id && x.state === was[i].state)) return null;
  return { order: now.map((x) => x.id), hidden: of('hidden'), folded: of('folded'), main };
}
