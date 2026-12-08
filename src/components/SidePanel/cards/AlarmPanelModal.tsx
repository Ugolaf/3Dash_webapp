import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Delete } from 'lucide-react';
import type { HAState } from '../../../types';
import type { HALike } from '../../../services/haWebSocket';
import { getEntityCache } from '../../../services/entityCache';
import {
  armModes, codeFormatFor, commandService, commandTookEffect, isDisarmed,
  openSensorIds, remainingDelay, type AlarmCommand,
} from '../alarmPanel';
import { stateLabel } from '../cardActions';
import CardIcon from './CardIcon';
import '../../LightModal.css';
import './AlarmPanelModal.css';

interface Props {
  entityId: string;
  title: string;
  icon?: string;
  /** CSS color of the card, used for the arm buttons. */
  color: string;
  state: HAState | undefined;
  ha: HALike | null;
  /** Shown under the keypad (demo code in simulation). */
  hint?: string;
  onClose: () => void;
}

/** How long a refused command may take to show up as a state change before it counts as refused. */
const OUTCOME_GRACE_MS = 1500;
const MAX_CODE_LENGTH = 12;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Alarm keypad sheet, like the alarmo-card: arm modes when disarmed, code + Disarm otherwise. */
export default function AlarmPanelModal({ entityId, title, icon, color, state, ha, hint, onClose }: Props) {
  const [visible, setVisible] = useState(false);
  // The code only ever lives here: cleared after each attempt and gone when the sheet closes.
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const stateRef = useRef(state);
  stateRef.current = state;
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    // After the first paint, so the sheet animates in like the other modals
    // (a timer, not rAF, which throttled webviews may hold back).
    const timer = window.setTimeout(() => setVisible(true), 16);
    return () => { mounted.current = false; window.clearTimeout(timer); };
  }, []);

  const disarmed = isDisarmed(state);
  const kind: AlarmCommand['kind'] = disarmed ? 'arm' : 'disarm';
  const format = codeFormatFor(state, kind);
  const modes = armModes(state);
  const delay = remainingDelay(state, now);
  const openSensors = openSensorIds(state);

  // Tick only while an exit/entry delay runs.
  const counting = delay !== null;
  useEffect(() => {
    if (!counting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [counting]);

  // A new state (armed ↔ disarmed) starts a fresh entry.
  useEffect(() => { setCode(''); }, [disarmed]);

  const names = useMemo(
    () => new Map(getEntityCache().map(e => [e.entity_id, e.friendly_name || e.entity_id])),
    [],
  );

  const fail = useCallback((message: string) => {
    setError(message);
    setShakeKey(k => k + 1);
  }, []);

  const run = useCallback(async (command: AlarmCommand) => {
    if (!ha || busy) return;
    const needed = codeFormatFor(stateRef.current, command.kind);
    if (needed && !code) {
      fail('Enter the code');
      return;
    }
    setBusy(true);
    setError(null);
    const data = needed ? { code } : undefined;
    setCode('');
    try {
      await ha.callService('alarm_control_panel', commandService(command), entityId, data);
    } catch (err) {
      if (mounted.current) {
        fail(err instanceof Error && err.message ? err.message : 'Command failed');
        setBusy(false);
      }
      return;
    }
    // Alarmo answers a wrong code or a blocked arming with success and an unchanged state.
    await new Promise(r => setTimeout(r, OUTCOME_GRACE_MS));
    if (!mounted.current) return;
    const latest = stateRef.current;
    if (!commandTookEffect(command, latest)) {
      if (command.kind === 'arm' && openSensorIds(latest).length > 0) fail('Close the open sensors first');
      else if (needed) fail('Wrong code');
      else fail(command.kind === 'arm' ? "The alarm didn't arm" : "The alarm didn't disarm");
    }
    setBusy(false);
  }, [ha, busy, code, entityId, fail]);

  const press = useCallback((key: string) => {
    setError(null);
    setCode(c => (c.length < MAX_CODE_LENGTH ? c + key : c));
  }, []);

  // Physical keyboard: digits, Backspace, Enter (disarm), Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (format !== 'number') return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') setCode(c => c.slice(0, -1));
      else if (e.key === 'Enter' && !disarmed) run({ kind: 'disarm' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [format, disarmed, press, run, onClose]);

  const status = state ? stateLabel(state.state) : 'Unavailable';

  return createPortal(
    <div
      className={`modal-backdrop${visible ? ' visible' : ''}`}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className={`alarm-modal${state?.state === 'triggered' ? ' is-triggered' : ''}`}
        style={{ '--tile-color': color } as React.CSSProperties}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-header">
          <div className="modal-title">
            <span className={`alarm-modal-bubble${disarmed ? '' : ' is-armed'}`}>
              {icon && <CardIcon name={icon} size={20} strokeWidth={2} />}
            </span>
            <div>
              <div className="modal-entity-name">{title}</div>
              <div className="alarm-modal-state">
                {status}
                {delay !== null && <span className="alarm-modal-delay"> · {delay}s</span>}
              </div>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Close">&#10005;</button>
        </div>

        <div className="alarm-modal-body">
          {delay !== null && (
            <div className="alarm-countdown" aria-live="polite">
              <span className="alarm-countdown-value">{delay}</span>
              <span className="alarm-countdown-label">{state?.state === 'pending' ? 'Entry delay' : 'Exit delay'}</span>
            </div>
          )}

          {disarmed && openSensors.length > 0 && (
            <div className="alarm-sensors" role="status">
              <CardIcon name="mdi:alert-circle-outline" size={18} />
              <div>
                <div className="alarm-sensors-title">Open sensors</div>
                <ul>
                  {openSensors.map(id => <li key={id}>{names.get(id) ?? id}</li>)}
                </ul>
              </div>
            </div>
          )}

          {format === 'number' && (
            <div key={shakeKey} className={`alarm-code${shakeKey ? ' alarm-shake' : ''}`}>
              <div className="alarm-code-dots" aria-label={`${code.length} digits entered`}>
                {code.length === 0
                  ? <span className="alarm-code-placeholder">Code</span>
                  : Array.from({ length: code.length }, (_, i) => <span key={i} className="alarm-code-dot" />)}
              </div>
              <div className="alarm-keypad">
                {KEYS.map(k => (
                  <button key={k} type="button" className="alarm-key" onClick={() => press(k)} disabled={busy}>{k}</button>
                ))}
                <span />
                <button type="button" className="alarm-key" onClick={() => press('0')} disabled={busy}>0</button>
                <button
                  type="button"
                  className="alarm-key alarm-key-icon"
                  onClick={() => setCode(c => c.slice(0, -1))}
                  disabled={busy || !code}
                  aria-label="Delete digit"
                >
                  <Delete size={20} strokeWidth={1.75} />
                </button>
              </div>
            </div>
          )}

          {format === 'text' && (
            <input
              key={shakeKey}
              className={`alarm-code-text${shakeKey ? ' alarm-shake' : ''}`}
              type="password"
              value={code}
              onChange={e => { setError(null); setCode(e.target.value); }}
              onKeyDown={e => { if (e.key === 'Enter' && !disarmed) run({ kind: 'disarm' }); }}
              placeholder="Code"
              // Keeps password managers from offering to save the alarm code.
              autoComplete="one-time-code"
              autoFocus
            />
          )}

          {hint && format && <div className="alarm-hint">{hint}</div>}

          <div className="alarm-error" role="alert">{error}</div>

          <div className="alarm-actions">
            {disarmed ? (
              modes.map(m => (
                <button
                  key={m.mode}
                  type="button"
                  className="alarm-action alarm-action-arm"
                  onClick={() => run({ kind: 'arm', mode: m.mode })}
                  disabled={!ha || busy}
                >
                  <CardIcon name={m.icon} size={18} />
                  {m.label}
                </button>
              ))
            ) : (
              <button
                type="button"
                className="alarm-action alarm-action-disarm"
                onClick={() => run({ kind: 'disarm' })}
                disabled={!ha || busy || (!!format && !code)}
              >
                <CardIcon name="mdi:shield-off" size={18} />
                Disarm
              </button>
            )}
          </div>
          {disarmed && modes.length === 0 && (
            <div className="alarm-hint">This panel reports no arm mode.</div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
