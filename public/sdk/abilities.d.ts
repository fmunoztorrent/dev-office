// The types of abilities.js: what each character can do, for any program that wants to put them to work.

export const ABILITIES_VERSION: 1;
export const CARD: Readonly<Record<'name' | 'does' | 'reason' | 'label' | 'can' | 'takes' | 'max' | 'steps' | 'text', number>>;
export const DOORS: readonly ('work' | 'brief')[];
export const ANY: '*';

/** One thing a character can do. */
export interface Ability {
  /** '' when it is asked just with words. */
  id: string;
  /** What to write on its button, in the game's language. */
  label: string;
  /** The kinds of result it can start from: 'image', 'post'… (['*'], any; [], none). */
  takes: string[];
  /** The kind of result it leaves for the next one; null: nothing to go on from. */
  makes: string | null;
  /** It needs you to write something. */
  words: boolean;
  /** How many it can make at once. */
  max: number;
  /** 'work': followed as a work. 'brief': the manager gives it to the team, and it is followed on the board. */
  door: 'work' | 'brief';
}

/** A character's card. */
export interface Card {
  v: 1;
  /** 'manager', plugin:<id>[:<persona>], crew:<id>… */
  id: string;
  name: string; icon: string;
  kind: 'team' | 'visitor' | 'persona' | 'crew' | 'expert';
  does: string;
  /** Whose hands do it; null: the agent of the project it goes to. */
  agent: { name: string; harness: string } | null;
  /** They can be asked now; if not, `reason` (may be empty: nobody asks them directly). */
  ready: boolean; reason: string;
  can: Ability[];
}

export interface Step { character: string; can?: string; text?: string | null; count?: number | null }

export function cardOf(character: Record<string, unknown>): Card;
export function checkCard(card: unknown): { ok: boolean; errors: string[] };
export function nextOf(cards: Card[], kind: string): Array<{ character: string; can: Ability }>;
export function checkFlow(steps: unknown, cards: Card[]): { ok: boolean; errors: string[] };
