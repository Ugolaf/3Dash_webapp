import type { HAState } from '../../types';

/** Arm modes, in the order the sheet shows them, with HA's AlarmControlPanelEntityFeature bit. */
export interface ArmMode {
  mode: 'away' | 'home' | 'night' | 'vacation' | 'custom_bypass';
  label: string;
  icon: string;
  feature: number;
}

const ARM_MODES: ArmMode[] = [
  { mode: 'away', label: 'Away', icon: 'mdi:shield-lock', feature: 2 },
  { mode: 'home', label: 'Home', icon: 'mdi:shield-home', feature: 1 },
  { mode: 'night', label: 'Night', icon: 'mdi:shield-moon', feature: 4 },
  { mode: 'vacation', label: 'Vacation', icon: 'mdi:shield-airplane', feature: 32 },
  { mode: 'custom_bypass', label: 'Custom', icon: 'mdi:security', feature: 16 },
];

export type AlarmCommand = { kind: 'arm'; mode: ArmMode['mode'] } | { kind: 'disarm' };

export function armModes(state: HAState | undefined): ArmMode[] {
  const features = Number(state?.attributes.supported_features ?? 0);
  return ARM_MODES.filter(m => (features & m.feature) !== 0);
}

export function isDisarmed(state: HAState | undefined): boolean {
  return state?.state === 'disarmed';
}

export function commandService(command: AlarmCommand): string {
  return command.kind === 'disarm' ? 'alarm_disarm' : `alarm_arm_${command.mode}`;
}

/**
 * Code input the command needs, from what the panel reports right now. Alarmo
 * only fills `code_format` while a code is required (armed + disarm code);
 * other panels keep it fixed and use `code_arm_required` for arming.
 */
export function codeFormatFor(state: HAState | undefined, kind: AlarmCommand['kind']): 'number' | 'text' | null {
  const format = state?.attributes.code_format;
  if (format !== 'number' && format !== 'text') return null;
  if (kind === 'arm' && state?.attributes.code_arm_required === false) return null;
  return format;
}

/** Seconds left of the exit (arming) or entry (pending) delay, or null when none runs. */
export function remainingDelay(state: HAState | undefined, nowMs: number): number | null {
  if (!state || (state.state !== 'arming' && state.state !== 'pending')) return null;
  const delay = Number(state.attributes.delay);
  if (!Number.isFinite(delay) || delay <= 0) return null;
  const since = state.last_changed ? Date.parse(state.last_changed) : NaN;
  if (!Number.isFinite(since)) return delay;
  // Clamp both ways: the device clock may run a little ahead of or behind HA's.
  return Math.min(delay, Math.max(0, Math.ceil(delay - (nowMs - since) / 1000)));
}

/** Sensors that blocked arming (Alarmo reports them as `open_sensors`). */
export function openSensorIds(state: HAState | undefined): string[] {
  const sensors = state?.attributes.open_sensors;
  if (Array.isArray(sensors)) return sensors.filter((s): s is string => typeof s === 'string');
  if (sensors && typeof sensors === 'object') return Object.keys(sensors);
  return [];
}

/**
 * Whether the panel moved the way the command asked. Alarmo answers a wrong
 * code or a blocked arming with a successful call and an unchanged state.
 */
export function commandTookEffect(command: AlarmCommand, state: HAState | undefined): boolean {
  if (!state) return false;
  return command.kind === 'disarm' ? state.state === 'disarmed' : state.state !== 'disarmed';
}
