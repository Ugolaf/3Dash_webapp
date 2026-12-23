import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CallContact, HAState, ScriptCard } from '../../../types';
import type { HALike } from '../../../services/haWebSocket';
import { entityPictureUrl } from '../../../services/cameraApi';
import { callContacts, callTexts, placeCall } from '../callContacts';
import { cardColorVar, isCardActive } from '../cardActions';
import CardIcon from './CardIcon';
import '../../LightModal.css';
import './AlarmPanelModal.css';
import './CallContactsModal.css';

interface Props {
  card: ScriptCard;
  states: Record<string, HAState>;
  ha: HALike | null;
  onClose: () => void;
}

/** Time to read "Calling…" before the sheet leaves the screen to the call itself. */
const CLOSE_DELAY_MS = 1500;

/** Big photo buttons, one per person to call; made for a child on a wall tablet. */
export default function CallContactsModal({ card, states, ha, onClose }: Props) {
  const [visible, setVisible] = useState(false);
  const [calling, setCalling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const statesRef = useRef(states);
  statesRef.current = states;
  const mounted = useRef(true);
  const closeTimer = useRef<number>();
  const text = callTexts(navigator.language);

  useEffect(() => {
    mounted.current = true;
    // After the first paint, so the sheet animates in like the other modals.
    const timer = window.setTimeout(() => setVisible(true), 16);
    return () => {
      mounted.current = false;
      window.clearTimeout(timer);
      window.clearTimeout(closeTimer.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const call = useCallback(async (contact: CallContact) => {
    // One call at a time, however many times a child taps.
    if (!ha || calling) return;
    setCalling(contact.entityId);
    setError(null);
    const followed = card.stateEntityId;
    const started = await placeCall(ha, contact, followed ? () => isCardActive(card, statesRef.current[followed]) : undefined);
    if (!mounted.current) return;
    if (started) {
      closeTimer.current = window.setTimeout(onClose, CLOSE_DELAY_MS);
    } else {
      setCalling(null);
      setError(text.failed(contact.label));
    }
  }, [ha, calling, card, onClose, text]);

  return createPortal(
    <div
      className={`modal-backdrop${visible ? ' visible' : ''}`}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="alarm-modal call-modal"
        style={{ '--tile-color': cardColorVar(card.color) } as React.CSSProperties}
        role="dialog"
        aria-modal="true"
        aria-label={card.title}
      >
        <div className="modal-header">
          <div className="modal-title">
            <span className="alarm-modal-bubble">
              {card.icon && <CardIcon name={card.icon} size={20} strokeWidth={2} />}
            </span>
            <div className="modal-entity-name">{card.title}</div>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Close">&#10005;</button>
        </div>

        <div className="alarm-modal-body">
          <div className="call-contacts">
            {callContacts(card).map(contact => {
              const active = calling === contact.entityId;
              const photo = entityPictureUrl(contact.pictureEntityId ? states[contact.pictureEntityId] : undefined);
              return (
                <button
                  key={contact.entityId}
                  type="button"
                  className={`call-contact${active ? ' is-calling' : ''}`}
                  onClick={() => call(contact)}
                  disabled={!ha || (!!calling && !active)}
                >
                  <ContactPhoto key={photo} url={photo} />
                  <span className="call-contact-name">{contact.label}</span>
                  <span className="call-contact-status">
                    {active ? text.calling : photo && <CardIcon name="mdi:phone" size={26} />}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="alarm-error" role="alert">{error}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The person's photo, or a phone when there is none (or it doesn't load). */
function ContactPhoto({ url }: { url: string | null }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="call-contact-photo">
      {url && !broken
        ? <img src={url} alt="" draggable={false} onError={() => setBroken(true)} />
        : <CardIcon name="mdi:phone" size={56} />}
    </span>
  );
}
