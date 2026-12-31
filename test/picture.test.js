// A click on a picture of the game: which ones open over the office (public/picture.js).

import test from 'node:test';
import assert from 'node:assert/strict';
import { pictureOf } from '../public/picture.js';

const click = ({ href = 'http://o/v1/works/w1/files/0', img = { src: href, alt: 'Cover' }, download = false, ...e } = {}) => {
  const link = href && { href, hasAttribute: (a) => a === 'download' && download, querySelector: () => img };
  return { button: 0, target: { closest: () => link }, ...e };
};

test('a click on a picture that links to itself opens it over the office', () => {
  assert.deepEqual(pictureOf(click()), { src: 'http://o/v1/works/w1/files/0', alt: 'Cover' });
});

test('any other link stays as it is: text, a download, a thumbnail that leads to a page', () => {
  assert.equal(pictureOf(click({ href: '' })), null);
  assert.equal(pictureOf(click({ img: null })), null);
  assert.equal(pictureOf(click({ download: true })), null);
  assert.equal(pictureOf(click({ href: 'https://youtu.be/x', img: { src: 'http://o/thumb.jpg', alt: '' } })), null);
});

test('asking the browser for a tab (⌘, Ctrl, the middle button) still gives a tab', () => {
  for (const e of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }, { defaultPrevented: true }]) assert.equal(pictureOf(click(e)), null);
});
