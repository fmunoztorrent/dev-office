// The antenna: the office's side of a relay on the internet (integrations/relay/relay.mjs). A data source of kind
// `relay` is a cable of the switch; while it is plugged in, the office connects to its relay from the inside
// (outbound: no port is opened on this machine) and takes what arrived:
//
//   - a remote session's hook events (Claude Code in the cloud): replayed to this office's own routes, so they
//     show like any local session's;
//   - what Claude Duet (or any MCP client of the relay) tells it: a line in the log;
//   - what it asks for: a request you accept or discard (the switch's dialog). Nothing runs by itself: accepted,
//     it goes to the manager like the whiteboard's «New brief».
//   - what your guests ask, when you invited somebody (`guests`): each call goes to their door (server/guest-door.js)
//     and its answer back. With nobody invited the relay has no door either.
//
// Every 30 s it also tells the relay what the office is doing (office_status), in English: it is for an agent.
//
// The source's own read (the `relay` driver in sources.js) is a peek at what the relay holds, raw.

import { EventEmitter } from 'node:events';
import path from 'node:path';
import { t } from '../public/i18n.js';
import { expand } from './sources.js';

const WAIT_S = 25;
const BACKOFF = [2_000, 5_000, 15_000, 30_000, 60_000];

const relayBase = (url) => String(url || '').replace(/\/+$/, '');

export class Antenna extends EventEmitter {
  /**
   * `sources`: the switch (server/sources.js). `local(route, body)`: posts to this office's own API (the replayed
   * hook events). `brief({ text, office, from })`: an accepted request (the whiteboard's «New brief»).
   * `status()`: what the office is doing, in words. `say(text)`: a line in the log.
   * `guests`: { any(): somebody is invited, door(call) } (null: nobody comes in this way).
   */
  constructor({ sources, local, brief, status = () => '', say = () => {}, guests = null, env = sources?.env || process.env, fetch: f = globalThis.fetch, wait = WAIT_S, every = 30_000, backoff = BACKOFF } = {}) {
    super();
    Object.assign(this, { sources, local, brief, status, say, guests, env, fetch: f, wait, every, backoff });
    this.loops = new Map();     // source id → { ctl, seq, fails, config }
    this.pending = new Map();   // `${source}:${id}` → { key, source, id, text, project, from, at }
    this.stopped = false;
    this.onChange = () => this.sync();
    sources.on('change', this.onChange);
    this.timer = every > 0 ? setInterval(() => this.tell(), every) : null;
    this.timer?.unref?.();
  }

  /** Starts a loop for each plugged-in relay and stops the rest. */
  sync() {
    if (this.stopped) return;
    const want = new Map(this.sources.list().filter((s) => s.kind === 'relay' && s.plugged).map((s) => [s.id, s]));
    for (const [id, l] of this.loops) {
      const s = want.get(id);
      if (!s || JSON.stringify(s.config) !== l.config) { l.ctl.abort(); this.loops.delete(id); }
    }
    for (const [id, s] of want) if (!this.loops.has(id)) this.#start(s);
    // what a source that is no longer plugged asked for goes with it
    let gone = false;
    for (const [k, r] of this.pending) if (!want.has(r.source)) { this.pending.delete(k); gone = true; }
    if (gone) this.emit('change', this.requests());
  }

  #config(s) {
    const c = expand(s.config, this.env);
    return { base: relayBase(c.url), key: encodeURIComponent(String(c.key || '')) };
  }

  #start(s) {
    const l = { ctl: new AbortController(), seq: 0, fails: 0, config: JSON.stringify(s.config) };
    this.loops.set(s.id, l);
    const run = async () => {
      while (!l.ctl.signal.aborted && !this.stopped) {
        const { base, key } = this.#config(s);
        try {
          const res = await this.fetch(`${base}/o/${key}/next?after=${l.seq}&wait=${this.wait}&guests=${this.guests?.any() ? 1 : 0}`, { signal: AbortSignal.any([l.ctl.signal, AbortSignal.timeout((this.wait + 15) * 1000)]) });
          if (!res.ok) throw new Error(res.status === 404 ? t('antenna.err.key') : `HTTP ${res.status}`);
          const body = await res.json();
          const first = l.fails > 0 || !l.connected;
          l.fails = 0; l.connected = true;
          if (first) this.sources.note(s.id, { ok: true, by: 'antenna' });
          l.guestDoor = body.guests !== undefined;
          // (never waited for: a guest does not stop what else arrives, nor the other way round)
          for (const call of body.calls || []) this.#answer(s, call);
          for (const item of body.items || []) await this.#take(s, item);
          if (body.items?.length) this.sources.note(s.id, { ok: true, bytes: JSON.stringify(body.items).length, by: 'antenna' });
          l.seq = body.seq ?? l.seq;
        } catch (err) {
          if (l.ctl.signal.aborted || this.stopped) return;
          const ms = this.backoff[Math.min(l.fails++, this.backoff.length - 1)];
          if (l.fails === 1 || l.fails % 10 === 0) this.sources.note(s.id, { ok: false, error: err.message, by: 'antenna' });
          await new Promise((r) => { const tm = setTimeout(r, ms); l.ctl.signal.addEventListener('abort', () => { clearTimeout(tm); r(); }, { once: true }); });
        }
      }
    };
    run();
  }

  #tellRelay(s, what, body) {
    const { base, key } = this.#config(s);
    return this.fetch(`${base}/o/${key}/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) }).catch(() => {});
  }

  /** A guest's call: what their door says, back to the relay that holds them. */
  #answer(s, call) {
    if (!this.guests || typeof call?.id !== 'string') return;
    const { method, path: at, token, body } = call;
    let out;
    try { out = this.guests.door({ method, path: at, token, body: String(body ?? '') }); } catch { out = { status: 500, type: 'application/json', body: '{"ok":false}' }; } // (it never stops what else arrives)
    this.#tellRelay(s, 'reply', { id: call.id, status: out.status, type: out.type, body: Buffer.from(out.body).toString('base64') });
  }

  /** Somebody was invited, or nobody is any more: the relay opens its door, or closes it, right away. */
  guestsChanged() { for (const id of this.loops.keys()) { const s = this.sources.get(id); if (s && this.loops.get(id).guestDoor) this.#tellRelay(s, 'guests', { open: !!this.guests?.any() }); } }

  /** Where a guest comes in from the internet: the address of a connected relay with a door (never one that sends their key in the clear). */
  guestBase() {
    for (const [id, l] of this.loops) {
      const s = l.connected && !l.fails && l.guestDoor && this.sources.get(id), base = s && this.#config(s).base;
      if (base && /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)(:|$))/.test(base)) return base;
    }
    return null;
  }

  async #take(s, item) {
    if (item.type === 'event' && /^\/v1\/(events(\/[\w.-]{1,40})?|hooks\/claude-code)$/.test(item.route || '')) {
      // a remote session's hook: as if it had posted here (its answer, a Stop decision, stays here)
      const mark = (p) => (p && typeof p === 'object' && !Array.isArray(p) ? { ...p, devteam_remote: s.id } : p);
      try { await this.local(item.route, Array.isArray(item.payload) ? item.payload.map(mark) : mark(item.payload || {})); } catch {}
      return;
    }
    if (item.type === 'report') {
      this.say(t('antenna.report', { from: item.from || s.name, text: String(item.text || '').slice(0, 500), project: item.project ? ` · ${item.project}` : '' }));
      return;
    }
    if (item.type === 'request') {
      const key = `${s.id}:${item.id}`;
      if (this.pending.has(key)) return;
      this.pending.set(key, { key, source: s.id, office: s.office || null, id: item.id, text: String(item.text || '').slice(0, 4000), project: item.project || null, from: item.from || s.name, at: item.at || Date.now() });
      this.say(t('antenna.request', { from: item.from || s.name, text: String(item.text || '').slice(0, 140) }));
      this.emit('change', this.requests());
    }
  }

  /** The requests waiting for you, oldest first. */
  requests() { return [...this.pending.values()].sort((a, b) => a.at - b.at); }

  /** Accepts (the manager sends it where it goes) or discards a request; the relay learns its fate. */
  async decide(key, accept) {
    const r = this.pending.get(key);
    if (!r) return { ok: false, status: 404, error: t('antenna.err.request') };
    let out = { ok: true };
    if (accept) {
      out = await this.brief({ text: r.project && !r.text.includes(r.project) ? `${r.text} (${r.project})` : r.text, office: r.office || 'main', from: `📡 ${r.from}` });
      if (!out?.ok) out = { ok: false, error: out?.error || t('antenna.err.brief') };
    }
    const status = !accept ? 'discarded' : out.ok ? 'accepted' : 'failed';
    const note = !accept ? null : out.ok ? (out.target ? `sent to ${out.target}` : 'sent') : out.error;
    if (accept && !out.ok) return { ok: false, status: 400, error: out.error, request: r };
    this.pending.delete(key);
    this.emit('change', this.requests());
    this.say(t(accept ? 'antenna.accepted' : 'antenna.discarded', { from: r.from, text: r.text.slice(0, 100), target: out.target || '' }));
    const s = this.sources.get(r.source);
    if (s) {
      const { base, key: k } = this.#config(s);
      this.fetch(`${base}/o/${k}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: r.id, status, note }), signal: AbortSignal.timeout(10_000) }).catch(() => {});
    }
    return { ok: true, status, target: out.target || null, task: out.task || null };
  }

  /** Tells each connected relay what the office is doing (office_status). */
  async tell() {
    if (!this.loops.size) return;
    let text = '';
    try { text = String(this.status() || '').slice(0, 8000); } catch { return; }
    for (const id of this.loops.keys()) {
      const s = this.sources.get(id);
      if (!s || !this.loops.get(id)?.connected) continue;
      const { base, key } = this.#config(s);
      await this.fetch(`${base}/o/${key}/status`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(10_000) }).catch(() => {});
    }
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.sources.off('change', this.onChange);
    for (const l of this.loops.values()) l.ctl.abort();
    this.loops.clear();
  }
}

/** What the office is doing, in English (office_status): its sessions at work and what waits for the user. */
export function officeStatus({ company, prompts = () => 0, now = Date.now() } = {}) {
  const lines = [];
  for (const o of company.list()) {
    const office = company.offices.get(o.id);
    if (!office) continue;
    const live = [...office.sessions.values()].filter((s) => s.id !== 'office' && s.status !== 'ended' && now - s.lastAt < 30 * 60_000);
    const waiting = prompts(o.id);
    if (!live.length && !waiting) continue;
    lines.push(`${o.name}:`);
    for (const s of live) {
      const where = s.cwd ? path.basename(s.cwd) : '';
      const turn = s.turn ? ` · ${s.turn}${s.phase ? ` (${s.phase})` : ''}` : '';
      const mins = Math.round((now - s.lastAt) / 60_000);
      lines.push(`- ${s.source}${where ? ` in ${where}` : ''}${s.title ? `: ${s.title}` : ''}${turn} · ${mins ? `${mins} min ago` : 'now'}`);
    }
    if (waiting) lines.push(`- ${waiting} question(s) waiting for the user`);
  }
  return lines.length ? lines.join('\n') : 'The office is on and quiet: no agent is working now.';
}
