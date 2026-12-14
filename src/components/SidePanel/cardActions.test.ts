import { describe, expect, it } from 'vitest';
import { ACTION_PRESETS, planServiceCalls } from './cardActions';

// Entity ids of the user's Home Assistant (read-only inventory).
const entities = [
  'alarm_control_panel.alarmo', 'alarm_control_panel.blink_maison_laplace',
  'script.alarme_peripherique_activer', 'script.alarme_peripherique_desactiver',
  'script.alarme_peripherique_declenchee', 'script.maison_bonne_nuit',
  'input_boolean.alarme_peripherique_active',
].map(entity_id => ({ entity_id }));

const preset = (id: string) => {
  const p = ACTION_PRESETS.find(x => x.id === id);
  if (!p) throw new Error(`missing preset ${id}`);
  return p;
};

describe('simulation presets', () => {
  it('runs the perimeter reaction script with a Simulation zone, behind the PIN', () => {
    const p = preset('simulate_perimeter');
    expect(p.targets(entities)).toEqual(['script.alarme_peripherique_declenchee']);
    expect(p.requirePin).toBe(true);
    expect(planServiceCalls({ service: p.service, entityIds: p.targets(entities), data: p.data })).toEqual([
      { domain: 'script', service: 'turn_on', entityIds: ['script.alarme_peripherique_declenchee'] },
    ]);
    expect(p.data).toEqual({ variables: { zone: 'Simulation', source: '3Dash' } });
  });

  it('triggers Alarmo, not the Blink panel, behind the PIN', () => {
    const p = preset('simulate_alarm');
    expect(p.service).toBe('alarm_control_panel.alarm_trigger');
    expect(p.targets(entities)).toEqual(['alarm_control_panel.alarmo']);
    expect(p.requirePin).toBe(true);
  });

  it('keeps the perimeter activation preset on the "activer" script', () => {
    expect(preset('perimeter_alarm').targets(entities)).toEqual(['script.alarme_peripherique_activer']);
  });
});
