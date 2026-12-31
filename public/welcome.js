// The welcome: the first time you come in (and whenever you want, from More › Tour), the manager shows you the office by
// using it: your team, someone's card, giving them something to do, seeing them work. It ends with something done, not
// with something read. The practice task is played here, on this page only: it reaches no agent and nothing is kept.
import { t, ta } from './i18n.js';
import { createCoach } from './coach.js';

const SEEN = 'dto.welcome';
const PRACTICE = 'practice';
export const wasSeen = () => { try { return !!localStorage.getItem(SEEN); } catch { return true; } }; // (nowhere to remember it: not every time)
const remember = () => { try { localStorage.setItem(SEEN, new Date().toISOString()); } catch { /* a private window */ } };

/** What someone does in the practice task: the game's own events, [ms to wait, event]. */
export function practiceEvents(role, { does, task }) {
  const e = (kind, extra = {}) => ({ kind, role, session: PRACTICE, ts: Date.now(), ...extra });
  return [[0, e('tool_start', { text: does[0] || task, badge: `📖 ${does[0] || ''}`.trim(), toolUseId: 'p1' })],
    ...does.slice(1).map((text, i) => [2600, e('tool_start', { text, badge: `${['✍️', '🔍'][i] || '⚙️'} ${text}`, toolUseId: `p${i + 2}` })]),
    [2600, e('turn_end')]];
}

/**
 * @param root      the game's screen
 * @param manager   () => { name } who tells it
 * @param face      (canvas, role) => draws them
 * @param free      () => { role, name } someone of the team with nothing to do
 * @param rectOf    (what) => where it is on the page: { team: true }, { person: role } or { el: selector }; null if it is not there
 * @param show      (role) => brings them in sight (a phone shows a part of the office)
 * @param open      (role|null) => opens someone's card, or closes it
 * @param opened    (fn) => calls it when someone's card opens (the role); returns how to stop
 * @param ideas     the recommended tasks (ideas-ui.js)
 * @param play      (event) => the game acts it out
 * @param say       (role, text) => they say it, and it is in the news
 * @param connect   { missing, open() }: the agents left to connect (connect-ui.js)
 */
export function createWelcome({ root, manager, face, free, rectOf, show, open, opened, ideas, play, say, connect }) {
  const W = (k, v) => t(`welcome.${k}`, v);
  let given = null, takeBack = null, timers = [];
  const coach = createCoach({
    root, words: () => ({ aria: W('aria'), step: (n, of) => W('step', { n, of }), next: W('next'), skip: W('skip'), end: W('end') }),
    onEnd: () => { remember(); takeBack?.(); takeBack = null; given = null; },
  });

  function practice(role) {
    for (const x of timers) clearTimeout(x);
    let at = 0;
    timers = practiceEvents(role, { does: ta('welcome.practice.does'), task: W('practice.task') }).map(([ms, ev]) => setTimeout(() => { play(ev); if (ev.kind === 'turn_end') say(role, W('practice.done')); }, at += ms));
    say(role, W('practice.task'), { quiet: true });
    return { ok: true };
  }

  function start() {
    const who = free();
    if (!who || coach.step) return false;
    takeBack = ideas.offer({ id: PRACTICE, title: W('practice.title'), why: W('practice.why'), run: practice });
    open(null);
    let chosen = who;
    return coach.start([
      { id: 'hello', title: W('hello.title', { name: manager().name }), text: W('hello.text'), at: () => rectOf({ team: true }), face: (c) => face(c, 'manager') },
      { id: 'pick', title: W('pick.title', { name: who.name }), text: W('pick.text'), next: W('pick.next'), soft: true, enter: () => show(who.role), at: () => rectOf({ person: who.role }), onNext: () => open(who.role),
        until: (done) => opened((role) => { if (role && role !== 'manager') { chosen = { role }; done(); } }) },
      { id: 'give', title: W('give.title'), text: W('give.text'), next: W('give.next'), soft: true, at: () => rectOf({ el: '#sheet' }), onNext: () => { open(null); coach.go('ask'); },
        until: (done) => { given = (role) => { chosen = { role }; open(null); done(); }; return () => { given = null; }; } },
      { id: 'watch', title: W('watch.title'), text: W('watch.text'), enter: () => show(chosen.role), at: () => rectOf({ person: chosen.role, talking: true }) },
      { id: 'ask', title: W('ask.title'), text: W('ask.text'), at: () => rectOf({ el: '#open-prompt' }), when: () => !!rectOf({ el: '#open-prompt' }) },
      { id: 'connect', title: W('connect.title'), text: W('connect.text'), at: () => rectOf({ el: '#setup-note' }), when: () => connect.missing > 0, go: { text: W('connect.go'), run: () => connect.open() }, next: W('connect.later') },
    ]);
  }

  return {
    start,
    /** The first time, once the office is there and nothing needs you before. */
    first: () => (!wasSeen() && !document.querySelector('dialog[open]') ? start() : false),
    /** Someone was given something to do (ideas-ui.js). */
    given: (role) => given?.(role),
    get on() { return !!coach.step; },
  };
}
