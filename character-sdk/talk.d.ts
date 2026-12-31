// The types of talk.js: how any character and the office talk, whatever the character is inside.

export const TALK_VERSION: 1;

export type RequestState = 'working' | 'asking' | 'done' | 'failed' | 'cancelled';
export const STATES: readonly RequestState[];
export const OPEN_STATES: readonly RequestState[];

/** Who asks. Only the office writes it, never the one who asks. */
export interface Asker { kind: 'you' | 'character' | 'guest'; id: string; name: string }
export const ASKERS: readonly Asker['kind'][];

/** What someone sends to the office to ask a character for something (POST /v1/works). */
export interface Ask {
  /** plugin:<id>, plugin:<id>:<persona> or crew:<id> */
  character: string;
  /** One of their actions, if they have several. */
  action?: string | null;
  text?: string | null;
  source?: { work: string } | { knowledge: string } | null;
  count?: number | null;
  office?: string | null;
  /** A work of the same character this one goes on from («make it shorter»): they get what they delivered then. */
  after?: string | null;
}

/** What the character gets. Called again after a question, it is the same one with one answer more. */
export interface CharacterRequest {
  v: 1;
  id: string;
  character: string;
  action: string | null;
  text: string;
  /** What it starts from, whole. */
  source: { kind: string; title: string; text: string; files: string[] } | null;
  by: Asker;
  answers: { question: string; answer: string }[];
  /** What the person said of what this character delivered before, the last thing first. Never there for somebody else's request. */
  taste?: string[];
  office: string | null;
  at: number;
}

/** A character made because the person asked for one. They only work when asked, and get no connection nor data of the person's. */
export interface Newcomer {
  name: string; does: string;
  /** How they do what they are asked and what they deliver, told to them. */
  job: string;
  description?: string | null; action?: string | null; icon?: string | null; sex?: 'f' | 'm' | null;
  /** The archive entry with all they know: they read it before they start. */
  knowledge?: string | null;
}

export type Message =
  | { say: 'progress'; text: string }
  /** One question at a time. The turn ends here: the answer comes in a new one. */
  | { say: 'ask'; text: string; options?: string[] | null }
  | { say: 'deliver'; title?: string | null; text?: string | null; files?: string[] | null; data?: Record<string, unknown> | null;
      /** Up to 3 things the person may want to ask you next, as they would say them. Without them, the office offers its usual ones. */
      next?: string[] | null;
      /** Somebody new, only when the person asked for a character: they join the office with this delivery. */
      character?: Newcomer | null }
  | { say: 'fail'; text: string };
/** How a turn ends. */
export type Outcome = Exclude<Message, { say: 'progress' }>;

/** What a routine is lent while it works. */
export interface OfficeLine {
  /** How it is going, in words. It also says that it is still there: after 12 minutes of silence it is given up. */
  progress(text: string): void;
  /** Aborted when the request is cancelled or given up. */
  signal: AbortSignal;
}

export const TALK: Readonly<Record<'request' | 'progress' | 'said' | 'ask' | 'options' | 'option' | 'asks' | 'answer' | 'title' | 'text' | 'files' | 'data' | 'reason' | 'open' | 'silentMs', number>>;
export const MESSAGES: Readonly<Record<Message['say'], Record<string, [ok: (v: unknown) => boolean, what: string]>>>;
export const CHARACTER_REF: RegExp;
export function checkMessage(m: unknown): { ok: boolean; errors: string[] };
export function checkRequest(r: unknown): { ok: boolean; errors: string[] };
export interface Talk { v: 1; by: Asker; said: { at: number; text: string }[]; question: { text: string; options: string[] | null; at: number } | null; answers: { question: string; answer: string; at: number }[] }
export function newTalk(by: Asker): Talk;
