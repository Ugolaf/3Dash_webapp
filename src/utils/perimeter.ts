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
