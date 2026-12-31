// How sharp to draw so the picture keeps moving, for an engine whose drawing may be too much for a phone. It is told how
// long each frame took and answers with a quality, from 1 (every pixel) down: the engine multiplies its pixel ratio by it.
//
// Two things a simple rule gets wrong are looked after here. A browser that saves battery is late whatever is drawn, so a
// step down that gained nothing is taken back. And going back up is tried only after a while in calm, and less and less
// often if it did not hold, so the picture never flickers between two sharpnesses. No page and no graphics card.

export const QUALITIES = Object.freeze([1, 0.85, 0.7, 0.6]);

const SAMPLE = 45;        // frames averaged before deciding anything
const REST = 12;          // frames ignored after a change: the change itself costs one or two
const STOPPED = 250;      // ms: longer than this was a pause (a hidden page), not slowness
const SLOW = 19.5;        // ms a frame: under 51 a second
const FINE = 17.6;        // ms a frame: 57 a second or more
const GAIN = 0.07;        // what a step down has to win to be worth it
const FIRST_WAIT = 20_000, LAST_WAIT = 300_000, CALM = 10_000;

/** @returns {{ quality: number, tick(ms: number): boolean }} `tick` says whether `quality` changed */
export function createPace({ qualities = QUALITIES } = {}) {
  let level = 0, clock = 0, rest = REST, total = 0, frames = 0;
  let trial = null;                                   // the last change, until the next sample judges it
  let calmSince = null, notDownBefore = 0, notUpBefore = 0, downWait = FIRST_WAIT, upWait = CALM;

  const restart = () => { rest = REST; total = 0; frames = 0; };
  const change = (to, about) => { level = to; trial = about; calmSince = null; restart(); return true; };

  function judge(average) {
    const last = trial;
    trial = null;
    if (last?.way === 'down' && average > last.average * (1 - GAIN)) {
      notDownBefore = clock + downWait;
      downWait = Math.min(LAST_WAIT, downWait * 2);
      return change(level - 1, null);
    }
    if (average > SLOW) {
      calmSince = null;
      if (last?.way === 'up') { upWait = Math.min(LAST_WAIT, Math.max(FIRST_WAIT, upWait * 4)); notUpBefore = clock + upWait; return change(level + 1, null); }
      return level < qualities.length - 1 && clock >= notDownBefore && change(level + 1, { way: 'down', average });
    }
    if (average > FINE) { calmSince = null; return false; }
    calmSince ??= clock;
    return level > 0 && clock >= notUpBefore && clock - calmSince >= CALM && change(level - 1, { way: 'up', average });
  }

  return {
    get quality() { return qualities[level]; },
    tick(ms) {
      if (!(ms >= 0)) return false;
      clock += ms;
      if (ms > STOPPED) { restart(); return false; }
      if (rest > 0) { rest -= 1; return false; }
      total += ms; frames += 1;
      if (frames < SAMPLE) return false;
      const average = total / frames;
      total = 0; frames = 0;
      return judge(average);
    },
  };
}
