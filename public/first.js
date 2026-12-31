// The first thing the page runs, and the only one that depends on nothing else: a plain script, so it works even when the
// game cannot come. The letters are brought without anything waiting for them (they are of another server: with it slow or
// blocked, the game has to open the same), and if a file of the game is lost on the way it is asked for again, once. If it
// still does not come, or takes far too long, it is said, with a button, instead of the empty screen (starting.js) forever.
// Its two languages are here because the game's (public/locales) come with the game.
(() => {
  const FONTS = 'https://fonts.googleapis.com/css2?family=VT323&family=Space+Grotesk:wght@400;500;600&display=swap';
  const LONG = 25_000, AGAIN = 'dto.first.again';
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = FONTS;
  document.head.append(link);

  const words = /^es/i.test(navigator.language || '')
    ? { lost: 'El juego no terminó de abrir: no llegó uno de sus archivos.', slow: 'El juego está tardando más de lo normal.', again: 'Volver a intentar' }
    : { lost: 'The game did not finish opening: one of its files did not come.', slow: 'The game is taking longer than usual.', again: 'Try again' };
  const covered = () => document.querySelector('#screen[data-starting]');
  const memory = (fn) => { try { return fn(sessionStorage); } catch { return 'no'; } }; // (nowhere to remember it: never by itself, or it would not end)
  function tell(text) {
    if (!covered()) return;
    const box = document.querySelector('.first-note') || document.createElement('div');
    const p = document.createElement('p'), button = document.createElement('button');
    box.className = 'first-note'; box.setAttribute('role', 'alert');
    p.textContent = text;
    button.type = 'button'; button.className = 'btn'; button.textContent = words.again; button.onclick = () => location.reload();
    box.replaceChildren(p, button);
    if (!box.isConnected) document.body.append(box);
    new MutationObserver((_, seen) => { if (!covered()) { box.remove(); seen.disconnect(); } }).observe(document.getElementById('screen'), { attributes: true });
  }
  /** `main.js`, or something it needs, did not come. */
  function lost() {
    if (memory((m) => m.getItem(AGAIN))) return tell(words.lost);
    memory((m) => m.setItem(AGAIN, 'yes'));
    location.reload();
  }
  document.addEventListener('error', (e) => { if (e.target.id === 'game') lost(); }, true);
  setTimeout(() => { if (document.querySelector('.first-note')) return; // (it was said why already)
    if (covered()) tell(words.slow); else memory((m) => m.removeItem(AGAIN)); }, LONG);
})();
