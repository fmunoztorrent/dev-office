// The types of an app of the office (character-sdk/app.js): something you open that is not someone. Plain data: it has
// no code, and the game draws it.

import type { Localized, Rule } from './index.js';

export interface AppAsk {
  /** Letters and digits: {id} in a step is its answer. */
  id: string;
  type: 'text' | 'long' | 'number' | 'date' | 'choice';
  label: Localized;
  /** An example of an answer. */
  hint?: Localized;
  /** The answers of a choice, 2 to 12. */
  options?: string[];
  /** What most people would answer: it stays folded. */
  value?: string | number;
  optional?: boolean;
}

/** What any step may have: it only goes if the rule about one answer holds. */
interface When { when?: Rule }

export type AppStep = When & (
  | { do: 'ask'; to: string; can?: string; text?: Localized; count?: number | string }
  | { do: 'write'; ask: Localized }
  | { do: 'read'; source: string; query?: Record<string, unknown>; items?: string }
  | { do: 'office'; what: 'tasks' | 'waiting' | 'services' | 'proposals' | 'agents' }
  | { do: 'search'; query: string; limit?: number | string }
  | { do: 'keep'; where: Rule[]; any?: boolean }
  | { do: 'first'; count: number | string; by?: string; desc?: boolean }
  | { do: 'check'; text: Localized }
  | { do: 'save'; title: Localized; kind?: 'note' | 'decision' | 'doc' }
  | { do: 'team'; text: Localized });

export interface AppField { id: string; label: Localized; type?: 'text' | 'number' | 'date' | 'link' }

/** The format of the result. */
export type AppGives = { as: 'text'; like?: string } | { as: 'list' | 'table'; fields: AppField[]; like?: string };

export interface App {
  sdk?: 1; id: string; version?: string; icon?: string;
  name: Localized; description?: Localized;
  /** Its button, starting with a verb. */
  action: Localized;
  asks?: AppAsk[]; does: AppStep[]; gives?: AppGives;
}

export const APP: Readonly<Record<'steps' | 'asks' | 'text' | 'options' | 'option' | 'answer' | 'fields' | 'like' | 'rows' | 'cell', number>>;
export const APP_VERBS: Readonly<Record<AppStep['do'], { does: string; needs(step: AppStep): string | null; args: object; leaves?: 'items' | 'text'; again?: boolean }>>;
export const ASK_TYPES: readonly AppAsk['type'][];
export const FORMATS: readonly AppGives['as'][];
export const FIELD_TYPES: readonly string[];

export function checkApp(app: unknown): { ok: boolean; errors: string[] };
export function appNeeds(app: App): string[];
export function answerOf(ask: AppAsk, value: unknown): string | number | undefined;
export function answersOf(app: App, given?: Record<string, unknown>): { values: Record<string, string | number>; missing: string[]; wrong: string[] };
export function fillStep<T>(step: T, data: Record<string, unknown>): T;
export function goes(step: AppStep, values: Record<string, unknown>): boolean;
export function inFormat(items: unknown, fields: AppField[]): Record<string, string | number | null>[] | null;
export function itemsIn(delivered: { data?: unknown; text?: string }): unknown[] | null;
export function appText(): string;
