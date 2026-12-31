// Questions asked from the direct prompt (with an attached input, like the YouTube researcher's article,
// or straight from the dock): read the words to tell a question to be answered from a request to do
// work, and build the text an agent reads to answer, with the input when there is one, what was already
// asked and answered, and the new question. When the words are ambiguous, the lightweight triage model
// (POST /v1/triage) breaks the tie; without it, or on any error, the rules' default stands. No DOM: the
// browser uses it and the tests do too.

import { t } from './i18n.js';
import { askKey } from './goal.js';

export const ASK_MAX = 80_000; // POST /v1/instructions mode "answer" takes up to 100,000 characters

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const plain = (s) => fold(s).replace(/^[\s"'«»¿¡]+/, '').replace(/\s+/g, ' ').trim();

// A polite way of asking for work still asks for work: "¿puedes crear…?", "por favor añade…".
const POLITE = String.raw`(?:(?:por favor|please)[,\s]+|(?:me\s+)?(?:puedes|podrias|puede)\s+ayudar(?:me|nos)?\s+(?:a|con)\s+|me ayudas a\s+|(?:me\s+)?(?:puedes|podrias|puede)\s+|me (?:haces|creas|generas|escribes|envias|guardas|mandas|preparas|disenas)\s+|vamos a\s+|let'?s\s+|can you\s+|could you\s+|would you\s+|quiero que\s+|necesito que\s+|me gustaria que\s+|i want you to\s+|i need you to\s+)`;
const ES_DO = ['haz', 'hazme', 'hacer', 'crea', 'crear', 'creas', 'crees', 'genera', 'generar', 'generas', 'generes', 'escribe', 'escribir', 'escribes', 'escribas', 'implementa', 'implementar', 'implementes', 'arregla', 'arreglar', 'arregles', 'repara', 'reparar', 'repares', 'soluciona', 'solucionar', 'soluciones', 'resuelve', 'resolver', 'resuelvas', 'corrige', 'corregir', 'corrijas', 'modifica', 'modificar', 'modifiques', 'cambia', 'cambiar', 'cambies', 'edita', 'editar', 'edites', 'actualiza', 'actualizar', 'actualices', 'anade', 'anadir', 'anadas', 'agrega', 'agregar', 'agregues', 'incorpora', 'incorporar', 'incorpores', 'borra', 'borrar', 'borres', 'elimina', 'eliminar', 'elimines', 'quita', 'quitar', 'quites', 'guarda', 'guardar', 'guardes', 'publica', 'publicar', 'publiques', 'envia', 'enviar', 'envies', 'manda', 'mandar', 'mandes', 'sube', 'subir', 'subas', 'prepara', 'preparar', 'prepares', 'disena', 'disenar', 'disenes', 'construye', 'construir', 'construyas', 'aplica', 'aplicar', 'apliques', 'ejecuta', 'ejecutar', 'ejecutes', 'corre', 'correr', 'corras', 'lanza', 'lanzar', 'lances', 'prueba', 'probar', 'pruebes', 'testea', 'testear', 'testees', 'despliega', 'desplegar', 'despliegues', 'instala', 'instalar', 'instales', 'configura', 'configurar', 'configures', 'documenta', 'documentar', 'documentes', 'traduce', 'traducir', 'traduzcas', 'optimiza', 'optimizar', 'optimices', 'mejora', 'mejorar', 'mejores', 'termina', 'terminar', 'termines', 'finaliza', 'finalizar', 'finalices', 'completa', 'completar', 'completes', 'continua', 'continuar', 'continues', 'sigue', 'seguir', 'sigas', 'procede', 'proceder', 'procedas', 'prosigue', 'proseguir', 'prosigas', 'avanza', 'avanzar', 'avances', 'comienza', 'comenzar', 'comiences', 'empieza', 'empezar', 'empieces', 'arranca', 'arrancar', 'arranques', 'realiza', 'realizar', 'realices', 'desarrolla', 'desarrollar', 'desarrolles', 'limpia', 'limpiar', 'limpies', 'mueve', 'mover', 'muevas', 'renombra', 'renombrar', 'renombres', 'revierte', 'revertir', 'reviertas', 'integra', 'integrar', 'integres', 'pon', 'poner', 'pongas', 'lleva a cabo', 'llevar a cabo', 'lleves a cabo', 'pon en marcha', 'poner en marcha', 'pongas en marcha', 'pon en practica', 'poner en practica', 'pon en funcionamiento', 'poner en funcionamiento', 'refactoriza', 'refactorizar', 'refactorices', 'convierte', 'convertir', 'conviertas', 'hagas'];
const EN_DO = ['make', 'create', 'generate', 'write', 'implement', 'execute', 'perform', 'carry out', 'do it', 'do that', 'do this', 'do the', 'fix', 'modify', 'change', 'edit', 'update', 'add', 'remove', 'delete', 'save', 'publish', 'send', 'prepare', 'design', 'build', 'apply', 'run', 'deploy', 'refactor', 'convert', 'install', 'configure', 'test', 'document', 'translate', 'optimize', 'improve', 'finish', 'complete', 'continue', 'proceed', 'go ahead', 'begin', 'ship', 'commit', 'merge', 'push', 'clean', 'move', 'rename', 'revert', 'integrate', 'start', 'stop', 'restart'];
const CLITICS = String.raw`(?:(?:(?:se|te|me|nos|os)(?:lo|la|los|las|le|les))|lo|la|los|las|le|les|me|nos|se)?`;
const DO = String.raw`(?:(?:${ES_DO.join('|')})${CLITICS}|(?:${EN_DO.join('|')}))\b`;
// Asking for a written answer in the thread ("hazme un resumen", "dame una tabla") is a question, not work.
const ANSWER_ASKS = String.raw`(?:resumen|summary|lista|list|explicacion|explanation|esquema|outline|tabla|table|comparacion|comparison|analisis|analysis|opinion|ideas?|puntos clave|key points|preguntas|questions|titulos|titles|cronologia|timeline|resenas|reviews?)`;
const LEAD_WORD = String.raw`(?:y|e|pero|entonces|ahora|ya|tambien|ademas|luego|despues|venga|dale|adelante|and|so|then|but|also|now|ok|okay|vale|listo|perfecto|perfect|genial|bien|bueno|excelente|estupendo|claro|de\s+acuerdo|gracias|si|yes|great|nice|cool|thanks|alright|fine|good|sure)`;
const LEAD = String.raw`(?:${LEAD_WORD}[\s,;:.!¡¿?-]+)*`;
const SUMMARY = new RegExp(String.raw`^${LEAD}${POLITE}?(?:me\s+)?(?:(?:haz|hacer|hazme|dame|dar|escribe|escribir|genera|generar|crea|crear|make|give|write|generate|create)\s+)?(?:(?:me|nos)\s+)?(?:un|una|el|la|the|a|an)?\s*${ANSWER_ASKS}\b`);
const WANT = String.raw`(?:quiero|necesito|quisiera|queria|me gustaria|me hace falta|busco|ocupo|necesitamos|queremos|i want|i need|we want|we need)`;
const WANT_ANSWER_NP = new RegExp(String.raw`^${LEAD}${WANT}\s+(?:un|una|unos|unas|el|la|los|las|otro|otra|some|a|an)?\s*${ANSWER_ASKS}\b`);
const WANT_WORK_NP = new RegExp(String.raw`^${LEAD}${WANT}\s+(?:un|una|unos|unas|el|la|los|las|otro|otra|some|a|an)\b`);
const WANT_TO_KNOW = new RegExp(String.raw`^${LEAD}(?:${WANT}|me ayudas a|ayudame a|podrias|puedes|puede)\s+(?:(?:me\s+)?(?:ayudas|ayude|ayudar(?:me|nos))|(?:a|to))?\s*(?:saber|entender|conocer|averiguar|descubrir|explicar\w*|expliqu\w*|decir\w*|contar\w*|resumir\w*|mostrar\w*|know|understand|learn|see|find out)\b`);
const WANT_ASK_ME = new RegExp(String.raw`^${LEAD}${WANT}\s+que\s+(?:me\s+)?(?:explic\w*|expliqu\w*|digas|cuentes|describ\w*|resum\w*|muestres|indiques|aclares)\b`);
// "Quiero que el sistema distinga…": what you want to happen is work, unless it is to be told something.
const WANT_THAT = new RegExp(String.raw`^${LEAD}${WANT}\s+que\s+(?!(?:me|nos)\s+(?:ayud|ensen|respond|contest|confirm|recomiend|orient|dig|cuent))`);
const ASK_VERBS = String.raw`(?:explic(?:a|ar)\w*|expliqu\w*|me\s+(?:explic\w*|expliqu\w*|dices|cuentas|muestras|describ\w*|resum\w*|indicas)|dime|decime|digame|dame|denme|cuentame|contame|describ\w*|resum\w*|enumera\w*|compara\w*|muestrame|ensename|indicame|aclara\w*|detalla\w*|valora\w*|opina\w*|respond\w*|contest\w*|explain|tell me|give me|describe|summari[sz]e|compare|show me|walk me through|answer\w*|reply\w*)`;
const ASK_VERB_START = new RegExp(String.raw`^${LEAD}${POLITE}?${ASK_VERBS}\b`);
const QUESTION_START = new RegExp(String.raw`^${LEAD}(?:que|como|cuando|donde|quien|quienes|cual|cuales|cuanto|cuanta|cuantos|cuantas|por que|para que|what|how|when|where|who|whom|whose|which|why|does|did|is|are|was|were|can|could|should|would|will|do you|have you|has|whats)\b`);
const ANCHORED_DO = new RegExp(String.raw`^${LEAD}${POLITE}?(?:me\s+|nos\s+|te\s+)?${DO}`);
const WITH_DO = new RegExp(String.raw`^${LEAD}${POLITE}?(?:con|usando|a partir de|basado en|basandote en|with|using|from|based on)\b[^?]{0,160}\b${DO}`);
const SMALLTALK = /^(?:hola|hi|hello|hey|buenas|buenos dias|buenas tardes|buenas noches|gracias|thanks|thank you|ok|okay|vale|perfecto|genial|listo|entendido)[\s!.?]*$/;

/**
 * 'ask' if the text wants an answer (shown in the thread), 'do' if it asks for work (a task sent to
 * the agent). Read from the words, without a model. When in doubt, an attached input is a question (no
 * agent starts working by mistake) while a direct prompt with no input is a work assignment, delegated
 * to the agent at once; `certain` tells the UI when the triage model should be asked.
 */
export function readIntent(text, { attached = true } = {}) {
  const raw = String(text ?? '').trim();
  if (!raw) return { intent: 'ask', certain: true };
  if (askKey(raw)) return { intent: 'ask', certain: true }; // «en qué vas», without its question mark
  const s = plain(raw);
  if (SUMMARY.test(s)) return { intent: 'ask', certain: true };
  if (WANT_ANSWER_NP.test(s)) return { intent: 'ask', certain: true };
  if (WANT_TO_KNOW.test(s)) return { intent: 'ask', certain: true };
  if (WANT_ASK_ME.test(s)) return { intent: 'ask', certain: true };
  if (ASK_VERB_START.test(s)) return { intent: 'ask', certain: true };
  if (ANCHORED_DO.test(s)) return { intent: 'do', certain: true };
  if (WANT_WORK_NP.test(s) || WANT_THAT.test(s)) return { intent: 'do', certain: true };
  // "Con esto crea un post", "using this make a post": an instruction, not a question
  if (!/[?¿]/.test(raw) && WITH_DO.test(s)) return { intent: 'do', certain: true };
  // «Cuando pregunto algo, …» tells what happens; «¿cuándo…?» asks: without accent or question mark, it is not clear
  if (!/[?¿]/.test(raw) && /^cuando\s/i.test(raw)) return { intent: 'ask', certain: false };
  if (/[?¿]/.test(raw) || QUESTION_START.test(s)) return { intent: 'ask', certain: true };
  if (SMALLTALK.test(s)) return { intent: 'ask', certain: true };
  return { intent: attached ? 'ask' : 'do', certain: false };
}

export function intentOf(text, { attached = true } = {}) {
  return readIntent(text, { attached }).intent;
}

const TRIAGE_TIMEOUT_MS = 5500;

export async function triageIntent(text, { attached = true, fallback = null, fetch: fetchFn = globalThis.fetch, timeoutMs = TRIAGE_TIMEOUT_MS } = {}) {
  const base = fallback || readIntent(text, { attached }).intent;
  if (!fetchFn) return base;
  try {
    const r = await fetchFn('/v1/triage', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: String(text ?? ''), attached: !!attached }),
      signal: AbortSignal.timeout?.(timeoutMs),
    });
    if (!r?.json) return base;
    let out = null;
    try { out = await r.json(); } catch { /* not JSON */ }
    if (out?.ok && (out.intent === 'ask' || out.intent === 'do')) return out.intent;
  } catch { /* without the model, or slow: the rules' answer */ }
  return base;
}

/**
 * The text an agent reads to answer a question (POST /v1/instructions mode "answer"): the instructions,
 * the input when there is one (as much as fits; the archive id when clipped), the latest exchanges that
 * fit and the new question. `max` is the character budget; null when the question alone does not fit.
 */
export function composeAsk(question, input = null, { history = [], max = ASK_MAX } = {}) {
  const asked = String(question ?? '').trim();
  if (!asked) return null;
  const SEP = '\n\n';
  const intro = t(input ? 'ui.ask.answerIntro' : 'ui.ask.answerIntroPlain');
  const top = input ? t('ui.prompt.inputHead', { kind: input.label || input.kind || '', title: input.title || '', id: input.id ?? '' }) : '';
  const more = input && input.id != null ? t('ui.prompt.inputMore', { id: input.id }) : '';
  const qBlock = `${t('ui.ask.currentQuestion')}\n${asked}`;
  const tail = [intro, top, qBlock].filter(Boolean).join(SEP);
  if (tail.length > max) return null;
  let room = max - tail.length - SEP.length * 2; // separators between the sections
  if (room < 0) return null;
  const src = input ? String(input.text ?? input.body ?? '').trim() : '';

  // the latest exchanges first (the oldest fall out first), clipped only if the newest alone is too big
  const entries = (Array.isArray(history) ? history : []).filter((x) => x && x.q && x.a);
  const line = (x, n) => `${t('ui.ask.historyUser', { n })}: ${x.q}\n${t('ui.ask.historyAgent', { n })}: ${x.a}`;
  let histText = '';
  if (entries.length) {
    const budget = Math.max(0, Math.floor(room * (src ? 0.45 : 1)));
    const kept = [];
    let used = 0;
    for (let i = entries.length - 1, n = entries.length; i >= 0; i--, n--) {
      let block = line(entries[i], n);
      const need = block.length + (kept.length ? SEP.length : 0);
      if (need > budget - used) {
        if (kept.length || budget - used < 40) break;
        block = `${block.slice(0, Math.max(0, budget - used - 1))}…`;
      }
      used += block.length + (kept.length ? SEP.length : 0);
      kept.unshift(block);
    }
    histText = kept.join(SEP);
    if (histText) room -= histText.length + SEP.length;
  }

  // the input: whole if it fits, else whole lines and the archive id where the rest is
  let inputText = '';
  if (top) {
    const lines = src ? src.split('\n').map((x) => `│ ${x}`) : [];
    const total = lines.reduce((n, l) => n + 1 + l.length, 0);
    if (total <= room - SEP.length) inputText = [top, ...lines].join('\n');
    else {
      const reserve = more ? 1 + more.length : 0;
      const budget = Math.max(0, room - SEP.length - reserve);
      const kept = [];
      let used = 0;
      for (const l of lines) {
        if (used + 1 + l.length > budget) break;
        kept.push(l);
        used += 1 + l.length;
      }
      const list = [...kept];
      if (more && kept.length && used + 1 + more.length <= room - SEP.length) list.push(more);
      inputText = [top, ...list].join('\n');
    }
  }

  const out = [intro, inputText, histText, qBlock].filter(Boolean).join(SEP);
  return out.length <= max ? out : null;
}

const SKEW_MS = 60_000; // the page's clock and the office's are not the same one (a phone)

/**
 * The conversation with someone and, in its place, what you asked them before this page opened. The same list if there is nothing
 * new. `failed(error)`: how an answer that did not come is told.
 */
export function withPast(lines, asks, role, failed = (e) => e) {
  const have = new Set(lines.map((x) => x.ask).filter(Boolean)), waiting = new Set(lines.filter((x) => x.ask === 'pending').map((x) => x.question));
  const past = (Array.isArray(asks) ? asks : []).filter((a) => a.role === role && !have.has(a.id) && !waiting.has(a.question)).flatMap((a) => [
    { who: 'you', text: a.question, ts: a.createdAt },
    { who: 'them', ask: a.id, question: a.question, status: a.status, text: a.status === 'answered' ? a.answer : a.status === 'failed' ? failed(a.error || '') : '', mark: a.mark || null, ts: a.status === 'asking' ? a.createdAt : a.updatedAt || a.createdAt },
  ]);
  return past.length ? [...lines, ...past].sort((a, b) => a.ts - b.ts) : lines;
}

/**
 * The questions still waiting for their answer (`lines`, the chat's) and what the office says of them (`asks`, its
 * snapshot's): → [[line, ask]]. A page that was away when the answer came learns it on coming back. A line knows its
 * ask by its id; one whose confirmation was lost too, by its words, among the asks no other line has.
 */
export function waitingAsks(lines, asks) {
  const list = Array.isArray(asks) ? asks : [];
  const taken = new Set(lines.map((x) => x.ask).filter((id) => id && id !== 'pending'));
  const out = [];
  for (const line of lines) {
    if (line.status !== 'asking') continue;
    const a = line.ask === 'pending'
      ? list.filter((x) => !taken.has(x.id) && x.question === line.question && x.createdAt >= line.ts - SKEW_MS).sort((x, y) => x.createdAt - y.createdAt)[0]
      : list.find((x) => x.id === line.ask);
    if (!a) continue;
    taken.add(a.id);
    out.push([line, a]);
  }
  return out;
}
