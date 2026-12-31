// Getting around the office without going through anything, for an engine where somebody walks: what is in the way, a
// step that slides along it, and the way from one place to another. In the world's own units and floor (x, y), the ones
// of WORLD and of every actor of the scene; nothing here draws, so it is as good for a 2D engine as for a 3D one.
//
//   const ground = kit.groundOf(host.world);
//   me = kit.stepOn(me, dx, dy, ground);                       // you hold a key
//   const way = kit.wayTo(me, there, ground, { others });      // you point at somewhere; null: there is no way
//   me = kit.along(me, way, speed * seconds);                  // every frame, until the way is empty

/** How wide whoever walks is (a circle's radius), and the room other people keep around them. */
export const BODY = 9, ROOM = 18;
const LOW = 4;            // what is lower than this is stepped on (a rug)
const WALL = 14;          // how thick the wall behind the café is
const SQUARE = 9;         // the squares a way is looked for in
const ROUND = 26;         // how near a corner has to be to go around it without being told

const within = (v, a, b) => Math.min(b, Math.max(a, v));
const apart = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

/** Where one can walk: { floor, blocks, body }, all of them boxes { x0, x1, y0, y1 }. */
export function groundOf(world, { body = BODY } = {}) {
  const solid = (p) => !p.wall && !p.ceiling && p.kind !== 'room' && p.h >= LOW;
  const blocks = world.props.filter(solid).map((p) => ({ x0: p.x - p.w / 2, x1: p.x + p.w / 2, y0: p.y - p.d / 2, y1: p.y + p.d / 2 }));
  for (const r of world.rooms) {
    if (r.id === 'archive') blocks.push({ x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1 }); // (behind its glass)
    if (r.id === 'cafe') blocks.push({ x0: r.x0, x1: r.x1, y0: r.y0 - WALL, y1: r.y0 });
  }
  const back = Math.min(...world.rooms.map((r) => r.y0)), { x0, x1, y1 } = world.bounds;
  return { floor: { x0: x0 + body, x1: x1 - body, y0: back + body, y1: y1 - body }, blocks, body };
}

const blocked = (x, y, { blocks, body }) => blocks.some((b) => x > b.x0 - body && x < b.x1 + body && y > b.y0 - body && y < b.y1 + body);
/** Whether somebody fits at a point. */
export function fits({ x, y }, ground) {
  const f = ground.floor;
  return x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 && !blocked(x, y, ground);
}

/** Going around the corner in front of you, when you walk straight into something: a point beside you, or null. */
function aside(from, dx, dy, ground) {
  const upright = Math.abs(dy) >= Math.abs(dx), length = Math.hypot(dx, dy) * 0.7;
  const to = (side) => (upright ? { x: from.x + side, y: from.y } : { x: from.x, y: from.y + side });
  for (let off = 2; off <= ROUND; off += 2) {
    for (const sign of [1, -1]) {
      const beside = to(off * sign), past = { x: beside.x + (upright ? 0 : Math.sign(dx) * 4), y: beside.y + (upright ? Math.sign(dy) * 4 : 0) };
      if (!fits(beside, ground) || !fits(past, ground)) continue;
      const next = to(Math.min(off, length) * sign);
      if (fits(next, ground)) return next;
    }
  }
  return null;
}

/** A step: as far as it goes, sliding along what is in the way. Nothing is jumped over, however long the step is. */
export function stepOn(from, dx, dy, ground) {
  const wanted = Math.hypot(dx, dy);
  if (!(wanted > 0) || !Number.isFinite(wanted)) return { x: from.x, y: from.y };
  const { floor, body } = ground, inside = blocked(from.x, from.y, ground); // (somebody left inside something can walk out)
  const parts = Math.ceil(wanted / (body / 2));
  let { x, y } = from;
  for (let i = 0; i < parts; i++) {
    const nx = within(x + dx / parts, floor.x0, floor.x1);
    if (inside || !blocked(nx, y, ground)) x = nx;
    const ny = within(y + dy / parts, floor.y0, floor.y1);
    if (inside || !blocked(x, ny, ground)) y = ny;
  }
  const stopped = !inside && apart(from, { x, y }) < wanted / 4;
  return (stopped && aside(from, dx, dy, ground)) || { x, y };
}

/** Whether the segment from a to b goes through the inside of a box. */
function crosses(a, b, { x0, x1, y0, y1 }) {
  let from = 0, to = 1;
  for (const [start, move, low, high] of [[a.x, b.x - a.x, x0, x1], [a.y, b.y - a.y, y0, y1]]) {
    if (move === 0) { if (start <= low || start >= high) return false; continue; }
    const p = (low - start) / move, q = (high - start) / move;
    from = Math.max(from, Math.min(p, q)); to = Math.min(to, Math.max(p, q));
  }
  return to - from > 1e-9;
}
/** How near a segment passes to a point. */
function passes(a, b, p) {
  const dx = b.x - a.x, dy = b.y - a.y, long = dx * dx + dy * dy;
  const t = long ? within(((p.x - a.x) * dx + (p.y - a.y) * dy) / long, 0, 1) : 0;
  return apart({ x: a.x + dx * t, y: a.y + dy * t }, p);
}

/** What is still to look at, the most promising first (a binary heap). */
function queue() {
  const list = [], swap = (i, j) => { [list[i], list[j]] = [list[j], list[i]]; };
  return {
    get size() { return list.length; },
    add(cost, square) {
      let i = list.push({ cost, square }) - 1;
      for (let up; i > 0 && list[(up = (i - 1) >> 1)].cost > list[i].cost; i = up) swap(i, up);
    },
    next() {
      const first = list[0], last = list.pop();
      if (list.length) {
        list[0] = last;
        for (let i = 0; ;) {
          let small = i;
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < list.length && list[c].cost < list[small].cost) small = c;
          if (small === i) break;
          swap(i, small); i = small;
        }
      }
      return first.square;
    },
  };
}

/**
 * The way from a point to another: the points one goes by, without the first; null, there is none.
 * @param others  other people, { x, y }: nobody walks through them (the ones already beside you do not hold you)
 */
export function wayTo(from, to, ground, { others = [] } = {}) {
  const people = others.filter((o) => apart(o, from) >= ROOM);
  const open = (p) => fits(p, ground) && people.every((o) => apart(o, p) >= ROOM);
  const solid = ground.blocks.map((b) => ({ x0: b.x0 - ground.body, x1: b.x1 + ground.body, y0: b.y0 - ground.body, y1: b.y1 + ground.body }));
  /** Whether one can walk straight from a point to another: worked out, not looked at every so often, so no corner is cut. */
  const straight = (a, b) => !solid.some((box) => crosses(a, b, box)) && people.every((o) => passes(a, b, o) >= ROOM);
  if (!open(to)) return null;
  if (straight(from, to)) return [{ x: to.x, y: to.y }];

  const { floor } = ground, columns = Math.floor((floor.x1 - floor.x0) / SQUARE) + 1, rows = Math.floor((floor.y1 - floor.y0) / SQUARE) + 1;
  const point = (s) => ({ x: floor.x0 + (s % columns) * SQUARE, y: floor.y0 + Math.floor(s / columns) * SQUARE });
  const seen = new Map(), free = (s) => { if (!seen.has(s)) seen.set(s, open(point(s))); return seen.get(s); };
  /** The free squares around a point that it reaches in a straight line. */
  const around = (p) => {
    const c = Math.round((p.x - floor.x0) / SQUARE), r = Math.round((p.y - floor.y0) / SQUARE), out = [];
    for (let y = Math.max(0, r - 2); y <= Math.min(rows - 1, r + 2); y++) for (let x = Math.max(0, c - 2); x <= Math.min(columns - 1, c + 2); x++) {
      const s = y * columns + x;
      if (free(s) && straight(p, point(s))) out.push(s);
    }
    return out;
  };
  const ends = new Set(around(to)), cost = new Map(), before = new Map(), done = new Set(), todo = queue();
  if (!ends.size) return null;
  for (const s of around(from)) { cost.set(s, apart(from, point(s))); todo.add(cost.get(s) + apart(point(s), to), s); }

  let last = null;
  while (todo.size && last === null) {
    const s = todo.next();
    if (done.has(s)) continue;
    done.add(s);
    if (ends.has(s)) { last = s; break; }
    const c = s % columns, r = Math.floor(s / columns);
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
      if ((!x && !y) || c + x < 0 || c + x >= columns || r + y < 0 || r + y >= rows) continue;
      const n = s + y * columns + x;
      if (done.has(n) || !free(n)) continue;
      if (x && y && !(free(s + x) && free(s + y * columns))) continue; // (a corner is gone around, never across)
      const now = cost.get(s) + Math.hypot(x, y) * SQUARE;
      if (now >= (cost.get(n) ?? Infinity)) continue;
      cost.set(n, now); before.set(n, s);
      todo.add(now + apart(point(n), to), n);
    }
  }
  if (last === null) return null;
  const squares = [{ x: to.x, y: to.y }];
  for (let s = last; s !== undefined; s = before.get(s)) squares.push(point(s));
  squares.reverse();
  // people walk in straight lines, not from square to square: each time, the farthest point in sight
  const way = [];
  for (let here = from, i = 0; i < squares.length;) {
    let j = squares.length - 1;
    while (j > i && !straight(here, squares[j])) j--;
    here = squares[j]; way.push(here); i = j + 1;
  }
  return way;
}

/** Goes `distance` along a way, taking out of it the points already passed: { x, y, heading } (radians, 0 to the right; null, still). */
export function along(from, way, distance) {
  let { x, y } = from, left = distance, heading = null;
  while (way.length && left > 0) {
    const next = way[0], d = apart({ x, y }, next);
    if (d > 1e-6) heading = Math.atan2(next.y - y, next.x - x);
    if (d > left) { x += ((next.x - x) * left) / d; y += ((next.y - y) * left) / d; break; }
    ({ x, y } = next); left -= d; way.shift();
  }
  return { x, y, heading };
}
