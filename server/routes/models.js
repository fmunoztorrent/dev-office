// The models the office leans on (⚙ › Models): how each one is set, a small question to try it, the triage of a prompt
// (does it ask or does it order?).
import { reply, result } from '../router.js';
import { t } from '../../public/i18n.js';

/** @param models  { intelligence, narrator }: each one an Intelligence (server/intelligence.js) */
export function modelRoutes(route, { models, triage, advice }) {
  for (const id of ['intelligence', 'narrator']) {
    route('GET', `/v1/${id}`, () => {
      const model = models[id];
      // what is missing for it to work, as a code (key, model) or the agent CLI's own error, and said in words
      const problem = model.problem();
      return { enabled: model.enabled, model: model.label, config: model.config, problem, problemText: !problem ? null : ['key', 'model'].includes(problem) ? t(`intel.problem.${problem}`) : problem };
    });
    route('POST', `/v1/${id}/test`, async () => {
      const model = models[id];
      if (!model.enabled) return { ok: false, error: t('intel.off') };
      const out = await model.test();
      return reply(out.ok ? 200 : 502, out);
    });
  }
  // rules first; what is ambiguous asks the intelligence model (ask | do)
  // who reads it before it goes, if you have someone for that: one sentence, or nothing
  route('POST', '/v1/advise', async ({ body }) => { const { text, agent, office } = await body(); return result(await advice.look({ text, agent, office: typeof office === 'string' ? office : null })); });
  route('POST', '/v1/triage', async ({ body }) => result(await triage.classify(await body())));
}
