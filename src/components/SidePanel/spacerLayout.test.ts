import { describe, expect, it } from 'vitest';
import { bottom, verticalCompactor } from 'react-grid-layout/core';
import type { SidePanelCard, SidePanelConfig } from '../../types';
import { expandFillSpacers, hasVisibleCards, inReadingOrder, rowsThatFit, withLayouts, type GridItem } from './spacerLayout';

const COLS = 4;
const compact = (items: GridItem[]) => verticalCompactor.compact(items, COLS);
const item = (i: string, x: number, y: number, w: number, h: number): GridItem => ({ i, x, y, w, h });
const byId = (layout: readonly GridItem[]) => Object.fromEntries(layout.map(l => [l.i, l]));

describe('rowsThatFit', () => {
  it('counts rows with margins between them', () => {
    // 4 rows of 80 px + 3 gaps of 8 px = 344 px.
    expect(rowsThatFit(344, 80, 8)).toBe(4);
    expect(rowsThatFit(343, 80, 8)).toBe(3);
    expect(rowsThatFit(0, 80, 8)).toBe(0);
    expect(rowsThatFit(NaN, 80, 8)).toBe(0);
  });
});

describe('expandFillSpacers', () => {
  const buttons = [item('a', 0, 0, 2, 1), item('b', 2, 0, 2, 1), item('space', 0, 1, 2, 1), item('sim1', 0, 2, 2, 1), item('sim2', 2, 2, 2, 1)];

  it('pushes the cards below a fill spacer to the last rows of the panel', () => {
    const out = compact(expandFillSpacers(buttons, new Set(['space']), COLS, 10, compact));
    const pos = byId(out);
    expect(pos.space.w).toBe(COLS);
    expect(pos.sim1.y).toBe(9);
    expect(pos.sim2.y).toBe(9);
    expect(bottom(out)).toBe(10);
  });

  it('keeps one row when the panel is already full', () => {
    const out = byId(compact(expandFillSpacers(buttons, new Set(['space']), COLS, 2, compact)));
    expect(out.space.h).toBe(1);
    expect(out.sim1.y).toBe(2);
  });

  it('shares the free rows between several fill spacers', () => {
    const layout = [item('a', 0, 0, 4, 1), item('s1', 0, 1, 4, 1), item('b', 0, 2, 4, 1), item('s2', 0, 3, 4, 1), item('c', 0, 4, 4, 1)];
    const out = byId(compact(expandFillSpacers(layout, new Set(['s1', 's2']), COLS, 10, compact)));
    // 10 rows − 5 used = 5 free: 3 + 2 on top of one row each.
    expect(out.s1.h).toBe(4);
    expect(out.s2.h).toBe(3);
    expect(out.c.y).toBe(9);
  });

  it('leaves layouts without fill spacers alone', () => {
    expect(expandFillSpacers(buttons, new Set(), COLS, 10, compact)).toEqual(buttons);
  });
});

const space = (id: string, y: number, fill = true): SidePanelCard => ({ id, type: 'spacer', title: '', fill, layout: { x: 0, y, w: 2, h: 1 } });
const button = (id: string, x: number, y: number): SidePanelCard => ({ id, type: 'script', title: id, entityId: `script.${id}`, layout: { x, y, w: 2, h: 1 } });

describe('panel helpers', () => {
  // Added last but dragged above the simulation buttons: the phone layout must follow the grid.
  const panel: SidePanelConfig = { cards: [button('a', 0, 0), button('sim1', 0, 5), button('sim2', 2, 5), space('gap', 1)] };

  it('orders cards like the grid shows them, not by when they were added', () => {
    expect(inReadingOrder(panel.cards).map(c => c.id)).toEqual(['a', 'gap', 'sim1', 'sim2']);
  });

  it('treats a panel of spaces as empty', () => {
    expect(hasVisibleCards(panel)).toBe(true);
    expect(hasVisibleCards({ cards: [space('gap', 0)] })).toBe(false);
    expect(hasVisibleCards(undefined)).toBe(false);
  });

  it('moves cards without undoing other edits (live preview of an unticked fill)', () => {
    const previewed: SidePanelConfig = { cards: [space('gap', 1, false)] };
    const moved = withLayouts(previewed, { gap: { x: 0, y: 3, w: 2, h: 1 } });
    expect(moved.cards[0]).toMatchObject({ type: 'spacer', fill: false, layout: { y: 3 } });
  });
});
