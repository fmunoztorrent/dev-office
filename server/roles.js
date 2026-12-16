// Decides which team member stands for each of the agent's actions.

import { t } from '../public/i18n.js';
import { humanizeCommand, humanizeTool, myToolOf } from './humanize.js';
import { TEXT_RULES, VISITOR_ROLES, ROLE_IDS, RETIRED, isRetired, normRole as libNormRole, teamSkillRole } from '../integrations/common/devteam.mjs';
import { KIND_ROLE } from './systems.js';

// The team (the manager, always there, and whoever does the work) and what the retired roles (the PO,
// the analyst, the tech lead, the designer) are drawn as now: integrations/common/devteam.mjs.
export { ROLE_IDS, RETIRED };
const canon = (r) => RETIRED[r] || r;
// The visiting specialists (DevOps/SRE and security): they have no desk of their own. When the work
// is theirs, they come up by the elevator, sit at a hot desk while it lasts and leave.
export { VISITOR_ROLES };
export const ALL_ROLE_IDS = [...ROLE_IDS, ...VISITOR_ROLES];


export const normRole = (r) => libNormRole(r);
export { isRetired };

// The PO is the user: they give the orders and decide what gets done. An agent never plays it.
export const AGENT_ROLE_IDS = ALL_ROLE_IDS;
export const isVisitor = (r) => VISITOR_ROLES.includes(r);
export const agentRole = (r) => normRole(r);

// Phases of the development flow (see docs/events-by-role.md). English aliases are accepted.
const PHASE_ALIASES = {
  story: 'historia', criteria: 'criterios', acceptance: 'criterios', prioritize: 'prioriza', accept: 'acepta', reject: 'rechaza',
  analysis: 'analiza', analizar: 'analiza', research: 'investiga', investigar: 'investiga', requirements: 'requisitos',
  plan: 'planifica', planificar: 'planifica', assign: 'asigna', unblock: 'desbloquea', deploy: 'release', publicar: 'release',
  architecture: 'arquitectura', 'diseno-tecnico': 'arquitectura', approve: 'aprueba', aprobar: 'aprueba',
  changes: 'cambios', 'request-changes': 'cambios', 'test-plan': 'plan-pruebas', regression: 'regresion',
  verify: 'verifica', verificar: 'verifica', implement: 'implementa', implementar: 'implementa', migration: 'migracion',
  'visual-review': 'revision-visual', blocked: 'bloqueado',
  infrastructure: 'infra', infraestructura: 'infra', provision: 'infra', provisiona: 'infra', ci: 'infra',
  audit: 'audita', auditar: 'audita', auditoria: 'audita', 'security-review': 'audita', 'threat-model': 'audita', hardening: 'audita',
};

export function normPhase(p) {
  const k = String(p ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, '-').slice(0, 30);
  return PHASE_ALIASES[k] || k;
}

const PATH_RULES = [
  ['qa', /(^|\/)(tests?|__tests__|__snapshots__|e2e|cypress|qa)\/|\.(test|spec|e2e)\.[a-z]+$|(playwright|cypress|vitest|jest)\.config/i],
  // the visiting specialists: security policies, scanners and keys; CI/CD, containers and infrastructure
  ['security', /(^|\/)security\.md$|(^|\/)(security|secrets?)\/|\.snyk$|gitleaks|semgrep|codeql|trivy|(^|\/)dependabot\.ya?ml$|\.(pem|key|crt|p12|pfx)$/i],
  ['devops', /(^|\/)\.github\/workflows\/|(^|\/)\.gitlab-ci\.ya?ml$|(^|\/)\.(circleci|buildkite)\/|jenkinsfile$|dockerfile|\.dockerignore$|(^|\/)(docker-)?compose(\.[\w-]+)?\.ya?ml$|(^|\/)(ci|k8s|kubernetes|helm|charts|terraform|ansible|infra|infrastructure|deploy|deployment|ops)\/|\.(tf|tfvars|hcl)$|(^|\/)(fly\.toml|vercel\.json|netlify\.toml|procfile|nginx\.conf|caddyfile|skaffold\.ya?ml)$/i],
  ['tl', /\.github\/|eslint|prettier|tsconfig|package\.json$|\.ya?ml$/i],
  ['designer', /\.(svg|png|jpe?g|gif|webp|ico|fig|sketch|xd)$|(^|\/)design\/|figma|tokens?\.(json|css|ts)$|(^|\/)(icons|assets\/img)\//i],
  ['frontend', /\.(css|scss|sass|less|html?|jsx|tsx|vue|svelte|astro)$|(^|\/)(components?|pages?|views?|ui|public|styles?|client|frontend|web)\//i],
  ['analyst', /\.(md|mdx|txt|rst|docx?|csv)$|(^|\/)docs?\/|readme|requirements|stor(y|ies)|(^|\/)adr\//i],
];

/** A file's character: by its rules; otherwise, by the kind of artifact it is in (server/systems.js), or the backend. */
function roleForPathOf(p = '', kind = null) {
  for (const [role, rx] of PATH_RULES) if (rx.test(p)) return role;
  return KIND_ROLE[kind] || 'backend';
}

// What only the visiting specialists run: security scanners; containers, clusters, clouds and deploys.
const SECURITY_CMD = /\b(npm|pnpm|yarn|bun) audit\b|\b(snyk|trivy|grype|semgrep|gitleaks|trufflehog|bandit|pip-audit|cargo[ -]audit|osv-scanner|govulncheck|brakeman|nuclei|nmap|checkov|tfsec|kube-bench|dependency-check)\b/i;
const DEVOPS_CMD = /\b(docker|docker-compose|podman|kubectl|helm|minikube|terraform|tofu|terragrunt|pulumi|ansible|ansible-playbook|vagrant|packer|gcloud|doctl|flyctl|vercel|netlify|heroku|railway|wrangler|systemctl|journalctl|nginx|caddy|certbot|eksctl|skaffold|argocd)\b|\baws [a-z]|\baz (login|group|vm|aks|webapp|account|storage)\b|\bfly (deploy|launch|ssh|logs|status)\b|\b(npm|pnpm|yarn) publish\b|\bdeploy\b/i;

function roleForCommandOf(c = '', kind = null) {
  if (/^\s*gh (workflow|run)\b/.test(c)) return 'devops';
  if (/^\s*(git|gh)\b/.test(c)) return 'tl';
  if (SECURITY_CMD.test(c)) return 'security';
  if (/\b(test|tests|jest|vitest|pytest|mocha|cypress|playwright|coverage|go test|cargo test)\b/i.test(c)) return 'qa';
  if (/\b(lint|eslint|prettier|tsc|typecheck|go vet|cargo clippy)\b/i.test(c)) return 'tl';
  if (DEVOPS_CMD.test(c)) return 'devops';
  if (/\b(vite|next|nuxt|storybook|tailwind|webpack|astro|npm run (dev|preview))\b/i.test(c)) return 'frontend';
  if (/\b(svgo|magick|imagemagick|sharp|ffmpeg)\b/i.test(c)) return 'designer';
  return KIND_ROLE[kind] || 'backend';
}

const AGENT_TYPES = {
  explore: 'analyst', plan: 'tl', 'code-reviewer': 'tl', reviewer: 'tl', 'claude-code-guide': 'analyst',
  'statusline-setup': 'frontend', designer: 'designer', frontend: 'frontend', backend: 'backend',
  research: 'analyst', analyst: 'analyst', po: 'analyst', 'product-owner': 'analyst', manager: 'manager',
  qa: 'qa', tester: 'qa', 'test-runner': 'qa', 'test-writer': 'qa', e2e: 'qa',
  // subagents of known harnesses: Errementari and gentle-pi / gentle-ai
  pipeline: 'manager', spec: 'analyst', architect: 'tl', researcher: 'analyst',
  'sdd-init': 'manager', 'sdd-onboard': 'manager', 'sdd-status': 'manager', 'sdd-explore': 'analyst', 'sdd-research': 'analyst',
  'sdd-proposal': 'analyst', 'sdd-spec': 'analyst', 'sdd-design': 'tl', 'sdd-tasks': 'manager', 'sdd-apply': 'backend',
  'sdd-remediate': 'backend', 'sdd-verify': 'qa', 'sdd-archive': 'manager', 'gentle-ai-explore': 'analyst',
  'gentle-ai-worker': 'backend', 'gentle-ai-verify': 'qa', 'review-risk': 'tl', 'review-readability': 'tl',
  'review-reliability': 'tl', 'review-resilience': 'tl', 'jd-judge-a': 'tl', 'jd-judge-b': 'tl', 'jd-fix-agent': 'backend',
  // the visiting specialists
  devops: 'devops', sre: 'devops', 'devops-engineer': 'devops', infra: 'devops', 'platform-engineer': 'devops', deployer: 'devops',
  security: 'security', 'security-reviewer': 'security', 'security-auditor': 'security', 'security-review': 'security', appsec: 'security', pentester: 'security',
};

// the text → role rules are the shared library's (subagent detection uses them too)

function roleForTextOf(text = '', agentType = '') {
  const t = String(agentType || '').toLowerCase();
  if (AGENT_TYPES[t]) return AGENT_TYPES[t];
  for (const [role, rx] of TEXT_RULES) if (rx.test(text)) return role;
  for (const [role, rx] of TEXT_RULES) if (rx.test(t)) return role;
  return 'tl';
}

export function filePathOf(input = {}) {
  return input.file_path || input.filePath || input.path || input.notebook_path || '';
}

/** `kind`: the kind of artifact it works in (a frontend repo's code is the frontend's). */
function roleForToolOf(tool = '', input = {}, kind = null) {
  const t = tool.toLowerCase();
  // the office team's skills: loading one is that character's work (team-qa → QA)
  const team = teamSkillRole(tool, input);
  if (team) return team;
  if (t.startsWith('mcp__') || t.includes('_mcp_')) {
    if (/snyk|semgrep|security|vuln|secret/.test(t)) return 'security';
    if (/sentry|datadog|grafana|pagerduty|cloudflare|vercel|netlify|docker|kubernetes|k8s|terraform|aws|gcp|azure|github__actions/.test(t)) return 'devops';
    if (/figma|design|canva/.test(t)) return 'designer';
    if (/playwright|cypress|testing|(^|[_-])qa([_-]|$)/.test(t)) return 'qa';
    if (/browser|chrome|puppeteer|preview/.test(t)) return 'frontend';
    if (/postgres|supabase|mysql|mongo|redis|sql|db/.test(t)) return 'backend';
    if (/search|fetch|context7|docs|notion|confluence|drive/.test(t)) return 'analyst';
    if (/jira|linear|slack|calendar|github/.test(t)) return 'manager';
    return 'tl';
  }
  switch (t) {
    case 'todowrite': case 'todoread': case 'taskcreate': case 'taskupdate': case 'tasklist': return 'manager';
    case 'websearch': case 'webfetch': return 'analyst';
    case 'askuserquestion': case 'question': case 'ask_user_choice': case 'ask_user_question': case 'ask_user': return 'manager'; // the agent brings the question to you (the PO)
    case 'enterplanmode': case 'exitplanmode': case 'lsp': return 'tl';
    case 'bash': case 'shell': case 'exec': return roleForCommandOf(input.command || input.cmd || '', kind);
    case 'skill': return roleForTextOf(`${input.skill || ''} ${input.args || ''}`);
    case 'grep': case 'glob': case 'list': case 'ls': case 'find': {
      // Searching the code is the TL's exploration, unless it clearly points at an area.
      const hint = String(input.glob || input.path || (t === 'glob' ? input.pattern : '') || '');
      const r = hint ? roleForPathOf(hint) : 'tl';
      return r === 'backend' && !/server|api|db|backend|services?/i.test(hint) ? 'tl' : r;
    }
    default: {
      const p = filePathOf(input);
      return p ? roleForPathOf(p, kind) : 'tl';
    }
  }
}

const clip = (s, n = 90) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
const base = (p) => String(p).split(/[\\/]/).filter(Boolean).pop() || p;

export function describe(tool = '', input = {}) {
  const tl = tool.toLowerCase();
  const f = filePathOf(input);
  switch (tl) {
    case 'read': return t('events.read', { file: base(f) });
    case 'write': return t('events.write', { file: base(f) });
    case 'edit': case 'multiedit': case 'patch': case 'notebookedit': return t('events.edit', { file: base(f) });
    // what the command does, in words: never the command line itself (that one travels as ev.command)
    case 'bash': case 'shell': case 'exec': case 'exec_command': case 'local_shell': case 'unified_exec': return clip(humanizeCommand(input.command || input.cmd || ''), 70);
    case 'grep': return clip(t('events.grep', { pattern: input.pattern || '' }));
    case 'glob': case 'list': case 'ls': return clip(t('events.glob', { pattern: input.pattern || input.path || t('events.files') }));
    case 'websearch': return clip(t('events.websearch', { query: input.query || '' }));
    case 'webfetch': {
      try { return t('events.webfetch', { host: new URL(input.url).host }); } catch { return t('events.web'); }
    }
    case 'askuserquestion': case 'question': case 'ask_user_choice': case 'ask_user_question': case 'ask_user': {
      const q = input.questions?.[0]?.question || input.question;
      return q ? clip(t('events.askWhat', { question: q })) : t('events.ask');
    }
    case 'exitplanmode': return t('events.plan');
    case 'enterplanmode': return t('events.planning');
    case 'skill': return clip(t('events.skill', { skill: input.skill || '' }));
    default: {
      const mine = myToolOf(tool, input); // one of your own tools
      if (mine) return clip(t('act.myTool', { name: mine }));
      if (tl.startsWith('mcp__')) return clip(humanizeTool(tool));
      return clip(f ? t('act.read', { file: base(f) }) : tool ? humanizeTool(tool) : t('events.working'));
    }
  }
}

export { clip };

// what each rule says, as the roles there are now (a rule for the tech lead is the backend's work…)
export const roleForPath = (...a) => canon(roleForPathOf(...a));
export const roleForCommand = (...a) => canon(roleForCommandOf(...a));
export const roleForText = (...a) => canon(roleForTextOf(...a));
export const roleForTool = (...a) => canon(roleForToolOf(...a));
