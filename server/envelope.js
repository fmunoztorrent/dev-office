// What a person said inside a prompt that a program wrapped. A Claude session of a project gets its turns in
// envelopes (<wake reason="…">, <coordinator-relay>, <system-reminder>): notices for the agent, not briefs.
// Only the ones a prompt starts with (or the reminders it ends with) count: a tag in the middle of your words is yours.

const OPEN = '<system-reminder>';
const CLOSE = '</system-reminder>';
// the relay may come after a line that introduces it
const PROJECT = /^(?:A message from [^\n]*\n\s*)?(?:<coordinator-relay>[\s\S]*<\/coordinator-relay>|<wake\s[^>]*\breason="[\s\S]*<\/wake>)/;
const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", '#34': '"', '#39': "'", amp: '&' };
const decode = (s) => s.replace(/&(lt|gt|quot|apos|#34|#39|amp);/g, (_, e) => ENTITIES[e]);

/** The prompt without the reminders at its start and at its end. */
function withoutReminders(prompt) {
  let s = prompt.trim();
  while (s.startsWith(OPEN) && s.includes(CLOSE)) s = s.slice(s.indexOf(CLOSE) + CLOSE.length).trim();
  while (s.endsWith(CLOSE) && s.includes(OPEN)) s = s.slice(0, s.lastIndexOf(OPEN)).trim();
  return s;
}

/** The contents of the <tag> elements whose attributes pass `wanted`. */
const bodies = (text, tag, wanted) => [...text.matchAll(new RegExp(`<${tag}\\s([^>]*)>([\\s\\S]*?)</${tag}>`, 'g'))]
  .filter((m) => wanted(m[1])).map((m) => decode(m[2]).trim()).filter(Boolean);

/** What the person said in a prompt, or '' if it is only a notice. */
export function personWords(prompt) {
  const text = withoutReminders(prompt);
  if (!PROJECT.test(text)) return text;
  const said = bodies(text, 'message', (a) => /\btrigger="true"/.test(a) && /\bfrom="human"/.test(a) && /\btrust="principal"/.test(a));
  // a relay with no message of its own may quote the person's
  return (said.length ? said : bodies(text, 'cited', (a) => /\bauthor="user"/.test(a))).join('\n');
}
