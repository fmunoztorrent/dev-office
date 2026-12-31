// A closed room: how the work somebody else asks for is done (a coworker, your boss, a guest). Whoever writes a request can
// ask for anything in it, and an agent could be talked into it; so the one that answers them has nothing of yours to tell. It
// has no tools (it cannot open a file, run a command, use a connection nor reach the network), it does not get your notes, your
// memory, your skills nor your hooks, it starts with no conversation, in an empty folder that is deleted after, and it keeps
// nothing. All it knows is what the character was told to do and what that person wrote.
//
// This is a wall and not an instruction, and it is proved, never supposed: each version of the agent is measured once before it
// answers anybody (server/sealed-probe.js), and every time it runs it has to say, before a word of it gets out, that it has nothing
// at hand (`readClosed`). So it holds or nothing is told: an agent that cannot be closed like this does not answer
// for others, and a character that needs something of yours to work cannot be lent (`lendOf`). What a character was told to do
// can be told to whoever asks: that is what you lend.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TALK } from '../character-sdk/index.js';
import { t } from '../public/i18n.js';
import { childEnv } from './tasks.js';
import { agentFailure } from './humanize.js';
import { probeSealed } from './sealed-probe.js';
import { answersBlock } from './works.js';

const OPEN_STEPS = new Set(['think', 'agent', 'notify', 'say', 'act']); // the steps of a recipe that read nothing of the office
const LATE_MS = 10 * 60_000, STILL_MS = 30_000, OUT = 2_000_000;
const ASKS = 'ASK:', AT_ONCE = 2; // how many work at the same time: what others ask for does not take your computer

/**
 * How a character made of data does its work for somebody else: { ok, ask }, or { ok: false } when it reads the office, the
 * archive, a source, or uses what your agents have. What is not known to be safe is not lent.
 */
export function lendOf(recipe) {
  const does = Array.isArray(recipe?.does) ? recipe.does : [], ask = does.filter((s) => s.do === 'think' || s.do === 'agent').map((s) => s.ask).join('\n\n');
  return ask && does.every((s) => OPEN_STEPS.has(s.do) && !s.uses?.length) ? { ok: true, ask } : { ok: false };
}

/**
 * How Claude Code starts with nothing of its user: every one of these flags is needed, and a version that does not know one
 * refuses to start (test/sealed.test.js; measured against what it sends to the model).
 */
export const sealedArgs = (system) => ['-p', '--safe-mode', '--restricted', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--output-format', 'stream-json', '--verbose', '--system-prompt', system];

/**
 * What a run told of itself, line by line: { text } only if it says that it started in its empty folder with no tool, connection,
 * command, skill nor plugin of anybody, no hook ran, nothing was used and it ended well. Whatever else, or anything missing, is { open }.
 */
export function readClosed(out, dir) {
  let init = null, end = null;
  const none = (v) => Array.isArray(v) && !v.length, no = (why) => ({ open: why, said: String(end?.result || '').slice(0, 2000) });
  for (const l of String(out).split('\n')) {
    if (!l.trim()) continue;
    let m;
    try { m = JSON.parse(l); } catch { return no('unreadable'); }
    if (m?.type === 'system' && /^hook/.test(m.subtype)) return no('hook');
    if (m?.type === 'system' && m.subtype === 'init') { if (init) return no('twice'); init = m; }
    if (['assistant', 'user'].includes(m?.type)) { const c = m.message?.content; if (!init || (Array.isArray(c) && c.some((x) => /tool/.test(x?.type)))) return no('used'); }
    if (m?.type === 'result') end = m;
  }
  if (!init || !end) return no('unsaid');
  if (![init.tools, init.mcp_servers, init.slash_commands, init.skills].every(none)) return no('tools');
  if (!Array.isArray(init.plugins) || init.plugins.some((p) => p?.path !== 'builtin')) return no('plugins');
  if (init.cwd !== dir) return no('folder');
  return end.is_error || end.subtype !== 'success' || typeof end.result !== 'string' ? no('failed') : { text: end.result.trim() };
}

/** @param find  () => the path of Claude Code here, or null: it is the one that can be closed like this */
export function createSealed({ find, run = spawn, lateMs = LATE_MS, atOnce = AT_ONCE, probe = probeSealed }) {
  let busy = 0, measured = null; // the version that was measured: { key, ok: a promise }
  /** Whether this very program was seen to close: another version is measured again, and one that failed too. */
  const closes = async (exe) => {
    const real = fs.realpathSync(exe), { size, mtimeMs } = fs.statSync(real), key = `${real} ${size} ${mtimeMs}`;
    if (measured?.key !== key) measured = { key, ok: probe(exe, sealedArgs('x')).then((r) => r.ok) };
    const ok = await measured.ok;
    if (!ok && measured?.key === key) measured = null;
    return ok;
  };
  const line = [];
  /** Waits its turn: → whether it came (false: nobody wants it any more). */
  const turn = (still, signal) => (signal?.aborted ? Promise.resolve(false) : busy < atOnce ? (busy++, Promise.resolve(true)) : new Promise((resolve) => {
    const beat = setInterval(still, STILL_MS), done = (mine) => { clearInterval(beat); signal?.removeEventListener('abort', gone); resolve(mine); };
    const go = () => done(true), gone = () => { line.splice(line.indexOf(go), 1); done(false); };
    signal?.addEventListener('abort', gone);
    line.push(go);
  }));
  const next = () => { const go = line.shift(); if (go) go(); else busy--; };
  const room = {
    async answer(who, request, ports = {}) {
      if (!(await turn(ports.still || (() => {}), ports.signal))) return null;
      try {
        const exe = find();
        if (!exe) return { say: 'fail', text: t('sealed.err.agent') };
        if (!(await closes(exe))) return { say: 'fail', text: t('sealed.err.open') };
        return await work.answer(exe, who, request, ports);
      } catch (e) { return { say: 'fail', text: e.message || '?' }; } finally { next(); }
    },
  };
  const work = {
    /** Answers a request (character-sdk/talk.js): → an Outcome. `who`: { name, ask }. It never throws. */
    answer(exe, who, request, { still = () => {}, signal } = {}) {
      return new Promise((resolve) => {
        let dir = null, out = '', err = '', child = null;
        const beat = setInterval(still, STILL_MS), late = setTimeout(() => end({ say: 'fail', text: t('sealed.err.late') }), lateMs);
        const stop = () => end(null);
        const end = (say) => {
          clearInterval(beat); clearTimeout(late);
          signal?.removeEventListener('abort', stop);
          if (child && child.exitCode === null) child.kill('SIGKILL');
          if (dir) try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* the system empties it */ }
          resolve(say);
        };
        if (signal?.aborted) return stop();
        signal?.addEventListener('abort', stop);
        try {
          dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sealed-')));
          child = run(exe, sealedArgs(t('sealed.system', { name: who.name, ask: who.ask })), { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], env: childEnv({ DEV_TEAM_OFFICE_BTW: '1', DEV_TEAM_OFFICE_LAUNCHED: '1' }) });
          child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8'); // (a letter may come in two pieces)
          child.stdout.on('data', (d) => { if (out.length < OUT) out += d; });
          child.stderr.on('data', (d) => { if (err.length < 20_000) err += d; });
          child.on('error', (e) => end({ say: 'fail', text: e.message }));
          child.on('close', (code) => {
            const told = readClosed(out, dir), said = told.text;
            if (code !== 0 || told.open === 'failed') return end({ say: 'fail', text: agentFailure(`${err}\n${told.said || ''}`).slice(0, TALK.reason) || t('sealed.err.agent') });
            if (told.open) return end({ say: 'fail', text: t('sealed.err.open') });
            if (!said) return end({ say: 'fail', text: t('sealed.err.agent') });
            const asks = said.startsWith(ASKS) && request.answers.length < TALK.asks;
            end(asks ? { say: 'ask', text: said.slice(ASKS.length).trim().slice(0, TALK.ask) || said } : { say: 'deliver', text: said.replace(ASKS, '').trim().slice(0, TALK.text) || said });
          });
          // (what they wrote goes in by the input, never as an argument: it cannot be taken for a flag)
          child.stdin.on('error', () => {});
          child.stdin.end([request.text, answersBlock(request.answers)].filter(Boolean).join('\n\n'));
        } catch (e) { end({ say: 'fail', text: e.message }); }
      });
    },
  };
  return room;
}
