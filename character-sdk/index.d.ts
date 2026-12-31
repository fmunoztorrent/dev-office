// The character SDK's types: the whole contract between Dev Team Office and a character. A character is a recipe
// (data, no code) that the office's kernel runs; what is not here, a character cannot do.

export * from './talk.js';

export const SDK_VERSION: 1;
export const CHARACTER_ID: RegExp;

/** A text in the office's languages, or one text for all. */
export type Localized = string | { en?: string; es?: string; [lang: string]: string | undefined };

export type OfficeEvent = 'service.up' | 'service.down' | 'task.done' | 'task.failed' | 'agent.waiting' | 'archive.new';
/** Something the user's agents already have: a connection (MCP) or a skill. Up to 6 in a step, and each one is a permission. */
export type AgentUse = `mcp:${string}` | `skill:${string}`;
export type OfficeView = 'tasks' | 'waiting' | 'services' | 'proposals' | 'agents';

export type Act = 'come' | 'visit' | 'board' | 'coffee' | 'cheer';

/** Whatever a source, the office or an event gives: an object with fields. */
export type Item = Record<string, unknown>;

export type Wake =
  /** Minutes: 1 to 1440. */
  | { every: number }
  /** In the time zone of their office. days: 1 (Monday) to 7. */
  | { at: string; days?: number[] }
  | { on: OfficeEvent }
  /** Someone asks them something in words: one item, { text, source? }. */
  | { on: 'request' }
  /** The user is about to send something straight to an agent. Alone, and only with the `advise` step. */
  | { on: 'prompt' };

type Value = string | number | boolean | null;
export type Rule = { field: string } & (
  | { is: Value } | { not: Value } | { has: string } | { in: Value[] } | { over: number } | { under: number } | { exists: boolean }
  /** Hours back, or ahead, from now. */
  | { since: number } | { within: number });

export type Step =
  | { do: 'read'; source: string; query?: object; items?: string }
  | { do: 'office'; what: OfficeView }
  | { do: 'search'; query: string; limit?: number }
  | { do: 'new'; key: string | string[]; first?: 'quiet' | 'all' }
  | { do: 'keep'; where: Rule[]; any?: boolean }
  | { do: 'first'; count: number; by?: string; desc?: boolean }
  | { do: 'think'; ask: string }
  | { do: 'notify'; title: Localized; line?: Localized; link?: string; urgent?: boolean }
  | { do: 'say'; title: Localized }
  /** On the scene: the game moves them, and every graphics engine draws it. */
  | { do: 'act'; what: Act; to?: 'manager' | 'backend' | 'frontend' | 'qa'; title?: Localized }
  | { do: 'save'; title: Localized; line?: Localized; kind?: 'note' | 'decision' | 'doc' }
  | { do: 'propose'; title: Localized; line?: Localized }
  /** One sentence before a prompt goes, only if it is worth it. The only step of whoever wakes with 'prompt'. */
  /** `about`: the one subject they know about. Of several, the one whose subject it is speaks; without it, of the rest. */
  | { do: 'advise'; ask: string; about?: string }
  /** One of the user's agents does it with its own tools and talks with the office by talk.d.ts. Last, and only if every wake is a request. */
  | { do: 'agent'; ask: string; uses?: AgentUse[] };

/** How they look: the game draws them from the recipe, so these limits are what keeps every character simple. */
export const INTERFACE: Readonly<{ action: number; asks: number; inputs: number; label: number }>;
/** What someone gets from a character: the result of what they asked, a notice, work to accept, an entry in the archive, something on the scene, advice before you send something. */
export type Gives = 'result' | 'notice' | 'work' | 'note' | 'scene' | 'advice';
export const GIVES: readonly Gives[];

/** What whoever hires them answers: "$id" alone in a value takes the answer, "{$id}" puts it inside a text. */
/** Without a `value` it is asked in sight (3 at most); with one, it is folded away, for whoever wants to change it. */
export interface Input { id: string; type: 'source' | 'text' | 'number'; label: Localized; value?: string | number }

export interface Character {
  sdk?: 1;
  id: string;
  version?: string;
  icon?: string;
  name: Localized;
  description?: Localized;
  /** Their main button: what you ask them, starting with a verb (28 characters). Only if they wake with a request, or does[0] brings something by itself. */
  action?: Localized;
  look: { name: string; sex?: 'f' | 'm'; style?: string; shirt?: string; hair?: string; skin?: string; glasses?: boolean; beard?: boolean };
  inputs?: Input[];
  wakes: Wake[];
  does: Step[];
  /** How many times a day at most it asks the model (24 by default). */
  thinks?: number;
}

/** 'source:<id>' | 'office' | 'archive:read' | 'archive:write' | 'think' | 'notify' | 'propose' | 'advise' | 'agent' | 'use:<AgentUse>' */
export type Need = string;

export interface Verb { does: string; needs?(step: object): Need | null; writes?: boolean; gives?: Gives; args: Record<string, [required: boolean, ok: (v: unknown) => boolean, what: string]> }
export const VERBS: Readonly<Record<Step['do'], Verb>>;
export const EVENTS: readonly OfficeEvent[];
export const REQUEST: 'request';
export const PROMPT: 'prompt';
export const VIEWS: readonly OfficeView[];
export const ACTS: readonly Act[];
export const PEOPLE: readonly string[];

export function checkCharacter(c: unknown): { ok: boolean; errors: string[] };
export function needsOf(c: Character): Need[];
export function givesOf(c: Character): Gives[];
/** They have something to do when you ask, not only when something happens. */
export function onRequest(c: Character): boolean;
/** They are asked in words: they wake with a request. */
export function inWords(c: Character): boolean;
/** They advise the user before a prompt goes. */
export function advises(c: Character): boolean;
export function fillInputs(c: Character, answers?: Record<string, unknown>): { recipe: Character; missing: string[] };
export function fieldOf(item: unknown, name: string): unknown;
export function fill(text: string, data: Item): string;
/** What is wrong with one rule of `where`, or null. */
export function checkRule(rule: unknown): { at: string; what: string } | null;
export function passes(item: Item, rules: { where: Rule[]; any?: boolean }, now?: number): boolean;
export function itemsOf(read: { data?: unknown; rows?: Item[] }, path?: string): Item[];
export function shapeOf(item: Item, max?: number): Record<string, string>;
export function sdkText(): string;
