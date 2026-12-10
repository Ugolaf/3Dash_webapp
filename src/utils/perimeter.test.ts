import { describe, expect, it } from 'vitest';
import type { HAState } from '../types';
import {
  formatCountdown,
  isArmedState,
  isEventEntity,
  isFreshEvent,
  isPerimeterArmed,
  parseEntityList,
  parseHADuration,
  pointAlongPath,
  resolveZoneVisual,
  sectorArc,
  occludedSectorArc,
  raySegmentDistance2D,
  sliceTriangleAtHeight,
  timerRemainingMs,
  MIN_ZONE_ANGLE,
} from './perimeter';

function st(entity_id: string, state: string, attributes: Record<string, unknown> = {}, last_changed?: string): HAState {
  return { entity_id, state, attributes, last_changed };
}

describe('isArmedState', () => {
  it.each(['on', 'armed_home', 'armed_away', 'armed_night', 'armed_vacation', 'armed_custom_bypass', 'arming', 'pending', 'triggered'])(
    'treats %s as armed',
    (s) => expect(isArmedState(s)).toBe(true),
  );

  it.each(['off', 'disarmed', 'unavailable', 'unknown', '', 'idle'])('treats %s as not armed', (s) => {
    expect(isArmedState(s)).toBe(false);
  });

  it('treats a missing state as not armed', () => {
    expect(isArmedState(undefined)).toBe(false);
  });
});

describe('isPerimeterArmed', () => {
  const states = {
    'input_boolean.alarme_peripherique_active': st('input_boolean.alarme_peripherique_active', 'off'),
    'alarm_control_panel.alarmo': st('alarm_control_panel.alarmo', 'armed_away'),
  };

  it('is armed when any source is armed', () => {
    expect(isPerimeterArmed(['input_boolean.alarme_peripherique_active', 'alarm_control_panel.alarmo'], states)).toBe(true);
  });

  it('is not armed when every source is disarmed', () => {
    expect(isPerimeterArmed(['input_boolean.alarme_peripherique_active'], states)).toBe(false);
  });

  it('ignores sources with no known state', () => {
    expect(isPerimeterArmed(['input_boolean.missing'], states)).toBe(false);
  });

  it('is not armed without sources', () => {
    expect(isPerimeterArmed(undefined, states)).toBe(false);
    expect(isPerimeterArmed([], states)).toBe(false);
  });
});

describe('isEventEntity', () => {
  it('recognises the event domain only', () => {
    expect(isEventEntity('event.portillon_ding')).toBe(true);
    expect(isEventEntity('binary_sensor.devant_mouvement')).toBe(false);
    expect(isEventEntity('eventually.weird')).toBe(false);
  });
});

describe('resolveZoneVisual', () => {
  it('is a faint static grey when disarmed and quiet', () => {
    const v = resolveZoneVisual(false, false);
    expect(v.pulseHz).toBe(0);
    expect(v.alpha).toBeLessThan(0.2);
  });

  it('pulses slowly when something is detected while disarmed', () => {
    const quiet = resolveZoneVisual(false, false);
    const v = resolveZoneVisual(false, true);
    expect(v.pulseHz).toBeGreaterThan(0);
    expect(v.color).not.toBe(quiet.color);
  });

  it('is a static orange when armed and quiet', () => {
    const v = resolveZoneVisual(true, false);
    expect(v.pulseHz).toBe(0);
    expect(v.color).not.toBe(resolveZoneVisual(false, false).color);
  });

  it('pulses faster and more opaque on detection while armed', () => {
    const disarmed = resolveZoneVisual(false, true);
    const armed = resolveZoneVisual(true, true);
    expect(armed.pulseHz).toBeGreaterThan(disarmed.pulseHz);
    expect(armed.alpha).toBeGreaterThan(resolveZoneVisual(true, false).alpha);
    expect(armed.color).not.toBe(resolveZoneVisual(true, false).color);
  });

  it('returns valid hex colors', () => {
    for (const armed of [false, true]) {
      for (const active of [false, true]) {
        expect(resolveZoneVisual(armed, active).color).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });
});

describe('isFreshEvent', () => {
  const now = Date.parse('2026-12-09T15:00:00.000Z');
  const prev = st('event.portillon_ding', '2026-12-09T14:00:00.000+00:00', { event_type: 'ding' });

  it('accepts a new event fired a few seconds ago', () => {
    const next = st('event.portillon_ding', '2026-12-09T14:59:55.000+00:00', { event_type: 'ding' });
    expect(isFreshEvent(prev, next, now)).toBe(true);
  });

  it('accepts the very first event (no previous state)', () => {
    const next = st('event.portillon_ding', '2026-12-09T14:59:58.000Z');
    expect(isFreshEvent(undefined, next, now)).toBe(true);
  });

  it('rejects an unchanged timestamp (attribute-only update)', () => {
    expect(isFreshEvent(prev, { ...prev, attributes: { event_type: 'ding', extra: 1 } }, now)).toBe(false);
  });

  it('rejects an old event replayed after a reconnect', () => {
    const next = st('event.portillon_ding', '2026-12-09T14:50:00.000Z');
    expect(isFreshEvent(prev, next, now)).toBe(false);
  });

  it.each(['unknown', 'unavailable', '', 'not-a-date'])('rejects the non-event state %s', (s) => {
    expect(isFreshEvent(prev, st('event.portillon_ding', s), now)).toBe(false);
  });

  it('tolerates a tablet clock slightly behind HA', () => {
    const next = st('event.portillon_ding', '2026-12-09T15:00:20.000Z');
    expect(isFreshEvent(prev, next, now)).toBe(true);
  });

  it('rejects a missing next state', () => {
    expect(isFreshEvent(prev, undefined, now)).toBe(false);
  });
});

describe('parseHADuration', () => {
  it.each([
    ['0:05:00', 300_000],
    ['0:00:30', 30_000],
    ['1:02:03', 3_723_000],
    ['0:01:30.500000', 90_500],
    ['1 day, 0:00:10', 86_410_000],
    ['2 days, 1:00:00', 2 * 86_400_000 + 3_600_000],
  ])('parses %s', (input, ms) => {
    expect(parseHADuration(input)).toBe(ms);
  });

  it.each([undefined, null, '', 'abc', '5 minutes', 42])('returns null for %s', (input) => {
    expect(parseHADuration(input)).toBeNull();
  });
});

describe('timerRemainingMs', () => {
  const now = Date.parse('2026-12-09T15:00:00.000Z');

  it('counts down to finishes_at while active', () => {
    const s = st('timer.passage_portail_autorise', 'active', {
      duration: '0:05:00',
      remaining: '0:05:00',
      finishes_at: '2026-12-09T15:02:30+00:00',
    });
    expect(timerRemainingMs(s, now)).toBe(150_000);
  });

  it('never goes below zero once finishes_at has passed', () => {
    const s = st('timer.x', 'active', { finishes_at: '2026-12-09T14:59:00+00:00' });
    expect(timerRemainingMs(s, now)).toBe(0);
  });

  it('falls back to remaining minus the time since it started when finishes_at is missing', () => {
    const s = st('timer.x', 'active', { remaining: '0:02:00' }, '2026-12-09T14:59:30.000Z');
    expect(timerRemainingMs(s, now)).toBe(90_000);
  });

  it('freezes on remaining while paused', () => {
    const s = st('timer.x', 'paused', { remaining: '0:01:15', finishes_at: '2026-12-09T15:10:00+00:00' });
    expect(timerRemainingMs(s, now)).toBe(75_000);
  });

  it('returns null when idle, unavailable or missing', () => {
    expect(timerRemainingMs(st('timer.x', 'idle', { remaining: '0:05:00' }), now)).toBeNull();
    expect(timerRemainingMs(st('timer.x', 'unavailable'), now)).toBeNull();
    expect(timerRemainingMs(undefined, now)).toBeNull();
  });

  it('returns null when an active timer carries no usable time', () => {
    expect(timerRemainingMs(st('timer.x', 'active', { finishes_at: 'garbage' }), now)).toBeNull();
  });
});

describe('formatCountdown', () => {
  it.each([
    [0, '0:00'],
    [999, '0:01'],
    [59_000, '0:59'],
    [60_000, '1:00'],
    [154_200, '2:35'],
    [3_600_000, '1:00:00'],
    [3_723_000, '1:02:03'],
    [-5_000, '0:00'],
  ])('formats %d ms as %s', (ms, text) => {
    expect(formatCountdown(ms)).toBe(text);
  });
});

describe('sectorArc', () => {
  it('spans the angle symmetrically around +Z at the given range', () => {
    const pts = sectorArc(Math.PI / 2, 10);
    const first = pts[0];
    const last = pts[pts.length - 1];
    expect(first.x).toBeCloseTo(-10 * Math.SQRT1_2, 6);
    expect(first.z).toBeCloseTo(10 * Math.SQRT1_2, 6);
    expect(last.x).toBeCloseTo(10 * Math.SQRT1_2, 6);
    expect(last.z).toBeCloseTo(10 * Math.SQRT1_2, 6);
    for (const p of pts) expect(Math.hypot(p.x, p.z)).toBeCloseTo(10, 6);
  });

  it('uses more segments for wider sectors', () => {
    expect(sectorArc(2 * Math.PI, 5).length).toBeGreaterThan(sectorArc(Math.PI / 4, 5).length);
  });

  it('clamps the angle to the supported range', () => {
    const tiny = sectorArc(0, 5);
    const spread = Math.atan2(tiny[tiny.length - 1].x, tiny[tiny.length - 1].z) * 2;
    expect(spread).toBeCloseTo(MIN_ZONE_ANGLE, 6);
    const full = sectorArc(10 * Math.PI, 5);
    expect(full[0].x).toBeCloseTo(full[full.length - 1].x, 6);
    expect(full[0].z).toBeCloseTo(full[full.length - 1].z, 6);
  });

  it('never returns a degenerate radius', () => {
    for (const p of sectorArc(Math.PI, 0)) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(0);
    for (const p of sectorArc(Math.PI, Number.NaN)) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(0);
  });
});

describe('pointAlongPath', () => {
  const path = [
    { x: 0, y: 0, z: 0 },
    { x: 10, y: 0, z: 0 },
    { x: 10, y: 0, z: 10 },
  ];

  it('returns the point at a fraction of the total length', () => {
    expect(pointAlongPath(path, 0.5)).toEqual({ x: 10, y: 0, z: 0 });
    expect(pointAlongPath(path, 0.25)).toEqual({ x: 5, y: 0, z: 0 });
    expect(pointAlongPath(path, 1)).toEqual({ x: 10, y: 0, z: 10 });
  });

  it('clamps the fraction', () => {
    expect(pointAlongPath(path, -1)).toEqual({ x: 0, y: 0, z: 0 });
    expect(pointAlongPath(path, 2)).toEqual({ x: 10, y: 0, z: 10 });
  });

  it('handles degenerate paths', () => {
    expect(pointAlongPath([], 0.5)).toBeNull();
    expect(pointAlongPath([{ x: 1, y: 2, z: 3 }], 0.5)).toEqual({ x: 1, y: 2, z: 3 });
    expect(pointAlongPath([{ x: 1, y: 0, z: 1 }, { x: 1, y: 0, z: 1 }], 0.5)).toEqual({ x: 1, y: 0, z: 1 });
  });
});

describe('parseEntityList', () => {
  it('splits, trims and drops empty entries', () => {
    expect(parseEntityList(' input_boolean.alarme_peripherique_active, alarm_control_panel.alarmo ,, ')).toEqual([
      'input_boolean.alarme_peripherique_active',
      'alarm_control_panel.alarmo',
    ]);
  });

  it('drops values that are not entity ids and duplicates', () => {
    expect(parseEntityList('alarmo, input_boolean.a, input_boolean.a, Light.X, <script>.x')).toEqual(['input_boolean.a']);
  });

  it('returns an empty list for blank input', () => {
    expect(parseEntityList('')).toEqual([]);
  });
});

describe('occludedSectorArc', () => {
  const radius = (p: { x: number; z: number }) => Math.hypot(p.x, p.z);

  it('keeps the full range when nothing is hit', () => {
    const pts = occludedSectorArc(Math.PI / 2, 6, () => null);
    expect(pts.length).toBeGreaterThan(20);
    for (const p of pts) expect(radius(p)).toBeCloseTo(6, 6);
  });

  it('stops each direction at the first wall', () => {
    const pts = occludedSectorArc(Math.PI / 2, 6, () => 2.5);
    for (const p of pts) expect(radius(p)).toBeCloseTo(2.5, 6);
  });

  it('only shortens the directions that hit something', () => {
    // A wall on the right half (x > 0) only
    const pts = occludedSectorArc(Math.PI, 8, (dx) => (dx > 0.01 ? 3 : null));
    for (const p of pts) {
      if (p.x > 0.05) expect(radius(p)).toBeCloseTo(3, 6);
      else if (p.x < -0.05) expect(radius(p)).toBeCloseTo(8, 6);
    }
  });

  it('ignores hits beyond the range and keeps directions unchanged', () => {
    const free = sectorArc(Math.PI / 3, 5, Math.PI / 90);
    const pts = occludedSectorArc(Math.PI / 3, 5, () => 50);
    expect(pts).toHaveLength(free.length);
    pts.forEach((p, i) => {
      expect(p.x).toBeCloseTo(free[i].x, 6);
      expect(p.z).toBeCloseTo(free[i].z, 6);
    });
  });

  it('treats negative or non-finite hits safely', () => {
    const neg = occludedSectorArc(Math.PI / 2, 6, () => -1);
    for (const p of neg) expect(radius(p)).toBe(0);
    const nan = occludedSectorArc(Math.PI / 2, 6, () => Number.NaN);
    for (const p of nan) expect(radius(p)).toBeCloseTo(6, 6);
  });

  it('asks for unit directions in local space, centred on +Z', () => {
    const dirs: Array<[number, number]> = [];
    occludedSectorArc(Math.PI / 2, 4, (dx, dz) => { dirs.push([dx, dz]); return null; });
    for (const [dx, dz] of dirs) expect(Math.hypot(dx, dz)).toBeCloseTo(1, 6);
    // Symmetric around +Z: the x components cancel out, every ray points forward
    const sumX = dirs.reduce((acc, [dx]) => acc + dx, 0);
    expect(sumX).toBeCloseTo(0, 6);
    for (const [, dz] of dirs) expect(dz).toBeGreaterThan(0);
  });
});

describe('sliceTriangleAtHeight', () => {
  it('cuts a vertical wall triangle into a horizontal segment', () => {
    // Wall triangle in the x/y plane at z = 2, spanning y 0..3
    const seg = sliceTriangleAtHeight([0, 0, 2], [4, 0, 2], [0, 3, 2], 1.5);
    expect(seg).not.toBeNull();
    const [x1, z1, x2, z2] = seg as [number, number, number, number];
    expect([x1, x2].sort((a, b) => a - b)[0]).toBeCloseTo(0, 6);
    expect(Math.max(x1, x2)).toBeCloseTo(2, 6);
    expect(z1).toBeCloseTo(2, 6);
    expect(z2).toBeCloseTo(2, 6);
  });

  it('returns null when the triangle is entirely above or below', () => {
    expect(sliceTriangleAtHeight([0, 2, 0], [1, 3, 0], [0, 4, 1], 1)).toBeNull();
    expect(sliceTriangleAtHeight([0, -2, 0], [1, -3, 0], [0, -4, 1], 1)).toBeNull();
  });

  it('ignores flat triangles lying in the cutting plane', () => {
    expect(sliceTriangleAtHeight([0, 1, 0], [1, 1, 0], [0, 1, 1], 1)).toBeNull();
  });

  it('handles a vertex exactly on the plane', () => {
    const seg = sliceTriangleAtHeight([0, 1, 0], [2, 0, 0], [2, 2, 0], 1);
    expect(seg).not.toBeNull();
    const [x1, , x2] = seg as [number, number, number, number];
    expect(Math.min(x1, x2)).toBeCloseTo(0, 6);
    expect(Math.max(x1, x2)).toBeCloseTo(2, 6);
  });
});

describe('raySegmentDistance2D', () => {
  // One wall from (-5, 3) to (5, 3), i.e. 3 m ahead along +Z
  const wall = [-5, 3, 5, 3];

  it('finds the distance to a wall straight ahead', () => {
    expect(raySegmentDistance2D(0, 0, 0, 1, wall, 10)).toBeCloseTo(3, 6);
  });

  it('accounts for the ray angle', () => {
    const d = Math.SQRT1_2;
    expect(raySegmentDistance2D(0, 0, d, d, wall, 10)).toBeCloseTo(3 * Math.SQRT2, 6);
  });

  it('returns null when the wall is out of reach, behind or missed', () => {
    expect(raySegmentDistance2D(0, 0, 0, 1, wall, 2)).toBeNull();
    expect(raySegmentDistance2D(0, 0, 0, -1, wall, 10)).toBeNull();
    expect(raySegmentDistance2D(0, 0, 1, 0, wall, 10)).toBeNull();
    expect(raySegmentDistance2D(10, 0, 0, 1, wall, 10)).toBeNull();
  });

  it('keeps the nearest of several walls', () => {
    expect(raySegmentDistance2D(0, 0, 0, 1, [...wall, -5, 1.5, 5, 1.5], 10)).toBeCloseTo(1.5, 6);
  });

  it('skips walls closer than minDistance (a detector mounted on its own wall)', () => {
    const own = [-5, 0.1, 5, 0.1];
    expect(raySegmentDistance2D(0, 0, 0, 1, [...own, ...wall], 10, 0.3)).toBeCloseTo(3, 6);
  });

  it('ignores a ray running along a wall', () => {
    expect(raySegmentDistance2D(-6, 3, 1, 0, wall, 20)).toBeNull();
  });
});
