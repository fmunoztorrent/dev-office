// The types of screen.js: the screen of a character as blocks, and how its user wants them.

export type Localized = string | Record<string, string>;
export type BlockState = 'shown' | 'folded' | 'hidden';

/** A part of a character's screen. In the page, the element that is it carries `data-block="<id>"`. */
export interface Block {
  id: string;
  /** What it is called, for the user: up to SCREEN.label letters. */
  label: Localized;
  /** What waits for the user, or what they allow, is here: it can be moved, never hidden nor folded. */
  keep?: boolean;
  /** Folded until the user opens it, unless their layout says otherwise. */
  folded?: boolean;
  /** false: it makes no sense folded (a tab). */
  folds?: boolean;
}

/** What a character declares (`screen` in plugin.json). */
export interface Screen { blocks: Block[] }

/** What is the user's. It only names blocks: it never carries content. */
export interface Layout {
  order?: string[];
  hidden?: string[];
  folded?: string[];
  /** The action that comes first, and picked. '': none. */
  main?: string;
}

export interface Check { ok: boolean; errors: string[] }

export const SCREEN_VERSION: number;
export const SCREEN: Readonly<{ blocks: number; label: number; layout: number }>;
export const STATES: readonly BlockState[];
export const SCREENS: Readonly<Record<'team' | 'persona' | 'crew', readonly Omit<Block, 'label'>[]>>;
export function checkScreen(screen: unknown): Check;
export function checkLayout(layout: unknown): Check;
export function arrange<B extends { id: string }>(blocks: readonly B[], layout?: Layout | null): (B & { state: BlockState })[];
export function fitLayout(blocks: readonly { id: string }[], layout: Layout | null, mains?: string[]): Required<Layout> | null;
