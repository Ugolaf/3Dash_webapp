/**
 * Pure helpers behind the 3D weather (rain, snow, wind, storm area), kept
 * free of Babylon so they can be unit-tested.
 */

/** Horizontal wind in scene units (m/s): x/z axes of the 3D scene. */
export interface WindVector {
  x: number;
  z: number;
}

/**
 * Wind velocity in the scene. Open-Meteo gives the speed in km/h and the
 * direction the wind comes FROM (0° = from the north, clockwise). A compass
 * bearing b points along (sin(b + northOffset), cos(b + northOffset)) in the
 * scene, the same mapping the sun uses.
 */
export function windVelocity(speedKmh: number | undefined, fromDeg: number | undefined, northOffsetDeg = 0): WindVector {
  const speed = Number.isFinite(speedKmh) ? Math.max(0, speedKmh as number) / 3.6 : 0;
  if (speed === 0 || !Number.isFinite(fromDeg)) return { x: 0, z: 0 };
  // Blows toward the opposite bearing.
  const toward = (((fromDeg as number) + 180 + northOffsetDeg) * Math.PI) / 180;
  return { x: speed * Math.sin(toward), z: speed * Math.cos(toward) };
}

/** Light / moderate / heavy rain by WMO code (drizzle, rain, showers, storms). */
const RAIN_CODE_LEVEL: Record<number, number> = {
  51: 0.15, 53: 0.25, 55: 0.35, 56: 0.2, 57: 0.35,
  61: 0.35, 63: 0.6, 65: 0.9, 66: 0.4, 67: 0.8,
  80: 0.45, 81: 0.7, 82: 1,
  95: 0.8, 96: 0.85, 99: 1,
};

const SNOW_CODE_LEVEL: Record<number, number> = {
  71: 0.3, 73: 0.6, 75: 0.9, 77: 0.2, 85: 0.5, 86: 0.9,
};

/** 0..1 rain strength from the weather code and the last hour's rain (mm). */
export function rainLevel(code: number, rainMm: number | undefined): number {
  const fromCode = RAIN_CODE_LEVEL[code] ?? 0;
  // ~8 mm/h is already a downpour.
  const fromAmount = Number.isFinite(rainMm) ? Math.min(1, (rainMm as number) / 8) : 0;
  return fromCode === 0 && fromAmount === 0 ? 0 : Math.max(fromCode, fromAmount, 0.15);
}

/** 0..1 snow strength from the weather code and the last hour's snowfall (cm). */
export function snowLevel(code: number, snowCm: number | undefined): number {
  const fromCode = SNOW_CODE_LEVEL[code] ?? 0;
  const fromAmount = Number.isFinite(snowCm) ? Math.min(1, (snowCm as number) / 3) : 0;
  return fromCode === 0 && fromAmount === 0 ? 0 : Math.max(fromCode, fromAmount, 0.2);
}

/** Where precipitation falls: around the model, optionally not inside its footprint. */
export interface WeatherArea {
  centerX: number;
  centerZ: number;
  /** Half extent of the house footprint. */
  halfX: number;
  halfZ: number;
  /** Lowest point of the model (the ground the rain lands on). */
  groundY: number;
  /** Highest point of the model (rain starts above it). */
  topY: number;
  /** Floor plans have no roof: keep rain and snow out of the house. */
  excludeFootprint: boolean;
  /** Ring of weather around the footprint, in metres. */
  margin: number;
}

/** Ring of weather around a floor plan, in metres (the exterior model already includes its garden). */
export const PLAN_WEATHER_MARGIN = 14;

/**
 * Random ground point (x, z) for a drop: inside the house footprint grown by
 * the margin, and outside the footprint itself when it must stay dry.
 */
export function randomDropPoint(area: WeatherArea, rand: () => number = Math.random): { x: number; z: number } {
  const spanX = area.halfX + area.margin;
  const spanZ = area.halfZ + area.margin;
  for (let i = 0; i < 12; i++) {
    const x = (rand() * 2 - 1) * spanX;
    const z = (rand() * 2 - 1) * spanZ;
    if (!area.excludeFootprint || Math.abs(x) > area.halfX || Math.abs(z) > area.halfZ) {
      return { x: area.centerX + x, z: area.centerZ + z };
    }
  }
  // Unlucky draws (rare): use the band left or right of the house.
  const side = rand() < 0.5 ? -1 : 1;
  return { x: area.centerX + side * (area.halfX + rand() * area.margin), z: area.centerZ + (rand() * 2 - 1) * spanZ };
}

/** WMO thunderstorm codes (with or without hail). */
export function isThunderstorm(code: number): boolean {
  return code === 95 || code === 96 || code === 99;
}
