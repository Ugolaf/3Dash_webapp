import type { CallContact, ScriptCard } from '../../types';
import type { HALike } from '../../services/haWebSocket';
import { runCardAction } from './cardActions';

/** People a card offers to call. Tolerates hand-edited or imported configs. */
export function callContacts(card: ScriptCard): CallContact[] {
  if (!Array.isArray(card.contacts)) return [];
  return card.contacts.filter(c =>
    typeof c?.label === 'string' && c.label.trim() !== ''
    && typeof c.entityId === 'string' && c.entityId.trim() !== '');
}

/** How long a call may take to show up in Home Assistant before the sheet offers to try again. */
export const CALL_START_TIMEOUT_MS = 8000;
const POLL_MS = 200;

const wait = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

/**
 * Runs the contact's script and tells whether the call started. Home Assistant
 * accepts the script even when the call then fails, so `hasStarted` (the call
 * state followed by the card) decides when there is one.
 */
export async function placeCall(ha: HALike, contact: CallContact, hasStarted?: () => boolean): Promise<boolean> {
  const accepted = runCardAction(ha, { service: 'turn_on', entityIds: [contact.entityId] }).then(() => true, () => false);
  if (!hasStarted) return Promise.race([accepted, wait(CALL_START_TIMEOUT_MS).then(() => false)]);

  let refused = false;
  void accepted.then(ok => { refused = !ok; });
  for (let waited = 0; waited < CALL_START_TIMEOUT_MS && !refused; waited += POLL_MS) {
    if (hasStarted()) return true;
    await wait(POLL_MS);
  }
  return false;
}

interface CallTexts {
  calling: string;
  failed: (name: string) => string;
  /** Call states worth showing on the tile; the others keep their usual label. */
  states: Record<string, string>;
}

const ENGLISH: CallTexts = {
  calling: 'Calling…',
  failed: name => `The call to ${name} didn’t start. Try again.`,
  states: { idle: 'Ready', remote_ringing: 'Ringing…', calling: 'Calling…', connecting: 'Connecting…' },
};

const FRENCH: CallTexts = {
  calling: 'J’appelle…',
  failed: name => `L’appel à ${name} n’est pas parti. Réessaie.`,
  states: {
    idle: 'Prêt', offline: 'Hors ligne', calling: 'Appel…', ringing: 'Ça sonne…', remote_ringing: 'Ça sonne…',
    connecting: 'Connexion…', in_call: 'En ligne', held: 'En attente', terminating: 'Fin de l’appel',
    unavailable: 'Indisponible', unknown: 'Indisponible',
  },
};

/** Unlike the rest of the panel, the call sheet speaks the device's language: children use it. */
export function callTexts(language: string | undefined): CallTexts {
  return /^fr\b/i.test(language ?? '') ? FRENCH : ENGLISH;
}
