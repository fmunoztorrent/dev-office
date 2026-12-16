// Who runs it: the agent CLIs installed on this machine (GET /v1/launchers) as a pair of selectors, the agent and its
// model. The «New brief» has an automatic first choice (each project's own agent); the direct prompt does not. The
// model list is the one the agent's CLI gives (or the office's profiles and aliases); empty means its own model.

import { t } from './i18n.js';

const opt = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text });

/** The installed ones, from /v1/launchers' answer. */
export const installedOf = (out) => (out?.launchers || []).filter((x) => x.available);

/**
 * Fills the two selectors and keeps the model's in step with the agent's.
 * @param auto  the label of an automatic first choice ('' value), or null for none
 * @param keep  { agent, model } to choose again if they are still there
 * @param onChange  () => the agent changed (after the models are redrawn)
 * Returns () => { agent, model } (empty strings for automatic / its own model).
 */
export function fillWho(agentSel, modelSel, installed, { auto = null, keep = {}, onChange = () => {} } = {}) {
  agentSel.replaceChildren(...[auto ? opt('', auto) : null, ...installed.map((x) => opt(x.id, x.name))].filter(Boolean));
  if ([...agentSel.options].some((o) => o.value === keep.agent)) agentSel.value = keep.agent;
  const models = () => {
    const me = installed.find((x) => x.id === agentSel.value);
    modelSel.replaceChildren(opt('', t('who.ownModel')), ...(me?.models || []).map((m) => opt(m.id, m.label && m.label !== m.id ? `${m.label} · ${m.id}` : m.id)));
    if ([...modelSel.options].some((o) => o.value === keep.model)) modelSel.value = keep.model;
    modelSel.disabled = !me;
    modelSel.closest('label')?.toggleAttribute('hidden', !me);
  };
  agentSel.onchange = () => { keep = {}; models(); onChange(); };
  models();
  return () => ({ agent: agentSel.value, model: agentSel.value ? modelSel.value : '' });
}
