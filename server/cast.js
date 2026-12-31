// Who is who in the office: every character, with what they do, what makes them show up and, for a plugin's
// persona, what you can ask them and whether someone does their work now. It is read from what the office already
// has (the team and the visitors of public/sim.js, the plugins, the experts): nothing of its own is kept.
//   GET /v1/characters · MCP list_characters

import { t } from '../public/i18n.js';
import { TEAM, VISITORS, defaultLook } from '../public/sim.js';
import { MAIN_OFFICE } from './store.js';

/**
 * The characters: [{ id, name, title, kind: 'team' | 'visitor' | 'persona' | 'crew' | 'peer' | 'expert', icon, does, when, … }].
 * One made of data ('crew') also has { asks, words, gives, available, why }. A persona also has { plugin, persona (its slug), offices, agent, available, why, asks, actions: [{ id, label, takes, makes, max, words }] } (`words`: it needs yours).
 * All of them in one shape, for a program that puts them to work: cardOf (public/sdk/abilities.js).
 * @param office  only who works in this department (the team and the visitors work in all of them); its names are used
 */
export function characters({ store, plugins, kernel = null, peers = null, office = null } = {}) {
  const looks = store.getAppearance(office || MAIN_OFFICE) || {};
  const role = (id, kind) => {
    const look = { ...defaultLook(id), ...(looks[id] || {}) };
    return { id, name: look.name, title: looks[id]?.title || t(`team.titles.${id}`), kind, icon: look.icon || null, does: t(`cast.${id}.does`), when: t(`cast.${id}.when`),
      // what you ask the team goes to the manager
      ...(id === 'manager' ? { asks: t('cast.asks.manager') } : {}) };
  };
  const out = [...Object.keys(TEAM).map((id) => role(id, 'team')), ...Object.keys(VISITORS).map((id) => role(id, 'visitor'))];
  for (const p of plugins?.list() || []) {
    if (!p.persona || p.error) continue;
    for (const x of p.personas) {
      if (office && !x.departments.includes(office)) continue;
      const agent = x.worker && store.listAgents().find((a) => a.id === x.worker);
      out.push({
        id: x.id, name: x.name, title: x.look?.title || p.name, kind: 'persona', icon: x.look?.icon || p.icon,
        // the plugin's description is its own persona's; another one of hers is who her title says
        does: x.slug && x.look?.title ? t('cast.persona.other', { title: x.look.title, plugin: p.name }) : p.description,
        when: t('cast.persona.when'), plugin: p.id, persona: x.slug, offices: x.departments,
        agent: agent ? { id: agent.id, name: agent.name, harness: agent.harness } : null,
        available: p.running && !!agent, why: !p.running ? t('cast.persona.off') : !agent ? t('cast.persona.nobody') : '',
        asks: t('cast.asks.persona'),
        actions: plugins.actions(p.id).map((a) => ({ id: a.id, label: a.label, takes: a.takes, makes: a.makes, max: a.count?.max || 1, words: !a.own && (!a.prompt || /\s$/.test(a.prompt)) })),
      });
    }
  }
  // the ones made of data that you hired (server/kernel.js)
  for (const c of kernel?.list() || []) {
    if (!['working', 'asks'].includes(c.status) || (office && c.office && c.office !== office)) continue;
    out.push({ id: `crew:${c.id}`, name: c.look.name, title: c.name, kind: 'crew', icon: c.icon, does: c.description || c.does.join(' · '), when: c.wakes.join(' · '),
      // what you ask them (ask_character, without an action): their button, and whether it goes with your words
      asks: c.action, words: c.words, gives: c.gives, available: c.status === 'working' && !!c.action, why: c.status === 'asks' ? t('crew.err.needsYou', { name: c.look.name }) : c.action ? '' : t('crew.err.alone', { name: c.look.name }) });
  }
  // the ones another office lends you (server/domain/peers.js)
  if (peers) out.push(...peers.characters());
  for (const e of store.listExperts()) {
    out.push({
      id: e.id, name: e.look?.name || e.skill, title: e.look?.title || e.topic || t('team.titles.sme', { skill: e.skill, g: e.look?.sex || 'f' }), kind: 'expert', icon: '🎓',
      does: t('cast.expert.does', { skill: e.skill }), when: t('cast.expert.when', { skill: e.skill }), skill: e.skill,
    });
  }
  return out;
}

/** The people who are nobody in particular: an agent's extra hands, and the building's. [{ id, does }] */
export const passersBy = () => ['newcomer', 'extra'].map((id) => ({ id, name: t(`cast.${id}.name`), does: t(`cast.${id}.does`) }));
