// The weather of each office: the ones in the same city share it, and the ones nobody uses any more stop asking.
import { EventEmitter } from 'node:events';
import { Weather } from './weather.js';
import { zoneInfo } from '../public/clock.js';

const HERE = () => process.env.DEV_TEAM_OFFICE_LOCATION;

export class OfficeWeathers {
  #by = new Map(); // where → Weather
  #shared = null;

  /**
   * @param options  false to not ask for it, Weather's options, or an instance (the same one for every office)
   * @param on       () => is it on in the settings?
   * @param changed  (office, current): an office's weather is another one
   */
  constructor({ company, options, on, say = () => {}, changed = () => {} }) {
    Object.assign(this, { company, options, on, say, changed });
    if (options instanceof EventEmitter) {
      this.#shared = options;
      options.on('change', (cur) => { for (const id of company.ids()) changed(id, cur); });
      options.start();
    }
  }

  #where(id) { return this.company.locationOf(id) || HERE() || this.company.zoneOf(id); }

  /** An office's weather (it starts asking for it the first time), or null when it is off. */
  of(id) {
    if (this.options === false || !this.on()) return null;
    if (this.#shared) return this.#shared;
    const key = this.#where(id);
    if (this.#by.has(key)) return this.#by.get(key);
    const tz = this.company.zoneOf(id), z = zoneInfo(tz), own = this.company.locationOf(id) || HERE();
    // without its own location: the coordinates of its time zone's city (no geocoding)
    const w = new Weather({ log: (m) => this.say(m), ...(this.options || {}), timezone: tz, location: own || (Number.isFinite(z.lat) ? `${z.lat},${z.lon}` : undefined), place: own ? undefined : z.city });
    w.on('change', (cur) => { for (const x of this.company.ids()) if (this.#where(x) === key) this.changed(x, cur); });
    this.#by.set(key, w);
    w.start();
    return w;
  }

  /** After changing zones, locations or the setting: drops the ones no longer used and tells every office. */
  refresh() {
    const ids = this.company.ids(), used = new Set(this.on() && this.options !== false && !this.#shared ? ids.map((id) => this.#where(id)) : []);
    for (const [key, w] of this.#by) if (!used.has(key)) { w.stop(); this.#by.delete(key); }
    for (const id of ids) this.changed(id, this.of(id)?.current || null);
  }

  stop() { for (const w of this.#by.values()) w.stop(); this.#shared?.stop?.(); }
}
