import type { CallContact, CardAction, CardColor, HAState, ScriptCard } from '../../types';
import type { HALike } from '../../services/haWebSocket';
import type { HAEntityOption } from '../EntityPicker';

/** The tap action of an action card; older cards only have an entity to `turn_on`. */
export function cardTapAction(card: ScriptCard): CardAction {
  return card.action ?? { service: 'turn_on', entityIds: card.entityId ? [card.entityId] : [] };
}

interface ServiceCall {
  domain: string;
  service: string;
  entityIds: string[];
}

/**
 * "domain.service" targets everything in one call; a bare service is split by
 * the targets' own domains (light.turn_off + switch.turn_off).
 */
export function planServiceCalls(action: CardAction): ServiceCall[] {
  const targets = action.entityIds.map(id => id.trim()).filter(Boolean);
  if (targets.length === 0) return [];
  const dot = action.service.indexOf('.');
  if (dot > 0) {
    return [{ domain: action.service.slice(0, dot), service: action.service.slice(dot + 1), entityIds: targets }];
  }
  const byDomain = new Map<string, string[]>();
  for (const id of targets) {
    const domain = id.split('.')[0];
    byDomain.set(domain, [...(byDomain.get(domain) ?? []), id]);
  }
  return [...byDomain].map(([domain, entityIds]) => ({ domain, service: action.service, entityIds }));
}

export async function runCardAction(ha: HALike, action: CardAction): Promise<void> {
  const calls = planServiceCalls(action);
  if (calls.length === 0) throw new Error('Action has no target');
  await Promise.all(calls.map(c =>
    ha.callService(c.domain, c.service, c.entityIds.length === 1 ? c.entityIds[0] : c.entityIds, action.data),
  ));
}

/** Entity whose state the tile shows: the followed entity, else the alarm it opens. */
export function cardFollowedEntity(card: ScriptCard): string | undefined {
  return card.stateEntityId || card.alarmEntityId || undefined;
}

const DEFAULT_ACTIVE_STATES = [
  'on', 'open', 'opening',
  'arming', 'pending', 'triggered',
  'armed_away', 'armed_home', 'armed_night', 'armed_vacation', 'armed_custom_bypass',
];

export function isCardActive(card: ScriptCard, state: HAState | undefined): boolean {
  if (!state) return false;
  const active = card.activeStates?.length ? card.activeStates : DEFAULT_ACTIVE_STATES;
  return active.includes(state.state);
}

const STATE_LABELS: Record<string, string> = {
  on: 'On',
  off: 'Off',
  open: 'Open',
  closed: 'Closed',
  opening: 'Opening…',
  closing: 'Closing…',
  disarmed: 'Disarmed',
  arming: 'Arming…',
  pending: 'Pending…',
  triggered: 'Triggered',
  armed_away: 'Armed away',
  armed_home: 'Armed home',
  armed_night: 'Armed night',
  armed_vacation: 'Armed vacation',
  armed_custom_bypass: 'Armed',
  unavailable: 'Unavailable',
  unknown: 'Unknown',
};

export function stateLabel(state: string): string {
  const label = STATE_LABELS[state];
  if (label) return label;
  const text = state.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** CSS color for a card tint; 'accent' follows the user's theme accent. */
export function cardColorVar(color: CardColor | undefined): string {
  return `var(--${!color || color === 'accent' ? 'accent' : color})`;
}

export const CARD_COLORS: CardColor[] = ['accent', 'blue', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'indigo'];

/** Common services offered in the editor; anything else can be typed as "domain.service". */
export const ACTION_SERVICES: { value: string; label: string }[] = [
  { value: 'turn_on', label: 'Turn on (scripts, scenes, switches…)' },
  { value: 'turn_off', label: 'Turn off' },
  { value: 'toggle', label: 'Toggle' },
  { value: 'cover.open_cover', label: 'Open covers' },
  { value: 'cover.close_cover', label: 'Close covers' },
  { value: 'alarm_control_panel.alarm_arm_away', label: 'Arm away' },
  { value: 'alarm_control_panel.alarm_arm_home', label: 'Arm home' },
  { value: 'alarm_control_panel.alarm_arm_night', label: 'Arm night' },
  { value: 'alarm_control_panel.alarm_trigger', label: 'Trigger alarm' },
  { value: 'script.turn_on', label: 'Run script (with variables)' },
];

/* ── Presets ── */

export interface ActionPreset {
  id: string;
  label: string;
  title: string;
  icon: string;
  color: CardColor;
  service: string;
  /** Picks default targets among the Home Assistant entities. */
  targets: (entities: HAEntityOption[]) => string[];
  stateEntity?: (entities: HAEntityOption[]) => string | undefined;
  activeStates?: string[];
  /** Makes the tap open the keypad sheet of this alarm panel instead of running the service. */
  alarm?: (entities: HAEntityOption[]) => string | undefined;
  /** Makes the tap offer these people to call instead of running the service. */
  contacts?: (entities: HAEntityOption[]) => CallContact[];
  /** Extra service data (e.g. script variables). */
  data?: Record<string, unknown>;
  /** Ask for the side panel PIN first (real alarms: no accidental trigger). */
  requirePin?: boolean;
}

const domainOf = (e: HAEntityOption) => e.entity_id.split('.')[0];
const text = (e: HAEntityOption) => `${e.entity_id} ${e.friendly_name ?? ''}`;

const PERIMETER = /p[eé]rim[eé]tr|p[eé]riph[eé]r|perimeter|ext[eé]rieur|outdoor/i;
/** Word-ish match so "spotify" or "slamp" don't count as lights. */
const LIGHT_WORD = /(^|[^a-z])(lights?|lumi[eè]res?|lamps?|lampes?|[eé]clairages?|spots?)([^a-z]|$)/i;
const TURNS_ON = /activ|(^|[^a-z])(arm|on)([^a-z]|$)/i;
const TURNS_OFF = /d[eé]sactiv|disarm|(^|[^a-z])(off|stop)([^a-z]|$)/i;
/** The setup's "perimeter alarm went off" reaction script. */
const TRIGGERED = /d[eé]clench|trigger/i;

function ofDomain(entities: HAEntityOption[], domain: string): HAEntityOption[] {
  return entities.filter(e => domainOf(e) === domain);
}

/** Lights plus switches named like lights (Fibaro relays, smart plugs driving a lamp). */
function lightLike(entities: HAEntityOption[]): string[] {
  return entities
    .filter(e => domainOf(e) === 'light' || (domainOf(e) === 'switch' && LIGHT_WORD.test(text(e))))
    .map(e => e.entity_id);
}

function mainAlarm(entities: HAEntityOption[]): string | undefined {
  const panels = ofDomain(entities, 'alarm_control_panel').filter(e => !PERIMETER.test(text(e)));
  return (panels.find(e => e.entity_id.includes('alarmo')) ?? panels[0])?.entity_id;
}

/** "Appeler Papa", "Call Grandma": the setup's own scripts that call someone. */
const CALLS_SOMEONE = /^(?:appeler|call)[\s_]+(?=\S)/i;
const CALL_WORD = /(^|[^a-z])(appel|call)([^a-z]|$)/i;

export function contactsFromScripts(entities: HAEntityOption[]): CallContact[] {
  return ofDomain(entities, 'script').flatMap(e => {
    const names = [e.friendly_name ?? '', e.entity_id.slice('script.'.length)];
    const name = names.find(n => CALLS_SOMEONE.test(n));
    if (!name) return [];
    const label = name.replace(CALLS_SOMEONE, '').replace(/_/g, ' ').trim();
    return [{ label: label.charAt(0).toUpperCase() + label.slice(1), entityId: e.entity_id }];
  });
}

export const ACTION_PRESETS: ActionPreset[] = [
  {
    id: 'call',
    label: 'Call someone',
    title: 'Call',
    icon: 'mdi:phone',
    color: 'green',
    service: 'turn_on',
    targets: () => [],
    contacts: contactsFromScripts,
    // The call state of the tablet itself: the phones of the people called have one too.
    stateEntity: es => ofDomain(es, 'sensor').find(e => CALL_WORD.test(text(e)) && /tablet/i.test(text(e)))?.entity_id,
    // Not "calling": VoIP Stack goes through it even when the microphone then fails.
    activeStates: ['in_call'],
  },
  {
    id: 'open_covers',
    label: 'Open all shutters',
    title: 'Open shutters',
    icon: 'mdi:window-shutter-open',
    color: 'teal',
    service: 'cover.open_cover',
    targets: es => ofDomain(es, 'cover').map(e => e.entity_id),
  },
  {
    id: 'close_covers',
    label: 'Close all shutters',
    title: 'Close shutters',
    icon: 'mdi:window-shutter',
    color: 'indigo',
    service: 'cover.close_cover',
    targets: es => ofDomain(es, 'cover').map(e => e.entity_id),
  },
  {
    id: 'perimeter_alarm',
    label: 'Perimeter alarm',
    title: 'Perimeter',
    icon: 'mdi:shield-home-outline',
    color: 'orange',
    service: 'turn_on',
    // Prefer the setup's own "activate" script over driving a panel directly.
    targets: es => {
      const script = ofDomain(es, 'script').find(e => PERIMETER.test(text(e)) && TURNS_ON.test(e.entity_id) && !TURNS_OFF.test(e.entity_id));
      return script ? [script.entity_id] : [];
    },
    stateEntity: es => ofDomain(es, 'input_boolean').find(e => PERIMETER.test(text(e)))?.entity_id,
    activeStates: ['on'],
  },
  {
    id: 'alarm_panel',
    label: 'Alarm keypad',
    title: 'Alarm',
    icon: 'mdi:shield-lock',
    color: 'red',
    service: 'turn_on',
    targets: () => [],
    alarm: mainAlarm,
  },
  {
    id: 'simulate_perimeter',
    label: 'Simulate perimeter alarm',
    title: 'Simulate perimeter',
    icon: 'mdi:alarm-light-outline',
    color: 'orange',
    // Runs the real reaction (shutters, flashing lights, phone alerts) as if a zone fired.
    service: 'script.turn_on',
    targets: es => {
      const script = ofDomain(es, 'script').find(e => PERIMETER.test(text(e)) && TRIGGERED.test(e.entity_id));
      return script ? [script.entity_id] : [];
    },
    data: { variables: { zone: 'Simulation', source: '3Dash' } },
    requirePin: true,
  },
  {
    id: 'simulate_alarm',
    label: 'Simulate alarm',
    title: 'Simulate alarm',
    icon: 'mdi:alarm-light',
    color: 'red',
    // Alarmo goes straight to "triggered" from any state (siren and all reactions).
    service: 'alarm_control_panel.alarm_trigger',
    targets: es => {
      const panel = mainAlarm(es);
      return panel ? [panel] : [];
    },
    stateEntity: mainAlarm,
    activeStates: ['triggered'],
    requirePin: true,
  },
  {
    id: 'lights_off',
    label: 'All lights off',
    title: 'All lights off',
    icon: 'mdi:lightbulb-group-off',
    color: 'yellow',
    service: 'turn_off',
    targets: lightLike,
  },
];
