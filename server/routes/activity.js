// The activity log (server/activity.js): its report (?days=30) and what you used of the office ({ what } or { list: [what] }).
import { reportText } from '../activity.js';

export function activityRoutes(route, { activity }) {
  route('GET', '/v1/activity', ({ q }) => { const r = activity.report({ days: q('days') }); return { ...r, text: reportText(r) }; });
  route('POST', '/v1/activity', async ({ body }) => { const b = await body(); return { n: (Array.isArray(b.list) ? b.list : [b.what]).slice(0, 50).filter((w) => activity.ui(w, b.office || null)).length }; });
}
