import type { CardLayout, SidePanelCard } from '../../types';
import type { GridItem } from './spacerLayout';

/** Tallest card the resize buttons make, in rows; dragging its corner can go further. */
export const MAX_ROWS = 8;

export type MoveDirection = 'up' | 'down' | 'left' | 'right';

const isFill = (card: SidePanelCard) => card.type === 'spacer' && !!card.fill;
const sameRows = (a: GridItem, b: GridItem) => a.y < b.y + b.h && b.y < a.y + a.h;
const sameCols = (a: GridItem, b: GridItem) => a.x < b.x + b.w && b.x < a.x + a.w;

/**
 * Pull every card up as far as it goes, in reading order, like the grid does.
 * `rank` overrides a card's row in that order, to slip it before or after others.
 */
function settle(items: readonly GridItem[], rank: Record<string, number> = {}): GridItem[] {
  const row = (i: GridItem) => rank[i.i] ?? i.y;
  const placed: GridItem[] = [];
  for (const item of [...items].sort((a, b) => row(a) - row(b) || a.x - b.x)) {
    const y = placed.reduce((max, p) => (sameCols(p, item) ? Math.max(max, p.y + p.h) : max), 0);
    placed.push({ ...item, y });
  }
  return placed;
}

/** Cards as grid boxes. A fill spacer counts as one full-width row: its real height depends on the screen. */
export function toBoxes(cards: readonly SidePanelCard[], cols: number): GridItem[] {
  return settle(cards.map(c => {
    const { x, y, w, h } = c.layout;
    if (isFill(c)) return { i: c.id, x: 0, y, w: cols, h: 1 };
    const width = Math.min(w, cols);
    return { i: c.id, x: Math.max(0, Math.min(x, cols - width)), y, w: width, h };
  }));
}

/** Boxes as saved layouts; a fill spacer keeps its own size and only changes row. */
export function toLayouts(cards: readonly SidePanelCard[], boxes: readonly GridItem[]): Record<string, CardLayout> {
  const byId = new Map(boxes.map(b => [b.i, b]));
  const layouts: Record<string, CardLayout> = {};
  for (const card of cards) {
    const box = byId.get(card.id);
    if (!box) continue;
    layouts[card.id] = isFill(card)
      ? { ...card.layout, y: box.y }
      : { x: box.x, y: box.y, w: box.w, h: box.h };
  }
  return layouts;
}

/** Move a card one step; null when it cannot go further that way. */
export function moveCard(boxes: readonly GridItem[], id: string, direction: MoveDirection, cols: number): GridItem[] | null {
  const card = boxes.find(b => b.i === id);
  if (!card) return null;
  const others = boxes.filter(b => b.i !== id);

  if (direction === 'up') {
    const above = others.filter(o => sameCols(o, card) && o.y + o.h <= card.y);
    if (above.length === 0) return null;
    const edge = Math.max(...above.map(o => o.y + o.h));
    // Slip in front of the cards it was resting against.
    const top = Math.min(...above.filter(o => o.y + o.h === edge).map(o => o.y));
    return settle(boxes, { [id]: top - 0.5 });
  }
  if (direction === 'down') {
    const below = others.filter(o => sameCols(o, card) && o.y >= card.y + card.h);
    if (below.length === 0) return null;
    return settle(boxes, { [id]: Math.min(...below.map(o => o.y)) + 0.5 });
  }

  const right = direction === 'right';
  const neighbour = others.find(o => o.y === card.y && o.h === card.h && (right ? o.x === card.x + card.w : o.x + o.w === card.x));
  if (neighbour) {
    // Side by side: the two cards trade places.
    const left = Math.min(card.x, neighbour.x);
    return settle(boxes.map(b => {
      if (b.i === id) return { ...b, x: right ? left + neighbour.w : left };
      if (b.i === neighbour.i) return { ...b, x: right ? left : left + card.w };
      return b;
    }));
  }
  const x = card.x + (right ? 1 : -1);
  if (x < 0 || x + card.w > cols) return null;
  return settle(boxes.map(b => (b.i === id ? { ...b, x } : b)), { [id]: card.y - 0.5 });
}

/** Grow or shrink a card by whole cells; it stays in place and pushes the others down. Null at the limits. */
export function resizeCard(boxes: readonly GridItem[], id: string, dw: number, dh: number, cols: number): GridItem[] | null {
  const card = boxes.find(b => b.i === id);
  if (!card) return null;
  const w = Math.max(1, Math.min(cols, card.w + dw));
  const h = Math.max(1, Math.min(Math.max(MAX_ROWS, card.h), card.h + dh));
  if (w === card.w && h === card.h) return null;
  return settle(
    boxes.map(b => (b.i === id ? { ...b, w, h, x: Math.min(b.x, cols - w) } : b)),
    { [id]: card.y - 0.5 },
  );
}

/** True when no two cards share a cell (used by the tests as the grid's invariant). */
export function hasNoOverlap(boxes: readonly GridItem[]): boolean {
  return boxes.every((a, i) => boxes.slice(i + 1).every(b => !(sameCols(a, b) && sameRows(a, b))));
}
