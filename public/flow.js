// The development flow by level: how much process a piece of work gets. Simple (a bounded change),
// substantial (a feature, a refactor: high cognitive load) or critical (payments, auth, data,
// production, security). The office suggests the level from the request's words and how many
// repositories it touches, without a model (levelOf); you can change it on the whiteboard. The
// brief carries the flow of its level (flowLines, the 🧭 lines): split the work into tasks (the
// whiteboard's post-its), TDD, review and, on a critical change, your approval before any code.
// No DOM here: the server (the brief) and the browser (the whiteboard) use it alike.

import { t } from './i18n.js';

export const LEVELS = ['simple', 'substantial', 'critical'];
export const FLOW_MARK = '🧭 ';

// Words that make a change critical: an error there costs money, data, access or trust.
const CRITICAL = [
  /\b(auth\w*|log ?in|sign ?in|password|contrase[ñn]a|credencial\w*|credentials?|access token|api key|jwt|secret\w*|secreto\w*|permis\w*|permissions?|access control|control de acceso|oauth|sso|2fa|mfa)\b/i,
  /\b(pagos?|payments?|cobros?|cobrar|billing|factur\w*|invoices?|checkout|stripe|paypal|reembols\w*|refunds?|tarjetas? de cr[eé]dito|credit cards?)\b/i,
  /\b(migraci[oó]n de (datos|la base)|data migration|migrate (the )?(data|database)|esquema de la base|database schema|drop table|borrar (los )?datos|delete (user )?data|backfill)\b/i,
  /\b(producci[oó]n|production|hotfix|rollback)\b/i,
  /\b(seguridad|security|vulnerab\w*|cve|xss|csrf|inyecci[oó]n sql|sql injection|cifrad\w*|encrypt\w*|datos personales|personal data|pii|gdpr)\b/i,
];
// Words that make a change substantial: new behavior, a design to decide, several parts.
const SUBSTANTIAL = /\b(funcionalidad\w*|features?|nuev[oa]s? (pantalla|endpoint|m[oó]dulo|servicio|flujo|api)|new (screen|endpoint|module|service|flow|api)|endpoint\w*|api|refactor\w*|redise[ñn]\w*|redesign\w*|integra\w*|m[oó]dulo\w*|modules?|arquitectura|architecture|rendimiento|performance|cach[eé]|migra\w*|soporte (para|de)|support for|implementa\w*|implement\w*|sistema|system|reescrib\w*|rewrite)\b/i;
// Words that keep a change simple, even if it names something bigger.
const SMALL = /\b(typo|errata|texto|copy|wording|label|etiqueta|renombr\w*|rename|color|estilo|style|padding|margen|margin|tooltip|comentario|comment|readme|docs?|documentaci[oó]n)\b/i;

/**
 * The level a request suggests: { level, why } (why: what decided it, for the whiteboard's hint).
 * `repos`: how many repositories it goes to (more than one is at least substantial).
 */
export function levelOf(text, { repos = 1 } = {}) {
  const s = String(text || '');
  const hit = CRITICAL.map((re) => s.match(re)?.[0]).find(Boolean);
  if (hit) return { level: 'critical', why: hit.toLowerCase() };
  if (repos > 1) return { level: 'substantial', why: 'repos' };
  const big = s.match(SUBSTANTIAL)?.[0];
  const items = (s.match(/^\s*(?:[-*•]|\d+[.)])\s+/gm) || []).length;
  if (big && !(SMALL.test(s) && s.length < 160)) return { level: 'substantial', why: big.toLowerCase() };
  if (items >= 3 || s.length > 600) return { level: 'substantial', why: 'size' };
  return { level: 'simple', why: '' };
}

export const isLevel = (l) => LEVELS.includes(l);

/** The flow of a level as the brief's 🧭 lines: the level and its steps, then the rules every level shares. */
export function flowLines(level) {
  if (!isLevel(level)) level = 'simple';
  const name = t(`flow.level.${level}`);
  return [
    `${FLOW_MARK}${t('flow.head', { level: name })} [${level}]`, // its id, so the office reads it back in any language
    `│ ${t(`flow.steps.${level}`)}`,
    `│ ${t('flow.tasks')}`,
    `│ ${t('flow.tdd')}`,
    ...(level === 'critical' ? [`│ ${t('flow.approve')}`] : []),
    `│ ${t('flow.report')}`,
  ];
}

/** The level a brief was sent with (its 🧭 line), or null: so the whiteboard shows it. */
export function levelInBrief(text) {
  const line = String(text || '').split('\n').find((l) => l.startsWith(FLOW_MARK));
  if (!line) return null;
  const m = line.match(/\[(simple|substantial|critical)\]/);
  return m ? m[1] : null;
}
