// Dev Team Office's MCP server (`dev-team-office mcp`): any agent with MCP (Claude Code, Codex,
// OpenCode, Gemini, Cursor…) can register its projects with the office, see what each one brings,
// tell the office which phase it is in and send work to another agent, without knowing the API.
//
// stdio transport: JSON-RPC 2.0, one message per line (stdout only carries protocol; notices go
// to stderr). It talks to the office through its API (Unix socket or HTTP). If the office is not
// running, what gets registered (projects, offices) is saved in the SQLite database anyway and shows
// up when it opens.

import { addItems, itemsOf, ITEM_SCHEMA, MAX_ITEMS } from './archive-items.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { detectHarness, harnessId, projectRoot, HARNESS_IDS, AGENT_ROLE_IDS, ROLE_NAME, RETIRED } from '../integrations/common/devteam.mjs';
// the roles an agent may report: today's, and the retired ones (drawn as the role that does that now)
const REPORT_ROLES = [...AGENT_ROLE_IDS, ...Object.keys(RETIRED)];
import { defaultLook } from '../public/sim.js';
import { realDir, insideDir } from './paths.js';
import { RESOURCE_KINDS, RESOURCE_LINKS } from '../public/impact.js';
import { guideFor, guideText } from './guides.js';
import { spawnOffice } from './lifecycle.js';
import { KNOWLEDGE_KINDS } from './store.js';
import { TALK } from '../character-sdk/talk.js';
import { toolSpec, toolNamed, runTool } from './mine.js';
import { setupDepartment } from './departments.js';
import { Archive } from './archive.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const KINDS = ['task', 'phase', 'phase_end', 'todos', 'waiting', 'error', 'turn_end', 'done', 'chat', 'agent_roles'];

const INSTRUCTIONS = `Dev Team Office is a live pixel-art office that shows what coding agents do: each character is someone of a dev team. The user gives the orders; the manager is the orchestrator, always in the office, and you and your subagents are the workers, who come in when there is work: backend, frontend, qa, devops and security.
To add yourself and this project to the office in one step, call join_office (or the user runs the \`join\` prompt): it starts the office if needed, registers the project and returns which character plays each subagent.
Use these tools to: register the current project (register_project) so the office can send it work; see what a project's harness brings (detect_project); tell the office which role and phase you are in while you work (report_activity: task → phase … → done); send a prompt to another registered agent (send_task); see which agent CLIs are installed (list_agents) and relay an instruction to the one and the model you pick (relay_instruction); and open herdr panes for side activities (open_pane).
Every office has the company's map room. Its archive keeps what the company knows: before starting a task, search it (search_knowledge, then get_knowledge for the whole entry) for decisions, docs, skills and connectors that apply; when you settle something worth keeping (a decision, a convention, how something works), save it (save_knowledge). Its orders cover several offices or projects at once (send_directive, list_directives); when a brief starts with 🏛 it is your part of one: do only this project's part.
Before a change that crosses repositories or touches shared infrastructure, read the company's architecture (get_architecture): which repositories each department has, which project uses what, who publishes to or consumes each queue and topic, and what a change of yours reaches.
To hand the office work the user asked for: list_characters says who does what (and what the personas can be asked for), send_brief leaves a brief for a department and the manager routes it, ask_character asks a persona for one of their actions, and follow_request tells how each one goes; when it brings questions, ask the user and reply with answer_questions; cancel_request stops it. They start real agents that spend tokens (and a persona's tools, credits): never send work nobody asked for, nor hand over the task you were given.
A company groups its repos in systems (a product: "Payments" = its core, its bff and its web; list_systems; the office's settings call them projects): a brief whose header says other artifacts use yours goes before theirs, so when you finish, call handoff with what they need to know (what changed in what you expose). A brief that carries "What X left" is the handoff of an artifact you use: build on it.
When a brief asks you to create infrastructure (🆕 a queue, a topic, a database, a scheduler…), declare it with declare_resource once it exists, so the company's map knows where it lives and who uses it.
A brief that starts with 🔁 is a step of a project loop: it lists its success criteria, numbered. Before you end, check each one for real and report all of them with loop_report; the loop moves on only when every criterion is met.
Your Playwright end-to-end tests show live in the office (each test, its steps and the browser's frames): run them with the trace on (\`npx playwright test --trace=on\`, or \`dev-team-office e2e -- <command>\`) so the user can watch the movie of each one.
The user may have their own tools (small programs they defined in the office): they show up as my_<name> tools; list_my_tools lists them and run_my_tool runs one by name. Use them when they fit what you are doing: they are what the user wants used for that.
If the office is not running, office_start opens it; office_status gives its URL. Reporting is best effort: never stop or retry your real work because the office is offline.`;

/** The connecting client's harness, from the name it sends in `initialize` (clientInfo.name). */
export function harnessOfClient(name = '') {
  const n = String(name).toLowerCase();
  if (/claude/.test(n)) return 'claude-code';
  if (/codex/.test(n)) return 'codex';
  if (/opencode/.test(n)) return 'opencode';
  if (/(^|[^a-z])pi([^a-z]|$)/.test(n)) return 'pi';
  return null;
}

const expand = (p) => String(p || '').trim().replace(/^~(?=$|\/)/, os.homedir());

/** The office API: through the Unix socket if it exists, otherwise over HTTP. null if it does not answer. */
function officeApi({ base, socket }) {
  // `timeout`: how long to wait for the answer (longer for what asks a model)
  return async function api(route, body, method = body === undefined ? 'GET' : 'POST', { timeout = 4000 } = {}) {
    const data = body === undefined ? undefined : JSON.stringify(body);
    if (socket && fs.existsSync(socket)) {
      const out = await new Promise((resolve) => {
        const req = http.request({ socketPath: socket, path: route, method, headers: { 'content-type': 'application/json', ...(data ? { 'content-length': Buffer.byteLength(data) } : {}) }, timeout }, (res) => {
          let s = '';
          res.on('data', (d) => { s += d; });
          res.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch { resolve(null); } });
        });
        req.on('error', () => resolve(undefined));
        req.on('timeout', () => { req.destroy(); resolve(undefined); });
        req.end(data);
      });
      if (out !== undefined) return out;
    }
    try {
      const res = await fetch(`${base}${route}`, { method, headers: { 'content-type': 'application/json' }, body: data, signal: AbortSignal.timeout(timeout) });
      return await res.json();
    } catch { return null; }
  };
}

// After receiving the team, does the agent already see it? (fresh: its agents folder did not exist when it opened)
const RELOAD = {
  'claude-code': (fresh) => (fresh ? 'Restart Claude Code to load them (`claude --continue` keeps this conversation).' : 'Claude Code loads them in a few seconds.'),
  opencode: () => 'Restart OpenCode to load them.',
  pi: () => 'In Pi, /reload loads them.',
  codex: () => 'Start a new Codex session to load them.',
};

const TOOLS = [
  {
    name: 'join_office',
    title: 'Join the office',
    description: 'One step to add this agent and its project to Dev Team Office: starts the office if it is not running, registers the project (its git root) with the agent calling this tool, and detects its subagents (from .claude/agents, .pi/agents, .opencode/agents, .codex/agents…) and the character each one plays (its `role:`, its name or its description). The roles its subagents do not cover (all of them, if it has none) are filled with the office team (architect, explorer, backend, frontend, QA) in the project, in the agent\'s own format. Returns the URL and the team. Idempotent.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Folder of the project (defaults to the current folder; its git root is used)' },
        office: { type: 'string', description: 'Office (team/domain) id or name; created if it does not exist. Defaults to the main office' },
        name: { type: 'string', description: 'Display name (defaults to the folder name)' },
        harness: { type: 'string', enum: HARNESS_IDS, description: 'Agent CLI that works on it (defaults to the caller)' },
        open: { type: 'boolean', description: 'Also open the game in the default browser' },
        team: { type: 'string', description: 'Team pack that fills the roles the agent lacks (default "example"; "none" to add none). See list_teams' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'office_status',
    title: 'Office status',
    description: 'Is Dev Team Office running? Returns its URL (open it in a browser to watch the team), the offices (teams/domains), the registered projects and the live agent sessions.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'daily',
    title: 'Daily standup (the latest)',
    description: 'The daily on demand, to tell the user the latest: what each character (role) did since the previous daily, what they are on now, what is waiting for the user and which briefs are still open. It also gathers the team at the table in the game and saves the minutes to the archive (minutes, tag daily). all=true: every department (office) of the company. The text comes in the office\'s language.',
    inputSchema: { type: 'object', properties: { office: { type: 'string', description: 'Office (department) id; defaults to the main one' }, all: { type: 'boolean', description: 'Every department at once' } }, additionalProperties: false },
    annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'office_start',
    title: 'Start the office',
    description: 'Starts Dev Team Office in the background if it is not running (web game at http://127.0.0.1:4317, log in ~/.dev-team-office/office.log) and returns its URL. With open=true it also opens the browser.',
    inputSchema: { type: 'object', properties: { open: { type: 'boolean', description: 'Open the game in the default browser' } }, additionalProperties: false },
    annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'detect_project',
    title: 'Detect a project',
    description: "What a project folder brings: which harnesses are configured (Claude Code, Codex, OpenCode, Pi), its entry points (pipelines, slash commands, prompts), and the role each subagent plays in the office (from the `role:` declared in its agent file). Defaults to the current folder.",
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Full path of the project (defaults to the current folder)' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'register_project',
    title: 'Register a project',
    description: 'Registers a project folder with the agent CLI that serves it, so the office can send it prompts and route its activity to an office (team/domain). Idempotent: registering the same folder and harness again updates it. The harness defaults to the agent calling this tool.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Full path of the project (defaults to the current folder)' },
        harness: { type: 'string', enum: HARNESS_IDS, description: 'Agent CLI that works on it (defaults to the caller)' },
        name: { type: 'string', description: 'Display name (defaults to the folder name)' },
        office: { type: 'string', description: 'Office (team/domain) id or name; created if it does not exist. Defaults to the main office' },
        instructions: { type: 'string', description: 'How to work with it (conventions, commands, what not to touch): it goes on top of every brief, pipeline, directive and question to it. Empty removes them' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'list_projects',
    title: 'List projects',
    description: 'The registered projects (path, harness, office, entry points) and whether an agent session is open on each.',
    inputSchema: { type: 'object', properties: { office: { type: 'string', description: 'Only the projects of this office' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'update_project',
    title: 'Update a project',
    description: 'Changes a registered project: its name, path, harness, office (department) or instructions.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, name: { type: 'string' }, path: { type: 'string' }, harness: { type: 'string', enum: HARNESS_IDS }, office: { type: 'string' }, instructions: { type: 'string', description: 'How to work with it (conventions, commands, what not to touch): it goes on top of every brief, pipeline, directive and question to it. Empty removes them' } },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'remove_project',
    title: 'Remove a project',
    description: 'Unregisters a project from the office (its files are not touched).',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'list_offices',
    title: 'List offices',
    description: 'The departments of the company (each one an office: a team or domain) with their timezone, instructions and how many projects and sessions they have.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'create_office',
    title: 'Create a department',
    description: 'Adds a department (an office: a team or domain, like a real company): its name, and optionally its instructions (how to work there), its IANA timezone (for its clock, daylight and weather) and location. Then give it its projects with register_project or update_project. Use it when a directive is for a department that does not exist yet.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' }, kind: { type: 'string', enum: ['dev', 'research', 'marketing'], description: 'dev (software, the default); research (R&D: writes papers that improve the instructions and the archive, with the persona plugins its departments have); marketing (social media: posts and images, with the tools the company picks in Settings › Tools). research and marketing come with a working folder and its agent, their skills, connectors and experts' }, timezone: { type: 'string', description: 'IANA zone, e.g. Europe/Madrid' }, location: { type: 'string', description: 'City or "lat,lon" for the weather' }, instructions: { type: 'string', description: 'How to work in this department: they go with every brief, directive and question to its projects' } },
      required: ['name'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'update_office',
    title: 'Update a department',
    description: 'The departments maintainer: changes a department (an office) — its name, timezone, location, instructions (how to work there; empty removes them) or autonomy (guided: the analyst reviews each brief and the agent asks when in doubt; balanced: reviews, then works to the end; autonomous: no review; empty: the company\'s).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Department id or name' }, name: { type: 'string' }, timezone: { type: 'string' }, location: { type: 'string' }, instructions: { type: 'string' }, autonomy: { type: 'string', enum: ['', 'guided', 'balanced', 'autonomous'] } },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'get_instructions',
    title: 'Get the instructions for a project',
    description: 'How to work with a project folder: its department\'s instructions and its own (the same ones that go on top of every brief to it). Read them before starting work in a project.',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Full path of the project (defaults to the current folder)' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'report_activity',
    title: 'Report activity',
    description: `Tells the office what you are doing so the right character animates it. Send kind "task" when you start (text = the request in one line, level = simple | substantial | critical), "phase" each time the role or phase changes (role + phase + short text, e.g. qa/red "2 tests fail: cart.test.ts", backend/implement, qa/green "14/14", backend/review), "todos" with the plan, "waiting" when you need the user, "error" when blocked, and "done" with a summary at the end. "agent_roles" teaches the office which of your subagents plays which role ({ name: role }). Roles: ${AGENT_ROLE_IDS.join(', ')} (planning, stories, criteria and acceptance go as manager; review and architecture as backend; design as frontend). Best effort: if the office is offline, keep working.`,
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: KINDS },
        text: { type: 'string', description: 'Short detail (≤ 80 chars is best)' },
        role: { type: 'string', enum: REPORT_ROLES },
        phase: { type: 'string', description: 'e.g. story, analysis, architecture, red, implement, green, refactor, review, approve, accept, blocked' },
        from: { type: 'string', enum: REPORT_ROLES, description: 'Role handing over the turn (defaults to the previous one)' },
        todos: { type: 'array', items: { type: 'object', properties: { content: { type: 'string' }, status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] } }, required: ['content'] } },
        level: { type: 'string', enum: ['simple', 'substantial', 'critical'], description: 'With kind "task": the development flow level you chose (simple: a bounded change; substantial: a feature or refactor; critical: payments, auth, data, production or security)' },
        roles: { type: 'object', additionalProperties: { type: 'string' }, description: 'For agent_roles: subagent name → role' },
        cwd: { type: 'string', description: 'Project folder (defaults to the current one)' },
      },
      required: ['kind'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'send_task',
    title: 'Send a task',
    description: "Sends a prompt to a registered project's agent (by id or path): the office hands it to an open session of that agent or starts a new one, through the project's harness entry point (entry: a pipeline or command id from detect_project; default: the plain prompt).",
    inputSchema: {
      type: 'object',
      properties: { project: { type: 'string', description: 'Registered project id or its full path' }, text: { type: 'string' }, entry: { type: 'string', description: 'Entry point id (default "prompt")' }, newSession: { type: 'boolean', description: 'Always start a new session' } },
      required: ['project', 'text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  {
    name: 'list_characters',
    title: 'Who is who in the office',
    description: "Every character of the office and what each one does: the team (manager, backend, frontend, QA), the visiting specialists (DevOps/SRE, security), the plugins' personas (the designer, the community manager, the YouTube researcher, the product owners…) and the experts in a skill; and what makes each one show up. For one of the user's own characters (crew:…), what they can be asked (asks; words: it goes with what the user wants) with ask_character. For a persona, also the actions you can ask for with ask_character, what each one can start from (takes) and gives (makes), and whether an agent does the work now. Use it when the user asks what a character is for.",
    inputSchema: { type: 'object', properties: { office: { type: 'string', description: 'Only who works in this department (id or name)' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'send_brief',
    title: 'Send a new request to the office',
    description: "The whiteboard's New request: what the user needs, in words, for a department. The manager decides which project it goes to (the first one it names, the only one, or, naming none, the ones its words reach: several become a directive) and may ask questions before it goes to work. It starts an agent that changes that project's files: send only work the user asked for, and never the task you are doing yourself. For several projects by name, send_directive; when you already know the project, send_task; when you want to pick the agent and a folder, relay_instruction. Returns an id: follow_request tells how it goes and brings the questions.",
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'What is needed, as the user said it' },
        office: { type: 'string', description: "Department (id or name). By default, the one of the project you are in, or the one on the user's screen" },
        agent: { type: 'string', enum: HARNESS_IDS, description: "The installed agent that runs it (list_agents). By default, the project's own" },
        model: { type: 'string', description: 'Its model (only with agent)' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'ask_character',
    title: 'Ask a character for something',
    description: "Asks a character of the office for something. What the user wants goes in text, whoever it is. A persona (plugin:…) also has actions (list_characters): images from the designer, a post from the community manager… name one when it fits. It is done in the background and delivered as a work (w-…): follow it with follow_request, which also brings their question if they have one. To chain, pass in `from` a finished work (w-…) or an archive entry (k…) that the action takes: a post from an article, the images from that post. Their tools can spend the user's credits, and the community manager's can queue or publish on the user's real networks: ask only for what the user asked for, and never for something to be published unless they said so.",
    inputSchema: {
      type: 'object',
      properties: {
        character: { type: 'string', description: 'Who: id (plugin:graphic-design, crew:translator) or name (Valentina)' },
        action: { type: 'string', description: 'For a persona, optional: one of her actions, by id (image, draft…)' },
        text: { type: 'string', description: 'What it is about, and any detail the user gave' },
        from: { type: 'string', description: 'What it starts from: a finished work (w-…) or an archive entry (k…)' },
        count: { type: 'integer', minimum: 1, maximum: 10, description: 'How many, for the actions that make several (max in list_characters)' },
        office: { type: 'string', description: 'Department (id or name), when the persona works in several' },
      },
      required: ['character'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'follow_request',
    title: 'How a request is going',
    description: "How something sent to the office is going, by the id its tool returned (a brief under review, a task, a directive, or a persona's work): its status, its questions, and its result when it is done. Without an id, everything in progress, what waits for the user's answer and what ended last. Tasks, reviews and directives live in the running office's memory: they are gone when it restarts.",
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The request (c…, t…, d… or w-…)' }, office: { type: 'string', description: 'Without an id: only this department (id or name)' } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'answer_questions',
    title: "Answer what is asked about a request",
    description: "The manager's questions before a brief goes to work, or the one question of a character about their work (follow_request shows them, status asking). Answer with what the user said: ask the user, do not make the answers up. One answer per question, in order (\"\" for one left open), or skip: true when the user says the team should decide. It goes to work then.",
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The brief under review (c…) or the work (w-…)' }, answers: { type: 'array', items: { type: 'string' }, description: 'One per question, in order' }, skip: { type: 'boolean', description: 'Let the team decide' } },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'cancel_request',
    title: 'Cancel a request',
    description: "Stops something sent to the office, by its id: a brief under review, a task or a directive that has not ended, or a persona's work in progress (its agent is stopped). What an agent already changed stays as it is. A task an open session already took cannot be stopped from here: it says so. Only when the user wants it stopped.",
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'The request (c…, t…, d… or w-…)' } }, required: ['id'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'list_agents',
    title: 'List the agents installed here',
    description: 'The agent CLIs this machine can run (Claude Code, OpenCode, Pi, Codex): whether each is installed and the models it offers. Use it to pick the agent and model for relay_instruction.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'relay_instruction',
    title: 'Relay an instruction to an agent',
    description: 'Hands an instruction to the agent you pick (see list_agents), with the model you pick. By default (mode "work") the agent works on it in a new session. With mode "answer" it waits and returns the agent\'s answer as text: read-only, with no project context, the agent as a text generator. The agent must be installed here. Unlike send_task, it does not need a registered project: pass a project (id or path) or a folder.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The instruction (the prompt the agent will run)' },
        agent: { type: 'string', enum: HARNESS_IDS, description: 'Which agent runs it' },
        model: { type: 'string', description: 'Model for that agent, as its CLI takes it (e.g. "anthropic/claude-sonnet-5-5", "sonnet"); omit for the agent\'s own' },
        project: { type: 'string', description: 'Registered project id or path: its folder and department' },
        cwd: { type: 'string', description: 'Folder to work in (default: the office\'s)' },
        title: { type: 'string', description: 'Short title for the board' },
        mode: { type: 'string', enum: ['work', 'answer'], description: '"work" (default): the agent works on it in a new session and you get a task. "answer": you wait and get the agent\'s answer as text (read-only, no project context: the agent as a text generator)' },
        timeout: { type: 'number', description: 'With mode "answer": seconds to wait (default 120, at most 900)' },
      },
      required: ['text', 'agent'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  {
    name: 'open_pane',
    title: 'Open a herdr pane',
    description: 'Inside herdr (HERDR_ENV=1): opens a pane next to yours for a side activity — a command (tests in watch mode, a dev server, a long build) or another agent with its own prompt — and tells the office, which assigns it to a team member while it stays open. Read it with `herdr pane read <pane>`; close it with `herdr pane close <pane>`.',
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Shell command to run (for a command pane)' },
        agent: { type: 'string', enum: HARNESS_IDS, description: 'Start this agent instead of a command' },
        prompt: { type: 'string', description: 'Prompt for the agent' },
        role: { type: 'string', enum: REPORT_ROLES },
        title: { type: 'string' },
        direction: { type: 'string', enum: ['right', 'down'] },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  {
    name: 'list_teams',
    title: 'List team packs',
    description: 'The installable team packs (sets of subagents, one per office role) shipped with the office.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'install_team',
    title: 'Install a team pack',
    description: "Copies a team pack's agent files into a harness's agents folder (project scope with `project`, user scope otherwise).",
    inputSchema: {
      type: 'object',
      properties: { team: { type: 'string' }, harness: { type: 'string', enum: HARNESS_IDS }, project: { type: 'string', description: 'Project folder for project scope' } },
      required: ['team', 'harness'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'send_directive',
    title: 'Send a directive',
    description: "The map room's orders: one order for several offices or projects at once (\"every API exposes /health\"). First the office maps its impact (map_impact): the departments, projects and components it names, plus the projects or offices you pick (ids or paths, see list_projects; office ids or names, \"all\" for every registered project). If the order names something that is not on the map (\"the notifications service\"), it does not go: ask the user, for each one, whether it exists and where (project and folder), whether it must be created (in which project), or whether it is a new department, then call again with `answers`. Each project's agent gets a brief with its part and the components it touches; when all end, its minutes go to the archive.",
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'What every project must do' },
        title: { type: 'string', description: 'Short title (defaults to the first line)' },
        offices: { type: 'array', items: { type: 'string' }, description: 'Offices (ids or names) whose registered projects all get it, or ["all"]' },
        projects: { type: 'array', items: { type: 'string' }, description: 'Registered project ids or full paths' },
        systems: { type: 'array', items: { type: 'string' }, description: 'Systems (ids or names, see list_systems): all their artifacts get it, in the order of what each one uses (core → bff → web), each with the handoff of the ones it uses' },
        answers: {
          type: 'array',
          description: 'What the user said about each thing the order names that is not on the map (one per question)',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'The thing as the question named it, e.g. "servicio de notificaciones"' },
              action: { type: 'string', enum: ['exists', 'create', 'repo', 'newRepo', 'resource', 'department', 'ignore'], description: 'A component — exists: it is in `project` (and `path`); create: it is new, to be created in `project`; repo: it is a repository of its own at `where` (a folder: it is registered; a URL: noted); newRepo: a new repository, created empty at `where` and registered; resource: it is infrastructure (`kind`). Infrastructure (a queue, a topic, a database…) — exists: it is at `where`, used by `project`; create: `project` creates it. Any — department: it is a new department; ignore: not part of the system' },
              project: { type: 'string', description: 'For exists or create: the registered project (id or path)' },
              path: { type: 'string', description: 'Its folder inside the project (optional)' },
              where: { type: 'string', description: 'For repo or newRepo: the folder (full path) or the repository URL; for infrastructure: where it lives' },
              harness: { type: 'string', enum: ['claude-code', 'opencode', 'pi', 'codex', 'antigravity'], description: 'For repo or newRepo: the agent that works in it' },
              office: { type: 'string', description: 'For repo or newRepo: its department (id or name)' },
              kind: { type: 'string', enum: RESOURCE_KINDS, description: 'For resource: what it is' },
              how: { type: 'string', enum: RESOURCE_LINKS, description: 'For infrastructure that exists: how `project` uses it' },
              department: { type: 'string', description: 'For department: its name (defaults to the thing\'s name)' },
            },
            required: ['name', 'action'],
            additionalProperties: false,
          },
        },
      },
      required: ['text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  {
    name: 'map_impact',
    title: 'Map the impact of an order',
    description: 'Before a directive: which departments, projects, components and infrastructure (queues, topics, databases, third-party APIs, schedulers…) of the company an order touches (by what it names, plus the projects or offices you pick), and what it names that is not on the map (to ask the user about). With think, the model chosen in the office (⚙ › Models) adds how each repo is touched and what the words missed (it takes a while). Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The order' },
        offices: { type: 'array', items: { type: 'string' } },
        projects: { type: 'array', items: { type: 'string' } },
        systems: { type: 'array', items: { type: 'string' } },
        think: { type: 'boolean', description: 'Ask the office\'s model too (default false)' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_architecture',
    title: 'The company\'s architecture',
    description: 'How everything on the office\'s map relates, from a repository up to the whole company: each area with its projects, each project with its repositories in the order a change goes, what each repository uses of another (it calls its API, uses it as a library, consumes its events, reads its data) and who uses it, the infrastructure (queues, topics, databases, caches, third-party APIs…) with who publishes, consumes, reads or calls it, and a review of what deserves a look (a queue nobody consumes, a project whose repositories nothing relates…). Read it before a change that crosses repositories.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_systems',
    title: 'List the systems',
    description: 'The systems (a product or business project: "Payments"; the office\'s settings call them projects, and its registered repos repositories) and their artifacts: which repo (or component of one) each is, its kind (frontend, bff, backend…), what it uses, the order a change goes in (core → bff → web) and the team that answers for it. A repo has one owner department but can be an artifact of other departments\' systems (shared).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'handoff',
    title: 'Leave the handoff for the artifacts that use yours',
    description: 'When your brief is part of a system (its header says "used by …"), call this as you finish: what the artifacts that use yours need to know to do their part (what changed in what you expose: endpoints, request/response shapes, types, events, flags, how to try it). Their briefs carry it; they go after yours.',
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'The handoff, short and concrete' } }, required: ['text'], additionalProperties: false },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'tell_office',
    title: 'Tell the office how your work goes, or ask',
    description: 'When your brief brings a 💬 with a work id (w-…), you are one of the office\'s characters, and this is how you talk with the office while you work, whatever you do inside. progress: how it is going, in a few plain words for someone who does not program, each time you start something different (never a command, a path or a tool\'s name). ask: one question only the user can answer, with 2 to 4 options when you can; then end your turn: you are called again with the answer. fail: it cannot be done, and why. The result goes with deliver_work.',
    inputSchema: {
      type: 'object',
      properties: {
        work: { type: 'string', description: 'The work id, as the brief says (w-…)' },
        say: { type: 'string', enum: ['progress', 'ask', 'fail'] },
        text: { type: 'string', description: 'In the user\'s language' },
        options: { type: 'array', items: { type: 'string' }, description: 'Only for ask: the answers to pick from (2 to 4, a few words each)' },
      },
      required: ['work', 'say', 'text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'deliver_work',
    title: "Deliver a persona's work to the office",
    description: 'When your brief ends with 📦 and a work id (w-…), it is the work of one of the office\'s personas (a plugin: the graphic designer, the community manager, the YouTube researcher…). As you finish, deliver it: its text (the whole result in Markdown: what the next persona will use, e.g. each network\'s copy of a post), its files (absolute paths inside your folder: the images you made) and, if the brief asks for it, its data (a JSON object). The user sees it in the office and passes it on to the next persona.',
    inputSchema: {
      type: 'object',
      properties: {
        work: { type: 'string', description: 'The work id, as the brief says (w-…)' },
        title: { type: 'string', description: 'A short title for it (optional)' },
        text: { type: 'string', description: 'The whole result, in Markdown' },
        files: { type: 'array', items: { type: 'string' }, description: 'Absolute paths of the files you made, inside your folder' },
        data: { type: 'object', description: 'What the brief asks for as data (a JSON object), if anything' },
        next: { type: 'array', items: { type: 'string' }, maxItems: 3, description: 'Up to 3 things the user may want to ask you next about this, as they would say them, in their language and up to 40 characters each ("Make it shorter"): they are buttons under your answer' },
        character: {
          type: 'object', description: 'Only when the user asked you to make a character (an expert, an assistant…): the office adds them right away, and the user can write to them. Never leave it as a step for the user',
          properties: {
            name: { type: 'string', description: 'Their first name (up to 30 characters)' },
            does: { type: 'string', description: 'What they do, in a few words (up to 60 characters)' },
            job: { type: 'string', description: `How they do what they are asked and what they deliver, told to them (up to ${TALK.job} characters). Longer: save it with save_knowledge and give its id in knowledge` },
            description: { type: 'string', description: 'One sentence for the user' },
            action: { type: 'string', description: 'The text of their button, starting with a verb (up to 28 characters)' },
            icon: { type: 'string', description: 'One emoji' },
            sex: { type: 'string', enum: ['f', 'm'] },
            knowledge: { type: 'string', description: 'The id of the archive entry with all they know' },
          },
          required: ['name', 'does', 'job'],
          additionalProperties: false,
        },
      },
      required: ['work'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'get_work',
    title: "Read a persona's work",
    description: 'The whole of a work of the office\'s personas (w-…): what its agent delivered (its text, its files) and what was made from it. A brief that starts from another persona\'s work (📥) carries only its beginning when it is long: read the rest here.',
    inputSchema: { type: 'object', properties: { work: { type: 'string', description: 'The work id (w-…)' } }, required: ['work'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'loop_report',
    title: 'Report the success criteria of your loop step',
    description: 'When your brief starts with 🔁 it is a step of a project loop, with its success criteria numbered. As you finish, check each criterion for real (run its check command if it has one) and report every one: met or not, and why not. The loop goes to its next step only when all are met; otherwise this step comes back with what is missing.',
    inputSchema: {
      type: 'object',
      properties: {
        results: {
          type: 'array', description: 'One per criterion', minItems: 1,
          items: { type: 'object', properties: { criterion: { type: 'integer', description: 'Its number in the brief (1, 2, …)' }, met: { type: 'boolean' }, note: { type: 'string', description: 'Evidence, or what is missing (short)' } }, required: ['criterion', 'met'], additionalProperties: false },
        },
        loop: { type: 'string', description: 'The loop (its name or id, as the brief says); by default, the one running in this folder' },
        step: { type: 'integer', description: 'The step number; by default, the one going' },
      },
      required: ['results'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'declare_resource',
    title: 'Put infrastructure on the company\'s map',
    description: 'The infrastructure your project uses or created that is not a repository of the office: a queue, a topic, a database, a cache, a storage bucket, another team\'s service, a third-party API, a scheduler, or a repository the office does not have. Say where it lives and how this project uses it: an order that names it later reaches this project, and the impact map stops asking about it. Same kind and name: it is updated.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: RESOURCE_KINDS },
        name: { type: 'string', description: 'Its name as the code calls it: refunds, orders.created, customers…' },
        tech: { type: 'string', description: 'What it runs on: SQS, Kafka, PostgreSQL, Stripe…' },
        location: { type: 'string', description: 'Where it lives: an account, a cluster, a URL (never a secret)' },
        how: { type: 'string', enum: RESOURCE_LINKS, description: 'How this project uses it (default uses; owns if it created it)' },
        notes: { type: 'string' },
      },
      required: ['kind', 'name'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'list_loops',
    title: 'List the project loops',
    description: 'The project loops: each one\'s steps and success criteria, which step is going, how each criterion is (met, not met, not reported) and whether its project is working or idle.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_directives',
    title: 'List directives',
    description: 'The latest orders of the map room, with how each project is doing, and what each office is doing right now.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'search_knowledge',
    title: 'Search the archive',
    description: 'The company archive, its knowledge base: business rules, the glossary, documents, decisions, minutes (of directives), skills and connectors, shared by every office. Ask it in plain words before assuming a business fact: it returns the most relevant passages (from your project, your department and the company) with an id like [k12§3] to cite, and the glossary terms involved. A question with no answer is recorded so a human fills it in. get_knowledge returns an entry whole. Without query (or with kind), it lists entries.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What you need to know, in plain words (empty: the newest entries)' },
        kind: { type: 'string', enum: KNOWLEDGE_KINDS },
        limit: { type: 'number', description: 'At most this many (default 10)' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_sources',
    title: 'List the data sources',
    description: "The data sources the user plugged into the office's switch and shares with agents (a database, a REST API, a command such as psql, an MCP server, a file): their ids, names and kinds. Read one with read_source.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'read_source',
    title: 'Read a data source',
    description: "Reads a data source of the office's switch (list_sources) and returns its data raw, as it comes (JSON, rows, CSV or text, capped at 256 KB / 500 rows). Use it as input for your work; what to do with it is up to your brief. A source the user unplugged, or does not share with agents, says so.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The source id (from list_sources or the 🔌 line of your brief)' },
        query: { type: 'object', description: 'Optional, by kind: { params } for a URL, { query, params } for SQLite, { args } for a command, { tool, arguments } for an MCP server', additionalProperties: true },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'get_knowledge',
    title: 'Read an archive entry',
    description: 'An entry of the archive, whole: by its id (from search_knowledge), or a skill or connector by its name.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, name: { type: 'string', description: "A skill's or connector's name" }, kind: { type: 'string', enum: ['skill', 'connector'] } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'add_to_archive',
    title: 'Add items to the archive',
    description: "The archive's standard way in, for one item or many (up to 200) of any kind: note, decision, doc, term, minute, skill, connector, paper, article. Each item's content is its body, a file ({ name, text | base64 }) or a URL to fetch (a YouTube video or playlist brings its transcripts). Give each item an origin (a URL, or your own id such as \"crm:ticket/123\") and sending it again (same kind) updates that entry instead of duplicating it. Each item answers on its own: created, updated, same, or its error. The same shape as POST /v1/archive/items; its JSON Schema: GET /v1/archive/schema.",
    inputSchema: {
      type: 'object',
      properties: { items: { type: 'array', minItems: 1, maxItems: MAX_ITEMS, items: (({ $schema, $id, ...rest }) => rest)(ITEM_SCHEMA) } },
      required: ['items'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  {
    name: 'save_knowledge',
    title: 'Save to the archive',
    description: 'Saves what the company should remember: a note, a decision, a doc, a skill (name + title: what it does and when to use it + body: its instructions in Markdown) or a connector (name + title: what information it gives + command/args for a local MCP server or url for a remote one + body: how to set it up; never write a secret), or a paper (R&D: title + body in Markdown + proposals: the instructions it proposes, each { target: "company" | a department id or name | a project folder, text }; the user incorporates them), or an article (R&D, for readers outside the company: title + body in Markdown + excerpt + imagePrompt + proposals: its key conclusions as instructions). A doc that came from a URL (the transcript of a video, a page) carries it as origin. A skill or connector whose name already exists is updated; any entry is updated by passing its id. Skills and connectors are installed in projects from the archive floor.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: KNOWLEDGE_KINDS.filter((k) => k !== 'minute') },
        title: { type: 'string' },
        body: { type: 'string', description: 'Markdown' },
        name: { type: 'string', description: 'For a skill or connector: lowercase with dashes' },
        tags: { type: 'array', items: { type: 'string' } },
        office: { type: 'string', description: 'Only for this office (id or name); default: the whole company' },
        command: { type: 'string', description: "Connector: the local MCP server's command" },
        args: { type: 'array', items: { type: 'string' }, description: "Connector: the command's arguments" },
        url: { type: 'string', description: "Connector: a remote MCP server's URL" },
        proposals: { type: 'array', items: { type: 'object', properties: { target: { type: 'string', description: '"company" (the standards), a department (id or name) or a project folder' }, text: { type: 'string', description: 'The instruction, short and imperative' } }, required: ['target', 'text'], additionalProperties: false }, description: 'Paper: the instructions it proposes. Article: its key conclusions, as instructions' },
        excerpt: { type: 'string', description: "Article: its standfirst, 1-2 sentences" },
        imagePrompt: { type: 'string', description: 'Article: one sentence in English describing a photographic cover image (a scene; no text, logos or real people)' },
        origin: { type: 'string', description: 'Where it came from: a URL (a video, a page) or a file' },
        id: { type: 'string', description: 'Update this entry' },
      },
      required: ['kind', 'title'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'get_activity',
    title: "Read the office's activity log",
    description: "What happened in the office over a period: the agents' work by department (turns, hours, how many ended badly), which roles, experts and plugins worked and with which tools, what the user used of the office and what they never touched, and the office's own model calls. Use it to see what is worked on, what fails and what is useful (an R&D review paper, for one). It never has prompts or commands.",
    inputSchema: { type: 'object', properties: { days: { type: 'number', description: 'How many days back (default 30)' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_my_tools',
    title: "List the user's own tools",
    description: "The user's own tools: small programs they defined in Dev Team Office (› Mine) for concrete jobs, with what each does and its parameters. Each one is also a tool of its own (my_<name>); run_my_tool runs one by name (also one added after this session started).",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'run_my_tool',
    title: "Run one of the user's tools",
    description: "Runs one of the user's own tools (see list_my_tools) in your working folder, with its parameters, and returns its output and exit code.",
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: 'The tool (as list_my_tools names it)' }, args: { type: 'object', additionalProperties: { type: 'string' }, description: 'Its parameters, by name' } },
      required: ['name'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
];

class ToolError extends Error {}
const need = (v, msg) => { if (!v) throw new ToolError(msg); return v; };

// The server's prompts: in Claude Code they are commands (/mcp__dev-team-office__join).
const PROMPTS = [
  {
    name: 'join',
    title: 'Join Dev Team Office',
    description: 'Add this agent and its project to Dev Team Office: starts the office if needed, registers the project and shows which character plays each subagent.',
    arguments: [{ name: 'office', description: 'Office (team) to join; created if it does not exist', required: false }],
  },
];

function getPrompt(name, args = {}) {
  if (name !== 'join') return null;
  const office = String(args.office || '').trim();
  return {
    description: PROMPTS[0].description,
    messages: [{
      role: 'user',
      content: { type: 'text', text: `Call the dev-team-office MCP tool join_office${office ? ` with office "${office}"` : ''} to add this project to Dev Team Office. Then tell me in a few lines: the office URL, how the project was registered, and the team table (each subagent → the character and role it plays). Do not edit any file.` },
    }],
  };
}

/**
 * The server, without transport (to test it and for stdio).
 * opts: { base, socket, version, cwd, openStore, env, startOffice }
 */
export function createMcp({ base = 'http://127.0.0.1:4317', socket = null, version = '0.0.0', cwd = process.cwd(), openStore, env = process.env, startOffice } = {}) {
  const api = officeApi({ base, socket });
  let client = { name: '', version: '' };
  let store = null;
  const local = () => {
    if (!store) {
      need(openStore, 'the office is not running');
      store = openStore();
    }
    return store;
  };
  const running = async () => { const h = await api('/v1/health'); return h?.name === 'dev-team-office' ? h : null; };
  const where = (p) => realDir(path.resolve(expand(p) || cwd));
  const okOr = (out) => { if (!out) throw new ToolError(`no answer from the office at ${base}`); if (out.ok === false) throw new ToolError(out.error || 'failed'); return out; };

  /** Who a request is from, as the office shows it. */
  const sender = () => `MCP · ${client.name || 'agent'}`;
  /** What an id of the office is (the prefix each part of the office gives its own). */
  function requestKind(id) {
    const s = String(id || '');
    const kind = /^w-[\w-]+$/.test(s) ? 'work' : { c: 'review', d: 'directive', t: 'task' }[/^[cdt][a-z0-9]+$/.exec(s)?.[0][0]];
    return need(kind, `"${s}" is not a request's id (c…, t…, d… or w-…)`);
  }

  async function findOffice(ref, { create = false } = {}) {
    if (!ref) return undefined;
    const live = await running();
    const offices = live ? (await api('/v1/offices'))?.offices || [] : local().listOffices();
    const key = String(ref).toLowerCase();
    const hit = offices.find((o) => o.id === key || String(o.name || '').toLowerCase() === key);
    if (hit) return hit.id;
    if (!create) throw new ToolError(`unknown office "${ref}"`);
    const out = live ? await api('/v1/offices', { name: ref }) : local().createOffice({ name: ref });
    return okOr(out).office.id;
  }

  async function listAgents(office) {
    if (await running()) return ((await api(`/v1/agents${office ? `?office=${encodeURIComponent(office)}` : ''}`))?.agents || []).filter((a) => a.registered);
    return local().listAgents().filter((a) => !office || a.office === office).map((a) => {
      const d = detectHarness(a.path);
      return { ...a, exists: d.exists, kinds: d.kinds, entries: d.entries.filter((e) => e.harnesses.includes(a.harness)).map((e) => ({ id: e.id, label: e.label })), sessions: [] };
    });
  }

  // the user's own tools (server/mine.js): from the office (or its database, if it is off), a few seconds fresh
  let mineCache = { at: 0, tools: [] };
  // the tools of the plugins that are on (server/plugins.js): the office runs them, so only while it is running
  let pluginCache = { at: 0, tools: [] };
  async function pluginTools() {
    if (Date.now() - pluginCache.at < 3000) return pluginCache.tools;
    let tools = [];
    try { if (await running()) tools = (await api('/v1/plugins/tools'))?.tools || []; } catch { tools = []; }
    pluginCache = { at: Date.now(), tools };
    return tools;
  }
  async function usePlugin(name, args = {}) {
    const out = await api(`/v1/plugins/tools/${encodeURIComponent(name)}`, { args, from: harnessOfClient(client.name) || client.name || 'agent' }, 'POST', { timeout: 20 * 60_000 });
    if (!out?.ok) throw new ToolError(out?.error || 'the office did not answer');
    return { text: out.text || '', data: out.data ?? undefined };
  }

  async function myTools() {
    if (Date.now() - mineCache.at < 3000) return mineCache.tools;
    let tools = [];
    try {
      if (await running()) tools = (await api('/v1/mine/tools'))?.tools || [];
      else if (openStore) tools = local().listMine('tool').filter((x) => x.enabled);
    } catch { tools = []; }
    mineCache = { at: Date.now(), tools };
    return tools;
  }
  async function useMine(name, args = {}) {
    const tool = toolNamed(await myTools(), name);
    need(tool, `no tool of the user named "${name}" (list_my_tools lists them)`);
    const out = await runTool(tool, args, { cwd, env });
    if (out.invalid) throw new ToolError(out.output);
    const head = out.timedOut ? `${tool.name}: stopped after ${tool.config?.timeout || 60} s` : `${tool.name}: exit ${out.code}`;
    return { text: `${head}\n${out.output.trim() || '(no output)'}`, error: out.timedOut || out.code !== 0 };
  }

  const summarize = (a) => ({ id: a.id, name: a.name, path: a.path, harness: a.harness, office: a.office, ...(a.instructions ? { instructions: a.instructions } : {}), ...(a.kinds?.length ? { kinds: a.kinds } : {}), ...(a.entries ? { entries: a.entries.map((e) => e.id) } : {}), ...(a.sessions ? { openSessions: a.sessions.filter((s) => s.live).length } : {}) });

  /** Starts the office if it is not running. Returns { h, started } (h: its health, or null if it could not). */
  async function ensureRunning() {
    let h = await running();
    if (h || !startOffice) return { h, started: false };
    await startOffice();
    for (let i = 0; i < 50 && !h; i++) { await new Promise((r) => setTimeout(r, 150)); h = await running(); }
    return { h, started: !!h };
  }

  const handlers = {
    async join_office({ path: p, office, name, harness, open, team: pack } = {}) {
      const { h, started } = await ensureRunning();
      const dir = projectRoot(where(p));
      let d = detectHarness(dir);
      if (!d.exists) throw new ToolError(`folder not found: ${dir}`);
      const reg = await handlers.register_project({ path: dir, office, name, harness });
      const officeId = reg.data.office;
      // the roles its subagents do not cover are filled by the office team (in its harness's format)
      let given = null;
      if (String(pack || '').toLowerCase() !== 'none') {
        const ask = pack ? { team: String(pack) } : {};
        if (h) given = okOr(await api(`/v1/agents/${encodeURIComponent(reg.data.id)}/team`, ask));
        else { const { provisionTeam } = await import('./team.js'); given = provisionTeam({ dir, harness: reg.data.harness, ...ask }); }
        if (given.installed) d = detectHarness(dir);
        else if (!['has-team', 'kept'].includes(given.reason)) throw new ToolError(`could not give it the team "${pack || 'example'}": ${given.reason}`);
      }
      // who is who: the names of that office's team (with their appearance, if the office is running)
      const look = h ? (await api(`/v1/settings?office=${encodeURIComponent(officeId || 'main')}`))?.office?.appearance || {} : {};
      const who = (role) => ({ ...defaultLook(role), ...(look[role] || {}) }).name || role;
      const mine = (d.subagents || []).filter((x) => x.scope === 'project');
      const global = (d.subagents || []).filter((x) => x.scope !== 'project' && x.harness === reg.data.harness);
      const team = [...mine, ...global].map((x) => ({ name: x.name, harness: x.harness, scope: x.scope, role: x.role, character: x.role ? who(x.role) : null, how: x.how }));
      // the calling session learns right away which subagent is which character
      const session = env.DEV_TEAM_OFFICE_SESSION || (harnessOfClient(client.name) === 'claude-code' ? env.CLAUDE_CODE_SESSION_ID : undefined);
      const roles = Object.fromEntries(team.filter((x) => x.role).map((x) => [x.name.toLowerCase(), x.role]));
      if (h && session && Object.keys(roles).length) await api('/v1/events/generic', { session, cwd: dir, kind: 'agent_roles', roles });
      if (h && open) { const { openBrowser } = await import('./lifecycle.js'); openBrowser(h.url); }
      const line = (x) => `  ${x.name}${x.scope === 'project' ? '' : ' (global)'} → ${x.role ? `${x.character} (${ROLE_NAME[x.role] || x.role})${x.how === 'declared' ? '' : ` · by its ${x.how}`}` : 'no role: add `role:` to its file'}`;
      const text = [
        h ? `🏢 Dev Team Office ${started ? 'started at' : 'is running at'} ${h.url}` : `🏢 Dev Team Office is not running: ${reg.data.registered ? 'registered' : 'saved'} for when it opens (dev-team-office)`,
        `${reg.data.registered ? '✓ Registered' : '✓ Already registered'}: ${reg.data.name} — ${reg.data.harness} at ${reg.data.path} (office ${officeId})`,
        ...(given?.installed ? [`✓ ${given.whole ? `The office gave it its team (${given.team}) as skills: ${given.files.length}` : `Its subagents did not cover ${given.skills.map((x) => ROLE_NAME[x.role] || x.role).join(', ')}, so the office added those skills of its team (${given.team}): ${given.skills.map((x) => x.name).join(', ')}`} in ${path.relative(dir, given.dir) || given.dir}/. ${RELOAD[reg.data.harness]?.(given.fresh) || ''}`.trim()] : []),
        'How the office shows your work: do the whole task in your own context (no subagents by role). Each character is a kind of work and shows when you do it (your files, commands and tools say which); load the team skill of the work at hand (team-plan, team-backend, team-frontend, team-qa, team-devops, team-security). Use a subagent only when it pays: a wide read-only search, research in parallel, or an independent verification with a fresh context.',
        ...(given?.legacy?.length ? [`Note: ${given.legacy.length} role subagent(s) the office left before are still in this project (${given.legacy.map((f) => path.basename(f)).join(', ')}); they are not needed: \`dev-team-office team remove --agent ${reg.data.harness === 'claude-code' ? 'claude' : reg.data.harness} --project ${dir}\` takes them away (tell the user; do not remove them yourself).`] : []),
        team.length ? `Team (${mine.length} project subagent(s)${global.length ? `, ${global.length} global` : ''}):\n${team.slice(0, 30).map(line).join('\n')}` : 'No subagents: you do the whole task with your context, and the office shows each character when its kind of work is done.',
        ...(d.roleIssues?.length ? [`Issues: ${d.roleIssues.join('; ')}`] : []),
        h ? `Watch it: open ${h.url}${env.HERDR_ENV === '1' ? ' · or run `dev-team-office monitor` in a herdr pane (each subagent opens its own pane)' : ''}` : '',
      ].filter(Boolean).join('\n');
      return { text, data: { url: h?.url || base, running: !!h, started, project: reg.data, team, given: given?.installed ? { as: 'skills', team: given.team, dir: given.dir, files: given.files, skills: given.skills, agents: given.agents, whole: given.whole, fresh: given.fresh } : null, legacy: given?.legacy || [], roleIssues: d.roleIssues || [] } };
    },

    async office_status() {
      const h = await running();
      if (!h) return { text: `Dev Team Office is not running. Start it with office_start (or run \`dev-team-office\` in a terminal).`, data: { running: false, url: base } };
      const offices = (await api('/v1/offices'))?.offices || [];
      const targets = (await api('/v1/agents'))?.agents || [];
      const agents = targets.filter((a) => a.registered);
      const sessions = targets.flatMap((tg) => (tg.sessions || []).map((s) => ({ agent: s.agent, session: s.session, live: !!s.live, project: tg.name, path: tg.path, office: tg.office })));
      return {
        text: `Dev Team Office ${h.version} is running at ${h.url} — ${offices.length} office(s), ${agents.length} registered project(s), ${sessions.length} live session(s).`,
        data: { running: true, url: h.url, version: h.version, herdr: h.herdr, offices: offices.map((o) => ({ id: o.id, name: o.name, timezone: o.timezone, agents: o.agents, sessions: o.sessions })), projects: agents.map(summarize), sessions },
      };
    },

    async daily({ office, all } = {}) {
      need(await running(), 'Dev Team Office is not running: start it with office_start');
      const out = okOr(await api(all ? '/v1/standup' : `/v1/offices/${encodeURIComponent(office || 'main')}/standup`, {}));
      const reports = (out.reports || [out]).map((r) => ({ office: r.office, name: r.name, from: r.from, empty: r.empty, lines: r.lines, people: r.people, waiting: r.waiting, open: r.open }));
      return { text: out.text, data: { reports } };
    },

    async office_start({ open } = {}) {
      need(startOffice || (await running()), 'cannot start the office from here');
      const { h, started } = await ensureRunning();
      if (!h) throw new ToolError('the office did not start: see ~/.dev-team-office/office.log');
      if (open) {
        const { openBrowser } = await import('./lifecycle.js');
        openBrowser(h.url);
      }
      return { text: `${started ? 'Started' : 'Already running'}: ${h.url}${open ? ' (opened in the browser)' : ''}`, data: { running: true, started, url: h.url } };
    },

    async detect_project({ path: p } = {}) {
      const dir = where(p);
      const d = detectHarness(dir);
      if (!d.exists) throw new ToolError(`folder not found: ${dir}`);
      const data = { path: d.dir, name: d.name, harnesses: d.harnesses, kinds: d.kinds, entries: d.entries.map((e) => ({ id: e.id, label: e.label, harnesses: e.harnesses, ...(e.stages ? { stages: e.stages.map((s) => `${s.role}/${s.phase}`) } : {}) })), roles: d.roles, ...(d.roleIssues?.length ? { roleIssues: d.roleIssues } : {}) };
      const roles = Object.entries(d.roles);
      return { text: `${d.name}: ${d.harnesses.length ? d.harnesses.join(' + ') : 'no harness configured'} · ${d.entries.length} entry point(s) · ${roles.length ? `roles: ${roles.map(([n, r]) => `${n}→${r}`).join(', ')}` : 'no subagent roles declared'}${d.roleIssues?.length ? ` · issues: ${d.roleIssues.join('; ')}` : ''}`, data };
    },

    async register_project({ path: p, harness, name, office, instructions } = {}) {
      const dir = where(p);
      const d = detectHarness(dir);
      if (!d.exists) throw new ToolError(`folder not found: ${dir}`);
      const h = harnessId(harness) || harnessOfClient(client.name) || d.harnesses[0];
      need(h, `which agent works on ${dir}? pass harness (${HARNESS_IDS.join(', ')})`);
      const officeId = await findOffice(office, { create: true });
      const live = await running();
      const existing = (await listAgents()).find((a) => realDir(a.path) === realDir(d.dir) && a.harness === h);
      let out;
      if (existing) {
        const patch = { ...(name ? { name } : {}), ...(officeId ? { office: officeId } : {}), ...(instructions !== undefined ? { instructions } : {}) };
        out = !Object.keys(patch).length ? { ok: true, agent: existing } : live ? await api(`/v1/agents/${encodeURIComponent(existing.id)}`, patch, 'PATCH') : local().updateAgent(existing.id, patch);
      } else {
        const body = { path: d.dir, harness: h, ...(name ? { name } : {}), ...(officeId ? { office: officeId } : {}), ...(instructions !== undefined ? { instructions } : {}) };
        out = live ? await api('/v1/agents', body) : local().createAgent(body);
      }
      const a = okOr(out).agent;
      return {
        text: `${existing ? 'Already registered' : 'Registered'}: ${a.id} — ${a.harness} at ${a.path} (office ${a.office})${live ? '' : ' · saved; it shows up when the office opens'}`,
        data: { ...summarize(a), registered: !existing, updated: !!existing, officeRunning: !!live },
      };
    },

    async list_projects({ office } = {}) {
      const id = office ? await findOffice(office) : undefined;
      const agents = await listAgents(id);
      return { text: agents.length ? agents.map((a) => `${a.id}: ${a.harness} · ${a.path} · office ${a.office}`).join('\n') : 'No registered projects. Use register_project.', data: { projects: agents.map(summarize) } };
    },

    async update_project({ id, ...patch } = {}) {
      need(id, 'id is required');
      if (patch.harness) patch.harness = need(harnessId(patch.harness), `unknown harness ${patch.harness}`);
      if (patch.office) patch.office = await findOffice(patch.office, { create: true });
      if (patch.path) patch.path = where(patch.path);
      const out = (await running()) ? await api(`/v1/agents/${encodeURIComponent(id)}`, patch, 'PATCH') : local().updateAgent(id, patch);
      const a = okOr(out).agent;
      return { text: `Updated ${a.id}: ${a.harness} at ${a.path} (office ${a.office})`, data: summarize(a) };
    },

    async remove_project({ id } = {}) {
      need(id, 'id is required');
      const out = (await running()) ? await api(`/v1/agents/${encodeURIComponent(id)}`, undefined, 'DELETE') : local().deleteAgent(id);
      okOr(out);
      return { text: `Removed ${id} (its files were not touched)`, data: { removed: id } };
    },

    async list_offices() {
      const offices = (await running()) ? (await api('/v1/offices'))?.offices || [] : local().listOffices();
      return { text: offices.map((o) => `${o.id}: ${o.name || 'Main office'}${o.timezone ? ` · ${o.timezone}` : ''}${o.instructions ? `\n  📋 ${o.instructions.replace(/\n/g, '\n     ')}` : ''}`).join('\n'), data: { offices } };
    },

    async create_office({ name, kind, timezone, location, instructions } = {}) {
      need(String(name || '').trim(), 'name is required');
      const body = { name, ...(kind ? { kind } : {}), ...(timezone ? { timezone } : {}), ...(location ? { location } : {}), ...(instructions ? { instructions } : {}) };
      let out;
      if (await running()) out = await api('/v1/offices', body);
      else {
        // offline: the department and its kit, straight in the database
        out = local().createOffice(body);
        if (out.ok && out.office.kind !== 'dev') out.setup = setupDepartment({ store: local(), archive: new Archive({ store: local(), registry: null }), office: out.office });
      }
      const o = okOr(out).office;
      const kit = out.setup?.agent ? ` · its agent works in ${out.setup.agent.path}; installed: ${(out.setup.installed || []).filter((x) => x.ok).map((x) => x.name).join(', ') || 'nothing'}` : '';
      return { text: `Office ${o.id} created: ${o.name}${o.kind && o.kind !== 'dev' ? ` [${o.kind}]` : ''}${o.timezone ? ` (${o.timezone})` : ''}${kit}`, data: o };
    },

    async update_office({ id, ...patch } = {}) {
      need(id, 'id is required');
      const officeId = need(await findOffice(id), `no department ${id}: create it with create_office`);
      const out = (await running()) ? await api(`/v1/offices/${encodeURIComponent(officeId)}`, patch, 'PUT') : local().updateOffice(officeId, patch);
      const o = okOr(out).office;
      return { text: `Department ${o.id} updated: ${o.name || 'Main office'}${o.instructions ? ' (with instructions)' : ''}${o.autonomy ? ` · autonomy: ${o.autonomy}` : ''}`, data: o };
    },

    async get_instructions({ path: p } = {}) {
      const dir = where(p);
      const store = local();
      const g = guideFor(store, dir);
      const text = guideText(g);
      return { text: text || `No instructions for ${dir} (nor for its department, nor company standards). Add them with update_project or update_office.`, data: g };
    },

    async report_activity(a = {}) {
      need(KINDS.includes(a.kind), `kind must be one of ${KINDS.join(', ')}`);
      if (a.kind === 'phase') need(a.role && a.phase, 'phase needs role and phase');
      const session = env.DEV_TEAM_OFFICE_SESSION || (harnessOfClient(client.name) === 'claude-code' ? env.CLAUDE_CODE_SESSION_ID : undefined) || undefined;
      const ev = {
        kind: a.kind,
        cwd: where(a.cwd),
        ...(session ? { session } : {}),
        ...(env.DEV_TEAM_OFFICE_OFFICE ? { office: env.DEV_TEAM_OFFICE_OFFICE } : {}),
        ...(a.text ? { text: String(a.text) } : {}),
        ...(a.role ? { role: a.role } : {}),
        ...(a.phase ? { phase: a.phase } : {}),
        ...(a.from ? { from: a.from } : {}),
        ...(a.todos ? { todos: a.todos } : {}),
        ...(a.kind === 'task' && ['simple', 'substantial', 'critical'].includes(a.level) ? { level: a.level } : {}),
        ...(a.roles ? { roles: a.roles } : {}),
        agent: harnessOfClient(client.name) || client.name || 'mcp',
      };
      const out = await api(`/v1/events/${encodeURIComponent(harnessOfClient(client.name) === 'pi' ? 'pi' : 'generic')}`, ev);
      if (!out) return { text: 'The office is offline: keep working (nothing to retry).', data: { delivered: false } };
      if (out.ok === false) throw new ToolError(out.error || 'rejected');
      return { text: out.accepted || a.kind === 'agent_roles' ? `🏢 ${a.kind}${a.role ? ` ${a.role}` : ''}${a.phase ? ` · ${a.phase}` : ''} ✓` : 'Ignored by the office: check the role/phase.', data: { delivered: true, accepted: out.accepted } };
    },

    async send_task({ project, text, entry, newSession } = {}) {
      need(project && String(text || '').trim(), 'project and text are required');
      need(await running(), 'the office is not running: start it with office_start');
      let id = project;
      if (/[/~]/.test(project)) {
        const dir = where(project);
        const hit = (await listAgents()).find((a) => realDir(a.path) === dir);
        id = need(hit, `no registered project at ${dir}: use register_project first`).id;
      }
      const out = okOr(await api(`/v1/agents/${encodeURIComponent(id)}/prompt`, { text, entry: entry || 'prompt', ...(newSession ? { session: null } : {}), from: `MCP · ${client.name || 'agent'}` }));
      const x = out.task || out.run || {};
      return { text: `Sent to ${id}: ${x.id || ''} ${x.status || ''}${x.detail ? ` (${x.detail})` : ''}`.trim(), data: { id: x.id, status: x.status, detail: x.detail, mode: out.mode } };
    },

    async list_agents() {
      need(await running(), 'the office is not running: start it with office_start');
      const agents = okOr(await api('/v1/launchers')).launchers || [];
      return {
        text: agents.map((a) => `${a.id}: ${a.available ? `installed (${a.path})` : 'not installed'}${a.models.length ? ` · models: ${a.models.slice(0, 12).map((m) => m.id).join(', ')}${a.models.length > 12 ? '…' : ''}` : ''}`).join('\n'),
        data: { agents },
      };
    },

    async list_characters({ office } = {}) {
      need(await running(), 'the office is not running: start it with office_start');
      const id = await findOffice(office);
      const out = okOr(await api(`/v1/characters${id ? `?office=${encodeURIComponent(id)}` : ''}`));
      const line = (c) => [
        `- ${c.icon ? `${c.icon} ` : ''}${c.name} — ${c.title} [${c.id}]: ${c.does} ${c.when}`,
        c.kind === 'persona' && !c.available ? `  (not available: ${c.why})` : '',
        ...(c.actions || []).map((a) => `  · ${a.id}: ${a.label}${a.takes.length ? ` (from: ${a.takes.join(', ')})` : ''} → ${a.makes}${a.max > 1 ? `, up to ${a.max}` : ''}`),
      ].filter(Boolean).join('\n');
      const group = (kind, title) => { const l = out.characters.filter((c) => c.kind === kind); return l.length ? `${title}\n${l.map(line).join('\n')}` : ''; };
      const others = `Nobody in particular\n${out.others.map((x) => `- ${x.name}: ${x.does}`).join('\n')}`;
      return { text: [group('team', 'The team'), group('visitor', 'Visiting specialists'), group('persona', "The plugins' personas"), group('crew', 'Characters the user hired (they watch something and tell the user)'), group('peer', "Characters of the user's other offices, or lent by someone else's (peer:…): what you ask goes to that office, on another computer. Only when the user asked for it"), group('expert', 'Experts in a skill'), others].filter(Boolean).join('\n\n'), data: { characters: out.characters, others: out.others } };
    },

    async send_brief({ text, office, agent, model } = {}) {
      need(String(text || '').trim(), 'text is required');
      need(!model || agent, 'model needs agent: whose model it is');
      need(await running(), 'the office is not running: start it with office_start');
      // the department you say, or the one of the project this agent is in
      const id = (await findOffice(office || env.DEV_TEAM_OFFICE_OFFICE)) || (await listAgents()).find((a) => insideDir(cwd, a.path))?.office;
      const out = okOr(await api('/v1/briefs', { text, ...(id ? { office: id } : {}), ...(agent ? { agent } : {}), ...(model ? { model } : {}), from: sender() }));
      const x = out.directive || out.clarify || out.task || out.run || {};
      const kind = out.directive ? 'directive' : out.clarify ? 'review' : 'task';
      const how = { directive: `it reaches ${out.target}: a directive`, review: 'the manager is reviewing it first and may have questions', task: 'an agent has it' }[kind];
      return { text: `Brief sent to ${out.target || 'the office'} (${how}): ${x.id || ''} ${x.status || ''}. Follow it with follow_request.`, data: { id: x.id, kind, status: x.status, target: out.target } };
    },

    async ask_character({ character, action, text = '', from, count, office } = {}) {
      need(character, 'character is required (list_characters shows them)');
      need(!from || /^(w-[\w-]+|k[\w-]+)$/.test(from), 'from is a finished work (w-…) or an archive entry (k…)');
      need(await running(), 'the office is not running: start it with office_start');
      const all = okOr(await api('/v1/characters')).characters.filter((c) => c.kind === 'persona' || (c.kind === 'crew' && c.asks));
      const key = String(character).trim().toLowerCase();
      const byId = all.filter((c) => c.id.toLowerCase() === key || c.id.toLowerCase() === `plugin:${key}` || c.id.toLowerCase() === `crew:${key}`);
      const hits = byId.length ? byId : all.filter((c) => String(c.name).toLowerCase() === key);
      need(hits.length, `nobody called "${character}" can be asked. There are: ${all.map((c) => `${c.name} [${c.id}]`).join(', ') || 'none'}`);
      need(hits.length === 1, `several characters are called "${character}": use the id (${hits.map((c) => c.id).join(', ')})`);
      const who = hits[0];
      const names = (who.actions || []).map((a) => a.id);
      need(!action || names.includes(action), names.length ? `${who.name} has no action "${action}": ${names.join(', ')}, or none: what the user wants, in text` : `${who.name} takes no action: say what the user wants in text`);
      const id = await findOffice(office);
      const source = from ? (from.startsWith('w-') ? { work: from } : { knowledge: from }) : null;
      const out = okOr(await api('/v1/works', { character: who.id, action, text, source, ...(count ? { count } : {}), ...(id ? { office: id } : {}), from: sender() }));
      return { text: `${who.name} is on it: ${out.work.id} "${out.work.title}" (${out.work.status}). Follow it with follow_request.`, data: { id: out.work.id, kind: out.work.kind, status: out.work.status, title: out.work.title, agent: out.agent, office: out.office } };
    },

    async follow_request({ id, office } = {}) {
      need(await running(), 'the office is not running: start it with office_start');
      if (id) {
        const kind = requestKind(id);
        if (kind === 'work') return handlers.get_work({ work: id });
        if (kind === 'review') {
          const c = need(okOr(await api('/v1/clarifications')).clarifications.find((x) => x.id === id), `unknown request ${id}`);
          const ask = c.status === 'asking' ? `\nQuestions for the user (answer_questions):\n${c.questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}` : '';
          return { text: `${c.id} · brief for ${c.name} (${c.status})${c.error ? `: ${c.error}` : ''}${ask}${c.task ? `\nIt became the task ${c.task}: follow that one.` : ''}`, data: c };
        }
        if (kind === 'directive') {
          const d = okOr(await api(`/v1/directives/${encodeURIComponent(id)}`)).directive;
          return { text: `${d.id} · "${d.title}" (${d.status}, ${d.done}/${d.total})\n${(d.parts || []).map((p) => `- ${p.name || p.target}: ${p.status}${p.detail ? ` — ${p.detail}` : ''}`).join('\n')}`, data: d };
        }
        const x = okOr(await api(`/v1/tasks/${encodeURIComponent(id)}`)).task;
        const said = x.result || (x.output || []).join('\n');
        return { text: `${x.id} · "${x.text}" (${x.status})${x.detail ? `: ${x.detail}` : ''}${said ? `\n\n${said}` : ''}`, data: { ...x, output: undefined, result: undefined } };
      }
      const o = await findOffice(office);
      const at = o ? `?office=${encodeURIComponent(o)}` : '';
      const [tasks, reviews, works, orders] = await Promise.all([api(`/v1/tasks${at}`), api(`/v1/clarifications${at}`), api('/v1/works?limit=50'), api('/v1/directives')]);
      const RUNNING = new Set(['queued', 'sent', 'running', 'working', 'reviewing', 'asking']);
      const list = [
        ...(okOr(reviews).clarifications || []).filter((c) => ['reviewing', 'asking'].includes(c.status)).map((c) => ({ id: c.id, kind: 'review', status: c.status, title: c.text, who: c.name, at: c.createdAt })),
        // a directive covers several departments: only in the whole company's list
        ...(o ? [] : okOr(orders).directives || []).map((d) => ({ id: d.id, kind: 'directive', status: d.status, title: d.title, who: `${d.done}/${d.total}`, at: d.createdAt })),
        ...(okOr(works).works || []).filter((w) => !o || w.office === o).map((w) => ({ id: w.id, kind: 'work', status: w.status, title: w.title, who: w.who, at: w.createdAt })),
        ...(tasks?.tasks || []).map((x) => ({ id: x.id, kind: 'task', status: x.status, title: x.text, who: x.agent, at: x.createdAt })),
      ].map((x) => ({ ...x, title: String(x.title || '').replace(/\s+/g, ' ').slice(0, 120) })).sort((a, b) => (b.at || 0) - (a.at || 0));
      const asking = list.filter((x) => x.status === 'asking');
      const going = list.filter((x) => RUNNING.has(x.status) && x.status !== 'asking');
      const ended = list.filter((x) => !RUNNING.has(x.status)).slice(0, 10);
      const part = (title, l) => (l.length ? `${title}\n${l.map((x) => `- ${x.id} ${x.kind} "${x.title}" (${x.who}): ${x.status}`).join('\n')}` : '');
      return { text: [part("Waiting for the user's answer (answer_questions)", asking), part('In progress', going), part('Ended last', ended)].filter(Boolean).join('\n\n') || 'Nothing has been sent to the office yet.', data: { asking, going, ended } };
    },

    async answer_questions({ id, answers = [], skip = false } = {}) {
      const kind = requestKind(id);
      need(['review', 'work'].includes(kind), 'id is the brief under review (c…) or a character\'s work (w-…)');
      need(skip || (Array.isArray(answers) && answers.some((a) => String(a || '').trim())), 'give the answers, or skip: true if the user says the team should decide');
      need(await running(), 'the office is not running');
      if (kind === 'work') {
        const w = okOr(await api(`/v1/works/${encodeURIComponent(id)}/answer`, skip ? { skip: true } : { text: answers.map((a) => String(a || '').trim()).filter(Boolean).join('\n') })).work;
        return { text: `${w.who} goes on with it: ${w.id} ${w.status}`, data: { id: w.id, status: w.status } };
      }
      const c = need(okOr(await api('/v1/clarifications')).clarifications.find((x) => x.id === id), `unknown request ${id}`);
      need(skip || answers.length <= c.questions.length, `it has ${c.questions.length} question(s) and you gave ${answers.length} answers`);
      const out = okOr(await api(`/v1/clarifications/${encodeURIComponent(id)}/answer`, skip ? { skip: true } : { answers }));
      return { text: `The brief goes to work: ${out.task?.id || ''} ${out.task?.status || out.clarify?.status || ''}`.trim(), data: { id: out.task?.id || null, status: out.task?.status || out.clarify?.status } };
    },

    async cancel_request({ id } = {}) {
      const kind = requestKind(id);
      need(await running(), 'the office is not running');
      const at = { review: 'clarifications', directive: 'directives', task: 'tasks', work: 'works' }[kind];
      if (kind === 'work') { const w = okOr(await api(`/v1/works/${encodeURIComponent(id)}`)).work; need(w.open, `${id} is not in progress (${w.status})`); }
      okOr(await api(`/v1/${at}/${encodeURIComponent(id)}/cancel`, {}));
      return { text: `Cancelled: ${id}`, data: { id, kind } };
    },

    async relay_instruction({ text, agent, model, project, cwd: dir, title, mode, timeout } = {}) {
      need(String(text || '').trim() && agent, 'text and agent are required');
      need(await running(), 'the office is not running: start it with office_start');
      if (mode === 'answer') {
        const r = okOr(await api('/v1/instructions', { text, agent, mode, ...(model ? { model } : {}), ...(dir ? { cwd: where(dir) } : {}), ...(timeout ? { timeout } : {}) }, 'POST', { timeout: ((Number(timeout) || 120) + 15) * 1000 }));
        return { text: r.answer, data: { agent: r.agent, model: r.model, ms: r.ms } };
      }
      const out = okOr(await api('/v1/instructions', { text, agent, ...(model ? { model } : {}), ...(project ? { project } : {}), ...(dir ? { cwd: where(dir) } : {}), ...(title ? { title } : {}), from: `MCP · ${client.name || 'agent'}` }));
      const x = out.task || {};
      return { text: `Relayed to ${out.agent}${out.model ? ` (${out.model})` : ''}: ${x.id || ''} ${x.status || ''}${x.detail ? ` (${x.detail})` : ''}`.trim(), data: { id: x.id, status: x.status, agent: out.agent, model: out.model, office: out.office, cwd: x.cwd } };
    },

    async open_pane({ command, agent, prompt, role, title, direction } = {}) {
      need(command || agent, 'pass a command, or an agent (with a prompt)');
      const { Herdr, HERDR_KIND } = await import('./herdr.js');
      const herdr = new Herdr({ env });
      need(herdr.available, 'not inside herdr (HERDR_ENV=1): open_pane only works in a herdr pane');
      const office = env.DEV_TEAM_OFFICE_OFFICE;
      const paneEnv = { DEV_TEAM_OFFICE_URL: base, ...(office ? { DEV_TEAM_OFFICE_OFFICE: office } : {}), ...(socket ? { DEV_TEAM_OFFICE_SOCKET: socket } : {}) };
      const harness = harnessId(agent);
      const dir = env.PWD && fs.existsSync(env.PWD) ? env.PWD : cwd;
      const out = harness
        ? await herdr.launchAgent({ harness, cwd: dir, prompt: prompt || undefined, env: paneEnv, direction, title: title || prompt, label: title || HERDR_KIND[harness] || harness })
        : await herdr.launchCommand({ command, cwd: dir, direction, env: paneEnv, title });
      const reported = await api('/v1/panes', { pane: out.pane, parent: herdr.pane, role, title: title || command || harness, command: harness ? undefined : command, agent: harness, office, cwd: dir });
      return { text: `Opened pane ${out.pane}${reported ? ` (office ${reported.office}, ${reported.role})` : ' (the office is offline: it will not show in the game)'}`, data: { pane: out.pane, office: reported?.office || null, role: reported?.role || null } };
    },

    async send_directive({ text, title, offices = [], projects = [], systems = [], answers = [] } = {}) {
      need(String(text || '').trim(), 'text is required');
      need(await running(), 'the office is not running: start it with office_start');
      // a department that does not exist yet: say how to create it (operations cannot split an order to nobody)
      for (const ref of offices) {
        if (ref === 'all') continue;
        try { await findOffice(ref); } catch { throw new ToolError(`no department "${ref}" yet: create it with create_office (its instructions too), give it projects with register_project or update_project, then send the directive again`); }
      }
      const all = await listAgents();
      const targets = projects.map((ref) => {
        if (!/[/~]/.test(ref)) return ref;
        const dir = where(ref);
        return need(all.find((a) => realDir(a.path) === dir), `no registered project at ${dir}: use register_project first`).id;
      });
      const project = (ref) => (ref && /[/~]/.test(ref) ? all.find((a) => realDir(a.path) === where(ref))?.id || ref : ref);
      const said = answers.map((x) => ({ ...x, project: project(x.project) }));
      const out = await api('/v1/directives', { text, ...(title ? { title } : {}), offices, targets, systems, answers: said, from: `MCP · ${client.name || 'agent'}` });
      // it names things that are not on the map: the user has to say what they are
      if (out?.needsAnswers) {
        const asks = out.map.unknown.map((u) => `  - "${u.phrase}" (${u.kind || 'component'}): ${u.question}`).join('\n');
        throw new ToolError(`Not sent yet. ${out.text}\n\nAsk the user about each of these, then call send_directive again with answers [{ name, action, project?, path?, where?, harness?, office?, kind?, how?, department? }] (a component: exists|create|repo|newRepo|resource|department|ignore; infrastructure: exists|create|ignore):\n${asks}`);
      }
      const d = okOr(out).directive;
      const line = (p) => `  ${p.name} (${p.office}): ${p.status}${p.detail ? ` — ${p.detail}` : ''}${p.after?.length ? ` · after: ${p.after.join(', ')}` : ''}${p.components?.length ? ` · components: ${p.components.join(', ')}` : ''}${p.fresh?.length ? ` · new: ${p.fresh.join(', ')}` : ''}`;
      const created = out.created?.length ? `\nNew department(s): ${out.created.map((o) => o.name).join(', ')} (give them projects with register_project)` : '';
      return { text: `🏛 Directive ${d.id} "${d.title}" sent to ${d.total} project(s):\n${d.parts.map(line).join('\n')}${created}`, data: d };
    },

    async declare_resource({ kind, name, tech, location, how = 'uses', notes } = {}) {
      need(String(name || '').trim(), 'name is required');
      need(await running(), 'the office is not running');
      const out = await api('/v1/resources', { kind, name, ...(tech ? { tech } : {}), ...(location ? { location } : {}), ...(notes ? { notes } : {}), state: 'exists', addLinks: [{ project: where(), how }] });
      const r = okOr(out).resource;
      return { text: `🗄 ${r.kind} "${r.name}" is on the map${r.tech ? ` (${r.tech})` : ''}${r.location ? ` at ${r.location}` : ''}, used by ${r.links.length} project(s).`, data: r };
    },

    async map_impact({ text, offices = [], projects = [], systems = [], think = false } = {}) {
      need(String(text || '').trim(), 'text is required');
      need(await running(), 'the office is not running: start it with office_start');
      const all = await listAgents();
      const targets = projects.map((ref) => (/[/~]/.test(ref) ? need(all.find((a) => realDir(a.path) === where(ref)), `no registered project at ${where(ref)}`).id : ref));
      const out = okOr(await api('/v1/directives/plan', { text, offices, targets, systems, think: !!think }, 'POST', { timeout: think ? 660_000 : 4000 }));
      const note = think && out.insight && !out.insight.ok ? `\n\n(The model's analysis did not come: ${out.insight.error}. This is the map by words.)` : '';
      return { text: `${out.text}${note}`, data: out.map };
    },

    async get_architecture() {
      const { architecture, architectureText } = await import('./architecture.js');
      let g;
      if (await running()) g = okOr(await api('/v1/architecture'));
      else g = architecture(local(), { name: (o) => o.name || 'Main office', areaName: (a) => a.name || 'General' });
      return { text: architectureText(g), data: { nodes: g.nodes, edges: g.edges, findings: g.findings, stats: g.stats } };
    },

    async list_systems() {
      let systems;
      if (await running()) systems = okOr(await api('/v1/systems')).systems || [];
      else {
        const { orderParts } = await import('./systems.js');
        systems = local().listSystems().map((s) => { const o = orderParts(s.parts); return { ...s, order: o.ok ? o.order : s.parts.map((p) => p.name) }; });
      }
      const line = (s) => `${s.name}${s.officeName ? ` (team: ${s.officeName})` : ''}: ${s.order.join(' → ')}\n${s.parts.map((p) => `  ${p.name} [${p.kind}] ${p.repo || p.project}${p.path ? `/${p.path}` : ''}${p.uses?.length ? ` · uses ${p.uses.join(', ')}` : ''}${p.shared ? ' · shared' : ''}`).join('\n')}`;
      return { text: systems.length ? systems.map(line).join('\n') : 'No systems yet (⚙ › Projects).', data: { systems } };
    },

    async handoff({ text } = {}) {
      need(String(text || '').trim(), 'text is required');
      need(await running(), 'the office is not running');
      const out = await api('/v1/handoff', { cwd: where(), text });
      if (!out?.ok) throw new ToolError(out?.status === 404 || /no hay|there is no/.test(out?.error || '') ? 'There is no system brief running in this folder: nobody is waiting for a handoff from it.' : out?.error || 'no answer from the office');
      return { text: `🤝 Handoff left for ${out.for?.length ? out.for.join(', ') : 'the artifacts that use yours'} (directive ${out.directive}).`, data: out };
    },

    async tell_office({ work, say, text, options } = {}) {
      need(/^w-[\w-]+$/.test(String(work || '')), 'work is required: the id the brief gives (w-…)');
      need(await running(), 'the office is not running: go on, and end your answer with the whole result');
      const out = await api(`/v1/works/${encodeURIComponent(work)}/tell`, { say, text, ...(options?.length ? { options } : {}) });
      if (!out?.ok) throw new ToolError(out?.error || 'no answer from the office');
      return { text: say === 'ask' ? 'Asked. End your turn now, without doing anything else: you will be called again with the answer.' : say === 'fail' ? 'Noted. End your turn.' : 'Noted. Go on.', data: { work, status: out.work.status } };
    },

    async deliver_work({ work, title, text, files, data, next, character } = {}) {
      need(/^w-[\w-]+$/.test(String(work || '')), 'work is required: the id the brief gives (w-…)');
      need(await running(), 'the office is not running');
      const out = await api(`/v1/works/${encodeURIComponent(work)}/deliver`, { title, text, files, data, next, character });
      if (!out?.ok) throw new ToolError(out?.error || 'no answer from the office');
      const w = out.work;
      return { text: `📦 Delivered "${w.title}" (${w.kind}${w.files.length ? `, ${w.files.length} file${w.files.length > 1 ? 's' : ''}` : ''}). The user sees it in the office and chooses who goes on with it.${w.made ? ` ${w.made.name} (${w.made.character}) is in the office now and can be asked for things: nothing is left to do.` : ''}`, data: { work: w.id, status: w.status } };
    },

    async get_work({ work } = {}) {
      need(/^w-[\w-]+$/.test(String(work || '')), 'work is required (w-…)');
      need(await running(), 'the office is not running');
      const w = okOr(await api(`/v1/works/${encodeURIComponent(work)}`)).work;
      const kids = (w.children || []).map((c) => `- ${c.id} ${c.kind} "${c.title}" (${c.who}, ${c.status})${c.files.length ? `: ${c.files.map((f) => f.path).join(', ')}` : ''}`);
      return { text: [`${w.id} · ${w.kind} "${w.title}" by ${w.who} (${w.status})${w.progress ? `: ${w.progress}` : ''}`, w.question ? `Question for the user (answer_questions):\n${w.question.text}${w.question.options ? `\n${w.question.options.map((x) => `- ${x}`).join('\n')}` : ''}` : '', w.error ? `It failed: ${w.error}` : '', w.text || (w.open ? '' : '(no text)'), w.files.length ? `Files:\n${w.files.map((f) => `- ${f.path}`).join('\n')}` : '', kids.length ? `Made from it:\n${kids.join('\n')}` : ''].filter(Boolean).join('\n\n'), data: w };
    },

    async loop_report({ results, loop, step } = {}) {
      need(Array.isArray(results) && results.length, 'results is required: one per criterion');
      need(await running(), 'the office is not running');
      const out = await api('/v1/loops/report', { cwd: where(), loop, step, results });
      if (!out?.ok) throw new ToolError(out?.status === 404 ? 'There is no loop running in this folder.' : out?.error || 'no answer from the office');
      return { text: out.missing.length ? `🔁 Step ${out.step}: ${out.met}/${out.total} met. Still missing: ${out.missing.join('; ')}. The loop sends this step again with what is missing.` : `🔁 Step ${out.step}: all ${out.total} criteria met. The loop moves to the next step on its next look.`, data: out };
    },

    async list_loops() {
      need(await running(), 'the office is not running: start it with office_start');
      const list = okOr(await api('/v1/loops')).loops || [];
      const mark = (r) => (r?.met === true ? '✅' : r?.met === false ? '❌' : '❔');
      const line = (l) => `${l.name} (${l.project || '?'}, every ${l.interval} min): ${l.status}, ${l.activity}${l.detail ? ` — ${l.detail}` : ''}\n${l.steps.map((s, i) => `  ${i === l.current ? '▶' : ' '} ${i + 1}. [${s.status}${s.tries ? `, ${s.tries}/${l.tries}` : ''}] ${s.text.split('\n')[0].slice(0, 100)}${[...l.criteria, ...s.criteria].length ? `\n${[...l.criteria, ...s.criteria].map((c, k) => `      ${mark(s.results[c.id])} ${k + 1}. ${c.text}`).join('\n')}` : ''}`).join('\n')}`;
      return { text: list.length ? list.map(line).join('\n') : 'No loops yet.', data: { loops: list } };
    },

    async list_directives() {
      need(await running(), 'the office is not running: start it with office_start');
      const out = okOr(await api('/v1/directives'));
      const list = out.directives || [];
      const offices = (out.overview || []).map((o) => `${o.name}: ${o.working} working, ${o.waiting} waiting, ${o.tasks} brief(s), health ${o.health}${o.errors ? ` (${o.errors} errors in the last hour)` : ''}`).join(' · ');
      return { text: `${list.length ? list.map((d) => `${d.id} "${d.title}": ${d.status} (${d.done}/${d.total})`).join('\n') : 'No directives yet.'}${offices ? `\nOffices — ${offices}` : ''}`, data: out };
    },

    async search_knowledge({ query = '', kind, limit = 10 } = {}) {
      const n = Math.min(50, Math.max(1, Number(limit) || 10));
      // a question: the passages that answer it, with their id to cite (scoped to this project)
      if (String(query).trim() && !kind) {
        const project = where();
        let out;
        if (await running()) {
          const qs = new URLSearchParams({ q: query, k: String(Math.min(n, 20)), from: 'agent', project, source: `MCP · ${client.name || 'agent'}` });
          out = okOr(await api(`/v1/knowledge/search?${qs}`));
        } else {
          const { search } = await import('./rag.js');
          out = await search(local(), query, { project, k: Math.min(n, 20), source: `MCP · ${client.name || 'agent'}` });
        }
        const results = out.results || [], terms = out.terms || [];
        const text = [
          ...terms.map((x) => `📖 ${x.term}: ${x.definition}`),
          ...results.map((r) => `[${r.id}] ${r.label || [r.title, r.heading].filter(Boolean).join(' › ')} (${r.scope}${r.origin ? ` · ${r.origin}` : ''})\n    ${r.text.replace(/\n+/g, '\n    ')}`),
        ].join('\n\n');
        return { text: text || `Nothing in the archive for "${query}" (recorded as a gap for a human to fill in). Do not invent it: ask the PO if it matters.`, data: out };
      }
      let entries;
      if (await running()) {
        const qs = new URLSearchParams({ limit: String(n), from: 'agent', ...(query ? { q: query } : {}), ...(kind ? { kind } : {}) });
        entries = okOr(await api(`/v1/knowledge?${qs}`)).entries || [];
      } else {
        const { Archive } = await import('./archive.js');
        entries = local().listKnowledge({ q: query, kind, limit: n }).map(Archive.summary);
      }
      const line = (e) => `${e.id} [${e.kind}] ${e.name ? `${e.name} — ` : ''}${e.title}${e.tags?.length ? ` #${e.tags.join(' #')}` : ''}${e.excerpt ? `\n    ${e.excerpt}` : ''}`;
      return { text: entries.length ? entries.map(line).join('\n') : `Nothing in the archive${query ? ` for "${query}"` : ''}.`, data: { entries } };
    },

    async list_sources() {
      need(await running(), 'the office is not running (office_start opens it)');
      const list = ((await api('/v1/sources'))?.sources || []).filter((s) => s.plugged && s.share?.agents);
      if (!list.length) return { text: 'No data sources are plugged in for agents.', data: { sources: [] } };
      return { text: list.map((s) => `${s.id}: ${s.name} (${s.kind})${s.office ? ` · for ${s.office}` : ''}${s.note ? ` · ${s.note}` : ''}`).join('\n'), data: { sources: list.map(({ id, name, kind, office }) => ({ id, name, kind, office })) } };
    },
    async read_source({ id, query = {} } = {}) {
      need(id, 'pass the source id (list_sources)');
      need(await running(), 'the office is not running (office_start opens it)');
      const out = await api(`/v1/sources/${encodeURIComponent(String(id))}/read?from=agent`, query && typeof query === 'object' ? query : {}, 'POST', { timeout: 20_000 });
      need(out?.ok, out?.error || 'no answer from the office');
      const body = typeof out.data === 'string' ? out.data : JSON.stringify(out.rows || out.data, null, 2);
      return { text: `${out.source.name} (${out.source.kind}, ${out.type || 'text/plain'})${out.truncated ? ' · truncated' : ''}\n\n${body}` };
    },
    async get_knowledge({ id, name, kind } = {}) {
      need(id || name, 'pass an id (from search_knowledge) or a skill/connector name');
      if (id) id = String(id).trim().replace(/^\[|\]$/g, '').replace(/§\d+$/, ''); // a citation ([k12§3]) is its entry
      const live = await running();
      let e;
      if (!id) {
        const kinds = kind ? [kind] : ['skill', 'connector'];
        if (live) {
          for (const k of kinds) {
            const qs = new URLSearchParams({ kind: k, q: name, limit: '50' });
            const hit = ((await api(`/v1/knowledge?${qs}`))?.entries || []).find((x) => x.name === String(name).toLowerCase());
            if (hit) { id = hit.id; break; }
          }
        } else e = kinds.map((k) => local().findKnowledge(k, name)).find(Boolean);
        need(id || e, `no skill or connector named "${name}" in the archive`);
      }
      if (!e) e = live ? okOr(await api(`/v1/knowledge/${encodeURIComponent(id)}?from=agent`)).entry : local().getKnowledge(id);
      need(e, `no entry ${id} in the archive`);
      if (!live) local().touchKnowledge(e.id);
      const how = e.kind === 'connector' && e.config ? `\nConnector: ${e.config.url || [e.config.command, ...(e.config.args || [])].join(' ')}`
        : (e.kind === 'paper' || e.kind === 'article') && e.config?.proposals?.length ? `\nProposals: ${e.config.proposals.map((p) => `[${p.target}${p.ref ? ` ${p.ref}` : ''}${p.applied ? ', incorporated' : ''}] ${p.text}`).join(' · ')}` : '';
      return { text: `[${e.kind}] ${e.name ? `${e.name} — ` : ''}${e.title}${how}\n\n${e.body || ''}`, data: e };
    },

    async add_to_archive(input = {}) {
      const got = itemsOf(input.items ?? input);
      need(!got.error, got.error);
      const source = harnessOfClient(client.name) || client.name || 'agent';
      const live = await running();
      let out;
      if (live) out = await api('/v1/archive/items', { items: got.items.map((x) => ({ source, ...x })) });
      else {
        const store = local();
        out = await addItems(got.items, { save: (x) => (x.id ? store.updateKnowledge(x.id, x) : store.createKnowledge(x)), store, source });
      }
      if (!out?.results) okOr(out);
      const line = (r) => (r.ok ? `#${r.index} ${r.action}: ${r.id} [${r.kind}] ${r.title}${r.entries > 1 ? ` (${r.entries} entries)` : ''}` : `#${r.index} failed: ${r.error}`);
      return { text: `📚 Archive: ${out.created} created, ${out.updated} updated, ${out.same} unchanged, ${out.failed} failed${live ? '' : ' · the office is offline: it shows up when it opens'}\n${out.results.map(line).join('\n')}`, data: out };
    },

    async save_knowledge({ id, ...input } = {}) {
      need(input.kind && String(input.title || '').trim(), 'kind and title are required');
      const body = { ...input, ...(input.office ? { office: await findOffice(input.office) } : {}), source: harnessOfClient(client.name) || client.name || 'agent' };
      const live = await running();
      const out = live
        ? await api(id ? `/v1/knowledge/${encodeURIComponent(id)}` : '/v1/knowledge', body, id ? 'PUT' : 'POST')
        : id ? local().updateKnowledge(id, body) : local().createKnowledge(body);
      const e = okOr(out).entry;
      return { text: `📚 ${out.created ? 'Saved' : 'Updated'} in the archive: ${e.id} [${e.kind}] ${e.name ? `${e.name} — ` : ''}${e.title}${live ? '' : ' · the office is offline: it shows up when it opens'}`, data: { id: e.id, kind: e.kind, name: e.name, title: e.title, created: !!out.created } };
    },

    async get_activity(input = {}) {
      const days = Number(input.days) || 30;
      if (!(await running())) return { text: 'The office is not running: its activity log is read from it (office_start opens it).' };
      const out = okOr(await api(`/v1/activity?days=${encodeURIComponent(days)}`));
      const { text, ok, ...data } = out;
      return { text, data };
    },

    async list_my_tools() {
      const tools = await myTools();
      const line = (x) => `my_${x.name.replace(/-/g, '_')} — ${x.title} (${x.config?.run || 'sh'}${x.config?.params?.length ? `; ${x.config.params.map((p) => `${p.name}${p.required ? '' : '?'}`).join(', ')}` : ''})`;
      return { text: tools.length ? tools.map(line).join('\n') : 'The user has no tools of their own yet (they are defined in Dev Team Office › ⚙ › Mine).', data: { tools: tools.map((x) => ({ name: x.name, title: x.title, run: x.config?.run, params: x.config?.params || [] })) } };
    },

    async run_my_tool({ name, args } = {}) {
      need(name, 'name is required');
      const out = await useMine(name, args && typeof args === 'object' ? args : {});
      if (out.error) throw new ToolError(out.text);
      return { text: out.text };
    },

    async list_teams() {
      const { listTeams } = await import('./team.js');
      const teams = listTeams();
      return { text: teams.map((t) => `${t.name}: ${Object.entries(t.roles || {}).map(([r, x]) => `${r}=${x.agent}`).join(', ')}`).join('\n') || 'No team packs.', data: { teams } };
    },

    async install_team({ team, harness, project } = {}) {
      const { installTeam } = await import('./team.js');
      const out = installTeam({ team, harness, project: project ? where(project) : undefined });
      if (!out.ok) throw new ToolError(out.error);
      return { text: out.lines.join('\n'), data: out };
    },
  };

  async function call(name, args) {
    // one of the user's own tools (my_<name>): it runs here, where the agent works
    if (!handlers[name] && /^my_/.test(String(name))) {
      try {
        const out = await useMine(name, args || {});
        return { content: [{ type: 'text', text: out.text }], ...(out.error ? { isError: true } : {}) };
      } catch (err) {
        return { content: [{ type: 'text', text: err instanceof ToolError ? err.message : `Error: ${err.message}` }], isError: true };
      }
    }
    // a plugin's tool (YouTube's import_youtube…): the office runs it
    const fn = handlers[name] || ((await pluginTools()).some((x) => x.name === name) ? (a) => usePlugin(name, a) : null);
    if (!fn) return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
    try {
      const { text, data } = await fn(args || {});
      return { content: [{ type: 'text', text: data === undefined ? text : `${text}\n\n${JSON.stringify(data, null, 2)}` }] };
    } catch (err) {
      return { content: [{ type: 'text', text: err instanceof ToolError ? err.message : `Error: ${err.message}` }], isError: true };
    }
  }

  /** A JSON-RPC message → its response (or null if it is a notification or a response). */
  async function handle(msg) {
    if (Array.isArray(msg)) {
      const out = (await Promise.all(msg.map(handle))).filter(Boolean);
      return out.length ? out : null;
    }
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
    const { id, method, params } = msg;
    if (!method) return null; // a response from the client: we did not ask it anything
    const isRequest = id !== undefined && id !== null;
    const reply = (result) => (isRequest ? { jsonrpc: '2.0', id, result } : null);
    const error = (code, message) => (isRequest ? { jsonrpc: '2.0', id, error: { code, message } } : null);
    switch (method) {
      case 'initialize': {
        client = { name: String(params?.clientInfo?.name || ''), version: String(params?.clientInfo?.version || '') };
        const asked = params?.protocolVersion;
        return reply({
          protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
          serverInfo: { name: 'dev-team-office', title: 'Dev Team Office', version },
          instructions: INSTRUCTIONS,
        });
      }
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: [...TOOLS, ...(await pluginTools()).filter((x) => !TOOLS.some((y) => y.name === x.name)).map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema, annotations: { openWorldHint: true } })), ...(await myTools()).map(toolSpec)] });
      case 'tools/call': return reply(await call(params?.name, params?.arguments));
      case 'resources/list': return reply({ resources: [] });
      case 'prompts/list': return reply({ prompts: PROMPTS });
      case 'prompts/get': {
        const pr = getPrompt(params?.name, params?.arguments);
        return pr ? reply(pr) : error(-32602, `Unknown prompt: ${params?.name}`);
      }
      default:
        if (method.startsWith('notifications/')) return null;
        return error(-32601, `Method not found: ${method}`);
    }
  }

  return { handle, tools: TOOLS, get client() { return client; }, close() { try { store?.close(); } catch { /* already closed */ } store = null; } };
}

/**
 * Starts the office in the background (`dev-team-office serve`), logging to a file.
 * With a double fork: an intermediate `sh` leaves it running and exits, so the office is orphaned
 * (a child of init) and does not die with the agent that started it. OpenCode, when it closes,
 * kills the whole process tree of its MCP server, even if each process has its own group.
 */
export function startOfficeDetached({ port, log = path.join(os.homedir(), '.dev-team-office', 'office.log'), env = process.env } = {}) {
  spawnOffice({ port, root: ROOT, log, env });
}

/** stdio: one JSON-RPC message per line on stdin, the responses on stdout. */
export function runMcp({ stdin = process.stdin, stdout = process.stdout, stderr = process.stderr, ...opts } = {}) {
  const server = createMcp(opts);
  const rl = readline.createInterface({ input: stdin, crlfDelay: Infinity });
  // if the client left (closed the pipe), there is no one to answer: it ends quietly
  let gone = false;
  stdout.on('error', () => { gone = true; rl.close(); });
  const write = (m) => { if (m && !gone) stdout.write(`${JSON.stringify(m)}\n`); };
  const pending = new Set();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
    // each request is answered when it finishes (by its id): a slow tool does not hold up a ping
    const p = server.handle(msg).then(write, (err) => { stderr.write(`[dev-team-office mcp] ${err.stack || err}\n`); });
    pending.add(p);
    p.finally(() => pending.delete(p));
  });
  return new Promise((resolve) => rl.on('close', () => { Promise.allSettled([...pending]).then(() => { server.close(); resolve(); }); }));
}
