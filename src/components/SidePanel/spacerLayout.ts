import type { CardLayout, SidePanelCard, SidePanelConfig } from '../../types';

/** Minimal grid item shape shared with react-grid-layout. */
export interface GridItem {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Whole rows that fit in a given pixel height (rows separated by `margin`). */
export function rowsThatFit(height: number, rowHeight: number, margin: number): number {
  if (!Number.isFinite(height) || height <= 0) return 0;
  return Math.max(0, Math.floor((height + margin) / (rowHeight + margin)));
}

/**
 * Layout where every "fill" spacer spans the full width and takes the rows
 * left in the panel, so the cards placed below it end at the panel's bottom.
 * Spare rows are shared between fill spacers; a full panel leaves them one row.
 *
 * @param compact The grid's own compaction, so the estimate matches what it draws.
 */
export function expandFillSpacers<T extends GridItem>(
  layout: readonly T[],
  fillIds: ReadonlySet<string>,
  cols: number,
  availableRows: number,
  compact: (items: T[]) => readonly GridItem[],
): T[] {
  if (fillIds.size === 0) return [...layout];
  const base = layout.map(item => (fillIds.has(item.i) ? { ...item, x: 0, w: cols, h: 1 } : { ...item }));
  const used = compact(base).reduce((max, item) => Math.max(max, item.y + item.h), 0);
  const free = Math.max(0, availableRows - used);
  const count = layout.filter(item => fillIds.has(item.i)).length;
  let spare = free % count;
  return base.map(item => {
    if (!fillIds.has(item.i)) return item;
    const extra = spare > 0 ? 1 : 0;
    spare -= extra;
    return { ...item, h: 1 + Math.floor(free / count) + extra };
  });
}

/** A panel holding only spaces has nothing to show. */
export function hasVisibleCards(panel: SidePanelConfig | undefined): boolean {
  return panel?.cards.some(c => c.type !== 'spacer') ?? false;
}

/** Cards in reading order (top to bottom, left to right), as the grid shows them. */
export function inReadingOrder<T extends { layout: CardLayout }>(cards: readonly T[]): T[] {
  return [...cards].sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x);
}

/** Panel with new card positions; everything else (titles, previews…) is kept. */
export function withLayouts(panel: SidePanelConfig, layouts: Record<string, CardLayout>): SidePanelConfig {
  return {
    ...panel,
    cards: panel.cards.map((card): SidePanelCard => (layouts[card.id] ? { ...card, layout: layouts[card.id] } : card)),
  };
}
