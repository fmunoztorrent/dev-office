// The database's shape, step by step: MIGRATIONS (positional: a new one always goes last, written with IF NOT EXISTS),
// running the ones a database lacks, and what it still misses of what this code needs.
import { DatabaseSync } from 'node:sqlite';

const SQLITE_BUSY = 5;

// Each migration takes the database from version i to i+1 (PRAGMA user_version).
export const MIGRATIONS = [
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
  },  // 25 → 26: the characters the kernel runs (server/kernel.js) and what they have to tell you
  `CREATE TABLE IF NOT EXISTS crew (
     id         TEXT PRIMARY KEY,
     data       TEXT NOT NULL,                 -- JSON: the recipe (null: the office's own), what you allowed, its memory
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS alerts (
     id         TEXT PRIMARY KEY,
     data       TEXT NOT NULL,                 -- JSON: who, what, its items; the row goes when you have seen it
     created_at INTEGER NOT NULL
   );`,
  // 26 → 27: what a character and the office say about a work (character-sdk/talk.js, server/works.js): who asked, how it
  // is going, its question and your answers. `plugin` may also be another kind of character: crew:<id>
  (db) => {
    if (!db.prepare('PRAGMA table_info(works)').all().some((c) => c.name === 'talk')) db.exec('ALTER TABLE works ADD COLUMN talk TEXT');
  },
  // 27 → 28: the characters with code that are still being made (server/workshop.js), and which keys each plugin has
  // (server/keys.js: only their names and where they are kept, never a value)
  `CREATE TABLE IF NOT EXISTS drafts (
     id         TEXT PRIMARY KEY,
     data       TEXT NOT NULL,                 -- JSON: the plan, how it goes, its task, what was wrong
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS plugin_keys (
     plugin     TEXT NOT NULL,
     key        TEXT NOT NULL,
     place      TEXT NOT NULL,                 -- keychain | file | memory
     updated_at INTEGER NOT NULL,
     PRIMARY KEY (plugin, key)
   );`,
  // 28 → 29: what the domain keeps (server/domain, by its repositories: Store.records): the organizations, the guests'
  // invitations (their key's hash, never the key) and what they ask for. A new kind of thing needs no new table
  `CREATE TABLE IF NOT EXISTS records (
     kind       TEXT NOT NULL,                 -- 'org' | 'invite' | 'guest-ask' | …
     id         TEXT NOT NULL,
     seq        INTEGER NOT NULL,              -- the order they came in
     data       TEXT NOT NULL,                 -- JSON: the whole record
     updated_at INTEGER NOT NULL,
     PRIMARY KEY (kind, id)
   );`,
];
/** Runs one migration: its SQL, or what its function does. */
const migrate = (db, m) => (typeof m === 'function' ? m(db) : db.exec(m));

let shape = null;
/** The tables (and their columns) this code needs: what MIGRATIONS make of an empty database. Built once. */
function schemaShape() {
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
function schemaGaps(db) {
  const gaps = [];
  for (const [table, cols] of schemaShape()) {
    const have = new Set(db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => c.name));
    if (!have.size) { gaps.push(table); continue; }
    for (const c of cols) if (!have.has(c)) gaps.push(`${table}.${c}`);
  }
  return gaps;
}

/** Brings a database up to date, one transaction per migration → { version: the one it had, gaps: what it still lacks }. */
export function migrateDb(db) {
  const version = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try { migrate(db, MIGRATIONS[v]); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
  }
  return { version, gaps: schemaGaps(db) };
}

/** The version a database says it has, without touching it. */
export function dbVersion(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare('PRAGMA user_version').get().user_version; } finally { db.close(); }
}

/**
 * Brings a database that is behind up to date, only if nobody else has it open: an office that is open keeps the code it
 * started with, and its data must not change under it. SQLite says who is there: in WAL every connection holds a shared lock
 * while it is open, so an exclusive one is only given to whoever is alone (an office of any version counts).
 * @returns {boolean} false when somebody has it open (nothing was changed)
 */
export function upgradeAlone(file) {
  if (dbVersion(file) >= MIGRATIONS.length) return true;
  const db = new DatabaseSync(file);
  try {
    // (a moment's wait: another command that is just reading it is not an office)
    db.exec('PRAGMA busy_timeout = 1000; PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT');
    migrateDb(db);
    return true;
  } catch (err) {
    if (err.errcode === SQLITE_BUSY) return false;
    throw err;
  } finally { db.close(); }
}
