import { describe, expect, it } from 'vitest';
import { verticalCompactor } from 'react-grid-layout/core';
import type { SidePanelCard } from '../../types';
import { hasNoOverlap, moveCard, resizeCard, toBoxes, toLayouts, type MoveDirection } from './gridEdit';
import type { GridItem } from './spacerLayout';

const COLS = 4;
const box = (i: string, x: number, y: number, w = 2, h = 1): GridItem => ({ i, x, y, w, h });
const at = (boxes: GridItem[] | null, id: string) => {
  const b = boxes?.find(o => o.i === id);
  return b && [b.x, b.y, b.w, b.h];
};
// a b / c d / wide
const grid = () => [box('a', 0, 0), box('b', 2, 0), box('c', 0, 1), box('d', 2, 1), box('wide', 0, 2, 4)];

describe('moveCard', () => {
  it('swaps with the card above or below', () => {
    const up = moveCard(grid(), 'c', 'up', COLS);
    expect(at(up, 'c')).toEqual([0, 0, 2, 1]);
    expect(at(up, 'a')).toEqual([0, 1, 2, 1]);
    expect(at(up, 'd')).toEqual([2, 1, 2, 1]);
    expect(at(moveCard(grid(), 'a', 'down', COLS), 'a')).toEqual([0, 1, 2, 1]);
  });

  it('takes a wide card above a whole row', () => {
    const up = moveCard(grid(), 'wide', 'up', COLS);
    expect(at(up, 'wide')).toEqual([0, 1, 4, 1]);
    expect(at(up, 'c')).toEqual([0, 2, 2, 1]);
    expect(at(up, 'd')).toEqual([2, 2, 2, 1]);
  });

  it('trades places with a card beside it, even of another width', () => {
    const right = moveCard(grid(), 'a', 'right', COLS);
    expect(at(right, 'a')).toEqual([2, 0, 2, 1]);
    expect(at(right, 'b')).toEqual([0, 0, 2, 1]);
    const mixed = moveCard([box('s', 0, 0, 1), box('l', 1, 0, 3)], 's', 'right', COLS);
    expect(at(mixed, 's')).toEqual([3, 0, 1, 1]);
    expect(at(mixed, 'l')).toEqual([0, 0, 3, 1]);
  });

  it('says so when the card cannot go further', () => {
    expect(moveCard(grid(), 'a', 'up', COLS)).toBeNull();
    expect(moveCard(grid(), 'a', 'left', COLS)).toBeNull();
    expect(moveCard(grid(), 'wide', 'down', COLS)).toBeNull();
    expect(moveCard(grid(), 'gone', 'up', COLS)).toBeNull();
  });
});

describe('resizeCard', () => {
  it('keeps the card in place and pushes the others down', () => {
    const wider = resizeCard(grid(), 'a', 1, 0, COLS);
    expect(at(wider, 'a')).toEqual([0, 0, 3, 1]);
    expect(at(wider, 'b')).toEqual([2, 1, 2, 1]);
  });

  it('stays inside the panel and stops at the limits', () => {
    expect(at(resizeCard(grid(), 'b', 1, 0, COLS), 'b')).toEqual([1, 0, 3, 1]);
    expect(resizeCard(grid(), 'wide', 1, 0, COLS)).toBeNull();
    expect(resizeCard(grid(), 'a', 0, -1, COLS)).toBeNull();
  });

  it('never cuts a card made taller than its limit by dragging', () => {
    const tall = [box('t', 0, 0, 2, 10)];
    expect(resizeCard(tall, 't', 0, 1, COLS)).toBeNull();
    expect(at(resizeCard(tall, 't', 1, 0, COLS), 't')).toEqual([0, 0, 3, 10]);
    expect(at(resizeCard(tall, 't', 0, -1, COLS), 't')).toEqual([0, 0, 2, 9]);
  });
});

describe('any sequence of edits', () => {
  it('never overlaps, loses a card, or differs from what the grid draws', () => {
    let seed = 7;
    const rand = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    let boxes: GridItem[] = [...grid(), box('tall', 0, 3, 1, 3), box('e', 1, 3, 3, 2)];
    const ids = boxes.map(b => b.i).sort();
    for (let n = 0; n < 1500; n++) {
      const id = ids[rand(ids.length)];
      const next = rand(3) === 0
        ? resizeCard(boxes, id, rand(3) - 1, rand(3) - 1, COLS)
        : moveCard(boxes, id, (['up', 'down', 'left', 'right'] as MoveDirection[])[rand(4)], COLS);
      if (next) boxes = next;
      expect(hasNoOverlap(boxes)).toBe(true);
      expect(boxes.map(b => b.i).sort()).toEqual(ids);
      const drawn = Object.fromEntries(verticalCompactor.compact(boxes, COLS).map(b => [b.i, [b.x, b.y]]));
      for (const b of boxes) expect(drawn[b.i]).toEqual([b.x, b.y]);
    }
  });
});

describe('cards and boxes', () => {
  const cards: SidePanelCard[] = [
    { id: 'a', type: 'graph', title: 'a', entityId: 'sensor.a', period: '24h', layout: { x: 0, y: 0, w: 4, h: 2 } },
    { id: 'gap', type: 'spacer', title: '', fill: true, layout: { x: 0, y: 2, w: 2, h: 1 } },
    { id: 'b', type: 'graph', title: 'b', entityId: 'sensor.b', period: '24h', layout: { x: 0, y: 14, w: 4, h: 1 } },
  ];

  it('ignores the screen-dependent height of a fill space, and keeps its own size', () => {
    const boxes = toBoxes(cards, COLS);
    expect(at(boxes, 'b')).toEqual([0, 3, 4, 1]);
    const layouts = toLayouts(cards, moveCard(boxes, 'gap', 'down', COLS) ?? []);
    expect(layouts.gap).toEqual({ x: 0, y: 3, w: 2, h: 1 });
    expect(layouts.b.y).toBe(2);
  });
});
