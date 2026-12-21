// The game in the browser: the host that runs the office (the simulation, sim.js, each frame) and draws it
// with a renderer through the renderer SDK (public/sdk/index.js): every frame it builds the scene
// (scene.js: what is on screen, as plain data), hands it to the renderer, and asks the renderer what is
// under the pointer (a target) to turn it into an action. The game's own renderer is here too: the
// pixel-art canvas (createCanvasRenderer), registered with the SDK as 'canvas', like any other.

import {
  createSim, W, H, LEFT, WORLD_W, SPOT, PLANTS, STATUS_ICON, PHASE_COLOR, phaseInfo, onBoard, tvChannel,
  DREAMS, DREAM_PALETTE, CAFE, CAFE_SEATS, ARCHIVE_ROOM, PARTITION, RACK, EXTINGUISHER, SWITCH, ENTRANCE, daylight,
  BOARD, EASEL, CLOCK, GLASS, TV, SOFA, ALARM, SIGN, HOT_DESKS, TEAM, gait, screenLines, screenMode,
} from './sim.js';
import { outdoor, lightning, colorHex, weatherIcon } from './sky.js';
import { isoCamera, apply, unapply, scaled, BACK, WALL_H } from './iso.js';
import { t } from './i18n.js';
import { buildScene, personIn } from './scene.js';
import { registerRenderer, getRenderer, createRenderer, createHost, pickWith, actionOf, propOf, boxOnScreen, layoutLabels } from './sdk/index.js';
import { drawAnime, ANIME_HEIGHT } from './anime.js';
import { drawIcon, iconOf, leadingIcon } from './pixel-icons.js';
export { TEAM, personOf, PHASES, phaseInfo } from './sim.js';

const P = 3; // size of a sprite "pixel"
/** A darker shade of a #rrggbb color (the eyebrows, from the hair). */
const shade = (hex, k = 0.6) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
const FONT = '"VT323", ui-monospace, monospace';
const EMOJI = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
const rgbOf = (hex) => { const n = parseInt(hex.slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; };

// ---------------------------------------------------------------- the canvas renderer
//
// The world is x LEFT..W by y 0..H (the office, with its wing of desks on the left); the canvas is drawn at an integer multiple of that size so that in full screen
// the "pixels" stay crisp. There are two views of the same office, to choose from (⚙ › General,
// the ◇ button or the v key): the usual front view (the default) and the isometric top-down view
// (the floor as a rhombus, the back and left walls, furniture as volumes and people standing,
// sorted by depth; see iso.js). The back wall is glass: behind it you see the city with the real
// time, season and weather (sky.js). In the top-down view the office is the top floor of a glass
// tower, with that same landscape behind it. On top of the scene goes a subtle lighting pass
// (lamps, neon, monitors, the TV, the fire and the glow of the dreams).
// The company's map room (directives, your orders, the archive) is a room of the office, top right.

/**
 * The game's own renderer (an SDK renderer: public/sdk/index.js): the pixel-art canvas, in its two views,
 * the front one (`flat`) and the isometric top-down one (`iso`). It draws the office only from the scene.
 * @param host  { canvas, width, height, pixelRatio, view: 'flat' | 'iso', theme }
 */
export function createCanvasRenderer(host) {
  const { canvas } = host;
  const ctx = canvas.getContext('2d');
  let iso = host.view === 'iso';
  // the camera fits the whole floor (the office and the hallway, left of it) in the canvas
  const cam = isoCamera({ ox: 560, oy: 195 });
  // the frame's scene (public/scene.js): what the game says must be on screen. Everything below draws
  // from it, and only from it
  let scene = null;
  /** Is this prop under the pointer? (the whiteboard and the rack light up) */
  const hovering = (id) => scene?.hovered?.prop === id;
  // the graphic theme (public/themes.js): how the people are drawn (pixel art, or anime)
  let theme = host.theme === 'anime' ? 'anime' : 'pixel';
  /** How tall a person is drawn (name tags, bubbles and the plumbob go over it). */
  const tall = () => (theme === 'anime' ? ANIME_HEIGHT : 21 * P);
  let scale = 1;

  // Resolution: an integer multiple of the world, the smallest that covers the canvas's real pixels
  // (so that in full screen the "pixels" stay crisp).
  function resize(width, _height, pixelRatio = 1) {
    const k = Math.max(1, Math.min(4, Math.ceil(((width || WORLD_W) * (pixelRatio || 1)) / WORLD_W)));
    if (k !== scale || canvas.width !== WORLD_W * k || canvas.height !== H * k) { scale = k; canvas.width = WORLD_W * k; canvas.height = H * k; }
  }
  resize(host.width, host.height, host.pixelRatio);

  // ---------------------------------------------------------------- dibujo

  // The transform used to draw (the isometric camera's, or none), times the canvas scale.
  const ID = [1, 0, 0, 1, 0, 0];
  const FLAT = [1, 0, 0, 1, -LEFT, 0]; // the front view: the world shifted so that x = LEFT is the canvas's edge
  const use = (m) => ctx.setTransform(...scaled(m, scale));
  const FS = 1.35; // in the isometric view the sprites' texts get bigger (the sprite gets smaller)
  const fpx = (n) => Math.round(n * (iso ? FS : 1));
  const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  const blob = (bx, by, r) => { ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill(); };
  /** A spot of light: a soft-falloff radial gradient (used in 'screen' mode). */
  function glow(x, y, r, rgb, a) {
    if (a <= 0.005 || r <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.35, `rgba(${rgb},${a * 0.55})`);
    g.addColorStop(0.7, `rgba(${rgb},${a * 0.15})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const sitting = (a) => a.seated || a.perch;
  const FLOOR_TILE = 40;
  const FLOOR_TONES = ['#eef0f3', '#eaedf1', '#f1f3f5', '#e8ebef', '#edf0f2'];
  const feetY = (a) => (sitting(a) ? a.y + 14 : a.y);

  // A diagonal pole, in pixel-art steps (the easel's and the tripod's legs).
  function stick(x1, y1, x2, y2, wd, c) {
    const n = Math.max(1, Math.ceil(Math.abs(y2 - y1) / 2));
    for (let i = 0; i <= n; i++) R(x1 + ((x2 - x1) * i) / n - wd / 2, y1 + ((y2 - y1) * i) / n, wd, 2, c);
  }

  function drawRoom(t, now, light) {
    drawGlass(now, light);
    drawSign(t);
    drawWallBlock(now);
    drawWingWall(now);
    drawAlarm(now);
    drawTiles();
    drawRugs();
    drawArchiveRoom(now);
    drawCafeRoom(now);
  }

  // the sign, in vinyl on the glass
  function drawSign(t) {
    R(SIGN.x - 39, SIGN.y, 78, 44, 'rgba(14,18,34,.62)');
    R(SIGN.x - 39, SIGN.y, 78, 1, 'rgba(255,255,255,.12)');
    ctx.font = `22px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = `hsl(${(t * 40) % 360} 85% 68%)`; ctx.fillText('DEV TEAM', SIGN.x, SIGN.y + 14);
    ctx.fillStyle = '#ffd166'; ctx.fillText('OFFICE', SIGN.x, SIGN.y + 32);
  }
  // a block of solid wall between the glass and the archive, with the network switch on it
  function drawWallBlock(now) {
    R(GLASS.x1, 0, CAFE.x - GLASS.x1, 122, '#2e3550');
    R(GLASS.x1, 0, 3, 116, '#262c42');
    for (let x = GLASS.x1 + 24; x < CAFE.x; x += 24) R(x, 0, 2, 116, '#333b59');
    R(0, 116, CAFE.x, 6, '#232840');
    drawSwitch(now);
  }

  // The network switch: a port per data source (server/sources.js). A plugged cable goes down into the duct
  // with its LED on (blinking while data goes through, red if its last read failed); an unplugged one hangs
  // loose below its empty port, swaying.
  const CABLE = { sqlite: '#ffd166', http: '#3f73f0', command: '#06d6a0', mcp: '#c86bfa', file: '#ff7a45', relay: '#7fe7ff' };
  function drawSwitch(now) {
    const { x, y, w, h, ports } = SWITCH;
    const list = (scene.sources || []).slice(0, ports);
    R(x - 6, 104, w + 12, 10, '#1f2438'); R(x - 6, 104, w + 12, 2, '#3a4158'); // the cable duct
    R(x - 2, y - 2, w + 4, h + 4, hovering('switch') ? '#ffd166' : '#0b0c14');
    R(x, y, w, h, '#3a3f58'); R(x, y, w, 2, '#565c7a'); R(x, y + h - 2, w, 2, '#262a3d');
    R(x + w - 6, y + 4, 3, 2, '#3ddc84'); // power
    const portX = (i) => x + 3 + i * 6.5;
    for (let i = 0; i < ports; i++) R(portX(i), y + 9, 5, 6, '#11131c');
    list.forEach((src, i) => {
      const px = portX(i), color = CABLE[src.kind] || '#e9ecf5';
      if (src.plugged) {
        const busy = src.blinkUntil > now;
        R(px, y + 4, 2, 2, busy ? (Math.floor(now / 70) % 2 ? '#ffd166' : '#3a3f58') : src.ok ? '#3ddc84' : '#ff4d4d');
        R(px, y + 9, 5, 5, color); R(px + 1, y + 10, 3, 1, '#ffffff66');           // the plug in its port
        R(px + 1.5, y + h, 2, 104 - (y + h), color);                                 // down to the duct
        // an antenna with requests waiting for you: an amber light blinks over its port
        if (src.waiting > 0 && Math.floor(now / 400) % 2) { R(px, y - 6, 5, 4, '#ffb703'); R(px + 1, y - 5, 3, 2, '#fff3c4'); }
      } else {
        // hanging loose from the duct, its plug swaying under the empty port
        const sway = Math.sin(now / 700 + i) * 2, tipY = y + h + 18 + (i % 3) * 5;
        ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
        ctx.moveTo(px + 2.5, 104); ctx.quadraticCurveTo(px + 9 + sway, (104 + tipY) / 2 + 6, px + 2.5 + sway, tipY + 6); ctx.stroke();
        R(px + 0.5 + sway, tipY, 4, 6, color); R(px + 1.5 + sway, tipY - 2, 2, 2, '#c9ced6');
      }
    });
  }

  // ---------------------------------------------------------------- the office's wing and its door

  /** A small plate with a label (the door's sign). */
  function drawSignPlate({ x, y, text, bg, fg }) {
    ctx.font = `13px ${FONT}`;
    const s = text(), w = Math.ceil(ctx.measureText(s).width) + 10;
    R(x - w / 2, y - 14, w, 14, bg); R(x - w / 2, y - 14, w, 1, '#ffffff33');
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y - 7);
  }

  /** The back wall left of the glass (the office's wing): paneling, two pictures and the glass door. */
  function drawWingWall(now) {
    R(LEFT, 0, -LEFT, 122, '#2e3550');
    for (let x = LEFT + 12; x < 0; x += 24) R(x, 0, 2, 116, '#333b59');
    R(-1, 0, 3, 116, '#262c42');
    R(LEFT, 116, -LEFT, 6, '#232840');
    R(-150, 34, 44, 34, '#1b1f33'); R(-147, 37, 38, 28, '#e9ecf5'); R(-141, 44, 26, 3, '#2a9d8f'); R(-141, 51, 18, 3, '#ef476f'); R(-141, 58, 22, 3, '#3f73f0');
    R(-84, 30, 52, 40, '#1b1f33'); R(-81, 33, 46, 34, '#3f73f0'); R(-70, 44, 24, 14, '#ffd166'); R(-64, 50, 12, 6, '#ef476f');
    drawEntrance(now);
  }
  /** The office's glass door: it swings open when someone comes in or leaves; the landing behind is dark. */
  function drawEntrance(now) {
    const { x, w } = ENTRANCE, dt = now - (scene.entrance?.doorAt ?? -Infinity);
    const open = dt < 0 ? 0 : dt < 300 ? dt / 300 : dt < 2000 ? 1 : dt < 2300 ? 1 - (dt - 2000) / 300 : 0;
    R(x - 4, 16, w + 8, 106, '#5c636e'); R(x - 4, 16, w + 8, 2, '#868e96');
    R(x, 20, w, 102, '#151a2b'); R(x, 104, w, 18, '#20263a');                    // the landing outside
    const leaf = Math.max(6, Math.round((w - 4) * (1 - 0.8 * open)));
    ctx.fillStyle = 'rgba(170,215,255,.32)'; ctx.fillRect(x + 2, 20, leaf, 102);
    R(x + 2, 20, leaf, 2, '#c9ced6'); R(x + 1 + leaf, 20, 2, 102, '#c9ced6');
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.moveTo(x + 8, 116); ctx.lineTo(x + 16, 116); ctx.lineTo(x + 8 + leaf * 0.6, 26); ctx.lineTo(x + leaf * 0.6, 26); ctx.closePath(); ctx.fill();
    R(x + leaf - 6, 60, 3, 22, '#e9ecf5');                                       // the handle
    drawSignPlate({ x: x + w / 2, y: 14, text: () => t('scene.entrance'), bg: '#1e7f4a', fg: '#e9fff2' });
  }
  // alarm, hanging from the beam (off by default; with the fire it spins and lights up)
  function drawAlarm(now) {
    R(ALARM.x + 3, ALARM.y, 4, 3, '#1b1f33');
    R(ALARM.x, ALARM.y + 3, 10, 8, scene.fire && ['burning', 'fighting'].includes(scene.fire.phase) && Math.floor(now / 150) % 2 ? '#ff3b3b' : '#7a1f2b');
    R(ALARM.x - 1, ALARM.y + 11, 12, 2, '#1b1f33');
  }
  function drawRugs() {
    // the meeting table's rug
    R(SPOT.table.x - 130, SPOT.table.y - 52, 260, 126, '#6d597a');
    R(SPOT.table.x - 122, SPOT.table.y - 44, 244, 110, '#7f6a8c');
    // the living room rug (under the TV and the sofa)
    R(SOFA.x - 96, TV.feet - 10, 192, 600 - TV.feet + 6, '#5b7a8c');
    R(SOFA.x - 90, TV.feet - 4, 180, 600 - TV.feet - 6, '#6a8a9c');
  }

  // The office floor: large white porcelain tiles, with their grout, a light edge on each tile
  // (barely different from its neighbor, like real ones) and the window's reflection.
  function drawTiles() {
    const T = FLOOR_TILE, x1 = CAFE.x;
    for (let y = 126, row = 0; y < H; y += T, row++) {
      for (let x = LEFT, col = 0; x < x1; x += T, col++) {
        const w = Math.min(T, x1 - x), h = Math.min(T, H - y);
        R(x, y, w, h, FLOOR_TONES[(row * 7 + col * 3 + ((row * col) % 5)) % FLOOR_TONES.length]);
        R(x, y, w, 1, '#f9fafb'); R(x, y, 1, h, '#f6f7f9');          // light edge
        R(x + w - 1, y, 1, h, '#cfd5dc'); R(x, y + h - 1, w, 1, '#cbd1d8'); // junta
      }
    }
    // the window's light reflects on the polished floor, stronger near the glass
    const g = ctx.createLinearGradient(0, 126, 0, 300);
    g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(GLASS.x0, 126, GLASS.x1 - GLASS.x0, 174);
    // the strip of office floor between the archive's glass and the café's
    for (let y = ARCHIVE_ROOM.front, row = 0; y < CAFE.top + 14; y += T, row++) {
      for (let x = CAFE.x - 8, col = 0; x < W; x += T, col++) {
        const w = Math.min(T, W - x), h = Math.min(T, CAFE.top + 14 - y);
        R(x, y, w, h, FLOOR_TONES[(row * 5 + col * 3) % FLOOR_TONES.length]);
        R(x + w - 1, y, 1, h, '#cfd5dc'); R(x, y + h - 1, w, 1, '#cbd1d8');
      }
    }
    if (!iso) drawSkirting();
    R(ENTRANCE.x + 8, 127, ENTRANCE.w - 16, 12, '#6c4f3a'); R(ENTRANCE.x + 10, 129, ENTRANCE.w - 20, 8, '#7d5c45'); // the doormat
  }
  function drawSkirting() { R(LEFT, 122, CAFE.x - LEFT, 4, '#9aa3ae'); R(LEFT, 125, CAFE.x - LEFT, 1, '#7d8692'); } // skirting board

  // The glass wall: the landscape (sky.js) with its glass on top, between the ceiling beam and the skirting.
  // skyOnly: the top-down view already looks at the city from above, so its glass shows only the sky.
  function drawGlass(now, light, skyOnly = false) {
    drawOutdoor(outdoor({ date: scene.date, weather: scene.weather, light, now, x0: GLASS.x0, x1: GLASS.x1, top: GLASS.top, bottom: GLASS.bottom, skyOnly }));
    R(GLASS.x0, 0, GLASS.x1 - GLASS.x0, GLASS.top, '#262c42');               // ceiling beam
    R(GLASS.x0, GLASS.top - 1, GLASS.x1 - GLASS.x0, 1, '#1b1f33');
    R(GLASS.x0, GLASS.bottom, GLASS.x1 - GLASS.x0, 116 - GLASS.bottom, '#3a4158'); // window sill
    R(GLASS.x0, GLASS.bottom, GLASS.x1 - GLASS.x0, 1, '#59627c');
  }

  function drawOutdoor({ shapes }) {
    for (const [x, y, w, h, c, a] of shapes) {
      ctx.globalAlpha = a; ctx.fillStyle = colorHex(c);
      ctx.fillRect(Math.round(x), Math.round(y), w, h);
    }
    ctx.globalAlpha = 1;
  }

  // The archive (where the café was): bookcases full of binders against the back wall, a carpet, two filing
  // cabinets and a reading table with its lamp. A low glass wall closes it on the office's side.
  function drawArchiveRoom(now) {
    drawArchiveWall(now);
    drawArchiveFloor();
    const x0 = ARCHIVE_ROOM.x;
    ctx.fillStyle = 'rgba(180,220,255,.22)'; ctx.fillRect(x0 - 8, 122, 8, ARCHIVE_ROOM.front - 122); // the glass wall
    R(x0 - 8, 122, 2, ARCHIVE_ROOM.front - 122, '#8d99ae'); R(x0 - 2, 122, 2, ARCHIVE_ROOM.front - 122, '#5c636e');
    drawArchiveFurniture(now);
    // its front: a low glass wall on a wooden sill, the office's floor in front of it
    const fy = ARCHIVE_ROOM.front;
    ctx.fillStyle = 'rgba(180,220,255,.22)'; ctx.fillRect(x0 - 8, fy - 26, W - x0 + 8, 26);
    R(x0 - 8, fy - 26, W - x0 + 8, 2, '#5c636e');
    for (let x = x0 + 30; x < W - 6; x += 44) R(x, fy - 26, 2, 26, '#8d99ae');
    R(x0 - 8, fy - 2, W - x0 + 8, 4, '#5d3b20');
    if (hovering('archive')) { ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.strokeRect(x0 - 7, 2, W - x0 + 5, ARCHIVE_ROOM.front - 4); }
  }
  const BINDERS = ['#3f73f0', '#ef476f', '#ffd166', '#06d6a0', '#8e7dbe', '#ff7a45', '#e9ecf5', '#118ab2'];
  function drawArchiveWall() {
    const x0 = ARCHIVE_ROOM.x;
    R(x0, 0, W - x0, 122, '#3b2f2a');
    for (let x = x0 + 8; x < W; x += 20) R(x, 0, 1, 116, '#33281f');
    R(x0, 0, 3, 122, '#2a201a'); R(x0, 116, W - x0, 6, '#2a201a');
    ARCHIVE_ROOM.shelves.forEach((sh, k) => {
      R(sh.x, 16, sh.w, 106, '#5d3b20'); R(sh.x + 3, 19, sh.w - 6, 100, '#2a1f18');
      for (let row = 0; row < 4; row++) {
        const by = 22 + row * 25;
        R(sh.x + 3, by + 20, sh.w - 6, 3, '#7a4b2a');
        for (let bx = sh.x + 5, n = 0; bx < sh.x + sh.w - 7; bx += 6, n++) {
          if ((n * 7 + row * 3 + k) % 9 === 4) continue; // a gap: one taken out
          const hgt = 14 + ((n * 5 + row + k) % 4) * 2;
          R(bx, by + 20 - hgt, 5, hgt, BINDERS[(n + row * 3 + k * 2) % BINDERS.length]); R(bx + 1, by + 23 - hgt, 3, 2, '#ffffff55');
        }
      }
    });
    // its sign, a brass plate on top
    ctx.font = `15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const label = t('scene.archive'), lw = Math.ceil(ctx.measureText(label).width) + 12, cx = (x0 + W) / 2;
    R(cx - lw / 2, 2, lw, 12, '#c9a227'); R(cx - lw / 2, 2, lw, 1, '#f0d97a');
    ctx.fillStyle = '#2a201a'; ctx.fillText(label, cx, 8);
  }
  function drawArchiveFloor() {
    const x0 = ARCHIVE_ROOM.x, y1 = ARCHIVE_ROOM.front;
    R(x0, 122, W - x0, y1 - 122, '#2f4a43');
    for (let y = 130; y < y1; y += 12) R(x0, y, W - x0, 1, '#2a433c');
    for (let x = x0 + 6; x < W; x += 12) R(x, 122, 1, y1 - 122, '#34514a');
    R(x0, 122, W - x0, 4, '#1f322d');
  }
  function drawArchiveFurniture(now) {
    for (const c of ARCHIVE_ROOM.cabinets) drawCabinet(c.x, c.y);
    drawReadingTable(now);
  }
  // a filing cabinet: four drawers with their labels and handles
  function drawCabinet(x, y) {
    R(x - 15, y - 48, 30, 48, '#5c636e'); R(x - 15, y - 48, 30, 3, '#868e96');
    for (let k = 0; k < 4; k++) { const dy = y - 44 + k * 11; R(x - 12, dy, 24, 9, '#6c757d'); R(x - 4, dy + 2, 8, 2, '#e9ecf5'); R(x - 3, dy + 6, 6, 1, '#2b2d42'); }
  }
  // the reading table: a lamp, an open binder and a pile of papers
  function drawReadingTable(now) {
    const { x, y } = ARCHIVE_ROOM.table;
    ctx.fillStyle = '#00000030'; ctx.beginPath(); ctx.ellipse(x, y + 4, 50, 6, 0, 0, Math.PI * 2); ctx.fill();
    for (const lx of [x - 44, x + 41]) R(lx, y - 10, 3, 14, '#3d2618');
    R(x - 48, y - 22, 96, 12, '#7a4b2a'); R(x - 48, y - 22, 96, 2, '#a8703f');
    R(x - 30, y - 30, 26, 8, '#f8f9fa'); R(x - 17, y - 30, 1, 8, '#ced4da'); R(x - 28, y - 28, 8, 1, '#8d99ae'); R(x - 14, y - 27, 8, 1, '#8d99ae');
    R(x + 6, y - 28, 16, 6, '#f1faee'); R(x + 7, y - 31, 15, 3, '#e9ecf5');
    R(x + 30, y - 46, 2, 24, '#2b2d42'); R(x + 24, y - 50, 14, 6, '#ffd166'); R(x + 26, y - 44, 10, 2, '#fff3cc');
  }

  // The café (where the dining room was): its glass wall against the archive, with the neon sign, the fridge,
  // the counter with the espresso machine, the tiled floor and the long table where they have lunch.
  function drawCafeRoom(now) {
    drawCafeFloor();
    drawCafeWall(now);
    drawFridge();
    drawCounter();
    drawCounterTop(now);
    drawPartitions();
  }
  // The café's back wall: glass over a wooden base (no door: you come in from the office's side), with the neon.
  function drawCafeWall(now) {
    const top = CAFE.top, a = CAFE.x, b = W;
    ctx.fillStyle = 'rgba(180,220,255,.22)'; ctx.fillRect(a, top - 32, b - a, 32);
    R(a, top - 32, b - a, 2, '#5c636e');
    for (let x = a + 40; x < b - 6; x += 40) R(x, top - 32, 2, 32, '#8d99ae');
    R(a, top, b - a, 3, '#efe6d2'); R(a, top + 3, b - a, 11, '#8c5a33');
    for (let x = a + 6; x < b; x += 10) R(x, top + 4, 1, 9, '#7a4b2a');
    R(a, top + 13, b - a, 1, '#5d3b20');
    // the neon: a cup and CAFÉ (the glow goes in the lighting pass)
    const flick = Math.sin(now / 900) > 0.97 ? 0.45 : 1;
    ctx.globalAlpha = flick;
    ctx.strokeStyle = '#7ff7ff'; ctx.lineWidth = 2;
    const nx = CAFE.x + 24, ny = top - 22;
    ctx.strokeRect(nx, ny, 10, 10); ctx.beginPath(); ctx.arc(nx + 12, ny + 5, 3, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    ctx.font = `22px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffd1e8';
    ctx.fillText(t('scene.cafe'), nx + 22, ny + 5);
    ctx.globalAlpha = 1;
  }

  // drinks fridge
  function drawFridge() {
    const f = CAFE.fridge;
    R(f.x - 2, f.y - 2, f.w + 4, f.h + 2, '#1b1f33'); R(f.x, f.y, f.w, f.h, '#dfe4ea');
    R(f.x + 3, f.y + 4, f.w - 6, f.h - 18, '#203747');
    for (let i = 0; i < 4; i++) {
      const sy = f.y + 8 + i * 18;
      R(f.x + 3, sy + 12, f.w - 6, 1, '#8fb4c9');
      ['#ef476f', '#ffd166', '#06d6a0', '#ff9f1c'].forEach((c, j) => { if ((i + j) % 4 !== 3) R(f.x + 5 + j * 5, sy + 2, 3, 10, c); });
    }
    R(f.x + f.w - 6, f.y + 30, 2, 16, '#8d99ae');
    R(f.x + 6, f.y + f.h - 10, f.w - 12, 4, '#7ad7f0');
  }

  // the counter
  function drawCounter() {
    const c = CAFE.counter;
    R(c.x, c.top, c.w, 9, '#ece7df');
    R(c.x + 10, c.top + 3, 30, 1, '#d6cfc3'); R(c.x + 70, c.top + 5, 40, 1, '#d6cfc3');
    R(c.x, c.top + 9, c.w, 23, '#5b3a26');
    for (let x = c.x + 4; x < c.x + c.w; x += 6) R(x, c.top + 10, 1, 19, '#4a2f1f');
    R(c.x, c.top + 29, c.w, 3, '#2b2d42');
  }

  // what is on the counter: the display case, the glasses, the espresso machine and the till
  function drawCounterTop(now) {
    const c = CAFE.counter;
    // (drawn where it was against the back wall, moved down to the counter's place)
    ctx.save(); ctx.translate(0, c.top - 116);
    // display case with cakes
    R(820, 113, 34, 3, '#c9ccd6');
    R(826, 104, 10, 9, '#f4a3c4'); R(826, 104, 10, 3, '#fff3f8'); R(840, 106, 9, 7, '#7a4b2a'); R(840, 106, 9, 2, '#f4f1de');
    ctx.strokeStyle = 'rgba(220,240,255,.75)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(837, 113, 16, Math.PI, 0); ctx.stroke();
    // vasos
    R(860, 104, 8, 12, '#f4f1de'); R(860, 108, 8, 3, '#2a9d8f'); R(870, 106, 8, 10, '#f4f1de'); R(870, 109, 8, 3, '#ef476f');
    // espresso machine
    const e = CAFE.espresso.x;
    R(e, 80, 42, 6, '#8d99ae'); R(e + 2, 78, 10, 2, '#e9ecf5'); R(e + 16, 78, 10, 2, '#e9ecf5');
    R(e, 86, 42, 26, '#c0c7d1'); R(e, 86, 42, 2, '#e9ecf5'); R(e + 40, 86, 2, 26, '#8d99ae');
    R(e + 4, 90, 34, 6, '#2b2d42'); R(e + 7, 92, 2, 2, '#3ddc84'); R(e + 12, 92, 2, 2, Math.floor(now / 700) % 2 ? '#ff4d4d' : '#7a1f2b');
    R(e + 8, 100, 8, 4, '#2b2d42'); R(e + 26, 100, 8, 4, '#2b2d42'); R(e + 10, 104, 4, 2, '#2b2d42'); R(e + 28, 104, 4, 2, '#2b2d42');
    R(e + 2, 112, 38, 4, '#5c636e');
    // steam when someone is ordering
    const ordering = Object.values(scene.team).some((a) => !a.walking && Math.abs(a.y - (c.top + 46)) < 4 && a.x > c.x && a.x < c.x + c.w);
    if (ordering) for (let i = 0; i < 3; i++) {
      const k = ((now / 1400 + i / 3) % 1);
      ctx.fillStyle = `rgba(255,255,255,${0.45 * (1 - k)})`;
      blob(e + 14 + Math.sin(now / 300 + i) * 4, 76 - k * 26, 3 + k * 4);
    }
    // the till's tablet
    R(936, 104, 14, 12, '#1b1f33'); R(938, 106, 10, 7, '#7ad7f0');
    ctx.restore();
  }

  // planters that separate the café
  function drawPartitions() {
    const x0 = CAFE.x;
    for (const [y0, y1] of PARTITION) {
      R(x0 - 13, y0, 14, y1 - y0, '#3d405b'); R(x0 - 13, y0, 14, 3, '#4a4e69'); R(x0 - 11, y0 + 3, 10, y1 - y0 - 6, '#5a3e2b');
      for (let y = y0 + 4; y < y1 - 6; y += 12) { R(x0 - 15, y - 6, 8, 10, '#2a9d8f'); R(x0 - 8, y - 9, 8, 12, '#3fb68b'); }
    }
  }

  // The café's floor, below the strip of office in front of the archive: tiles, a rug under the long table and, hanging, its lamps.
  function drawCafeFloor(lamps = true) {
    const y0 = CAFE.top + 14;
    for (let y = y0, row = 0; y < H; y += 16, row++) {
      for (let x = CAFE.x, col = 0; x < W; x += 16, col++) R(x, y, Math.min(16, W - x), Math.min(16, H - y), (row + col) % 2 ? '#e2d3b4' : '#d3bf98');
    }
    for (let y = y0; y < H; y += 16) R(CAFE.x, y, W - CAFE.x, 1, '#c4ae86');
    for (let x = CAFE.x; x < W; x += 16) R(x, y0, 1, H - y0, '#c4ae86');
    // rug under the table
    const { x, y, w } = CAFE.table;
    R(x - w / 2 - 14, y - 40, w + 28, 112, '#7a3b2e'); R(x - w / 2 - 10, y - 36, w + 20, 104, '#93493a');
    for (let k = 0; k < 2; k++) R(x - w / 2 - 6, y - 32 + k * 94, w + 12, 2, '#c9824f');
    // pendant lamps (at night they light the table)
    if (lamps) for (const lx of [x - 34, x + 34]) {
      R(lx, y0, 1, y - 74 - y0, '#2b2d42');
      R(lx - 9, y - 74, 19, 3, '#2b2d42'); R(lx - 12, y - 71, 25, 6, '#3d405b'); R(lx - 4, y - 65, 9, 2, '#ffe8a3');
    }
  }

  // The café's long table: back chairs (with whoever sits on them, facing us), the top with
  // its tablecloth and what they eat; the front chairs are drawn later, covering whoever sits there.
  function drawCafeBackChairs() { CAFE_SEATS.back.forEach((s, i) => drawCafeBackChair(s, i)); }
  function drawCafeBackChair(s, i) {
    R(s.x - 11, s.y - 36, 22, 24, '#1b1f33');
    R(s.x - 9, s.y - 34, 18, 20, ['#ffd166', '#06d6a0', '#ef476f', '#118ab2'][i % 4]);
    R(s.x - 9, s.y - 34, 18, 3, '#ffffff55');
  }
  function drawCafeTable() {
    const { x, y, w } = CAFE.table;
    ctx.fillStyle = '#00000025'; ctx.beginPath(); ctx.ellipse(x, y + 40, w / 2 + 4, 6, 0, 0, Math.PI * 2); ctx.fill();
    for (const lx of [x - w / 2 + 8, x + w / 2 - 11]) R(lx, y + 18, 3, 22, '#5d3b20');
    R(x - w / 2, y - 14, w, 28, '#f4f1ea'); R(x - w / 2, y - 14, w, 1, '#ffffff');
    for (let k = x - w / 2 + 10; k < x + w / 2; k += 20) R(k, y - 13, 1, 27, '#e7e0d2');
    R(x - w / 2, y + 14, w, 6, '#e1d9c9');
    for (let k = x - w / 2; k < x + w / 2; k += 10) R(k + 3, y + 20, 4, 2, '#e1d9c9'); // the tablecloth's edge
    drawCafeTableTop();
  }
  function drawCafeTableTop() {
    const { x, y } = CAFE.table;
    // water jug, bread and a vase
    R(x - 4, y - 8, 7, 10, '#bfe3f2'); R(x - 3, y - 6, 5, 6, '#e6f6fc');
    R(x + 18, y - 4, 12, 6, '#d08c45'); R(x + 19, y - 5, 10, 2, '#e9b872');
    R(x - 26, y - 10, 4, 8, '#7ad7f0'); R(x - 27, y - 15, 6, 5, '#ef476f');
    // what the ones at the back eat (the ones at the front show their backs)
    ctx.font = `13px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const a of Object.values(scene.team)) {
      if (!a.perch || !a.food || a.cafeSeat?.row !== 'back') continue;
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(a.x, y - 4, 9, 3.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(a.food, a.x, y - 7);
    }
  }
  function drawCafeFrontChair(s) {
    R(s.x - 12, s.y - 24, 24, 4, '#5d3b20'); R(s.x - 11, s.y - 20, 22, 18, '#8c5a33');
    R(s.x - 8, s.y - 17, 16, 2, '#a8703f'); R(s.x - 8, s.y - 11, 16, 2, '#a8703f');
    R(s.x - 11, s.y - 2, 3, 16, '#5d3b20'); R(s.x + 8, s.y - 2, 3, 16, '#5d3b20');
  }

  // The whiteboard on its easel, with the red-dot digital clock on top.
  function drawBoard(now) {
    const { x, y, w, h } = BOARD;
    const wood = '#8c5a33', woodDark = '#5d3b20';
    // the legs: the back one peeks out below; the two front ones, at the sides of the board and spread
    // down to the floor; on top, the crossbar with the clock
    stick(x + w / 2, y + h, x + w / 2 + 4, EASEL.feet - 6, 4, woodDark);
    const [[lt, lf], [rt, rf]] = EASEL.legs;
    R(lt - 3, EASEL.top + 4, rt - lt + 6, 4, wood); R(lt - 3, EASEL.top + 8, rt - lt + 6, 1, woodDark);
    for (const [top, foot] of EASEL.legs) { stick(top, EASEL.top, foot, EASEL.feet - 2, 5, wood); R(foot - 4, EASEL.feet - 1, 8, 3, woodDark); }
    R(lt - 1, EASEL.top - 2, 3, 3, woodDark); R(rt - 1, EASEL.top - 2, 3, 3, woodDark);
    drawClock(now);
    // the board
    R(x - 4, y - 4, w + 8, h + 8, hovering('whiteboard') ? '#ffd166' : '#8d99ae');
    R(x, y, w, h, '#f8f9fa');
    ctx.font = `15px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = '#2b2d42';
    const board = scene.board;
    ctx.fillText(fit(board.title ? t('scene.taskTitle', { title: board.title }) : t('scene.noTask'), w - 12), x + 6, y + 3);
    const cols = [[t('scene.todo'), 'pending', '#ffe08a'], [t('scene.doing'), 'in_progress', '#9ad1ff'], [t('scene.done'), 'completed', '#a8e6a1']];
    const cw = (w - 16) / 3;
    cols.forEach(([label, status, color], i) => {
      const cx = x + 6 + i * (cw + 2);
      R(cx, y + 20, cw, 1, '#adb5bd');
      ctx.fillStyle = '#6c757d'; ctx.font = `13px ${FONT}`; ctx.fillText(label, cx + 2, y + 22);
      const items = board.todos.filter((t) => t.status === status);
      items.slice(0, 3).forEach((todo, j) => {
        const sy = y + 36 + j * 17;
        R(cx + 1, sy + 1, cw - 4, 15, '#00000022');
        R(cx, sy, cw - 4, 15, color);
        ctx.fillStyle = '#2b2d42'; ctx.font = `13px ${FONT}`;
        ctx.fillText(fit(todo.content, cw - 10), cx + 3, sy + 1);
      });
      if (items.length > 3) { ctx.fillStyle = '#6c757d'; ctx.fillText(`+${items.length - 3}`, cx + cw - 22, y + 22); }
    });
    if (hovering('whiteboard')) {
      ctx.font = `14px ${FONT}`;
      const tip = t(board.todos.length ? 'scene.boardTipTickets' : 'scene.boardTip');
      const tw = ctx.measureText(tip).width + 12;
      R(x + w - tw - 4, y + h - 20, tw, 16, '#2b2d42');
      ctx.fillStyle = '#ffd166'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(tip, x + w - tw + 2, y + h - 12);
    }
    if (board.todos.length) {
      const done = board.todos.filter((t) => t.status === 'completed').length;
      R(x, y + h - 4, w, 4, '#dee2e6');
      R(x, y + h - 4, (w * done) / board.todos.length, 4, '#2a9d8f');
    }
    // the marker tray, from leg to leg
    const ly = y + h + 4, tl = lt + ((lf - lt) * (ly - EASEL.top)) / (EASEL.feet - EASEL.top), tr = rt + ((rf - rt) * (ly - EASEL.top)) / (EASEL.feet - EASEL.top);
    R(tl, ly, tr - tl, 4, wood); R(tl, ly + 4, tr - tl, 1, woodDark);
    R(x + 18, y + h + 1, 12, 3, '#e63946'); R(x + 34, y + h + 1, 12, 3, '#3f73f0'); R(x + 50, y + h + 1, 12, 3, '#2a9d8f');
    R(x + w - 44, y + h, 18, 4, '#2b2d42'); R(x + w - 44, y + h, 18, 1, '#8d99ae');
  }

  // The clock: a matrix of red dots (5×7 per digit); the colon blinks every second.
  const DOTS = {
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    ':': ['0', '0', '1', '0', '1', '0', '0'],
  };
  function drawClock() {
    const { x, y, w, h } = CLOCK;
    R(x - 2, y - 2, w + 4, h + 4, '#0b0c14');
    R(x, y, w, h, '#160a0c');
    const d = scene.date;
    const pad = (n) => String(n).padStart(2, '0');
    const chars = [...`${pad(d.getHours())}:${pad(d.getMinutes())}`];
    const pitch = 3, cols = chars.reduce((n, c) => n + DOTS[c][0].length + 1, -1);
    let ox = x + Math.round((w - cols * pitch) / 2);
    const oy = y + Math.round((h - 7 * pitch) / 2) + 1;
    const blink = d.getMilliseconds() < 500;
    for (const c of chars) {
      const g = DOTS[c];
      g.forEach((row, ry) => [...row].forEach((bit, rx) => {
        const on = bit === '1' && (c !== ':' || blink);
        R(ox + rx * pitch, oy + ry * pitch, 2, 2, on ? '#ff3b30' : '#3a1013');
      }));
      ox += (g[0].length + 1) * pitch;
    }
  }

  function fit(text, maxW) {
    text = String(text ?? '');
    if (ctx.measureText(text).width <= maxW) return text;
    while (text.length > 1 && ctx.measureText(text + '…').width > maxW) text = text.slice(0, -1);
    return text + '…';
  }

  /** What someone's agent is about, as an icon: its pixel drawing if it has one, else the emoji. */
  function drawAgentIcon(icon, x, y, size = 16, color = '#f1f3fa') {
    const px = iconOf(icon);
    if (px) return drawIcon(ctx, px, x, y, size, color);
    ctx.save();
    ctx.font = `${Math.max(8, Math.round(size))}px ${EMOJI}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
    ctx.fillText(icon, x + size / 2, y + size / 2 + 1);
    ctx.restore();
    return false;
  }

  /** A small emblem over the head (and the name when walking), edged in their shirt's color. */
  function drawAgentEmblem(icon, x, y, seated, cc, now) {
    const is = 16, bob = Math.round(Math.sin(now / 500 + x) * 1);
    const bx = Math.round(x - is / 2), by = Math.round(y - tall() - (seated ? 4 : fpx(16) + 4) - is + bob);
    const edge = cc.shirt || '#8d99ae';
    R(bx - 2, by - 2, is + 4, is + 4, '#161a2bee');
    R(bx - 2, by - 2, is + 4, 1, edge); R(bx - 2, by + is + 1, is + 4, 1, edge);
    R(bx - 2, by - 2, 1, is + 4, edge); R(bx + is + 1, by - 2, 1, is + 4, edge);
    drawAgentIcon(icon, bx, by, is, '#f1f3fa');
  }

  function drawPerson(a, now) {
    if (a.hidden) return;
    const c = a.cfg;
    let x = a.x, y = feetY(a);
    const walking = a.walking;
    if (now < a.jumpUntil) y -= Math.abs(Math.sin(now / 120)) * 12;
    if (now < a.shakeUntil) x += Math.sin(now / 25) * 3;
    if (a.dance && !walking) x += Math.sin(now / 55) * 2; // waiting for the bathroom
    const px = (gx, gy, gw, gh, col) => R(x + gx * P, y + gy * P, gw * P, gh * P, col);
    const g = gait(a);
    const fem = c.sex === 'f';

    // the body: in pixel art, or (the anime theme, public/anime.js) drawn with vector strokes
    if (theme === 'anime') {
      drawAnime(ctx, a, now, { x, y });
      if (a.back) return;
    } else {
      // sombra
      if (!sitting(a)) { ctx.fillStyle = '#00000030'; ctx.beginPath(); ctx.ellipse(x, y, 14, 4, 0, 0, Math.PI * 2); ctx.fill(); }
      // legs: the thigh stays under the hip and the shin steps (forward, back, in the air), with its shoe
      if (!sitting(a)) {
        const dance = a.dance && !walking && Math.floor(now / 160) % 2;
        const toe = g && a.sideways !== false ? (a.face || 1) : 0;
        [-3, 1].forEach((hip, i) => {
          const reach = g ? g.reach[i] : 0;
          const up = g ? g.lift[i] : a.dance && (i ? !dance : dance) ? 1 : 0;
          px(hip, -6, 2, 3, c.pants);
          px(hip + reach, -3 - up, 2, 2, c.pants);
          if (reach && !up) px(hip + reach / 2, -4, 2, 1, c.pants); // the knee, between thigh and shin
          px(hip + reach + Math.min(0, toe), -1 - up, toe ? 3 : 2, 1, '#222');
        });
        if (g?.bob) y -= 2; // while passing, the body rises a little
      }
      // torso
      px(-4, -13, 8, 7, c.shirt);
      px(-4, -7, 8, 1, '#00000030');
      // brazos
      const working = a.seated && a.state === 'working';
      const typing = working && Math.floor(now / 140) % 2;
      const typing2 = working && !typing;
      const eating = a.perch && a.food && Math.floor(now / 600) % 3 === 0;
      const swing = g ? g.swing : 0;
      if (a.handUp) { px(-6, -19, 2, 7, c.shirt); px(-6, -20, 2, 2, c.skin); }
      else px(-6, -13 + (typing ? 1 : 0) - swing, 2, 6, c.shirt), px(-6, -7 + (typing ? 1 : 0) - swing, 2, 1, c.skin);
      if (eating) { px(4, -15, 2, 5, c.shirt); px(4, -16, 2, 1, c.skin); }
      else { px(4, -13 + (typing2 ? 1 : 0) + swing, 2, 6, c.shirt); px(4, -7 + (typing2 ? 1 : 0) + swing, 2, 1, c.skin); }
      if (a.carry === 'ext') {
        px(5, -12, 3, 8, '#d62828'); px(5, -13, 3, 1, '#2b2d42'); px(6, -12, 1, 6, '#ff6b6b');
        px(8, -13, 2, 1, '#2b2d42'); px(9, -12, 1, 2, '#2b2d42');
      } else if (a.carry) { px(5, -10, 4, 5, '#fff'); px(6, -9, 2, 1, '#adb5bd'); px(6, -7, 2, 1, '#adb5bd'); }
      // head (from behind, on the sofa: only the hair)
      if (a.back) {
        px(-3, -21, 6, 7, c.hair); px(-4, -20, 1, 4, c.hair); px(3, -20, 1, 4, c.hair);
        if (c.long) px(-4, -16, 8, 3, c.hair); else px(-2, -14, 4, 1, c.skin);
        return;
      }
      px(-1, -14, 2, 1, c.skin);
      px(-3, -20, 6, 6, c.skin);
      px(-3, -21, 6, 2, c.hair); px(-4, -20, 1, 3, c.hair); px(3, -20, 1, 3, c.hair);
      if (c.long) { px(-4, -18, 1, 5, c.hair); px(3, -18, 1, 5, c.hair); }
      if (c.beard) px(-3, -15, 6, 1, c.hair);
      const blink = Math.floor(now / 100) % 40 === 0;
      const look = walking ? (a.face || 1) : 0;
      if (c.glasses) px(-3, -18, 6, 1, '#cfe8ff');
      if (!blink) { px(-2 + (look > 0 ? 1 : 0), -18, 1, 1, '#1a1a1a'); px(1 + (look > 0 ? 1 : 0) - (look < 0 ? 1 : 0), -18, 1, 1, '#1a1a1a'); }
      if (c.glasses) px(-3, -19, 6, 1, '#2b2b2b');
      if (!blink && !c.glasses) {
        // the face's sex: her lashes at the outer corners; his brows over the eyes
        if (fem) { px(-3 + (look > 0 ? 1 : 0), -19, 1, 1, '#1a1a1a'); px(2 + (look > 0 ? 1 : 0) - (look < 0 ? 1 : 0), -19, 1, 1, '#1a1a1a'); }
        else { px(-2 + (look > 0 ? 1 : 0), -19, 1, 1, shade(c.hair)); px(1 + (look > 0 ? 1 : 0) - (look < 0 ? 1 : 0), -19, 1, 1, shade(c.hair)); }
      }
      if (a.state === 'done' || now < a.jumpUntil || eating) px(-1, -16, 2, 1, '#7a2e2e');
      else if (a.state === 'blocked' || a.state === 'alarm' || a.dance) px(-1, -16, 2, 1, '#333');
      else if (fem) px(-1, -16, 2, 1, '#c45a6a');

    }

    // the agent's emblem, above the head (and above the name when walking)
    if (c.icon) drawAgentEmblem(c.icon, x, y, sitting(a), c, now);
    // name if walking, status icon
    if (!sitting(a)) {
      ctx.font = `${fpx(14)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#00000080'; ctx.fillText(c.name, x + 1, y - tall() - 1);
      ctx.fillStyle = '#fff'; ctx.fillText(c.name, x, y - tall() - 2);
    }
    const icon = STATUS_ICON[a.state] || (a.subagents ? '🤖' : '');
    if (icon) {
      const bob = Math.round(Math.sin(now / 250) * 2), px = iconOf(icon), sz = 18;
      // in pixel art (public/pixel-icons.js); an emoji without a drawing, as it is
      if (px) drawIcon(ctx, px, x + 20 - sz / 2, y - 18 * P + bob - sz, sz);
      else { ctx.font = `${fpx(16)}px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(icon, x + 20, y - 18 * P + bob); }
    }
    // what they eat at their desk
    if (a.seated && a.food) { ctx.font = `13px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(a.food, a.cfg.seat.x - 30, a.cfg.seat.y - 18); }
    // Label of the role "on duty" with its phase (e.g. ▶ RED), to the left of the head.
    const { role: turn, phase: turnPhase } = scene.turn;
    if (turn === a.id && turnPhase) {
      const label = phaseInfo(turnPhase).label;
      ctx.font = `${fpx(15)}px ${FONT}`;
      const lh = Math.max(14, fpx(15)), w = ctx.measureText(label).width + 10 + 9;
      const tx = Math.round(x - 20 - w), ty = Math.round(y - 20 * P - 1 + Math.sin(now / 300) * 1.5);
      R(tx, ty, w, lh, '#1b1f33');
      R(tx + 1, ty + 1, w - 2, lh - 2, PHASE_COLOR[turnPhase] || c.shirt);
      drawIcon(ctx, 'play', tx + 3, ty + Math.round((lh - 6) / 2), 6, '#1b1f33'); // ▶, in pixels
      ctx.fillStyle = '#1b1f33'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(label, tx + 12, ty + lh / 2 + 1);
    }
    if (scene.hover === a.id && scene.selected !== a.id) {
      ctx.strokeStyle = '#ffffff99'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(a.x, feetY(a) + 12, 26, 7, 0, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // The selected one wears its green diamond on top, like in The Sims.
  function drawPlumbob(a, now) {
    if (!a || a.hidden) return;
    const x = a.x + (a.dance ? Math.sin(now / 55) * 2 : 0);
    const y = feetY(a) - tall() - 26 + Math.sin(now / 320) * 3;
    const w = 7 * Math.abs(Math.cos(now / 700)) + 2;
    ctx.save();
    ctx.shadowColor = 'rgba(93,255,138,.55)'; ctx.shadowBlur = 6 * scale;
    ctx.fillStyle = '#3fd16b';
    ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x + w, y); ctx.lineTo(x, y + 12); ctx.lineTo(x - w, y); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#b8ffcb';
    ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x + w * 0.45, y - 2); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawChair(a) {
    const s = a.cfg.seat;
    R(s.x - 16, s.y - 40, 32, 34, '#3a3f58');
    R(s.x - 14, s.y - 38, 28, 30, '#4a5070');
  }

  function drawDesk(a, now) {
    const s = a.cfg.seat;
    // top and front
    R(s.x - 50, s.y - 14, 100, 14, '#a0703f');
    R(s.x - 50, s.y - 2, 100, 26, '#7c5230');
    R(s.x - 50, s.y - 2, 100, 3, '#5d3b20');
    drawNamePlate(a);
    drawDeskProps(a, now);
  }
  // name plate
  function drawNamePlate(a) {
    const s = a.cfg.seat, c = a.cfg, full = `${c.name} · ${c.title}`;
    R(s.x - 38, s.y + 6, 76, 14, '#1b1f33');
    ctx.font = `${fpx(14)}px ${FONT}`; ctx.textBaseline = 'middle';
    if (c.icon) {
      const is = 11, gap = 2, label = fit(full, 70 - is - gap), tw = ctx.measureText(label).width;
      const x0 = Math.round(s.x - (is + gap + tw) / 2);
      drawAgentIcon(c.icon, x0, s.y + 8, is, c.shirt);
      ctx.font = `${fpx(14)}px ${FONT}`; ctx.fillStyle = c.shirt; ctx.textAlign = 'left';
      ctx.fillText(label, x0 + is + gap, s.y + 13);
    } else {
      // the PO is you (the user): the plate says so
      ctx.textAlign = 'center'; ctx.fillStyle = c.shirt;
      ctx.fillText(fit(full, 72), s.x, s.y + 13);
    }
  }
  /**
   * A screen: off, or on with code (typed line by line and scrolling while they work; still, with
   * the cursor blinking, while they think or are away with a task going on).
   */
  function drawScreen(id, sx, sy, sw, sh, mode, accent, now) {
    R(sx - 2, sy - 2, sw + 4, sh + 4, '#20232f');
    R(sx, sy, sw, sh, mode === 'off' ? '#1d2433' : '#0d1b2a');
    if (mode === 'off') return;
    const colors = ['#06d6a0', '#ffd166', '#9ad1ff', accent];
    const rows = Math.max(1, Math.floor((sh - 2) / 4)), cols = Math.max(3, Math.floor((sw - 3) / 2));
    const { rows: lines, cursor, blink } = screenLines(id, now, rows, cols, mode);
    ctx.save();
    if (mode === 'on') ctx.globalAlpha *= 0.55;
    lines.forEach((segs, r) => { for (const s of segs) R(sx + 2 + s.x * 2, sy + 2 + r * 4, s.w * 2, 2, colors[s.c]); });
    if (blink || mode === 'type') R(sx + 2 + (cursor.x + 1) * 2, sy + 1 + cursor.y * 4, 2, 3, '#e8e9f1');
    ctx.restore();
    R(sx, sy, sw, 1, '#ffffff14'); // the glass's shine
  }
  // what is on the desk: the screens and each role's things, the keyboard and the folders
  function drawDeskProps(a, now) {
    const s = a.cfg.seat, c = a.cfg;
    const busy = a.state === 'working' || a.state === 'thinking' || a.state === 'red';
    const mode = screenMode(a, now);
    const screen = (sx, sy, sw, sh) => drawScreen(a.id, sx, sy, sw, sh, mode, a.state === 'red' ? '#ef476f' : c.shirt, now);
    // props per role
    switch (c.prop) {
      case 'dual': screen(s.x + 14, s.y - 44, 22, 18); screen(s.x + 38, s.y - 44, 22, 18); R(s.x + 34, s.y - 24, 4, 10, '#20232f'); break;
      case 'tablet':
        screen(s.x + 22, s.y - 44, 26, 20); R(s.x + 33, s.y - 22, 4, 8, '#20232f');
        R(s.x - 44, s.y - 12, 26, 9, '#333'); R(s.x - 42, s.y - 11, 22, 7, busy ? '#c86bfa' : '#555');
        ['#ef476f', '#ffd166', '#06d6a0', '#118ab2'].forEach((col, i) => R(s.x - 14 + i * 6, s.y - 10, 4, 4, col));
        break;
      case 'terminal': screen(s.x + 20, s.y - 46, 30, 22); R(s.x + 33, s.y - 22, 4, 8, '#20232f'); break;
      case 'chart': {
        R(s.x + 18, s.y - 48, 34, 26, '#20232f'); R(s.x + 20, s.y - 46, 30, 22, '#f8f9fa');
        const k = busy ? Math.floor(now / 300) : 0;
        [8, 14, 10, 18].forEach((hgt, i) => { const hh = (hgt + ((k + i) % 3) * 2) | 0; R(s.x + 23 + i * 7, s.y - 25 - hh, 5, hh, ['#f0a73a', '#118ab2', '#06d6a0', '#ef476f'][i]); });
        R(s.x + 33, s.y - 22, 4, 8, '#20232f');
        break;
      }
      case 'qa': {
        R(s.x + 18, s.y - 48, 34, 26, '#20232f'); R(s.x + 20, s.y - 46, 30, 22, '#f8f9fa');
        const k = Math.floor(now / 400);
        for (let i = 0; i < 4; i++) {
          const fail = a.state === 'red' || (a.state === 'talking' && i === 3);
          const ok = a.state === 'done' || !busy || i < (k % 5);
          R(s.x + 23, s.y - 43 + i * 5, 3, 3, fail ? '#ef476f' : ok ? '#06d6a0' : '#ced4da');
          R(s.x + 28, s.y - 42 + i * 5, 16 - (i % 2) * 5, 1, '#adb5bd');
        }
        R(s.x + 33, s.y - 22, 4, 8, '#20232f');
        ctx.strokeStyle = '#6c757d'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x - 36, s.y - 9, 5, 0, Math.PI * 2); ctx.stroke();
        R(s.x - 32, s.y - 5, 6, 2, '#6c757d');
        break;
      }
      case 'big': screen(s.x + 14, s.y - 50, 40, 28); R(s.x + 32, s.y - 22, 4, 8, '#20232f'); break;
      case 'notes':
        screen(s.x + 22, s.y - 44, 26, 20); R(s.x + 33, s.y - 22, 4, 8, '#20232f');
        ['#ffe08a', '#ff9fb2', '#9ad1ff'].forEach((col, i) => R(s.x - 44 + i * 10, s.y - 12 + (i % 2) * 2, 8, 8, col));
        break;
      case 'phone':
        screen(s.x + 22, s.y - 44, 26, 20); R(s.x + 33, s.y - 22, 4, 8, '#20232f');
        R(s.x - 42, s.y - 12, 14, 8, '#222'); R(s.x - 40, s.y - 15, 10, 4, '#444');
        R(s.x - 22, s.y - 13, 8, 9, '#fff'); R(s.x - 14, s.y - 11, 3, 4, '#fff');
        break;
    }
    R(s.x + 6, s.y - 12, 12, 4, '#2b2d42'); // teclado
    // assigned subagents: folders on the desk
    for (let i = 0; i < Math.min(3, a.subagents); i++) {
      R(s.x - 46 + i * 4, s.y - 30 - i * 3, 18, 13, '#ffb703'); R(s.x - 46 + i * 4, s.y - 32 - i * 3, 8, 3, '#fb8500');
    }
  }

  // ---------------------------------------------------------------- the newcomers (subagents)

  const atDesk = (i) => scene.visitors.find((g) => g.desk === i);
  /** The desks in use: each one is there while its newcomer is (it fades in and out with them). */
  const desksInUse = () => scene.visitors.filter((g) => g.desk >= 0 && g.fade > 0).map((g) => ({ i: g.desk, s: HOT_DESKS[g.desk], alpha: Math.min(1, g.fade * 1.4) }));
  const faded = (alpha, fn) => () => { ctx.save(); ctx.globalAlpha *= alpha; fn(); ctx.restore(); };
  function drawHotChair(i) {
    const s = HOT_DESKS[i];
    R(s.x - 14, s.y - 36, 28, 30, '#3a3f58');
    R(s.x - 12, s.y - 34, 24, 26, '#4a5070');
  }
  /** A hot desk: smaller, lighter wood and a laptop. Its plate says who sits there, or that it is free. */
  function drawHotDesk(i, now) {
    const s = HOT_DESKS[i];
    R(s.x - 36, s.y - 14, 72, 14, '#b48450');
    R(s.x - 36, s.y - 2, 72, 22, '#8a5c34');
    R(s.x - 36, s.y - 2, 72, 3, '#5d3b20');
    drawHotPlate(i);
    drawLaptop(i, now);
  }
  function drawHotPlate(i) {
    const s = HOT_DESKS[i], g = atDesk(i), full = g ? `${g.cfg.name} · ${g.project || g.cfg.title || ''}` : '';
    R(s.x - 33, s.y + 5, 66, 13, '#1b1f33');
    ctx.font = `${fpx(13)}px ${FONT}`; ctx.textBaseline = 'middle';
    if (g?.cfg.icon) {
      const is = 10, gap = 2, label = fit(full, 60 - is - gap), tw = ctx.measureText(label).width;
      const x0 = Math.round(s.x - (is + gap + tw) / 2);
      drawAgentIcon(g.cfg.icon, x0, s.y + 7, is, g.cfg.shirt);
      ctx.font = `${fpx(13)}px ${FONT}`; ctx.fillStyle = g.cfg.shirt; ctx.textAlign = 'left';
      ctx.fillText(label, x0 + is + gap, s.y + 12);
    } else {
      ctx.textAlign = 'center'; ctx.fillStyle = g ? g.cfg.shirt : '#8d99ae';
      // who sits there and for which project (an office can hold several)
      ctx.fillText(fit(full, 62), s.x, s.y + 12);
    }
  }
  function drawLaptop(i, now) {
    const s = HOT_DESKS[i], g = atDesk(i);
    R(s.x + 2, s.y - 34, 28, 19, '#2b2d42');
    drawScreen(g?.id || `hot${i}`, s.x + 4, s.y - 32, 24, 15, screenMode(g, now), g?.cfg.shirt || '#8d99ae', now);
    R(s.x - 2, s.y - 15, 36, 3, '#adb5bd');
    if (g?.subagents) { R(s.x - 30, s.y - 24, 16, 11, '#ffb703'); R(s.x - 30, s.y - 26, 7, 3, '#fb8500'); }
  }
  /** A newcomer: their role's look, translucent and with a soft glow, like a ghost. A visiting
   *  specialist (DevOps, security) is a person: solid, only fading in and out by the elevator. */
  function drawGhost(g, now) {
    if (!g.fade) return;
    ctx.save();
    if (g.specialist) { ctx.globalAlpha = g.fade; drawPerson(g, now); ctx.restore(); return; }
    ctx.globalAlpha = 0.55 * g.fade;
    ctx.shadowColor = 'rgba(170, 215, 255, 0.95)';
    ctx.shadowBlur = 6 * scale;
    drawPerson(g, now);
    ctx.restore();
  }

  function drawProps(now) {
    drawRack(now);
    drawExtinguisher();
    drawMeetingTable();
  }

  // server rack: blinks with the backend; on fire, red; when repaired, it boots row by row
  function drawRack(now) {
    const { x: rx, y: ry } = RACK;
    const f = scene.fire;
    R(rx, ry, 42, 92, '#1b1f33'); R(rx + 2, ry + 2, 38, 88, f && f.phase !== 'done' && f.phase !== 'repair' ? '#3a2324' : '#2b2d42');
    const be = scene.team.backend.state === 'working';
    const booted = f?.phase === 'repair' ? Math.floor((now - f.at) / 900) : 6;
    for (let i = 0; i < 6; i++) {
      R(rx + 5, ry + 6 + i * 14, 32, 10, '#3a3f58');
      for (let j = 0; j < 3; j++) {
        let on, col;
        if (f && ['burning', 'fighting'].includes(f.phase)) { on = (Math.floor(now / 120) + i + j) % 2 === 0; col = '#ff3b3b'; }
        else if (i >= booted) { on = false; col = '#1b1f33'; }
        else { on = be ? Math.random() > 0.4 : (Math.floor(now / 900) + i + j) % 4 === 0; col = j === 2 ? '#ffd166' : '#06d6a0'; }
        R(rx + 8 + j * 5, ry + 9 + i * 14, 3, 3, on ? col : '#1b1f33');
      }
    }
    if (scene.heat > 0.75 && !f) R(rx + 2, ry + 2, 38, 3, '#ff9f1c'); // red-hot
    // each service running in the background lights a unit (cyan, with its own heartbeat)
    const running = scene.services.filter((s) => s.status === 'running');
    running.slice(0, 6).forEach((s, i) => R(rx + 25, ry + 9 + i * 14, 9, 3, (Math.floor(now / 700) + i) % 3 ? '#7ff7ff' : '#2bb7c9'));
    if (hovering('rack')) { ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.strokeRect(rx - 1, ry - 1, 44, 94); }
    if (!iso && scene.services.length) drawServiceTag(rx + 21, ry - 4, running.length);
    drawFire(now);
  }

  /** The tag over the rack: how many services are running (click: which ones, and their logs). */
  function drawServiceTag(x, y, n) {
    const text = `▶ ${n}`;
    ctx.font = `${fpx(16)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = Math.ceil(ctx.measureText(text).width) + 10, h = fpx(14);
    R(x - w / 2 - 1, y - h - 1, w + 2, h + 2, '#0b0c14');
    R(x - w / 2, y - h, w, h, n ? '#0b1d14' : '#22263a');
    ctx.fillStyle = n ? '#7dffb0' : '#9095b0';
    ctx.fillText(text, x, y - h / 2 + 1);
  }

  // the fire extinguisher, next to the rack
  function drawExtinguisher() {
    if (scene.extinguisher === 'floor') {
      const { x, y } = EXTINGUISHER;
      R(x - 5, y - 24, 10, 24, '#d62828'); R(x - 4, y - 22, 2, 18, '#ff6b6b'); R(x - 5, y - 14, 10, 5, '#f4f1de');
      R(x - 3, y - 28, 6, 4, '#2b2d42'); R(x + 3, y - 27, 5, 2, '#2b2d42'); R(x + 6, y - 25, 2, 12, '#2b2d42');
    }
  }

  function drawPlant(x, y) {
    R(x - 10, y - 14, 20, 16, '#b5651d');
    R(x - 14, y - 34, 10, 20, '#2a9d8f'); R(x - 2, y - 42, 10, 28, '#3fb68b'); R(x + 6, y - 30, 10, 16, '#2a9d8f');
  }

  function drawMeetingTable() {
    // meeting table
    ctx.fillStyle = '#5d3b20'; ctx.beginPath(); ctx.ellipse(SPOT.table.x, SPOT.table.y + 4, 84, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8c5a33'; ctx.beginPath(); ctx.ellipse(SPOT.table.x, SPOT.table.y, 84, 24, 0, 0, Math.PI * 2); ctx.fill();
    R(SPOT.table.x - 20, SPOT.table.y - 8, 14, 10, '#fff'); R(SPOT.table.x + 12, SPOT.table.y - 4, 8, 8, '#e07a5f');
  }

  // The sofa, from behind: you see the backrest (and above it, the ones watching TV).
  function drawSofa() {
    const { x, y } = SOFA;
    R(x - 72, y - 8, 12, 36, '#2c5470'); R(x + 60, y - 8, 12, 36, '#2c5470');
    R(x - 72, y - 8, 12, 3, '#3a6a88'); R(x + 60, y - 8, 12, 3, '#3a6a88');
    R(x - 64, y - 2, 128, 30, '#3a6a88');
    R(x - 64, y - 2, 128, 3, '#4f86a6');
    R(x - 22, y + 3, 1, 22, '#2c5470'); R(x + 21, y + 3, 1, 22, '#2c5470');
    R(x - 68, y + 28, 4, 4, '#2b2d42'); R(x + 64, y + 28, 4, 4, '#2b2d42');
  }

  // The TV on its tripod: what is on depends on what is happening (the weather, the team news,
  // football if someone is watching, or breaking news if the server catches fire).
  function drawTV(now) {
    const { x, feet, w, h } = TV;
    const top = feet - 18 - h;
    const dark = '#1b1d27';
    R(x - 3, top + h - 2, 6, 9, dark);
    stick(x, top + h + 6, x - 28, feet, 3, dark);
    stick(x, top + h + 6, x + 28, feet, 3, dark);
    stick(x, top + h + 6, x + 4, feet - 6, 2, '#2b2d3a');
    R(x - w / 2, top, w, h, '#111219');
    R(x - w / 2, top, w, 1, '#3a3d4c');
    R(x - w / 2, top + h - 1, w, 1, '#06070b');
    const sx = x - w / 2 + 3, sy = top + 3, sw = w - 6, sh = h - 9;
    ctx.save();
    ctx.beginPath(); ctx.rect(sx, sy, sw, sh); ctx.clip();
    drawChannel(tvChannel(scene, now), sx, sy, sw, sh, now);
    ctx.globalAlpha = 0.07; ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(sx + sw * 0.55, sy); ctx.lineTo(sx + sw, sy); ctx.lineTo(sx + sw, sy + sh * 0.5); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
    R(x + w / 2 - 7, top + h - 4, 2, 2, '#3ddc84');
  }

  // What is on TV. The measures are meant for a 35 px tall screen: `u` scales them.
  function drawChannel(ch, x, y, w, h, now) {
    const u = h / 35, k = (v) => Math.round(v * u);
    const text = (str, tx, ty, size, color, align = 'left') => {
      ctx.font = `${k(size)}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(str, tx, ty);
    };
    if (ch === 'breaking') {
      R(x, y, w, h, Math.floor(now / 400) % 2 ? '#9d0208' : '#6a040f');
      R(x, y + k(4), w, k(9), '#ffd166');
      text(t('scene.tvBreaking'), x + w / 2, y + k(9), 12, '#6a040f', 'center');
      drawIcon(ctx, 'fire', Math.round(x + k(6)), Math.round(y + k(17)), k(12));
      text(t('scene.tvServer'), x + w / 2 + k(6), y + k(23), 13, '#ffffff', 'center');
      return;
    }
    if (ch === 'sports') {
      R(x, y, w, h, '#2f8f46');
      for (let c = 0; c < w; c += k(12)) R(x + c, y, k(6), h, '#33994b');
      R(x + w / 2, y, 1, h, '#e9f5ec'); ctx.strokeStyle = '#e9f5ec'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x + w / 2 + 0.5, y + h / 2, k(7), 0, Math.PI * 2); ctx.stroke();
      const bx = x + w / 2 + Math.sin(now / 700) * (w / 2 - k(8)), by = y + h / 2 + Math.sin(now / 430) * (h / 2 - k(5));
      R(x + w / 2 - k(14) + Math.sin(now / 600) * k(10), y + k(8) + Math.cos(now / 800) * k(4), k(3), k(4), '#e63946');
      R(x + w / 2 + k(12) + Math.cos(now / 650) * k(10), y + h - k(12) + Math.sin(now / 750) * k(4), k(3), k(4), '#3f73f0');
      R(bx, by, k(2), k(2), '#ffffff');
      R(x + 2, y + 2, k(22), k(9), '#0b0c14cc'); text('1-0', x + 2 + k(11), y + 2 + k(5), 11, '#ffffff', 'center');
      return;
    }
    if (ch === 'news') {
      R(x, y, w, h, '#1d3557');
      R(x, y, w, k(9), '#e63946'); text(t('scene.tvNews'), x + 3, y + k(5), 11, '#ffffff');
      R(x + k(10), y + k(13), k(10), k(8), '#e0ac7e'); R(x + k(9), y + k(12), k(12), k(3), '#2b1b12'); R(x + k(7), y + k(21), k(16), k(6), '#457b9d'); // the presenter
      R(x + k(28), y + k(14), w - k(32), k(2), '#a8dadc'); R(x + k(28), y + k(19), w - k(40), k(2), '#a8dadc55');
      R(x, y + h - k(8), w, k(8), '#e9ecf5');
      const news = scene.board.title ? t('scene.tvLive', { title: scene.board.title }) : (scene.news || t('scene.tvQuiet'));
      ctx.font = `${k(11)}px ${FONT}`;
      const tw = ctx.measureText(news).width;
      text(news, x + w - ((now / 28) % (tw + w)), y + h - k(4), 11, '#1d3557');
      return;
    }
    // the weather (the same one seen through the glass)
    const wth = scene.weather, light = scene.light;
    const bg = light.night > 0.5 ? '#141c40' : { clear: '#4a92d8', partly: '#5a95cc', cloudy: '#6f7a8a', fog: '#8d96a3', drizzle: '#55657a', rain: '#4a5568', snow: '#8fa6bf', storm: '#2d3340' }[wth.kind];
    R(x, y, w, h, bg);
    R(x, y, w, k(9), '#0b0c1499'); text(t('scene.tvWeather'), x + 3, y + k(5), 11, '#ffd166');
    ctx.font = `${k(16)}px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(weatherIcon(wth, light.night), x + k(15), y + k(21));
    text(Number.isFinite(wth.temp) ? `${Math.round(wth.temp)}°` : '--', x + w - k(6), y + k(21), 20, '#ffffff', 'right');
  }




  // Pixel-art flames over the rack: three layers (red, orange, yellow) that flicker.
  function drawFire(now) {
    const f = scene.fire;
    if (!f || f.level <= 0) return;
    const { x: rx, y: ry, w } = RACK;
    const L = f.level;
    const flame = (fx, base, hgt, wd = 5) => {
      if (hgt <= 2) return;
      R(fx, base - hgt, wd, hgt, '#e63946');
      R(fx + 1, base - hgt * 0.72, wd - 2, hgt * 0.72, '#ff9f1c');
      R(fx + 1, base - hgt * 0.38, wd - 2, hgt * 0.38, '#ffd166');
    };
    // the crown over the rack
    for (let i = 0; i < 13; i++) {
      const n = Math.sin(now / 90 + i * 1.7) + Math.sin(now / 53 + i * 0.9);
      flame(rx - 10 + i * 5, ry + 8, L * (34 + 12 * n + (i % 3) * 7) * (1 - Math.abs(i - 6) / 9));
    }
    // tongues coming out of the trays
    for (let row = 0; row < 3; row++) {
      for (let j = 0; j < 3; j++) {
        const n = Math.sin(now / 70 + row * 2.1 + j * 1.3);
        flame(rx + 6 + j * 12, ry + 18 + row * 14, L * (9 + 5 * n) * (row < 2 || L > 0.6 ? 1 : 0), 4);
      }
    }
    // on the sides
    for (const [sx, k] of [[rx - 5, 0], [rx + w + 1, 1]]) flame(sx, ry + 34, L * (20 + 7 * Math.sin(now / 70 + k * 3)), 4);
  }

  // The extinguisher's jet: a cone of foam from the nozzle to the fire.
  function drawSpray(now) {
    const f = scene.fire;
    if (f?.phase !== 'fighting' || f.sprinklers) return;
    const a = scene.team[f.fighter];
    if (a.carry !== 'ext' || a.walking) return;
    const nx = a.x + 27, ny = a.y - 37, tx = RACK.x + RACK.w / 2, ty = RACK.y + 30;
    ctx.globalAlpha = 0.45 + 0.2 * Math.sin(now / 40);
    ctx.fillStyle = '#f4fbff';
    ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(tx - 16, ty - 10); ctx.lineTo(tx + 16, ty + 12); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // What they imagine: a glowing thought cloud (a skull or a pizza).
  const BLOBS = [[-28, 4, 18], [-10, -10, 20], [12, -12, 20], [30, 2, 18], [8, 10, 18], [-14, 12, 16]];
  function drawDream(a, now) {
    const d = a.dream;
    if (!d || now > d.until || a.hidden) return;
    const info = DREAMS[d.kind];
    const x = a.x;
    const head = feetY(a) - tall();
    const k = Math.min(1, (now - d.start) / 350, (d.until - now) / 400); // fades in and out
    if (k <= 0) return;
    const cx = Math.max(LEFT + 52, Math.min(W - 52, x + 62)), cy = Math.max(46, head - 34 + Math.sin(now / 400) * 3);
    const rgb = rgbOf(info.glow);
    // glow: a faint halo that breathes behind the cloud
    const pulse = 0.92 + 0.08 * Math.sin(now / 420);
    ctx.globalCompositeOperation = 'screen';
    glow(cx, cy, 72 * pulse, rgb, 0.2 * k);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = k;
    // little bubbles from the head to the cloud, with a lit edge
    ctx.save();
    ctx.shadowColor = `rgba(${rgb},.5)`; ctx.shadowBlur = 7 * scale;
    ctx.fillStyle = '#2b2d42';
    blob(x + 12, head - 2, 4.5); blob(x + 24, head - 12, 6.5);
    for (const [bx, by, r] of BLOBS) blob(cx + bx, cy + by, r + 2);
    ctx.restore();
    ctx.fillStyle = info.cloud;
    blob(x + 12, head - 2, 3); blob(x + 24, head - 12, 5);
    for (const [bx, by, r] of BLOBS) blob(cx + bx, cy + by, r);
    {
      const U = 4; // a bit bigger than the characters: it is a dream
      const sp = info.sprite;
      const hop = d.kind === 'skull' ? Math.sin(now / 90) * 1.2 : Math.sin(now / 300) * 2;
      const ox = cx - (sp[0].length * U) / 2 + (d.kind === 'skull' ? Math.sin(now / 47) : 0), oy = cy - (sp.length * U) / 2 - hop;
      sp.forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch !== '.') R(ox + rx * U, oy + ry * U, U, U, DREAM_PALETTE[ch]); }));
      if (d.kind === 'skull') { // glowing eyes
        ctx.globalCompositeOperation = 'screen';
        for (const ex of [3.5, 9.5]) glow(ox + ex * U, oy + 4 * U, 6, '160,108,255', 0.45 * k);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalAlpha = 1;
  }

  // What their agent is doing, as small as it gets (✏️ cart.js, 🧪 tests): a pill over their head, edged
  // in their shirt's color. Above the name when they walk; a speech bubble covers it while they talk.
  function drawTag(a, now) {
    const text = a.badge;
    if (!text || (a.ghost && a.fade < 0.5)) return;
    const head = feetY(a) - tall() - (sitting(a) ? 0 : fpx(14)) - 5 + Math.sin(now / 420 + a.x) * 1;
    ctx.font = `${fpx(13)}px ${FONT}, ${EMOJI}`;
    const w = Math.ceil(ctx.measureText(text).width) + 10, h = fpx(13) + 4;
    const bx = Math.round(iso ? a.x - w / 2 : Math.max(LEFT + 2, Math.min(W - w - 2, a.x - w / 2))), by = Math.round(head - h);
    R(bx - 1, by - 1, w + 2, h + 2, a.cfg.shirt || '#8d99ae');
    R(bx, by, w, h, '#161a2bee');
    R(bx + w / 2 - 2, by + h + 1, 4, 2, a.cfg.shirt || '#8d99ae'); // the tip, toward the head
    ctx.fillStyle = '#f1f3fa'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + w / 2, by + h / 2 + 1);
  }

  // ---------------------------------------------------------------- what people say, over their heads
  //
  // The bubbles and the badges of a frame are placed together, on the screen (the SDK's layoutLabels): none
  // covers another, each keeps its place while it can and glides when it must move, and a pixel tail (a
  // dotted leader, when it had to move away) points at who speaks. Same in both views.
  // per floor: id → { dx, dy (its place, for the next frame), sx, sy (where it is drawn: gliding to it) }
  const speech = new Map();
  let labelsAt = 0;
  /** The colors of a bubble by its tone: border, paper. */
  const TONE = { error: ['#e63946', '#ffe5e5'], warn: ['#f4a261', '#fff3e0'] };
  function drawSpeech(now, people = [...Object.values(scene.team), ...scene.visitors], matrixOf = personM, key = 'office') {
    use(ID);
    const items = [], what = new Map();
    const labels = speech.get(key) || speech.set(key, new Map()).get(key);
    for (const a of people) {
      if (a.hidden || a.gone || (a.ghost && a.fade < 0.5)) continue;
      // in the transform the person is drawn with: its scale is the text's (front view 1, top-down smaller)
      const m = matrixOf(a), k = Math.hypot(m[0], m[1]);
      if (a.bubble) {
        const fs = Math.round(fpx(16) * k), lh = Math.round(fpx(15) * k);
        ctx.font = `${fs}px ${FONT}`;
        const lines = wrap(a.bubble.text, fpx(176) * k, 3);
        const w = Math.round(Math.min(fpx(190) * k, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14));
        const h = lines.length * lh + 8;
        const [ax, ay] = apply(m, a.x, feetY(a) - 22 * P - 2);
        items.push({ id: a.id, x: ax, y: ay - 8, w, h, priority: a.bubble.tone ? 3 : 2 });
        what.set(a.id, { a, lines, fs, lh, ax, ay });
      } else if (a.badge && !a.hidden) {
        const fs = Math.round(fpx(13) * k);
        ctx.font = `${fs}px ${FONT}, ${EMOJI}`;
        // its icon in pixel art (public/pixel-icons.js), then its word or two
        const { icon, text } = leadingIcon(a.badge), is = icon ? Math.max(12, Math.round(fs / 12) * 12) : 0;
        const w = Math.ceil(ctx.measureText(text).width) + 10 + (icon ? is + 4 : 0), h = Math.max(fs, is) + 4;
        const [ax, ay] = apply(m, a.x, feetY(a) - tall() - (sitting(a) ? 0 : fpx(14)) - 2);
        items.push({ id: a.id, x: ax, y: ay - 7, w, h, priority: 1 });
        what.set(a.id, { a, tag: true, fs, ax, ay, icon, text, is });
      }
    }
    const dt = Math.min(0.1, Math.max(0, (now - labelsAt) / 1000));
    labelsAt = now;
    // out of what the page covers with its own interface (the waiting banner, the HUD, the dock…): fractions of the canvas
    const avoid = (scene?.covered || []).map((r) => ({ x: r.x * WORLD_W, y: r.y * H, w: r.w * WORLD_W, h: r.h * H }));
    const placed = layoutLabels(items, { bounds: { x0: 3, y0: 3, x1: WORLD_W - 3, y1: H - 3 }, gap: 4, previous: labels, avoid });
    for (const id of [...labels.keys()]) if (!placed.has(id)) labels.delete(id);
    // the badges first: a bubble goes on top
    const order = [...placed].sort(([a], [b]) => (what.get(a).tag ? 0 : 1) - (what.get(b).tag ? 0 : 1));
    for (const [id, p] of order) {
      const was = labels.get(id), glide = was ? Math.min(1, dt * 10) : 1;
      const sx = was ? was.sx + (p.dx - was.sx) * glide : p.dx, sy = was ? was.sy + (p.dy - was.sy) * glide : p.dy;
      labels.set(id, { dx: p.dx, dy: p.dy, sx, sy });
      const it = what.get(id), base = items.find((x) => x.id === id);
      const bx = Math.round(base.x - p.w / 2 + sx), by = Math.round(base.y - p.h + sy);
      if (it.tag) drawTagAt(it, bx, by, p.w, p.h);
      else drawBubbleAt(it, bx, by, p.w, p.h, now);
    }
  }
  /** A pixel tail from the box's bottom edge to (ax, ay): a short wedge, or dotted steps if the box moved away. */
  function tail(bx, by, w, h, ax, ay, color) {
    const tx = Math.max(bx + 8, Math.min(bx + w - 8, Math.round(ax)));
    if (by >= ay) {
      // it went below who speaks (everything above was taken): the wedge on its top edge, pointing up
      R(tx - 2, by - 6, 4, 2, color); R(tx - 4, by - 4, 8, 2, color); R(tx - 6, by - 2, 12, 2, color);
      const up = by - ay;
      if (up <= 12 && Math.abs(tx - ax) < 10) return;
      const n = Math.max(1, Math.floor(Math.hypot(ax - tx, up - 6) / 7));
      for (let i = 1; i < n; i++) R(Math.round(tx + ((ax - tx) * i) / n) - 1, Math.round(by - 6 - ((up - 6) * i) / n) - 1, 3, 3, color);
      return;
    }
    const gap = ay - (by + h);
    R(tx - 6, by + h, 12, 2, color); R(tx - 4, by + h + 2, 8, 2, color); R(tx - 2, by + h + 4, 4, 2, color);
    if (gap <= 12 && Math.abs(tx - ax) < 10) return;
    // it had to move away: dotted steps down to who speaks
    const n = Math.max(1, Math.floor(Math.hypot(ax - tx, gap - 6) / 7));
    for (let i = 1; i < n; i++) R(Math.round(tx + ((ax - tx) * i) / n) - 1, Math.round(by + h + 6 + ((gap - 6) * i) / n) - 1, 3, 3, color);
  }
  function drawBubbleAt({ a, lines, fs, lh, ax, ay }, bx, by, w, h, now) {
    const b = a.bubble;
    ctx.globalAlpha = Math.max(0, Math.min(1, (b.until - now) / 300, (now - (b.at ?? -Infinity)) / 120));
    const [border, paper] = TONE[b.tone] || ['#2b2d42', '#ffffff'];
    R(bx - 2, by - 2, w + 4, h + 4, border);
    R(bx, by, w, h, paper);
    R(bx, by + h - 2, w, 2, b.tone ? '#00000014' : '#e6e8ef'); // a pixel of shade under the text
    tail(bx, by, w, h, ax, ay, border);
    ctx.font = `${fs}px ${FONT}`;
    ctx.fillStyle = '#2b2d42'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    lines.forEach((l, i) => ctx.fillText(l, bx + 7, by + 4 + i * lh));
    ctx.globalAlpha = 1;
  }
  function drawTagAt({ a, fs, ax, ay, icon, text, is }, bx, by, w, h) {
    const edge = a.cfg.shirt || '#8d99ae';
    R(bx - 1, by - 1, w + 2, h + 2, edge);
    R(bx, by, w, h, '#161a2bee');
    tail(bx, by, w, h, ax, ay, edge);
    let x = bx + 5;
    if (icon) { drawIcon(ctx, icon, x, by + Math.round((h - is) / 2), is, '#f1f3fa'); x += is + 4; }
    ctx.font = `${fs}px ${FONT}, ${EMOJI}`;
    ctx.fillStyle = '#f1f3fa'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x, by + h / 2 + 1);
  }

  function drawBubble(a, now) {
    const b = a.bubble;
    if (!b || a.hidden) return;
    const x = a.x;
    const y = feetY(a) - 22 * P - 8;
    ctx.font = `${fpx(16)}px ${FONT}`;
    const lh = fpx(15);
    const lines = wrap(b.text, fpx(176), 3);
    const w = Math.min(fpx(190), Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14);
    const h = lines.length * lh + 8;
    const bx = iso ? x - w / 2 : Math.max(LEFT + 4, Math.min(W - w - 4, x - w / 2)), by = iso ? y - h : Math.max(4, y - h);
    const fade = Math.min(1, (b.until - now) / 300);
    ctx.globalAlpha = Math.max(0, fade);
    const border = b.tone === 'error' ? '#e63946' : b.tone === 'warn' ? '#f4a261' : '#2b2d42';
    R(bx - 2, by - 2, w + 4, h + 4, border);
    R(bx, by, w, h, b.tone === 'error' ? '#ffe5e5' : b.tone === 'warn' ? '#fff3e0' : '#ffffff');
    R(Math.max(bx + 6, Math.min(bx + w - 12, x - 4)), by + h, 8, 4, border);
    ctx.fillStyle = '#2b2d42'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    lines.forEach((l, i) => ctx.fillText(l, bx + 7, by + 4 + i * lh));
    ctx.globalAlpha = 1;
  }

  function wrap(text, maxW, maxLines) {
    const words = String(text).split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = word; }
      else line = test;
      if (lines.length === maxLines) break;
    }
    if (lines.length < maxLines && line) lines.push(line);
    if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) lines[maxLines - 1] = fit(lines[maxLines - 1] + ' …', maxW);
    return lines.map((l) => fit(l, maxW));
  }

  function drawParticles(list = scene.particles) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of list) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      if (p.kind === 'code') { ctx.font = `16px ${FONT}`; ctx.fillStyle = p.color; ctx.fillText(p.ch, p.x, p.y); }
      else if (p.kind === 'bug') { ctx.font = `16px ${EMOJI}`; ctx.fillText('🐞', p.x, p.y); }
      else if (p.kind === 'check') { ctx.font = `18px ${FONT}`; ctx.fillStyle = '#06d6a0'; ctx.fillText('✓', p.x, p.y); }
      else if (p.kind === 'sparkle') {
        ctx.save(); ctx.shadowColor = p.color; ctx.shadowBlur = 4 * scale;
        ctx.font = `18px ${FONT}`; ctx.fillStyle = p.color; ctx.fillText(p.ch, p.x, p.y);
        ctx.restore();
      } else if (p.kind === 'emote') { ctx.font = `18px ${EMOJI}`; ctx.fillText(p.ch, p.x, p.y); }
      else if (p.kind === 'smoke') { ctx.globalAlpha = Math.min(0.55, p.life / 4); ctx.fillStyle = p.color; blob(p.x, p.y, 4 + p.size * 6); }
      else if (p.kind === 'foam') { ctx.fillStyle = '#ffffff'; blob(p.x, p.y, 3 * p.size + 2); }
      else if (p.kind === 'drop') R(p.x, p.y, 1, 5, p.color);
      else R(p.x, p.y, p.kind === 'confetti' ? 4 + Math.sin(p.rot) * 2 : 3, p.kind === 'confetti' ? 6 : 3, p.color);
    }
    ctx.globalAlpha = 1;
  }

  // The lighting pass. At night the office lights stay on: the color only cools down a little
  // (multiply) and the light sources add a faint glow (screen).
  function drawLights(now, light) {
    const [sr, sg, sb] = light.shade;
    if (sr + sg + sb < 2.995) {
      ctx.globalCompositeOperation = 'multiply';
      R(LEFT, 0, WORLD_W, H, `rgb(${Math.round(sr * 255)},${Math.round(sg * 255)},${Math.round(sb * 255)})`);
    }
    ctx.globalCompositeOperation = 'screen';
    const n = light.night;
    const flick = Math.sin(now / 900) > 0.97 ? 0.6 : 1;
    // the door's sign, the switch's LEDs and the archive's reading lamp
    glow(ENTRANCE.x + ENTRANCE.w / 2, 7, 22, '60,220,120', 0.08 + n * 0.08);
    glow(SWITCH.x + SWITCH.w / 2, SWITCH.y + 6, 26, '60,255,140', (scene.sources || []).some((x) => x.plugged) ? 0.05 + n * 0.06 : 0.02);
    glow(ARCHIVE_ROOM.table.x + 31, ARCHIVE_ROOM.table.y - 46, 46, '255,214,140', 0.03 + n * 0.12);
    // the café's neon, its fridge and its table's lamps, warm at night
    glow(CAFE.x + 60, CAFE.top - 17, 54, '255,95,162', (0.1 + n * 0.1) * flick);
    glow(CAFE.x + 29, CAFE.top - 17, 20, '127,247,255', (0.1 + n * 0.1) * flick);
    glow(CAFE.fridge.x + 14, CAFE.fridge.y + 46, 38, '150,215,255', 0.04 + n * 0.08);
    for (const lx of [CAFE.table.x - 34, CAFE.table.x + 34]) glow(lx, CAFE.table.y - 52, 70, '255,206,140', 0.03 + n * 0.11);
    // the dot clock and the TV
    glow(CLOCK.x + CLOCK.w / 2, CLOCK.y + CLOCK.h / 2, 48, '255,59,48', 0.04 + n * 0.05);
    const tvRgb = { breaking: '255,60,40', sports: '80,200,110', news: '90,140,220', weather: '150,190,255' }[tvChannel(scene, now)];
    glow(TV.x, TV.feet - 18 - TV.h / 2, 84, tvRgb, 0.04 + n * 0.08);
    // the light coming through the glass: by day, a warm strip on the floor (more golden at sunset)
    if (light.alt > 0) {
      const a = Math.min(1, light.alt * 2.5) * (1 - light.gloom * 0.8);
      const sun = ctx.createLinearGradient(0, 116, 0, 230);
      sun.addColorStop(0, `rgba(255,${Math.round(236 - 50 * light.dusk)},${Math.round(200 - 90 * light.dusk)},${0.07 * a})`);
      sun.addColorStop(1, 'rgba(255,236,200,0)');
      ctx.fillStyle = sun; ctx.fillRect(GLASS.x0, 116, GLASS.x1 - GLASS.x0, 114);
    }
    // monitores
    for (const a of Object.values(scene.team)) {
      const busy = ['working', 'thinking', 'red'].includes(a.state);
      if (busy || n > 0.3) glow(a.cfg.seat.x + 34, a.cfg.seat.y - 34, 34, a.state === 'red' ? '255,80,100' : '120,190,255', (busy ? 0.06 : 0.02) + n * 0.06);
    }
    for (const g of scene.visitors) if (g.desk >= 0 && g.fade > 0 && ['working', 'thinking'].includes(g.state)) glow(HOT_DESKS[g.desk].x + 16, HOT_DESKS[g.desk].y - 26, 26, '150,210,255', 0.05 + n * 0.06);
    // the office sign
    glow(SIGN.x, SIGN.y + 22, 56, '255,209,102', 0.03 + n * 0.05);
    // the fire: flickering orange light and the alarm spinning
    const f = scene.fire;
    if (f) {
      const cx = RACK.x + RACK.w / 2;
      if (f.level > 0) {
        glow(cx, RACK.y + 10, 70 + 130 * f.level, '255,120,30', (0.3 + 0.06 * Math.sin(now / 70) + 0.03 * Math.sin(now / 23)) * f.level);
        glow(cx, RACK.y - 6, 36, '255,220,120', 0.25 * f.level);
      }
      if (['burning', 'fighting'].includes(f.phase)) glow(ALARM.x + 5, ALARM.y + 7, 34, '255,40,40', 0.15 + 0.2 * Math.max(0, Math.sin(now / 110)));
    }
    ctx.globalCompositeOperation = 'source-over';
    // with the fire, the office turns red in pulses
    if (f && ['burning', 'fighting'].includes(f.phase)) R(LEFT, 0, WORLD_W, H, `rgba(255,40,20,${0.03 + 0.02 * Math.sin(now / 160)})`);
    // lightning lights up the office for an instant
    const bolt = lightning(now, scene.weather);
    if (bolt.flash > 0) R(LEFT, 0, WORLD_W, H, `rgba(220,230,255,${0.08 * bolt.flash})`);
  }

  // (on the canvas, in its own pixels: the transform is the identity)
  function drawVignette() {
    const g = ctx.createRadialGradient(WORLD_W / 2, H / 2, H * 0.6, WORLD_W / 2, H / 2, WORLD_W * 0.66);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, WORLD_W, H);
  }

  function drawBanner(now) {
    const banner = scene.banner;
    if (!banner) return;
    const colors = { warn: ['#f4a261', '#2b2d42'], done: ['#2a9d8f', '#fff'], chat: ['#3f73f0', '#fff'], fire: ['#e85d04', '#fff'] }[banner.tone] || ['#2b2d42', '#fff'];
    const pulse = banner.tone === 'warn' || banner.tone === 'fire' ? 0.85 + Math.sin(now / 200) * 0.15 : 1;
    // above what the page lays over the bottom middle of the canvas (the dock): it used to cut the text
    const below = (scene.covered || []).filter((r) => r.y > 0.5 && (r.y + r.h) * H > H - 34 && r.x < 0.75 && r.x + r.w > 0.25);
    const bottom = below.length ? Math.round(Math.min(...below.map((r) => r.y * H)) - 6) : H;
    ctx.globalAlpha = pulse;
    R(0, bottom - 34, WORLD_W, 34, colors[0]);
    ctx.globalAlpha = 1;
    // its text in the widest part of the strip nothing covers (the card on the right, the activity on the left)
    const across = (scene.covered || []).map((r) => ({ x0: r.x * WORLD_W, x1: (r.x + r.w) * WORLD_W, y0: r.y * H, y1: (r.y + r.h) * H }))
      .filter((r) => r.y0 < bottom && r.y1 > bottom - 34).sort((a, b) => a.x0 - b.x0);
    let span = [0, 0], from = 0;
    for (const r of across) { if (r.x0 - from > span[1] - span[0]) span = [from, r.x0]; from = Math.max(from, r.x1); }
    if (WORLD_W - from > span[1] - span[0]) span = [from, WORLD_W];
    ctx.font = `20px ${FONT}`; ctx.fillStyle = colors[1]; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(fit(banner.text, Math.min(WORLD_W - 260, span[1] - span[0] - 40)), (span[0] + span[1]) / 2, bottom - 17);
  }

  // ---------------------------------------------------------------- the isometric view
  //
  // The same office, seen from the front-right corner (iso.js). The floor, the rugs and the back
  // wall are the flat view's art with another transform; furniture is volumes (top, front and
  // side) and people are standing sprites sorted by depth along with everything else.

  const SP = cam.sprite;
  const poly = (pts, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  };
  /** A volume of x0..x1 by y0..y1 (on the floor) and h tall (from z0): its top, its front and its side. */
  function box(x0, y0, x1, y1, h, { top, front, side, edge }, z0 = 0) {
    use(ID);
    const p = (x, y, z) => cam.proj(x, y, z);
    poly([p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z0 + h), p(x0, y1, z0 + h)], front);
    poly([p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z0 + h), p(x1, y0, z0 + h)], side);
    poly([p(x0, y0, z0 + h), p(x1, y0, z0 + h), p(x1, y1, z0 + h), p(x0, y1, z0 + h)], top);
    if (edge) { // a light edge on the top's front border
      ctx.strokeStyle = edge; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(...p(x0, y1, z0 + h)); ctx.lineTo(...p(x1, y1, z0 + h)); ctx.stroke();
    }
  }
  const shadowAt = (x, y, rx, ry) => { use(cam.floor(0)); ctx.fillStyle = '#00000022'; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); };

  // where each person stands (or sits) on the floor
  function anchor(a) {
    if (a.seated) return [a.cfg.seat.x, a.cfg.seat.y - 26];
    return [a.x, a.y];
  }
  /** The matrix a person is drawn with (and what goes above them: bubble, dream, diamond). */
  function personM(a) {
    if (!iso) return FLAT;
    const [x, y] = anchor(a);
    return cam.billboard(a.x, feetY(a), x, y);
  }
  const BOARD_M = () => cam.front(EASEL.feet);

  // Behind the office: the landscape of its windows (the same sky, weather and city, with bigger
  // pixels) and, in front of it, the tower the office is the top floor of: solid, so the landscape
  // only shows around it, and in muted colors, so the office (the only floor drawn whole) stands out.
  const BACKDROP_PX = 3;
  const STOREY_SLAB = 20, STOREY = WALL_H + STOREY_SLAB; // the slab is the 12 px under the office's floor
  const FLOORS = 5;                                       // below the office: past the edge of the canvas
  const MULLION = 80;
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const mixRgb = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  const rgb = (c) => `rgb(${c.join(',')})`;
  function drawIsoBackdrop(now, light) {
    use([BACKDROP_PX, 0, 0, BACKDROP_PX, 0, 0]);
    drawOutdoor(outdoor({ date: scene.date, weather: scene.weather, light, now, x0: 0, x1: WORLD_W / BACKDROP_PX, top: 0, bottom: H / BACKDROP_PX, glass: false, arc: 165 }));
    drawTower(light);
  }
  /** The tower's colors: by day and by night, greyer on a grey day and warmer at sunset. */
  function towerColors(light) {
    const n = light.night, g = light.gloom * (1 - n), d = light.dusk * (1 - n);
    const tone = (day, night) => rgb(mixRgb(mixRgb(mixRgb(day, night, n), [124, 128, 136], 0.35 * g), [206, 136, 108], 0.16 * d));
    return {
      glass: tone([122, 141, 170], [29, 35, 56]), shine: tone([140, 160, 188], [35, 42, 66]),
      mullion: tone([164, 180, 202], [50, 59, 84]), slab: tone([78, 88, 110], [17, 20, 33]), edge: tone([182, 196, 216], [64, 76, 104]),
    };
  }
  /** The floors below the office: the two faces the camera sees, a curtain wall of glass. */
  function drawTower(light) {
    use(ID);
    const n = light.night, c = towerColors(light);
    const P0 = (x, y, z) => cam.proj(x, y, z);
    const face = ([ax, ay], [bx, by], u0, u1, z0, z1, color) => {
      const at = (u) => [ax + (bx - ax) * u, ay + (by - ay) * u];
      poly([P0(...at(u0), z0), P0(...at(u1), z0), P0(...at(u1), z1), P0(...at(u0), z1)], color);
    };
    const faces = [[[LEFT, H], [W, H]], [[W, H], [W, BACK]]];
    const lit = `rgba(255,214,140,${0.55 * n})`;
    for (let k = 1; k <= FLOORS; k++) {
      const z = -k * STOREY; // the floor of the k-th one below
      faces.forEach(([a, b], f) => {
        face(a, b, 0, 1, z + WALL_H, z + STOREY, c.slab);
        face(a, b, 0, 1, z, z + WALL_H, c.glass);
        const panes = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / MULLION);
        for (let i = 0; i < panes; i++) {
          const u = i / panes, w = 1 / panes;
          face(a, b, u + w * 0.12, u + w * 0.3, z + 4, z + WALL_H - 4, c.shine); // the glass's reflection
          if (n > 0.3 && hash(k * 31 + i * 7 + f * 101) < 0.25) face(a, b, u + w * 0.06, u + w * 0.94, z + 8, z + WALL_H - 8, lit);
          face(a, b, u, u + 1.5 / MULLION / panes, z, z + WALL_H, c.mullion);
        }
      });
    }
    // the tower's edges, from the street to the office
    ctx.strokeStyle = c.edge; ctx.lineWidth = 1;
    for (const [x, y] of [[LEFT, H], [W, H], [W, BACK]]) {
      ctx.beginPath(); ctx.moveTo(...P0(x, y, -(FLOORS + 1) * STOREY)); ctx.lineTo(...P0(x, y, 0)); ctx.stroke();
    }
  }

  function drawIsoRoom(t, now, light) {
    drawIsoBackdrop(now, light);
    use(ID);
    const P0 = (x, y, z = 0) => cam.proj(x, y, z);
    // the floor: a rhombus with its model-like thickness on the two front edges
    const slab = 12;
    poly([P0(LEFT, H), P0(W, H), P0(W, BACK), [P0(W, BACK)[0], P0(W, BACK)[1] + slab], [P0(W, H)[0], P0(W, H)[1] + slab], [P0(LEFT, H)[0], P0(LEFT, H)[1] + slab]], '#23283f');
    poly([P0(W, H), P0(W, BACK), [P0(W, BACK)[0], P0(W, BACK)[1] + slab], [P0(W, H)[0], P0(W, H)[1] + slab]], '#1b1f33');
    ctx.save();
    use(cam.floor(0));
    ctx.beginPath(); ctx.rect(LEFT, BACK, WORLD_W, H - BACK); ctx.clip();
    drawTiles();
    drawRugs();
    drawArchiveFloor();
    drawCafeFloor(false);
    ctx.restore();
    // the building's left wall (x = LEFT): the office's paint, with two pictures
    const side = (u0, v0, u1, v1, color) => poly([P0(LEFT, u0, v0), P0(LEFT, u1, v0), P0(LEFT, u1, v1), P0(LEFT, u0, v1)], color);
    use(ID);
    side(BACK, 0, H, WALL_H, '#2b3150');
    for (let v = BACK + 24; v < H; v += 48) side(v, 0, v + 2, WALL_H - 6, '#333b59');
    side(BACK, WALL_H - 6, H, WALL_H, '#232840');
    side(BACK, 0, H, 5, '#9aa3ae');
    side(BACK, 0, H, 1, '#7d8692');
    side(520, 30, 600, 92, '#1b1f33'); side(524, 34, 596, 88, '#3f73f0'); side(536, 46, 584, 76, '#ffd166');  // a picture
    side(640, 40, 690, 86, '#1b1f33'); side(644, 44, 686, 82, '#e9ecf5'); side(650, 56, 680, 60, '#2a9d8f'); side(650, 66, 672, 70, '#ef476f');
    // the back wall: the wing's with the door, the window with the sky, the sign, the switch, the alarm and the archive's
    ctx.save();
    use(cam.front(BACK));
    ctx.beginPath(); ctx.rect(LEFT, 0, WORLD_W, BACK); ctx.clip();
    drawGlass(now, light, true);
    drawSign(t);
    drawWallBlock(now);
    drawWingWall(now);
    drawAlarm(now);
    drawArchiveWall(now);
    drawSkirting();
    R(CAFE.x, 122, W - CAFE.x, 4, '#2a201a');
    ctx.restore();
    // the corner where the two walls meet
    use(ID);
    ctx.strokeStyle = '#151827'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(...P0(LEFT, BACK, 0)); ctx.lineTo(...P0(LEFT, BACK, WALL_H)); ctx.stroke();
  }

  // the office chair: wheeled base, seat and backrest (the backrest stays behind whoever sits)
  function isoChair(s) {
    use(cam.floor(0)); ctx.fillStyle = '#2b2d42'; ctx.beginPath(); ctx.ellipse(s.x, s.y - 38, 12, 9, 0, 0, Math.PI * 2); ctx.fill();
    box(s.x - 2, s.y - 40, s.x + 2, s.y - 36, 12, { top: '#5c636e', front: '#5c636e', side: '#3d4250' });
    box(s.x - 13, s.y - 46, s.x + 13, s.y - 30, 5, { top: '#5a6185', front: '#4a5070', side: '#3a3f58' }, 12);
    box(s.x - 12, s.y - 48, s.x + 12, s.y - 44, 22, { top: '#6b7398', front: '#5a6185', side: '#4a5070' }, 17);
  }

  function isoDesk(a, now) {
    const s = a.cfg.seat;
    shadowAt(s.x, s.y + 4, 56, 26);
    box(s.x - 50, s.y - 18, s.x + 50, s.y + 18, 26, { top: '#a0703f', front: '#7c5230', side: '#5d3b20', edge: '#c08a52' });
    use(cam.front(s.y + 18, s.y + 24));
    drawNamePlate(a);
    use(cam.front(s.y - 6, s.y - 12, 26));
    drawDeskProps(a, now);
  }

  // a low wall (cut away), in sections so that people sort well with it
  const LOW_WALL = 34;
  function isoWall(x0, y0, x1, y1, add) {
    const along = y1 - y0 > x1 - x0, len = along ? y1 - y0 : x1 - x0;
    for (let u = 0; u < len; u += 36) {
      const a = u, b = Math.min(len, u + 36);
      const [bx0, by0, bx1, by1] = along ? [x0, y0 + a, x1, y0 + b] : [x0 + a, y0, x0 + b, y1];
      add((bx0 + bx1) / 2, (by0 + by1) / 2, () => box(bx0, by0, bx1, by1, LOW_WALL, { top: '#c9ced6', front: '#9aa3ae', side: '#7d8692' }));
    }
  }

  function isoHotDesk(i, now) {
    const s = HOT_DESKS[i];
    shadowAt(s.x, s.y + 4, 40, 20);
    box(s.x - 36, s.y - 16, s.x + 36, s.y + 16, 24, { top: '#b48450', front: '#8a5c34', side: '#5d3b20', edge: '#d09a62' });
    use(cam.front(s.y + 16, s.y + 22));
    drawHotPlate(i);
    use(cam.front(s.y - 6, s.y - 12, 24));
    drawLaptop(i, now);
  }

  function isoRack(now) {
    const { x, y, w, h } = RACK, gy = y + h;
    box(x, gy - 22, x + w, gy, h, { top: '#2b2d42', front: '#1b1f33', side: '#151827' });
    use(cam.front(gy, gy));
    drawRack(now);
    if (scene.services.length) {
      use(ID);
      drawServiceTag(...cam.proj(x + w / 2, gy - 11, h + 10), scene.services.filter((s) => s.status === 'running').length);
    }
  }
  /** Is the pointer over the rack? (in the isometric view, its volume on the screen) */
  function overRack(mx, my) {
    const { x, y, w, h } = RACK, gy = y + h;
    if (!iso) return mx + LEFT >= x && mx + LEFT <= x + w && my >= y && my <= gy;
    const pts = [];
    for (const px of [x, x + w]) for (const py of [gy - 22, gy]) for (const z of [0, h]) pts.push(cam.proj(px, py, z));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return mx >= Math.min(...xs) && mx <= Math.max(...xs) && my >= Math.min(...ys) && my <= Math.max(...ys);
  }

  function isoMeetingTable() {
    const { x, y } = SPOT.table;
    shadowAt(x, y + 6, 92, 48);
    box(x - 10, y - 8, x + 10, y + 8, 18, { top: '#5d3b20', front: '#4a2f1f', side: '#3d2618' });
    use(cam.floor(18)); ctx.fillStyle = '#5d3b20'; ctx.beginPath(); ctx.ellipse(x, y, 86, 46, 0, 0, Math.PI * 2); ctx.fill();
    use(cam.floor(22)); ctx.fillStyle = '#8c5a33'; ctx.beginPath(); ctx.ellipse(x, y, 84, 44, 0, 0, Math.PI * 2); ctx.fill();
    R(x - 30, y - 16, 22, 16, '#ffffff'); R(x + 18, y - 4, 10, 10, '#e07a5f'); R(x - 4, y + 14, 18, 12, '#ffe08a');
  }

  function isoSofa() {
    const { x, y } = SOFA;
    shadowAt(x, y + 2, 80, 26);
    box(x - 64, y - 20, x + 64, y + 14, 16, { top: '#4f86a6', front: '#3a6a88', side: '#2c5470' });
    box(x - 64, y + 8, x + 64, y + 20, 38, { top: '#4f86a6', front: '#3a6a88', side: '#2c5470', edge: '#6aa0c0' });
    for (const ax of [x - 74, x + 64]) box(ax, y - 22, ax + 10, y + 20, 26, { top: '#3a6a88', front: '#2c5470', side: '#244860' });
  }

  // a section of planter (the planters that separate the café go in sections)
  function isoPartition(y0, y1) {
    const x0 = CAFE.x;
    box(x0 - 14, y0, x0, y1, 16, { top: '#5a3e2b', front: '#3d405b', side: '#4a4e69' });
    use(ID);
    for (let y = y0 + 8; y < y1 - 2; y += 14) {
      const [X, Y] = cam.proj(x0 - 7, y, 16);
      R(X - 7, Y - 12, 7, 12, '#2a9d8f'); R(X - 1, Y - 16, 7, 16, '#3fb68b'); R(X + 4, Y - 9, 5, 9, '#2a9d8f');
    }
  }

  function isoCafe(now) {
    const f = CAFE.fridge, c = CAFE.counter, feet = f.y + f.h;
    box(f.x - 2, feet - 22, f.x + f.w + 2, feet, f.h, { top: '#c9ccd6', front: '#dfe4ea', side: '#b8c0c8' });
    use(cam.front(feet, feet));
    drawFridge();
    box(c.x, c.top + 6, c.x + c.w, c.top + 32, 32, { top: '#ece7df', front: '#5b3a26', side: '#4a2f1f', edge: '#ffffff' });
    use(cam.front(c.top + 32, c.top + 32));
    drawCounter();
    use(cam.front(c.top + 18, c.top, 32));
    drawCounterTop(now);
  }

  function isoCafeTable() {
    const { x, y, w } = CAFE.table;
    shadowAt(x, y + 4, w / 2 + 10, 30);
    for (const [lx, ly] of [[x - w / 2 + 6, y - 14], [x + w / 2 - 9, y - 14], [x - w / 2 + 6, y + 16], [x + w / 2 - 9, y + 16]]) box(lx, ly, lx + 3, ly + 3, 22, { top: '#5d3b20', front: '#5d3b20', side: '#4a2f1f' });
    box(x - w / 2, y - 20, x + w / 2, y + 22, 6, { top: '#f4f1ea', front: '#e1d9c9', side: '#d6cdbb', edge: '#ffffff' }, 22);
    use(cam.front(y, y + 2, 28));
    drawCafeTableTop();
  }

  function isoLamps() {
    const { x, y } = CAFE.table;
    use(ID);
    for (const lx of [x - 34, x + 34]) {
      const [X, Y] = cam.proj(lx, y, 112);
      R(X, Y - 26, 1, 26, '#2b2d42');
      R(X - 6, Y, 13, 2, '#2b2d42'); R(X - 8, Y + 2, 17, 4, '#3d405b'); R(X - 3, Y + 6, 7, 2, '#ffe8a3');
    }
  }

  // the archive's furniture as volumes: its cabinets and its reading table
  function isoCabinet(c) {
    box(c.x - 15, c.y - 20, c.x + 15, c.y, 46, { top: '#868e96', front: '#5c636e', side: '#495057' });
    use(cam.front(c.y, c.y));
    drawCabinet(c.x, c.y);
  }
  function isoReadingTable(now) {
    const { x, y } = ARCHIVE_ROOM.table;
    shadowAt(x, y, 52, 24);
    box(x - 48, y - 20, x + 48, y + 20, 6, { top: '#a8703f', front: '#7a4b2a', side: '#5d3b20' }, 20);
    use(cam.front(y, y - 2, 20));
    drawReadingTable(now);
  }

  /** What is in the office, in occlusion order (back to front). */
  function isoItems(now) {
    const items = [];
    const add = (x, y, fn) => items.push({ d: cam.depth(x, y), fn });
    const at = (m, fn) => () => { use(m); fn(); };
    for (const { i, s, alpha } of desksInUse()) { add(s.x, s.y - 40, faded(alpha, () => isoChair(s))); add(s.x, s.y + 4, faded(alpha, () => isoHotDesk(i, now))); }
    // the archive: its glass wall on the office's side, its cabinets and its reading table
    isoWall(ARCHIVE_ROOM.x - 8, BACK, ARCHIVE_ROOM.x, ARCHIVE_ROOM.front, add);
    for (const c of ARCHIVE_ROOM.cabinets) add(c.x, c.y, () => isoCabinet(c));
    add(ARCHIVE_ROOM.table.x, ARCHIVE_ROOM.table.y, () => isoReadingTable(now));
    for (const g of scene.visitors) { const [x, y] = anchor(g); add(x, y, at(personM(g), () => drawGhost(g, now))); }
    for (const a of Object.values(scene.team)) {
      const s = a.cfg.seat;
      add(s.x, s.y - 44, () => isoChair(s));
      add(s.x, s.y + 4, () => isoDesk(a, now));
      if (!a.hidden) { const [x, y] = anchor(a); add(x, y, at(personM(a), () => drawPerson(a, now))); }
    }
    add(BOARD.x + BOARD.w / 2, EASEL.feet, at(BOARD_M(), () => drawBoard(now)));
    add(RACK.x + RACK.w / 2, RACK.y + RACK.h - 10, () => isoRack(now));
    if (scene.extinguisher === 'floor') add(EXTINGUISHER.x, EXTINGUISHER.y, at(cam.billboard(EXTINGUISHER.x, EXTINGUISHER.y, EXTINGUISHER.x, EXTINGUISHER.y), drawExtinguisher));
    for (const [x, y] of PLANTS) add(x, y, at(cam.billboard(x, y, x, y), () => drawPlant(x, y)));
    add(SPOT.table.x, SPOT.table.y, isoMeetingTable);
    add(TV.x, TV.feet, at(cam.front(TV.feet), () => drawTV(now)));
    add(SOFA.x, SOFA.y + 14, isoSofa);
    for (const [y0, y1] of PARTITION) for (let y = y0; y < y1; y += 36) { const a = y, b = Math.min(y1, y + 36); add(CAFE.x, (a + b) / 2, () => isoPartition(a, b)); }
    add(CAFE.x + 90, CAFE.top + 14, at(cam.front(CAFE.top + 14), () => drawCafeWall(now)));
    add(CAFE.counter.x + CAFE.counter.w / 2, CAFE.counter.top + 32, () => isoCafe(now));
    CAFE_SEATS.back.forEach((s, i) => add(s.x, s.y - 12, at(cam.billboard(s.x, s.y - 12, s.x, s.y - 12), () => drawCafeBackChair(s, i))));
    add(CAFE.table.x, CAFE.table.y, isoCafeTable);
    for (const s of CAFE_SEATS.front) add(s.x, s.y + 14, at(cam.billboard(s.x, s.y + 14, s.x, s.y + 14), () => drawCafeFrontChair(s)));
    add(CAFE.table.x, CAFE.table.y + 30, isoLamps);
    items.sort((p, q) => p.d - q.d).forEach((i) => i.fn());
  }

  // The extinguisher's jet, from the nozzle (on the person) to the fire (on the rack's front).
  function drawSprayIso(now) {
    const f = scene.fire;
    if (f?.phase !== 'fighting' || f.sprinklers) return;
    const a = scene.team[f.fighter];
    if (a.carry !== 'ext' || a.walking) return;
    const [nx, ny] = apply(personM(a), a.x + 27, a.y - 37);
    const [tx, ty] = apply(cam.front(RACK.y + RACK.h), RACK.x + RACK.w / 2, RACK.y + 30);
    use(ID);
    ctx.globalAlpha = 0.45 + 0.2 * Math.sin(now / 40);
    ctx.fillStyle = '#f4fbff';
    ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(tx - 10, ty - 8); ctx.lineTo(tx + 10, ty + 8); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Particles are born where the simulation puts them (over the desks, the heads): they stand on
  // the floor a little further forward and at that height.
  function drawParticlesIso() {
    for (const p of scene.particles) {
      use(cam.billboard(p.x, p.y, p.x, p.y + 40, 40));
      drawParticles([p]);
    }
    use(ID);
  }

  // The lighting pass, with each light on its plane (the wall, the whiteboard, the TV, each desk).
  function drawLightsIso(now, light) {
    const [sr, sg, sb] = light.shade;
    use(ID);
    if (sr + sg + sb < 2.995) {
      ctx.globalCompositeOperation = 'multiply';
      R(0, 0, WORLD_W, H, `rgb(${Math.round(sr * 255)},${Math.round(sg * 255)},${Math.round(sb * 255)})`);
    }
    ctx.globalCompositeOperation = 'screen';
    const n = light.night;
    const flick = Math.sin(now / 900) > 0.97 ? 0.6 : 1;
    use(cam.front(BACK));
    glow(ENTRANCE.x + ENTRANCE.w / 2, 7, 22, '60,220,120', 0.08 + n * 0.08);
    glow(SWITCH.x + SWITCH.w / 2, SWITCH.y + 6, 26, '60,255,140', (scene.sources || []).some((x) => x.plugged) ? 0.05 + n * 0.06 : 0.02);
    glow(SIGN.x, SIGN.y + 22, 56, '255,209,102', 0.03 + n * 0.05);
    const f = scene.fire;
    if (f && ['burning', 'fighting'].includes(f.phase)) glow(ALARM.x + 5, ALARM.y + 7, 34, '255,40,40', 0.15 + 0.2 * Math.max(0, Math.sin(now / 110)));
    use(cam.front(CAFE.top + 14));
    glow(CAFE.x + 60, CAFE.top - 17, 54, '255,95,162', (0.1 + n * 0.1) * flick);
    use(cam.front(CAFE.fridge.y + CAFE.fridge.h, CAFE.fridge.y + CAFE.fridge.h));
    glow(CAFE.fridge.x + 14, CAFE.fridge.y + 46, 38, '150,215,255', 0.04 + n * 0.08);
    use(ID);
    for (const lx of [CAFE.table.x - 34, CAFE.table.x + 34]) { const [X, Y] = cam.proj(lx, CAFE.table.y, 60); glow(X, Y, 60, '255,206,140', 0.03 + n * 0.11); }
    use(BOARD_M());
    glow(CLOCK.x + CLOCK.w / 2, CLOCK.y + CLOCK.h / 2, 48, '255,59,48', 0.04 + n * 0.05);
    use(cam.front(TV.feet));
    const tvRgb = { breaking: '255,60,40', sports: '80,200,110', news: '90,140,220', weather: '150,190,255' }[tvChannel(scene, now)];
    glow(TV.x, TV.feet - 18 - TV.h / 2, 84, tvRgb, 0.04 + n * 0.08);
    // the light coming through the glass: a warm strip on the floor
    if (light.alt > 0) {
      const a = Math.min(1, light.alt * 2.5) * (1 - light.gloom * 0.8);
      use(cam.floor(0));
      const sun = ctx.createLinearGradient(0, BACK, 0, 260);
      sun.addColorStop(0, `rgba(255,${Math.round(236 - 50 * light.dusk)},${Math.round(200 - 90 * light.dusk)},${0.09 * a})`);
      sun.addColorStop(1, 'rgba(255,236,200,0)');
      ctx.fillStyle = sun; ctx.fillRect(GLASS.x0, BACK, GLASS.x1 - GLASS.x0, 134);
    }
    for (const a of Object.values(scene.team)) {
      const busy = ['working', 'thinking', 'red'].includes(a.state);
      if (!busy && n <= 0.3) continue;
      const s = a.cfg.seat;
      use(cam.front(s.y - 6, s.y - 12, 26));
      glow(s.x + 34, s.y - 34, 34, a.state === 'red' ? '255,80,100' : '120,190,255', (busy ? 0.06 : 0.02) + n * 0.06);
    }
    if (f && f.level > 0) {
      use(cam.front(RACK.y + RACK.h));
      const cx = RACK.x + RACK.w / 2;
      glow(cx, RACK.y + 10, 70 + 130 * f.level, '255,120,30', (0.3 + 0.06 * Math.sin(now / 70) + 0.03 * Math.sin(now / 23)) * f.level);
      glow(cx, RACK.y - 6, 36, '255,220,120', 0.25 * f.level);
    }
    use(ID);
    ctx.globalCompositeOperation = 'source-over';
    if (f && ['burning', 'fighting'].includes(f.phase)) R(0, 0, WORLD_W, H, `rgba(255,40,20,${0.03 + 0.02 * Math.sin(now / 160)})`);
    const bolt = lightning(now, scene.weather);
    if (bolt.flash > 0) R(0, 0, WORLD_W, H, `rgba(220,230,255,${0.08 * bolt.flash})`);
  }

  function frameIso(now, t, light) {
    drawIsoRoom(t, now, light);
    isoItems(now);
    drawSprayIso(now);
    drawParticlesIso();
    drawLightsIso(now, light);
    for (const a of Object.values(scene.team)) { use(personM(a)); drawDream(a, now); }
    const chosen = personIn(scene, scene.selected);
    if (chosen) { use(personM(chosen)); drawPlumbob(chosen, now); }
    drawSpeech(now);
    use(ID);
    drawVignette();
    drawBanner(now);
  }

  /** Draws a frame: the scene of that frame, and nothing else. */
  function draw(frameScene) {
    scene = frameScene;
    const now = scene.t, t = now / 1000, light = scene.light;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (iso) { frameIso(now, t, light); return; }
    use(FLAT);

    drawRoom(t, now, light);
    drawBoard(now);
    // depth order: chairs → seated people → desks; walkers by their y
    const items = [];
    for (const a of Object.values(scene.team)) {
      const s = a.cfg.seat;
      items.push({ y: s.y - 1, fn: () => drawChair(a) });
      items.push({ y: s.y + 1, fn: () => drawDesk(a, now) });
      items.push({ y: a.seated ? s.y : a.y, fn: () => drawPerson(a, now) });
    }
    for (const { i, s, alpha } of desksInUse()) { items.push({ y: s.y - 1, fn: faded(alpha, () => drawHotChair(i)) }); items.push({ y: s.y + 1, fn: faded(alpha, () => drawHotDesk(i, now)) }); }
    for (const [x, y] of PLANTS) items.push({ y, fn: () => drawPlant(x, y) });
    for (const g of scene.visitors) items.push({ y: g.seated ? g.cfg.seat.y : g.y, fn: () => drawGhost(g, now) });
    items.push({ y: CAFE.table.y - 1, fn: () => drawCafeBackChairs() });
    items.push({ y: CAFE.table.y + 1, fn: () => drawCafeTable() });
    for (const s of CAFE_SEATS.front) items.push({ y: s.y + 1, fn: () => drawCafeFrontChair(s) });
    items.push({ y: 242, fn: () => drawProps(now) });
    items.push({ y: TV.feet, fn: () => drawTV(now) });
    items.push({ y: SOFA.y + 8, fn: () => drawSofa() });
    items.sort((p, q) => p.y - q.y).forEach((i) => i.fn());
    drawSpray(now);
    drawParticles();
    drawLights(now, light);
    for (const a of Object.values(scene.team)) drawDream(a, now);
    drawPlumbob(personIn(scene, scene.selected), now);
    drawSpeech(now);
    use(ID);
    drawVignette();
    drawBanner(now);
  }

  // ---------------------------------------------------------------- what is where (the SDK's pick, project, toWorld)

  /** Who is at a point of the canvas (its own pixels): a person, or nobody there but their desk (a desk is its owner's). */
  function personAt(mx, my) {
    let best = null, bestD = iso ? 40 * SP : 40;
    // (the building's people on a break are not anyone's work: a click goes through them)
    for (const a of [...Object.values(scene.team), ...scene.visitors.filter((g) => g.fade > 0.3 && !g.gone && g.kind !== 'extra')]) {
      if (a.hidden) continue;
      const [hx, hy] = apply(personM(a), a.x, feetY(a) - 33);
      const d = Math.hypot(mx - hx, my - hy);
      if (d < bestD) { best = { person: a.id }; bestD = d; }
    }
    if (best) return best;
    // nobody there: their desk (the team's, even when they are away from it)
    for (const a of Object.values(scene.team)) {
      const s = a.cfg?.seat;
      if (!s) continue;
      const [dx, dy] = apply(iso ? cam.billboard(s.x, s.y, ...anchor({ ...a, x: s.x, y: s.y })) : FLAT, s.x, s.y - 30);
      const d = Math.hypot(mx - dx, my - dy);
      if (d < bestD + (iso ? 16 * SP : 16)) { best = { prop: `desk:${a.id}` }; bestD = d; }
    }
    return best;
  }
  /** Over the office's door, on the back wall (the departments: where to go)? */
  const overEntrance = (x, y) => {
    const [wx, wy] = iso ? unapply(cam.front(BACK), x, y) : [x + LEFT, y];
    return wx >= ENTRANCE.x && wx <= ENTRANCE.x + ENTRANCE.w && wy >= 14 && wy <= 122;
  };
  /** Is the pointer over the switch, on the back wall (its cables included)? */
  const overSwitch = (x, y) => {
    const [wx, wy] = iso ? unapply(cam.front(BACK), x, y) : [x + LEFT, y];
    return wx >= SWITCH.x - 6 && wx <= SWITCH.x + SWITCH.w + 6 && wy >= SWITCH.y - 4 && wy <= 114;
  };
  /** Over the archive's room: its back wall (the bookcases) or its floor. */
  const overArchive = (x, y) => {
    const [bx, by] = iso ? unapply(cam.front(BACK), x, y) : [x + LEFT, y];
    if (bx >= ARCHIVE_ROOM.x && bx <= W && by >= 0 && by <= 122) return true;
    const [fx, fy] = iso ? unapply(cam.floor(), x, y) : [x + LEFT, y];
    return fx >= ARCHIVE_ROOM.x && fx <= W && fy >= 122 && fy <= ARCHIVE_ROOM.front - 4;
  };
  /** Over the whiteboard? (in the isometric view, mapped to the whiteboard's plane) */
  const overBoard = (x, y) => (iso ? onBoard(...unapply(BOARD_M(), x, y)) : onBoard(x + LEFT, y));
  /** Over the meeting table's rug (the daily and the retro are called from it)? */
  const overRug = (x, y) => {
    const [wx, wy] = iso ? unapply(cam.floor(), x, y) : [x + LEFT, y];
    return wx >= SPOT.table.x - 130 && wx <= SPOT.table.x + 130 && wy >= SPOT.table.y - 52 && wy <= SPOT.table.y + 74;
  };

  /**
   * What is at a point of the canvas (fractions of it): { person } or { prop } of the office.
   */
  function pick(fx, fy) {
    if (!scene) return null;
    const x = fx * WORLD_W, y = fy * H;
    return personAt(x, y)
      || (overEntrance(x, y) && { prop: 'entrance' })
      || (overSwitch(x, y) && { prop: 'switch' })
      || (overBoard(x, y) && { prop: 'whiteboard' })
      || (overArchive(x, y) && { prop: 'archive' })
      || (overRack(x, y) && { prop: 'rack' })
      || (overRug(x, y) && { prop: 'rug' })
      || null;
  }
  /** Where a point of the world (x, y on the floor, z up) lands on the canvas, as fractions of it. */
  function project(x, y, z = 0) {
    const [X, Y] = iso ? cam.proj(x, y, z) : [x - LEFT, y - z];
    return { x: X / WORLD_W, y: Y / H };
  }
  /** The point of the floor under a point of the canvas (fractions of it). */
  function toWorld(fx, fy) {
    const X = fx * WORLD_W, Y = fy * H;
    if (!iso) return { x: X + LEFT, y: Y };
    const [x, y] = unapply(cam.floor(0), X, Y);
    return { x, y };
  }

  return {
    draw,
    resize,
    pick,
    project,
    toWorld,
    setView(v) { iso = v === 'iso'; },
    setTheme(id) { theme = id === 'anime' ? 'anime' : 'pixel'; },
    get view() { return iso ? 'iso' : 'flat'; },
    dispose() { scene = null; },
  };
}

registerRenderer({ id: 'canvas', label: 'Pixel art', views: ['flat', 'iso'], builtIn: true, create: createCanvasRenderer });

// ---------------------------------------------------------------- the game (the host)

/** Sizes a canvas the host made for a renderer: its size on the page times the screen's pixel ratio. */
const fitCanvas = (c, { width, height, pixelRatio }) => {
  const w = Math.max(1, Math.round(width * pixelRatio)), h = Math.max(1, Math.round(height * pixelRatio));
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
};

/**
 * The game: the office's simulation, run every frame and drawn by a renderer of the SDK (the canvas's own,
 * or the one asked for: `renderer`), plus the clicks on what the renderer says is under the pointer.
 * @param now       () => Date: the instant (daylight, clock, lunch). The real one by default.
 * @param zone      the office's time zone (null: the system's); changed with sim.setZone
 * @param view      'flat' (the front view, the default) or 'iso' (the isometric top-down one)
 * @param renderer  a registered renderer's id (public/sdk/index.js) to draw the office with; null: the canvas's own
 */
export function createGame(canvas, { onSelect, onBoardClick, onRackClick, onRugClick, onArchiveClick, onSwitchClick, onHover, onDoorClick, now: clockNow = () => new Date(), zone = null, view = 'flat', renderer = null } = {}) {
  // the whole team lives in the office even without work (their life goes on); a second agent's work brings another one
  const sim = createSim({ wall: () => clockNow().getTime(), zone, present: true, linger: Infinity });
  const { agents } = sim;
  let scene = null;
  let selected = null;    // who is selected (their card is open)
  let hover = null;       // who is under the pointer (or whose desk)
  let hovered = null;     // what is under the pointer, if clicking it does something (a target of the SDK)
  let services = [];      // the ones left running in the background: a light each on the rack
  let sources = [];       // the data sources (server/sources.js): a cable each on the switch
  let covered = [];       // what the page covers with its own interface: fractions of the canvas (scene.covered)
  let mode = view === 'iso' ? 'iso' : 'flat';
  let theme = 'pixel';
  let last = performance.now();

  /** The canvas's size on the page and the screen's pixel ratio (what a renderer is told). */
  const size = () => {
    const r = canvas.getBoundingClientRect();
    return { width: r.width || canvas.width, height: r.height || canvas.height, pixelRatio: globalThis.devicePixelRatio || 1 };
  };
  // the canvas's own renderer: the office when no other draws it
  const own = createRenderer(getRenderer('canvas'), createHost(canvas, { ...size(), view: mode, theme }));
  // another renderer of the SDK, on a canvas of its own laid over this one (it can ask it for WebGL)
  let other = null; // { id, spec, canvas, instance, view }
  function useRenderer(id) {
    if (other) {
      try { other.instance.dispose?.(); } catch { /* it is going away anyway */ }
      other.canvas.remove();
      other = null;
    }
    if (!id || id === 'canvas') return true;
    const spec = getRenderer(id);
    if (!spec || typeof document === 'undefined') return false;
    const layer = document.createElement('canvas');
    layer.className = 'renderer-layer';
    layer.dataset.renderer = spec.id;
    canvas.after(layer);
    const s = size();
    fitCanvas(layer, s);
    try {
      const start = spec.views.includes(mode) ? mode : spec.views[0];
      other = { id: spec.id, spec, canvas: layer, view: start, instance: createRenderer(spec, createHost(layer, { ...s, view: start, theme })) };
    } catch (e) {
      console.error(`renderer ${spec.id}:`, e);
      layer.remove();
      return false;
    }
    return true;
  }
  /** The renderer drawing what is on screen now: another one draws only the office. */
  const drawing = () => (other ? other.instance : own);

  function resizeAll() {
    const s = size();
    own.resize(s.width, s.height, s.pixelRatio);
    if (other) { if (other.instance.resize) other.instance.resize(s.width, s.height, s.pixelRatio); else fitCanvas(other.canvas, s); }
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(resizeAll).observe(canvas);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    sim.step(dt, now);
    scene = buildScene(sim, { now, selected, hover, hovered, services, sources, covered });
    try {
      drawing().draw(scene);
    } catch (e) {
      // a renderer that fails is dropped: the canvas's own draws again
      if (drawing() === own) throw e;
      console.error(`renderer ${other.id} failed; back to the canvas:`, e);
      useRenderer(null);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  useRenderer(renderer);

  // ---------------------------------------------------------------- the pointer

  /** The pointer, as fractions of the canvas (what a renderer is asked about). */
  const fractions = (e) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  // what the page does with each action (the SDK's actionOf): one without a handler is not offered
  const HANDLED = { select: true, board: !!onBoardClick, services: !!onRackClick, lift: !!onDoorClick, rug: !!onRugClick, archive: !!onArchiveClick, sources: !!onSwitchClick };
  /** What is under the pointer in the office, and what clicking it does (null: nothing). */
  function aim(e) {
    const target = pickWith(drawing(), scene, ...fractions(e));
    const action = actionOf(target);
    return action && HANDLED[action.type] ? { target, action } : { target: null, action: null };
  }
  canvas.addEventListener('mousemove', (e) => {
    const was = hover;
    const { target, action } = aim(e);
    hovered = target;
    hover = action?.type === 'select' ? action.person : null;
    canvas.classList.toggle('hot', !!action);
    // who is under the pointer (or whose desk), and where: the page shows what they do and what you can do
    if (was !== hover || hover) onHover?.(hover, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('mouseleave', () => { hover = null; hovered = null; onHover?.(null); });
  canvas.addEventListener('click', (e) => {
    const { action } = aim(e);
    if (action?.type === 'lift') return onDoorClick();
    if (action?.type === 'board') return onBoardClick();
    if (action?.type === 'services') return onRackClick();
    if (action?.type === 'rug') return onRugClick({ x: e.clientX, y: e.clientY });
    if (action?.type === 'archive') return onArchiveClick();
    if (action?.type === 'sources') return onSwitchClick();
    selected = action?.person || null;
    onSelect?.(selected);
  });

  /** A character of the team, or a newcomer ('new:<subId>') while they are in the office. */
  const person = (id) => agents[id] || sim.ghosts.find((g) => g.id === id && !g.gone) || null;

  return {
    handle: sim.handle,
    agents,
    sim,
    setBoard: sim.setBoard,
    select(id) { selected = id; },
    person,
    reset: sim.reset,
    restore: sim.restore,
    /** The renderer drawing the office: 'canvas' (this canvas's own) or a registered one (public/sdk/index.js). */
    get renderer() { return other?.id || 'canvas'; },
    /** Draws the office with a registered renderer (null or 'canvas': this canvas's own). false if there is no such renderer. */
    setRenderer: (id) => useRenderer(id),
    /** What the page covers of the canvas with its own interface ([{ x, y, w, h }], fractions of it): labels keep out. */
    setCovered(rects) { covered = Array.isArray(rects) ? rects : []; },
    /** The last frame's scene (public/scene.js): what is on screen, as data. */
    get scene() { return scene; },
    /** The office's view: 'flat' (the front one, the default) or 'iso' (the isometric top-down one), or one of another renderer's. */
    get view() { return other ? other.view : mode; },
    /** The views of the renderer drawing the office (the `v` key goes through them). */
    get views() { return other ? [...other.spec.views] : ['flat', 'iso']; },
    setView(v) {
      if (other?.spec.views.includes(v)) { other.view = v; other.instance.setView?.(v); return; }
      if (!['flat', 'iso'].includes(v)) return;
      mode = v;
      own.setView(mode);
    },
    /** The graphic theme: the people's drawing. */
    setTheme(id) {
      theme = id === 'anime' ? 'anime' : 'pixel';
      own.setTheme(theme);
      other?.instance.setTheme?.(theme);
    },
    get theme() { return theme; },
    /** The services left running in the background (server/services.js): the rack shows them. */
    setServices(list) { services = Array.isArray(list) ? list : []; },
    /**
     * The data sources (server/sources.js): a cable each on the switch. `read`: one was just read (its id
     * and whether it went well): its LED blinks for a moment.
     */
    setSources(list) {
      const before = new Map(sources.map((x) => [x.id, x]));
      sources = (Array.isArray(list) ? list : []).map((x) => ({ ...x, ok: x.last ? x.last.ok !== false : true, blinkUntil: before.get(x.id)?.blinkUntil || 0 }));
    },
    sourceRead(id, ok = true) {
      const x = sources.find((s) => s.id === id);
      if (x) Object.assign(x, { ok, blinkUntil: performance.now() + 2500 });
    },
    /** Where a point of the world lands on the canvas, as fractions of it (null: the renderer cannot say). */
    project(x, y, z = 0) { return drawing().project?.(x, y, z) || null; },
    /** Where the whiteboard is on the canvas, as fractions of it ({ x, y, w, h }), whatever draws it; null if it cannot say. */
    boardBox() {
      const r = drawing(), s = propOf('whiteboard').surface;
      return r.project ? boxOnScreen(r.project, { x0: s.x0, x1: s.x1, y0: s.y, y1: s.y, z0: s.z0, z1: s.z1 }) : null;
    },
  };
}
