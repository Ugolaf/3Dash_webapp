import { useState, useEffect, useCallback, useMemo } from 'react';
import type { CallContact, CardColor, SidePanelCard, SidePanelPin } from '../../types';
import EntityPicker, { type HAEntityOption } from '../EntityPicker';
import IconPicker from './IconPicker';
import { ACTION_PRESETS, ACTION_SERVICES, CARD_COLORS, cardColorVar } from './cardActions';
import { callContacts } from './callContacts';
import { makePin, PIN_PATTERN } from '../../utils/pin';
import './CardPropertiesPanel.css';

interface Props {
  card: SidePanelCard | null;   // null = add mode
  /** `pin` is set when a new side panel PIN was typed (it replaces the shared one). */
  onSave: (card: SidePanelCard, pin?: SidePanelPin) => void;
  onCancel: () => void;
  /** Called on every field change in edit mode so the grid updates live. */
  onPreview?: (card: SidePanelCard) => void;
  haEntities?: HAEntityOption[];
  /** Whether the side panel already has a PIN for protected cards. */
  panelPinSet?: boolean;
}

type CardType = 'script' | 'indicator' | 'graph' | 'spacer';
/** What tapping an action card does: run its service, or open a sheet (alarm keypad, people to call). */
type TapMode = 'action' | 'alarm' | 'call';

const NO_CONTACT: CallContact = { label: '', entityId: '' };

const PERIODS = ['1h', '6h', '12h', '24h', '2d', '7d'];

interface Fields {
  type: CardType;
  title: string;
  showTitle: boolean;
  entityId: string;
  icon: string;
  unit: string;
  precision: string;
  climateEntityId: string;
  period: string;
  refreshInterval: string;
  w: string;
  h: string;
  color: CardColor | '';
  tapMode: TapMode;
  alarmEntityId: string;
  contacts: CallContact[];
  service: string;
  targets: string[];
  stateEntityId: string;
  activeStates: string;
  dataJson: string;
  requirePin: boolean;
  fill: boolean;
  longPressEntityId: string;
  doublePressEntityId: string;
}

/** Optional service data typed as JSON: empty, or an object. */
function parseServiceData(json: string): { valid: boolean; data?: Record<string, unknown> } {
  const text = json.trim();
  if (!text) return { valid: true };
  try {
    const value: unknown = JSON.parse(text);
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      return { valid: true, data: value as Record<string, unknown> };
    }
  } catch {
    // Not JSON: reported as invalid below.
  }
  return { valid: false };
}

function splitList(value: string): string[] {
  return value.split(',').map(s => s.trim()).filter(Boolean);
}

function buildCard(id: string, f: Fields, x: number, y: number): SidePanelCard {
  const layout = {
    x,
    y,
    w: Math.max(1, parseInt(f.w) || 2),
    h: Math.max(1, parseInt(f.h) || 1),
  };
  const title = f.title.trim();

  switch (f.type) {
    case 'script': {
      const common = {
        id, type: 'script' as const, title, showTitle: f.showTitle,
        icon: f.icon.trim() || undefined,
        color: f.color || undefined,
        activeStates: splitList(f.activeStates).length ? splitList(f.activeStates) : undefined,
        requirePin: f.requirePin || undefined,
        longPressEntityId: f.longPressEntityId.trim() || undefined,
        doublePressEntityId: f.doublePressEntityId.trim() || undefined,
        layout,
      };
      if (f.tapMode === 'alarm') {
        const alarm = f.alarmEntityId.trim();
        // The tile follows the alarm it opens, so no separate status entity.
        return { ...common, entityId: alarm, alarmEntityId: alarm };
      }
      const stateEntityId = f.stateEntityId.trim() || undefined;
      if (f.tapMode === 'call') {
        const contacts = f.contacts.map(c => ({
          label: c.label.trim(),
          entityId: c.entityId.trim(),
          pictureEntityId: c.pictureEntityId?.trim() || undefined,
        }));
        return { ...common, entityId: contacts[0]?.entityId ?? '', contacts, stateEntityId };
      }
      const targets = f.targets.map(t => t.trim()).filter(Boolean);
      const service = f.service.trim() || 'turn_on';
      const { data } = parseServiceData(f.dataJson);
      // A lone turn_on keeps the original card shape, which older builds still understand.
      const plainTurnOn = service === 'turn_on' && targets.length === 1 && !data;
      return {
        ...common,
        entityId: targets[0] ?? '',
        action: plainTurnOn ? undefined : { service, entityIds: targets, ...(data ? { data } : {}) },
        stateEntityId,
      };
    }
    case 'indicator':
      return {
        id, type: 'indicator', title, showTitle: f.showTitle, entityId: f.entityId.trim(),
        icon: f.icon.trim() || undefined,
        unit: f.unit || undefined,
        precision: f.precision !== '' ? Number(f.precision) : undefined,
        climateEntityId: f.climateEntityId || undefined,
        layout,
      };
    case 'spacer':
      // The grid sizes a fill spacer itself (full width, leftover rows).
      return { id, type: 'spacer', title: '', fill: f.fill || undefined, layout: f.fill ? { ...layout, h: 1 } : layout };
    case 'graph':
      return {
        id, type: 'graph', title, showTitle: f.showTitle, entityId: f.entityId.trim(),
        period: f.period || '24h',
        refreshInterval: f.refreshInterval !== '' ? Number(f.refreshInterval) : undefined,
        layout,
      };
  }
}

function initialTargets(card: SidePanelCard | null): string[] {
  if (card?.type !== 'script') return [];
  if (card.action) return card.action.entityIds;
  return card.entityId ? [card.entityId] : [];
}

const isKnownService = (service: string) => ACTION_SERVICES.some(s => s.value === service);

export default function CardPropertiesPanel({ card, onSave, onCancel, onPreview, haEntities = [], panelPinSet = false }: Props) {
  const isEdit = !!card;
  const script = card?.type === 'script' ? card : null;

  const [type, setType] = useState<CardType>(card?.type ?? 'indicator');
  const [title, setTitle] = useState(card?.title ?? '');
  const [showTitle, setShowTitle] = useState(card?.showTitle !== false);
  const [entityId, setEntityId] = useState(card && 'entityId' in card ? card.entityId : '');
  const [icon, setIcon] = useState(
    card && 'icon' in card && card.icon ? card.icon : '',
  );
  const [unit, setUnit] = useState(
    card?.type === 'indicator' ? (card.unit ?? '') : '',
  );
  const [precision, setPrecision] = useState(
    card?.type === 'indicator' ? String(card.precision ?? '') : '',
  );
  const [climateEntityId, setClimateEntityId] = useState(
    card?.type === 'indicator' ? (card.climateEntityId ?? '') : '',
  );
  const [period, setPeriod] = useState(
    card?.type === 'graph' ? card.period : '24h',
  );
  const [refreshInterval, setRefreshInterval] = useState(
    card?.type === 'graph' ? String(card.refreshInterval ?? '') : '',
  );
  const [color, setColor] = useState<CardColor | ''>(script?.color ?? '');
  const [tapMode, setTapMode] = useState<TapMode>(script?.alarmEntityId ? 'alarm' : script?.contacts ? 'call' : 'action');
  const [alarmEntityId, setAlarmEntityId] = useState(script?.alarmEntityId ?? '');
  const [contacts, setContacts] = useState<CallContact[]>(script?.contacts ? callContacts(script) : [NO_CONTACT]);
  const [service, setService] = useState(script?.action?.service ?? 'turn_on');
  const [customService, setCustomService] = useState(!isKnownService(service));
  const [targets, setTargets] = useState<string[]>(() => initialTargets(card));
  const [stateEntityId, setStateEntityId] = useState(script?.stateEntityId ?? '');
  const [activeStates, setActiveStates] = useState(script?.activeStates?.join(', ') ?? '');
  const [dataJson, setDataJson] = useState(script?.action?.data ? JSON.stringify(script.action.data, null, 2) : '');
  const [requirePin, setRequirePin] = useState(!!script?.requirePin);
  const [fill, setFill] = useState(card?.type === 'spacer' ? !!card.fill : true);
  // A new PIN for the whole panel; empty keeps the current one.
  const [newPin, setNewPin] = useState('');
  const [preset, setPreset] = useState('');
  const [longPressEntityId, setLongPressEntityId] = useState(script?.longPressEntityId ?? '');
  const [doublePressEntityId, setDoublePressEntityId] = useState(script?.doublePressEntityId ?? '');
  const [w, setW] = useState(String(card?.layout.w ?? 2));
  const [h, setH] = useState(String(card?.layout.h ?? 1));

  // Sync layout fields when card prop changes (e.g. resize via grid handle)
  useEffect(() => {
    if (card) {
      setW(String(card.layout.w));
      setH(String(card.layout.h));
    }
  }, [card?.layout.w, card?.layout.h]);

  // Reset type-specific fields when type changes (only in add mode)
  useEffect(() => {
    if (isEdit) return;
    setIcon('');
    setUnit('');
    setPrecision('');
    setClimateEntityId('');
    setPeriod('24h');
    setRefreshInterval('');
    setColor('');
    setTapMode('action');
    setAlarmEntityId('');
    setContacts([NO_CONTACT]);
    setService('turn_on');
    setCustomService(false);
    setTargets([]);
    setStateEntityId('');
    setActiveStates('');
    setDataJson('');
    setRequirePin(false);
    setNewPin('');
    setFill(true);
    // A gap spans the panel by default, so cards don't slip in beside it.
    setW(type === 'spacer' ? '4' : '2');
    setH('1');
    setPreset('');
    setLongPressEntityId('');
    setDoublePressEntityId('');
  }, [type, isEdit]);

  const fields = useMemo<Fields>(() => ({
    type, title, showTitle, entityId, icon, unit, precision, climateEntityId, period, refreshInterval,
    w, h, color, tapMode, alarmEntityId, contacts, service, targets, stateEntityId, activeStates, dataJson, requirePin, fill,
    longPressEntityId, doublePressEntityId,
  }), [type, title, showTitle, entityId, icon, unit, precision, climateEntityId, period, refreshInterval,
    w, h, color, tapMode, alarmEntityId, contacts, service, targets, stateEntityId, activeStates, dataJson, requirePin, fill,
    longPressEntityId, doublePressEntityId]);

  // Push live preview to parent on every field change (edit mode only)
  const emitPreview = useCallback(() => {
    if (!isEdit || !onPreview || !card) return;
    onPreview(buildCard(card.id, fields, card.layout.x, card.layout.y));
  }, [isEdit, onPreview, card, fields]);

  useEffect(() => {
    emitPreview();
  }, [emitPreview]);

  const applyPreset = (id: string) => {
    setPreset(id);
    const p = ACTION_PRESETS.find(x => x.id === id);
    if (!p) return;
    setTitle(p.title);
    setIcon(p.icon);
    setColor(p.color);
    setTapMode(p.alarm ? 'alarm' : p.contacts ? 'call' : 'action');
    setAlarmEntityId(p.alarm?.(haEntities) ?? '');
    const people = p.contacts?.(haEntities) ?? [];
    setContacts(people.length > 0 ? people : [NO_CONTACT]);
    setService(p.service);
    setCustomService(!isKnownService(p.service));
    setTargets(p.targets(haEntities));
    setStateEntityId(p.stateEntity?.(haEntities) ?? '');
    setActiveStates(p.activeStates?.join(', ') ?? '');
    setDataJson(p.data ? JSON.stringify(p.data, null, 2) : '');
    setRequirePin(!!p.requirePin);
  };

  const dataValid = parseServiceData(dataJson).valid;
  // A PIN typed under an unticked box is dropped, not saved.
  const pinTyped = requirePin && newPin !== '';
  const pinValid = !pinTyped || PIN_PATTERN.test(newPin);
  // A protected card needs a panel PIN, the current one or the one typed here.
  const pinReady = type !== 'script' || !requirePin || (pinTyped ? pinValid : panelPinSet);
  const canSave = type === 'spacer' || (title.trim() !== '' && pinValid && pinReady && (
    type !== 'script' ? entityId.trim() !== ''
      : tapMode === 'alarm' ? alarmEntityId.trim() !== ''
      : tapMode === 'call' ? contacts.length > 0 && contacts.every(c => c.label.trim() !== '' && c.entityId.trim() !== '')
      : targets.length > 0 && service.trim() !== '' && dataValid
  ));

  const alarmPanels = useMemo(
    () => haEntities.filter(e => e.entity_id.startsWith('alarm_control_panel.')),
    [haEntities],
  );

  const handleSave = () => {
    if (!canSave) return;
    const id = card?.id ?? `card_${Date.now()}`;
    const pin = type === 'script' && pinTyped ? makePin(newPin) : undefined;
    onSave(buildCard(id, fields, card?.layout.x ?? 0, card?.layout.y ?? Infinity), pin);
  };

  const statusFields = (
    <>
      <div className="card-props-section">Status</div>
      <div className="card-props-field">
        <label>Follow entity (optional)</label>
        <EntityPicker value={stateEntityId} onChange={setStateEntityId} placeholder={tapMode === 'call' ? 'sensor.tablet_call_state' : 'alarm_control_panel.home'} entities={haEntities} />
        {tapMode === 'call' && (
          <span className="card-props-hint">The call state of this tablet: tells whether the call really started, and offers to try again when it didn't.</span>
        )}
      </div>
      {stateEntityId.trim() && (
        <div className="card-props-field">
          <label>{tapMode === 'call' ? 'Call started when' : 'Highlighted when'}</label>
          <input value={activeStates} onChange={e => setActiveStates(e.target.value)} placeholder={tapMode === 'call' ? 'in_call' : 'on, open, armed_away…'} spellCheck={false} />
        </div>
      )}
    </>
  );

  return (
    <div className="card-props-overlay">
      <div className="card-props-backdrop" onClick={onCancel} />
      <div className="card-props-panel">
        <div className="card-props-header">
          <h3>{isEdit ? 'Edit Card' : 'Add Card'}</h3>
          <button className="card-props-close" onClick={onCancel}>&times;</button>
        </div>

        <div className="card-props-body">
          <div className="card-props-field">
            <label>Type</label>
            <select value={type} onChange={e => setType(e.target.value as CardType)} disabled={isEdit}>
              <option value="indicator">Indicator</option>
              <option value="script">Action</option>
              <option value="graph">Graph</option>
              <option value="spacer">Space</option>
            </select>
          </div>

          {type === 'script' && !isEdit && (
            <div className="card-props-field">
              <label>Start from</label>
              <select value={preset} onChange={e => applyPreset(e.target.value)}>
                <option value="">Blank action</option>
                {ACTION_PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </div>
          )}

          {type === 'spacer' ? (
            <>
              <label className="card-props-toggle">
                <input type="checkbox" checked={fill} onChange={e => setFill(e.target.checked)} />
                <span>Fill the remaining height</span>
              </label>
              <span className="card-props-hint">
                {fill
                  ? 'Takes all the free height of the panel and pushes the cards below it to the bottom, on every screen. Drag it above the cards to keep at the bottom.'
                  : 'An empty gap: set its width and height below, then drag it where you want the space.'}
              </span>
            </>
          ) : (
            <>
              <div className="card-props-field">
                <label>Title</label>
                <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Card title" />
              </div>

              <label className="card-props-toggle">
                <input type="checkbox" checked={showTitle} onChange={e => setShowTitle(e.target.checked)} />
                <span>Show title on card</span>
              </label>
            </>
          )}

          {(type === 'indicator' || type === 'graph') && (
            <div className="card-props-field">
              <label>Entity ID</label>
              <EntityPicker
                value={entityId}
                onChange={setEntityId}
                onSelect={(e) => { if (!title.trim() && e.friendly_name) setTitle(e.friendly_name); }}
                placeholder="sensor.temperature"
                entities={haEntities}
              />
            </div>
          )}

          {(type === 'script' || type === 'indicator') && (
            <div className="card-props-field">
              <label>Icon</label>
              <IconPicker value={icon} onChange={setIcon} placeholder={type === 'script' ? 'mdi:lightbulb' : 'mdi:thermometer'} />
              <span className="card-props-hint">Any Home Assistant icon (mdi:…) or a Lucide name.</span>
            </div>
          )}

          {type === 'script' && (
            <>
              <div className="card-props-field">
                <label>Color</label>
                <div className="card-props-swatches" role="radiogroup" aria-label="Card color">
                  {CARD_COLORS.map(c => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={(color || 'accent') === c}
                      aria-label={c === 'accent' ? 'Theme accent' : c}
                      title={c === 'accent' ? 'Theme accent' : c}
                      className={`card-props-swatch${c === 'accent' ? ' is-accent' : ''}${(color || 'accent') === c ? ' selected' : ''}`}
                      style={{ '--swatch': cardColorVar(c) } as React.CSSProperties}
                      onClick={() => setColor(c === 'accent' ? '' : c)}
                    />
                  ))}
                </div>
              </div>

              <div className="card-props-section">Tap</div>
              <div className="card-props-field">
                <label>On tap</label>
                <select value={tapMode} onChange={e => setTapMode(e.target.value as TapMode)}>
                  <option value="action">Run an action</option>
                  <option value="alarm">Open the alarm keypad</option>
                  <option value="call">Choose who to call</option>
                </select>
              </div>

              {tapMode === 'alarm' ? (
                <>
                  <div className="card-props-field">
                    <label>Alarm panel</label>
                    <EntityPicker value={alarmEntityId} onChange={setAlarmEntityId} placeholder="alarm_control_panel.alarmo" entities={alarmPanels} />
                    <span className="card-props-hint">Arms with the panel's modes and asks for the code when Home Assistant requires it. The tile shows the alarm state.</span>
                  </div>
                  <div className="card-props-field">
                    <label>Highlighted when (optional)</label>
                    <input value={activeStates} onChange={e => setActiveStates(e.target.value)} placeholder="armed_away, armed_home, arming…" spellCheck={false} />
                  </div>
                </>
              ) : tapMode === 'call' ? (
                <>
                  <ContactList contacts={contacts} onChange={setContacts} entities={haEntities} />
                  {statusFields}
                </>
              ) : (
                <>
                  <div className="card-props-field">
                    <label>Service</label>
                    <select
                      value={customService ? 'custom' : service}
                      onChange={e => {
                        const v = e.target.value;
                        setCustomService(v === 'custom');
                        setService(v === 'custom' ? '' : v);
                      }}
                    >
                      {ACTION_SERVICES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                      <option value="custom">Other service…</option>
                    </select>
                    {customService && (
                      <input value={service} onChange={e => setService(e.target.value)} placeholder="domain.service" spellCheck={false} />
                    )}
                  </div>
                  <div className="card-props-field">
                    <label>Targets{targets.length > 1 ? ` (${targets.length})` : ''}</label>
                    <TargetList targets={targets} onChange={setTargets} entities={haEntities} />
                    {preset && targets.length === 0 && (
                      <span className="card-props-hint">No matching entity found — add the targets here.</span>
                    )}
                  </div>
                  <div className="card-props-field">
                    <label>Service data (JSON, optional)</label>
                    <textarea
                      className={`card-props-json${dataValid ? '' : ' invalid'}`}
                      value={dataJson}
                      onChange={e => setDataJson(e.target.value)}
                      placeholder={'{ "variables": { "zone": "Simulation" } }'}
                      rows={dataJson ? Math.min(8, dataJson.split('\n').length) : 2}
                      spellCheck={false}
                    />
                    {!dataValid && <span className="card-props-hint card-props-error">Must be a JSON object.</span>}
                  </div>

                  {statusFields}
                </>
              )}

              <div className="card-props-section">Protection</div>
              <label className="card-props-toggle">
                <input
                  type="checkbox"
                  checked={requirePin}
                  onChange={e => {
                    setRequirePin(e.target.checked);
                    if (!e.target.checked) setNewPin('');
                  }}
                />
                <span>Ask for the PIN before running</span>
              </label>
              {requirePin && (
                <div className="card-props-field">
                  <label>{panelPinSet ? 'Change the side panel PIN (optional)' : 'Side panel PIN'}</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    value={newPin}
                    onChange={e => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder={panelPinSet ? 'Keep the current PIN' : '4 to 12 digits'}
                  />
                  <span className={`card-props-hint${pinValid ? '' : ' card-props-error'}`}>
                    {pinValid
                      ? 'One PIN for every protected button of the panel. A guard against accidental taps, not a lock.'
                      : 'Use 4 to 12 digits.'}
                  </span>
                </div>
              )}

              <div className="card-props-section">Long Press Action</div>
              <div className="card-props-field">
                <label>Entity ID</label>
                <EntityPicker value={longPressEntityId} onChange={setLongPressEntityId} placeholder="script.my_action" entities={haEntities} />
              </div>

              <div className="card-props-section">Double Press Action</div>
              <div className="card-props-field">
                <label>Entity ID</label>
                <EntityPicker value={doublePressEntityId} onChange={setDoublePressEntityId} placeholder="script.my_action" entities={haEntities} />
              </div>
            </>
          )}

          {type === 'indicator' && (
            <>
              <div className="card-props-row">
                <div className="card-props-field">
                  <label>Unit</label>
                  <input value={unit} onChange={e => setUnit(e.target.value)} placeholder="°C" />
                </div>
                <div className="card-props-field">
                  <label>Precision</label>
                  <input type="number" min="0" max="5" value={precision} onChange={e => setPrecision(e.target.value)} placeholder="1" />
                </div>
              </div>
              <div className="card-props-field">
                <label>Climate Entity (optional)</label>
                <EntityPicker value={climateEntityId} onChange={setClimateEntityId} placeholder="climate.thermostat" entities={haEntities} />
              </div>
            </>
          )}

          {type === 'graph' && (
            <div className="card-props-row">
              <div className="card-props-field">
                <label>Period</label>
                <select value={period} onChange={e => setPeriod(e.target.value)}>
                  {PERIODS.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div className="card-props-field">
                <label>Refresh (s)</label>
                <input type="number" min="30" value={refreshInterval} onChange={e => setRefreshInterval(e.target.value)} placeholder="300" />
              </div>
            </div>
          )}

          {!(type === 'spacer' && fill) && (
            <>
              <div className="card-props-section">Layout</div>
              <div className="card-props-row">
                <div className="card-props-field">
                  <label>Width (cols)</label>
                  <input type="number" min="1" max="4" value={w} onChange={e => setW(e.target.value)} />
                </div>
                <div className="card-props-field">
                  <label>Height (rows)</label>
                  <input type="number" min="1" max="6" value={h} onChange={e => setH(e.target.value)} />
                </div>
              </div>
            </>
          )}
        </div>

        <div className="card-props-footer">
          <button className="card-props-btn card-props-btn-cancel" onClick={onCancel}>Cancel</button>
          <button className="card-props-btn card-props-btn-save" onClick={handleSave} disabled={!canSave}>
            {isEdit ? 'Save' : 'Add'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ContactListProps {
  contacts: CallContact[];
  onChange: (contacts: CallContact[]) => void;
  entities: HAEntityOption[];
}

/** One block per person to call: name, script that calls them, whose photo to show. */
function ContactList({ contacts, onChange, entities }: ContactListProps) {
  const scripts = useMemo(() => entities.filter(e => e.entity_id.startsWith('script.')), [entities]);
  const people = useMemo(() => entities.filter(e => e.entity_id.startsWith('person.')), [entities]);
  const update = (index: number, change: Partial<CallContact>) =>
    onChange(contacts.map((c, i) => (i === index ? { ...c, ...change } : c)));

  return (
    <>
      {contacts.map((contact, i) => (
        <div className="card-props-field card-props-contact" key={i}>
          <div className="card-props-add-row">
            <input
              value={contact.label}
              onChange={e => update(i, { label: e.target.value })}
              placeholder="Name on the button"
              aria-label={`Name of person ${i + 1}`}
            />
            {contacts.length > 1 && (
              <button type="button" className="card-props-add-btn" onClick={() => onChange(contacts.filter((_, j) => j !== i))}>
                Remove
              </button>
            )}
          </div>
          <EntityPicker value={contact.entityId} onChange={id => update(i, { entityId: id })} placeholder="Script: script.call_dad" entities={scripts} />
          <EntityPicker value={contact.pictureEntityId ?? ''} onChange={id => update(i, { pictureEntityId: id })} placeholder="Photo (optional): person.dad" entities={people} />
        </div>
      ))}
      <button type="button" className="card-props-add-btn card-props-add-contact" onClick={() => onChange([...contacts, NO_CONTACT])}>
        Add a person
      </button>
      <span className="card-props-hint">Photos are the ones of Home Assistant (Settings, People). Without a photo, the button shows a phone.</span>
    </>
  );
}

interface TargetListProps {
  targets: string[];
  onChange: (targets: string[]) => void;
  entities: HAEntityOption[];
}

/** Removable entity chips plus a picker to add more. */
function TargetList({ targets, onChange, entities }: TargetListProps) {
  const [draft, setDraft] = useState('');
  const names = useMemo(() => new Map(entities.map(e => [e.entity_id, e.friendly_name])), [entities]);
  const available = useMemo(() => entities.filter(e => !targets.includes(e.entity_id)), [entities, targets]);

  const add = (id: string) => {
    const value = id.trim();
    if (value && !targets.includes(value)) onChange([...targets, value]);
    setDraft('');
  };

  return (
    <>
      {targets.length > 0 && (
        <div className="card-props-chips">
          {targets.map(id => (
            <span className="card-props-chip" key={id} title={id}>
              <span className="card-props-chip-label">{names.get(id) || id}</span>
              <button type="button" aria-label={`Remove ${id}`} onClick={() => onChange(targets.filter(t => t !== id))}>&times;</button>
            </span>
          ))}
        </div>
      )}
      <div className="card-props-add-row">
        <EntityPicker
          value={draft}
          onChange={setDraft}
          onSelect={e => add(e.entity_id)}
          placeholder={targets.length ? 'Add another entity…' : 'script.good_night'}
          entities={available}
        />
        <button type="button" className="card-props-add-btn" onClick={() => add(draft)} disabled={!draft.trim()}>
          Add
        </button>
      </div>
    </>
  );
}
