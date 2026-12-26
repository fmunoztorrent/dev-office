// The office's database: SQLite (node:sqlite, no dependencies), at
// ~/.dev-team-office/office.db (or $DEV_TEAM_OFFICE_DB). It keeps everything that belongs to the frontend:
//
//   offices    the company's offices (teams or domains): name, time zone and location for the
//              weather. The main one ('main') is always there.
//   agents     the agents maintainer: a full path + the CLI that serves it + its office. What is
//              in that path (its harness, its pipelines) belongs to the agent: it is detected, not saved.
//   settings   the settings: `prefs` (language, the company's time zone, weather, herdr, log, the
//              office being watched) and the appearance of each office's characters
//   prompts    history of what was sent to the agents and how it ended
//   directives the map room's orders: one text sent to several offices' projects at once
//   knowledge  the archive (in the map room): the company's notes, decisions, docs, skills and connectors
//   systems    the products (a system) and their artifacts (server/systems.js)
//   loops      the projects' loops: steps with success criteria, and how each one goes (server/loops.js)
//   experts    the subject matter experts: who knows each skill, and how they look (server/experts.js)
//   resources  the infrastructure on the map: queues, topics, databases, third-party APIs, schedulers…,
//              where they live and which projects use them (server/resources.js)
//
// Everything is validated before writing: an error returns { ok: false, error } and touches nothing.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normRole, isRetired } from './roles.js';
import { t, isLanguage, DEFAULT_LANGUAGE } from '../public/i18n.js';
import { validZone } from '../public/clock.js';
import { DEFAULT_MODELS, normalizeModels } from '../public/models.js';
import { SEXES, PERSONALITIES, STYLES } from '../public/sim.js';
import { realDir, insideDir } from './paths.js';
import { ARTIFACT_KINDS, PARTS_MAX, orderParts, detectKind } from './systems.js';
import { chunkText } from './chunks.js';
import { RESOURCE_KINDS, RESOURCE_LINKS } from '../public/impact.js';
import { Addons, ADDON_TYPES } from './addons.js';
import { Marketplaces } from './marketplaces.js';
import { DEPT_KINDS, deptKind } from './departments.js';
import { silencesOffice } from '../public/purpose.js';

const HARNESS_IDS = ['claude-code', 'opencode', 'pi', 'codex', 'antigravity'];
const ASKS_KEEP = 500;
const AGENTS_MAX = 100;
const OFFICES_MAX = 30;
const INSTRUCTIONS_MAX = 4000; // a department's or a project's instructions (and the company's standards)
/** How much a department works on its own: guided (the analyst reviews, the agent asks when in doubt),
 * balanced (it reviews, the agent works to the end), autonomous (no review). null: the company's. */
export const AUTONOMY_LEVELS = ['guided', 'balanced', 'autonomous'];
const PROMPTS_KEEP = 2000;
const TASKS_KEEP = 300; // the last ones: enough to take up what was cut, and to follow what came of it
const WORK_LOG_KEEP = 2000; // conclusions kept (the oldest go when it grows past this)
const DIRECTIVES_KEEP = 200;
const KNOWLEDGE_MAX = 5000;
export const KNOWLEDGE_KINDS = ['note', 'decision', 'doc', 'term', 'minute', 'skill', 'connector', 'paper', 'article', 'prompt'];
/** What the knowledge loop proposes (server/curation.js): knowledge entries, plus a guideline (an instruction). */
export const SUGGESTION_KINDS = ['note', 'decision', 'doc', 'term', 'guideline'];
/** What the activity log keeps (⚙ › General › Activity): your use of the office, the agents' work, the models. */
export const ACTIVITY_KINDS = ['ui', 'work', 'model'];
/** Where a paper's proposal goes: the company's standards, a department (its id) or a project (its folder). */
const PROPOSALS_MAX = 12;
const NAMED = new Set(['skill', 'connector']); // they are installed in a project by their name
const BODY_MAX = 1024 * 1024; // a whole document (its readable text); the archive indexes it in chunks
const COLOR_RX = /^#[0-9a-f]{6}$/i;
// what can be changed of each character, and how it is checked (a list: one of those values)
const APPEARANCE = { name: 'text', title: 'text', sex: SEXES, personality: Object.keys(PERSONALITIES), style: STYLES, shirt: 'color', pants: 'color', hair: 'color', skin: 'color', long: 'bool', beard: 'bool', glasses: 'bool' };
export const MAIN_OFFICE = 'main';
/** Who the office can lean on for judgment (server/intelligence.js). */
export const INTEL_PROVIDERS = ['off', 'agent', 'anthropic', 'openai', 'ollama'];

/** The general settings and their defaults. */
export const DEFAULT_PREFS = {
  lang: DEFAULT_LANGUAGE,       // the game's language: en | es
  engine: 'canvas',             // the engine that draws the office (engines/<id>, server/addons.js); canvas: the base one
  theme: 'pixel',               // how its people look and who they are (themes/<id>); pixel: the usual team
  timezone: null,               // the company's time zone (null: the system's); each office may have its own
  city: null,                   // the company's city, in that zone's country (null: the zone's city): weather, sun and moon
  weather: true,                // query the real weather (Open-Meteo); otherwise it is simulated by season
  herdr: { launch: true, direction: 'right', startAgent: 'auto', subagents: true }, // inside herdr: the agents (and each subagent) in panes
  log: { life: false },         // the terminal log also shows the office's life
  view: { office: MAIN_OFFICE, mode: 'flat' }, // the office being watched and how it looks (front: flat, or isometric top-down: iso)
  models: DEFAULT_MODELS,       // the model profiles (public/models.js) and the one used by default
  // how a brief is worked: the analyst first checks it has everything (and asks you only what is missing),
  // and the agent works on its own to the end (it asks only if it gets stuck)
  autonomy: { clarify: true, autonomous: true },
  // the company's standards (the CTO's): on top of every brief of every department, before its own
  standards: '',
  // how many briefs a department takes at once from a directive (the rest wait their turn)
  capacity: 3,
  // the archive as a RAG: its chunks go on top of every brief (push), and optionally they get an
  // embedding for the semantic search (off | ollama | openai, with its model and URL)
  archive: { push: true, embeddings: 'off', model: '', url: '' },
  // the agents' context: past this much it is compacted on its own (server/compact.js); `at` is tokens
  // (unit: tokens) or a share of the model's window (unit: pct)
  compact: { auto: true, at: 400_000, unit: 'tokens' },
  // the model the office leans on for judgment (server/intelligence.js): the impact of an order (what it
  // touches and how, and what it needs that is not on the map). off: only the words of the order; agent:
  // one of your agents' CLIs, read-only (harness, and its model if you want another); anthropic, openai
  // (any compatible API) or ollama: with its model and URL (the key, in an environment variable)
  intelligence: { provider: 'off', harness: 'claude-code', model: '', url: '', timeout: 120 },
  // the narrator: a fast model (Haiku, a DeepSeek flash…) that says in a short sentence what each one did
  // (the card's line and their bubble when a turn ends); off: the office says it by rules (server/narrator.js)
  narrator: { provider: 'off', harness: 'claude-code', model: '', url: '', timeout: 30 },
  // the office's own knowledge loop (server/curation.js): every `interval` minutes, when the office is
  // idle, it reads what was concluded of the finished work and the archive's gaps and proposes
  // knowledge or guidelines for you to approve or discard. `useModel`: with the intelligence model
  // (its answers are proposals too); off: only by rules. `minGaps`: how many times a gap must repeat
  // before it is proposed.
  curation: { enabled: true, interval: 30, useModel: true, minGaps: 2 },
  // the activity log (server/activity.js): what you use of the office, what the agents work on and how it
  // ends, and what the models are asked; kept `keep` days, to see what is useful and what to improve
  activity: { record: true, keep: 90 },
};

// The default language (until one is chosen in ⚙): $DEV_TEAM_OFFICE_LANG, otherwise English.
const defaultLang = () => (isLanguage(process.env.DEV_TEAM_OFFICE_LANG) ? process.env.DEV_TEAM_OFFICE_LANG : DEFAULT_LANGUAGE);

export const dbFile = () => process.env.DEV_TEAM_OFFICE_DB || path.join(os.homedir(), '.dev-team-office', 'office.db');
const legacyConfig = () => process.env.DEV_TEAM_OFFICE_CONFIG || path.join(os.homedir(), '.dev-team-office', 'config.json');

// Each migration takes the database from version i to i+1 (PRAGMA user_version).
const MIGRATIONS = [
  `CREATE TABLE agents (
     id         TEXT PRIMARY KEY,
     name       TEXT NOT NULL,
     path       TEXT NOT NULL,
     harness    TEXT NOT NULL CHECK (harness IN ('claude-code', 'opencode', 'pi')),
     bin        TEXT,
     args       TEXT,                        -- JSON: argumentos extra del CLI
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     UNIQUE (path, harness)
   );
   CREATE TABLE settings (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL                     -- JSON
   );
   CREATE TABLE prompts (
     id         TEXT PRIMARY KEY,
     agent_id   TEXT,                        -- agente registrado (o null: una sesión abierta)
     agent      TEXT NOT NULL,               -- claude-code | opencode | pi
     entry      TEXT,                        -- por dónde entró: prompt, errementari:feature, devteam:<id>…
     text       TEXT NOT NULL,
     session    TEXT,
     mode       TEXT NOT NULL,               -- session | launch | pipeline
     cwd        TEXT,
     status     TEXT NOT NULL,
     detail     TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX prompts_by_agent ON prompts (agent_id, created_at DESC);`,
  // Several offices (teams or domains) in the same instance, like a real company.
  `CREATE TABLE offices (
     id         TEXT PRIMARY KEY,
     name       TEXT NOT NULL,               -- '' en la principal: se muestra "Oficina principal" en el idioma del juego
     timezone   TEXT,                        -- zona IANA (null: la de la empresa)
     location   TEXT,                        -- ciudad o "lat,lon" para el clima (null: la ciudad de la zona horaria)
     position   INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   INSERT INTO offices (id, name, position, created_at, updated_at)
     VALUES ('main', '', 0, CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
   ALTER TABLE agents ADD COLUMN office_id TEXT NOT NULL DEFAULT 'main';`,
  // Codex as a harness (SQLite cannot change a CHECK: the table is rebuilt) and side questions (btw).
  `CREATE TABLE agents_v3 (
     id         TEXT PRIMARY KEY,
     name       TEXT NOT NULL,
     path       TEXT NOT NULL,
     harness    TEXT NOT NULL CHECK (harness IN ('claude-code', 'opencode', 'pi', 'codex')),
     bin        TEXT,
     args       TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     office_id  TEXT NOT NULL DEFAULT 'main',
     UNIQUE (path, harness)
   );
   INSERT INTO agents_v3 (id, name, path, harness, bin, args, created_at, updated_at, office_id)
     SELECT id, name, path, harness, bin, args, created_at, updated_at, office_id FROM agents;
   DROP TABLE agents;
   ALTER TABLE agents_v3 RENAME TO agents;
   CREATE TABLE asks (
     id         TEXT PRIMARY KEY,
     office_id  TEXT NOT NULL DEFAULT 'main',
     agent      TEXT,                        -- quién contesta: claude-code | opencode | pi | codex
     agent_id   TEXT,                        -- el agente registrado (si lo hay)
     session    TEXT,                        -- la sesión de turno que se bifurcó (si la había)
     cwd        TEXT,
     question   TEXT NOT NULL,
     answer     TEXT,
     status     TEXT NOT NULL,               -- asking | answered | failed
     error      TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX asks_by_office ON asks (office_id, created_at DESC);`,
  // Two more floors: the executive floor (directives across offices) and the archive (the company's knowledge).
  `CREATE TABLE directives (
     id         TEXT PRIMARY KEY,
     title      TEXT NOT NULL,
     text       TEXT NOT NULL,
     status     TEXT NOT NULL,               -- running | done | partial | failed | cancelled | interrupted
     parts      TEXT NOT NULL,               -- JSON: one per project it was sent to
     source     TEXT,                        -- who sent it (you, an agent through MCP…)
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX directives_by_date ON directives (created_at DESC);
   CREATE TABLE knowledge (
     id         TEXT PRIMARY KEY,
     kind       TEXT NOT NULL,               -- note | decision | doc | minute | skill | connector
     name       TEXT,                        -- a skill's or connector's name (a slug)
     title      TEXT NOT NULL,               -- for a skill: its description (what it does, when to use it)
     body       TEXT NOT NULL DEFAULT '',
     tags       TEXT,                        -- JSON: array of strings
     office_id  TEXT,                        -- null: the whole company
     source     TEXT,                        -- who saved it
     config     TEXT,                        -- JSON: a connector's { command, args } or { url }
     uses       INTEGER NOT NULL DEFAULT 0,  -- how many times an agent read it
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX knowledge_by_kind ON knowledge (kind, updated_at DESC);`,
  // Instructions to work with each department (an office) and each project (a folder), like a
  // ChatGPT or Claude project's: they go with every brief, pipeline, directive and question.
  `ALTER TABLE offices ADD COLUMN instructions TEXT;
   CREATE TABLE projects (
     path         TEXT PRIMARY KEY,           -- the project's folder (real path)
     instructions TEXT NOT NULL DEFAULT '',
     updated_at   INTEGER NOT NULL
   );`,
  // The archive as a RAG: each entry's readable text, cut into chunks with their full-text index (and,
  // if a provider is set, their embedding); what agents searched and did not find (the gaps); and an
  // entry's scope (a project folder), where it came from and until when it is valid.
  `ALTER TABLE knowledge ADD COLUMN project TEXT;
   ALTER TABLE knowledge ADD COLUMN origin TEXT;
   ALTER TABLE knowledge ADD COLUMN valid_until INTEGER;
   CREATE TABLE knowledge_chunks (
     id        INTEGER PRIMARY KEY,
     entry_id  TEXT NOT NULL,
     ord       INTEGER NOT NULL,
     heading   TEXT NOT NULL DEFAULT '',
     text      TEXT NOT NULL,
     embedding BLOB,                         -- Float32 vector (null: not embedded)
     model     TEXT                          -- which embedding model made it
   );
   CREATE INDEX chunks_by_entry ON knowledge_chunks (entry_id, ord);
   CREATE VIRTUAL TABLE knowledge_fts USING fts5(chunk_id UNINDEXED, title, heading, text, tokenize = 'unicode61 remove_diacritics 2');
   CREATE TABLE knowledge_gaps (
     id        INTEGER PRIMARY KEY,
     query     TEXT NOT NULL,
     key       TEXT NOT NULL,                -- the query folded, to merge the same one asked again
     office_id TEXT,
     project   TEXT,
     source    TEXT,                         -- who searched (an agent through MCP, a brief…)
     count     INTEGER NOT NULL DEFAULT 1,
     first_at  INTEGER NOT NULL,
     last_at   INTEGER NOT NULL,
     resolved  INTEGER NOT NULL DEFAULT 0
   );`,
  // 6 → 7: each department's autonomy (null: the company's)
  `ALTER TABLE offices ADD COLUMN autonomy TEXT;`,
  // 7 → 8: the components of each project you declare (the rest are detected from its folder: server/components.js)
  `CREATE TABLE components (
     id          TEXT PRIMARY KEY,
     project     TEXT NOT NULL,               -- the project's folder (real path)
     name        TEXT NOT NULL,
     path        TEXT NOT NULL DEFAULT '',    -- its folder inside the project ('' : not said)
     description TEXT NOT NULL DEFAULT '',
     created_at  INTEGER NOT NULL,
     UNIQUE (project, name)
   );`,
  // 8 → 9: what is yours (⚙ › Mine): your private skills and your own tools (server/mine.js)
  `CREATE TABLE mine (
     id         TEXT PRIMARY KEY,
     kind       TEXT NOT NULL CHECK (kind IN ('skill', 'tool')),
     name       TEXT NOT NULL,
     title      TEXT NOT NULL,                -- what it does and when to use it
     body       TEXT NOT NULL DEFAULT '',     -- a skill's instructions (Markdown) or a tool's script
     config     TEXT,                         -- JSON: a tool's runtime, parameters, time limit and role
     enabled    INTEGER NOT NULL DEFAULT 1,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     UNIQUE (kind, name)
   );`,
  // 9 → 10: the systems (a product or business project) and their artifacts (server/systems.js)
  `CREATE TABLE systems (
     id           TEXT PRIMARY KEY,
     name         TEXT NOT NULL UNIQUE COLLATE NOCASE,
     office_id    TEXT NOT NULL DEFAULT 'main',   -- the team that answers for it
     instructions TEXT NOT NULL DEFAULT '',
     parts        TEXT NOT NULL DEFAULT '[]',     -- JSON: [{ name, project (a registered folder), component, kind, uses: [names] }]
     created_at   INTEGER NOT NULL,
     updated_at   INTEGER NOT NULL
   );`,
  // 10 → 11: the projects' loops: steps with success criteria, worked through on their own (server/loops.js)
  `CREATE TABLE loops (
     id         TEXT PRIMARY KEY,
     name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
     agent_id   TEXT NOT NULL,                  -- the registered project it works on
     status     TEXT NOT NULL DEFAULT 'running', -- running | paused | blocked | done
     data       TEXT NOT NULL DEFAULT '{}',      -- JSON: its interval, criteria and steps, and how each one goes
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );`,
  // 11 → 12: the subject matter experts: a character who knows a skill (server/experts.js)
  `CREATE TABLE experts (
     id         TEXT PRIMARY KEY,
     skill      TEXT NOT NULL UNIQUE,           -- the skill's name: when an agent uses it, the expert comes
     look       TEXT NOT NULL DEFAULT '{}',     -- JSON: name, title, sex, personality, style and appearance
     topic      TEXT NOT NULL DEFAULT '',       -- what they know about, in a few words
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );`,
  // 12 → 13: the infrastructure on the map: queues, topics, databases, third-party APIs… (server/resources.js)
  `CREATE TABLE resources (
     id         TEXT PRIMARY KEY,
     kind       TEXT NOT NULL,                  -- queue | topic | database | cache | storage | service | api | scheduler | repo | other
     name       TEXT NOT NULL COLLATE NOCASE,
     tech       TEXT NOT NULL DEFAULT '',       -- what it runs on: SQS, Kafka, PostgreSQL, Stripe…
     location   TEXT NOT NULL DEFAULT '',       -- where it lives: an account, a cluster, a URL
     state      TEXT NOT NULL DEFAULT 'exists', -- exists | planned (to be created)
     notes      TEXT NOT NULL DEFAULT '',
     links      TEXT NOT NULL DEFAULT '[]',     -- JSON: [{ project (a folder), how: uses | publishes | consumes | reads | writes | calls | schedules | owns }]
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     UNIQUE (kind, name)
   );`,
  // 13 → 14: an expert's quick actions (server/experts.js): buttons that dispatch a task to the
  // project agent that knows the skill, one per recipe the skill offers.
  `ALTER TABLE experts ADD COLUMN actions TEXT NOT NULL DEFAULT '[]';`,
  // 14 → 15: the company is areas → projects (an office: a floor with its people) → repositories and
  // infrastructure. A repository says what it is (its kind) and what other repositories it uses (its
  // relations); the systems of before become projects and relations (Store.migrateSystems).
  `CREATE TABLE areas (
     id           TEXT PRIMARY KEY,
     name         TEXT NOT NULL,
     instructions TEXT NOT NULL DEFAULT '',
     position     INTEGER NOT NULL DEFAULT 0,
     created_at   INTEGER NOT NULL,
     updated_at   INTEGER NOT NULL
   );
   ALTER TABLE offices ADD COLUMN area_id TEXT;
   ALTER TABLE agents ADD COLUMN kind TEXT;
   CREATE TABLE relations (
     id         TEXT PRIMARY KEY,
     from_agent TEXT NOT NULL,                  -- the repository that uses…
     to_agent   TEXT NOT NULL,                  -- …this one
     how        TEXT NOT NULL DEFAULT 'calls',  -- calls (its API) | uses (as a library) | consumes (its events) | reads (its data)
     note       TEXT NOT NULL DEFAULT '',       -- what for, in your words
     source     TEXT NOT NULL DEFAULT 'you',    -- you | found (by exploring the folders: server/relations.js)
     evidence   TEXT NOT NULL DEFAULT '',       -- where it was found: file and what it says
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     UNIQUE (from_agent, to_agent)
   );`,
  // A department's kind: software (null), research (R&D: papers) or marketing (social media) — server/departments.js.
  `ALTER TABLE offices ADD COLUMN kind TEXT;`,
  // 16 → 17: what the office concluded of each finished task (server/conclusions.js), and the
  // knowledge the office proposes on its own when it is idle (server/curation.js): the suggestions
  // you approve or discard. A discarded one keeps its fingerprint, so it is never asked again.
  `CREATE TABLE IF NOT EXISTS work_log (
     id         TEXT PRIMARY KEY,
     office_id  TEXT NOT NULL DEFAULT 'main',
     project    TEXT,                          -- the folder it worked in (a registered repo, if known)
     agent      TEXT,                          -- claude-code | opencode | pi | codex
     task       TEXT NOT NULL,                 -- what was asked (the board's title)
     status     TEXT NOT NULL,                 -- done | failed | cancelled
     detail     TEXT NOT NULL DEFAULT '',      -- why it failed or was cancelled
     learnings  TEXT NOT NULL DEFAULT '[]',    -- JSON: short lines of what was learned (server/retro.js)
     source     TEXT NOT NULL DEFAULT 'task',  -- task | pipeline
     created_at INTEGER NOT NULL
   );
   CREATE INDEX IF NOT EXISTS work_log_by_office ON work_log (office_id, created_at DESC);
   CREATE TABLE IF NOT EXISTS suggestions (
     id          TEXT PRIMARY KEY,
     fingerprint TEXT NOT NULL,                -- kind + target + title, folded: the same idea is one row
     kind        TEXT NOT NULL,                -- note | decision | doc | term | guideline
     title       TEXT NOT NULL,
     body        TEXT NOT NULL DEFAULT '',
     target      TEXT NOT NULL DEFAULT 'company', -- company | office:<id> | project:<folder>
     rationale   TEXT NOT NULL DEFAULT '',     -- why it proposes it (what it saw)
     status      TEXT NOT NULL DEFAULT 'pending', -- pending | approved | discarded
     source      TEXT NOT NULL DEFAULT 'rules',   -- rules | model
     office_id   TEXT NOT NULL DEFAULT 'main',
     created_at  INTEGER NOT NULL,
     resolved_at INTEGER
   );
   CREATE INDEX IF NOT EXISTS suggestions_by_office ON suggestions (office_id, status, created_at DESC);
   CREATE UNIQUE INDEX IF NOT EXISTS suggestions_by_fingerprint ON suggestions (fingerprint);`,
  // 17 → 18: what the paid tools cost (⚙ › Spend): each use, as the agent that made it reports it (or the office, for
  // the model it calls itself: server/intelligence.js). IF NOT EXISTS: a database another branch already gave a
  // `spend` (with this migration in another place) gets through it untouched.
  `CREATE TABLE IF NOT EXISTS spend (
     id        INTEGER PRIMARY KEY AUTOINCREMENT,
     at        INTEGER NOT NULL,
     kind      TEXT NOT NULL,                 -- transcribe | image | publish | model | other
     tool      TEXT NOT NULL DEFAULT '',      -- the tool's name (openai-transcribe, claude-sonnet…)
     what      TEXT NOT NULL DEFAULT '',      -- what for, in words (the video, the post…)
     units     REAL NOT NULL DEFAULT 0,       -- how much of it…
     unit      TEXT NOT NULL DEFAULT 'call',  -- …in what: minute | image | post | token | call
     usd       REAL,                          -- what it cost (null: unknown)
     office_id TEXT,                          -- the department it was for
     source    TEXT NOT NULL DEFAULT '',      -- who reported it
     origin    TEXT                           -- a URL or an archive entry, if any
   );
   CREATE INDEX IF NOT EXISTS spend_by_at ON spend (at DESC);`,
  // 18 → 19: the persona plugins (server/plugins.js): on or off, the departments each one works in (null: the
  // ones of its kinds) and its persona's look if you changed it. A plugin's own data is in its own tables.
  `CREATE TABLE IF NOT EXISTS plugins (
     id          TEXT PRIMARY KEY,
     enabled     INTEGER NOT NULL DEFAULT 0,
     departments TEXT,
     persona     TEXT,
     created_at  INTEGER NOT NULL,
     updated_at  INTEGER NOT NULL
   );`,
  // 19 → 20: no spend ledger any more (a tool's cost is its plugin's business): its table goes.
  'DROP TABLE IF EXISTS spend;',
  // 20 → 21: the activity log (server/activity.js): what you use of the office (ui), what the agents work on and
  // how it ends (work) and what the office asks its models (model). `what` is the feature or the department's
  // work in a word; `detail` its JSON; one row a day per what (`day`, `n` counts) so it stays small.
  `CREATE TABLE IF NOT EXISTS activity (
     id        INTEGER PRIMARY KEY AUTOINCREMENT,
     day       TEXT NOT NULL,                 -- YYYY-MM-DD (the office's time zone)
     kind      TEXT NOT NULL,                 -- ui | work | model
     what      TEXT NOT NULL,                 -- the feature (settings:plugins, dialog:brief…) or the work (role, tool…)
     office_id TEXT,
     n         INTEGER NOT NULL DEFAULT 1,
     ms        INTEGER NOT NULL DEFAULT 0,    -- time spent (work)
     fails     INTEGER NOT NULL DEFAULT 0,    -- how many ended badly (work)
     units     INTEGER NOT NULL DEFAULT 0,    -- tokens (model)
     last_at   INTEGER NOT NULL
   );
   CREATE UNIQUE INDEX IF NOT EXISTS activity_by_day ON activity (day, kind, what, IFNULL(office_id, ''));`,
  // 21 → 22: the plugins' work and how it passes from one persona to the next (server/works.js): each work is
  // a brief to the agent that does a plugin's work (`plugins.agent`: the one you chose), what it delivered (its
  // text, its files, its data) and where it came from (`parent`: another work; `source`: an archive entry).
  // (a function: adding a column cannot say IF NOT EXISTS, and a migration may run twice)
  (db) => {
    if (!db.prepare('PRAGMA table_info(plugins)').all().some((c) => c.name === 'agent')) db.exec('ALTER TABLE plugins ADD COLUMN agent TEXT');
    db.exec(`CREATE TABLE IF NOT EXISTS works (
     id         TEXT PRIMARY KEY,
     plugin     TEXT NOT NULL,
     action     TEXT,
     kind       TEXT NOT NULL,                 -- what it makes: post, image, article, channels…
     title      TEXT NOT NULL DEFAULT '',
     status     TEXT NOT NULL,                 -- working | done | failed
     office_id  TEXT,
     agent_id   TEXT,
     task_id    TEXT,
     parent     TEXT,                          -- the work it was made from
     source     TEXT,                          -- JSON: { knowledge: id } (an archive entry it was made from)
     text       TEXT NOT NULL DEFAULT '',
     files      TEXT NOT NULL DEFAULT '[]',    -- JSON: [absolute path]
     data       TEXT,                          -- JSON: what it delivered for the plugin (channels, published…)
     error      TEXT NOT NULL DEFAULT '',
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX IF NOT EXISTS works_by_plugin ON works (plugin, created_at DESC);
   CREATE INDEX IF NOT EXISTS works_by_parent ON works (parent);`);
  },
  // 22 → 23: one plugin, several personas (server/plugins.js): the plugin's own persona stays in `plugins`; each
  // other one is a row here, with its name and look, its agent and its departments (null: the plugin's). Its
  // settings live in the plugin's state under its slug; the office keeps no credentials (her agent has them). A work says which persona made it (`persona`: its slug; null, the plugin's own).
  (db) => {
    if (!db.prepare('PRAGMA table_info(works)').all().some((c) => c.name === 'persona')) db.exec('ALTER TABLE works ADD COLUMN persona TEXT');
    db.exec(`CREATE TABLE IF NOT EXISTS plugin_personas (
       plugin      TEXT NOT NULL,
       slug        TEXT NOT NULL,
       look        TEXT,
       agent       TEXT,
       departments TEXT,
       created_at  INTEGER NOT NULL,
       updated_at  INTEGER NOT NULL,
       PRIMARY KEY (plugin, slug)
     );`);
  },
  // 23 → 24: Antigravity (agy) as an agent (SQLite cannot change a CHECK: the table is rebuilt, with all its columns
  // and indexes as they are)
  (db) => {
    const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'agents'").get();
    if (!row || row.sql.includes("'antigravity'")) return;
    const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'agents' AND sql IS NOT NULL").all();
    const cols = db.prepare('PRAGMA table_info(agents)').all().map((c) => `"${c.name}"`).join(', ');
    const sql = row.sql.replace(/^CREATE TABLE\s+("?)agents\1/i, 'CREATE TABLE agents_v24').replace(/'codex'\s*\)/, "'codex', 'antigravity')");
    if (!sql.includes("'antigravity'")) throw new Error('agents: unexpected schema');
    db.exec(sql);
    db.exec(`INSERT INTO agents_v24 (${cols}) SELECT ${cols} FROM agents; DROP TABLE agents; ALTER TABLE agents_v24 RENAME TO agents;`);
    for (const i of indexes) db.exec(i.sql);
  },
  // 24 → 25: the tasks outlive the office (server/tasks.js): one a restart cut short can be taken up again, with the
  // same id. And why a finished one failed (`cause`: server/humanize.js, failureCause), for the office to learn from.
  (db) => {
    db.exec(`CREATE TABLE IF NOT EXISTS tasks (
       id         TEXT PRIMARY KEY,
       seq        INTEGER NOT NULL,              -- the number of its id: it never starts again
       office_id  TEXT NOT NULL DEFAULT 'main',
       status     TEXT NOT NULL,
       data       TEXT NOT NULL,                 -- JSON: the whole task, with what it takes to start it again
       created_at INTEGER NOT NULL,
       updated_at INTEGER NOT NULL
     );
     CREATE INDEX IF NOT EXISTS tasks_by_seq ON tasks (seq DESC);`);
    if (!db.prepare('PRAGMA table_info(work_log)').all().some((c) => c.name === 'cause')) db.exec("ALTER TABLE work_log ADD COLUMN cause TEXT NOT NULL DEFAULT ''");
  },
];
/** Runs one migration: its SQL, or what its function does. */
const migrate = (db, m) => (typeof m === 'function' ? m(db) : db.exec(m));

let shape = null;
/** The tables (and their columns) this code needs: what MIGRATIONS make of an empty database. Built once. */
export function schemaShape() {
  if (shape) return shape;
  const db = new DatabaseSync(':memory:');
  try {
    for (const m of MIGRATIONS) migrate(db, m);
    shape = new Map(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()
      .map(({ name }) => [name, db.prepare(`PRAGMA table_info("${name}")`).all().map((c) => c.name)]));
  } finally { db.close(); }
  return shape;
}

/**
 * What the database lacks of what this code needs: ['table', 'table.column'…] (empty: nothing). PRAGMA user_version
 * only counts migrations, so a database another branch or version migrated (its migration N is not this one's) can
 * say it is up to date and still miss a table: better to refuse it when it opens than to fail on its first use.
 */
export function schemaGaps(db) {
  const gaps = [];
  for (const [table, cols] of schemaShape()) {
    const have = new Set(db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => c.name));
    if (!have.size) { gaps.push(table); continue; }
    for (const c of cols) if (!have.has(c)) gaps.push(`${table}.${c}`);
  }
  return gaps;
}

/** The area every project starts in (its name is the language's, while you give it none). */
/** What can be started over (store.reset). */
export const RESET_PARTS = ['prefs', 'look', 'company', 'activity', 'archive'];
export const DEFAULT_AREA = 'general';
/** How a repository uses another one. */
export const RELATION_HOWS = ['calls', 'uses', 'consumes', 'reads'];
const RELATION_SOURCES = ['you', 'found'];
const AREAS_MAX = 30;
const RELATIONS_MAX = 600;

// what is yours (⚙ › Mine): how many, how long, and how your tools run
export const MINE_KINDS = ['skill', 'tool'];
export const TOOL_RUNTIMES = ['sh', 'bash', 'node', 'python3'];
const MINE_MAX = 200;
const MINE_BODY_MAX = 64 * 1024;

class Invalid extends Error {}
const fail = (msg) => { throw new Invalid(msg); };
const slug = (s, fallback = 'agente') => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || fallback;
/** Lowercase and without accents: to compare words. */
const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const json = (v, fallback) => { try { return JSON.parse(v); } catch { return fallback; } };

/** A tool's config, checked: { run, params: [{ name, description, required }], timeout, role }. */
function toolConfig(c = {}) {
  if (c !== null && typeof c !== 'object') fail(t('err.prefValue', { key: 'config' }));
  c ||= {};
  const run = c.run ?? 'sh';
  if (!TOOL_RUNTIMES.includes(run)) fail(t('err.mineRun', { runs: TOOL_RUNTIMES.join(', ') }));
  const params = Array.isArray(c.params) ? c.params : [];
  if (params.length > 8) fail(t('err.mineParams'));
  const seen = new Set();
  const list = params.map((p) => {
    const name = String(p?.name ?? '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{0,23}$/.test(name) || seen.has(name)) fail(t('err.mineParam', { name }));
    seen.add(name);
    return { name, description: String(p?.description ?? '').trim().slice(0, 200), required: p?.required !== false };
  });
  const timeout = c.timeout === undefined || c.timeout === null || c.timeout === '' ? 60 : Number(c.timeout);
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 600) fail(t('err.mineTimeout'));
  const role = c.role ? String(c.role).toLowerCase() : null;
  if (role && !/^[a-z]{2,12}$/.test(role)) fail(t('err.prefValue', { key: 'role' }));
  return { run, params: list, timeout, ...(role ? { role } : {}) };
}
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
/** An expert's quick actions, checked: [{ label, prompt }], at most EXPERT_ACTIONS_MAX. */
function cleanActions(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) fail(t('err.expertAction'));
  if (list.length > EXPERT_ACTIONS_MAX) fail(t('err.expertActionsMax', { n: EXPERT_ACTIONS_MAX }));
  return list.map((a) => {
    const label = String(a?.label ?? '').trim().slice(0, 60);
    const prompt = String(a?.prompt ?? '').trim().slice(0, 4000);
    if (!label || !prompt) fail(t('err.expertAction'));
    return { label, prompt };
  });
}
// Personalities that no longer exist (the dreamer was the designer's): a look that has one keeps its role's own.
const RETIRED_PERSONALITIES = new Set(['dreamer']);
/** A character's look, checked (`who` names it in the errors): only the keys that can be changed, each with its type. */
function cleanLook(who, look) {
  const clean = {};
  for (const [k, v] of Object.entries(look || {})) {
    if (k === 'personality' && RETIRED_PERSONALITIES.has(v)) continue; // one that no longer exists: their role's own
    const type = APPEARANCE[k] || fail(t('err.notEditable', { role: who, key: k }));
    if (type === 'color') { if (!COLOR_RX.test(String(v))) fail(t('err.color', { role: who, key: k })); clean[k] = String(v).toLowerCase(); }
    else if (type === 'bool') clean[k] = !!v;
    else if (Array.isArray(type)) { if (!type.includes(v)) fail(t('err.oneOf', { role: who, key: k, values: type.join(', ') })); clean[k] = v; }
    else {
      const s = String(v ?? '').trim();
      if (!s) fail(t('err.empty', { role: who, key: k }));
      clean[k] = s.slice(0, k === 'name' ? 20 : 30);
    }
  }
  return clean;
}
/** A skill's name, as agents call it: lowercase letters, digits, dots, dashes and underscores. */
export const SKILL_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const EXPERTS_MAX = 40;
const EXPERT_ACTIONS_MAX = 12;
const LOOPS_MAX = 100;
const RESOURCES_MAX = 300;
const RESOURCE_STATES = ['exists', 'planned'];

/** Opens (and creates or migrates) the database. `file` ':memory:' is for the tests. */
export function openStore(file = dbFile()) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const fresh = file === ':memory:' || !fs.existsSync(file);
  const db = new DatabaseSync(file);
  if (file !== ':memory:') fs.chmodSync(file, 0o600); // only your user: it stores paths and prompts
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try { migrate(db, MIGRATIONS[v]); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
  }
  const gaps = schemaGaps(db);
  if (gaps.length) {
    db.close();
    throw new Error(t('err.dbSchema', { file, missing: gaps.slice(0, 6).join(', ') + (gaps.length > 6 ? '…' : ''), version, code: MIGRATIONS.length }));
  }
  const store = new Store(db, file);
  store.migrateSystems(); // the systems of before: projects and relations
  store.migrateLooks(); // the characters of the retired roles, and the personalities that no longer exist
  store.indexAll({ onlyIfEmpty: true }); // an archive from before the RAG gets its chunks
  if (fresh && file !== ':memory:') store.importLegacy(legacyConfig());
  return store;
}

export class Store {
  constructor(db, file) {
    this.db = db;
    this.file = file;
    /** The engines and themes there are (server/addons.js): yours, next to the database. */
    this.addons = new Addons({
      base: file && file !== ':memory:' ? path.dirname(path.resolve(file)) : null,
      removed: { get: () => this.#get('addonsRemoved', []), set: (list) => this.#put('addonsRemoved', list) },
    });
    /** Where more of them come from (server/marketplaces.js): your repositories and folders. */
    this.marketplaces = new Marketplaces({ base: this.addons.base, addons: this.addons, saved: { get: () => this.#get('marketplaces', []), set: (list) => this.#put('marketplaces', list) } });
  }

  #write(fn) {
    try { return fn(); } catch (err) {
      if (err instanceof Invalid) return { ok: false, error: err.message };
      if (/UNIQUE constraint failed: agents\.path/.test(err.message)) return { ok: false, error: t('err.agentExists') };
      return { ok: false, error: t('err.saveFailed', { error: err.message }) };
    }
  }

  // ---------------------------------------------------------------- oficinas

  // An office is a project: a floor of the building with its people, in an area of the company.
  #office(r) {
    return r ? { id: r.id, name: r.name, area: r.area_id || DEFAULT_AREA, timezone: r.timezone || null, location: r.location || null, instructions: r.instructions || '', autonomy: AUTONOMY_LEVELS.includes(r.autonomy) ? r.autonomy : null, kind: deptKind(r.kind), position: r.position, createdAt: r.created_at, updatedAt: r.updated_at } : null;
  }
  listOffices() { return this.db.prepare('SELECT * FROM offices ORDER BY position, created_at').all().map((r) => this.#office(r)); }
  getOffice(id) { return this.#office(this.db.prepare('SELECT * FROM offices WHERE id = ?').get(String(id))); }

  /** An office by id, or by name (case- and accent-insensitive). */
  findOffice(ref) {
    if (!ref) return null;
    return this.getOffice(ref) || this.listOffices().find((o) => slug(o.name, '') === slug(ref, '-')) || null;
  }

  #cleanOffice(o, current = {}) {
    const name = String(o.name ?? current.name ?? '').trim().slice(0, 40);
    if (!name && current.id !== MAIN_OFFICE) fail(t('err.officeName'));
    const tz = o.timezone !== undefined ? (o.timezone ? String(o.timezone).trim() : null) : current.timezone ?? null;
    if (tz && !validZone(tz)) fail(t('err.timezone', { tz }));
    const location = o.location !== undefined ? (o.location ? String(o.location).trim().slice(0, 80) : null) : current.location ?? null;
    const clash = name && this.listOffices().find((x) => x.id !== current.id && slug(x.name, '') === slug(name, '-'));
    if (clash) fail(t('err.officeExists'));
    const instructions = o.instructions !== undefined ? String(o.instructions ?? '').trim().slice(0, INSTRUCTIONS_MAX) : current.instructions ?? '';
    const autonomy = o.autonomy !== undefined ? (o.autonomy ? (AUTONOMY_LEVELS.includes(o.autonomy) ? o.autonomy : fail(t('err.autonomy', { levels: AUTONOMY_LEVELS.join(', ') }))) : null) : current.autonomy ?? null;
    // its area: by id or name (the default one when nobody says)
    const areaRef = o.area ?? current.area ?? DEFAULT_AREA;
    const area = (areaRef === DEFAULT_AREA ? this.#defaultArea() : this.findArea(areaRef)) || fail(t('err.unknownArea', { area: areaRef }));
    const kind = o.kind !== undefined ? (DEPT_KINDS.includes(o.kind || 'dev') ? o.kind || 'dev' : fail(t('err.deptKind', { kinds: DEPT_KINDS.join(', ') }))) : current.kind ?? 'dev';
    return { name, timezone: tz, location, instructions, autonomy, area: area.id, kind };
  }

  createOffice(input = {}) {
    return this.#write(() => {
      if (this.db.prepare('SELECT count(*) AS n FROM offices').get().n >= OFFICES_MAX) fail(t('err.officesMax', { n: OFFICES_MAX }));
      const o = this.#cleanOffice(input);
      let id = slug(input.id || o.name, 'oficina');
      for (let i = 2; this.getOffice(id); i++) id = `${slug(o.name, 'oficina')}-${i}`;
      const now = Date.now();
      const position = (this.db.prepare('SELECT max(position) AS p FROM offices').get().p ?? 0) + 1;
      this.db.prepare('INSERT INTO offices (id, name, timezone, location, instructions, autonomy, area_id, kind, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, o.name, o.timezone, o.location, o.instructions || null, o.autonomy, o.area, o.kind === 'dev' ? null : o.kind, position, now, now);
      return { ok: true, office: this.getOffice(id) };
    });
  }

  updateOffice(id, patch = {}) {
    return this.#write(() => {
      const current = this.getOffice(id);
      if (!current) return { ok: false, error: t('err.unknownOffice', { office: id }), status: 404 };
      const o = this.#cleanOffice(patch, current);
      // Development (the main one) comes with the company: it is always its software department
      if (current.id === MAIN_OFFICE && o.kind !== 'dev') fail(t('err.mainKind'));
      this.db.prepare('UPDATE offices SET name = ?, timezone = ?, location = ?, instructions = ?, autonomy = ?, area_id = ?, kind = ?, updated_at = ? WHERE id = ?').run(o.name, o.timezone, o.location, o.instructions || null, o.autonomy, o.area, o.kind === 'dev' ? null : o.kind, Date.now(), current.id);
      return { ok: true, office: this.getOffice(current.id) };
    });
  }

  /**
   * Deletes an office: its agents move to the main one (their folders are not touched), and every plugin (or
   * plugin persona) explicitly associated with it loses that association. Returns the plugins that were
   * detached (`detached: [{ id, personas: [slug] }]`) so the caller can tell the user.
   */
  deleteOffice(id) {
    if (String(id) === MAIN_OFFICE) return { ok: false, error: t('err.mainOffice') };
    if (!this.getOffice(id)) return { ok: false, error: t('err.unknownOffice', { office: id }), status: 404 };
    const sid = String(id);
    const detached = [];
    this.db.exec('BEGIN');
    try {
      this.db.prepare('UPDATE agents SET office_id = ? WHERE office_id = ?').run(MAIN_OFFICE, sid);
      this.db.prepare("DELETE FROM settings WHERE key = ? OR key LIKE ?").run(`appearance:${id}`, `appearance:${id}@%`);
      // a plugin can only be associated with departments that exist: remove this one from its lists
      const now = Date.now();
      for (const pl of this.listPlugins()) {
        let hit = null;
        if (Array.isArray(pl.departments) && pl.departments.includes(sid)) {
          hit = { id: pl.id, personas: [] };
          this.db.prepare('UPDATE plugins SET departments = ?, updated_at = ? WHERE id = ?')
            .run(JSON.stringify(pl.departments.filter((x) => x !== sid)), now, pl.id);
        }
        for (const x of this.listPluginPersonas(pl.id)) {
          if (!Array.isArray(x.departments) || !x.departments.includes(sid)) continue;
          hit ||= { id: pl.id, personas: [] };
          hit.personas.push(x.slug);
          this.db.prepare('UPDATE plugin_personas SET departments = ?, updated_at = ? WHERE plugin = ? AND slug = ?')
            .run(JSON.stringify(x.departments.filter((y) => y !== sid)), now, pl.id, x.slug);
        }
        if (hit) detached.push(hit);
      }
      this.db.prepare('DELETE FROM offices WHERE id = ?').run(sid);
      this.db.exec('COMMIT');
    } catch (err) { this.db.exec('ROLLBACK'); return { ok: false, error: t('err.saveFailed', { error: err.message }) }; }
    if (this.getPrefs().view.office === sid) this.setPrefs({ view: { office: MAIN_OFFICE } });
    return { ok: true, ...(detached.length ? { detached } : {}) };
  }

  // ---------------------------------------------------------------- starting over (⚙ › System)

  /**
   * Starts over the parts you choose, in one transaction (nothing half done):
   *   prefs     the general settings (language, view, theme, models, intelligence…)
   *   look      the characters' appearance (every office and theme) and the experts
   *   company   areas, projects (the main office stays, emptied), repositories, relations, infrastructure,
   *             loops and directives; the repositories' folders are not touched
   *   activity  the history of briefs, the questions and the dailies
   *   archive   the archive (notes, decisions, documents…) and its index
   * Your private skills and tools (⚙ › Mine) are not touched: they live in your folders.
   * @returns {{ ok, reset: string[] }}
   */
  reset(parts = []) {
    const want = new Set((Array.isArray(parts) ? parts : [parts]).map(String).filter((x) => RESET_PARTS.includes(x)));
    if (!want.size) return { ok: false, error: t('err.resetNothing') };
    const run = (sql, ...args) => { try { this.db.prepare(sql).run(...args); } catch (err) { if (!/no such table/.test(err.message)) throw err; } };
    this.db.exec('BEGIN');
    try {
      if (want.has('prefs')) run("DELETE FROM settings WHERE key = 'prefs'");
      if (want.has('look')) { run("DELETE FROM settings WHERE key = 'appearance' OR key LIKE 'appearance:%' OR key LIKE 'appearance@%'"); run('DELETE FROM experts'); }
      if (want.has('company')) {
        for (const tb of ['relations', 'resources', 'components', 'systems', 'loops', 'directives', 'agents', 'projects']) run(`DELETE FROM ${tb}`);
        run('DELETE FROM offices WHERE id <> ?', MAIN_OFFICE);
        run("UPDATE offices SET name = '', timezone = NULL, location = NULL, instructions = NULL, autonomy = NULL, area_id = ?, updated_at = ? WHERE id = ?", DEFAULT_AREA, Date.now(), MAIN_OFFICE);
        run('DELETE FROM areas WHERE id <> ?', DEFAULT_AREA);
        run("UPDATE areas SET name = '', instructions = '' WHERE id = ?", DEFAULT_AREA);
        run("DELETE FROM settings WHERE key LIKE 'appearance:%'");
      }
      if (want.has('activity')) { for (const tb of ['prompts', 'asks', 'work_log', 'suggestions', 'activity']) run(`DELETE FROM ${tb}`); run("DELETE FROM settings WHERE key LIKE 'standup:%' OR key LIKE 'standupAt:%'"); }
      if (want.has('archive')) for (const tb of ['knowledge_fts', 'knowledge_chunks', 'knowledge_gaps', 'knowledge']) run(`DELETE FROM ${tb}`);
      this.db.exec('COMMIT');
    } catch (err) { this.db.exec('ROLLBACK'); return { ok: false, error: t('err.saveFailed', { error: err.message }) }; }
    // the office being viewed may be gone
    if (want.has('company') && !want.has('prefs') && this.getPrefs().view?.office !== MAIN_OFFICE) this.setPrefs({ view: { office: MAIN_OFFICE } });
    return { ok: true, reset: RESET_PARTS.filter((x) => want.has(x)) };
  }

  // ---------------------------------------------------------------- the company's areas

  #area(r) { return r ? { id: r.id, name: r.name || '', instructions: r.instructions || '', position: r.position, createdAt: r.created_at, updatedAt: r.updated_at } : null; }
  /** The default area: always there (created the first time it is needed). */
  #defaultArea() {
    let a = this.getArea(DEFAULT_AREA);
    if (!a) {
      const now = Date.now();
      this.db.prepare('INSERT INTO areas (id, name, instructions, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(DEFAULT_AREA, '', '', 0, now, now);
      a = this.getArea(DEFAULT_AREA);
    }
    return a;
  }
  /** The areas, the default one first. */
  listAreas() {
    this.#defaultArea();
    return this.db.prepare('SELECT * FROM areas ORDER BY position, created_at').all().map((r) => this.#area(r));
  }
  getArea(id) { return this.#area(this.db.prepare('SELECT * FROM areas WHERE id = ?').get(String(id))); }
  /** An area by id or by name (case- and accent-insensitive). */
  findArea(ref) {
    if (!ref) return null;
    if (ref === DEFAULT_AREA) return this.#defaultArea();
    return this.getArea(ref) || this.listAreas().find((a) => a.name && slug(a.name, '') === slug(ref, '-')) || null;
  }
  #cleanArea(a, current = {}) {
    const name = String(a.name ?? current.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name && current.id !== DEFAULT_AREA) fail(t('err.areaName'));
    const clash = name && this.listAreas().find((x) => x.id !== current.id && x.name && slug(x.name, '') === slug(name, '-'));
    if (clash) fail(t('err.areaExists', { name }));
    const instructions = a.instructions !== undefined ? String(a.instructions ?? '').trim().slice(0, INSTRUCTIONS_MAX) : current.instructions ?? '';
    return { name, instructions };
  }
  createArea(input = {}) {
    return this.#write(() => {
      if (this.db.prepare('SELECT count(*) AS n FROM areas').get().n >= AREAS_MAX) fail(t('err.areasMax', { n: AREAS_MAX }));
      this.#defaultArea();
      const a = this.#cleanArea(input);
      let id = slug(a.name, 'area');
      for (let i = 2; this.getArea(id) || id === DEFAULT_AREA && i === 2; i++) id = `${slug(a.name, 'area')}-${i}`;
      const now = Date.now();
      const position = (this.db.prepare('SELECT max(position) AS p FROM areas').get().p ?? 0) + 1;
      this.db.prepare('INSERT INTO areas (id, name, instructions, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, a.name, a.instructions, position, now, now);
      return { ok: true, area: this.getArea(id) };
    });
  }
  updateArea(id, patch = {}) {
    return this.#write(() => {
      const current = this.findArea(id);
      if (!current) return { ok: false, status: 404, error: t('err.unknownArea', { area: id }) };
      const a = this.#cleanArea(patch, current);
      this.db.prepare('UPDATE areas SET name = ?, instructions = ?, updated_at = ? WHERE id = ?').run(a.name, a.instructions, Date.now(), current.id);
      return { ok: true, area: this.getArea(current.id) };
    });
  }
  /** Deletes an area: its projects go to the default one (nothing else is touched). */
  deleteArea(id) {
    const a = this.findArea(id);
    if (!a) return { ok: false, status: 404, error: t('err.unknownArea', { area: id }) };
    if (a.id === DEFAULT_AREA) return { ok: false, error: t('err.defaultArea') };
    this.db.prepare('UPDATE offices SET area_id = ? WHERE area_id = ?').run(DEFAULT_AREA, a.id);
    this.db.prepare('DELETE FROM areas WHERE id = ?').run(a.id);
    return { ok: true };
  }

  // ---------------------------------------------------------------- agentes (mantenedor)

  #row(r) {
    if (!r) return null;
    const a = { id: r.id, name: r.name, path: r.path, harness: r.harness, office: r.office_id || MAIN_OFFICE, kind: ARTIFACT_KINDS.includes(r.kind) ? r.kind : null, instructions: this.getProjectInstructions(r.path), createdAt: r.created_at, updatedAt: r.updated_at };
    if (r.bin) a.bin = r.bin;
    const args = json(r.args, null);
    if (Array.isArray(args)) a.args = args;
    return a;
  }

  listAgents() { return this.db.prepare('SELECT * FROM agents ORDER BY name COLLATE NOCASE, harness').all().map((r) => this.#row(r)); }
  getAgent(id) { return this.#row(this.db.prepare('SELECT * FROM agents WHERE id = ?').get(String(id))); }

  /** Validates an agent: an existing full path, a known CLI, name, executable, arguments and office. */
  #clean(a, current = {}) {
    const raw = String(a.path ?? current.path ?? '').trim();
    if (!raw) fail(t('err.pathMissing'));
    const expanded = raw.replace(/^~(?=$|\/)/, os.homedir());
    if (!path.isAbsolute(expanded)) fail(t('err.pathRelative', { path: raw }));
    const dir = path.resolve(expanded);
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) fail(t('err.pathNotFound', { path: raw }));
    let harness = a.harness ?? current.harness;
    if (harness === 'claude') harness = 'claude-code';
    if (!HARNESS_IDS.includes(harness)) fail(t('err.harness'));
    const name = String(a.name ?? current.name ?? '').trim().slice(0, 40) || path.basename(dir);
    const bin = a.bin !== undefined ? (a.bin ? String(a.bin).trim().slice(0, 300) : null) : current.bin ?? null;
    let args = a.args !== undefined ? a.args : current.args ?? null;
    if (typeof args === 'string') args = args.trim() ? args.trim().split(/\s+/) : null;
    if (args !== null && (!Array.isArray(args) || args.some((x) => typeof x !== 'string'))) fail(t('err.args', { name }));
    const officeRef = a.office ?? current.office ?? MAIN_OFFICE;
    const office = this.findOffice(officeRef) || fail(t('err.unknownOffice', { office: officeRef }));
    // what it is (a frontend, a bff…): the one you say, or null to have it detected from its folder
    const kind = a.kind !== undefined ? (a.kind ? (ARTIFACT_KINDS.includes(a.kind) ? a.kind : fail(t('err.systemKind', { kinds: ARTIFACT_KINDS.join(', ') }))) : null) : current.kind ?? null;
    return { name, path: dir, harness, bin, args: args && args.length ? args.slice(0, 30).map((x) => x.slice(0, 300)) : null, office: office.id, kind };
  }

  createAgent(input = {}) {
    return this.#write(() => {
      if (this.db.prepare('SELECT count(*) AS n FROM agents').get().n >= AGENTS_MAX) fail(t('err.agentsMax', { n: AGENTS_MAX }));
      const a = this.#clean(input);
      let id = slug(input.id || `${a.name}-${a.harness}`);
      for (let i = 2; this.getAgent(id); i++) id = `${slug(`${a.name}-${a.harness}`)}-${i}`;
      const now = Date.now();
      this.db.prepare('INSERT INTO agents (id, name, path, harness, bin, args, office_id, kind, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, a.name, a.path, a.harness, a.bin, a.args && JSON.stringify(a.args), a.office, a.kind, now, now);
      if (input.instructions !== undefined) this.#instructions(a.path, input.instructions);
      return { ok: true, agent: this.getAgent(id) };
    });
  }

  updateAgent(id, patch = {}) {
    return this.#write(() => {
      const current = this.getAgent(id);
      if (!current) return { ok: false, error: t('err.unknownAgent'), status: 404 };
      const a = this.#clean(patch, current);
      this.db.prepare('UPDATE agents SET name = ?, path = ?, harness = ?, bin = ?, args = ?, office_id = ?, kind = ?, updated_at = ? WHERE id = ?')
        .run(a.name, a.path, a.harness, a.bin, a.args && JSON.stringify(a.args), a.office, a.kind, Date.now(), current.id);
      if (patch.instructions !== undefined) this.#instructions(a.path, patch.instructions);
      return { ok: true, agent: this.getAgent(current.id) };
    });
  }

  deleteAgent(id) {
    const r = this.db.prepare('DELETE FROM agents WHERE id = ?').run(String(id));
    if (r.changes) this.db.prepare('DELETE FROM relations WHERE from_agent = ? OR to_agent = ?').run(String(id), String(id));
    return r.changes ? { ok: true } : { ok: false, error: t('err.unknownAgent'), status: 404 };
  }

  // ---------------------------------------------------------------- relations between repositories

  #relation(r) { return r ? { id: r.id, from: r.from_agent, to: r.to_agent, how: r.how, note: r.note || '', source: r.source, evidence: r.evidence || '', createdAt: r.created_at, updatedAt: r.updated_at } : null; }
  /** What each repository uses of another (of one repository, with `agent`: what it uses and what uses it). */
  listRelations(agent = null) {
    const rows = agent ? this.db.prepare('SELECT * FROM relations WHERE from_agent = ? OR to_agent = ? ORDER BY created_at').all(String(agent), String(agent)) : this.db.prepare('SELECT * FROM relations ORDER BY created_at').all();
    return rows.map((r) => this.#relation(r));
  }
  getRelation(id) { return this.#relation(this.db.prepare('SELECT * FROM relations WHERE id = ?').get(String(id))); }

  /**
   * Says that a repository uses another: { from, to (ids or folders), how?, note?, source?, evidence? }.
   * The same pair again changes it. Inside one project what they use cannot go in a circle (it is the
   * order a change goes in). Returns { ok, relation, created }.
   */
  saveRelation(input = {}) {
    return this.#write(() => {
      const agents = this.listAgents();
      const find = (ref) => agents.find((x) => x.id === ref || x.path === ref || (ref && realDir(x.path) === realDir(String(ref))));
      const from = find(input.from) || fail(t('err.unknownProject', { project: input.from || '?' }));
      const to = find(input.to) || fail(t('err.unknownProject', { project: input.to || '?' }));
      if (from.id === to.id) fail(t('err.relationSelf'));
      const how = input.how || 'calls';
      if (!RELATION_HOWS.includes(how)) fail(t('err.relationHow', { hows: RELATION_HOWS.join(', ') }));
      const source = RELATION_SOURCES.includes(input.source) ? input.source : 'you';
      const current = this.db.prepare('SELECT * FROM relations WHERE from_agent = ? AND to_agent = ?').get(from.id, to.id);
      if (!current && this.db.prepare('SELECT count(*) AS n FROM relations').get().n >= RELATIONS_MAX) fail(t('err.relationsMax', { n: RELATIONS_MAX }));
      // inside one project: no circle (the order a change goes in)
      if (from.office === to.office) {
        const mine = agents.filter((x) => x.office === from.office);
        const edges = this.listRelations().filter((r) => r.from !== from.id || r.to !== to.id).concat([{ from: from.id, to: to.id }]);
        const order = orderParts(mine.map((x) => ({ name: x.id, uses: edges.filter((r) => r.from === x.id && mine.some((y) => y.id === r.to)).map((r) => r.to) })));
        if (!order.ok) fail(t('err.relationCycle', { from: from.name, to: to.name }));
      }
      const note = String(input.note ?? (current?.note || '')).trim().slice(0, 300);
      const evidence = String(input.evidence ?? (current?.evidence || '')).trim().slice(0, 500);
      const now = Date.now();
      if (current) {
        // what you said stays yours: exploring again does not turn it into a finding
        const keep = current.source === 'you' ? 'you' : source;
        this.db.prepare('UPDATE relations SET how = ?, note = ?, source = ?, evidence = ?, updated_at = ? WHERE id = ?').run(how, note, keep, evidence, now, current.id);
        return { ok: true, relation: this.getRelation(current.id), created: false };
      }
      const id = `r${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      this.db.prepare('INSERT INTO relations (id, from_agent, to_agent, how, note, source, evidence, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, from.id, to.id, how, note, source, evidence, now, now);
      return { ok: true, relation: this.getRelation(id), created: true };
    });
  }
  deleteRelation(id) {
    const r = this.db.prepare('DELETE FROM relations WHERE id = ?').run(String(id));
    return r.changes ? { ok: true } : { ok: false, status: 404, error: t('err.unknownRelation') };
  }

  // ---------------------------------------------------------------- a project's instructions (per folder)

  /** The instructions to work with the project in that folder ('' if it has none). */
  getProjectInstructions(dir) {
    if (!dir) return '';
    return this.db.prepare('SELECT instructions FROM projects WHERE path = ?').get(realDir(String(dir)))?.instructions || '';
  }
  #instructions(dir, text) {
    const key = realDir(String(dir));
    const clean = String(text ?? '').trim().slice(0, INSTRUCTIONS_MAX);
    if (!clean) this.db.prepare('DELETE FROM projects WHERE path = ?').run(key);
    else this.db.prepare('INSERT INTO projects (path, instructions, updated_at) VALUES (?, ?, ?) ON CONFLICT (path) DO UPDATE SET instructions = excluded.instructions, updated_at = excluded.updated_at').run(key, clean, Date.now());
    return clean;
  }
  // ---------------------------------------------------------------- a project's components (declared)

  /** The components declared for a project's folder (all of them without `project`). */
  listComponents(project = null) {
    const rows = project ? this.db.prepare('SELECT * FROM components WHERE project = ? ORDER BY name').all(realDir(String(project))) : this.db.prepare('SELECT * FROM components ORDER BY project, name').all();
    return rows.map((r) => ({ id: r.id, project: r.project, name: r.name, path: r.path, description: r.description, createdAt: r.created_at }));
  }

  /** Declares a component of a project: { project (its folder), name, path? (inside it), description? }. Same name: updated. */
  addComponent({ project, name, path: sub = '', description = '' } = {}) {
    return this.#write(() => {
      const dir = String(project ?? '').trim();
      if (!dir || !path.isAbsolute(dir)) fail(t('err.pathRelative', { path: dir }));
      const clean = String(name ?? '').trim().slice(0, 60);
      if (!clean) fail(t('err.componentName'));
      const rel = String(sub ?? '').trim().replace(/^\.?\/+|\/+$/g, '').slice(0, 200);
      if (rel.split('/').includes('..') || path.isAbsolute(rel)) fail(t('err.componentPath'));
      const key = realDir(dir);
      const now = Date.now();
      const id = this.db.prepare('SELECT id FROM components WHERE project = ? AND name = ? COLLATE NOCASE').get(key, clean)?.id || `c${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      this.db.prepare('INSERT INTO components (id, project, name, path, description, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET path = excluded.path, description = excluded.description')
        .run(id, key, clean, rel, String(description ?? '').trim().slice(0, 300), now);
      return { ok: true, component: this.listComponents(key).find((c) => c.id === id) };
    });
  }

  deleteComponent(id) {
    const r = this.db.prepare('DELETE FROM components WHERE id = ?').run(String(id));
    return r.changes ? { ok: true } : { ok: false, status: 404, error: t('err.unknownComponent') };
  }

  // ---------------------------------------------------------------- what is yours: private skills and own tools

  #mine(r) {
    if (!r) return null;
    const config = json(r.config, {}) || {};
    return { id: r.id, kind: r.kind, name: r.name, title: r.title, body: r.body, enabled: !!r.enabled, ...(r.kind === 'tool' ? { config } : {}), createdAt: r.created_at, updatedAt: r.updated_at };
  }
  /** Your private skills and your own tools (kind: only one of them). */
  listMine(kind = null) {
    const rows = kind ? this.db.prepare('SELECT * FROM mine WHERE kind = ? ORDER BY name').all(String(kind)) : this.db.prepare('SELECT * FROM mine ORDER BY kind, name').all();
    return rows.map((r) => this.#mine(r));
  }
  getMine(id) { return this.#mine(this.db.prepare('SELECT * FROM mine WHERE id = ?').get(String(id))); }
  findMine(kind, name) { return this.#mine(this.db.prepare('SELECT * FROM mine WHERE kind = ? AND name = ?').get(String(kind), String(name ?? '').toLowerCase())); }

  /**
   * Saves a skill or a tool of yours: { id?, kind, name, title, body, enabled?, config? }. Without `id`, one
   * with the same kind and name is updated. A tool's config: { run: sh | bash | node | python3, params:
   * [{ name, description?, required? }], timeout (seconds), role? }. Returns { ok, entry, created, was }.
   */
  saveMine(input = {}) {
    return this.#write(() => {
      const kind = input.kind;
      if (!MINE_KINDS.includes(kind)) fail(t('err.mineKind'));
      const name = String(input.name ?? '').trim().toLowerCase();
      if (!/^[a-z][a-z0-9-]{1,39}$/.test(name)) fail(t('err.mineName'));
      const title = String(input.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!title) fail(t('err.mineTitle'));
      const body = String(input.body ?? '');
      if (body.length > MINE_BODY_MAX) fail(t('err.knowledgeTooLong', { n: MINE_BODY_MAX / 1024 }));
      if (kind === 'tool' && !body.trim()) fail(t('err.mineScript'));
      const config = kind === 'tool' ? toolConfig(input.config) : null;
      const current = input.id ? this.getMine(input.id) : this.findMine(kind, name);
      if (input.id && !current) fail(t('err.unknownMine'));
      if (current && current.kind !== kind) fail(t('err.mineKind'));
      const clash = this.findMine(kind, name);
      if (clash && clash.id !== current?.id) fail(t('err.mineExists', { name }));
      const enabled = input.enabled === undefined ? (current ? current.enabled : true) : !!input.enabled;
      const now = Date.now();
      if (current) {
        this.db.prepare('UPDATE mine SET name = ?, title = ?, body = ?, config = ?, enabled = ?, updated_at = ? WHERE id = ?').run(name, title, body, config && JSON.stringify(config), enabled ? 1 : 0, now, current.id);
        return { ok: true, entry: this.getMine(current.id), created: false, was: current };
      }
      if (this.db.prepare('SELECT count(*) AS n FROM mine').get().n >= MINE_MAX) fail(t('err.mineMax', { n: MINE_MAX }));
      const id = `m${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      this.db.prepare('INSERT INTO mine (id, kind, name, title, body, config, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, kind, name, title, body, config && JSON.stringify(config), enabled ? 1 : 0, now, now);
      return { ok: true, entry: this.getMine(id), created: true, was: null };
    });
  }

  deleteMine(id) {
    const e = this.getMine(id);
    if (!e) return { ok: false, status: 404, error: t('err.unknownMine') };
    this.db.prepare('DELETE FROM mine WHERE id = ?').run(e.id);
    return { ok: true, entry: e };
  }

  // ---------------------------------------------------------------- the projects, as the systems of before (server/systems.js)

  // A project is an office (a floor with its people) and its repositories: each one an artifact with
  // its kind (the one you say, or detected from its folder) and what it uses of the others (its
  // relations). The code that orders a change (server/directives.js) and draws the map reads it as the
  // systems it used to keep in a table of their own.
  #projectSystem(o, agents = this.listAgents(), relations = this.listRelations()) {
    if (!o) return null;
    const own = agents.filter((a) => a.office === o.id);
    if (!own.length) return null;
    // what composes it: its repositories, and the ones of other projects they use (a shared core), up to PARTS_MAX
    const ids = new Set(own.map((a) => a.id));
    for (let grew = true; grew && ids.size < PARTS_MAX;) {
      grew = false;
      for (const r of relations) if (ids.has(r.from) && !ids.has(r.to) && ids.size < PARTS_MAX && agents.some((a) => a.id === r.to)) { ids.add(r.to); grew = true; }
    }
    const mine = [...own, ...agents.filter((a) => ids.has(a.id) && a.office !== o.id)];
    // each repository once, by its name (two agents of the same folder: by its harness too)
    const names = new Map();
    for (const a of mine) names.set(a.id, [...names.values()].includes(a.name) ? `${a.name} (${a.harness})` : a.name);
    let parts = mine.map((a) => ({ name: names.get(a.id), project: realDir(a.path), component: '', path: '', kind: a.kind || detectKind(a.path), agent: a.id, ...(a.office !== o.id ? { shared: true, owner: a.office } : {}),
      uses: relations.filter((r) => r.from === a.id && names.has(r.to)).map((r) => names.get(r.to)) }));
    // what they use inside the project is the order a change goes in: never a circle
    if (!orderParts(parts).ok) parts = parts.map((x) => ({ ...x, uses: [] }));
    return { id: o.id, name: o.name || t('offices.main'), office: o.id, area: o.area, instructions: '', parts, createdAt: o.createdAt, updatedAt: o.updatedAt };
  }
  /** The projects with repositories (of one, with `office`), as systems: { id, name, office, area, parts }. */
  listSystems(office = null) {
    const agents = this.listAgents();
    const relations = this.listRelations();
    const offices = office ? [this.getOffice(office)].filter(Boolean) : this.listOffices();
    return offices.map((o) => this.#projectSystem(o, agents, relations)).filter(Boolean);
  }
  getSystem(id) { return this.#projectSystem(this.getOffice(id)); }
  /** A project by its id or its name. */
  findSystem(ref) { return this.#projectSystem(this.findOffice(String(ref ?? '').trim())); }

  /**
   * A system as they were before (a settings file from an earlier version): { name, office, instructions,
   * parts: [{ name, project, kind, uses }] }. It becomes a project with that name (the one there is, or a
   * new one in the area of its department), its repositories move to it from that department, each one
   * keeps its kind, and what each used becomes a relation. Returns { ok, system, created }.
   */
  saveSystem(input = {}) {
    const name = String(input.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return { ok: false, error: t('err.systemName') };
    const out = this.#adoptSystem({ name, office: input.office, instructions: input.instructions, parts: Array.isArray(input.parts) ? input.parts : [] });
    return out || { ok: false, error: t('err.systemName') };
  }
  /** Projects are deleted as what they are: an office (deleteOffice). */
  deleteSystem(id) { return { ok: false, status: 410, error: t('err.systemGone', { id }) }; }

  /**
   * The project a folder is a repository of: [{ system, part, parts }] (none, or one: a repository has
   * one project, even if others use it).
   */
  systemsOf(dir) {
    if (!dir) return [];
    const a = this.listAgents().filter((x) => insideDir(dir, x.path)).sort((x, y) => y.path.length - x.path.length)[0];
    if (!a) return [];
    // its own project first, then the ones that use it (a shared repository)
    return this.listSystems().sort((x, y) => (y.office === a.office) - (x.office === a.office))
      .map((system) => ({ system, part: system.parts.find((p) => p.agent === a.id) })).filter((x) => x.part).map(({ system, part }) => ({ system, part, parts: [part] }));
  }

  #adoptSystem({ name, office, instructions = '', parts = [] } = {}, { area = null } = {}) {
    const D = this.getOffice(office || MAIN_OFFICE) || this.getOffice(MAIN_OFFICE);
    let P = fold(D.name || '') === fold(name) ? D : this.findOffice(name);
    let created = false;
    if (!P) {
      const made = this.createOffice({ name, area: area || (D.id === MAIN_OFFICE ? DEFAULT_AREA : D.area) });
      if (!made.ok) return made;
      P = made.office;
      created = true;
      // its people are the department's (in each style)
      for (const theme of this.addons.ids('theme')) {
        const look = this.getAppearance(D.id, theme);
        if (Object.keys(look).length) this.#put(this.#appearanceKey(P.id, theme), look);
      }
    } else if (area && P.id !== D.id) this.db.prepare('UPDATE offices SET area_id = ? WHERE id = ?').run(area, P.id);
    const text = String(instructions || '').trim();
    if (text && !P.instructions.includes(text)) this.updateOffice(P.id, { instructions: [P.instructions, text].filter(Boolean).join('\n\n') });
    const agents = this.listAgents();
    const repoOf = (p) => agents.find((x) => x.id === p?.project || (p?.project && realDir(x.path) === realDir(String(p.project))));
    for (const p of parts) {
      const a = repoOf(p);
      if (!a) continue;
      // its repositories leave the department for the project (a shared one stays where it was)
      if (a.office === D.id && P.id !== D.id) { this.db.prepare('UPDATE agents SET office_id = ? WHERE id = ?').run(P.id, a.id); a.office = P.id; }
      if (p.kind && p.kind !== 'other' && ARTIFACT_KINDS.includes(p.kind) && !a.kind) { this.db.prepare('UPDATE agents SET kind = ? WHERE id = ?').run(p.kind, a.id); a.kind = p.kind; }
    }
    for (const p of parts) {
      const a = repoOf(p);
      for (const u of Array.isArray(p.uses) ? p.uses : []) {
        const b = repoOf(parts.find((x) => x.name === u));
        if (a && b && a.id !== b.id) this.saveRelation({ from: a.id, to: b.id, how: 'calls', source: 'you' });
      }
    }
    return { ok: true, system: this.getSystem(P.id), created };
  }

  /**
   * The looks saved before the team became dynamic: the retired roles' characters (PO, analyst, tech lead,
   * designer) are dropped, not moved onto someone else, and a personality that no longer exists goes back to
   * the role's own. In every office and theme, and in the experts.
   */
  migrateLooks() {
    const fix = (look) => {
      if (!look || typeof look !== 'object' || !RETIRED_PERSONALITIES.has(look.personality)) return false;
      delete look.personality;
      return true;
    };
    for (const { key, value } of this.db.prepare("SELECT key, value FROM settings WHERE key = 'appearance' OR key LIKE 'appearance:%' OR key LIKE 'appearance@%'").all()) {
      const looks = json(value, null);
      if (!looks || typeof looks !== 'object') continue;
      let changed = false;
      for (const role of Object.keys(looks)) {
        if (isRetired(role)) { delete looks[role]; changed = true; } else if (fix(looks[role])) changed = true;
      }
      if (changed) this.#put(key, looks);
    }
    for (const row of this.db.prepare('SELECT id, look FROM experts').all()) {
      const look = json(row.look, null);
      if (fix(look)) this.db.prepare('UPDATE experts SET look = ? WHERE id = ?').run(JSON.stringify(look), row.id);
    }
  }

  /**
   * The systems of an earlier version become the company's projects: each department that answered for
   * several (or for one with another name) becomes an area with a project per system, its repositories
   * go with their project, and what each artifact used becomes a relation. Runs once, when there are any.
   */
  migrateSystems() {
    let rows;
    try { rows = this.db.prepare('SELECT * FROM systems ORDER BY created_at').all(); } catch { return; }
    if (!rows.length) return;
    this.#defaultArea();
    const byOffice = new Map();
    for (const r of rows) {
      const sys = { name: r.name, office: r.office_id, instructions: r.instructions || '', parts: json(r.parts, []) || [] };
      if (!byOffice.has(r.office_id)) byOffice.set(r.office_id, []);
      byOffice.get(r.office_id).push(sys);
    }
    for (const [officeId, list] of byOffice) {
      const D = this.getOffice(officeId) || this.getOffice(MAIN_OFFICE);
      const others = list.filter((x) => fold(x.name) !== fold(D.name || ''));
      // a department with projects of other names was an area
      let area = null;
      if (others.length && D.id !== MAIN_OFFICE && D.name) area = (this.findArea(D.name) || this.createArea({ name: D.name }).area)?.id || null;
      if (area) this.db.prepare('UPDATE offices SET area_id = ? WHERE id = ?').run(area, D.id);
      for (const sys of list) this.#adoptSystem(sys, { area });
      // and nothing of it is left: its instructions are the area's, and the empty office goes
      if (area && D.id !== MAIN_OFFICE && !list.some((x) => fold(x.name) === fold(D.name || '')) && !this.listAgents().some((a) => a.office === D.id)) {
        if (D.instructions) this.updateArea(area, { instructions: D.instructions });
        this.deleteOffice(D.id);
      }
    }
    this.db.prepare('DELETE FROM systems').run();
  }

  // ---------------------------------------------------------------- the projects' loops (server/loops.js)

  #loop(r) {
    if (!r) return null;
    return { ...(json(r.data, {}) || {}), id: r.id, name: r.name, agent: r.agent_id, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at };
  }
  listLoops() { return this.db.prepare('SELECT * FROM loops ORDER BY created_at').all().map((r) => this.#loop(r)); }
  getLoop(id) { return this.#loop(this.db.prepare('SELECT * FROM loops WHERE id = ?').get(String(id))); }
  /** A loop by its id or its name. */
  findLoop(ref) { return this.getLoop(ref) || this.#loop(this.db.prepare('SELECT * FROM loops WHERE name = ? COLLATE NOCASE').get(String(ref ?? '').trim())); }
  /**
   * Saves a loop as server/loops.js keeps it (it checks it): { id, name, agent, status, ...the rest as JSON }.
   * Returns { ok } or { ok: false, error } (a name another loop has, or too many loops).
   */
  saveLoop(loop) {
    return this.#write(() => {
      const { id, name, agent, status, createdAt, updatedAt: _updatedAt, ...data } = loop;
      const clash = this.findLoop(name);
      if (clash && clash.id !== id) fail(t('err.loopExists', { name }));
      const now = Date.now();
      if (this.getLoop(id)) {
        this.db.prepare('UPDATE loops SET name = ?, agent_id = ?, status = ?, data = ?, updated_at = ? WHERE id = ?').run(String(name), String(agent), String(status), JSON.stringify(data), now, String(id));
      } else {
        if (this.db.prepare('SELECT count(*) AS n FROM loops').get().n >= LOOPS_MAX) fail(t('err.loopsMax', { n: LOOPS_MAX }));
        this.db.prepare('INSERT INTO loops (id, name, agent_id, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(String(id), String(name), String(agent), String(status), JSON.stringify(data), createdAt || now, now);
      }
      return { ok: true };
    });
  }
  deleteLoop(id) {
    const r = this.db.prepare('DELETE FROM loops WHERE id = ?').run(String(id));
    return r.changes ? { ok: true } : { ok: false, status: 404, error: t('err.unknownLoop', { loop: id }) };
  }

  // ---------------------------------------------------------------- the subject matter experts (server/experts.js)

  #expert(r) {
    return r ? { id: r.id, skill: r.skill, topic: r.topic || '', look: json(r.look, {}) || {}, actions: json(r.actions, []) || [], createdAt: r.created_at, updatedAt: r.updated_at } : null;
  }
  listExperts() { return this.db.prepare('SELECT * FROM experts ORDER BY skill').all().map((r) => this.#expert(r)); }
  getExpert(id) { return this.#expert(this.db.prepare('SELECT * FROM experts WHERE id = ?').get(String(id))); }
  /** An expert by their id or the name of their skill. */
  findExpert(ref) { return this.getExpert(ref) || this.#expert(this.db.prepare('SELECT * FROM experts WHERE skill = ?').get(String(ref ?? '').trim().toLowerCase())); }

  /**
   * Saves a subject matter expert: { id?, skill, topic?, look: { name, title?, sex?, personality?, style?, shirt… } }.
   * Without `id`, the expert of that skill is updated. Returns { ok, expert, created }.
   */
  saveExpert(input = {}) {
    return this.#write(() => {
      const skill = String(input.skill ?? '').trim().toLowerCase();
      if (!SKILL_NAME.test(skill)) fail(t('err.expertSkill'));
      const current = input.id ? this.getExpert(input.id) : this.findExpert(skill);
      if (input.id && !current) fail(t('err.unknownExpert', { expert: input.id }));
      const clash = this.findExpert(skill);
      if (clash && clash.id !== current?.id) fail(t('err.expertExists', { skill }));
      const look = cleanLook('sme', input.look === undefined ? current?.look || {} : input.look);
      if (!look.name) fail(t('err.expertName'));
      const actions = cleanActions(input.actions === undefined ? current?.actions || [] : input.actions);
      const topic = String(input.topic ?? current?.topic ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
      const now = Date.now();
      if (current) {
        this.db.prepare('UPDATE experts SET skill = ?, look = ?, topic = ?, actions = ?, updated_at = ? WHERE id = ?').run(skill, JSON.stringify(look), topic, JSON.stringify(actions), now, current.id);
        return { ok: true, expert: this.getExpert(current.id), created: false };
      }
      if (this.db.prepare('SELECT count(*) AS n FROM experts').get().n >= EXPERTS_MAX) fail(t('err.expertsMax', { n: EXPERTS_MAX }));
      const id = `x${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      this.db.prepare('INSERT INTO experts (id, skill, look, topic, actions, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, skill, JSON.stringify(look), topic, JSON.stringify(actions), now, now);
      return { ok: true, expert: this.getExpert(id), created: true };
    });
  }
  deleteExpert(id) {
    const e = this.findExpert(id);
    if (!e) return { ok: false, status: 404, error: t('err.unknownExpert', { expert: id }) };
    this.db.prepare('DELETE FROM experts WHERE id = ?').run(e.id);
    return { ok: true, expert: e };
  }

  // ---------------------------------------------------------------- the infrastructure on the map (server/resources.js)

  #resource(r) {
    return r ? { id: r.id, kind: r.kind, name: r.name, tech: r.tech, location: r.location, state: r.state, notes: r.notes, links: json(r.links, []) || [], createdAt: r.created_at, updatedAt: r.updated_at } : null;
  }
  listResources() { return this.db.prepare('SELECT * FROM resources ORDER BY kind, name').all().map((r) => this.#resource(r)); }
  getResource(id) { return this.#resource(this.db.prepare('SELECT * FROM resources WHERE id = ?').get(String(id))); }
  /** A resource by its id, or by its name (and kind, if given). */
  findResource(ref, kind = null) {
    const name = String(ref ?? '').trim();
    return this.getResource(name) || this.#resource(kind
      ? this.db.prepare('SELECT * FROM resources WHERE kind = ? AND name = ?').get(String(kind), name)
      : this.db.prepare('SELECT * FROM resources WHERE name = ? ORDER BY updated_at DESC').get(name));
  }

  /**
   * Puts a resource on the map: { id?, kind, name, tech?, location?, state?, notes?, links?: [{ project, how }] }.
   * Without `id`, the one of that kind and name is updated; `addLinks` adds to its links instead of
   * replacing them. Returns { ok, resource, created }.
   */
  saveResource(input = {}) {
    return this.#write(() => {
      // with an id, what is not said stays as it was
      const byId = input.id ? this.getResource(input.id) : null;
      if (input.id && !byId) fail(t('err.unknownResource', { resource: input.id }));
      const kind = String(input.kind ?? byId?.kind ?? '').trim();
      if (!RESOURCE_KINDS.includes(kind)) fail(t('err.resourceKind', { kinds: RESOURCE_KINDS.join(', ') }));
      const name = String(input.name ?? byId?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!name) fail(t('err.resourceName'));
      const current = byId || this.findResource(name, kind);
      const clash = this.findResource(name, kind);
      if (clash && clash.id !== current?.id) fail(t('err.resourceExists', { name }));
      const text = (k, n) => String(input[k] ?? current?.[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
      const state = input.state ?? current?.state ?? 'exists';
      if (!RESOURCE_STATES.includes(state)) fail(t('err.prefValue', { key: 'state' }));
      const cleanLinks = (list) => (Array.isArray(list) ? list : []).map((l) => {
        const dir = String(l?.project ?? '').trim().replace(/^~(?=$|\/)/, os.homedir());
        if (!dir || !path.isAbsolute(dir)) fail(t('err.pathRelative', { path: dir }));
        const how = l.how || 'uses';
        if (!RESOURCE_LINKS.includes(how)) fail(t('err.resourceHow', { hows: RESOURCE_LINKS.join(', ') }));
        return { project: realDir(dir), how };
      });
      let links = input.links !== undefined ? cleanLinks(input.links) : current?.links || [];
      if (input.addLinks) for (const l of cleanLinks(input.addLinks)) if (!links.some((x) => x.project === l.project && x.how === l.how)) links = [...links.filter((x) => !(x.project === l.project && x.how === 'uses' && l.how !== 'uses')), l];
      links = links.slice(0, 40);
      const now = Date.now();
      const row = [kind, name, text('tech', 60), text('location', 200), state, text('notes', 500), JSON.stringify(links)];
      if (current) {
        this.db.prepare('UPDATE resources SET kind = ?, name = ?, tech = ?, location = ?, state = ?, notes = ?, links = ?, updated_at = ? WHERE id = ?').run(...row, now, current.id);
        return { ok: true, resource: this.getResource(current.id), created: false };
      }
      if (this.db.prepare('SELECT count(*) AS n FROM resources').get().n >= RESOURCES_MAX) fail(t('err.resourcesMax', { n: RESOURCES_MAX }));
      const id = `r${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      this.db.prepare('INSERT INTO resources (id, kind, name, tech, location, state, notes, links, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, ...row, now, now);
      return { ok: true, resource: this.getResource(id), created: true };
    });
  }
  deleteResource(id) {
    const r = this.getResource(id);
    if (!r) return { ok: false, status: 404, error: t('err.unknownResource', { resource: id }) };
    this.db.prepare('DELETE FROM resources WHERE id = ?').run(r.id);
    return { ok: true, resource: r };
  }

  /** Every folder with instructions: [{ path, instructions }]. */
  listProjectInstructions() { return this.db.prepare('SELECT path, instructions FROM projects ORDER BY path').all().map((r) => ({ path: r.path, instructions: r.instructions })); }
  /** Sets (or, empty, removes) a project folder's instructions: an existing absolute path. */
  setProjectInstructions(dir, text) {
    return this.#write(() => {
      const raw = String(dir ?? '').trim().replace(/^~(?=$|\/)/, os.homedir());
      if (!raw) fail(t('err.pathMissing'));
      if (!path.isAbsolute(raw)) fail(t('err.pathRelative', { path: dir }));
      if (!fs.statSync(raw, { throwIfNoEntry: false })?.isDirectory()) fail(t('err.pathNotFound', { path: dir }));
      return { ok: true, path: realDir(raw), instructions: this.#instructions(raw, text) };
    });
  }

  // ---------------------------------------------------------------- ajustes generales

  #get(key, fallback) { return json(this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value, fallback) ?? fallback; }
  #put(key, value) { this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value)); }

  /** The general settings, with the defaults for whatever has not been saved. */
  /** What the office wrote in a folder for its plugins' tools (MCP servers, permissions): to take back what it no longer needs. */
  /** The data sources of the switch (server/sources.js): their configs, with secrets only as ${VARIABLE}. */
  getSources() { return this.#get('sources', []); }
  saveSources(list) { this.#put('sources', Array.isArray(list) ? list : []); }

  getWritten(dir) { return this.#get(`written:${dir}`, null); }
  setWritten(dir, value) { this.#put(`written:${dir}`, value); }

  getPrefs() {
    const saved = this.#get('prefs', {});
    const out = structuredClone(DEFAULT_PREFS);
    out.lang = defaultLang();
    for (const [k, v] of Object.entries(isObj(saved) ? saved : {})) {
      if (!(k in out)) continue;
      out[k] = isObj(out[k]) && isObj(v) ? { ...out[k], ...v } : v;
    }
    if (!this.getOffice(out.view.office)) out.view.office = MAIN_OFFICE;
    // an engine or a theme that is gone (its folder was deleted, it was uninstalled, it fails): the base one
    for (const type of ['engine', 'theme']) if (!this.addons.usable(type, out[type])) out[type] = ADDON_TYPES[type].base;
    delete out.view.floor; // saved before the executive floor became the map room
    return out;
  }

  /** Changes some settings (the rest stay as they are). Returns { ok, prefs } or { ok: false, error }. */
  setPrefs(patch = {}) {
    return this.#write(() => {
      if (!isObj(patch)) fail(t('err.prefValue', { key: 'prefs' }));
      const next = this.getPrefs();
      const zone = next.timezone;
      const bool = (key, v) => (typeof v === 'boolean' ? v : fail(t('err.prefValue', { key })));
      for (const [k, v] of Object.entries(patch)) {
        switch (k) {
          case 'lang': if (!isLanguage(v)) fail(t('err.language', { lang: v })); next.lang = v; break;
          case 'timezone': if (v !== null && !validZone(v)) fail(t('err.timezone', { tz: v })); next.timezone = v || null; break;
          case 'city':
            if (v !== null && typeof v !== 'string') fail(t('err.prefValue', { key: k }));
            next.city = String(v ?? '').trim().slice(0, 80) || null;
            break;
          case 'weather': next.weather = bool(k, v); break;
          case 'engine': case 'theme': if (typeof v !== 'string' || !this.addons.usable(k, v)) fail(t('err.prefValue', { key: k })); next[k] = v; break;
          case 'standards':
            if (v !== null && typeof v !== 'string') fail(t('err.prefValue', { key: k }));
            next.standards = String(v ?? '').trim().slice(0, INSTRUCTIONS_MAX);
            break;
          case 'capacity': {
            const n = Number(v);
            if (!Number.isInteger(n) || n < 1 || n > 20) fail(t('err.prefValue', { key: k }));
            next.capacity = n;
            break;
          }
          case 'herdr':
            if (!isObj(v)) fail(t('err.prefValue', { key: k }));
            for (const [hk, hv] of Object.entries(v)) {
              if (hk === 'launch') next.herdr.launch = bool('herdr.launch', hv);
              else if (hk === 'subagents') next.herdr.subagents = bool('herdr.subagents', hv);
              else if (hk === 'direction') next.herdr.direction = ['right', 'down'].includes(hv) ? hv : fail(t('err.prefValue', { key: 'herdr.direction' }));
              else if (hk === 'startAgent') {
                if (hv !== null && hv !== 'auto' && hv !== 'none' && !this.getAgent(hv)) fail(t('err.unknownAgent'));
                next.herdr.startAgent = hv ?? 'auto';
              } else fail(t('err.pref', { key: `herdr.${hk}` }));
            }
            break;
          case 'log':
            if (!isObj(v)) fail(t('err.prefValue', { key: k }));
            for (const [lk, lv] of Object.entries(v)) {
              if (lk === 'life') next.log.life = bool('log.life', lv);
              else fail(t('err.pref', { key: `log.${lk}` }));
            }
            break;
          case 'view':
            if (!isObj(v)) fail(t('err.prefValue', { key: k }));
            if (v.office !== undefined) next.view.office = this.getOffice(v.office)?.id || fail(t('err.unknownOffice', { office: v.office }));
            if (v.mode !== undefined) next.view.mode = ['flat', 'iso'].includes(v.mode) ? v.mode : fail(t('err.prefValue', { key: 'view.mode' }));
            // `floor` (the executive floor, before it became the map room) is no longer a setting: ignored
            break;
          case 'autonomy':
            if (!isObj(v)) fail(t('err.prefValue', { key: k }));
            for (const [ak, av] of Object.entries(v)) {
              if (ak === 'clarify' || ak === 'autonomous') next.autonomy[ak] = bool(`autonomy.${ak}`, av);
              else fail(t('err.pref', { key: `autonomy.${ak}` }));
            }
            break;
          case 'archive':
            if (!isObj(v)) fail(t('err.prefValue', { key: k }));
            for (const [ak, av] of Object.entries(v)) {
              if (ak === 'push') next.archive.push = bool('archive.push', av);
              else if (ak === 'embeddings') next.archive.embeddings = ['off', 'ollama', 'openai'].includes(av) ? av : fail(t('err.prefValue', { key: 'archive.embeddings' }));
              else if (ak === 'model') next.archive.model = String(av ?? '').trim().slice(0, 120);
              else if (ak === 'url') {
                const u = String(av ?? '').trim();
                if (u && !/^https?:\/\/[^\s]+$/i.test(u)) fail(t('err.prefValue', { key: 'archive.url' }));
                next.archive.url = u.slice(0, 300);
              } else fail(t('err.pref', { key: `archive.${ak}` }));
            }
            break;
          case 'intelligence': case 'narrator':
            if (!isObj(v)) fail(t('err.prefValue', { key: k }));
            for (const [ik, iv] of Object.entries(v)) {
              if (ik === 'provider') next[k].provider = INTEL_PROVIDERS.includes(iv) ? iv : fail(t('err.prefValue', { key: `${k}.provider` }));
              else if (ik === 'harness') next[k].harness = HARNESS_IDS.includes(iv === 'claude' ? 'claude-code' : iv) ? (iv === 'claude' ? 'claude-code' : iv) : fail(t('err.prefValue', { key: `${k}.harness` }));
              else if (ik === 'model') next[k].model = String(iv ?? '').trim().slice(0, 120);
              else if (ik === 'url') {
                const u = String(iv ?? '').trim();
                if (u && !/^https?:\/\/[^\s]+$/i.test(u)) fail(t('err.prefValue', { key: `${k}.url` }));
                next[k].url = u.slice(0, 300);
              } else if (ik === 'timeout') {
                const n = Number(iv);
                if (!Number.isInteger(n) || n < 10 || n > 600) fail(t('err.prefValue', { key: `${k}.timeout` }));
                next[k].timeout = n;
              } else fail(t('err.pref', { key: `${k}.${ik}` }));
            }
            break;
          case 'curation':
            if (!isObj(v)) fail(t('err.prefValue', { key: k }));
            for (const [ck, cv] of Object.entries(v)) {
              if (ck === 'enabled') next.curation.enabled = bool('curation.enabled', cv);
              else if (ck === 'useModel') next.curation.useModel = bool('curation.useModel', cv);
              else if (ck === 'interval') {
                const n = Number(cv);
                if (!Number.isInteger(n) || n < 5 || n > 1440) fail(t('err.prefValue', { key: 'curation.interval' }));
                next.curation.interval = n;
              } else if (ck === 'minGaps') {
                const n = Number(cv);
                if (!Number.isInteger(n) || n < 1 || n > 100) fail(t('err.prefValue', { key: 'curation.minGaps' }));
                next.curation.minGaps = n;
              } else fail(t('err.pref', { key: `curation.${ck}` }));
            }
            break;
          case 'compact': {
            if (!isObj(v)) fail(t('err.prefValue', { key: k }));
            const unit = next.compact.unit;
            for (const [ck, cv] of Object.entries(v)) {
              if (ck === 'auto') next.compact.auto = bool('compact.auto', cv);
              else if (ck === 'unit') next.compact.unit = ['tokens', 'pct'].includes(cv) ? cv : fail(t('err.prefValue', { key: 'compact.unit' }));
              else if (ck === 'at') next.compact.at = Number(cv);
              else fail(t('err.pref', { key: `compact.${ck}` }));
            }
            // another unit without a value: that unit's default
            if (next.compact.unit !== unit && v.at === undefined) next.compact.at = next.compact.unit === 'pct' ? 80 : DEFAULT_PREFS.compact.at;
            // a number of tokens (10k to 10M) or a share of the window (10 to 99 %)
            if (!Number.isFinite(next.compact.at) || (next.compact.unit === 'pct' ? next.compact.at < 10 || next.compact.at > 99 : next.compact.at < 10_000 || next.compact.at > 10_000_000)) fail(t('err.prefValue', { key: 'compact.at' }));
            next.compact.at = next.compact.unit === 'pct' ? Math.round(next.compact.at) : Math.round(next.compact.at / 1000) * 1000;
            break;
          }
          case 'activity':
            if (!isObj(v)) fail(t('err.prefValue', { key: k }));
            for (const [ak, av] of Object.entries(v)) {
              if (ak === 'record') next.activity.record = bool('activity.record', av);
              else if (ak === 'keep') {
                const n = Number(av);
                if (!Number.isInteger(n) || n < 7 || n > 3650) fail(t('err.prefValue', { key: 'activity.keep' }));
                next.activity.keep = n;
              } else fail(t('err.pref', { key: `activity.${ak}` }));
            }
            break;
          // retired: each tool is its plugin's now (⚙ › Plugins), and there is no spend ledger (an old settings file
          // that still has them goes in without them)
          case 'tools': case 'spend': case 'youtube':
            delete next[k];
            break;
          case 'models': {
            // a whole set ({ active, profiles }) or just which one is active ({ active })
            const merged = isObj(v) && !v.profiles ? { ...next.models, ...v } : v;
            if (isObj(v) && v.active && v.active !== 'none' && !(merged.profiles || {})[v.active]) fail(t('err.prefValue', { key: 'models.active' }));
            const out = normalizeModels(merged);
            if (!out.ok) fail(t('err.prefValue', { key: out.error }));
            next.models = out.models;
            break;
          }
          default: fail(t('err.pref', { key: k }));
        }
      }
      // another time zone (another country, perhaps): the city goes back to the zone's, unless one came too
      if (next.timezone !== zone && !('city' in patch)) next.city = null;
      this.#put('prefs', next);
      return { ok: true, prefs: next };
    });
  }

  // ---------------------------------------------------------------- the persona plugins (server/plugins.js)

  /** What the host keeps of a plugin: { id, enabled, departments: [id] | null, persona: {look} | null, known } or null. */
  getPlugin(id) {
    const r = this.db.prepare('SELECT * FROM plugins WHERE id = ?').get(String(id));
    return r ? { id: r.id, enabled: !!r.enabled, departments: json(r.departments, null), persona: json(r.persona, null), agent: r.agent || null, known: true } : null;
  }
  listPlugins() { return this.db.prepare('SELECT id FROM plugins ORDER BY id').all().map((r) => this.getPlugin(r.id)); }
  /** Changes some of it (the rest stays). */
  savePlugin(id, patch = {}) {
    const cur = this.getPlugin(id) || { enabled: false, departments: null, persona: null, agent: null };
    const next = { ...cur, ...patch };
    const now = Date.now();
    this.db.prepare(`INSERT INTO plugins (id, enabled, departments, persona, agent, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, departments = excluded.departments, persona = excluded.persona, agent = excluded.agent, updated_at = excluded.updated_at`)
      .run(String(id), next.enabled ? 1 : 0, next.departments === null ? null : JSON.stringify(next.departments), next.persona ? JSON.stringify(next.persona) : null, next.agent || null, now, now);
    return this.getPlugin(id);
  }

  /** A plugin's other personas (its own is in `plugins`): [{ plugin, slug, look, agent, departments }], oldest first. */
  listPluginPersonas(plugin) {
    return this.db.prepare('SELECT * FROM plugin_personas WHERE plugin = ? ORDER BY created_at, slug').all(String(plugin)).map((r) => this.#persona(r));
  }
  getPluginPersona(plugin, slug) { return this.#persona(this.db.prepare('SELECT * FROM plugin_personas WHERE plugin = ? AND slug = ?').get(String(plugin), String(slug))); }
  #persona(r) { return r ? { plugin: r.plugin, slug: r.slug, look: json(r.look, {}), agent: r.agent || null, departments: json(r.departments, null), createdAt: r.created_at } : null; }
  /** Creates or changes one (the rest stays). */
  savePluginPersona(plugin, slug, patch = {}) {
    const cur = this.getPluginPersona(plugin, slug) || { look: {}, agent: null, departments: null };
    const next = { ...cur, ...patch };
    const now = Date.now();
    this.db.prepare(`INSERT INTO plugin_personas (plugin, slug, look, agent, departments, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (plugin, slug) DO UPDATE SET look = excluded.look, agent = excluded.agent, departments = excluded.departments, updated_at = excluded.updated_at`)
      .run(String(plugin), String(slug), JSON.stringify(next.look || {}), next.agent || null, next.departments == null ? null : JSON.stringify(next.departments), now, now);
    return this.getPluginPersona(plugin, slug);
  }
  deletePluginPersona(plugin, slug) { return this.db.prepare('DELETE FROM plugin_personas WHERE plugin = ? AND slug = ?').run(String(plugin), String(slug)).changes > 0; }

  // ---------------------------------------------------------------- the plugins' work (server/works.js)

  #work(r) {
    return r ? {
      id: r.id, plugin: r.plugin, action: r.action || null, kind: r.kind, title: r.title, status: r.status, office: r.office_id || null,
      agent: r.agent_id || null, persona: r.persona || null, taskId: r.task_id || null, parent: r.parent || null, source: json(r.source, null), text: r.text,
      files: json(r.files, []), data: json(r.data, null), error: r.error, createdAt: r.created_at, updatedAt: r.updated_at,
    } : null;
  }
  getWork(id) { return this.#work(this.db.prepare('SELECT * FROM works WHERE id = ?').get(String(id))); }
  /** Newest first: a plugin's, a work's children, or any (`limit`, 50 by default). */
  listWorks({ plugin = null, persona, parent = null, status = null, sourceKnowledge = null, limit = 50 } = {}) {
    const where = [], args = [];
    if (plugin) { where.push('plugin = ?'); args.push(String(plugin)); }
    // a persona's (its slug; '' or null: the plugin's own); undefined: all of them
    if (persona !== undefined) { if (persona) { where.push('persona = ?'); args.push(String(persona)); } else where.push('persona IS NULL'); }
    if (parent) { where.push('parent = ?'); args.push(String(parent)); }
    if (status) { where.push('status = ?'); args.push(String(status)); }
    if (sourceKnowledge) { where.push("json_extract(source, '$.knowledge') = ?"); args.push(String(sourceKnowledge)); }
    const sql = `SELECT * FROM works${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC, rowid DESC LIMIT ?`;
    return this.db.prepare(sql).all(...args, Math.max(1, Math.min(500, Number(limit) || 50))).map((r) => this.#work(r));
  }
  createWork(w) {
    const now = Date.now();
    this.db.prepare(`INSERT INTO works (id, plugin, persona, action, kind, title, status, office_id, agent_id, task_id, parent, source, text, files, data, error, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(w.id, w.plugin, w.persona || null, w.action || null, w.kind, w.title || '', w.status || 'working', w.office || null, w.agent || null, w.taskId || null, w.parent || null,
        w.source ? JSON.stringify(w.source) : null, w.text || '', JSON.stringify(w.files || []), w.data ? JSON.stringify(w.data) : null, w.error || '', now, now);
    return this.getWork(w.id);
  }
  /** Changes some of it: status, text, files, data, error, title, taskId. */
  updateWork(id, patch = {}) {
    const cur = this.getWork(id);
    if (!cur) return null;
    const n = { ...cur, ...patch };
    this.db.prepare('UPDATE works SET title = ?, status = ?, task_id = ?, text = ?, files = ?, data = ?, error = ?, updated_at = ? WHERE id = ?')
      .run(n.title || '', n.status, n.taskId || null, n.text || '', JSON.stringify(n.files || []), n.data ? JSON.stringify(n.data) : null, n.error || '', Date.now(), cur.id);
    return this.getWork(cur.id);
  }
  /** A work and the ones made from it. */
  deleteWork(id) {
    const kids = this.db.prepare('SELECT id FROM works WHERE parent = ?').all(String(id));
    for (const k of kids) this.deleteWork(k.id);
    return this.db.prepare('DELETE FROM works WHERE id = ?').run(String(id)).changes > 0;
  }

  /** The day (in the office's zone) each office had its last standup (server/standup.js). */
  getStandupDay(office) { return this.#get(`standup:${office}`, null); }
  setStandupDay(office, day) { this.#put(`standup:${office}`, String(day)); }

  /**
   * What a department's kit already offered it (server/departments.js `refreshDepartments`): the names of its
   * skills and `expert:<skill>` of its experts. A new kit item is added once; one you removed stays removed.
   * null: never recorded (a department made before this existed).
   */
  getKitOffered(office) { const v = this.#get(`kit:${office}`, null); return Array.isArray(v) ? v.map(String) : null; }
  setKitOffered(office, list) {
    if (list === null) { this.db.prepare('DELETE FROM settings WHERE key = ?').run(`kit:${office}`); return; } // as never recorded
    this.#put(`kit:${office}`, [...new Set(list.map(String))]);
  }
  /** When the office's last daily was (ms): the next one tells what happened since then. */
  getStandupAt(office) { const v = Number(this.#get(`standupAt:${office}`, 0)); return Number.isFinite(v) && v > 0 ? v : null; }
  setStandupAt(office, at) { this.#put(`standupAt:${office}`, String(Math.round(at))); }

  // ---------------------------------------------------------------- appearance (per office)

  // each graphic theme keeps its own cast's customizations: the pixel one where they always were, the
  // others under `@<theme>` (the anime team is not the pixel one renamed)
  #appearanceKey(office, theme = this.getPrefs().theme) {
    const key = !office || office === MAIN_OFFICE ? 'appearance' : `appearance:${office}`;
    return theme && theme !== 'pixel' ? `${key}@${theme}` : key;
  }
  /** An office's customized characters, in the theme in use (or the one given). */
  getAppearance(office = MAIN_OFFICE, theme) { return this.#get(this.#appearanceKey(office, theme), {}) || {}; }

  /** patch: { role: { name, title, sex, personality, style, shirt, pants, hair, skin, long, beard, glasses } | null } (null = the original) */
  setAppearance(patch = {}, office = MAIN_OFFICE) {
    return this.#write(() => {
      if (!this.getOffice(office)) fail(t('err.unknownOffice', { office }));
      const appearance = { ...this.getAppearance(office) };
      for (const [key, look] of Object.entries(patch || {})) {
        if (isRetired(key)) continue; // the PO, the analyst, the tech lead and the designer are no longer characters
        const role = normRole(key) || fail(t('err.unknownRole', { role: key }));
        if (look === null) { delete appearance[role]; continue; }
        const clean = cleanLook(role, look);
        if (Object.keys(clean).length) appearance[role] = clean; else delete appearance[role];
      }
      this.#put(this.#appearanceKey(office), appearance);
      return { ok: true, appearance };
    });
  }

  // ---------------------------------------------------------------- prompt history

  /** Saves (or updates) a sent prompt. p: { id, agentId, agent, entry, text, session, mode, cwd, status, detail } */
  savePrompt(p) {
    const now = Date.now();
    this.db.prepare(`INSERT INTO prompts (id, agent_id, agent, entry, text, session, mode, cwd, status, detail, created_at, updated_at)
                     VALUES ($id, $agentId, $agent, $entry, $text, $session, $mode, $cwd, $status, $detail, $now, $now)
                     ON CONFLICT (id) DO UPDATE SET session = excluded.session, status = excluded.status, detail = excluded.detail, updated_at = excluded.updated_at`)
      .run({
        $id: String(p.id), $agentId: p.agentId ?? null, $agent: String(p.agent || 'agente'), $entry: p.entry ?? null, $text: String(p.text ?? ''),
        $session: p.session ?? null, $mode: String(p.mode || 'session'), $cwd: p.cwd ?? null, $status: String(p.status || 'new'), $detail: p.detail ?? null, $now: now,
      });
    if (Math.random() < 0.02) this.db.prepare('DELETE FROM prompts WHERE id NOT IN (SELECT id FROM prompts ORDER BY created_at DESC LIMIT ?)').run(PROMPTS_KEEP);
  }

  /**
   * How briefs flowed per department since a time (from the history): { [office]: { briefs, done,
   * failed, leadMin } }; leadMin, the median minutes from sent to done. A brief belongs to its
   * registered agent's department, or to the one of the project its folder is in.
   */
  flowByOffice({ since = Date.now() - 7 * 86400_000 } = {}) {
    const agents = this.listAgents();
    const officeOf = (r) => agents.find((a) => a.id === r.agent_id)?.office
      || (r.cwd ? agents.filter((a) => insideDir(r.cwd, a.path)).sort((a, b) => b.path.length - a.path.length)[0]?.office : null) || MAIN_OFFICE;
    const out = {};
    for (const r of this.db.prepare('SELECT agent_id, cwd, status, created_at, updated_at FROM prompts WHERE created_at >= ?').all(since)) {
      const o = (out[officeOf(r)] ||= { briefs: 0, done: 0, failed: 0, leads: [] });
      o.briefs++;
      if (r.status === 'done') { o.done++; o.leads.push((r.updated_at - r.created_at) / 60_000); }
      if (r.status === 'failed') o.failed++;
    }
    for (const o of Object.values(out)) {
      const l = o.leads.sort((a, b) => a - b);
      o.leadMin = l.length ? Math.round(l.length % 2 ? l[(l.length - 1) / 2] : (l[l.length / 2 - 1] + l[l.length / 2]) / 2) : null;
      delete o.leads;
    }
    return out;
  }

  listPrompts({ agentId, limit = 50 } = {}) {
    const rows = agentId
      ? this.db.prepare('SELECT * FROM prompts WHERE agent_id = ? ORDER BY created_at DESC LIMIT ?').all(String(agentId), Math.min(500, Number(limit) || 50))
      : this.db.prepare('SELECT * FROM prompts ORDER BY created_at DESC LIMIT ?').all(Math.min(500, Number(limit) || 50));
    return rows.map((r) => ({ id: r.id, agentId: r.agent_id, agent: r.agent, entry: r.entry, text: r.text, session: r.session, mode: r.mode, cwd: r.cwd, status: r.status, detail: r.detail, createdAt: r.created_at, updatedAt: r.updated_at }));
  }

  // ---------------------------------------------------------------- the tasks (server/tasks.js)

  /** Saves (or updates) a task, whole. */
  saveTask(task) {
    const seq = Number(String(task.id).replace(/^t/, '')) || 0;
    this.db.prepare(`INSERT INTO tasks (id, seq, office_id, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
                     ON CONFLICT (id) DO UPDATE SET status = excluded.status, data = excluded.data, updated_at = excluded.updated_at`)
      .run(String(task.id), seq, String(task.office || MAIN_OFFICE), String(task.status), JSON.stringify(task), task.createdAt || Date.now(), task.updatedAt || Date.now());
    if (Math.random() < 0.02) this.db.prepare('DELETE FROM tasks WHERE seq <= (SELECT max(seq) FROM tasks) - ?').run(TASKS_KEEP);
  }

  /** The last tasks, the oldest first. */
  listTasks({ limit = 50 } = {}) {
    return this.db.prepare('SELECT data FROM tasks ORDER BY seq DESC LIMIT ?').all(limit).map((r) => json(r.data, null)).filter(Boolean).reverse();
  }

  /** The briefs the manager was still reviewing or asking you about (server/clarify.js): a restart does not lose them. */
  keepClarifications(list) { this.#put('clarifications', list); }
  keptClarifications() { const l = this.#get('clarifications'); return Array.isArray(l) ? l : []; }

  /**
   * The last number a task had: the next one goes on from it, so an id never names two tasks. Before the tasks were
   * kept, only the prompts tell it (`<start>-t<n>`).
   */
  lastTaskSeq() {
    const kept = this.db.prepare('SELECT max(seq) AS n FROM tasks').get().n;
    if (kept) return kept;
    let n = 0;
    for (const r of this.db.prepare("SELECT id FROM prompts WHERE id LIKE '%-t%'").all()) n = Math.max(n, Number(/-t(\d+)$/.exec(r.id)?.[1]) || 0);
    return n;
  }

  // ---------------------------------------------------------------- side questions (btw)

  /** Saves (or updates) a btw question. q: { id, office, agent, agentId, session, cwd, question, answer, status, error } */
  saveAsk(q) {
    const now = Date.now();
    this.db.prepare(`INSERT INTO asks (id, office_id, agent, agent_id, session, cwd, question, answer, status, error, created_at, updated_at)
                     VALUES ($id, $office, $agent, $agentId, $session, $cwd, $question, $answer, $status, $error, $now, $now)
                     ON CONFLICT (id) DO UPDATE SET agent = excluded.agent, agent_id = excluded.agent_id, session = excluded.session, cwd = excluded.cwd,
                       answer = excluded.answer, status = excluded.status, error = excluded.error, updated_at = excluded.updated_at`)
      .run({
        $id: String(q.id), $office: String(q.office || MAIN_OFFICE), $agent: q.agent ?? null, $agentId: q.agentId ?? null, $session: q.session ?? null,
        $cwd: q.cwd ?? null, $question: String(q.question ?? ''), $answer: q.answer ?? null, $status: String(q.status || 'asking'), $error: q.error ?? null, $now: now,
      });
    if (Math.random() < 0.05) this.db.prepare('DELETE FROM asks WHERE id NOT IN (SELECT id FROM asks ORDER BY created_at DESC LIMIT ?)').run(ASKS_KEEP);
  }

  listAsks({ office, limit = 20 } = {}) {
    const n = Math.min(200, Number(limit) || 20);
    const rows = office
      ? this.db.prepare('SELECT * FROM asks WHERE office_id = ? ORDER BY created_at DESC LIMIT ?').all(String(office), n)
      : this.db.prepare('SELECT * FROM asks ORDER BY created_at DESC LIMIT ?').all(n);
    return rows.map((r) => ({ id: r.id, office: r.office_id, agent: r.agent, agentId: r.agent_id, session: r.session, cwd: r.cwd, question: r.question, answer: r.answer, status: r.status, error: r.error, createdAt: r.created_at, updatedAt: r.updated_at }));
  }

  // ---------------------------------------------------------------- the map room: directives

  /** Saves (or updates) a directive. d: { id, title, text, status, parts, source } */
  saveDirective(d) {
    const now = Date.now();
    this.db.prepare(`INSERT INTO directives (id, title, text, status, parts, source, created_at, updated_at)
                     VALUES ($id, $title, $text, $status, $parts, $source, $created, $now)
                     ON CONFLICT (id) DO UPDATE SET status = excluded.status, parts = excluded.parts, updated_at = excluded.updated_at`)
      .run({
        $id: String(d.id), $title: String(d.title ?? ''), $text: String(d.text ?? ''), $status: String(d.status || 'running'),
        $parts: JSON.stringify(Array.isArray(d.parts) ? d.parts : []), $source: d.source ?? null, $created: d.createdAt || now, $now: now,
      });
    if (Math.random() < 0.05) this.db.prepare('DELETE FROM directives WHERE id NOT IN (SELECT id FROM directives ORDER BY created_at DESC LIMIT ?)').run(DIRECTIVES_KEEP);
  }

  #directive(r) {
    return r ? { id: r.id, title: r.title, text: r.text, status: r.status, parts: json(r.parts, []), source: r.source, createdAt: r.created_at, updatedAt: r.updated_at } : null;
  }
  listDirectives({ limit = 20 } = {}) {
    return this.db.prepare('SELECT * FROM directives ORDER BY created_at DESC LIMIT ?').all(Math.min(200, Number(limit) || 20)).map((r) => this.#directive(r));
  }
  getDirective(id) { return this.#directive(this.db.prepare('SELECT * FROM directives WHERE id = ?').get(String(id))); }

  // ---------------------------------------------------------------- the archive: the company's knowledge

  #knowledge(r) {
    if (!r) return null;
    const k = { id: r.id, kind: r.kind, title: r.title, body: r.body, tags: json(r.tags, []) || [], office: r.office_id || null, project: r.project || null, origin: r.origin || null, validUntil: r.valid_until || null, source: r.source || null, uses: r.uses, createdAt: r.created_at, updatedAt: r.updated_at };
    if (r.name) k.name = r.name;
    const config = json(r.config, null);
    if (isObj(config)) k.config = config;
    return k;
  }

  /** Validates an entry of the archive (patched over `current` when it is an update). */
  #cleanKnowledge(e, current = {}) {
    const kind = String(e.kind ?? current.kind ?? 'note');
    if (!KNOWLEDGE_KINDS.includes(kind)) fail(t('err.knowledgeKind', { kinds: KNOWLEDGE_KINDS.join(', ') }));
    const title = String(e.title ?? e.description ?? current.title ?? '').trim().replace(/\s+/g, ' ').slice(0, 200);
    if (!title) fail(t('err.knowledgeTitle'));
    const body = String(e.body ?? current.body ?? '');
    if (body.length > BODY_MAX) fail(t('err.knowledgeTooLong', { n: BODY_MAX / 1024 }));
    let tags = e.tags !== undefined ? e.tags : current.tags ?? [];
    // with commas, each one may have several words (a glossary synonym: "código de producto")
    if (typeof tags === 'string') tags = tags.split(tags.includes(',') ? /\s*,\s*/ : /\s+/);
    if (!Array.isArray(tags)) fail(t('err.prefValue', { key: 'tags' }));
    tags = [...new Set(tags.map((x) => slug(String(x), '')).filter(Boolean))].slice(0, 12);
    const officeRef = e.office !== undefined ? e.office : current.office ?? null;
    const office = officeRef ? (this.findOffice(officeRef) || fail(t('err.unknownOffice', { office: officeRef }))).id : null;
    let name = null, config = null;
    if (NAMED.has(kind)) {
      name = slug(e.name ?? current.name ?? title, '');
      if (!name) fail(t('err.knowledgeName'));
      const clash = this.db.prepare('SELECT id FROM knowledge WHERE kind = ? AND name = ? AND id != ?').get(kind, name, String(current.id || ''));
      if (clash) fail(t('err.knowledgeExists', { name }));
    }
    if (kind === 'connector') {
      const c = isObj(e.config) ? e.config : e.command || e.url || e.args ? { command: e.command, args: e.args, url: e.url } : current.config || {};
      const url = c.url ? String(c.url).trim() : '';
      const command = c.command ? String(c.command).trim().slice(0, 300) : '';
      if (url && !/^https?:\/\/[^\s]+$/i.test(url)) fail(t('err.connectorUrl'));
      if (!url && !command) fail(t('err.connectorHow'));
      let args = c.args ?? [];
      if (typeof args === 'string') args = args.trim() ? args.trim().split(/\s+/) : [];
      if (!Array.isArray(args) || args.some((x) => typeof x !== 'string')) fail(t('err.args', { name }));
      config = url ? { url: url.slice(0, 500) } : { command, args: args.slice(0, 30).map((x) => x.slice(0, 300)) };
    }
    // a paper (R&D): the instructions it proposes, each one for the company, a department or a project
    if (kind === 'paper') config = this.#proposals(e.proposals !== undefined ? e.proposals : e.config?.proposals, current.config?.proposals || []);
    // an article (R&D, for readers outside the company): its key conclusions are proposals like a paper's,
    // with its standfirst and the brief of its cover image (in English, for an image model)
    if (kind === 'article') {
      const pick = (k, max) => { const v = e[k] !== undefined ? e[k] : e.config?.[k] !== undefined ? e.config[k] : current.config?.[k]; return String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max); };
      config = { ...this.#proposals(e.proposals !== undefined ? e.proposals : e.config?.proposals, current.config?.proposals || []), excerpt: pick('excerpt', 500), imagePrompt: pick('imagePrompt', 600) };
    }
    // a prompt sent to an agent (saved automatically by server/prompt-ledger.js): its agent/model,
    // the session that took it, whether it finished, and the prompt and result it keeps in the entry
    if (kind === 'prompt') {
      const src = isObj(e.config) ? e.config : {};
      const was = isObj(current.config) ? current.config : {};
      const raw = (k) => (src[k] !== undefined ? src[k] : was[k]);
      const pick = (k, max) => { const v = raw(k); return v === undefined || v === null ? '' : String(v).slice(0, max); };
      const word = (k, max) => pick(k, max).trim();
      const status = ['new', 'queued', 'sent', 'running', 'done', 'failed', 'cancelled'].includes(raw('status')) ? raw('status') : 'done';
      config = {
        prompt: pick('prompt', 200000), result: pick('result', 200000),
        agent: word('agent', 30), model: word('model', 80), session: word('session', 100) || null,
        status, mode: word('mode', 20) || 'prompt', taskId: word('taskId', 30) || null, cwd: word('cwd', 300) || null,
      };
    }
    const source = e.source !== undefined ? (e.source ? String(e.source).slice(0, 60) : null) : current.source ?? null;
    // a project folder (its scope: only that project's agents get it), where it came from, until when it holds
    const projectRef = e.project !== undefined ? e.project : current.project ?? null;
    const project = projectRef ? realDir(String(projectRef).replace(/^~(?=$|\/)/, os.homedir())) : null;
    if (project && !path.isAbsolute(project)) fail(t('err.pathRelative', { path: projectRef }));
    const origin = e.origin !== undefined ? (e.origin ? String(e.origin).trim().slice(0, 500) : null) : current.origin ?? null;
    const until = e.validUntil !== undefined ? e.validUntil : current.validUntil ?? null;
    const validUntil = until === null || until === '' ? null : Number.isFinite(Number(until)) ? Number(until) : Date.parse(String(until));
    if (validUntil !== null && !Number.isFinite(validUntil)) fail(t('err.prefValue', { key: 'validUntil' }));
    return { kind, name, title, body, tags, office, source, config, project, origin, validUntil };
  }

  /**
   * A paper's proposals, checked: [{ target: 'company' | 'office' | 'project', ref, text, applied }] (as config).
   * Each one comes as { target, text }: target 'company' (the standards), a department's id or name, or a
   * project's folder. One already incorporated keeps when it was (`applied`).
   */
  #proposals(list, before = []) {
    if (list === undefined || list === null) return { proposals: before };
    if (!Array.isArray(list)) fail(t('err.proposals'));
    if (list.length > PROPOSALS_MAX) fail(t('err.proposalsMax', { n: PROPOSALS_MAX }));
    const proposals = list.map((x) => {
      const text = String(x?.text ?? '').trim().slice(0, 1000);
      const raw = String(x?.ref ?? x?.target ?? 'company').trim();
      if (!text) fail(t('err.proposals'));
      // an article "to nowhere" may still come with conclusions labelled none: they are not incorporated anywhere
      if (['none', 'ninguna', 'ninguna parte', 'ninguno', 'nowhere'].includes(raw.toLowerCase())) return null;
      let target = 'company', ref = null;
      if (x?.target === 'office' || x?.target === 'project') { target = x.target; ref = raw; }
      else if (raw && !['company', 'empresa', 'standards', 'estandares', 'estándares'].includes(raw.toLowerCase())) {
        const dir = raw.replace(/^~(?=$|\/)/, os.homedir());
        if (path.isAbsolute(dir)) { target = 'project'; ref = realDir(dir); }
        else { target = 'office'; ref = (this.findOffice(raw) || fail(t('err.unknownOffice', { office: raw }))).id; }
      }
      if (target === 'office' && !this.getOffice(ref)) fail(t('err.unknownOffice', { office: ref }));
      const was = before.find((b) => b.target === target && b.ref === ref && b.text === text);
      return { target, ref, text, applied: was?.applied || null };
    }).filter(Boolean);
    return { proposals };
  }

  /**
   * Incorporates a paper's proposals (all, or the ones in `only`, by their index) into the instructions:
   * the company's standards, a department's or a project's. A text already there is not added twice.
   * Returns { ok, entry, results: [{ index, target, ref, ok, action: 'added' | 'there' | reason }] }.
   */
  incorporatePaper(id, { only = null } = {}) {
    const e = this.getKnowledge(id);
    if (!e) return { ok: false, status: 404, error: t('err.unknownKnowledge') };
    if (e.kind !== 'paper' && e.kind !== 'article') return { ok: false, error: t('err.notPaper') };
    const proposals = (e.config?.proposals || []).map((p) => ({ ...p }));
    const pick = Array.isArray(only) ? new Set(only.map(Number)) : null;
    const results = [];
    const append = (cur, text) => (cur.includes(text) ? null : `${cur.trim()}${cur.trim() ? '\n' : ''}${text}`);
    proposals.forEach((p, index) => {
      if (pick && !pick.has(index)) return;
      // what would stop the office from seeing the work is never incorporated (public/purpose.js)
      if (silencesOffice(p.text)) { results.push({ index, target: p.target, ref: p.ref, ok: false, action: 'purpose' }); return; }
      const cur = p.target === 'company' ? this.getPrefs().standards || '' : p.target === 'office' ? this.getOffice(p.ref)?.instructions ?? null : this.getProjectInstructions(p.ref);
      if (cur === null) { results.push({ index, target: p.target, ref: p.ref, ok: false, action: 'gone' }); return; }
      const next = append(cur, p.text);
      if (next !== null && next.length > INSTRUCTIONS_MAX) { results.push({ index, target: p.target, ref: p.ref, ok: false, action: 'full' }); return; }
      if (next !== null) {
        const out = p.target === 'company' ? this.setPrefs({ standards: next }) : p.target === 'office' ? this.updateOffice(p.ref, { instructions: next }) : this.setProjectInstructions(p.ref, next);
        if (out && out.ok === false) { results.push({ index, target: p.target, ref: p.ref, ok: false, action: 'error', error: out.error }); return; }
      }
      p.applied = p.applied || Date.now();
      results.push({ index, target: p.target, ref: p.ref, ok: true, action: next === null ? 'there' : 'added' });
    });
    this.db.prepare('UPDATE knowledge SET config = ?, updated_at = ? WHERE id = ?').run(JSON.stringify({ ...(e.config || {}), proposals }), Date.now(), e.id);
    return { ok: results.some((r) => r.ok), entry: this.getKnowledge(e.id), results, ...(results.some((r) => r.ok) ? {} : { error: t('err.incorporateFailed') }) };
  }

  /** Saves a new entry. With the name of a skill or connector that already exists, it updates that one. */
  createKnowledge(input = {}) {
    return this.#write(() => {
      const kind = String(input.kind || 'note');
      const named = NAMED.has(kind) && slug(input.name ?? input.title ?? '', '');
      const same = named && this.db.prepare('SELECT id FROM knowledge WHERE kind = ? AND name = ?').get(kind, named);
      if (same) return this.updateKnowledge(same.id, input);
      if (this.db.prepare('SELECT count(*) AS n FROM knowledge').get().n >= KNOWLEDGE_MAX) fail(t('err.knowledgeMax', { n: KNOWLEDGE_MAX }));
      const e = this.#cleanKnowledge(input);
      const now = Date.now();
      const id = `k${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      this.db.prepare('INSERT INTO knowledge (id, kind, name, title, body, tags, office_id, source, config, project, origin, valid_until, uses, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)')
        .run(id, e.kind, e.name, e.title, e.body, JSON.stringify(e.tags), e.office, e.source, e.config && JSON.stringify(e.config), e.project, e.origin, e.validUntil, now, now);
      this.#index(id);
      return { ok: true, entry: this.getKnowledge(id), created: true };
    });
  }

  updateKnowledge(id, patch = {}) {
    return this.#write(() => {
      const current = this.getKnowledge(id);
      if (!current) return { ok: false, error: t('err.unknownKnowledge'), status: 404 };
      const e = this.#cleanKnowledge(patch, current);
      this.db.prepare('UPDATE knowledge SET kind = ?, name = ?, title = ?, body = ?, tags = ?, office_id = ?, source = ?, config = ?, project = ?, origin = ?, valid_until = ?, updated_at = ? WHERE id = ?')
        .run(e.kind, e.name, e.title, e.body, JSON.stringify(e.tags), e.office, e.source, e.config && JSON.stringify(e.config), e.project, e.origin, e.validUntil, Date.now(), current.id);
      if (e.title !== current.title || e.body !== current.body) this.#index(current.id);
      return { ok: true, entry: this.getKnowledge(current.id), created: false };
    });
  }

  deleteKnowledge(id) {
    this.#unindex(String(id));
    const r = this.db.prepare('DELETE FROM knowledge WHERE id = ?').run(String(id));
    return r.changes ? { ok: true } : { ok: false, error: t('err.unknownKnowledge'), status: 404 };
  }

  getKnowledge(id) { return this.#knowledge(this.db.prepare('SELECT * FROM knowledge WHERE id = ?').get(String(id))); }
  /** The entry that came from this URL or file (a video's transcript, a page), or null. */
  findKnowledgeByOrigin(origin) { return this.#knowledge(this.db.prepare('SELECT * FROM knowledge WHERE origin = ? ORDER BY updated_at DESC LIMIT 1').get(String(origin))); }


  /** A skill or connector by its name. */
  findKnowledge(kind, name) { return this.#knowledge(this.db.prepare('SELECT * FROM knowledge WHERE kind = ? AND name = ?').get(String(kind), slug(String(name), ''))); }
  /** An agent read it: one more use. */
  touchKnowledge(id) { this.db.prepare('UPDATE knowledge SET uses = uses + 1 WHERE id = ?').run(String(id)); }

  /**
   * The archive's entries, the newest first; with `q`, the ones that match it best (every word
   * counts: in the title and the name it counts more than in the tags, and in the tags more than in
   * the body). `office`: that office's plus the whole company's.
   */
  listKnowledge({ kind, q, office, limit = 50 } = {}) {
    const n = Math.min(500, Math.max(1, Number(limit) || 50));
    let rows = kind ? this.db.prepare('SELECT * FROM knowledge WHERE kind = ? ORDER BY updated_at DESC').all(String(kind)) : this.db.prepare('SELECT * FROM knowledge ORDER BY updated_at DESC').all();
    if (office) rows = rows.filter((r) => !r.office_id || r.office_id === office);
    const words = fold(q).split(/[^a-z0-9]+/).filter((w) => w.length > 1);
    if (!words.length) return rows.slice(0, n).map((r) => this.#knowledge(r));
    const scored = [];
    for (const r of rows) {
      const head = fold(`${r.title} ${r.name || ''}`), tags = fold(r.tags || ''), body = fold(r.body);
      let score = 0, hits = 0;
      for (const w of words) {
        const s = (head.includes(w) ? 6 : 0) + (tags.includes(w) ? 3 : 0) + (body.includes(w) ? 1 : 0);
        if (s) hits++;
        score += s;
      }
      if (hits) scored.push([score * (hits / words.length), r]);
    }
    return scored.sort((a, b) => b[0] - a[0] || b[1].updated_at - a[1].updated_at).slice(0, n).map(([, r]) => this.#knowledge(r));
  }


  // ---------------------------------------------------------------- the activity log (server/activity.js)

  /** The day a moment falls on, in the company's time zone (YYYY-MM-DD). */
  #day(at) {
    const tz = this.getPrefs().timezone;
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at)); } catch { return new Date(at).toISOString().slice(0, 10); }
  }

  /**
   * Counts one activity (while prefs.activity.record is on): one row a day per kind, what and department, whose
   * `n` grows (and its time, its failures and its units). Returns true if it was counted.
   */
  addActivity({ kind, what, office = null, ms = 0, fail = false, units = 0, at = Date.now() } = {}) {
    if (!ACTIVITY_KINDS.includes(kind) || !what) return false;
    if (!this.getPrefs().activity.record) return false;
    const w = String(what).slice(0, 120);
    this.db.prepare(`INSERT INTO activity (day, kind, what, office_id, n, ms, fails, units, last_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
      ON CONFLICT (day, kind, what, IFNULL(office_id, '')) DO UPDATE SET n = n + 1, ms = ms + excluded.ms, fails = fails + excluded.fails, units = units + excluded.units, last_at = excluded.last_at`)
      .run(this.#day(at), kind, w, office ? String(office) : null, Math.max(0, Math.round(Number(ms) || 0)), fail ? 1 : 0, Math.max(0, Math.round(Number(units) || 0)), at);
    return true;
  }

  /** The activity since a day (YYYY-MM-DD, inclusive): its rows, newest first. */
  listActivity({ since = '0000-00-00', kind = null } = {}) {
    const rows = this.db.prepare(`SELECT * FROM activity WHERE day >= ? ${kind ? 'AND kind = ?' : ''} ORDER BY day DESC, n DESC`).all(...[since, ...(kind ? [kind] : [])]);
    return rows.map((r) => ({ day: r.day, kind: r.kind, what: r.what, office: r.office_id, n: r.n, ms: r.ms, fails: r.fails, units: r.units, lastAt: r.last_at }));
  }

  /** Forgets the activity older than `keep` days (prefs.activity.keep). Returns how many rows went. */
  pruneActivity(keep = this.getPrefs().activity.keep, now = Date.now()) {
    return Number(this.db.prepare('DELETE FROM activity WHERE day < ?').run(this.#day(now - keep * 86400_000)).changes);
  }

  // ---------------------------------------------------------------- the archive as a RAG (server/rag.js)

  #unindex(id) {
    for (const c of this.db.prepare('SELECT id FROM knowledge_chunks WHERE entry_id = ?').all(id)) this.db.prepare('DELETE FROM knowledge_fts WHERE chunk_id = ?').run(c.id);
    this.db.prepare('DELETE FROM knowledge_chunks WHERE entry_id = ?').run(id);
  }
  /** Cuts an entry's readable text into chunks and indexes them (their embeddings come later, if any). */
  #index(id) {
    const r = this.db.prepare('SELECT id, kind, title, body FROM knowledge WHERE id = ?').get(String(id));
    this.#unindex(String(id));
    if (!r) return 0;
    const pieces = chunkText(r.body, r.title);
    pieces.forEach((c, ord) => {
      const { lastInsertRowid } = this.db.prepare('INSERT INTO knowledge_chunks (entry_id, ord, heading, text) VALUES (?, ?, ?, ?)').run(r.id, ord, c.heading, c.text);
      this.db.prepare('INSERT INTO knowledge_fts (chunk_id, title, heading, text) VALUES (?, ?, ?, ?)').run(Number(lastInsertRowid), r.title, c.heading, c.text);
    });
    return pieces.length;
  }
  /** Indexes every entry again (onlyIfEmpty: only when there are entries and no chunks, after the migration). */
  indexAll({ onlyIfEmpty = false } = {}) {
    if (onlyIfEmpty && (this.db.prepare('SELECT count(*) AS n FROM knowledge_chunks').get().n || !this.db.prepare('SELECT count(*) AS n FROM knowledge').get().n)) return 0;
    let n = 0;
    for (const r of this.db.prepare('SELECT id FROM knowledge').all()) n += this.#index(r.id);
    return n;
  }
  /** An entry's chunks, as they are indexed (to read them, and how many are embedded). */
  chunksOf(id) {
    return this.db.prepare('SELECT id, ord, heading, text, model, embedding IS NOT NULL AS embedded FROM knowledge_chunks WHERE entry_id = ? ORDER BY ord').all(String(id)).map((c) => ({ id: c.id, ord: c.ord, heading: c.heading, text: c.text, embedded: !!c.embedded, model: c.model || null }));
  }

  /**
   * The chunks that match a search (FTS5's bm25: lower is better), with their entry, in that scope:
   * the company's, the department's (office) and the project's (a folder that contains `project`),
   * still valid. { chunk, entry, rank }.
   */
  searchChunks(match, { office = null, project = null, kinds = null, limit = 20 } = {}) {
    if (!match) return [];
    let rows;
    try {
      rows = this.db.prepare(`SELECT f.chunk_id AS cid, bm25(knowledge_fts, 0, 4, 2, 1) AS rank FROM knowledge_fts f WHERE knowledge_fts MATCH ? ORDER BY rank LIMIT ?`).all(match, Math.max(limit * 4, 40));
    } catch { return []; }
    return this.#inScope(rows.map((r) => ({ cid: r.cid, rank: r.rank })), { office, project, kinds }).slice(0, limit);
  }
  #inScope(hits, { office, project, kinds }) {
    const out = [];
    const now = Date.now();
    const entries = new Map();
    for (const h of hits) {
      const c = this.db.prepare('SELECT id, entry_id, ord, heading, text FROM knowledge_chunks WHERE id = ?').get(h.cid);
      if (!c) continue;
      if (!entries.has(c.entry_id)) entries.set(c.entry_id, this.getKnowledge(c.entry_id));
      const e = entries.get(c.entry_id);
      if (!e || (kinds && !kinds.includes(e.kind)) || e.kind === 'connector') continue;
      if (e.validUntil && e.validUntil < now) continue;
      if (e.office && e.office !== office) continue; // another department's (or a department's, and the search has none)
      if (e.project && (!project || !insideDir(project, e.project))) continue;
      out.push({ chunk: { id: c.id, ord: c.ord, heading: c.heading, text: c.text }, entry: e, rank: h.rank, ...(h.score !== undefined ? { score: h.score } : {}) });
    }
    return out;
  }
  /** The embedded chunks in that scope, for the semantic search: { chunk, entry, vector }. */
  vectorsInScope(model, { office = null, project = null } = {}) {
    const rows = this.db.prepare('SELECT id, embedding FROM knowledge_chunks WHERE model = ? AND embedding IS NOT NULL').all(String(model));
    const vectors = new Map(rows.map((r) => [r.id, new Float32Array(r.embedding.buffer, r.embedding.byteOffset, r.embedding.byteLength / 4)]));
    return this.#inScope(rows.map((r) => ({ cid: r.id, rank: 0 })), { office, project }).map((h) => ({ ...h, vector: vectors.get(h.chunk.id) }));
  }
  /** Chunks still without an embedding of that model (to embed them in the background). */
  pendingChunks(model, limit = 32) {
    return this.db.prepare('SELECT c.id, c.heading, c.text, k.title FROM knowledge_chunks c JOIN knowledge k ON k.id = c.entry_id WHERE c.embedding IS NULL OR c.model IS NOT ? LIMIT ?').all(String(model), limit);
  }
  setEmbedding(chunkId, vector, model) {
    const v = vector instanceof Float32Array ? vector : Float32Array.from(vector);
    this.db.prepare('UPDATE knowledge_chunks SET embedding = ?, model = ? WHERE id = ?').run(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), String(model), Number(chunkId));
  }
  /** How the archive is indexed: chunks, and how many embedded with that model. */
  indexStatus(model = null) {
    const chunks = this.db.prepare('SELECT count(*) AS n FROM knowledge_chunks').get().n;
    const embedded = model ? this.db.prepare('SELECT count(*) AS n FROM knowledge_chunks WHERE model = ? AND embedding IS NOT NULL').get(String(model)).n : 0;
    return { chunks, embedded, model };
  }

  /** What an agent searched in the archive and did not find: the same question asked again adds up. */
  recordGap({ query, office = null, project = null, source = null } = {}) {
    const q = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 300);
    const key = fold(q).replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key) return null;
    const now = Date.now();
    const same = this.db.prepare('SELECT id FROM knowledge_gaps WHERE key = ? AND resolved = 0 AND office_id IS ?').get(key, office);
    if (same) this.db.prepare('UPDATE knowledge_gaps SET count = count + 1, last_at = ?, source = COALESCE(?, source) WHERE id = ?').run(now, source, same.id);
    else this.db.prepare('INSERT INTO knowledge_gaps (query, key, office_id, project, source, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(q, key, office, project, source, now, now);
    return same?.id ?? null;
  }
  listGaps({ office = null, limit = 50 } = {}) {
    return this.db.prepare('SELECT * FROM knowledge_gaps WHERE resolved = 0 ORDER BY count DESC, last_at DESC LIMIT ?').all(limit)
      .filter((g) => !office || !g.office_id || g.office_id === office)
      .map((g) => ({ id: g.id, query: g.query, office: g.office_id || null, project: g.project || null, source: g.source || null, count: g.count, firstAt: g.first_at, lastAt: g.last_at }));
  }
  resolveGap(id) {
    const r = this.db.prepare('UPDATE knowledge_gaps SET resolved = 1 WHERE id = ?').run(Number(id));
    return r.changes ? { ok: true } : { ok: false, status: 404, error: t('err.unknownGap') };
  }

  /** How many entries of each kind the archive keeps. */
  knowledgeCounts() {
    const out = Object.fromEntries(KNOWLEDGE_KINDS.map((k) => [k, 0]));
    for (const r of this.db.prepare('SELECT kind, count(*) AS n FROM knowledge GROUP BY kind').all()) out[r.kind] = r.n;
    return out;
  }

  // ---------------------------------------------------------------- the work log (server/conclusions.js)

  /** A finished task's conclusion (server/conclusions.js): what was asked, how it ended, what was learned. */
  saveWorkLog({ id, office = MAIN_OFFICE, project = null, agent = '', task = '', status = 'done', detail = '', learnings = [], source = 'task', cause = '' } = {}) {
    const text = String(task ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000);
    if (!text) return { ok: false, error: t('err.taskEmpty') };
    const now = Date.now();
    this.db.prepare('INSERT INTO work_log (id, office_id, project, agent, task, status, detail, learnings, source, cause, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(String(id), String(office || MAIN_OFFICE), project ? String(project) : null, String(agent || '').slice(0, 30), text,
        ['done', 'failed', 'cancelled'].includes(status) ? status : 'done', String(detail ?? '').slice(0, 2000),
        JSON.stringify(Array.isArray(learnings) ? learnings.slice(0, 40).map((l) => String(l).slice(0, 300)) : []), source === 'pipeline' ? 'pipeline' : 'task', status === 'failed' ? String(cause || '').slice(0, 20) : '', now);
    if (Math.random() < 0.02) this.db.prepare('DELETE FROM work_log WHERE id NOT IN (SELECT id FROM work_log ORDER BY created_at DESC LIMIT ?)').run(WORK_LOG_KEEP);
    return { ok: true };
  }

  #workLog(r) {
    return { id: r.id, office: r.office_id || MAIN_OFFICE, project: r.project || null, agent: r.agent || '', task: r.task, status: r.status, detail: r.detail || '', cause: r.cause || '', learnings: json(r.learnings, []), source: r.source || 'task', at: r.created_at,
      summary: t(r.status === 'failed' ? 'conclusion.failed' : r.status === 'cancelled' ? 'conclusion.cancelled' : 'conclusion.done', { task: r.task.slice(0, 80) }) };
  }

  /** The conclusions, the newest first; `office`: that office's; `since`: only from that time. */
  listWorkLog({ office = null, since = null, limit = 50 } = {}) {
    const n = Math.min(500, Math.max(1, Number(limit) || 50));
    let rows = this.db.prepare('SELECT * FROM work_log ORDER BY created_at DESC LIMIT ?').all(n * 4);
    if (office) rows = rows.filter((r) => !r.office_id || r.office_id === office);
    if (since) rows = rows.filter((r) => r.created_at >= Number(since));
    return rows.slice(0, n).map((r) => this.#workLog(r));
  }

  deleteWorkLog(id) {
    const r = this.db.prepare('DELETE FROM work_log WHERE id = ?').run(String(id));
    return r.changes ? { ok: true } : { ok: false, status: 404, error: t('err.unknownWork') };
  }

  /** How many conclusions were made since a time (nothing else reads them). */
  workLogCount(since = 0) {
    return this.db.prepare('SELECT count(*) AS n FROM work_log WHERE created_at >= ?').get(Number(since)).n;
  }

  // ---------------------------------------------------------------- knowledge suggestions (server/curation.js)

  #suggestion(r) {
    return r ? { id: r.id, fingerprint: r.fingerprint, kind: r.kind, title: r.title, body: r.body || '', target: r.target || 'company', rationale: r.rationale || '', status: r.status, source: r.source || 'rules', office: r.office_id || MAIN_OFFICE, createdAt: r.created_at, resolvedAt: r.resolved_at || null } : null;
  }

  /** A suggestion the loop proposes, one per fingerprint (the same idea is never two rows). */
  saveSuggestion(input = {}) {
    return this.#write(() => {
      const kind = String(input.kind || 'note');
      if (!SUGGESTION_KINDS.includes(kind)) fail(t('err.knowledgeKind', { kinds: SUGGESTION_KINDS.join(', ') }));
      const title = String(input.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!title) fail(t('err.promptEmpty'));
      const fingerprint = String(input.fingerprint ?? '').trim().slice(0, 120);
      if (!fingerprint) fail(t('err.promptEmpty'));
      const id = String(input.id || `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
      this.db.prepare('INSERT INTO suggestions (id, fingerprint, kind, title, body, target, rationale, status, source, office_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, fingerprint, kind, title, String(input.body ?? '').slice(0, BODY_MAX), String(input.target || 'company').slice(0, 300), String(input.rationale ?? '').slice(0, 600), 'pending', input.source === 'model' ? 'model' : 'rules', String(input.office || MAIN_OFFICE), Date.now());
      return { ok: true, suggestion: this.getSuggestion(id) };
    });
  }

  getSuggestion(id) { return this.#suggestion(this.db.prepare('SELECT * FROM suggestions WHERE id = ?').get(String(id))); }
  /** The suggestion that is this same idea (whatever its status): the fingerprint is its identity. */
  suggestionByFingerprint(fingerprint) { return this.#suggestion(this.db.prepare('SELECT * FROM suggestions WHERE fingerprint = ?').get(String(fingerprint))); }

  /** The suggestions, the newest first; `status` (pending | approved | discarded) or all. */
  listSuggestions({ office = null, status = null, limit = 50 } = {}) {
    const n = Math.min(500, Math.max(1, Number(limit) || 50));
    let rows = this.db.prepare('SELECT * FROM suggestions ORDER BY created_at DESC LIMIT ?').all(n * 4);
    if (office) rows = rows.filter((r) => !r.office_id || r.office_id === office);
    if (status) rows = rows.filter((r) => r.status === status);
    return rows.slice(0, n).map((r) => this.#suggestion(r));
  }

  /** Approves, discards or reopens a suggestion. Returns { ok, suggestion }. */
  setSuggestionStatus(id, status) {
    return this.#write(() => {
      const cur = this.getSuggestion(id);
      if (!cur) return { ok: false, status: 404, error: t('err.unknownSuggestion') };
      if (!['pending', 'approved', 'discarded'].includes(status)) fail(t('err.prefValue', { key: 'status' }));
      const resolvedAt = status === 'pending' ? null : Date.now();
      this.db.prepare('UPDATE suggestions SET status = ?, resolved_at = ? WHERE id = ?').run(status, resolvedAt, String(id));
      return { ok: true, suggestion: this.getSuggestion(id) };
    });
  }

  /** Whether this same idea was already discarded (never to be asked again). */
  isDismissed(fingerprint) {
    return !!this.db.prepare('SELECT id FROM suggestions WHERE fingerprint = ? AND status = ?').get(String(fingerprint), 'discarded');
  }

  /** The discarded ideas, to compare a new proposal against them (a rephrasing still matches). */
  dismissedSuggestions() {
    return this.db.prepare('SELECT id, fingerprint, kind, title FROM suggestions WHERE status = ?').all('discarded').map((r) => ({ id: r.id, fingerprint: r.fingerprint, kind: r.kind, title: r.title }));
  }

  /** Deletes a pending suggestion (a proposal you dismissed by deleting it, without a verdict). */
  deleteSuggestion(id) {
    const r = this.db.prepare('DELETE FROM suggestions WHERE id = ?').run(String(id));
    return r.changes ? { ok: true } : { ok: false, status: 404, error: t('err.unknownSuggestion') };
  }

  /** How many suggestions there are, by status. */
  suggestionCounts() {
    const out = { pending: 0, approved: 0, discarded: 0 };
    for (const r of this.db.prepare('SELECT status, count(*) AS n FROM suggestions GROUP BY status').all()) if (r.status in out) out[r.status] = r.n;
    return out;
  }

  // ---------------------------------------------------------------- migration from config.json

  /** The first time, brings over whatever was in ~/.dev-team-office/config.json (it does not delete it). */
  importLegacy(file) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return; }
    if (raw.appearance) this.setAppearance(raw.appearance);
    for (const a of Array.isArray(raw.agents) ? raw.agents : []) this.createAgent(a);
  }

  close() { this.db.close(); }
}
