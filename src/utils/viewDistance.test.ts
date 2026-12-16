import { describe, expect, it } from 'vitest';
import { viewDistance } from './viewDistance';

describe('viewDistance', () => {
  it('keeps the usual limits at tablet and desktop distances', () => {
    expect(viewDistance(22)).toEqual({ far: 100, fogStart: 70, fogEnd: 85 });
    expect(viewDistance(40)).toEqual({ far: 100, fogStart: 70, fogEnd: 85 });
  });

  it('draws the whole lot, clear of the fog, from a portrait phone', () => {
    // Measured on a 390x760 screen: 106 m away from a 33 m lot.
    const { far, fogStart } = viewDistance(106.3);
    expect(fogStart).toBeGreaterThan(106.3 + 33 / 2);
    expect(far).toBeGreaterThan(fogStart);
  });

  it('never clips the target, however far one zooms out', () => {
    for (const radius of [60, 100, 227, 500]) {
      expect(viewDistance(radius).fogStart - radius).toBeGreaterThanOrEqual(30);
    }
  });
});
