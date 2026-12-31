// A picture opens over the office, never instead of it. The pictures of the game (what a persona made, the
// screenshots of a test…) are links to their file: in a browser that is another tab, but
// where there are no tabs the picture would take the whole screen with no way back. Here a click on one of them
// opens it in a dialog with its ✕, for every picture at once, the ones of a plugin too. With a modifier key
// (Ctrl, ⌘, Shift) or the middle button the browser does its own thing.

import { t } from './i18n.js';

/** The picture a click asks for: { src, alt } of the link it landed on, or null when the click is not that. */
export function pictureOf(e) {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return null;
  const link = e.target?.closest?.('a[href]');
  if (!link || link.hasAttribute('download')) return null;
  const img = link.querySelector('img');
  if (!img) return null;
  // only a link to the picture itself: a thumbnail may also lead to a page (a video's)
  if (link.href !== img.src) return null;
  return { src: link.href, alt: img.alt || '' };
}

/** Opens the pictures of `doc` in a dialog of its own. Returns { open(src, alt), close() }. */
export function watchPictures(doc = document) {
  let dlg = null;
  const make = (tag, cls, props = {}) => Object.assign(doc.createElement(tag), { className: cls, ...props });

  const close = () => { if (dlg?.open) dlg.close(); };
  const open = (src, alt = '') => {
    if (!dlg) {
      dlg = make('dialog', 'picture');
      doc.body.append(dlg);
      // the ✕, Esc, or anywhere that is not the picture
      dlg.addEventListener('click', (e) => { if (!e.target.closest('img')) close(); });
      dlg.addEventListener('close', () => dlg.replaceChildren());
    }
    const name = make('span', 'picture-name', { textContent: alt });
    const x = make('button', 'picture-close', { type: 'button', textContent: '✕', title: t('ui.pictureClose') });
    x.setAttribute('aria-label', t('ui.pictureClose'));
    const img = make('img', '', { src, alt, title: t('ui.pictureZoom') });
    img.onclick = () => dlg.classList.toggle('whole');
    img.onerror = () => img.replaceWith(make('p', 'picture-lost', { textContent: t('ui.pictureLost') }));
    const head = make('div', 'picture-head');
    head.append(name, x);
    const box = make('div', 'picture-box');
    box.append(img);
    dlg.classList.remove('whole');
    dlg.setAttribute('aria-label', alt || t('ui.picture'));
    dlg.replaceChildren(head, box);
    if (!dlg.open) dlg.showModal();
    x.focus();
  };

  doc.addEventListener('click', (e) => {
    const p = pictureOf(e);
    if (!p) return;
    e.preventDefault();
    open(p.src, p.alt);
  });
  return { open, close };
}
