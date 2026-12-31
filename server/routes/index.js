// Every route the office answers, by feature: a new one is its file here and a line in FEATURES. Each feature names what
// it needs of the office (server/server.js lends it) and knows nothing of the others.
import { Router } from '../router.js';
import { activityRoutes } from './activity.js';
import { addonRoutes } from './addons.js';
import { agentRoutes } from './agents.js';
import { appRoutes } from './apps.js';
import { archiveRoutes } from './archive.js';
import { crewRoutes } from './crew.js';
import { directiveRoutes } from './directives.js';
import { e2eRoutes } from './e2e.js';
import { eventRoutes } from './events.js';
import { expertRoutes } from './experts.js';
import { guestRoutes } from './guests.js';
import { ideasRoutes } from './ideas.js';
import { loopRoutes } from './loops.js';
import { mapRoutes } from './map.js';
import { modelRoutes } from './models.js';
import { officeRoutes } from './offices.js';
import { orgRoutes } from './orgs.js';
import { peerRoutes } from './peers.js';
import { pluginRoutes } from './plugins.js';
import { screenRoutes } from './screens.js';
import { settingsRoutes } from './settings.js';
import { spaceRoutes } from './space.js';
import { sourceRoutes } from './sources.js';
import { systemRoutes } from './system.js';
import { taskRoutes } from './tasks.js';
import { waitingRoutes } from './waiting.js';
import { workshopRoutes } from './workshop.js';

export const FEATURES = [
  systemRoutes, eventRoutes, settingsRoutes, officeRoutes, agentRoutes, taskRoutes, waitingRoutes, ideasRoutes, directiveRoutes, mapRoutes,
  archiveRoutes, expertRoutes, loopRoutes, pluginRoutes, crewRoutes, workshopRoutes, sourceRoutes, modelRoutes, activityRoutes, e2eRoutes, addonRoutes, orgRoutes, guestRoutes, peerRoutes, appRoutes, screenRoutes, spaceRoutes,
];

/** The router of an office: `lent` is what it lends its features. */
export const officeRouter = (lent) => FEATURES.reduce((router, feature) => router.use(feature, lent), new Router());

/** The table alone, without an office: [{ method, pattern }], to document it and to say who may use each one. */
export function routeTable() {
  const router = new Router();
  for (const feature of FEATURES) feature(router.route, {});
  return router.all().map(({ method, pattern, re }) => ({ method, pattern, re: re || null }));
}
