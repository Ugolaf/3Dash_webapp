import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { verifyPin, type PanelPin } from '../../../utils/pin';
import CardIcon from './CardIcon';
import Keypad from './Keypad';
import '../../LightModal.css';
import './AlarmPanelModal.css';

interface Props {
  title: string;
  icon?: string;
  /** CSS color of the card, used for the confirm button. */
  color: string;
  /** Shared side panel PIN; without one the button cannot run (fails closed). */
  pin: PanelPin | undefined;
  /** Shown under the keypad (demo PIN in simulation). */
  hint?: string;
  /** true once the right PIN is entered, false when dismissed. */
  onResult: (ok: boolean) => void;
}

const MAX_PIN_LENGTH = 12;

/** Asks for the side panel PIN before a protected button runs. */
export default function PinPromptModal({ title, icon, color, pin, hint, onResult }: Props) {
  const [visible, setVisible] = useState(false);
  // The PIN only lives here and is gone when the sheet closes.
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  useEffect(() => {
    // A timer rather than rAF, which throttled webviews may hold back.
    const timer = window.setTimeout(() => setVisible(true), 16);
    return () => window.clearTimeout(timer);
  }, []);

  const submit = useCallback(() => {
    if (!code) return;
    if (verifyPin(code, pin)) {
      onResult(true);
      return;
    }
    setCode('');
    setError('Wrong PIN');
    setShakeKey(k => k + 1);
  }, [code, pin, onResult]);

  const press = useCallback((digit: string) => {
    setError(null);
    setCode(c => (c.length < MAX_PIN_LENGTH ? c + digit : c));
  }, []);

  // Physical keyboard: digits, Backspace, Enter, Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onResult(false);
      else if (!pin) return;
      else if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') setCode(c => c.slice(0, -1));
      else if (e.key === 'Enter') submit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pin, press, submit, onResult]);

  return createPortal(
    <div
      className={`modal-backdrop${visible ? ' visible' : ''}`}
      onClick={e => { if (e.target === e.currentTarget) onResult(false); }}
    >
      <div
        className="alarm-modal"
        style={{ '--tile-color': color } as React.CSSProperties}
        role="dialog"
        aria-modal="true"
        aria-label={`${title}: PIN`}
      >
        <div className="modal-header">
          <div className="modal-title">
            <span className="alarm-modal-bubble">
              {icon && <CardIcon name={icon} size={20} strokeWidth={2} />}
            </span>
            <div>
              <div className="modal-entity-name">{title}</div>
              <div className="alarm-modal-state">{pin ? 'Enter the PIN to run it' : 'No PIN set'}</div>
            </div>
          </div>
          <button className="modal-close-btn" onClick={() => onResult(false)} aria-label="Close">&#10005;</button>
        </div>

        <div className="alarm-modal-body">
          {pin ? (
            <>
              <Keypad
                code={code}
                onPress={press}
                onDelete={() => setCode(c => c.slice(0, -1))}
                shakeKey={shakeKey}
                placeholder="PIN"
              />
              {hint && <div className="alarm-hint">{hint}</div>}
              <div className="alarm-error" role="alert">{error}</div>
              <div className="alarm-actions">
                <button
                  type="button"
                  className="alarm-action alarm-action-confirm"
                  onClick={submit}
                  disabled={!code}
                >
                  Run
                </button>
              </div>
            </>
          ) : (
            <div className="alarm-hint">
              This button is protected but the side panel has no PIN yet. Set one in the button&apos;s editor (Edit Grid).
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
