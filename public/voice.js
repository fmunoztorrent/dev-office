// Talking aloud: you speak instead of writing, and they answer you with a voice. Both are the free ones of the browser, or
// of whatever shows this page (an app that brings its own gives them in `globalThis.officeVoice`, as VoicePort says).
//
//   canSpeak(), speak(id, text), hush()   their voice: one of this device, always the same one for each person
//   canListen(), listen(…)                your voice, as text, while you talk
//   talkedTo(id), heard(id, key, text)    who has to answer you aloud, by what you chose (⚙ › General)
//   micButton(…)                          the 🎤 beside a box
//
// What you say is written on this device when the browser can. If it needs its service on the internet for that, you are
// asked first, once. The words go to the box where you write, so nothing is sent that you could not have typed.

import { h } from './dom.js';
import { t } from './i18n.js';

/** When they answer you aloud: when you talked to them, always, or never. */
export const VOICE_MODES = ['reply', 'always', 'off'];
const SAID = 700; // of a long answer, how much is said aloud
const ALLOWED = 'dto.voice.web';

/** What is said of a text: without its marks, its code nor its addresses, and only the beginning of a long one, up to a full sentence. */
export function sayable(text, max = SAID) {
  const x = String(text || '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s*([-*+]|\d+\.|#{1,6}|>)\s+/gm, '').replace(/[*_`~|]+/g, '').replace(/([^\s.!?:;,])[ \t]*\n+/g, '$1. ').replace(/\s+/g, ' ').trim();
  if (x.length <= max) return x;
  const cut = x.slice(0, max), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > max / 3 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' ')).trimEnd()}…`;
}
/** In pieces a browser says whole (a long one is cut short by some). */
export function pieces(text, max = 180) {
  const out = [];
  for (const s of text.match(/[^.!?…]+[.!?…]*\s*/g) || []) {
    let rest = s.trim();
    while (rest.length > max) { const at = rest.lastIndexOf(' ', max); out.push(rest.slice(0, at > 0 ? at : max)); rest = rest.slice(at > 0 ? at : max).trim(); }
    if (!rest) continue;
    if (out.length && out.at(-1).length + rest.length < max) out[out.length - 1] += ` ${rest}`; else out.push(rest);
  }
  return out;
}
const numberOf = (id) => [...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
/** How someone sounds: always the same, and not like the next one. */
export const toneOf = (id) => ({ pitch: 0.82 + (numberOf(id) % 9) * 0.05, rate: 0.98 + (numberOf(`${id}.`) % 4) * 0.03 });

/**
 * @param mode    () => one of VOICE_MODES
 * @param lang    () => the language of the game ('es')
 * @param allow   () => a promise: you let the browser's service hear you (only asked when it cannot do it here)
 * @param world   where the browser's voices are (globalThis)
 */
export function createVoice({ mode = () => 'reply', lang = () => 'en', allow = async () => false, world = globalThis } = {}) {
  const own = () => world.officeVoice || null;
  const Ears = () => world.SpeechRecognition || world.webkitSpeechRecognition || null;
  const waiting = new Set(), last = new Map(), told = new Set();
  let speaking = null, hearing = null;
  const tell = () => { for (const fn of told) fn(); };
  const tag = () => (String(world.navigator?.language || '').toLowerCase().startsWith(lang()) ? world.navigator.language : lang());

  // ---- theirs
  /** The voices of this device in your language: what they tell you is not sent anywhere to be said. */
  const voices = () => (world.speechSynthesis?.getVoices?.() || []).filter((v) => v.localService && v.lang.toLowerCase().replace('_', '-').startsWith(lang()));
  const canSpeak = () => !!(own()?.speak || voices().length);
  // (a browser brings its voices a moment after it is asked for the first time)
  voices(); world.speechSynthesis?.addEventListener?.('voiceschanged', () => tell());
  function hush() {
    if (!speaking) return;
    speaking = null;
    try { if (own()?.speak) own().quiet?.(); else world.speechSynthesis?.cancel(); } catch { /* it was over */ }
    tell();
  }
  async function speak(id, text) {
    hush();
    const words = sayable(text), turn = { id };
    if (!words || !canSpeak()) return;
    speaking = turn; tell();
    const { pitch, rate } = toneOf(id), all = voices(), voice = all[numberOf(id) % (all.length || 1)];
    for (const piece of own()?.speak ? [words] : pieces(words)) {
      if (speaking !== turn) return;
      try {
        if (own()?.speak) await own().speak({ text: piece, lang: tag(), pitch, rate });
        else await new Promise((done) => { const u = new world.SpeechSynthesisUtterance(piece); Object.assign(u, { voice, lang: voice.lang, pitch, rate, onend: done, onerror: done }); turn.u = u; world.speechSynthesis.speak(u); });
      } catch { break; }
    }
    if (speaking === turn) { speaking = null; tell(); }
  }

  // ---- yours
  const canListen = () => !!own()?.listen || (!!Ears() && world.isSecureContext !== false);
  /** Whether the browser can write what you say by itself: 'here', 'soon' (it has to bring the language first) or 'away'. */
  async function where(E) {
    try {
      const how = await E.available?.({ langs: [tag()], processLocally: true });
      if (how === 'available') return 'here';
      return how === 'downloadable' || how === 'downloading' ? 'soon' : 'away';
    } catch { return 'away'; }
  }
  /**
   * Listens until you stop talking. onText(text): what you have said so far; onEnd({ text, error }): `error`, 'denied' |
   * 'nothing' | 'failed' | 'no' (you did not let it) or null. Returns how to stop: stop(true) keeps what was said and ends.
   */
  function listen({ onText = () => {}, onEnd = () => {} }) {
    hearing?.(); hush();
    let text = '', over = false, stopIt = () => {};
    const end = (error = null) => { if (over) return; over = true; if (hearing === stop) hearing = null; tell(); onEnd({ text: text.trim(), error }); };
    const stop = () => { if (!over) { try { stopIt(); } catch { /* it was over */ } end(); } };
    const hear = (x) => { if (!over) { text = x; onText(x.trim()); } };
    const bad = (e) => end({ 'not-allowed': 'denied', 'service-not-allowed': 'denied', denied: 'denied', 'no-speech': 'nothing', nothing: 'nothing' }[e] || 'failed');
    hearing = stop; tell();
    (async () => {
      if (own()?.listen) { stopIt = own().listen({ lang: tag() }, { text: hear, end: (error) => (error ? bad(error) : end()) }) || stopIt; return; }
      const E = Ears(), how = await where(E);
      if (how === 'soon') Promise.resolve(E.install?.({ langs: [tag()], processLocally: true })).catch(() => {}); // (next time it is here)
      if (how !== 'here' && !(await allow())) return end('no');
      if (over) return;
      const r = new E();
      Object.assign(r, { lang: tag(), interimResults: true, continuous: false });
      if (how === 'here') r.processLocally = true;
      r.onresult = (e) => hear([...e.results].map((x) => x[0].transcript).join(' '));
      r.onerror = (e) => (e.error === 'aborted' ? end() : bad(e.error));
      r.onend = () => end(text ? null : 'nothing');
      stopIt = () => r.abort();
      r.start();
    })().catch(() => end('failed'));
    return stop;
  }

  return {
    canSpeak, canListen, speak, hush, listen,
    /** Who is being heard now, or null; whether you are being listened to. */
    get speaking() { return speaking?.id ?? null; }, get listening() { return !!hearing; },
    /** You said something to someone, aloud or not. */
    talkedTo(id, aloud) { if (aloud) waiting.add(id); else waiting.delete(id); hush(); },
    /** The last thing someone has said to you, in front of you (`key`: which one; '' while they have not): it is told once, and only if it came while you were there. */
    heard(id, key, text) {
      const was = last.get(id);
      if (was === key) return;
      last.set(id, key);
      if (was === undefined || !key || !text) return;
      const due = waiting.delete(id);
      if (mode() === 'always' || (mode() === 'reply' && due)) speak(id, text);
    },
    /** Something said in passing (how they receive you): only if you always want to hear them. */
    say(id, text) { if (mode() === 'always') speak(id, text); },
    on(fn) { told.add(fn); return () => told.delete(fn); },
  };
}

/** You let the browser's own service hear you: asked once in each browser, with what it means. */
export function askOnce({ store, ask }) {
  return async () => {
    try { if (store?.getItem(ALLOWED) === 'yes') return true; } catch { /* it is asked again */ }
    const yes = await ask();
    if (yes) try { store?.setItem(ALLOWED, 'yes'); } catch { /* only for now */ }
    return yes;
  };
}

/**
 * The 🎤 beside a box: you talk, your words appear in it, and they go when you stop. Touching the box stops it and leaves
 * them there to change. null: this browser cannot hear.
 * @param send  (true) => sends what the box says, as something you said aloud
 * @param fail  (text) => why it did not hear you
 */
export function micButton({ voice, box, send, fail }) {
  if (!voice?.canListen()) return null;
  let stop = null;
  const b = h('button', { type: 'button', class: 'mic', 'aria-pressed': 'false', 'aria-label': t('voice.talk'), title: t('voice.talk'), text: '🎤' });
  const put = (text) => { box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); };
  const show = (on) => { b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', t(on ? 'voice.stop' : 'voice.talk')); box.toggleAttribute('data-hearing', on); };
  const quit = () => { const s = stop; stop = null; s?.(); show(false); };
  const mine = () => { if (stop) quit(); };
  box.addEventListener('pointerdown', mine); box.addEventListener('keydown', mine);
  b.onclick = () => {
    if (stop) { const s = stop; s(); return; } // (what you have said goes)
    const before = box.value.trim(), ph = box.placeholder;
    fail(''); show(true); box.placeholder = t('voice.hearing');
    let mineNow = null;
    mineNow = stop = voice.listen({
      onText: (text) => { if (stop === mineNow) put([before, text].filter(Boolean).join(' ')); },
      onEnd({ text, error }) {
        box.placeholder = ph;
        if (stop !== mineNow && mineNow) return; // (you took the box: it is yours)
        stop = null; show(false);
        if (error) fail(error === 'no' ? '' : t(`voice.err.${error}`));
        else if (text && b.isConnected) send(true);
      },
    });
  };
  return b;
}
