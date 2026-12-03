#!/usr/bin/env node
// Antigravity hook -> Dev Team Office. Antigravity calls this script on its lifecycle events
// (SessionStart, PreInvocation, PostToolUse, Stop) with camelCase JSON on stdin; here it is only
// forwarded to the office, which draws it. PreToolUse is omitted so permissions are never altered.
//
// Installed by `dev-team-office setup` (or `install antigravity`): wired into ~/.gemini/config/hooks.json.
//
// It never breaks Antigravity: it always prints `{}` on stdout (Antigravity's hook JSON contract),
// never alters permissions or blocks execution, and exits with 0 on any error.

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const SOCK = process.env.DEV_TEAM_OFFICE_SOCKET || path.join(os.homedir(), '.dev-team-office', 'office.sock');
const URL_BASE = (process.env.DEV_TEAM_OFFICE_URL || 'http://127.0.0.1:4317').replace(/\/$/, '');
// This session's office (team), if the office opened it, and its herdr pane.
const WHERE = {
  ...(process.env.DEV_TEAM_OFFICE_OFFICE ? { devteam_office: process.env.DEV_TEAM_OFFICE_OFFICE } : {}),
  ...(process.env.HERDR_PANE_ID ? { herdr_pane: process.env.HERDR_PANE_ID } : {}),
};

function post(route, body, timeoutMs = 1500) {
  const data = JSON.stringify(body);
  if (fs.existsSync(SOCK)) {
    return new Promise((resolve) => {
      const req = http.request({ socketPath: SOCK, path: route, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }, timeout: timeoutMs }, (res) => {
        res.resume();
        res.on('end', resolve);
      });
      req.on('error', resolve);
      req.on('timeout', () => { req.destroy(); resolve(); });
      req.end(data);
    });
  }
  return fetch(`${URL_BASE}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: data, signal: AbortSignal.timeout(timeoutMs) })
    .then((r) => r.arrayBuffer()).catch(() => {});
}

const readStdin = () => new Promise((resolve) => {
  let s = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => { s += d; });
  process.stdin.on('end', () => resolve(s));
  process.stdin.on('error', () => resolve(s));
});

async function main() {
  // A side question (btw) launched by the office: not the team's work, not reported.
  if (process.env.DEV_TEAM_OFFICE_BTW) return;
  const input = JSON.parse((await readStdin()) || '{}');
  if (!(input.conversationId || input.session_id) || !(input.hookEventName || input.hook_event_name)) return;
  // Strip local paths not needed by the office and cap long error strings.
  const { transcriptPath, artifactDirectoryPath, error, ...rest } = input;
  const err = typeof error === 'string' && error.length > 0 ? { error: error.slice(0, 300) } : {};
  await post('/v1/events/antigravity', { ...rest, ...err, ...WHERE });
}

main().catch(() => {}).finally(() => {
  process.stdout.write('{}\n');
  process.exit(0);
});
