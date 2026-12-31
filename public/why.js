// What someone's work is for, in very few words: the epic it belongs to (an order for several departments, a routine) or
// the task you asked for. It goes next to what they are doing, over their head, so it never takes more than a glance.
// It comes from what the office already knows, without a model, and when nobody said it there is nothing: never a guess.
// No DOM here.

/** What fits over a head. */
export const WHY_MAX = 32;

// how a request begins without saying anything of it yet
const HELLO = /^(hola|hey|oye|hi|hello|por favor|porfa|please|ahora|bueno|ok(ay)?|(yo )?(quiero|necesito|quisiera|me gustar[ií]a)|(podr[ií]as|puedes|can you|could you)|i (want|need)( you)?( to)?|i'd like( you)?( to)?|let's|vamos a)(?=[\s,:.!]|$)[\s,:.!]*/iu;
// an answer that keeps the work going says nothing of what it is for
const YES = /^(s[ií]|yes|yep|dale|ok(ay)?|ya|listo|bien|perfecto|contin[uú]a|sigue|siga|prosigue|hazlo|haz|go( ahead)?|continue|do it|no|gracias|thanks|adelante|vale|claro|si|eso|as[ií]|both|ambos|todo|\d+)([\s,.!]+(s[ií]|dale|ok|ya|contin[uú]a|sigue|hazlo|por favor|please|go ahead|do it|as[ií]|todo|eso|gracias|it))*[\s.!]*$/iu;
// said out loud: «… para que se vea bien», «… so that it reads well»
const PURPOSE = [/\s(?:para|con el fin de)\s+(que\s.{6,})$/iu, /\s(?:so that|in order to)\s+(.{6,})$/iu];
const LOOSE = /[\s,;:.–—-]+(?:de|del|la|el|los|las|un|una|y|e|o|en|a|al|con|por|para|que|su|sus|se|lo|the|a|an|of|and|or|to|in|on|for|with|its|that)$/iu;

/** A text cut to a few whole words. '' when it says nothing (a «yes», a link alone). */
export function shortWhy(text, max = WHY_MAX) {
  let s = String(text ?? '').slice(0, 2000).replace(/https?:\/\/\S+/g, ' ').replace(/[*_`#>«»“”"]+/g, ' ').trim();
  s = (s.split(/\n/).map((l) => l.trim()).find(Boolean) || '').replace(/^\s*(?:[-•]|\d+[.)])\s+/, '').replace(/\s+/g, ' ');
  if (YES.test(s)) return '';
  for (let i = 0; i < 4; i++) { const cut = s.replace(HELLO, ''); if (cut === s) break; s = cut; }
  s = s.split(/(?<=[.!?])\s+/)[0].replace(/^[¿¡\s]+/, '');
  for (const re of PURPOSE) { const m = re.exec(s); if (m) { s = m[1]; break; } }
  s = s.replace(/[\s.:;,!?]+$/, '');
  if (!/\p{L}{2}/u.test(s) || YES.test(s)) return '';
  if ([...s].length > max) {
    const room = [...s].slice(0, max).join(''), at = room.lastIndexOf(' ');
    s = at > max / 3 ? room.slice(0, at) : room.slice(0, max - 1);
    for (let i = 0; i < 3 && LOOSE.test(s); i++) s = s.replace(LOOSE, '');
    s = `${s.replace(/[\s,;:.–—-]+$/, '')}…`;
    if ([...s].length > max) s = `${[...s].slice(0, max - 1).join('')}…`;
  }
  return s[0].toLocaleUpperCase() + s.slice(1);
}

/**
 * What someone's work is for: { kind: 'epic' | 'task', text } or null when nobody said.
 *   work        what you asked a character (a work: { asked, title, parent }), and `works`, to find what it comes from
 *   session     the session they work in ({ title })
 *   directives  the orders for several departments ([{ title, text, status }])
 *   loops       the routines ([{ name }])
 */
export function whyOf({ work = null, works = [], session = null, directives = [], loops = [] } = {}) {
  const say = (kind, text) => { const s = shortWhy(text); return s ? { kind, text: s } : null; };
  if (work) {
    // what it goes on from says more than the step: the first one of the chain
    let first = work;
    for (let i = 0; i < 8 && first.parent; i++) { const up = works.find((w) => w.id === first.parent); if (!up) break; first = up; }
    return say(first === work ? 'task' : 'epic', first.asked) || say('task', work.title);
  }
  const title = String(session?.title || '').trim();
  if (title.startsWith('🏛')) {
    const said = title.replace(/^🏛\s*/u, '').slice(0, 80), d = directives.filter((x) => said && String(x.text || '').trim().startsWith(said));
    const one = d.find((x) => x.status === 'running') || d[0];
    return say('epic', one?.title || said);
  }
  if (title.startsWith('🔁')) {
    const l = [...loops].sort((a, b) => String(b.name).length - String(a.name).length).find((x) => x.name && title.includes(x.name));
    return say('epic', l?.name || title.replace(/^🔁\s*/u, ''));
  }
  return say('task', title.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, ''));
}
