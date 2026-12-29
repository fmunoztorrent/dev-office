// The casting: a character made by talking to the office's model (⚙ › Models). You say what you want in your words; the
// model asks only what it cannot know, and writes a recipe of the character SDK. The office checks it before you see it
// (what is wrong goes back to the model, once), and tells you in words what it does and what it would need: hiring them,
// and so every permission, is yours alone (server/kernel.js).
//
// The model never reads your data here: of a source it can ask to `look` at, it gets the names of the fields and their
// types, never a value.
//
// What no recipe can do takes code: then the model leaves a plan (server/workshop.js), and nothing is written until you say so.

import { checkCharacter, itemsOf, sdkText, shapeOf } from '../character-sdk/index.js';
import { getLanguage, t } from '../public/i18n.js';
import { checkPlan, PLAN } from './workshop.js';

const TURNS = 24, TEXT = 4000, LOOKS = 3;

const system = () => `You create characters for Dev Team Office, a game where each character does a job. You talk with the user and write the character as a RECIPE: JSON data that the office runs. You never run anything and you have no tools.

Talk in ${getLanguage() === 'es' ? 'Spanish (neutral, tú)' : 'English'}: short, plain sentences for someone who does not program. Never mention JSON, fields, verbs or ids to them.

Answer with one JSON object only:
{ "say": what you tell the user, "recipe": the character or null, "look": the id of a source whose fields you need to know, or null, "missing": what the user has to connect first (a data source that is not in SOURCES), or null, "code": a plan or null (only when no recipe can do it, see CODE) }

How to work:
- Any service is a data source. Use only ids of SOURCES. If the one they need is not there, set "missing" and say in one sentence what to connect; never invent an id.
- Before using a source's fields, "look" at it: you get its fields in the next message. Never guess a field's name.
- Ask at most one question at a time, and only if the answer changes the recipe. With enough to go on, write the recipe and say in one or two sentences what they will do; the user can correct it by talking.
- Prefer rules (keep) to the model (think): think only when something has to be judged or written. Put "new" after "keep" and before "think", so the same thing is not told, or paid for, twice.
- Look as often as the job needs and no more: minutes for something urgent, once a day for a summary.
- Someone who does what the user asks ("translate this", "find me…", "write…") wakes with a request. What takes tools or several steps ends with "agent": it asks the user by itself if something is missing.
- Someone who works by themselves leaves something done with "propose": the user accepts it first. A recipe cannot send or change anything outside the office: that takes code.
- Their screen is one button and little else: write "action" when they can be asked, and decide yourself whatever most people would answer the same.
- Give them a first name, a look and an icon that suit the job, texts in the user's language, and an id made from the job (in English).
- When the user corrects a character, answer with the whole recipe again, keeping its id.

CODE. A recipe is always the first choice: it starts working at once. Only when it cannot do the job at all (sending or changing something in a service, an account to sign in to, running a program, working on files, a calculation with rules of its own), leave "recipe" null and write a plan in "code"; one of the user's agents will write the program later. Say in one sentence that this one needs a program of their own. Not for the user's coding work: that is asked to the team.
The plan: { "id", "icon": one emoji, "name": the job (up to ${PLAN.name} letters), "description": one sentence (up to ${PLAN.description}), "action": the text of their button (up to ${PLAN.action}), "look": { "name", "sex", "shirt", "hair", "glasses" }, "does": 1 to ${PLAN.does} short sentences for the user (up to ${PLAN.line} letters each), "needs": { "keys": [{ "id", "label", "help": where the user finds it, "url": the https page to get it }], "programs": [{ "id": the command, "url" }], "sites": ["api.example.com"] }, "spec": what the program does step by step, for the programmer (up to ${PLAN.spec} letters) }
- "needs" is what the user has to provide on their computer: every access key and every program that has to be installed, and nothing else (at most 3 keys and 3 programs). Leave out what is not needed. Give an "url" only if you are sure of it.
- Never ask the user for a key, a password or a token, and never repeat one if they write it: they will type it in a box of its own on the computer. Prefer a service's access key to signing in with a user and a password.

A recipe: { "sdk": 1, "id", "version": "1.0.0", "icon": one emoji, "name": the job in a few words, "description": one sentence, "action": the text of their button, "look": { "name": first name, "sex": "f"|"m", "shirt": "#rrggbb", "hair": "#rrggbb", "glasses": true|false }, "wakes": […], "does": […] }

${sdkText()}`;

/**
 * One turn of a conversation that ends in a recipe, of whatever is being made: the model answers with JSON, may `look` at a
 * source's fields first, and what is wrong with what it wrote goes back to it, once.
 * @param read  (answer) => { errors, wrote, what } (what it wrote is wrong), or { out }: how the turn ends
 */
export async function converse({ messages = [], now = '' }, { ask, sources, system, known, read }) {
  const talk = (Array.isArray(messages) ? messages : []).slice(-TURNS).map((m) => ({ who: m?.who === 'model' ? 'YOU' : 'USER', text: String(m?.text ?? '').trim().slice(0, TEXT) })).filter((m) => m.text);
  if (talk.at(-1)?.who !== 'USER') return { ok: false, status: 400, error: t('crew.err.say') };
  const can = pluggedIn(sources), notes = [];
  let fixed = false;
  for (let i = 0; i <= LOOKS + 1; i++) {
    const out = await ask({ system, user: [`SOURCES\n${can.map((s) => `- ${s.id}: ${s.name} (${s.kind})${s.note ? `, ${s.note}` : ''}`).join('\n') || '(none connected)'}\n\n${known}`, now, `CONVERSATION\n${talk.map((m) => `${m.who}: ${m.text}`).join('\n')}`, ...notes].filter(Boolean).join('\n\n') });
    if (!out.ok) return { ok: false, status: out.error === 'off' ? 409 : 502, noModel: out.error === 'off', error: out.error === 'off' ? t('crew.err.noModel') : t('crew.err.model', { error: out.error }) };
    const a = out.json && typeof out.json === 'object' ? out.json : {};
    if (a.look && notes.length < LOOKS && can.some((s) => s.id === a.look) && !notes.some((n) => n.startsWith(`FIELDS OF ${a.look}\n`))) {
      const got = await sources.read(a.look, {}, { as: 'plugins' });
      const items = got.ok ? itemsOf(got) : [];
      notes.push(`FIELDS OF ${a.look}\n${!got.ok ? `it could not be read now: ${String(got.error).slice(0, 200)}. Tell the user.` : items.length ? JSON.stringify(shapeOf(items[0])) : 'it gave nothing now: ask the user for the names'}`);
      continue;
    }
    const got = read(a, can);
    if (got.out) return { ok: true, ...got.out };
    if (fixed) break;
    fixed = true;
    notes.push(`YOUR LAST ${got.what}\n${JSON.stringify(got.wrote).slice(0, 8000)}\nIT IS WRONG\n${got.errors.slice(0, 12).join('\n')}\nWrite it again, right.`);
  }
  return { ok: true, say: t('crew.err.notYet'), recipe: null, plan: null, missing: null };
}
const pluggedIn = (sources) => sources.list().filter((s) => s.plugged && s.share?.plugins !== false);

/**
 * One turn of the conversation: { ok, say, recipe, plan, missing } or { ok: false, error }.
 * @param messages  [{ who: 'you' | 'model', text }], the last one yours
 * @param recipe    the character as it is now (it is being corrected), or null
 * @param plan      the same, of one that takes code
 */
export function cast({ messages = [], recipe = null, plan = null }, { ask, sources, taken = [] }) {
  return converse({ messages, now: recipe ? `THE CHARACTER AS IT IS NOW\n${JSON.stringify(recipe)}` : plan ? `THE PLAN AS IT IS NOW\n${JSON.stringify(plan).slice(0, 8000)}` : '' }, {
    ask, sources, system: system(), known: `IDS ALREADY TAKEN: ${taken.filter((id) => id !== recipe?.id).join(', ') || '(none)'}`,
    read(a, can) {
      const made = a.recipe && typeof a.recipe === 'object' ? a.recipe : null;
      // (someone who already works is not turned into a program)
      const code = !made && !recipe && a.code && typeof a.code === 'object' ? a.code : null;
      const errors = made ? [...checkCharacter(made).errors] : code ? checkPlan(code).errors : [];
      if (made ? taken.includes(made.id) && made.id !== recipe?.id : code && taken.includes(code.id)) errors.push(`id: "${(made || code).id}" is taken`);
      for (const s of made && Array.isArray(made.does) ? made.does : []) if (s?.do === 'read' && s.source && !can.some((x) => x.id === s.source)) errors.push(`does: there is no source "${s.source}"`);
      if (errors.length) return { errors, wrote: made || code, what: made ? 'RECIPE' : 'PLAN' };
      return { out: { say: String(a.say || '').trim().slice(0, 2000) || t(made || code ? 'crew.ready' : 'crew.err.notYet'), recipe: made, plan: code, missing: a.missing ? String(a.missing).slice(0, 200) : null } };
    },
  });
}
