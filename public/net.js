// Why a request to the office failed, said to a person: the browser's "Failed to fetch" means the
// office did not answer (stopped, or restarting), and a body that is not JSON means something else
// answered (an older office, a proxy). Anything else keeps its own message.

import { t } from './i18n.js';

/** A request that failed, as an answer. `away`: nobody was there to answer (it may be asked again). */
export const failed = (err) => ({ ok: false, error: netError(err), away: err instanceof TypeError });

/** A fetch's error in words. */
export function netError(err) {
  if (err instanceof TypeError && /fetch|network|load failed/i.test(String(err.message))) return t('conn.unreachable');
  if (err instanceof SyntaxError) return t('conn.badAnswer');
  return String(err?.message || err || '?');
}
