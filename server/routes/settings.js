// ⚙ Settings: the general ones, an office's look, the whole of them as a file, starting over, and what the zone's
// setting needs (the cities and the weather).
import { reply, result } from '../router.js';
import { exportSettings, importSettings } from '../settings-io.js';
import { findPlaces } from '../weather.js';
import { systemZone, zoneInfo } from '../../public/clock.js';

/** @param places  the city picker's search: false to not ask anyone, or { fetch } */
export function settingsRoutes(route, { store, company, valid, prefs, setPrefs, bus, herdr, mine, version, weatherOf, places, settingsImported, expertsChanged }) {
  route('GET', '/v1/settings', ({ q }) => {
    const id = valid(q('office'));
    return { office: { id, file: store.file, appearance: store.getAppearance(id), prefs: prefs() }, offices: company.list(), systemZone: systemZone(), herdr: herdr ? herdr.status() : { available: false } };
  });
  route('PUT', '/v1/settings', async ({ q, body }) => {
    const b = await body(), id = valid(b.office || q('office')), out = {};
    if (b.prefs) {
      const r = setPrefs(b.prefs);
      if (!r.ok) return r;
      out.prefs = r.prefs;
      if (r.applied) out.tools = r.applied;
    }
    if (b.appearance) {
      const r = store.setAppearance(b.appearance, id);
      if (!r.ok) return r;
      out.appearance = r.appearance;
      bus.emit('appearance', id, r.appearance);
    }
    return out;
  });
  // your settings as a JSON file (server/settings-io.js), to keep them or take them to another machine; ?skills=0: without your skills' files
  route('GET', '/v1/settings/export', ({ q, res }) => {
    const data = exportSettings(store, { app: version, home: mine.home, skills: q('skills') !== '0' });
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="dev-team-office-settings-${data.exportedAt.slice(0, 10)}.json"`, 'cache-control': 'no-store' });
    res.end(`${JSON.stringify(data, null, 2)}\n`);
  });
  // where the file's skills go: ?skills=global|repos|none and, for repos, &repos=<id or folder>,…
  route('POST', '/v1/settings/import', async ({ q, body }) => {
    const skills = { to: q('skills') || 'global', repos: (q('repos') || '').split(',').map((x) => x.trim()).filter(Boolean) };
    const out = importSettings(store, await body(), { mine, skills });
    if (out.ok) settingsImported(out);
    return result(out);
  });
  // start over what you choose (⚙ › System): { parts: ['prefs', 'look', 'company', 'activity', 'archive'] }
  route('POST', '/v1/reset', async ({ body }) => {
    const out = store.reset((await body()).parts);
    if (!out.ok) return out;
    settingsImported({ lang: store.getPrefs().lang });
    if (out.reset.includes('look')) expertsChanged();
    return out;
  });
  route('GET', '/v1/weather', ({ q }) => { const id = valid(q('office')), w = weatherOf(id); return { weather: w?.current || null, enabled: !!w?.enabled, office: id }; });
  // the city picker: the cities of a time zone's country that start with what was typed
  route('GET', '/v1/places', async ({ q }) => {
    const country = zoneInfo(q('timezone') || company.zoneOf(valid(q('office')))).country || null;
    if (places === false || !(places?.fetch || process.env.DEV_TEAM_OFFICE_WEATHER !== 'off')) return { places: [], country, offline: true };
    try { return { places: await findPlaces(q('q'), { country, fetch: places?.fetch }), country }; } catch (err) { return reply(200, { ok: true, places: [], country, offline: true, error: err.message }); }
  });
}
