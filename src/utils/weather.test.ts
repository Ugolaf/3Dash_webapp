import { describe, expect, it } from 'vitest';
import { isThunderstorm, rainLevel, randomDropPoint, snowLevel, windVelocity, type WeatherArea } from './weather';

describe('windVelocity', () => {
  it('blows toward the south for a north wind', () => {
    // 36 km/h = 10 m/s; a north wind pushes along -z (north is +z with no offset).
    const w = windVelocity(36, 0);
    expect(w.x).toBeCloseTo(0);
    expect(w.z).toBeCloseTo(-10);
  });

  it('blows toward the east for a west wind', () => {
    const w = windVelocity(36, 270);
    expect(w.x).toBeCloseTo(10);
    expect(w.z).toBeCloseTo(0);
  });

  it('turns with the house north offset like the sun', () => {
    const w = windVelocity(36, 0, 90);
    expect(w.x).toBeCloseTo(-10);
    expect(w.z).toBeCloseTo(0);
  });

  it('is calm without data', () => {
    expect(windVelocity(undefined, 90)).toEqual({ x: 0, z: 0 });
    expect(windVelocity(20, undefined)).toEqual({ x: 0, z: 0 });
    expect(windVelocity(-5, 90)).toEqual({ x: 0, z: 0 });
  });
});

describe('rainLevel / snowLevel', () => {
  it('is zero when dry', () => {
    expect(rainLevel(0, 0)).toBe(0);
    expect(snowLevel(3, 0)).toBe(0);
  });

  it('follows the code and the amount, whichever is stronger', () => {
    expect(rainLevel(61, 0)).toBeCloseTo(0.35);
    expect(rainLevel(61, 8)).toBe(1);
    expect(rainLevel(65, 1)).toBeCloseTo(0.9);
    expect(rainLevel(51, 0.1)).toBeCloseTo(0.15);
  });

  it('shows some rain when only the amount says so', () => {
    expect(rainLevel(3, 0.2)).toBeCloseTo(0.15);
  });

  it('rains during thunderstorms', () => {
    expect(rainLevel(95, 0)).toBeGreaterThan(0.5);
    expect(isThunderstorm(95)).toBe(true);
    expect(isThunderstorm(61)).toBe(false);
  });

  it('scales snow with cm/h', () => {
    expect(snowLevel(71, 0)).toBeCloseTo(0.3);
    expect(snowLevel(71, 3)).toBe(1);
  });
});

describe('randomDropPoint', () => {
  const area: WeatherArea = {
    centerX: 10, centerZ: -5, halfX: 6, halfZ: 4, groundY: 0, topY: 7, excludeFootprint: true, margin: 14,
  };

  it('never lands inside the house footprint when it must stay dry', () => {
    let seed = 1;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 2000; i++) {
      const p = randomDropPoint(area, rand);
      const inside = Math.abs(p.x - area.centerX) <= area.halfX && Math.abs(p.z - area.centerZ) <= area.halfZ;
      expect(inside).toBe(false);
      expect(Math.abs(p.x - area.centerX)).toBeLessThanOrEqual(area.halfX + area.margin);
      expect(Math.abs(p.z - area.centerZ)).toBeLessThanOrEqual(area.halfZ + area.margin);
    }
  });

  it('falls back to a side band when every draw lands inside', () => {
    const p = randomDropPoint(area, () => 0.5);
    expect(Math.abs(p.x - area.centerX)).toBeGreaterThan(area.halfX);
  });

  it('may land on the house when it has a roof', () => {
    const p = randomDropPoint({ ...area, excludeFootprint: false }, () => 0.5);
    expect(p).toEqual({ x: area.centerX, z: area.centerZ });
  });
});
