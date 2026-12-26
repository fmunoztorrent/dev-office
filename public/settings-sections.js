// The sections of the settings area (settings-ui.js), in the menu's order: [group, [sections…]], and what each one
// shows: its parts, in order (SETTINGS_PARTS). Their names, what each one is for and the words the search finds them
// by are in the locales (settings.groups, settings.nav, settings.desc, settings.words; a part's heading,
// settings.parts). A section's address is #settings/<id>; a page inside it, #settings/<id>/<page> (a plugin's own
// settings, a department's characters: SETTINGS_PAGES). The addresses of before go to where their part is now
// (SETTINGS_MOVED).

export const SETTINGS_GROUPS = [
  ['office', ['general']],
  ['company', ['company', 'plugins', 'repos', 'architecture']],
  ['agents', ['models', 'archive', 'terminal']],
  ['yours', ['mine']],
  ['system', ['system']],
];
export const SETTINGS_SECTIONS = SETTINGS_GROUPS.flatMap(([, ids]) => ids);

/** What each section draws, part by part (each part, one renderer of settings-ui.js). */
export const SETTINGS_PARTS = {
  general: ['general', 'game'],
  company: ['company', 'autonomy'],
  plugins: ['plugins', 'engines'],
  repos: ['repos'],
  architecture: ['architecture', 'infra'],
  models: ['models', 'intelligence', 'context', 'embeddings'],
  archive: ['archive'],
  terminal: ['terminal'],
  mine: ['mine'],
  system: ['backup', 'about'],
};

/** The pages inside a section that are not a plugin's: their parts. */
export const SETTINGS_PAGES = { company: { people: ['look'] } };

/** The sections of before → [section, page] where their part is now. */
export const SETTINGS_MOVED = {
  offices: ['company'], projects: ['company'], game: ['general'], autonomy: ['company'], look: ['company', 'people'],
  infra: ['architecture'], context: ['models'], intelligence: ['models'], backup: ['system'], about: ['system'],
  tools: ['plugins'], spend: ['plugins'], experts: ['plugins'],
};

/** The parts a section (and a page of it) draws. */
export function partsOf(section, page = null) {
  if (page && SETTINGS_PAGES[section]?.[page]) return SETTINGS_PAGES[section][page];
  if (page && section === 'plugins') return ['plugin'];
  return SETTINGS_PARTS[section] || [];
}
