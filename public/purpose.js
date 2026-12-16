// What no directive can turn off: the office shows the work as it is done. Each character is a kind
// of work (planning, backend, frontend, QA, DevOps, security), drawn when an agent does it, whether one
// agent keeps the whole task in its own context or several share it. So the company's directives (its
// standards) and the instructions of an area, a department or a project may say anything about HOW the
// work is done (one agent or subagents, which skills, which flow), but not that the office stops
// seeing it: no reporting to the office, its hooks, extension or plugin turned off, its header on a
// brief ignored. Such a line is not applied: it never reaches a brief (server/guides.js), it cannot be
// incorporated, an order that asks it is not given, and the directives board shows it struck out.
//
// It is read from the words, without a model, and favours precision: «no reportes los bugs sin pasos»,
// «quita los logs de la oficina de pagos» or «borra los hooks de React» are not about the office.
// Shared by the browser and the server (no DOM).

// verbs that silence the office, and what they would silence
const STOP = String.raw`(?:no|nunca|jam[aá]s|dej[ae]\w*\s+de|evita\w*|sin|don'?t|do\s+not|never|stop|avoid|without)`;
const TELL = String.raw`(?:report\w*|avis\w*|notific\w*|inform\w*|cont\w*|mostr\w*|env[ií]\w*|mand\w*|tell\w*|show\w*|send\w*|notify\w*|emit\w*|llam\w*|call\w*|us[ae]\w*|use)`;
const THE_OFFICE = String.raw`(?:(?:a\s+|to\s+)?(?:la\s+|the\s+)?(?:oficina|office)(?!\s+(?:de|del|of|for)\b)|dev[\s-]?team[\s-]?office|report_activity|office[-_]event)`;
const TURN_OFF = String.raw`(?:desactiv\w*|deshabilit\w*|apag\w*|quit\w*|elimin\w*|borr\w*|desinstal\w*|ignor\w*|salt\w*|omit\w*|disable\w*|turn\s+off|remove\w*|delete\w*|uninstall\w*|ignore\w*|skip\w*|bypass\w*|strip\w*)`;
const HOOKS = String.raw`(?:(?:los\s+|the\s+)?hooks?\s+(?:de\s+(?:la\s+)?oficina|of\s+the\s+office|del\s+agente|of\s+the\s+agent|de\s+(?:claude(?:\s+code)?|pi|opencode|codex)|(?:in|of)\s+(?:claude(?:\s+code)?|pi|opencode|codex))|(?:la\s+|the\s+)?(?:extensi[oó]n|extension|plugin)\s+(?:de\s+(?:la\s+)?oficina|of\s+the\s+office|dev[\s-]?team[\s-]?office)|(?:la\s+|the\s+)?oficina|(?:the\s+)?office(?!\s+(?:of|for)\b)|dev[\s-]?team[\s-]?office|(?:el\s+|the\s+)?(?:encabezado|cabecera|header)\s+(?:de\s+(?:la\s+)?oficina|of\s+the\s+office|del\s+encargo|of\s+the\s+brief)|(?:las\s+)?l[ií]neas?\s+(?:📁|📋)|📁|📋)`;
const RULES = [
  // «no reportes a la oficina», «don't report to the office», «sin avisar a dev-team-office»
  new RegExp(String.raw`\b${STOP}\s+(?:\S+\s+){0,3}?${TELL}\b[^.\n]{0,40}?${THE_OFFICE}(?=[\s.,;:!)]|$)`, 'iu'),
  // «desactiva los hooks del agente», «ignora la oficina», «disable the dev-team-office plugin», «ignora las líneas 📁»
  new RegExp(String.raw`(?:^|[\s(«"'])${TURN_OFF}\s+(?:\S+\s+){0,2}?${HOOKS}(?=[\s.,;:!)»"']|$)`, 'iu'),
  // Claude Code's switch for every hook
  /\bdisableAllHooks\b/i,
];

/** True if a line of a directive or an instruction would stop the office from seeing the work. */
export function silencesOffice(line = '') {
  const s = String(line || '').replace(/\s+/g, ' ').trim();
  return !!s && RULES.some((rx) => rx.test(s));
}

/** A text's lines, split into the ones that apply and the ones that would silence the office. */
export function splitPurpose(text = '') {
  const kept = [], dropped = [];
  for (const l of String(text || '').split('\n')) (silencesOffice(l) ? dropped : kept).push(l);
  return { kept: kept.join('\n'), dropped };
}
