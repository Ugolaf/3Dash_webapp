import { Delete } from 'lucide-react';

interface Props {
  code: string;
  onPress: (digit: string) => void;
  onDelete: () => void;
  disabled?: boolean;
  /** Bump to replay the shake (wrong code); 0 = never shaken. */
  shakeKey: number;
  placeholder?: string;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Masked dots + phone-style numeric keypad, shared by the alarm and PIN sheets. */
export default function Keypad({ code, onPress, onDelete, disabled, shakeKey, placeholder = 'Code' }: Props) {
  return (
    // Re-keyed on each failure so the shake animation plays again.
    <div key={shakeKey} className={`alarm-code${shakeKey ? ' alarm-shake' : ''}`}>
      <div className="alarm-code-dots" aria-label={`${code.length} digits entered`}>
        {code.length === 0
          ? <span className="alarm-code-placeholder">{placeholder}</span>
          : Array.from({ length: code.length }, (_, i) => <span key={i} className="alarm-code-dot" />)}
      </div>
      <div className="alarm-keypad">
        {KEYS.map(k => (
          <button key={k} type="button" className="alarm-key" onClick={() => onPress(k)} disabled={disabled}>{k}</button>
        ))}
        <span />
        <button type="button" className="alarm-key" onClick={() => onPress('0')} disabled={disabled}>0</button>
        <button
          type="button"
          className="alarm-key alarm-key-icon"
          onClick={onDelete}
          disabled={disabled || !code}
          aria-label="Delete digit"
        >
          <Delete size={20} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
