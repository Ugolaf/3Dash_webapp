import type { HAState, LightPosition } from '../types';

/** Narrowest sector the editor allows (10°): thinner fans are unreadable from the overview. */
export const MIN_ZONE_ANGLE = Math.PI / 18;
export const MAX_ZONE_ANGLE = 2 * Math.PI;
/** Smallest radius drawn, so a zero/NaN range never produces a degenerate mesh. */
export const MIN_ZONE_RANGE = 0.5;

/** How long a doorbell zone pulses after a ring. */
export const DOORBELL_PULSE_MS = 30_000;
/** How long the doorbell banner stays up if nobody dismisses it. */
export const DOORBELL_BANNER_MS = 60_000;
/** An event older than this (or this far ahead, for clock skew) is a replay, not a ring. */
export const EVENT_FRESH_MS = 60_000;

/**
 * True for any state that means "the perimeter is watching": input_boolean 'on',
 * every alarm_control_panel 'armed_*', plus the exit delay ('arming'), the entry
 * delay ('pending') and 'triggered' — the zones matter most in those moments.
 */
export function isArmedState(state: string | undefined): boolean {
  if (!state) return false;
  return state === 'on' || state.startsWith('armed_') || state === 'arming' || state === 'pending' || state === 'triggered';
}

/** Armed when any configured source is armed; sources with no known state are ignored. */
export function isPerimeterArmed(
  armedBy: readonly string[] | undefined,
  states: Readonly<Record<string, HAState | undefined>>,
): boolean {
  if (!armedBy) return false;
  return armedBy.some((id) => isArmedState(states[id]?.state));
}

/** Doorbells are HA event entities; every other domain is an on/off detector. */
export function isEventEntity(entityId: string): boolean {
  return entityId.startsWith('event.');
}

export interface ZoneVisual {
  /** Hex color (#rrggbb). */
  color: string;
  /** Peak opacity of the sector fill. */
  alpha: number;
  /** Pulse frequency; 0 = static. */
  pulseHz: number;
}

// Apple system colors (dark appearance), matching the Liquid Glass tokens in App.css.
const ZONE_VISUALS: Record<'quiet' | 'seen' | 'armed' | 'intrusion', ZoneVisual> = {
  quiet: { color: '#8e8e93', alpha: 0.14, pulseHz: 0 },
  seen: { color: '#64d2ff', alpha: 0.38, pulseHz: 1.2 },
  armed: { color: '#ff9f0a', alpha: 0.24, pulseHz: 0 },
  intrusion: { color: '#ff453a', alpha: 0.5, pulseHz: 2.5 },
};

/** Look of a zone from the perimeter arming and whether its detector currently fires. */
export function resolveZoneVisual(armed: boolean, active: boolean): ZoneVisual {
  if (armed) return active ? ZONE_VISUALS.intrusion : ZONE_VISUALS.armed;
  return active ? ZONE_VISUALS.seen : ZONE_VISUALS.quiet;
}

/**
 * An HA event entity's state is the ISO time of its last event. A ring is "fresh"
 * when that time changed and is recent — so the initial state dump or a reconnect
 * replaying an old ring never pops the banner.
 */
export function isFreshEvent(
  prev: HAState | undefined,
  next: HAState | undefined,
  nowMs: number,
  maxAgeMs: number = EVENT_FRESH_MS,
): boolean {
  if (!next) return false;
  if (prev && prev.state === next.state) return false;
  const firedAt = Date.parse(next.state);
  if (!Number.isFinite(firedAt)) return false;
  return Math.abs(nowMs - firedAt) <= maxAgeMs;
}

const HA_DURATION = /^(?:(\d+) days?, )?(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/;

/** Parses Python's timedelta text as HA sends it ("0:05:00", "1 day, 0:00:10"), in ms. */
export function parseHADuration(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = HA_DURATION.exec(value.trim());
  if (!m) return null;
  const days = m[1] ? Number(m[1]) : 0;
  const seconds = ((days * 24 + Number(m[2])) * 60 + Number(m[3])) * 60 + Number(m[4]);
  return Math.round(seconds * 1000);
}

/**
 * Time left on an HA timer, or null when it isn't running. Active timers count down to
 * `finishes_at`; older cores without it fall back to `remaining` minus the time since the
 * last state change. A paused timer is frozen on `remaining`.
 */
export function timerRemainingMs(state: HAState | undefined, nowMs: number): number | null {
  if (!state) return null;
  if (state.state === 'paused') return parseHADuration(state.attributes.remaining);
  if (state.state !== 'active') return null;

  const finishesAt = typeof state.attributes.finishes_at === 'string' ? Date.parse(state.attributes.finishes_at) : NaN;
  if (Number.isFinite(finishesAt)) return Math.max(0, finishesAt - nowMs);

  const remaining = parseHADuration(state.attributes.remaining);
  const startedAt = state.last_changed ? Date.parse(state.last_changed) : NaN;
  if (remaining === null || !Number.isFinite(startedAt)) return null;
  return Math.max(0, remaining - (nowMs - startedAt));
}

/** "m:ss", or "h:mm:ss" past an hour. Rounds up so "0:00" only shows when time is out. */
export function formatCountdown(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/**
 * Arc of a sector in local space, centred on +Z: points from −angle/2 to +angle/2 at
 * `range` from the apex. The apex itself is not included (the mesh adds it).
 */
export function sectorArc(angle: number, range: number, maxSegmentRad: number = Math.PI / 24): Array<{ x: number; z: number }> {
  const a = Number.isFinite(angle) ? Math.min(MAX_ZONE_ANGLE, Math.max(MIN_ZONE_ANGLE, angle)) : MIN_ZONE_ANGLE;
  const r = Number.isFinite(range) && range > MIN_ZONE_RANGE ? range : MIN_ZONE_RANGE;
  const n = Math.max(2, Math.ceil(a / maxSegmentRad));
  const points: Array<{ x: number; z: number }> = [];
  for (let i = 0; i <= n; i++) {
    const theta = -a / 2 + (i * a) / n;
    points.push({ x: r * Math.sin(theta), z: r * Math.cos(theta) });
  }
  return points;
}

/** Ray spacing when walls cut the fan: 2° keeps wall corners crisp at a few metres. */
export const OCCLUSION_SEGMENT_RAD = Math.PI / 90;

/**
 * Sector arc where each direction stops at the first obstacle, the way a detector
 * cannot see through a wall. `hitDistance` gets a unit direction in local space
 * (centred on +Z, like sectorArc) and the full radius, and returns the distance to
 * the first wall or null when the way is clear.
 */
export function occludedSectorArc(
  angle: number,
  range: number,
  hitDistance: (dirX: number, dirZ: number, maxDistance: number) => number | null,
  maxSegmentRad: number = OCCLUSION_SEGMENT_RAD,
): Array<{ x: number; z: number }> {
  return sectorArc(angle, range, maxSegmentRad).map((p) => {
    const r = Math.hypot(p.x, p.z);
    const dirX = p.x / r;
    const dirZ = p.z / r;
    const hit = hitDistance(dirX, dirZ, r);
    const d = hit === null || !Number.isFinite(hit) ? r : Math.min(r, Math.max(0, hit));
    return { x: dirX * d, z: dirZ * d };
  });
}

type Vec3 = readonly [number, number, number];
const PLANE_EPS = 1e-9;

/**
 * Where a triangle crosses the horizontal plane y = h, as a 2D segment [x1, z1, x2, z2]
 * in the XZ plane, or null when it does not cross it (flat triangles in the plane
 * included: a floor at exactly that height is not a wall).
 */
export function sliceTriangleAtHeight(a: Vec3, b: Vec3, c: Vec3, h: number): [number, number, number, number] | null {
  const verts = [a, b, c];
  const d = verts.map((v) => v[1] - h);
  if (d.every((x) => Math.abs(x) <= PLANE_EPS)) return null;

  const pts: Array<[number, number]> = [];
  const add = (x: number, z: number) => {
    if (!pts.some(([px, pz]) => Math.abs(px - x) < 1e-9 && Math.abs(pz - z) < 1e-9)) pts.push([x, z]);
  };
  for (let i = 0; i < 3; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % 3];
    const dp = d[i];
    const dq = d[(i + 1) % 3];
    if (Math.abs(dp) <= PLANE_EPS) {
      add(p[0], p[2]);
    } else if ((dp < 0 && dq > PLANE_EPS) || (dp > 0 && dq < -PLANE_EPS)) {
      const t = dp / (dp - dq);
      add(p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t);
    }
  }
  if (pts.length < 2) return null;
  return [pts[0][0], pts[0][1], pts[1][0], pts[1][1]];
}

/**
 * Distance along a 2D ray (origin, unit direction) to the nearest wall segment, or null
 * when none is hit within maxDistance. Hits closer than minDistance are skipped so a
 * detector mounted on (or slightly inside) its own wall still sees outward.
 * `segments` is flat: [x1, z1, x2, z2, x1, z1, …].
 */
export function raySegmentDistance2D(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  segments: ArrayLike<number>,
  maxDistance: number,
  minDistance = 0,
): number | null {
  let best: number | null = null;
  for (let i = 0; i + 3 < segments.length; i += 4) {
    const x1 = segments[i];
    const z1 = segments[i + 1];
    const ex = segments[i + 2] - x1;
    const ez = segments[i + 3] - z1;
    const denom = dx * ez - dz * ex;
    if (Math.abs(denom) < 1e-12) continue; // parallel: a ray grazing a wall is not blocked
    const wx = x1 - ox;
    const wz = z1 - oz;
    const t = (wx * ez - wz * ex) / denom;
    const u = (wx * dz - wz * dx) / denom;
    if (u < 0 || u > 1 || t < minDistance || t > maxDistance) continue;
    if (best === null || t < best) best = t;
  }
  return best;
}

/** Point at fraction `t` (0–1) of a polyline's length; null for an empty path. */
export function pointAlongPath(points: readonly LightPosition[], t: number): LightPosition | null {
  if (points.length === 0) return null;
  const first = points[0];
  if (points.length === 1) return { x: first.x, y: first.y, z: first.z };

  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    lengths.push(len);
    total += len;
  }
  if (total === 0) return { x: first.x, y: first.y, z: first.z };

  const target = Math.min(1, Math.max(0, t)) * total;
  let walked = 0;
  for (let i = 0; i < lengths.length; i++) {
    const len = lengths[i];
    if (len > 0 && walked + len >= target) {
      const f = (target - walked) / len;
      const a = points[i];
      const b = points[i + 1];
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
    }
    walked += len;
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y, z: last.z };
}

const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;

/** Comma-separated entity ids typed in Settings → a clean, de-duplicated list of valid ids. */
export function parseEntityList(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(',')) {
    const id = raw.trim();
    if (ENTITY_ID.test(id) && !out.includes(id)) out.push(id);
  }
  return out;
}
