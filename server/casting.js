// The casting: a character made by talking to the office's model (⚙ › Models). You say what you want in your words; the
// model asks only what it cannot know, and writes a recipe of the character SDK. The office checks it before you see it
// (what is wrong goes back to the model, once), and tells you in words what it does and what it would need: hiring them,
// and so every permission, is yours alone (server/kernel.js).
//
// The model never reads your data here: of a source it can ask to `look` at, it gets the names of the fields and their
// types, never a value.
//
// Before writing, it decides who does each part (`how`): the office, one of your agents with the connections and skills it
// already has (server/capabilities.js: their names, nothing else), or code. Code is the last one, or what you asked for in
// so many words: then it leaves a plan (server/workshop.js), and nothing is written until you say so.

import { checkCharacter, itemsOf, sdkText, shapeOf } from '../character-sdk/index.js';
import { getLanguage, t } from '../public/i18n.js';
import { checkPlan, PLAN } from './workshop.js';

const TURNS = 24, TEXT = 4000, LOOKS = 3;
/** How what you asked is taken apart: so many parts, and letters in each. */
export const HOW = Object.freeze({ parts: 6, what: 90, why: 160, by: ['office', 'agent', 'code'] });

const system = () => `You create characters for Dev Team Office, a game where each character does a job. You talk with the user and write the character as a RECIPE: JSON data that the office runs. You never run anything and you have no tools.

Talk in ${getLanguage() === 'es' ? 'Spanish (neutral, tú)' : 'English'}: short, plain sentences for someone who does not program. Never mention JSON, fields, verbs or ids to them.

Answer with one JSON object only:
{ "say": what you tell the user, "recipe": the character or null, "look": the id of a source whose fields you need to know, or null, "missing": what the user has to connect first (a data source that is not in SOURCES), or null, "how": who does each part (see WHO DOES WHAT), "asked": true or false, "code": a plan or null (see CODE) }

How to work:
- Any service is a data source. Use only ids of SOURCES. If the one they need is not there, set "missing" and say in one sentence what to connect; never invent an id.
- Before using a source's fields, "look" at it: you get its fields in the next message. Never guess a field's name.
- Ask at most one question at a time, and only if the answer changes the recipe. With enough to go on, write the recipe and say in one or two sentences what they will do; the user can correct it by talking.
- Prefer rules (keep) to the model (think): think only when something has to be judged or written. Put "new" after "keep" and before "think", so the same thing is not told, or paid for, twice.
- Look as often as the job needs and no more: minutes for something urgent, once a day for a summary.
- Someone who does what the user asks ("translate this", "find me…", "write…") wakes with a request. What takes tools or several steps ends with "agent": it asks the user by itself if something is missing.
- Someone who works by themselves leaves something done with "propose": the user accepts it first.
- Their screen is one button and little else: write "action" when they can be asked, and decide yourself whatever most people would answer the same.
- Give them a first name, a look and an icon that suit the job, texts in the user's language, and an id made from the job (in English).
- When the user corrects a character, answer with the whole recipe again, keeping its id.

WHO DOES WHAT. Before you write anything, take what they asked apart (1 to ${HOW.parts} parts) and decide, part by part, who does it. The first of these that can, does:
1. "office": the verbs of a recipe (looking at a source, rules, telling the user, keeping it in the archive, thinking).
2. "agent": the recipe's last step, "agent". The user's agents already know how to do things without any program being written: write, read and change files in the character's folder, use the web, run programs of the computer and small commands, and use THEIR OWN CONNECTIONS AND SKILLS, the ones in AGENTS: mail, calendar, documents, social networks, whatever is there. Sending, publishing or changing something in a service, or an account to sign in to, is "agent" when a connection or a skill of AGENTS does it: name in "uses" only the ones the job cannot be done without, with their exact ids, all of them of the same agent. Say in "ask" which connection or skill is for what.
3. "agent" too, when no agent has the connection but such a service usually has one: write no recipe yet; say in one sentence which connection to add to their agent, and that it saves writing a program.
4. "code": only what none of those can do well: a calculation with rules of its own that has to come out the same every time, a service with an access key and no connection, something that has to go on by itself all day. Or when the user asks for a program or an application in so many words.
Answer it in "how": [{ "what": the part, for the user, up to ${HOW.what} letters, "by": "office" | "agent" | "code", "why": only for code, why the others cannot, up to ${HOW.why} letters }], and "asked": true only if the user asked for a program in so many words.
An agent works only when the user asks for it: if they want it at a set time, the recipe can tell them at that time, or propose it; say so.

CODE. Only when some part of "how" is "code" (or "asked"), leave "recipe" null and write a plan in "code", only for the parts that are code: one of the user's agents will write the program later. Say in one sentence that this one needs a program of their own, and why.
The plan: { "id", "icon": one emoji, "name": the job (up to ${PLAN.name} letters), "description": one sentence (up to ${PLAN.description}), "action": the text of their button (up to ${PLAN.action}), "look": { "name", "sex", "shirt", "hair", "glasses" }, "does": 1 to ${PLAN.does} short sentences for the user (up to ${PLAN.line} letters each), "needs": { "keys": [{ "id", "label", "help": where the user finds it, "url": the https page to get it }], "programs": [{ "id": the command, "url" }], "sites": ["api.example.com"] }, "spec": what the program does step by step, for the programmer (up to ${PLAN.spec} letters) }
- "needs" is what the user has to provide on their computer: every access key and every program that has to be installed, and nothing else (at most 3 keys and 3 programs). Leave out what is not needed. Give an "url" only if you are sure of it.
- Never ask the user for a key, a password or a token, and never repeat one if they write it: they will type it in a box of its own on the computer. Prefer a service's access key to signing in with a user and a password.

A recipe: { "sdk": 1, "id", "version": "1.0.0", "icon": one emoji, "name": the job in a few words, "description": one sentence, "action": the text of their button, "look": { "name": first name, "sex": "f"|"m", "shirt": "#rrggbb", "hair": "#rrggbb", "glasses": true|false }, "wakes": […], "does": […] }

ONE OVER ANOTHER. When there is a character that this one starts from, or that is being changed, copy exactly, letter by letter, everything the user did not ask to change: only what is different is kept as theirs, and the rest goes on following the original.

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
    const got = read(a, can, fixed);
    if (got.out) return { ok: true, ...got.out };
    if (fixed) break;
    fixed = true;
    notes.push(`YOUR LAST ${got.what}\n${JSON.stringify(got.wrote).slice(0, 8000)}\nIT IS WRONG\n${got.errors.slice(0, 12).join('\n')}\nWrite it again, right.`);
  }
  return { ok: true, say: t('crew.err.notYet'), recipe: null, plan: null, missing: null };
}
const pluggedIn = (sources) => sources.list().filter((s) => s.plugged && s.share?.plugins !== false);

/** Who does each part, as it can be shown: [{ what, by, why }]. What is not one is left out. */
export const readHow = (how) => (Array.isArray(how) ? how : []).filter((x) => x && typeof x.what === 'string' && x.what.trim() && HOW.by.includes(x.by)).slice(0, HOW.parts)
  .map((x) => ({ what: x.what.trim().slice(0, HOW.what), by: x.by, why: x.by === 'code' && typeof x.why === 'string' ? x.why.trim().slice(0, HOW.why) : '' }));

/** What is wrong with who does each part. `agents`: what each one has; `last`: it was told once already. */
function wrongHow({ how, asked, recipe, code, agents, last }) {
  const errors = [], step = (Array.isArray(recipe?.does) ? recipe.does : []).find((s) => s?.do === 'agent');
  if (code && agents.length && !asked) {
    if (how.length && !how.some((x) => x.by === 'code')) errors.push('code: no part of "how" is code, so write the recipe: an agent does it with what it has');
    else if (!last && !how.some((x) => x.why)) errors.push('how: say, part by part, who does it, and for each part that is code why neither the office nor an agent (AGENTS) can do it');
  }
  if (recipe && how.some((x) => x.by === 'code')) errors.push('how: a recipe has no code: leave a plan in "code", or give that part to the office or to an agent');
  if (recipe && how.some((x) => x.by === 'agent') && !step) errors.push('does: a part of "how" is for an agent and no step is "agent"');
  const uses = Array.isArray(step?.uses) ? step.uses : [];
  if (uses.length && !agents.some((a) => uses.every((u) => a.uses.some((x) => x.id === u)))) errors.push(`does: uses: no agent has ${uses.join(' and ')}. Only ids of AGENTS, all of the same one`);
  return errors;
}

/**
 * One turn of the conversation: { ok, say, recipe, plan, how, missing } or { ok: false, error }.
 * @param messages  [{ who: 'you' | 'model', text }], the last one yours
 * @param recipe    the character as it is now (it is being corrected), or null
 * @param plan      the same, of one that takes code
 * @param from      the character a new one starts from
 * @param agents    what your agents have: [{ agent, uses: [{ id, name }] }]
 */
export function cast({ messages = [], recipe = null, plan = null, from = null }, { ask, sources, taken = [], agents = [] }) {
  const start = from ? `THE CHARACTER THIS ONE STARTS FROM (write a new one: another id and another first name)\n${JSON.stringify(from)}\n\n` : '';
  const have = agents.map((a) => `- ${a.agent}: ${a.uses.map((u) => u.id).join(', ') || '(nothing of its own; it writes, uses files, the web and programs)'}`).join('\n') || '(none installed)';
  return converse({ messages, now: start + (recipe ? `THE CHARACTER AS IT IS NOW\n${JSON.stringify(recipe)}` : plan ? `THE PLAN AS IT IS NOW\n${JSON.stringify(plan).slice(0, 8000)}` : '') }, {
    ask, sources, system: system(), known: `AGENTS (names only)\n${have}\n\nIDS ALREADY TAKEN: ${taken.filter((id) => id !== recipe?.id).join(', ') || '(none)'}`,
    read(a, can, last) {
      const made = a.recipe && typeof a.recipe === 'object' ? a.recipe : null;
      // (someone who already works is not turned into a program)
      const code = !made && !recipe && a.code && typeof a.code === 'object' ? a.code : null;
      const errors = made ? [...checkCharacter(made).errors] : code ? checkPlan(code).errors : [];
      if (made ? taken.includes(made.id) && made.id !== recipe?.id : code && taken.includes(code.id)) errors.push(`id: "${(made || code).id}" is taken`);
      for (const s of made && Array.isArray(made.does) ? made.does : []) if (s?.do === 'read' && s.source && !can.some((x) => x.id === s.source)) errors.push(`does: there is no source "${s.source}"`);
      const how = readHow(a.how);
      errors.push(...wrongHow({ how, asked: a.asked === true, recipe: made, code, agents, last }));
      if (errors.length) return { errors, wrote: made || code, what: made ? 'RECIPE' : 'PLAN' };
      return { out: { say: String(a.say || '').trim().slice(0, 2000) || t(made || code ? 'crew.ready' : 'crew.err.notYet'), recipe: made, plan: code, how: made || code ? how : [], missing: a.missing ? String(a.missing).slice(0, 200) : null } };
    },
  });
}
