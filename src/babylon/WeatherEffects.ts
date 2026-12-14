import {
  ParticleSystem,
  Ray,
  Vector3,
  Color4,
  DynamicTexture,
  type Particle,
  type Scene,
  type ShadowGenerator,
  type HemisphericLight,
} from '@babylonjs/core';
import type { WeatherData } from '../services/weatherApi';
import { isThunderstorm, rainLevel, randomDropPoint, snowLevel, windVelocity, type WeatherArea, type WindVector } from '../utils/weather';

/** Rain at terminal velocity (m/s): long straight streaks. */
const RAIN_FALL_SPEED = 13;
const RAIN_MAX_RATE = 2200;
/** Drizzle: the lightest rain still shown. */
const RAIN_MIN_RATE = 250;
/** Share of drops that throw a visible splash on the ground. */
const SPLASH_RATIO = 0.2;
const SNOW_FALL_SPEED = 1.1;
const SNOW_MAX_RATE = 420;
/** Rain starts this far above the roof; snow a little lower so it reaches the ground sooner. */
const RAIN_START_ABOVE = 6;
const SNOW_START_ABOVE = 4;
/** How much of the wind speed tilts rain / pushes snow, and the steepest tilt allowed. */
const RAIN_WIND_FACTOR = 0.8;
const SNOW_WIND_FACTOR = 0.9;
const MAX_RAIN_TILT = Math.tan((40 * Math.PI) / 180);

const DEFAULT_AREA: WeatherArea = {
  centerX: 0, centerZ: 0, halfX: 8, halfZ: 8, groundY: 0, topY: 6, excludeFootprint: false, margin: 10,
};

export interface WeatherEffectsContext {
  updateWeather(data: WeatherData): number;
  /** Re-point the cloud-shadow softening at a new sun generator (floor switch). */
  setShadowGenerator(gen: ShadowGenerator | undefined): void;
  /** Fit rain and snow to the model on screen (floor switch). */
  setArea(area: WeatherArea): void;
  dispose(): void;
}

export interface WeatherEffectsOptions {
  /** House north offset (degrees), so the real wind blows the right way. */
  getNorthOffset?: () => number;
}

/** Procedural rain streak: bright core fading at both ends and sides. */
function createRainTexture(scene: Scene): DynamicTexture {
  const w = 16;
  const h = 128;
  const dt = new DynamicTexture('rainTex', { width: w, height: h }, scene, false);
  const ctx = dt.getContext();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.8, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(w / 2 - 3, 0, 6, h);
  ctx.fillRect(w / 2 - 1, 0, 2, h);
  dt.hasAlpha = true;
  dt.update();
  return dt;
}

/** Procedural ring: a splash ripple spreading on the ground. */
function createRingTexture(scene: Scene): DynamicTexture {
  const size = 64;
  const dt = new DynamicTexture('splashTex', size, scene, false);
  const ctx = dt.getContext();
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255,255,255,1)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 5, 0, Math.PI * 2);
  ctx.stroke();
  dt.hasAlpha = true;
  dt.update();
  return dt;
}

/** Procedural soft dot, used for snowflakes. */
function createDotTexture(scene: Scene, name: string): DynamicTexture {
  const size = 32;
  const dt = new DynamicTexture(name, size, scene, false);
  const ctx = dt.getContext();
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  dt.hasAlpha = true;
  dt.update();
  return dt;
}

function tint(sys: ParticleSystem, r: number, g: number, b: number, a: number) {
  sys.color1 = new Color4(r, g, b, a);
  sys.color2 = new Color4(r, g, b, a * 0.75);
  sys.colorDead = new Color4(r, g, b, 0);
}

export function createWeatherEffects(
  scene: Scene,
  shadowGen?: ShadowGenerator,
  options: WeatherEffectsOptions = {},
): WeatherEffectsContext {
  let currentShadowGen = shadowGen;
  let area: WeatherArea = DEFAULT_AREA;
  /** Height of the visible ground where drops land (a lawn's top, not the model's bottom). */
  let surfaceY = DEFAULT_AREA.groundY;
  let wind: WindVector = { x: 0, z: 0 };
  // Per-system motion, refreshed when the wind or the area changes.
  const rainVel = new Vector3(0, -RAIN_FALL_SPEED, 0);
  const snowVel = new Vector3(0, -SNOW_FALL_SPEED, 0);
  let rainLife = 1;
  let snowLife = 10;

  // Custom emitters place every particle in world space themselves.
  const origin = Vector3.Zero();

  // --- Rain: long streaks stretched along their velocity ---
  const rain = new ParticleSystem('rain', 5000, scene);
  const rainTex = createRainTexture(scene);
  rain.particleTexture = rainTex;
  rain.emitter = origin;
  rain.minSize = 0.04;
  rain.maxSize = 0.06;
  rain.minScaleX = 1;
  rain.maxScaleX = 1;
  rain.minScaleY = 7;
  rain.maxScaleY = 11;
  rain.minEmitPower = 1;
  rain.maxEmitPower = 1;
  rain.gravity = Vector3.Zero();
  rain.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  rain.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
  rain.emitRate = 0;
  rain.startPositionFunction = (_m, pos: Vector3) => {
    // Start upwind of a ground point so the drop lands on it.
    const p = randomDropPoint(area);
    pos.copyFromFloats(p.x - rainVel.x * rainLife, area.topY + RAIN_START_ABOVE, p.z - rainVel.z * rainLife);
  };
  rain.startDirectionFunction = (_m, dir: Vector3) => {
    dir.copyFrom(rainVel);
  };

  // --- Splashes: ripples spreading on the ground where it rains ---
  const splash = new ParticleSystem('rainSplash', 900, scene);
  const splashTex = createRingTexture(scene);
  splash.particleTexture = splashTex;
  splash.emitter = origin;
  splash.minLifeTime = 0.3;
  splash.maxLifeTime = 0.5;
  splash.minEmitPower = 0;
  splash.maxEmitPower = 0;
  splash.gravity = Vector3.Zero();
  // Ripple grows from a dot to ~35 cm while it fades (colorDead).
  splash.addSizeGradient(0, 0.05, 0.07);
  splash.addSizeGradient(1, 0.3, 0.4);
  splash.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  splash.emitRate = 0;
  splash.startPositionFunction = (_m, pos: Vector3) => {
    // Same ground as the rain; on a plan that keeps them out of the rooms.
    const p = randomDropPoint(area);
    pos.copyFromFloats(p.x, surfaceY + 0.03, p.z);
  };

  // --- Snow: slow flakes drifting with the wind ---
  const snow = new ParticleSystem('snow', 5000, scene);
  const snowTex = createDotTexture(scene, 'snowTex');
  snow.particleTexture = snowTex;
  snow.emitter = origin;
  snow.minSize = 0.08;
  snow.maxSize = 0.18;
  snow.minEmitPower = 1;
  snow.maxEmitPower = 1;
  snow.gravity = Vector3.Zero();
  snow.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  snow.emitRate = 0;
  snow.minAngularSpeed = -0.5;
  snow.maxAngularSpeed = 0.5;
  snow.startPositionFunction = (_m, pos: Vector3) => {
    const p = randomDropPoint(area);
    pos.copyFromFloats(p.x - snowVel.x * snowLife, area.topY + SNOW_START_ABOVE, p.z - snowVel.z * snowLife);
  };
  snow.startDirectionFunction = (_m, dir: Vector3, particle: Particle) => {
    // A little flutter around the wind so flakes don't fall in lockstep.
    dir.copyFromFloats(
      snowVel.x + (Math.random() - 0.5) * 0.5,
      snowVel.y * (0.85 + Math.random() * 0.3),
      snowVel.z + (Math.random() - 0.5) * 0.5,
    );
    particle.angle = Math.random() * Math.PI * 2;
  };

  /** Fall speeds, wind push and lifetimes for the current area and wind. */
  function applyMotion() {
    let wx = wind.x * RAIN_WIND_FACTOR;
    let wz = wind.z * RAIN_WIND_FACTOR;
    const maxSide = RAIN_FALL_SPEED * MAX_RAIN_TILT;
    const side = Math.hypot(wx, wz);
    if (side > maxSide) {
      wx *= maxSide / side;
      wz *= maxSide / side;
    }
    rainVel.copyFromFloats(wx, -RAIN_FALL_SPEED, wz);
    rainLife = (area.topY + RAIN_START_ABOVE - surfaceY) / RAIN_FALL_SPEED;
    rain.minLifeTime = rainLife;
    rain.maxLifeTime = rainLife;

    snowVel.copyFromFloats(wind.x * SNOW_WIND_FACTOR, -SNOW_FALL_SPEED, wind.z * SNOW_WIND_FACTOR);
    snowLife = (area.topY + SNOW_START_ABOVE - surfaceY) / SNOW_FALL_SPEED;
    // Flakes fall at 85–115 % of the base speed: the slowest still reach the ground.
    snow.minLifeTime = snowLife / 1.15;
    snow.maxLifeTime = snowLife / 0.85;
  }
  applyMotion();

  // --- Lightning: short double flashes on the ambient light during storms ---
  const hemi = scene.getLightByName('hemi') as HemisphericLight | null;
  let stormTimer: number | null = null;
  const flashTimers = new Set<number>();

  function later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => { flashTimers.delete(id); fn(); }, ms);
    flashTimers.add(id);
  }

  function flash() {
    if (!hemi) return;
    // Pulses on top of whatever the sun controller set; each one restores
    // the light only if nothing else changed it meanwhile.
    const pulses = Math.random() < 0.6 ? [[2.6, 70], [0, 60], [1.6, 110]] : [[2.2, 90]];
    let at = 0;
    for (const [boost, ms] of pulses) {
      later(() => {
        if (boost === 0) return;
        const base = hemi.intensity;
        const lit = base + boost;
        hemi.intensity = lit;
        later(() => { if (hemi.intensity === lit) hemi.intensity = base; }, ms);
      }, at);
      at += ms + 20;
    }
  }

  function setStorm(on: boolean) {
    if (on && stormTimer === null) {
      const next = () => {
        stormTimer = window.setTimeout(() => { flash(); next(); }, 4000 + Math.random() * 9000);
      };
      // First strike soon after the storm starts, so it is noticed.
      stormTimer = window.setTimeout(() => { flash(); next(); }, 1200);
    } else if (!on && stormTimer !== null) {
      clearTimeout(stormTimer);
      stormTimer = null;
    }
  }

  let rainActive = false;
  let snowActive = false;
  const stopTimers: number[] = [];

  function updateWeather(data: WeatherData): number {
    // Light theme needs darker particles to stay visible on a pale background.
    const bg = scene.clearColor;
    const isLight = (bg.r + bg.g + bg.b) / 3 > 0.5;
    // Rain is blue rather than white so it also reads over the pale model and ground.
    if (isLight) {
      tint(rain, 0.12, 0.3, 0.62, 0.7);
      tint(splash, 0.12, 0.3, 0.62, 0.85);
      tint(snow, 0.55, 0.6, 0.75, 0.95);
    } else {
      tint(rain, 0.5, 0.7, 1, 0.75);
      tint(splash, 0.45, 0.68, 1, 0.95);
      tint(snow, 1, 1, 1, 0.9);
    }

    wind = windVelocity(data.wind_speed_10m, data.wind_direction_10m, options.getNorthOffset?.() ?? 0);
    applyMotion();

    const rainAmount = rainLevel(data.weather_code, data.rain);
    const snowAmount = snowLevel(data.weather_code, data.snowfall);

    // --- Rain + splashes ---
    if (rainAmount > 0) {
      if (!rainActive) {
        rain.start();
        splash.start();
        rainActive = true;
      }
      rain.emitRate = RAIN_MIN_RATE + rainAmount * (RAIN_MAX_RATE - RAIN_MIN_RATE);
      splash.emitRate = rain.emitRate * SPLASH_RATIO;
    } else if (rainActive) {
      rain.emitRate = 0;
      splash.emitRate = 0;
      stopTimers.push(window.setTimeout(() => { if (!rainActive) { rain.stop(); splash.stop(); } }, 2000));
      rainActive = false;
    }

    // --- Snow ---
    if (snowAmount > 0) {
      if (!snowActive) {
        snow.start();
        snowActive = true;
      }
      snow.emitRate = 60 + snowAmount * (SNOW_MAX_RATE - 60);
    } else if (snowActive) {
      snow.emitRate = 0;
      stopTimers.push(window.setTimeout(() => { if (!snowActive) snow.stop(); }, 5000));
      snowActive = false;
    }

    setStorm(isThunderstorm(data.weather_code));

    // --- Shadow softening when cloudy ---
    if (currentShadowGen) {
      currentShadowGen.darkness = (data.cloud_cover / 100) * 0.7;
      currentShadowGen.normalBias = 0.02 + (data.cloud_cover / 100) * 0.08;
    }

    // --- Cloud cover factor ---
    // 0% cloud → 1.0, 100% cloud → 0.6
    return 1 - (data.cloud_cover / 100) * 0.4;
  }

  /**
   * Sample where drops land: cast a few rays down over the rain area and keep
   * the median hit, so a ground slab or the floor grid is used instead of the
   * model's lowest point. Invisible hitboxes (visibility 0) are ignored.
   */
  function measureSurface(): number {
    const hits: number[] = [];
    const length = area.topY - area.groundY + 30;
    for (let i = 0; i < 15; i++) {
      const p = randomDropPoint(area);
      const ray = new Ray(new Vector3(p.x, area.topY + 10, p.z), new Vector3(0, -1, 0), length);
      const pick = scene.pickWithRay(ray, m => m.isEnabled() && m.isVisible && m.visibility > 0);
      if (pick?.hit && pick.pickedPoint) hits.push(pick.pickedPoint.y);
    }
    if (hits.length === 0) return area.groundY;
    hits.sort((a, b) => a - b);
    return hits[Math.floor(hits.length / 2)];
  }

  function setArea(next: WeatherArea) {
    area = next;
    surfaceY = next.groundY;
    applyMotion();
    // Measure once the new model has rendered and its world matrices are final.
    scene.onAfterRenderObservable.addOnce(() => {
      if (area !== next) return;
      surfaceY = measureSurface();
      applyMotion();
    });
  }

  function dispose() {
    setStorm(false);
    for (const id of flashTimers) clearTimeout(id);
    flashTimers.clear();
    for (const id of stopTimers) clearTimeout(id);
    rain.dispose();
    splash.dispose();
    snow.dispose();
    rainTex.dispose();
    splashTex.dispose();
    snowTex.dispose();
  }

  function setShadowGenerator(gen: ShadowGenerator | undefined) {
    currentShadowGen = gen;
  }

  return { updateWeather, setShadowGenerator, setArea, dispose };
}
