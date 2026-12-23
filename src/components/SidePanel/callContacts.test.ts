import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HAState, ScriptCard } from '../../types';
import type { HALike } from '../../services/haWebSocket';
import { CALL_START_TIMEOUT_MS, callContacts, callTexts, placeCall } from './callContacts';
import { ACTION_PRESETS, contactsFromScripts } from './cardActions';

const papa = { label: 'Papa', entityId: 'script.appeler_papa', pictureEntityId: 'person.papa' };
const maman = { label: 'Maman', entityId: 'script.appeler_maman' };

function card(extra: Partial<ScriptCard> = {}): ScriptCard {
  return { id: 'c1', type: 'script', title: 'Appeler', entityId: papa.entityId, layout: { x: 0, y: 0, w: 4, h: 2 }, ...extra };
}

function fakeHa(callService: HALike['callService'] = async () => {}) {
  return { callService: vi.fn(callService) } as unknown as HALike & { callService: ReturnType<typeof vi.fn> };
}

describe('callContacts', () => {
  it('returns the people of the card in order', () => {
    expect(callContacts(card({ contacts: [papa, maman] }))).toEqual([papa, maman]);
  });

  it('is empty for an ordinary action card', () => {
    expect(callContacts(card())).toEqual([]);
  });

  it('skips people without a name or without anything to run', () => {
    expect(callContacts(card({ contacts: [{ label: ' ', entityId: 'script.x' }, { label: 'Papi', entityId: '' }, maman] }))).toEqual([maman]);
  });

  it('ignores a malformed list from an imported backup', () => {
    expect(callContacts(card({ contacts: 'papa' as unknown as ScriptCard['contacts'] }))).toEqual([]);
    expect(callContacts(card({ contacts: [null, 3, {}] as unknown as ScriptCard['contacts'] }))).toEqual([]);
  });
});

describe('placeCall', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('starts the script of the chosen person only', async () => {
    const ha = fakeHa();
    await expect(placeCall(ha, maman)).resolves.toBe(true);
    expect(ha.callService).toHaveBeenCalledTimes(1);
    expect(ha.callService).toHaveBeenCalledWith('script', 'turn_on', 'script.appeler_maman', undefined);
  });

  it('waits for the followed entity to confirm the call', async () => {
    let state = 'idle';
    const done = placeCall(fakeHa(), papa, () => state === 'calling');
    await vi.advanceTimersByTimeAsync(1000);
    state = 'calling';
    await vi.advanceTimersByTimeAsync(500);
    await expect(done).resolves.toBe(true);
  });

  it('notices a call that starts while Home Assistant is still answering', async () => {
    // A script that rings and settles before the service call returns must not look like a failure.
    let calling = false;
    const ha = fakeHa(async () => {
      calling = true;
      await new Promise(r => setTimeout(r, 600));
      calling = false;
    });
    const done = placeCall(ha, papa, () => calling);
    await vi.advanceTimersByTimeAsync(CALL_START_TIMEOUT_MS + 1000);
    await expect(done).resolves.toBe(true);
  });

  it('reports a call that never starts', async () => {
    const done = placeCall(fakeHa(), papa, () => false);
    await vi.advanceTimersByTimeAsync(CALL_START_TIMEOUT_MS + 500);
    await expect(done).resolves.toBe(false);
  });

  it('reports a refused service call', async () => {
    const ha = fakeHa(async () => { throw new Error('not connected'); });
    await expect(placeCall(ha, papa)).resolves.toBe(false);
  });

  it('gives up when Home Assistant never answers', async () => {
    const ha = fakeHa(() => new Promise<void>(() => {}));
    const done = placeCall(ha, papa);
    await vi.advanceTimersByTimeAsync(CALL_START_TIMEOUT_MS + 500);
    await expect(done).resolves.toBe(false);
  });
});

describe('callTexts', () => {
  it('speaks French on a French device', () => {
    expect(callTexts('fr-FR').calling).toBe('J’appelle…');
    expect(callTexts('fr').failed('Papa')).toBe('L’appel à Papa n’est pas parti. Réessaie.');
  });

  it('falls back to English', () => {
    expect(callTexts('en-US').calling).toBe('Calling…');
    expect(callTexts(undefined).failed('Dad')).toBe('The call to Dad didn’t start. Try again.');
  });
});

describe('call preset', () => {
  const entities = [
    { entity_id: 'script.appeler_papa', friendly_name: 'Appeler Papa' },
    { entity_id: 'script.appeler_maman', friendly_name: 'Appeler Maman' },
    { entity_id: 'script.call_grandma' },
    { entity_id: 'script.recall_scene', friendly_name: 'Recall scene' },
    { entity_id: 'light.appeler', friendly_name: 'Appeler' },
    { entity_id: 'sensor.papa_etat_de_l_appel', friendly_name: 'Papa État de l’appel' },
    { entity_id: 'sensor.maison_etat_de_l_appel', friendly_name: 'Tablette État de l’appel' },
  ];

  it('finds the call scripts and names the people after them', () => {
    expect(contactsFromScripts(entities)).toEqual([
      { label: 'Papa', entityId: 'script.appeler_papa' },
      { label: 'Maman', entityId: 'script.appeler_maman' },
      { label: 'Grandma', entityId: 'script.call_grandma' },
    ]);
  });

  it('follows the tablet, not the phone of a parent', () => {
    const preset = ACTION_PRESETS.find(p => p.id === 'call');
    expect(preset?.contacts?.(entities)).toHaveLength(3);
    expect(preset?.stateEntity?.(entities)).toBe('sensor.maison_etat_de_l_appel');
    // "calling" also shows up when the microphone is blocked, so it proves nothing.
    expect(preset?.activeStates).toEqual(['in_call']);
    expect(preset?.requirePin).toBeFalsy();
  });

  it('has nobody to propose without call scripts', () => {
    expect(contactsFromScripts([{ entity_id: 'script.good_night', friendly_name: 'Good night' }])).toEqual([]);
  });
});

describe('entity pictures', () => {
  const person = (entity_picture?: unknown): HAState => ({ entity_id: 'person.papa', state: 'home', attributes: { entity_picture } }) as HAState;

  it('loads a Home Assistant photo from the configured server', async () => {
    vi.stubGlobal('window', { location: { protocol: 'https:' } });
    vi.doMock('../../services/settingsStore', () => ({ getSetting: () => ({ haSettings: { url: 'ha.example', port: 443, token: '' } }) }));
    const { entityPictureUrl } = await import('../../services/cameraApi');
    expect(entityPictureUrl(person('/api/image/serve/abc/512x512'))).toBe('https://ha.example:443/api/image/serve/abc/512x512');
    expect(entityPictureUrl(person('https://cdn.example/p.jpg'))).toBe('https://cdn.example/p.jpg');
    expect(entityPictureUrl(person('data:image/svg+xml,abc'))).toBe('data:image/svg+xml,abc');
    expect(entityPictureUrl(person())).toBeNull();
    expect(entityPictureUrl(person(42))).toBeNull();
    expect(entityPictureUrl(undefined)).toBeNull();
    vi.doUnmock('../../services/settingsStore');
    vi.unstubAllGlobals();
  });
});
