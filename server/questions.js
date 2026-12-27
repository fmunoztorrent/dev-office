// What an agent asks you when it finishes. A session in the background cannot wait for you: it ends its answer with the
// question («¿la publico?») and leaves. Read from its last words, without a model, so that you can answer it from the
// office (TaskHub.reply) instead of going to the computer. When in doubt it is not a question: a banner that calls you
// for nothing is worse than a question you read in the task.

const TEXT_MAX = 700;
const bare = (l) => l.replace(/[*_`~]/g, '').replace(/[\s"'»”)\]]+$/, '').trim();
const ITEM = /^\s*(?:[-*•]|\d{1,2}[.)]|[a-z][.)])\s+\S/i;
// it says what it needs of you without asking it
const NEEDS = /\b(?:necesito|requiero|falta|espero)\s+(?:que\s+(?:me\s+)?(?:apruebes|confirmes|autorices|digas|elijas)|tu\s+(?:aprobaci[oó]n|confirmaci[oó]n|autorizaci[oó]n|permiso|respuesta|decisi[oó]n))|\b(?:need|require|waiting for|awaiting)\s+(?:you to\s+(?:approve|confirm|allow|choose|decide)|your\s+(?:approval|confirmation|permission|answer|decision|go-ahead))/i;
// a courtesy at the end is not a question about the work
const COURTESY = /(?:algo m[aá]s|alguna otra cosa|otra cosa en (?:la )?que|anything else|something else)[^?]*\?$/i;

/** The question a text ends with (with its options, if it lists them after it), or ''. */
export function closingQuestion(text) {
  const lines = String(text ?? '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '').trimEnd().split('\n');
  let end = lines.length - 1;
  // the options come after the question
  while (end > 0 && (!lines[end].trim() || ITEM.test(lines[end])) && !bare(lines[end]).endsWith('?')) end--;
  const last = bare(lines[end] || '');
  if (!last || COURTESY.test(last) || !(last.endsWith('?') || NEEDS.test(last))) return '';
  let start = end;
  while (start > 0 && lines[start - 1].trim()) start--;
  const said = lines.slice(start).join('\n').trim();
  if (said.length <= TEXT_MAX) return said;
  // a long paragraph: from the question itself
  const asked = lines.slice(end).join('\n').trim();
  return asked.length <= TEXT_MAX ? asked : `…${last.slice(-TEXT_MAX)}`;
}
