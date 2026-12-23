export interface LightSize {
  diameter?: number;
  width?: number;
  height?: number;
  depth?: number;
}

export interface LightPosition {
  x: number;
  y: number;
  z: number;
}

export type LightType = 'toggle' | 'dimmeable' | 'warmCold' | 'rgb' | 'rgbw' | 'remote';

export interface RemoteButton {
  entityId: string;
  label: string;
  /** Visual group heading in the remote modal (e.g., "Power", "Scenes"). */
  group?: string;
  /** Hex color to render on the 3D light when this mode is active (e.g., "#ef4444"). */
  color?: string;
}

export interface LightPart {
  shape: 'sphere' | 'cube';
  size: LightSize;
  position: LightPosition;
}

export interface HitboxConfig {
  shape: 'sphere' | 'cube';
  size: LightSize;
  /** Hitbox position. If undefined, defaults to the light's position. */
  position?: LightPosition;
}

export interface LightConfig {
  entityId: string;
  label: string;
  type: LightType;
  shape?: 'sphere' | 'cube';
  size?: LightSize;
  position: LightPosition;
  /** Base color temperature in Kelvin (2000-6500). Used as default color for toggle/dimmeable lights. */
  warmth?: number;
  /** Intensity multiplier for the 3D point light (0.1–1000, default 1). Applies to all light types. */
  brightness?: number;
  /** Multiple sub-shapes for this light. When defined, top-level shape/size are ignored. */
  parts?: LightPart[];
  /** Custom hitbox for click detection. If undefined, the bulb mesh is used as the hitbox. */
  hitbox?: HitboxConfig;
  /** Group ID this light belongs to (references LightGroup.id). Undefined = ungrouped. */
  group?: string;
  /** Buttons for 'remote' type lights (IR remote simulation via ESPHome). */
  remoteButtons?: RemoteButton[];
  /** Entity ID of a HA sensor that reports the current mode (e.g., text_sensor from ESPHome). */
  modeEntityId?: string;
  /** Secondary entity ID to toggle on double-tap (e.g., a fan entity attached to a ceiling light). */
  doubleTapEntityId?: string;
}

export interface LightGroup {
  id: string;
  name: string;
}

// --- Roller Shutters (covers) ---

export interface CoverConfig {
  /** HA cover entity ID (e.g. cover.living_bay_left). */
  entityId: string;
  label: string;
  /** Center of the window opening (world coordinates). */
  position: LightPosition;
  /** Outward-facing wall normal (unit vector) — the shutter is mounted on this side. */
  normal: LightPosition;
  /** Window opening width in world units. */
  width: number;
  /** Window opening height in world units. */
  height: number;
}

// --- Cameras (dome CCTV) ---

export interface CameraConfig {
  id: string;
  /** HA camera entity ID (e.g. camera.front_door). */
  entityId: string;
  label: string;
  /** Mount point (world coordinates) — on a ceiling or a wall. */
  position: LightPosition;
  /** Yaw rotation in radians (aiming direction). Default 0. */
  rotationY?: number;
  /** Pitch in radians: 0 = ceiling (dome down), ~π/2 = wall (dome horizontal). */
  tilt?: number;
}

// --- Climate (wall-mounted split AC units) ---

export interface ClimateConfig {
  id: string;
  /** HA climate entity ID (e.g. climate.living_room). */
  entityId: string;
  label: string;
  /** Mount point on the wall (world coordinates): center of the unit's back face. */
  position: LightPosition;
  /** Yaw in radians — the unit's front (and its airflow) faces local +Z. Default 0. */
  rotationY?: number;
}

// --- Room sensors (floating temperature labels) ---

export interface RoomSensorConfig {
  id: string;
  /** Room name shown on the label (e.g. "Living room"). */
  label: string;
  /** HA temperature sensor (e.g. sensor.living_room_temperature). */
  temperatureEntityId: string;
  /** Optional HA humidity sensor, shown under the temperature. */
  humidityEntityId?: string;
  /** Floor point at the room center (world coordinates); the label floats above it. */
  position: LightPosition;
  /** Radius (m) of the soft temperature-colored glow on the floor. 0 disables it. Default 1.5. */
  tintRadius?: number;
  /** Label size multiplier (0.1–2). Default 1; distance auto-scaling still applies on top. */
  labelScale?: number;
  /** Optional climate config id in the same room — the modal links to its controls. */
  climateId?: string;
}

// --- Shadow Walls (invisible roof / sun blockers) ---

export interface ShadowWallConfig {
  id: string;
  label: string;
  position: LightPosition;
  size: { width: number; height: number; depth: number };
}

// --- Wall Displays ---

export type DisplayAnimation = 'spin' | 'pulse' | 'glow' | 'bounce' | 'flash';

export interface DisplayCondition {
  /** Value to match (e.g., 'heat', 'idle', 'on', 'off'). */
  state: string;
  /** Attribute name to match against instead of entity .state (e.g., 'hvac_action'). */
  attribute?: string;
  /** Text color when this condition matches. */
  color?: string;
  /** Override display label when this condition matches. */
  label?: string;
  /** Lucide icon name to display instead of text (e.g., 'Flame', 'Snowflake', 'Power'). */
  icon?: string;
  /** Override display background color when this condition matches. */
  backgroundColor?: string;
  /** Animation to apply when this condition matches. */
  animation?: DisplayAnimation;
}

export interface DisplaySource {
  entityId: string;
  label?: string;
  unit?: string;
  precision?: number;
  /** Per-source overrides (fall back to display-level defaults). */
  color?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  /** Conditional styling rules evaluated against entity state. */
  conditions?: DisplayCondition[];
}

export type TextAlign = 'left' | 'center' | 'right';

export interface DisplayConfig {
  id: string;
  label: string;
  sources: DisplaySource[];
  position: LightPosition;
  /** Wall face normal (unit vector) — display faces outward along this direction. */
  normal: LightPosition;
  width: number;
  height: number;
  /** Default font size for sources that don't override it. */
  fontSize?: number;
  /** Default font weight for sources that don't override it. */
  fontWeight?: 'normal' | 'bold';
  /** Default text color for sources that don't override it. */
  color?: string;
  textAlign?: TextAlign;
  backgroundColor?: string;
  opacity?: number;
  /** Mirror the texture horizontally. */
  mirrorH?: boolean;
  /** Mirror the texture vertically. */
  mirrorV?: boolean;
  /** Allow clicking this display to open a detail modal. */
  clickable?: boolean;
  /** Default animation for this display (can be overridden per-condition). */
  animation?: DisplayAnimation;
}

export interface OnboardingState {
  completed: boolean;
}

// --- Alarm (scene-wide red blink driven by an HA state) ---

export interface AlarmConfig {
  /** HA entity to watch (e.g. alarm_control_panel.home, binary_sensor.alarm). */
  entityId: string;
  /** States that mean the alarm is active/triggered. Defaults to ['triggered']. */
  activeStates?: string[];
}

// --- Perimeter (outdoor detection zones, doorbell, gate path) ---

/**
 * Ground sector fanning out from a detector. The bound entity's domain picks the
 * behaviour: `event.*` (a doorbell) pulses for a while after each new event and
 * raises the doorbell banner; anything else (binary_sensor.*) is lit while 'on'.
 */
export interface PerimeterZoneConfig {
  id: string;
  label: string;
  entityId: string;
  /** Sector apex on the ground (world coordinates). */
  position: LightPosition;
  /** Facing yaw in radians; 0 points the sector along +Z. */
  rotationY: number;
  /** Full opening angle in radians; 2π draws a full disc (360° cameras). */
  angle: number;
  /** Radius in metres. */
  range: number;
  /** Camera opened when the zone, or its doorbell banner, is tapped. */
  cameraEntityId?: string;
}

/** Path drawn on the ground while an HA timer runs (e.g. authorised gate passage). */
export interface GatePathConfig {
  id: string;
  label: string;
  timerEntityId: string;
  /** Ground points in walking order (gate first); drawn once there are two. */
  points: LightPosition[];
}

/** App-wide perimeter settings. */
export interface PerimeterConfig {
  /** Entities that arm the zones (input_boolean, alarm_control_panel…): armed if any is. */
  armedBy: string[];
}

// --- Floors & Staircases (multi-floor navigation) ---

export interface StaircaseConfig {
  id: string;
  /** Visual style and travel direction. */
  style: 'up' | 'down';
  /** Floor this staircase navigates TO when clicked (FloorConfig.id). */
  targetFloorId: string;
  /** Base position (world coordinates) where the staircase sits on this floor. */
  position: LightPosition;
  /** Yaw rotation in radians (facing direction). Default 0. */
  rotationY?: number;
  /** Optional label shown in the editor / on hover. */
  label?: string;
}

/**
 * A single floor of the building: its own model plus its own entities.
 * When AppConfig.floors is absent, the legacy top-level arrays act as one
 * implicit floor (see getFloors in utils/floors.ts).
 */
export interface FloorConfig {
  id: string;
  name: string;
  /** 'overview' = exterior view of the whole building (roof, garden, outdoor
   *  shutters/lights), framed in 3/4 perspective and listed first. Default 'floor'. */
  kind?: 'floor' | 'overview';
  /** Model-storage key (IndexedDB). Legacy single-model configs use 'model'. */
  modelId: string;
  /** Ordinal for editor ordering. */
  order?: number;
  lights: LightConfig[];
  lightGroups?: LightGroup[];
  displays?: DisplayConfig[];
  covers?: CoverConfig[];
  shadowWalls?: ShadowWallConfig[];
  tubes?: TubeConfig[];
  staircases?: StaircaseConfig[];
  cameras?: CameraConfig[];
  climates?: ClimateConfig[];
  roomSensors?: RoomSensorConfig[];
  perimeterZones?: PerimeterZoneConfig[];
  gatePaths?: GatePathConfig[];
}

export interface AppConfig {
  location: {
    latitude: number;
    longitude: number;
    /** Clockwise rotation offset (degrees) from model north to true north. */
    northOffset?: number;
  };
  lights: LightConfig[];
  lightGroups?: LightGroup[];
  displays?: DisplayConfig[];
  covers?: CoverConfig[];
  shadowWalls?: ShadowWallConfig[];
  sidePanel?: SidePanelConfig;
  tubes?: TubeConfig[];
  onboarding?: OnboardingState;
  /** Multi-floor layout. When present, floors are authoritative and the
   *  top-level lights/covers/… arrays act as a fallback single floor. */
  floors?: FloorConfig[];
  /** Id of the floor currently shown (defaults to the first floor). */
  activeFloorId?: string;
  /** Optional scene-wide alarm (red blink) driven by an HA state. */
  alarm?: AlarmConfig;
  /** What arms the perimeter zones (they turn orange). */
  perimeter?: PerimeterConfig;
}

export interface HASettings {
  url: string;
  port: number;
  token: string;
}

export interface FullConfig {
  location: {
    latitude: number;
    longitude: number;
    northOffset?: number;
  };
  lights: LightConfig[];
  lightGroups?: LightGroup[];
  displays?: DisplayConfig[];
  covers?: CoverConfig[];
  shadowWalls?: ShadowWallConfig[];
  sidePanel?: SidePanelConfig;
  tubes?: TubeConfig[];
  onboarding?: OnboardingState;
  floors?: FloorConfig[];
  activeFloorId?: string;
  alarm?: AlarmConfig;
  perimeter?: PerimeterConfig;
}

export interface HAStateAttributes {
  brightness?: number;
  color_temp?: number;
  rgb_color?: [number, number, number];
  white_value?: number;
  /** Cover position: 100 = fully open, 0 = fully closed. */
  current_position?: number;
  [key: string]: unknown;
}

export interface HAState {
  entity_id: string;
  state: string;
  attributes: HAStateAttributes;
  /** ISO time of the last state change (sent by Home Assistant, absent in some demo states). */
  last_changed?: string;
}

// --- Network Speed Tubes ---

export type TubeOriginDirection = 'top' | 'bottom' | 'left' | 'right';

/** Unit the HA sensor reports its value in. Lowercase = bits, uppercase = bytes. */
export type TubeInputUnit = 'b' | 'kb' | 'mb' | 'gb' | 'tb' | 'B' | 'kB' | 'mB' | 'gB' | 'tB';

export interface TubeLineConfig {
  /** HA sensor entity ID (e.g. sensor.freebox_download_speed). */
  sensorId: string;
  /** Hex color for this tube line (e.g. "#00aaff"). */
  color: string;
  /** Optional Lucide icon name displayed before the label (e.g. "Wifi", "Droplet"). */
  icon?: string;
  /** Unit the sensor value is reported in (default: "b" = bits). Only used in speed mode. */
  inputUnit?: TubeInputUnit;
  /** Display in bytes instead of bits (default: false = bits). Only used in speed mode. */
  displayBytes?: boolean;
  /** Custom display unit (e.g. "W", "L", "m³", "L/min"). When set, bypasses speed formatting
   *  and uses generic SI auto-scaling instead. */
  displayUnit?: string;
  /** Number of decimal places for the displayed value (default: 1 for generic, auto for speed). */
  precision?: number;
  /** Enable animated particles flowing inside the tube (default: false). */
  particles?: boolean;
  /** Direction particles flow: 'inward' toward building, 'outward' away (default: 'inward'). */
  particleDirection?: 'inward' | 'outward';
  /** Speed multiplier for particles (0.1–5, default: 1). */
  particleSpeed?: number;
  /** Sensor value (in input unit) at which particles reach max speed (default: 1000). */
  particleMaxValue?: number;
}

export interface TubeConfig {
  id: string;
  label: string;
  /** Origin direction relative to home view. */
  originDirection: TubeOriginDirection;
  /** Tube diameter in world units. */
  diameter: number;
  /** Font size for the floating sensor value label. */
  fontSize: number;
  /** Gap between parallel tube lines. */
  gap: number;
  /** X position of the tube endpoint (after the right angle). */
  endX: number;
  /** Z position of the tube endpoint (after the right angle). */
  endZ: number;
  /** Label position along the horizontal tube segment (0 = edge, 1 = corner). */
  labelPosition: number;
  /** Height of the label above the tube (world units). */
  labelHeight: number;
  /** Individual tube lines within this group. */
  lines: TubeLineConfig[];
}

// --- Side Panel ---

export interface CardLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface BaseCard {
  id: string;
  title: string;
  showTitle?: boolean;
  layout: CardLayout;
}

/** Apple system color names a card can be tinted with ('accent' follows the theme accent). */
export type CardColor = 'accent' | 'blue' | 'teal' | 'green' | 'yellow' | 'orange' | 'red' | 'pink' | 'purple' | 'indigo';

/** Service call fired by an action card. */
export interface CardAction {
  /**
   * "domain.service" (e.g. "cover.close_cover") is called once on every target;
   * a bare service (e.g. "turn_off") runs in each target's own domain, so one
   * button can switch off `light.*` and `switch.*` entities together.
   */
  service: string;
  entityIds: string[];
  data?: Record<string, unknown>;
}

/** Someone an action card can call: the script that calls them, and whose photo to show. */
export interface CallContact {
  /** Name on the button ("Papa"). */
  label: string;
  /** Script that places the call. */
  entityId: string;
  /** Entity whose Home Assistant picture illustrates the button (usually a `person`). */
  pictureEntityId?: string;
}

export interface ScriptCard extends BaseCard {
  type: 'script';
  /** First target; on its own (no `action`) a tap calls `<domain>.turn_on` on it. */
  entityId: string;
  /** Lucide name ("Moon") or Home Assistant style MDI name ("mdi:weather-night"). */
  icon?: string;
  color?: CardColor;
  /** Tap action; replaces the plain `turn_on` of `entityId` when set. */
  action?: CardAction;
  /** Entity whose state lights the button up and is shown under its title. */
  stateEntityId?: string;
  /** States of `stateEntityId` that count as active (defaults to on / open / armed_*). */
  activeStates?: string[];
  /** Alarm panel whose keypad sheet a tap opens instead of running the action. */
  alarmEntityId?: string;
  /** People a tap offers to call, in a sheet, instead of running the action. */
  contacts?: CallContact[];
  /** Ask for the side panel PIN before any of this card's actions runs. */
  requirePin?: boolean;
  longPressEntityId?: string;
  doublePressEntityId?: string;
}

export interface IndicatorCard extends BaseCard {
  type: 'indicator';
  entityId: string;
  unit?: string;
  precision?: number;
  icon?: string;
  /** Optional climate entity to show heating controls in the indicator modal. */
  climateEntityId?: string;
}

export interface GraphCard extends BaseCard {
  type: 'graph';
  entityId: string;
  period: string;
  refreshInterval?: number;
}

/**
 * Empty room between cards (the grid pulls cards up, so gaps need a card).
 * `fill` takes all the height left in the panel and pushes the cards below it
 * to the bottom, whatever the screen size.
 */
export interface SpacerCard extends BaseCard {
  type: 'spacer';
  fill?: boolean;
}

export type SidePanelCard = ScriptCard | IndicatorCard | GraphCard | SpacerCard;

/** Salted SHA-256 of the PIN shared by every protected card (see utils/pin). */
export interface SidePanelPin {
  salt: string;
  hash: string;
}

export interface SidePanelConfig {
  columns?: number;
  rowHeight?: number;
  cards: SidePanelCard[];
  pin?: SidePanelPin;
}

export interface HAHistoryPoint {
  state: string;
  last_changed: string;
}
