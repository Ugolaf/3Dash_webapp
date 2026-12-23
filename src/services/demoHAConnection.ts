import type { CoverConfig, HAState, LightConfig, LightType } from "../types";
import type { HACallbacks } from "./haWebSocket";
import { isSimulationActive } from "../contexts/SimulationModeContext";
import { parseHADuration, timerRemainingMs } from "../utils/perimeter";

const STORAGE_KEY = "demoLightStates";

/** Starting point for demo split ACs (any climate.* not listed falls back to "cool"). */
const DEMO_CLIMATES: Record<string, { mode: string; current: number; target: number }> = {
  "climate.living_room": { mode: "cool", current: 24.5, target: 22 },
  "climate.bedroom": { mode: "heat", current: 18.5, target: 21 },
};

/** Which way an auto/heat_cool unit is running, like a real thermostat would report. */
function demoHvacAction(mode: string, current: number, target: number): string {
  switch (mode) {
    case "off": return "off";
    case "heat": return "heating";
    case "cool": return "cooling";
    case "dry": return "drying";
    case "fan_only": return "fan";
    default: return current < target ? "heating" : "cooling";
  }
}

function demoClimateAttributes(mode: string, current: number, target: number): Record<string, unknown> {
  return {
    hvac_modes: ["off", "heat", "cool", "heat_cool", "dry", "fan_only"],
    fan_modes: ["auto", "low", "medium", "high"],
    swing_modes: ["off", "vertical"],
    fan_mode: "auto",
    swing_mode: "off",
    current_temperature: current,
    temperature: target,
    min_temp: 16,
    max_temp: 30,
    target_temp_step: 0.5,
    hvac_action: demoHvacAction(mode, current, target),
  };
}

function loadPersistedStates(): Record<string, HAState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function persistStates(states: Map<string, HAState>): void {
  const obj: Record<string, HAState> = {};
  for (const [id, s] of states) {
    // Only persist light/switch/cover entities, not sensors
    if (
      id.startsWith("light.") ||
      id.startsWith("switch.") ||
      id.startsWith("cover.")
    ) {
      obj[id] = s;
    }
  }
  if (!isSimulationActive()) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
  }
}

/** Random RGB in the blue-to-red range, with even visual distribution. */
function randomBlueToRed(): [number, number, number] {
  // Equal-probability zones so blue and red aren't drowned out by pink/purple
  const zone = Math.random();
  let hue: number;
  if (zone < 0.33)
    hue = 240 + Math.random() * 30; // 240-270: blues
  else if (zone < 0.66)
    hue = 280 + Math.random() * 40; // 280-320: purples
  else hue = 330 + Math.random() * 30; // 330-360: reds

  const s = 0.8 + Math.random() * 0.2; // 80-100% saturation
  // HSL to RGB (lightness fixed at 50%)
  const c = s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = 0.5 - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (hue < 300) {
    r = x;
    g = 0;
    b = c;
  } else {
    r = c;
    g = 0;
    b = x;
  }
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

/** Fluctuation config: base value ± range, with optional decimal places. */
const SENSOR_FLUCTUATION: Record<
  string,
  { base: number; range: number; decimals?: number }
> = {
  "sensor.temp_hum_sensor_temperature": { base: 21.3, range: 0.4, decimals: 1 },
  "sensor.temp_hum_sensor_humidity": { base: 54, range: 3 },
  "sensor.indoor_temperature": { base: 21.3, range: 0.4, decimals: 1 },
  "sensor.indoor_humidity": { base: 54, range: 3 },
  "sensor.home_power": { base: 1842, range: 200 },
  "sensor.indoor_co2": { base: 623, range: 40 },
  "sensor.download_speed": { base: 45, range: 30, decimals: 1 },
  "sensor.upload_speed": { base: 13, range: 8, decimals: 1 },
  "sensor.water_flow": { base: 3.4, range: 2, decimals: 1 },
  "sensor.living_room_temperature": { base: 24.4, range: 0.2, decimals: 1 },
  "sensor.living_room_humidity": { base: 47, range: 1 },
  "sensor.bedroom_temperature": { base: 18.6, range: 0.2, decimals: 1 },
  "sensor.bedroom_humidity": { base: 56, range: 1 },
  "sensor.garden_temperature": { base: 13.6, range: 0.3, decimals: 1 },
};

/** Demo scripts that flip a helper, like the perimeter-alarm scripts of a real setup. */
const DEMO_SCRIPT_EFFECTS: Record<string, { entityId: string; state: string }> = {
  "script.perimeter_alarm_on": { entityId: "input_boolean.perimeter_alarm", state: "on" },
  "script.perimeter_alarm_off": { entityId: "input_boolean.perimeter_alarm", state: "off" },
};

/** Demo stand-in for the real "perimeter alarm went off" reaction: closes every shutter. */
const DEMO_PERIMETER_REACTION = "script.perimeter_alarm_triggered";

/** Demo scripts that ring a doorbell (an HA event entity), standing in for a real button press. */
const DEMO_SCRIPT_RINGS: Record<string, string> = {
  "script.demo_ring_gate": "event.gate_ding",
};

const DEMO_SCRIPT_RINGS_IDS = Object.keys(DEMO_SCRIPT_RINGS);

/** Demo scripts that call a parent, as a phone system in Home Assistant would. */
const DEMO_CALL_SCRIPTS: Record<string, string> = {
  "script.call_dad": "Call Dad",
  "script.call_mum": "Call Mum",
};
const DEMO_CALL_STATE = "sensor.tablet_call_state";
/** Call states played after the script starts, with their delay in ms. */
const DEMO_CALL_STEPS: [number, string][] = [[800, "in_call"], [8000, "idle"]];

/** Drawn portrait, so the demo shows a photo button without shipping a real one. */
const DEMO_PORTRAIT = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#8ecae6"/>'
  + '<ellipse cx="50" cy="104" rx="38" ry="32" fill="#1d5f8a"/><circle cx="50" cy="45" r="22" fill="#f2c9a1"/>'
  + '<path d="M27 42c0-18 11-25 23-25s23 7 23 25c-5-9-12-13-23-13s-18 4-23 13z" fill="#5b3a23"/>'
  + '<circle cx="42" cy="46" r="2.6" fill="#333"/><circle cx="58" cy="46" r="2.6" fill="#333"/>'
  + '<path d="M42 55q8 7 16 0" fill="none" stroke="#333" stroke-width="2.4" stroke-linecap="round"/></svg>',
)}`;

/** ms → Python timedelta text ("0:01:15"), the shape HA uses for timer attributes. */
function formatTimedelta(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/** Default length of a demo timer when timer.start gives no duration. */
const DEMO_TIMER_DURATION = "0:02:00";

/** Perimeter entities the demo should fake (see DemoHAConnection.start). */
export interface DemoPerimeterEntities {
  detectorIds: string[];
  eventIds: string[];
  timerIds: string[];
}

/** Code the demo alarm panel accepts (shown under the keypad in demo and simulation). */
export const DEMO_ALARM_CODE = "1234";

/** Exit delay of the demo alarm panel, in seconds. */
const DEMO_EXIT_DELAY = 10;

/** Open door that makes the demo refuse "Home" arming, to show the open-sensors message. */
const DEMO_OPEN_SENSOR = "binary_sensor.patio_door";

/** Attributes shaped like Alarmo's: home + away + trigger, a code only to disarm. */
function demoAlarmAttributes(state: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    friendly_name: "Alarm",
    supported_features: 11,
    code_arm_required: false,
    code_format: state === "disarmed" ? null : "number",
    open_sensors: null,
    delay: null,
    ...extra,
  };
}

/**
 * Fake HA connection for demo mode.
 * Maintains light states in localStorage so they survive page reloads.
 */
export class DemoHAConnection {
  private callbacks: HACallbacks;
  private states = new Map<string, HAState>();
  private lightTypes = new Map<string, LightType>();
  private disposed = false;
  private sensorInterval: number | null = null;
  private coverTimers = new Map<string, number>();
  private alarmTimer: number | null = null;
  private perimeterInterval: number | null = null;
  /** Pending one-shot timeouts (motion resets, timer ends), cleared on dispose. */
  private perimeterTimeouts = new Map<string, number>();

  constructor(callbacks: HACallbacks) {
    this.callbacks = callbacks;
  }

  /** Bootstrap demo states from the loaded config entity IDs. */
  start(
    lightConfigs: LightConfig[],
    sensorEntityIds: string[],
    coverConfigs: CoverConfig[] = [],
    alarmEntityId?: string,
    perimeter: DemoPerimeterEntities = { detectorIds: [], eventIds: [], timerIds: [] },
  ): void {
    if (this.disposed) return;
    this.seedPerimeter(perimeter);

    // Alarm panel starts disarmed, with an open door that blocks "Home" arming.
    if (alarmEntityId) {
      this.states.set(alarmEntityId, {
        entity_id: alarmEntityId,
        state: "disarmed",
        attributes: demoAlarmAttributes("disarmed"),
        last_changed: new Date().toISOString(),
      });
      this.states.set(DEMO_OPEN_SENSOR, {
        entity_id: DEMO_OPEN_SENSOR,
        state: "on",
        attributes: { friendly_name: "Patio door", device_class: "door" },
      });
    }

    // Scripts and their helpers exist like in HA, so editor presets can find them.
    for (const [scriptId, { entityId }] of Object.entries(DEMO_SCRIPT_EFFECTS)) {
      this.states.set(scriptId, { entity_id: scriptId, state: "off", attributes: {} });
      this.states.set(entityId, { entity_id: entityId, state: "off", attributes: {} });
    }
    this.states.set(DEMO_PERIMETER_REACTION, { entity_id: DEMO_PERIMETER_REACTION, state: "off", attributes: {} });

    for (const [id, friendly_name] of Object.entries(DEMO_CALL_SCRIPTS)) {
      this.states.set(id, { entity_id: id, state: "off", attributes: { friendly_name } });
    }
    this.states.set(DEMO_CALL_STATE, { entity_id: DEMO_CALL_STATE, state: "idle", attributes: { friendly_name: "Tablet call state" } });
    this.states.set("person.dad", { entity_id: "person.dad", state: "home", attributes: { friendly_name: "Dad", entity_picture: DEMO_PORTRAIT } });
    // No picture on purpose: shows the button without a photo.
    this.states.set("person.mum", { entity_id: "person.mum", state: "home", attributes: { friendly_name: "Mum" } });

    const persisted = loadPersistedStates();

    // Store light types and restore persisted states or default to "off"
    for (const lc of lightConfigs) {
      this.lightTypes.set(lc.entityId, lc.type);
      this.states.set(
        lc.entityId,
        persisted[lc.entityId] ?? {
          entity_id: lc.entityId,
          state: "off",
          attributes: { brightness: 0 },
        },
      );
    }

    // Covers default to fully open
    for (const cc of coverConfigs) {
      const saved = persisted[cc.entityId];
      // Never restore a transient moving state
      const state =
        saved && (saved.state === "open" || saved.state === "closed")
          ? saved
          : null;
      this.states.set(
        cc.entityId,
        state ?? {
          entity_id: cc.entityId,
          state: "open",
          attributes: { current_position: 100 },
        },
      );
    }

    // Demo sensor values — realistic defaults for common entity IDs
    const sensorDefaults: Record<
      string,
      { state: string; attributes: Record<string, unknown> }
    > = {
      "sensor.temp_hum_sensor_temperature": { state: "21.3", attributes: {} },
      "sensor.temp_hum_sensor_humidity": { state: "54", attributes: {} },
      "sensor.indoor_temperature": { state: "21.3", attributes: {} },
      "sensor.indoor_humidity": { state: "54", attributes: {} },
      "sensor.home_power": { state: "1842", attributes: {} },
      "sensor.indoor_co2": { state: "623", attributes: {} },
      "sensor.download_speed": { state: "45.2", attributes: {} },
      "sensor.upload_speed": { state: "12.8", attributes: {} },
      "sensor.water_flow": { state: "3.4", attributes: {} },
      "sensor.living_room_temperature": { state: "24.4", attributes: { unit_of_measurement: "°C", device_class: "temperature" } },
      "sensor.living_room_humidity": { state: "47", attributes: { unit_of_measurement: "%", device_class: "humidity" } },
      "sensor.bedroom_temperature": { state: "18.6", attributes: { unit_of_measurement: "°C", device_class: "temperature" } },
      "sensor.bedroom_humidity": { state: "56", attributes: { unit_of_measurement: "%", device_class: "humidity" } },
      "sensor.garden_temperature": { state: "13.6", attributes: { unit_of_measurement: "°C", device_class: "temperature" } },
      "climate.thermostat": {
        state: "heat",
        attributes: {
          temperature: 20,
          current_temperature: 21.3,
          hvac_mode: "heat",
          min_temp: 7,
          max_temp: 30,
        },
      },
    };
    for (const id of sensorEntityIds) {
      if (id.startsWith("climate.") && !sensorDefaults[id]) {
        const c = DEMO_CLIMATES[id] ?? { mode: "cool", current: 24, target: 22 };
        this.states.set(id, {
          entity_id: id,
          state: c.mode,
          attributes: demoClimateAttributes(c.mode, c.current, c.target),
        });
        continue;
      }
      const defaults = sensorDefaults[id];
      this.states.set(id, {
        entity_id: id,
        state: defaults?.state ?? "0",
        attributes: defaults?.attributes ?? {},
      });
    }

    // Periodically fluctuate sensor values so the demo feels alive
    this.sensorInterval = window.setInterval(() => {
      if (this.disposed) return;
      for (const id of sensorEntityIds) {
        const current = this.states.get(id);
        if (!current || id.startsWith("climate.")) continue;
        const cfg = SENSOR_FLUCTUATION[id];
        if (!cfg) continue;
        const base = cfg.base;
        const jitter = (Math.random() - 0.5) * 2 * cfg.range;
        const value = Math.max(0, base + jitter);
        const formatted =
          cfg.decimals != null
            ? value.toFixed(cfg.decimals)
            : String(Math.round(value));
        this.updateState(id, formatted, current.attributes);
      }
    }, 3000);

    this.callbacks.onStatusChanged?.("connected");
    this.callbacks.onInitialStates?.([...this.states.values()]);
  }

  async callService(
    domain: string,
    service: string,
    entityId: string | string[],
    data?: Record<string, unknown>,
  ): Promise<void> {
    if (this.disposed) return;

    // Real HA takes a list of targets in one call; the demo plays them one by one.
    if (Array.isArray(entityId)) {
      await Promise.all(entityId.map((id) => this.callService(domain, service, id, data)));
      return;
    }

    if (domain === "script" && entityId in DEMO_CALL_SCRIPTS) {
      this.playCall();
      return;
    }

    // Script calls: simulate 1.5s delay
    if (domain === "script") {
      await new Promise((r) => setTimeout(r, 1500));
      const effect = DEMO_SCRIPT_EFFECTS[entityId];
      if (effect && !this.disposed) this.updateState(effect.entityId, effect.state, {});
      const ring = DEMO_SCRIPT_RINGS[entityId];
      if (ring && !this.disposed) this.fireEvent(ring);
      if (entityId === DEMO_PERIMETER_REACTION && !this.disposed) {
        for (const id of this.states.keys()) {
          if (id.startsWith("cover.")) this.moveCover(id, 0);
        }
      }
      return;
    }

    if (domain === "timer") {
      this.handleTimer(service, entityId, data);
      return;
    }

    // Alarm panel behaves like Alarmo: a refused command (wrong code, open
    // sensor) succeeds and leaves the state as it was. Any other press toggles
    // disarmed ↔ triggered so the demo can show the red alarm mode.
    if (domain === "alarm_control_panel") {
      const current = this.states.get(entityId);
      if (service === "alarm_arm_away" || service === "alarm_arm_home") {
        if (current?.state !== "disarmed") return;
        if (service === "alarm_arm_home" && this.states.get(DEMO_OPEN_SENSOR)?.state === "on") {
          this.updateState(entityId, "disarmed", demoAlarmAttributes("disarmed", { open_sensors: { [DEMO_OPEN_SENSOR]: "on" } }));
          return;
        }
        const armed = service === "alarm_arm_away" ? "armed_away" : "armed_home";
        this.updateState(entityId, "arming", demoAlarmAttributes("arming", { arm_mode: armed, delay: DEMO_EXIT_DELAY }));
        this.clearAlarmTimer();
        this.alarmTimer = window.setTimeout(() => {
          if (!this.disposed) this.updateState(entityId, armed, demoAlarmAttributes(armed, { arm_mode: armed }));
        }, DEMO_EXIT_DELAY * 1000);
      } else if (service === "alarm_disarm") {
        if (data?.code !== DEMO_ALARM_CODE) return;
        this.clearAlarmTimer();
        this.updateState(entityId, "disarmed", demoAlarmAttributes("disarmed"));
      } else if (service === "alarm_trigger") {
        // Like Alarmo: straight to triggered from any state, no code.
        this.clearAlarmTimer();
        this.updateState(entityId, "triggered", demoAlarmAttributes("triggered"));
      } else {
        const next = current?.state === "triggered" ? "disarmed" : "triggered";
        this.clearAlarmTimer();
        this.updateState(entityId, next, demoAlarmAttributes(next));
      }
      return;
    }

    // Climate service calls
    if (domain === "climate") {
      const current = this.states.get(entityId);
      const attrs = { ...(current?.attributes ?? {}) };
      let mode = current?.state ?? "heat";
      if (service === "set_temperature" && data?.temperature !== undefined) {
        attrs.temperature = data.temperature;
      } else if (service === "set_hvac_mode" && data?.hvac_mode !== undefined) {
        attrs.hvac_mode = data.hvac_mode;
        mode = data.hvac_mode as string;
      } else if (service === "set_fan_mode" && data?.fan_mode !== undefined) {
        attrs.fan_mode = data.fan_mode;
      } else if (service === "set_swing_mode" && data?.swing_mode !== undefined) {
        attrs.swing_mode = data.swing_mode;
      } else if (service === "turn_off") {
        mode = "off";
      } else if (service === "turn_on" && mode === "off") {
        mode = "cool";
      } else {
        return;
      }
      // Only units created with an action (split ACs) report hvac_action
      if ("hvac_action" in attrs) {
        attrs.hvac_action = demoHvacAction(
          mode,
          Number(attrs.current_temperature ?? 21),
          Number(attrs.temperature ?? 21),
        );
      }
      this.updateState(entityId, mode, attrs);
      return;
    }

    // Cover service calls — simulate gradual movement
    if (domain === "cover") {
      const current = this.states.get(entityId);
      const pos =
        (current?.attributes.current_position as number | undefined) ??
        (current?.state === "closed" ? 0 : 100);
      if (service === "open_cover") {
        this.moveCover(entityId, 100);
      } else if (service === "close_cover") {
        this.moveCover(entityId, 0);
      } else if (
        service === "set_cover_position" &&
        data?.position !== undefined
      ) {
        this.moveCover(
          entityId,
          Math.min(Math.max(data.position as number, 0), 100),
        );
      } else if (service === "stop_cover") {
        this.stopCover(entityId, pos);
      } else if (service === "toggle") {
        // HA semantics: anything but fully closed toggles to closed
        this.moveCover(entityId, pos > 0 ? 0 : 100);
      }
      return;
    }

    const current = this.states.get(entityId);
    const attrs = { ...(current?.attributes ?? {}) };

    if (service === "toggle") {
      const wasOn = current?.state === "on";
      if (wasOn) {
        this.updateState(entityId, "off", { ...attrs, brightness: 0 });
      } else {
        const onAttrs = { ...attrs, brightness: attrs.brightness || 255 };
        const lt = this.lightTypes.get(entityId);
        if (lt === "rgb" || lt === "rgbw") {
          onAttrs.rgb_color = randomBlueToRed();
        }
        this.updateState(entityId, "on", onAttrs);
      }
      return;
    }

    if (service === "turn_on") {
      if (data?.brightness !== undefined)
        attrs.brightness = data.brightness as number;
      if (!attrs.brightness) attrs.brightness = 255;
      if (data?.rgb_color !== undefined)
        attrs.rgb_color = data.rgb_color as [number, number, number];
      if (data?.color_temp !== undefined)
        attrs.color_temp = data.color_temp as number;
      if (data?.white_value !== undefined)
        attrs.white_value = data.white_value as number;
      this.updateState(entityId, "on", attrs);
      return;
    }

    if (service === "turn_off") {
      this.updateState(entityId, "off", { ...attrs, brightness: 0 });
      return;
    }
  }

  /** Animate a cover toward a target position, emitting opening/closing updates. */
  private moveCover(entityId: string, target: number): void {
    this.stopTimer(entityId);
    const current = this.states.get(entityId);
    let pos =
      (current?.attributes.current_position as number | undefined) ??
      (current?.state === "closed" ? 0 : 100);
    if (pos === target) return;

    const TICK_MS = 120;
    const STEP = 100 / (2200 / TICK_MS); // full travel ≈ 2.2s, matches the 3D animation
    const movingState = target > pos ? "opening" : "closing";
    this.updateState(entityId, movingState, {
      current_position: Math.round(pos),
    });

    const timer = window.setInterval(() => {
      if (this.disposed) return;
      const delta = target - pos;
      if (Math.abs(delta) <= STEP) {
        pos = target;
        this.stopTimer(entityId);
        this.updateState(entityId, pos === 0 ? "closed" : "open", {
          current_position: Math.round(pos),
        });
        return;
      }
      pos += Math.sign(delta) * STEP;
      this.updateState(entityId, movingState, {
        current_position: Math.round(pos),
      });
    }, TICK_MS);
    this.coverTimers.set(entityId, timer);
  }

  /** Halt a moving cover at its current position. */
  private stopCover(entityId: string, pos: number): void {
    this.stopTimer(entityId);
    this.updateState(entityId, pos === 0 ? "closed" : "open", {
      current_position: Math.round(pos),
    });
  }

  private clearAlarmTimer(): void {
    if (this.alarmTimer !== null) {
      clearTimeout(this.alarmTimer);
      this.alarmTimer = null;
    }
  }

  private stopTimer(entityId: string): void {
    const timer = this.coverTimers.get(entityId);
    if (timer !== undefined) {
      clearInterval(timer);
      this.coverTimers.delete(entityId);
    }
  }

  /** Seed detectors off, doorbells with no event yet and idle timers, then start random motion. */
  private seedPerimeter({ detectorIds, eventIds, timerIds }: DemoPerimeterEntities): void {
    for (const id of detectorIds) {
      this.states.set(id, { entity_id: id, state: "off", attributes: { device_class: "motion" } });
    }
    for (const id of eventIds) {
      this.states.set(id, {
        entity_id: id,
        state: "unknown",
        attributes: { device_class: "doorbell", event_types: ["ding"], event_type: null },
      });
    }
    for (const id of timerIds) {
      this.states.set(id, { entity_id: id, state: "idle", attributes: { duration: DEMO_TIMER_DURATION, editable: true } });
    }
    for (const id of DEMO_SCRIPT_RINGS_IDS) {
      this.states.set(id, { entity_id: id, state: "off", attributes: {} });
    }

    if (detectorIds.length === 0) return;
    // Someone walks past a random detector every few seconds, so the demo shows pulses
    this.perimeterInterval = window.setInterval(() => {
      if (this.disposed || Math.random() < 0.25) return;
      const id = detectorIds[Math.floor(Math.random() * detectorIds.length)];
      if (this.states.get(id)?.state === "on") return;
      this.updateState(id, "on", { device_class: "motion" });
      this.schedule(id, 6000, () => this.updateState(id, "off", { device_class: "motion" }));
    }, 6000);
  }

  /** An HA event entity's state is the ISO time of its last event. */
  private fireEvent(entityId: string): void {
    const current = this.states.get(entityId);
    this.updateState(entityId, new Date().toISOString(), { ...(current?.attributes ?? {}), event_type: "ding" });
  }

  /** timer.start / pause / cancel / finish, with the attributes a real HA timer carries. */
  private handleTimer(service: string, entityId: string, data?: Record<string, unknown>): void {
    const current = this.states.get(entityId);
    const duration = typeof data?.duration === "string" ? data.duration : String(current?.attributes.duration ?? DEMO_TIMER_DURATION);
    const idle = () => {
      this.clearScheduled(entityId);
      this.updateState(entityId, "idle", { duration, editable: true });
    };

    if (service === "start") {
      // Resuming a paused timer continues from what was left
      const remaining = current?.state === "paused" && typeof current.attributes.remaining === "string"
        ? current.attributes.remaining
        : duration;
      const ms = parseHADuration(remaining) ?? 120_000;
      this.updateState(entityId, "active", {
        duration,
        editable: true,
        remaining,
        finishes_at: new Date(Date.now() + ms).toISOString(),
      });
      this.schedule(entityId, ms, idle);
    } else if (service === "pause" && current?.state === "active") {
      const left = timerRemainingMs(current, Date.now()) ?? 0;
      this.clearScheduled(entityId);
      this.updateState(entityId, "paused", { duration, editable: true, remaining: formatTimedelta(left) });
    } else if (service === "cancel" || service === "finish") {
      idle();
    }
  }

  private schedule(key: string, ms: number, fn: () => void): void {
    this.clearScheduled(key);
    this.perimeterTimeouts.set(key, window.setTimeout(() => {
      this.perimeterTimeouts.delete(key);
      if (!this.disposed) fn();
    }, ms));
  }

  private clearScheduled(key: string): void {
    const t = this.perimeterTimeouts.get(key);
    if (t !== undefined) {
      clearTimeout(t);
      this.perimeterTimeouts.delete(key);
    }
  }

  /** Plays a call on the tablet's call state: calling, answered, over. */
  private playCall(): void {
    const attributes = this.states.get(DEMO_CALL_STATE)?.attributes ?? {};
    this.updateState(DEMO_CALL_STATE, "calling", attributes);
    for (const [ms, state] of DEMO_CALL_STEPS) {
      this.schedule(`call:${state}`, ms, () => this.updateState(DEMO_CALL_STATE, state, attributes));
    }
  }

  private updateState(
    entityId: string,
    state: string,
    attributes: Record<string, unknown>,
  ): void {
    // Like HA, last_changed only moves when the state itself changes.
    const previous = this.states.get(entityId);
    const lastChanged =
      previous?.state === state && previous.last_changed
        ? previous.last_changed
        : new Date().toISOString();
    const newState: HAState = { entity_id: entityId, state, attributes, last_changed: lastChanged };
    this.states.set(entityId, newState);
    persistStates(this.states);
    this.callbacks.onStateChanged?.(entityId, newState);
  }

  async request(msg: Record<string, unknown>): Promise<unknown> {
    if (msg.type === "history/history_during_period") return this.demoHistory(msg);
    // Other arbitrary WS requests aren't simulated
    return {};
  }

  /**
   * Synthetic minimal_response history: a daily sine around each entity's
   * current value (wider swing for humidity) so graphs line up with the label.
   */
  private demoHistory(msg: Record<string, unknown>): Record<string, Array<{ s: string; lu: number }>> {
    const ids = Array.isArray(msg.entity_ids) ? msg.entity_ids.filter((i): i is string => typeof i === "string") : [];
    const end = Date.parse(String(msg.end_time)) || Date.now();
    const start = Date.parse(String(msg.start_time)) || end - 24 * 3600_000;
    const count = 144;
    const result: Record<string, Array<{ s: string; lu: number }>> = {};
    for (const id of ids) {
      const current = parseFloat(this.states.get(id)?.state ?? "");
      const center = Number.isFinite(current) ? current : 21;
      const humid = id.includes("humid");
      const amp = humid ? 4 : 1.5;
      const points: Array<{ s: string; lu: number }> = [];
      for (let i = 0; i <= count; i++) {
        const t = start + ((end - start) * i) / count;
        const hours = t / 3600_000;
        // Peak mid-afternoon for temperature, early morning for humidity
        const phase = humid ? 4 : 15;
        const wave = Math.cos((2 * Math.PI * (hours - phase)) / 24);
        // Anchor the last sample on the live value
        const value = center + amp * (wave - Math.cos((2 * Math.PI * (end / 3600_000 - phase)) / 24));
        points.push({ s: value.toFixed(1), lu: t / 1000 });
      }
      result[id] = points;
    }
    return result;
  }

  get isConnected(): boolean {
    return !this.disposed;
  }

  /** No-op: the demo adapter has no real socket to reconnect. */
  forceReconnect(): void {}

  dispose(): void {
    this.disposed = true;
    if (this.sensorInterval != null) {
      clearInterval(this.sensorInterval);
      this.sensorInterval = null;
    }
    for (const timer of this.coverTimers.values()) clearInterval(timer);
    this.coverTimers.clear();
    if (this.perimeterInterval != null) {
      clearInterval(this.perimeterInterval);
      this.perimeterInterval = null;
    }
    for (const t of this.perimeterTimeouts.values()) clearTimeout(t);
    this.perimeterTimeouts.clear();
    this.clearAlarmTimer();
    this.states.clear();
  }
}
