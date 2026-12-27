// Ideas from the work that was left halfway: a task a restart or the machine cut short can go on where it was.
import { t } from '../../public/i18n.js';
import { ENVIRONMENT, failureCause } from '../humanize.js';
import { clip } from '../roles.js';

const RECENT = 7 * 24 * 3600_000;

/** @param tasks  () => the tasks (server/tasks.js) */
export const unfinishedIdeas = ({ tasks, now = () => Date.now() }) => ({ office }) => tasks()
  .filter((x) => x.office === office && x.status === 'failed' && now() - (x.updatedAt || 0) < RECENT && ENVIRONMENT.has(x.cause || failureCause(x.error)))
  .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3)
  .map((x) => ({ id: x.id, title: t('ideas.unfinished.title', { text: clip(x.title || x.text, 80) }), why: t('ideas.unfinished.why'), weight: 100, action: { type: 'resume', task: x.id } }));
