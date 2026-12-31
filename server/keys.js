// The keys a plugin needs (plugin.json `needs.keys`): you type each one on the computer and the system's keychain keeps it
// (macOS: Keychain; Linux: the secret service, with secret-tool). Without one, a file next to the database that only your
// user can read. The database knows which keys there are and where, never a value; no route, message or log gives one back.
//
// A value goes to those programs by their input, never in their arguments (any program can read those), and as base64, so it
// comes back exactly as it was. Each office has its own entries: a test one never sees yours.

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { which } from '../integrations/common/devteam.mjs';
import { t } from '../public/i18n.js';

const SERVICE = 'dev-team-office';
export const KEY_MAX = 2000;
const WAIT_MS = 60_000; // (a locked keychain asks you for it)
const wrap = (v) => Buffer.from(v, 'utf8').toString('base64');
const open = (v) => Buffer.from(String(v).trim(), 'base64').toString('utf8');

function runTool(cmd, args, input = '') {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'ignore'], timeout: WAIT_MS });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', () => resolve({ code: 1, out: '' }));
    child.on('close', (code) => resolve({ code: code ?? 1, out }));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

/** The keychain of each system: { set(name, value), get(name) → value | null, remove(name) }. */
const KEYCHAINS = {
  darwin: ({ run, keychain }) => ({
    set: (name, v) => run('security', ['-i'], `add-generic-password -U -s ${SERVICE} -a ${name} -w ${wrap(v)}${keychain ? ` "${keychain}"` : ''}\n`),
    get: async (name) => { const r = await run('security', ['find-generic-password', '-s', SERVICE, '-a', name, '-w', ...(keychain ? [keychain] : [])]); return r.code === 0 && r.out.trim() ? open(r.out) : null; },
    remove: (name) => run('security', ['delete-generic-password', '-s', SERVICE, '-a', name, ...(keychain ? [keychain] : [])]),
  }),
  linux: ({ run }) => ({
    set: (name, v) => run('secret-tool', ['store', '--label', 'Dev Team Office', 'service', SERVICE, 'account', name], wrap(v)),
    get: async (name) => { const r = await run('secret-tool', ['lookup', 'service', SERVICE, 'account', name]); return r.code === 0 && r.out.trim() ? open(r.out) : null; },
    remove: (name) => run('secret-tool', ['clear', 'service', SERVICE, 'account', name]),
  }),
};
const TOOL = { darwin: 'security', linux: 'secret-tool' };

/** A file only your user can read, written whole or not at all. */
const inFile = (file) => {
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (err) { if (err.code === 'ENOENT') return {}; throw err; } };
  const write = (all) => { const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(all), { mode: 0o600 }); fs.renameSync(tmp, file); };
  return {
    set: (name, v) => write({ ...read(), [name]: wrap(v) }),
    get: (name) => { const v = read()[name]; return v ? open(v) : null; },
    remove: (name) => { const all = read(); if (name in all) { delete all[name]; write(all); } },
  };
};
const inMemory = (map = new Map()) => ({ set: (n, v) => { map.set(n, v); }, get: (n) => map.get(n) ?? null, remove: (n) => { map.delete(n); } });

/**
 * @param store     the database: which keys there are, and where (table plugin_keys)
 * @param place     'keychain' (what suits this system), 'file' or 'memory'; an office with its database in memory never leaves it
 * @param keychain  another keychain's file (macOS), for a test
 */
export function createKeys({ store, place = process.env.DEV_TEAM_OFFICE_KEYS || 'keychain', platform = process.platform, find = which, run = runTool, keychain = null }) {
  const db = store.file && store.file !== ':memory:' ? path.resolve(store.file) : null;
  const places = { memory: inMemory() };
  if (db) {
    places.file = inFile(path.join(path.dirname(db), 'keys.json'));
    if (place === 'keychain' && KEYCHAINS[platform] && find(TOOL[platform])) places.keychain = KEYCHAINS[platform]({ run, keychain });
  }
  const order = db ? ['keychain', 'file'].filter((p) => places[p] && (p === 'file' || place !== 'file')) : ['memory'];
  const office = crypto.createHash('sha256').update(db || '').digest('hex').slice(0, 12);
  const name = (plugin, key) => `${office}.${plugin}.${key}`; // (ids: a-z, 0-9 and -)
  const at = (plugin, key) => { const p = store.keyPlace(plugin, key); return p && places[p] ? places[p] : null; };

  const vault = {
    has: (plugin, key) => !!store.keyPlace(plugin, key),
    async get(plugin, key) {
      const from = at(plugin, key);
      if (!from) return null;
      try { return await from.get(name(plugin, key)); } catch { return null; }
    },
    /** Keeps it, and looks that it is really there: { ok, place } or { ok: false, status, error }. */
    async set(plugin, key, value) {
      const v = typeof value === 'string' ? value.trim() : '';
      if (!v || v.length > KEY_MAX) return { ok: false, status: 400, error: t(v ? 'keys.err.long' : 'keys.err.empty', { n: KEY_MAX }) };
      for (const p of order) {
        try {
          await places[p].set(name(plugin, key), v);
          if (await places[p].get(name(plugin, key)) !== v) continue;
        } catch { continue; }
        const before = store.keyPlace(plugin, key);
        if (before && before !== p) await vault.remove(plugin, key);
        store.saveKeyPlace(plugin, key, p);
        return { ok: true, place: p };
      }
      return { ok: false, status: 500, error: t('keys.err.save') };
    },
    async remove(plugin, key) {
      const from = at(plugin, key);
      store.saveKeyPlace(plugin, key, null);
      try { await from?.remove(name(plugin, key)); } catch { /* it was not there any more */ }
      return { ok: true };
    },
    /** All of a plugin's, when its data goes. */
    async drop(plugin) { for (const key of store.keysOf(plugin)) await vault.remove(plugin, key); },
  };
  return vault;
}
