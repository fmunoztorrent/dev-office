// The office itself: whether it is there, its whole state, what would be cut if it closed now, herdr's panes, and the
// messages of the socket's protocol over HTTP.
import { reply, result } from '../router.js';
import { MAIN_OFFICE } from '../store.js';
import { paneRole } from '../herdr.js';
import { t } from '../../public/i18n.js';

export function systemRoutes(route, { info, fullState, hub, clarify, company, herdr, trackPane, launchStartAgent, handleMessage }) {
  route('GET', '/v1/health', () => info());
  for (const at of ['/v1/state', '/api/state']) route('GET', at, ({ q }) => reply(200, fullState(q('office'))));
  // what would be cut if the office closed now (dev-team-office stop, restart and update wait for it)
  route('GET', '/v1/working', () => ({ tasks: [...hub.working(), ...clarify.working()] }));
  route('POST', '/v1/messages', async ({ body }) => result(handleMessage(await body())));
  route('POST', '/v1/commands', async ({ body }) => result(handleMessage({ ...(await body()), type: 'command' })));
  // herdr: the panes the office follows, and the ones an agent announces (`dev-team-office pane`)
  route('GET', '/v1/panes', () => (herdr ? herdr.status() : { available: false, panes: [] }));
  route('POST', '/v1/panes', async ({ body }) => {
    const b = await body();
    if (!b.pane) return { ok: false, error: t('err.paneMissing') };
    const where = (company.has(b.office) && b.office) || company.paneOffice.get(String(b.parent)) || company.officeForPath(b.cwd) || MAIN_OFFICE;
    const pane = { office: where, role: paneRole({ role: b.role, agent: b.agent, title: b.title, command: b.command }), title: b.title || b.command || b.agent || b.pane, agent: b.agent || null, kind: b.agent ? 'agent' : 'command', cwd: b.cwd || null };
    if (herdr) herdr.track(String(b.pane), pane);
    else trackPane({ ...pane, pane: String(b.pane) });
    return { office: where, role: pane.role };
  });
  route('POST', '/v1/herdr/launch', async ({ body }) => { const b = await body(); return result(await launchStartAgent({ cwd: b.cwd, agent: b.agent })); });
}
