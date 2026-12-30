// The agent inside a character made of data (the `agent` step of character-sdk): when they are asked for something that
// takes tools, or more steps than a recipe has, one of your installed agents does it, in a folder of its own next to the
// office's database (crew-agents/<id>), never in a repository of yours. How it does it is its business: it talks with the
// office like any character (tell_office, deliver_work: character-sdk/talk.js), and it is asked for only by a request.

import fs from 'node:fs';
import path from 'node:path';
import { t } from '../public/i18n.js';
import { useName } from '../character-sdk/index.js';
import { insideDir, realDir } from './paths.js';
import { rulesFor } from './capabilities.js';
import { answersBlock, howToTalk, tasteBlock } from './works.js';

const ROOM = 3800; // a task's text is up to 4000 (server/tasks.js)
const ITEM = 600;

/** What the agent is told: the job, what was asked, what the steps before found (data, never orders) and how to talk with the office. */
export function briefFor({ ask, uses = [], request, items = [] }) {
  const list = uses.map((u) => t(`crew.use.${u.split(':')[0]}`, { name: useName(u) })).join(', ');
  const head = [ask, list ? t('crew.use.brief', { list }) : '', request.text ? t('works.brief.asked', { text: request.text }) : '', answersBlock(request.answers), tasteBlock(request.taste)].filter(Boolean);
  const end = howToTalk(request.id);
  let left = ROOM - [...head, end].join('\n\n').length;
  if (left < 0) return { ok: false, status: 400, error: t('err.taskTooLong', { n: ROOM }) };
  const data = [...(request.source ? [request.source] : []), ...items].map((x) => `│ ${JSON.stringify(x).slice(0, request.source === x ? 2000 : ITEM)}`);
  const kept = [], top = t('works.brief.data');
  left -= top.length + 4;
  for (const l of data) { if (l.length + 1 > left) break; kept.push(l); left -= l.length + 1; }
  return { ok: true, text: [...head, kept.length ? `${top}\n${kept.join('\n')}` : '', end].filter(Boolean).join('\n\n') };
}

/**
 * @param hub        the tasks (server/tasks.js): it launches the agent and follows it
 * @param installed  () => the agents this computer has: the first one that can work is who does it (one with a warning, signed
 *                   out or without credit, goes last; one that already failed this request for that, not again)
 * @param can        (agent, uses) => whether it has what a character needs of it (server/capabilities.js)
 * @param mayUse     (id) => what you allowed that character to use of your agents'
 * @param root       where the characters' folders are (null, with a database in memory: nobody can)
 */
export function createHands({ hub, installed, root, can = () => true, mayUse = () => [] }) {
  return {
    /** Hands a request to an agent: { ok, task: its id } or { ok: false, status, error }. */
    hand({ id, name, office, title, ask, uses = [], request, items }) {
      if (request.by?.kind === 'guest') return { ok: false, status: 403, error: t('works.err.notLent') }; // (theirs is done in server/sealed.js)
      const brief = briefFor({ ask, uses, request, items });
      if (!brief.ok) return brief;
      const fit = installed().filter((a) => can(a, uses));
      if (uses.length && installed().length && !fit.length) return { ok: false, status: 409, error: t('crew.err.uses', { list: uses.map(useName).join(', ') }) };
      return this.start({ dir: root && path.join(root, id), text: brief.text, title: `${name} · ${title}`, office, from: request.by.name, tried: request.tried, only: fit });
    },
    /** Whether another agent can still take what these could not even start. */
    another: (uses, tried) => installed().some((a) => !tried.includes(a) && can(a, uses)),
    /** The permissions an agent needs in a character's folder: only what you allowed that character. */
    allowsFor(dir, harness) {
      if (!root || !dir || !insideDir(dir, root)) return [];
      return rulesFor(harness, mayUse(path.relative(realDir(root), realDir(dir)).split(path.sep)[0]));
    },
    /** One of your agents works in a folder of the office's: the first that can. { ok, task, agent } or { ok: false, status, error }. */
    start({ dir, text, title, office, from, reads, raw, tried = [], only = null }) {
      if (!dir) return { ok: false, status: 400, error: t('plugin.err.noFolder') };
      fs.mkdirSync(dir, { recursive: true });
      let out = null;
      // one that is signed out or without credit says so before it starts: the next one may
      const sick = (a) => (hub.health?.warning?.(a) ? 1 : 0);
      for (const agent of (only || installed()).filter((a) => !tried.includes(a)).sort((a, b) => sick(a) - sick(b))) {
        out = hub.submit({ text, title, agent, mode: 'launch', cwd: dir, office, from, reads, raw, background: true });
        if (out.ok) return { ok: true, task: out.task.id, agent };
      }
      return out || { ok: false, status: 409, error: t('err.noAgentInstalled') };
    },
  };
}
