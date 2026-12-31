// What you see while the game starts: nothing drawn yet, until the engine that is on has the office on screen. The
// page learns which one it is from the office, and its code and its look take a moment to load: meanwhile the base
// engine and its interface would show for an instant, and then be replaced. So the screen starts covered (`data-starting`
// in index.html, style.css hides what is in it) and is uncovered once, whatever happens: an engine that fails, or an
// office that does not answer, leaves you with the base one.

/** The longest it waits for an engine (a phone far from home, on a slow network). */
export const START_MS = 15_000;

/**
 * @param screen  the element with `data-starting`
 * @param frame   the next frame (requestAnimationFrame)
 * @param after   (fn, ms) => a timer (setTimeout)
 * @returns { until(what), ready }: `until` is told what to wait for (a promise, or a list; only the first call counts),
 *   and `ready` is done once the screen shows the office
 */
export function createStart(screen, { frame = (fn) => requestAnimationFrame(fn), after = (fn, ms) => setTimeout(fn, ms), most = START_MS } = {}) {
  let told = false, open;
  const ready = new Promise((done) => { open = done; });
  const show = () => { screen.removeAttribute('data-starting'); open(); };
  after(show, most);
  return {
    ready,
    until(what) {
      if (told) return;
      told = true;
      // (two frames: in the first one the engine draws, and in the second it is there to be seen)
      Promise.allSettled([what].flat()).then(() => frame(() => frame(show)));
    },
  };
}
