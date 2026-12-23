import { useState, useRef, useCallback } from 'react';
import { Loader2, Check, X } from 'lucide-react';
import type { CardAction, HAState, ScriptCard } from '../../../types';
import type { HALike } from '../../../services/haWebSocket';
import { cardColorVar, cardFollowedEntity, cardTapAction, isCardActive, runCardAction, stateLabel } from '../cardActions';
import { callContacts, callTexts } from '../callContacts';
import CardIcon from './CardIcon';

type FeedbackState = 'idle' | 'loading' | 'success' | 'error';

/** Delay (ms) before a single-tap fires (to wait for possible double-tap). */
const DOUBLE_TAP_DELAY = 300;
/** Duration (ms) a pointer must be held to trigger a long-press. */
const LONG_PRESS_DELAY = 500;

interface Props {
  card: ScriptCard;
  ha: HALike | null;
  /** State of the entity the card follows (see `cardFollowedEntity`). */
  state?: HAState;
  /** Opens the card's sheet (alarm keypad, people to call); tapping such a card calls this instead of running an action. */
  onOpenSheet?: () => void;
  /** Asks for the side panel PIN; resolves true once it was entered. */
  confirmPin?: () => Promise<boolean>;
}

export default function ScriptCardView({ card, ha, state, onOpenSheet, confirmPin }: Props) {
  const callsPeople = callContacts(card).length > 0;
  const opensSheet = !!card.alarmEntityId || callsPeople;
  const [feedback, setFeedback] = useState<FeedbackState>('idle');
  const feedbackTimer = useRef<ReturnType<typeof setTimeout>>();
  const tapTimer = useRef<ReturnType<typeof setTimeout>>();
  const longPressTimer = useRef<ReturnType<typeof setTimeout>>();
  const tapCount = useRef(0);
  const longPressFired = useRef(false);
  const pinPending = useRef(false);

  /** Protected cards fail closed without the PIN; one prompt at a time. */
  const unlock = useCallback(async (): Promise<boolean> => {
    if (!card.requirePin) return true;
    if (pinPending.current) return false;
    pinPending.current = true;
    try {
      return (await confirmPin?.()) === true;
    } finally {
      pinPending.current = false;
    }
  }, [card.requirePin, confirmPin]);

  const run = useCallback(async (action: CardAction) => {
    if (!ha || feedback === 'loading') return;
    // Tap, double and long press alike.
    if (!(await unlock())) return;
    clearTimeout(feedbackTimer.current);
    setFeedback('loading');
    try {
      await runCardAction(ha, action);
      setFeedback('success');
    } catch {
      setFeedback('error');
    }
    feedbackTimer.current = setTimeout(() => setFeedback('idle'), 1500);
  }, [ha, feedback, unlock]);

  const turnOn = useCallback((entityId: string) => run({ service: 'turn_on', entityIds: [entityId] }), [run]);

  const handleTap = useCallback(async () => {
    // Such a card only ever opens its sheet (never in grid edit mode, where there is no handler),
    // and only past the PIN when it is protected.
    if (opensSheet) {
      if (onOpenSheet && await unlock()) onOpenSheet();
    } else {
      run(cardTapAction(card));
    }
  }, [card, opensSheet, run, onOpenSheet, unlock]);

  const handleDoubleTap = useCallback(() => {
    if (card.doublePressEntityId) {
      turnOn(card.doublePressEntityId);
    } else {
      handleTap();
    }
  }, [card.doublePressEntityId, turnOn, handleTap]);

  const handleLongPress = useCallback(() => {
    if (card.longPressEntityId) {
      turnOn(card.longPressEntityId);
    }
  }, [card.longPressEntityId, turnOn]);

  /* ── Pointer events for combined gesture detection ── */

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    longPressFired.current = false;

    longPressTimer.current = setTimeout(() => {
      longPressFired.current = true;
      handleLongPress();
    }, LONG_PRESS_DELAY);
  }, [handleLongPress]);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    clearTimeout(longPressTimer.current);

    // If long-press already fired, skip tap handling
    if (longPressFired.current) return;

    tapCount.current += 1;

    if (tapCount.current === 1) {
      // Wait to see if a second tap arrives
      tapTimer.current = setTimeout(() => {
        tapCount.current = 0;
        handleTap();
      }, DOUBLE_TAP_DELAY);
    } else if (tapCount.current >= 2) {
      clearTimeout(tapTimer.current);
      tapCount.current = 0;
      handleDoubleTap();
    }
  }, [handleTap, handleDoubleTap]);

  const handlePointerCancel = useCallback(() => {
    clearTimeout(longPressTimer.current);
    clearTimeout(tapTimer.current);
    tapCount.current = 0;
  }, []);

  const renderIcon = () => {
    const size = 20;
    const stroke = 2;
    switch (feedback) {
      case 'loading':
        return <Loader2 size={size} strokeWidth={stroke} className="script-card-spinner" />;
      case 'success':
        return <Check size={size} strokeWidth={2.5} className="script-card-check" />;
      case 'error':
        return <X size={size} strokeWidth={2.5} className="script-card-error" />;
      default:
        return card.icon ? <CardIcon name={card.icon} size={size} strokeWidth={stroke} /> : null;
    }
  };

  const followed = cardFollowedEntity(card);
  const active = !!followed && isCardActive(card, state);
  const label = (value: string) => (callsPeople && callTexts(navigator.language).states[value]) || stateLabel(value);
  const status = followed && state ? label(state.state) : undefined;
  const classes = [
    'script-card',
    active && 'is-active',
    feedback === 'success' && 'is-success',
    feedback === 'error' && 'is-error',
  ].filter(Boolean).join(' ');

  return (
    // The host is a size container so the tile can lay itself out from its own shape.
    <div className="script-card-host">
      <button
        className={classes}
        style={{ '--tile-color': cardColorVar(card.color) } as React.CSSProperties}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        disabled={!ha || feedback === 'loading'}
        aria-pressed={followed && !opensSheet ? active : undefined}
        aria-haspopup={opensSheet ? 'dialog' : undefined}
        title={card.showTitle === false ? card.title : undefined}
      >
        <span className="script-card-bubble">{renderIcon()}</span>
        {(card.showTitle !== false || status) && (
          <span className="script-card-text">
            {card.showTitle !== false && <span className="script-card-label">{card.title}</span>}
            {status && <span className="script-card-status">{status}</span>}
          </span>
        )}
      </button>
    </div>
  );
}
