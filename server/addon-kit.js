// The kit for whoever makes an engine or a theme, in Node: a new folder ready to grow, and the check of the contract
// (`dev-team-office engines new|check`, `themes new|check`, scripts/check-renderer.mjs). Checking one runs its code
// with a canvas that takes any drawing call, without an office; it is for the folders you are working on.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ADDON_ID, ADDON_SDK } from '../public/sdk/manifest.js';
import { registerThemeArt, dropThemeArt, KIT } from '../public/sdk/index.js';
import { checkRenderer, fakeCanvas, sampleScenes } from '../public/sdk/conformance.js';
import { readAddon } from './addons.js';

/**
 * Checks an add-on's folder: its manifest, that its code loads, and that it keeps the contract.
 * @returns { ok, id, errors: [text], warnings: [text], passed: how many checks went well }
 */
export async function checkAddon(type, dir) {
  const r = readAddon(type, dir);
  const id = r.manifest?.id || path.basename(dir);
  const errors = [...r.errors], warnings = [];
  let passed = 0;
  const file = path.join(dir, 'client', 'index.js');
  if (errors.length) return { ok: false, id, errors, warnings, passed };
  if (!fs.existsSync(file)) return { ok: true, id, errors, warnings: ['client/index.js: none, its people are drawn the engine’s own way'], passed: 1 };
  let mod;
  try { mod = (await import(pathToFileURL(file).href)).default; } catch (e) { return { ok: false, id, errors: [`client/index.js: ${e.message}`], warnings, passed }; }
  if (typeof mod?.create !== 'function') return { ok: false, id, errors: ['client/index.js: export default { create(host) }'], warnings, passed };
  if (type === 'engine') {
    const m = r.manifest;
    if (m.context && m.context !== '2d') { warnings.push(`${m.context}: its drawing is only checked in a browser (checkRenderer with a real canvas)`); passed = 1; } else {
      const out = checkRenderer({ id: m.id, sdk: m.sdk, views: m.views, create: mod.create });
      errors.push(...out.problems);
      passed = out.passed.length;
    }
  } else {
    try {
      const art = registerThemeArt(id, mod.create({ theme: { id, cast: r.manifest.cast }, kit: KIT }));
      const ctx = fakeCanvas().getContext('2d');
      for (const s of sampleScenes()) for (const a of KIT.peopleOf(s)) { art.person(ctx, a, s.t, { x: a.x, y: a.y }); passed++; }
      if (art.portrait) art.portrait(fakeCanvas(64, 100), { shirt: '#22a68e', pants: '#2b2d42', hair: '#3d2817', skin: '#e8b98f' }, { id: 'backend', bg: '#c9b48a', width: 64, height: 100 });
    } catch (e) { errors.push(`client/index.js: ${e.message}`); } finally { dropThemeArt(id); }
  }
  return { ok: !errors.length, id, errors, warnings, passed };
}

const title = (id) => id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** The files of a new add-on: { 'engine.json': '…', 'client/index.js': '…' }. */
export function scaffoldFiles(type, id, { name = title(id) } = {}) {
  const base = { id, sdk: ADDON_SDK, version: '0.1.0', icon: '🎨', name: { en: name, es: name }, description: { en: `${name}: what it looks like, in one line.`, es: `${name}: cómo se ve, en una línea.` } };
  const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
  if (type === 'theme') return {
    'theme.json': json({ ...base, icon: '🧑', cast: { team: { backend: { name: 'Leo', sex: 'm', shirt: '#22a68e', hair: '#3d2817', long: false } }, newcomers: ['Ari', 'Bea', 'Ciro', 'Dora', 'Elio', 'Flor'] } }),
    'client/index.js': `// ${name}: how this theme draws its people. Without this file only its cast is used (theme.json), in pixel art.
// It imports nothing of the game: what it may use comes in the host ({ theme, kit }).

export default {
  create() {
    return {
      // how tall they are, in world units: the name tags and the bubbles go over it
      height: 64,
      // an actor of the scene, with their feet at (x, y)
      person(ctx, actor, now, { x, y }) {
        const c = actor.cfg;
        ctx.fillStyle = c.pants; ctx.fillRect(x - 7, y - 24, 14, 24);
        ctx.fillStyle = c.shirt; ctx.beginPath(); ctx.ellipse(x, y - 32, 10, 14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(x, y - 53, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c.hair; ctx.beginPath(); ctx.arc(x, y - 55, 9, Math.PI, 0); ctx.fill();
      },
    };
  },
};
`,
  };
  return {
    'engine.json': json({ ...base, views: ['default'], context: '2d' }),
    'client/index.js': `// ${name}: an engine for the office. It draws each frame's scene, and only the scene (docs/rendering.md).
// It imports nothing of the game: the SDK's helpers and what the game lends come in host.kit.

export default {
  create(host) {
    const { canvas, world, kit } = host;
    const ctx = canvas.getContext('2d');
    const { bounds } = world;
    const w = bounds.x1 - bounds.x0, h = bounds.y1 - bounds.y0;
    // the whole floor, stretched to the canvas: its fractions are the canvas's
    const X = (x) => ((x - bounds.x0) / w) * canvas.width, Y = (y) => ((y - bounds.y0) / h) * canvas.height;
    return {
      draw(scene) {
        ctx.fillStyle = scene.light.night > 0.5 ? '#141a33' : '#e9ecef';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#a0703f';
        for (const p of world.props) ctx.fillRect(X(p.x - p.w / 2), Y(p.y - p.d / 2), X(p.x + p.w / 2) - X(p.x - p.w / 2), Y(p.y + p.d / 2) - Y(p.y - p.d / 2));
        for (const a of kit.peopleOf(scene)) {
          if (a.pose === 'hidden' || a.gone) continue;
          ctx.fillStyle = a.cfg.shirt;
          ctx.beginPath(); ctx.arc(X(a.x), Y(a.y), 9 * host.pixelRatio, 0, Math.PI * 2); ctx.fill();
        }
      },
      // with these two the SDK knows what is under the pointer: the clicks work on their own
      project: (x, y) => ({ x: (x - bounds.x0) / w, y: (y - bounds.y0) / h }),
      toWorld: (fx, fy) => ({ x: bounds.x0 + fx * w, y: bounds.y0 + fy * h }),
    };
  },
};
`,
  };
}

/** Writes a new add-on in `root/<id>`, never over a folder that exists. { ok, dir, files } or { ok: false, error }. */
export function scaffold(type, root, id, opts = {}) {
  if (!ADDON_ID.test(String(id || ''))) return { ok: false, error: `"${id}": a-z, 0-9 and -, starting with a letter` };
  const dir = path.join(root, id);
  if (fs.existsSync(dir)) return { ok: false, error: `${dir} already exists` };
  const files = scaffoldFiles(type, id, opts);
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return { ok: true, dir, files: Object.keys(files) };
}
