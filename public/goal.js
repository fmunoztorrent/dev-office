// What someone is working on, said as a person would: «Estoy arreglando el sitio para que se vea bien en el
// celular», not the file they are reading. It comes from what the office already knows, without a model: the step
// of the plan in progress (the agent's own task list) and, without a plan, what you asked for. No DOM here.

import { t, getLanguage } from './i18n.js';

const clean = (text, max) => { const s = String(text || '').replace(/\s+/g, ' ').trim().replace(/[.:;]+$/, ''); return s.length > max ? `${s.slice(0, max - 1)}…` : s; };
export const lower = (s) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

// ---- Spanish: a step is written with its verb in the infinitive («Arreglar el sitio»)
const ES_NOT = new Set(['taller', 'lugar', 'primer', 'tercer', 'ayer', 'cualquier', 'mujer', 'carácter', 'familiar', 'celular', 'popular', 'regular', 'similar', 'militar', 'particular', 'escolar', 'hogar', 'bar', 'mar', 'par', 'azúcar', 'dólar', 'poder', 'placer', 'super', 'súper', 'servidor']);
const ES_ODD = { ir: 'yendo', ver: 'viendo', decir: 'diciendo', pedir: 'pidiendo', medir: 'midiendo', servir: 'sirviendo', vestir: 'vistiendo', repetir: 'repitiendo', competir: 'compitiendo', elegir: 'eligiendo', corregir: 'corrigiendo', dirigir: 'dirigiendo', venir: 'viniendo', dormir: 'durmiendo', morir: 'muriendo' };
function esGerund(word) {
  const w = word.toLowerCase();
  const self = /^(\p{L}+[aei]r)se$/u.exec(w);
  if (self) { const g = esGerund(self[1]); return g && `${g.replace(/ando$/, 'ándo').replace(/endo$/, 'éndo')}se`; }
  if (ES_NOT.has(w) || !/^\p{L}*[aeií]r$/u.test(w)) return '';
  if (ES_ODD[w]) return ES_ODD[w];
  if (/seguir$/.test(w)) return w.replace(/seguir$/, 'siguiendo');
  if (/(vert|fer|quer|ger|inger|sent|ment)ir$/.test(w)) return w.replace(/e(rt|r|nt)ir$/, 'i$1iendo');
  if (/ar$/.test(w)) return w.length > 3 || w === 'dar' ? w.replace(/ar$/, 'ando') : '';
  if (/[^gq]uir$/.test(w)) return w.replace(/ir$/, 'yendo');
  if (/[aeo]er$/.test(w)) return w.replace(/er$/, 'yendo');
  return w.replace(/[eií]r$/, 'iendo');
}
/** «Leer el pedido y guardar el cambio» → «leyendo el pedido y guardando el cambio»; '' when it is not said that way. */
function esDoing(text) {
  const words = text.split(' ');
  const first = esGerund(words[0]);
  if (!first) return '';
  words[0] = first;
  for (let i = 1; i < words.length; i++) {
    const g = esGerund(words[i].replace(/,$/, ''));
    if (!g) continue;
    if (!/^[ye]$/.test(words[i - 1])) break; // «para abrir y cerrar»: from here on they are not what they do
    words[i] = g + (words[i].endsWith(',') ? ',' : '');
  }
  return words.join(' ');
}

// ---- English: only the verbs a step usually begins with (any noun could be there)
const EN = new Set('add adjust align allow analyze apply ask audit build bump change check clean collect commit compare configure connect convert copy create debug define delete deploy describe design detect document download draft drop edit enable ensure expand explain explore extract fill filter find finish fix generate get handle implement import improve inspect install integrate investigate keep launch limit link list load log look make map measure merge migrate move open optimize plan polish prepare publish push put read record redesign reduce refactor release remove rename render replace reproduce research resolve restart restore review rewrite run save search send set share ship show simplify sort split start stop store study summarize support swap sync tell test track translate trim try tune turn understand update upgrade upload use validate verify wire wrap write'.split(' '));
const EN_TWICE = /^(debug|drop|get|log|map|plan|put|run|set|ship|split|stop|swap|trim|wrap|commit)$/;
function enGerund(word) {
  const w = word.toLowerCase();
  if (!EN.has(w)) return '';
  return EN_TWICE.test(w) ? `${w}${w.at(-1)}ing` : /[^e]e$/.test(w) ? `${w.slice(0, -1)}ing` : `${w}ing`;
}
function enDoing(text) {
  const words = text.split(' ');
  const first = enGerund(words[0]);
  if (!first) return '';
  words[0] = first;
  const and = words.indexOf('and');
  if (and > 0 && words[and + 1] && !words.slice(1, and).includes('to')) words[and + 1] = enGerund(words[and + 1]) || words[and + 1];
  return words.join(' ');
}

const DOING = { es: { say: esDoing, is: /^\p{L}+[aáeé]ndo(se|lo|la|los|las)?\b/iu }, en: { say: enDoing, is: /^\p{L}{2,}ing\b/iu } };

/** A step of a plan as what someone is doing («arreglando el sitio»), or '' when it cannot be said so. */
export function doingOf(step, lang = getLanguage()) {
  const d = DOING[lang];
  const text = clean(step?.content || step?.text || step?.title || step, 140);
  if (!d || !text) return '';
  const own = clean(step?.activeForm, 140); // the agent's own words for it, when it gives them
  if (own && d.is.test(own)) return lower(own);
  return d.is.test(text) ? lower(text) : d.say(text);
}

/**
 * What a session is after: { doing, step, n, total, asked } or null when nobody said.
 *   doing  the step in progress, as «arreglando el sitio» ('' if it cannot be said that way: then `step`, as written)
 *   asked  what you asked for, one line
 */
export function goalOf(session) {
  const todos = (session?.todos || []).filter((x) => String(x?.content || x?.text || x?.title || '').trim());
  const at = todos.findIndex((x) => x.status === 'in_progress');
  const now = todos[at];
  const asked = clean(session?.title, 90);
  if (!now && !asked) return null;
  return { doing: now ? doingOf(now) : '', step: now ? clean(now.content || now.text || now.title, 140) : '', n: at + 1, total: todos.length, asked };
}

/** The same in a few words, for a card or a list: «arreglando el sitio», or «en «Arregla el sitio»». */
export function goalLine(session) {
  const g = goalOf(session);
  return g ? g.doing || t('answers.on', { what: g.step || g.asked }) : '';
}

// ---- the progress questions, however you write them: the office knows the answer (answers.js)
const PLAIN = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[¿?¡!.,]/g, ' ').replace(/\s+/g, ' ').trim();
const HELLO = /^(hola|hey|oye|hi|hello|ok|buenas)( \w+)? (?=(que|en|como|cuanto|what|how) )/;
const ASKS = [
  ['doing', /^((y )?(tu )?(que|en que) (estas|andas)( (haciendo|trabajando))?|que haces|en que (vas|trabajas|estas metido)|como vas|what are you (doing|working on|up to)|what r u doing|how are you doing with it|how is it going)( ahora| ahora mismo| en este momento| now| right now)?$/],
  ['left', /^(cuanto (te |le )?(falta|queda)( para terminar)?|te falta mucho|how much is left|how long (is )?left|are you almost done)$/],
  ['teamHow', /^(como va (el equipo|todo)|en que (esta|anda) el equipo|que esta haciendo el equipo|how is the team( doing)?|what is the team (doing|working on))$/],
  ['blocked', /^(hay algo (bloqueado|trabado)|estas (bloqueado|bloqueada|trabado|trabada)|is anything blocked|are you (blocked|stuck))$/],
];
/** Which of the questions the office answers by itself this one is ('doing', 'left'…), or null. */
export function askKey(text) {
  const q = PLAIN(String(text || '').replace(/what's/gi, 'what is').replace(/how's/gi, 'how is')).replace(HELLO, '');
  return ASKS.find(([, re]) => re.test(q))?.[0] || null;
}
