// How each person of the anime theme is drawn: her hair style, her outfit and the color of her eyes. They come
// from the theme's cast (theme.json, by role), from her own look if it says them, or from her id.

export const HAIRSTYLES = ['long', 'hime', 'ponytail', 'twintails', 'bob', 'short', 'bun', 'side', 'braid', 'wavy'];
export const OUTFITS = ['blazer', 'blouse', 'suit', 'offshoulder', 'crop', 'turtleneck', 'jacket', 'sweater'];

const hash = (s) => [...String(s ?? '')].reduce((h, ch) => ((h * 31) + ch.charCodeAt(0)) >>> 0, 7);

/**
 * The style of a theme's cast: (id, cfg) => { hairstyle, outfit, eyes }. From their cast entry (by role),
 * otherwise chosen from their id (a newcomer, an expert): always the same one.
 * A short-haired look without a cast style gets a short style.
 */
export const styleOf = (theme) => (id, cfg = {}) => {
  const cast = theme?.cast?.team?.[id] || theme?.cast?.visitors?.[id] || (id === 'sme' ? theme?.cast?.expert : null) || null;
  const h = hash(id);
  const shortOnes = ['bob', 'short'];
  const longOnes = HAIRSTYLES.filter((x) => !shortOnes.includes(x));
  // a look may say its own hair style and outfit; otherwise its cast entry's, or a fixed one from its id
  if (HAIRSTYLES.includes(cfg.hairstyle) && OUTFITS.includes(cfg.outfit)) return { hairstyle: cfg.hairstyle, outfit: cfg.outfit, eyes: cfg.eyes || cast?.eyes || null };
  let hairstyle = HAIRSTYLES.includes(cfg.hairstyle) ? cfg.hairstyle : cast?.hairstyle || (cfg.long === false ? shortOnes[h % 2] : longOnes[h % longOnes.length]);
  // the look says short hair, and the style is a long one (or the other way round): the look wins
  if (cfg.long === false && !shortOnes.includes(hairstyle)) hairstyle = shortOnes[h % 2];
  if (cfg.long === true && shortOnes.includes(hairstyle)) hairstyle = longOnes[h % longOnes.length];
  const outfit = OUTFITS.includes(cfg.outfit) ? cfg.outfit : cast?.outfit || OUTFITS[(h >>> 3) % OUTFITS.length];
  return { hairstyle, outfit, eyes: cfg.eyes || cast?.eyes || null };
};
