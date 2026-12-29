// The plugin SDK's types: the whole contract between Dev Team Office and a plugin. A plugin uses only what is
// here; anything else it could reach (ctx.store, ctx.archive…) is the office's inside and may change.
// test/plugin-sdk.test.js checks that the host gives every port listed in PluginContext.

import type { Asker, CharacterRequest, OfficeLine, Outcome, RequestState } from '../character-sdk/talk.js';

export const SDK_VERSION: 1;

// ------------------------------------------------------------------------------------------------- plugin.json

/** A text in the office's languages, or one text for all. */
export type Localized = string | { en?: string; es?: string; [lang: string]: string | undefined };

export interface Look {
  name: string;
  sex?: 'f' | 'm';
  style?: string;
  shirt?: string;
  hair?: string;
  skin?: string;
  glasses?: boolean;
  beard?: boolean;
  personality?: string;
  title?: string;
  /** Her icon in the game (over her name, beside her in the staff list): defaults to the plugin's own `icon`. */
  icon?: string;
}

export interface Action {
  /** a-z, 0-9 and -: what the work is called (POST /v1/works { plugin, action }). */
  id: string;
  label: Localized;
  /** What its persona's agent is asked; the work's text goes after it. (Not with `own`.) */
  prompt?: Localized;
  /** true: the plugin's own code does it (the `request` hook), one step or tool of its own after another, instead of an agent. */
  own?: boolean;
  /** The kinds of work it can start from (article, image, post…). */
  takes?: string[];
  /** The kind of work it makes. */
  makes?: string;
  /** Whether you say how many (images, variants…). */
  count?: boolean;
}

export interface Manifest {
  id: string;
  /** The contract it was written for (1 if missing). An office refuses a plugin of a newer one. */
  sdk?: number;
  /** semver: the browser loads its client again when it changes. */
  version: string;
  icon?: string;
  name: Localized;
  description?: Localized;
  /** Its character: the skill it brings (skills/<skill>/SKILL.md) and how it looks. `icon` overrides the plugin's own. */
  persona?: { skill?: string; icon?: string; look: Look };
  /** The departments it works in by default (their kinds: dev, research, marketing). */
  departments?: { kinds: string[] };
  /** Words of the orders that are its work (the executive floor sends them to its department). */
  duties?: string[];
  actions?: Action[];
  /**
   * The blocks of the screen its browser part draws (its `open`), so whoever uses it can move, fold or hide them. Each one is
   * the element with `data-block="<id>"`, and `ctx.screen.dress(root)` puts them as the user wants them. Up to 12.
   */
  screen?: { blocks: { id: string; label: Localized; keep?: boolean; folded?: boolean; folds?: boolean }[] };
  /**
   * What it needs of the computer before it can be turned on. A key is only named: the user types its value on the computer,
   * the system's keychain keeps it, and `ctx.keys.get(id)` gives it. At most 3 keys, 3 programs and 5 sites.
   */
  needs?: Needs;
  /** Its own defaults, merged with the office's options for it (ctx.options). */
  options?: Record<string, unknown>;
}

export interface Needs {
  /** `help`: where the user finds it, in a sentence; `url`: the page where they get it. */
  keys?: { id: string; label: Localized; help?: Localized; url?: string; optional?: boolean }[];
  /** Programs that must be installed, by the name you would type in a terminal. */
  programs?: { id: string; label?: Localized; help?: Localized; url?: string; optional?: boolean }[];
  /** Where it connects to, for the user to know. */
  sites?: string[];
}

// ------------------------------------------------------------------------------------------------- the server part

export interface Request {
  method: string;
  /** The path under its routes: /v1/plugins/<id>/api<path>. */
  path: string;
  query: URLSearchParams;
  body(): Promise<any>;
}
export interface Response { status?: number; json: unknown }

/** One of its MCP tools (the office's MCP server offers it to every agent). */
export interface Tool {
  /** a-z, 0-9 and _ */
  name: string;
  title?: string;
  description?: string;
  inputSchema?: object;
  run(args: Record<string, unknown>, meta: { from?: string }): Promise<{ text?: string; data?: unknown }> | { text?: string; data?: unknown };
}

/** A tool its persona's agent uses (a CLI, a REST call or an MCP server): the kit tells it how. */
export interface ToolSpec {
  via: 'cli' | 'rest' | 'mcp';
  [key: string]: unknown;
}

/**
 * A work: what someone asked one of its personas, with a result that passes to the next one. The conversation about it is
 * the one of every character (character-sdk/talk.d.ts).
 */
export interface Work {
  id: string;
  plugin: string;
  persona: string;
  action: string;
  kind: string;
  status: RequestState;
  /** Who asked, the last thing it said of how it goes, and the question that waits for an answer. */
  by?: Asker | null;
  progress?: string;
  question?: { text: string; options: string[] | null } | null;
  title: string;
  text: string;
  result: string | null;
  files: string[];
  data: Record<string, unknown> | null;
  source: { work?: string; knowledge?: number } | null;
  at: number;
}

export interface Agent { id: string; path: string; harness: string; office: string | null; name?: string }
export interface Office { id: string; name: string; kind?: string }
export interface Knowledge { id: number; kind: string; title: string; body: string; tags: string[]; office?: string | null; origin?: string | null }

export interface State {
  get<T = unknown>(key: string, fallback?: T): T;
  set<T>(key: string, value: T): T;
}

/** One of its personas. Its own is as(''). */
export interface Persona {
  slug: string;
  persona(): { id: string; look: Look; title?: string } | null;
  state: State;
  agentOf(office: string | Office | null): Agent | null;
  departments(): string[];
}

/** What a data source gives (server/sources.js): the raw data, and what it is. */
export interface SourceRead {
  ok: boolean;
  error?: string;
  /** text/plain, application/json, text/csv… */
  type?: string;
  data?: unknown;
  /** Rows, when it is a table. */
  rows?: Record<string, unknown>[];
  truncated?: boolean;
}

/** A registered project: a folder and the agent CLI that works there (harness: claude-code, pi, opencode, codex). */
export interface RegisteredAgent { id: string; name: string; path: string; harness: string; office: string; exists: boolean; available: boolean; live: boolean }

export interface PluginContext {
  id: string;
  dir: string;
  manifest: Manifest;
  options: Record<string, unknown>;
  /** Its texts (plugins.<id>.<key>). */
  t(key: string, vars?: Record<string, unknown>): string;
  /** The office's texts. */
  tr(key: string, vars?: Record<string, unknown>): string;
  /** Its own key → JSON table (its own persona's settings). */
  state: State;
  /**
   * The keys of `needs.keys`: the value the user typed on the computer, or null. Ask for it each time you use it; never keep it,
   * write it or put it in a text. (What the plugin says or gives an agent goes out without it: the office takes it off.)
   */
  keys: { get(id: string): Promise<string | null>; has(id: string): boolean };
  /** Its own folder for files (null with a database in memory). */
  dataDir: string | null;
  /** SQLite: its own tables are plugin_<id>_… (purge drops them). */
  db: { exec(sql: string): void; prepare(sql: string): any };
  personas(): Array<{ slug: string; id: string; name: string; look: Look; agent: string | null; departments: string[] }>;
  /** Another persona of its own (her agent cannot be another persona's of the plugin), and removing one. */
  addPersona(o: { name: string; agent: string; look?: Partial<Look>; departments?: string[] | null; slug?: string }): { ok: boolean; persona?: { slug: string; id: string; name: string; look: Look; agent: string | null; departments: string[] }; status?: number; error?: string };
  removePersona(slug: string): { ok: boolean; status?: number; error?: string };
  as(slug?: string): Persona | null;
  persona(): { id: string; look: Look } | null;
  departments(): string[];
  agentOf(office: string | Office | null): Agent | null;
  works: {
    create(o: { action: string; text?: string; office?: string | null; source?: Work['source']; persona?: string; from?: string; count?: number }): { ok: boolean; work?: Work; error?: string };
    get(id: string): Work | null;
    list(o?: { persona?: string; kind?: string; limit?: number }): Work[];
  };
  /** The archive: what the company knows. */
  knowledge: {
    save(entry: Partial<Knowledge> & { kind: string; title: string }, opts?: { source?: string }): { ok: boolean; entry?: Knowledge; error?: string };
    get(id: number): Knowledge | null;
    list(q?: { kind?: string; office?: string; limit?: number }): Knowledge[];
    byOrigin(origin: string): Knowledge | null;
  };
  office(idOrName: string): Office | null;
  offices(): Office[];
  /** The agents: the registered projects, registering one, a prompt to one (straight to it), and the tasks the office follows. */
  agents: {
    list(): RegisteredAgent[];
    register(o: { name: string; path: string; harness: string; office?: string }): { ok: boolean; agent?: RegisteredAgent; error?: string };
    run(o: { target: string; entry?: 'prompt'; text: string; title?: string; from?: string; session?: string | null; agent?: string; model?: string }): { ok: boolean; task?: { id: string }; error?: string };
    tasks(): Array<{ id: string; status: string; title: string }>;
    /** Whether a text asks something ('ask') or asks for work ('do'); `certain: false` when neither its words nor the model could tell. */
    intent(text: string): Promise<{ intent: 'ask' | 'do'; certain: boolean }>;
    /** A project's agent answers a question: read-only, in its folder, without a task. `timeout` in seconds. */
    answer(o: { target: string; text: string; title?: string; from?: string; timeout?: number }): Promise<{ ok: boolean; answer?: string; error?: string }>;
  };
  /** The data sources you plugged into the switch: raw input for an action. */
  sources: {
    list(): Array<{ id: string; kind: string; name: string; plugged: boolean }>;
    read(id: string, query?: Record<string, unknown>): Promise<SourceRead>;
  };
  /** Its folder files changed: written again in its departments' folders. */
  resync(): unknown[];
  kit: { cleanTool(v: unknown, presets?: object): any; toolOf(...a: any[]): any; howTo(tool: ToolSpec, o?: object): string };
  /** Its clock: fn every so many minutes while the plugin is on. Returns what stops it. */
  every(minutes: number, fn: () => unknown): () => void;
  /** Tells the user something: it waits for them in the office until they see it. */
  notify(o: { title: string; items?: { text: string; link?: string }[]; urgent?: boolean; office?: string | null }): boolean;
  say(text: string, extra?: object): void;
  send(event: object): void;
  changed(): void;
  log(text: string): void;
  floor(where: string, kind: string, extra?: object): void;
  url(sub?: string): string;
}

/** What setup(ctx) returns: every hook is optional. */
/** A task to recommend: the user sees `title` and `why`; `text` is what her agent gets (after the prompt of `action`, one of her quick actions). */
export interface Idea { id: string; title: string; why?: string; text: string; action?: string; persona?: string; check?: boolean }

export interface ServerHooks {
  route?(req: Request): Promise<Response | null> | Response | null;
  tools?: Tool[];
  /** What its browser part gets (ctx.state() there) when something changes. */
  snapshot?(): unknown;
  importUrl?(url: string, opts?: object): Promise<unknown | null>;
  onKnowledge?(entry: Knowledge, created: boolean): void;
  onWork?(work: Work): void;
  /** What its tools need in a department's folder: the doc its skill reads, and the tools. */
  folder?(agent: Agent, persona: Persona | null): { doc: string; tools?: ToolSpec[] } | null;
  /** Data source drivers it brings (one of its kinds in the switch). */
  sources?: SourceDriver[];
  /** What its persona could do now, for the office's list of ideas. At once and without spending: nothing starts until the user gives one. */
  ideas?(o: { office: string }): Idea[];
  /**
   * What was asked with one of its `own` actions, or just in words (`request.action` is null). Whatever it does inside is its own business: with the office it only says
   * how it goes (`office.progress`) and ends with an outcome: { say: 'deliver' | 'ask' | 'fail', … }. After asking it is called
   * again with the same request and the answer in `request.answers`: keep nothing in memory for it.
   */
  request?(request: CharacterRequest, office: OfficeLine): Promise<Outcome> | Outcome;
  stop?(): void | Promise<void>;
}

export interface ServerPart {
  setup(ctx: PluginContext): ServerHooks | void | Promise<ServerHooks | void>;
  migrate?(ctx: PluginContext, o: { first: boolean }): void | Promise<void>;
}

// ------------------------------------------------------------------------------------------------- the browser part

export interface ClientContext {
  id: string;
  t(key: string, vars?: Record<string, unknown>): string;
  tr(key: string, vars?: Record<string, unknown>): string;
  /** Its own routes: api('/desk') → GET /v1/plugins/<id>/api/desk. */
  api(sub: string, body?: unknown, method?: string): Promise<any>;
  lib: Record<string, Function>;
  offices(): Office[];
  persona(): { id: string; look: Look } | null;
  state(): unknown;
  hhmm(ts: number): string;
  /** Why an agent (claude-code, pi…) cannot take work as it is (signed out, no credit), in words; '' when it can. */
  warning(harness: string): string;
  css(file: string): void;
  /** Its screen as its user wants it (plugin.json `screen`). An office before this one does not have it: `ctx.screen?.dress(root)`. */
  screen?: {
    /** Puts the elements with `data-block` in their place, and the button to arrange them in its head. Call it after drawing. */
    dress(root: HTMLElement, slug?: string): void;
    /** The blocks in the user's order, with their `state`; null: as they came. */
    blocks(slug?: string): { id: string; label: string; state: 'shown' | 'folded' | 'hidden' }[] | null;
  };
}

export interface ClientHooks {
  settings?(el: HTMLElement, o?: { slug?: string }): void;
  open?(o?: object): void;
  work?(el: HTMLElement, work: Work): void;
  tip?(slug?: string): string[] | null;
  onState?(state: unknown): void;
  onWork?(work: Work): void;
  onEvent?(event: object): void;
  deactivate?(): void;
}

export interface ClientPart { activate(ctx: ClientContext): ClientHooks | void | Promise<ClientHooks | void> }

// ------------------------------------------------------------------------------------------------- data sources

export interface SourceField {
  key: string;
  label: Localized;
  type?: 'text' | 'url' | 'secret' | 'number' | 'textarea' | 'select';
  options?: string[];
  placeholder?: string;
  required?: boolean;
}

/** How one kind of source is read: SQLite, HTTP, a command, an MCP server… or one a plugin brings. */
export interface SourceDriver {
  kind: string;
  label?: Localized;
  icon?: string;
  fields?: SourceField[];
  /** null when the configuration is good, or what is wrong. */
  check?(config: Record<string, unknown>): string | null;
  read(config: Record<string, unknown>, query: Record<string, unknown>, io: { env: Record<string, string | undefined>; fetch: typeof fetch; signal: AbortSignal; limit: number }): Promise<SourceRead>;
}

// ------------------------------------------------------------------------------------------------- the checks

export interface Check { ok: boolean; errors: string[]; warnings: string[] }
export function definePlugin(server: ServerPart): ServerPart;
export function defineClient(client: ClientPart): ClientPart;
export function defineSource(driver: SourceDriver): SourceDriver;
export function checkManifest(m: unknown, o?: { dir?: string | null }): Check;
export function checkServer(mod: unknown): Check;
export function checkHooks(live: unknown, known?: string[]): Check;
export function checkClient(mod: unknown): Check;
export function checkSource(driver: unknown): Check;
export function checkPlugin(dir: string): Promise<Check>;
export const SERVER_HOOKS: string[];
export const CLIENT_HOOKS: string[];
export const PLUGIN_ID: RegExp;
