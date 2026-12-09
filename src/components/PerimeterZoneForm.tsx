import { useState, useEffect, useCallback, useMemo } from 'react';
import { generateUUID } from '../utils/uuid';
import type { LightPosition, PerimeterZoneConfig } from '../types';
import { MAX_ZONE_ANGLE, MIN_ZONE_ANGLE, MIN_ZONE_RANGE } from '../utils/perimeter';
import EntityPicker, { type HAEntityOption } from './EntityPicker';
import { FormPanel, AccordionSection } from './FormPanel';

/** Sector shape, owned by the editor so the live preview follows the sliders. */
export interface ZoneShape {
  rotationY: number;
  angle: number;
  range: number;
}

interface Props {
  open: boolean;
  editZone: PerimeterZoneConfig | null;
  position: LightPosition;
  shape: ZoneShape;
  onShapeChange: (shape: ZoneShape) => void;
  onPositionChange: (pos: LightPosition) => void;
  onSave: (cfg: PerimeterZoneConfig) => void;
  onClose: () => void;
  onEnterPlacingMode: () => void;
  onExitPlacingMode: () => void;
  placingMode: boolean;
  haEntities?: HAEntityOption[];
}

const DEG = 180 / Math.PI;
const MAX_RANGE = 30;
const TRIGGER_HINT = /motion|mouvement|occupancy|presence|présence|person|personne|ding|doorbell|sonnette/i;

/** Detectors (binary_sensor) and doorbells (event), the likely ones first. */
function rankTriggers(entities: HAEntityOption[]): HAEntityOption[] {
  const candidates = entities.filter((e) => e.entity_id.startsWith('binary_sensor.') || e.entity_id.startsWith('event.'));
  const likely = (e: HAEntityOption) => TRIGGER_HINT.test(e.entity_id) || TRIGGER_HINT.test(e.friendly_name ?? '');
  return [...candidates.filter(likely), ...candidates.filter((e) => !likely(e))];
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export default function PerimeterZoneForm({
  open,
  editZone,
  position,
  shape,
  onShapeChange,
  onPositionChange,
  onSave,
  onClose,
  onEnterPlacingMode,
  onExitPlacingMode,
  placingMode,
  haEntities = [],
}: Props) {
  const [label, setLabel] = useState('');
  const [entityId, setEntityId] = useState('');
  const [cameraEntityId, setCameraEntityId] = useState('');

  const triggerEntities = useMemo(() => rankTriggers(haEntities), [haEntities]);
  const cameraEntities = useMemo(() => haEntities.filter((e) => e.entity_id.startsWith('camera.')), [haEntities]);

  useEffect(() => {
    if (!open) return;
    setLabel(editZone?.label ?? '');
    setEntityId(editZone?.entityId ?? '');
    setCameraEntityId(editZone?.cameraEntityId ?? '');
  }, [open, editZone]);

  const handlePosChange = useCallback(
    (axis: 'x' | 'y' | 'z', value: number) => {
      onPositionChange({ ...position, [axis]: parseFloat(value.toFixed(3)) });
    },
    [position, onPositionChange],
  );

  const setDirectionDeg = (deg: number) => onShapeChange({ ...shape, rotationY: ((clamp(deg, 0, 360) % 360) / DEG) });
  const setAngleDeg = (deg: number) => onShapeChange({ ...shape, angle: clamp(deg / DEG, MIN_ZONE_ANGLE, MAX_ZONE_ANGLE) });
  const setRange = (m: number) => onShapeChange({ ...shape, range: clamp(m, MIN_ZONE_RANGE, MAX_RANGE) });

  const handleSave = useCallback(() => {
    const id = entityId.trim();
    if (!id) {
      alert('A detector or doorbell entity is required (e.g. binary_sensor.front_motion or event.gate_ding)');
      return;
    }
    const cam = cameraEntityId.trim();
    onSave({
      id: editZone?.id ?? generateUUID(),
      label: label.trim() || 'Zone',
      entityId: id,
      position,
      rotationY: parseFloat(shape.rotationY.toFixed(4)),
      angle: parseFloat(shape.angle.toFixed(4)),
      range: parseFloat(shape.range.toFixed(2)),
      ...(cam ? { cameraEntityId: cam } : {}),
    });
  }, [editZone, label, entityId, cameraEntityId, position, shape, onSave]);

  const directionDeg = Math.round(((shape.rotationY * DEG) % 360 + 360) % 360);
  const angleDeg = Math.round(shape.angle * DEG);

  const footer = (
    <>
      <button
        className="btn btn-primary"
        onClick={placingMode ? onExitPlacingMode : onEnterPlacingMode}
      >
        {placingMode ? '✕ Cancel Placement' : '\u{1F4CD} Click Ground to Place'}
      </button>
      <button className="btn btn-success" onClick={handleSave}>
        &#10003; Save Zone
      </button>
      <button className="btn btn-ghost" onClick={onClose}>
        Cancel
      </button>
    </>
  );

  return (
    <FormPanel
      open={open}
      title={editZone ? 'Edit Zone' : 'Add Zone'}
      onClose={onClose}
      footer={footer}
    >
      <AccordionSection title="Detector" defaultOpen>
        <div className="field-group">
          <label className="field-label">Detector or doorbell</label>
          <EntityPicker
            value={entityId}
            onChange={setEntityId}
            onSelect={(e) => { if (!label.trim() && e.friendly_name) setLabel(e.friendly_name); }}
            placeholder="binary_sensor.front_motion"
            entities={triggerEntities}
            className="field-input"
          />
        </div>
        <div className="field-group">
          <label className="field-label">Label</label>
          <input
            type="text"
            className="field-input"
            placeholder="e.g. Gate"
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>
        <div className="field-group">
          <label className="field-label">Camera opened on tap (optional)</label>
          <EntityPicker
            value={cameraEntityId}
            onChange={setCameraEntityId}
            placeholder="camera.front"
            entities={cameraEntities}
            className="field-input"
          />
        </div>
      </AccordionSection>

      <AccordionSection title="Shape" defaultOpen>
        <div className={`placement-hint${open ? ' visible' : ''}`}>
          Click where the detector stands, then turn the sector toward what it
          watches. A doorbell (event entity) pulses and shows a banner when it rings.
        </div>
        <div className="pos-grid">
          <span className="pos-axis" style={{ color: 'var(--muted)' }}>Dir</span>
          <input type="range" className="pos-slider" min={0} max={360} step={5} value={directionDeg}
            onChange={(e) => setDirectionDeg(parseFloat(e.target.value))} />
          <input type="number" className="pos-num" min={0} max={360} step={5} value={directionDeg}
            onChange={(e) => setDirectionDeg(parseFloat(e.target.value) || 0)} />
        </div>
        <div className="pos-grid">
          <span className="pos-axis" style={{ color: 'var(--muted)' }}>Angle</span>
          <input type="range" className="pos-slider" min={10} max={360} step={5} value={angleDeg}
            onChange={(e) => setAngleDeg(parseFloat(e.target.value))} />
          <input type="number" className="pos-num" min={10} max={360} step={5} value={angleDeg}
            onChange={(e) => setAngleDeg(parseFloat(e.target.value) || 90)} />
        </div>
        <div className="pos-grid">
          <span className="pos-axis" style={{ color: 'var(--muted)' }}>Range</span>
          <input type="range" className="pos-slider" min={MIN_ZONE_RANGE} max={MAX_RANGE} step={0.5} value={shape.range}
            onChange={(e) => setRange(parseFloat(e.target.value))} />
          <input type="number" className="pos-num" min={MIN_ZONE_RANGE} max={MAX_RANGE} step={0.5} value={shape.range}
            onChange={(e) => setRange(parseFloat(e.target.value) || 5)} />
        </div>
      </AccordionSection>

      <AccordionSection title="Position" defaultOpen>
        {([
          { label: 'X', color: '#f87171', babylonAxis: 'x' as const, range: [-50, 50] as [number, number] },
          { label: 'Z', color: '#4ade80', babylonAxis: 'y' as const, range: [-2, 10] as [number, number] },
          { label: 'Y', color: '#38bdf8', babylonAxis: 'z' as const, range: [-50, 50] as [number, number] },
        ]).map(({ label: lbl, color, babylonAxis, range }) => (
          <div key={babylonAxis} className="pos-grid">
            <span className="pos-axis" style={{ color }}>{lbl}</span>
            <input
              type="range"
              className="pos-slider"
              min={range[0]}
              max={range[1]}
              step={0.05}
              value={position[babylonAxis]}
              onChange={(e) => handlePosChange(babylonAxis, parseFloat(e.target.value))}
            />
            <input
              type="number"
              className="pos-num"
              step={0.05}
              value={position[babylonAxis]}
              onChange={(e) => handlePosChange(babylonAxis, parseFloat(e.target.value) || 0)}
            />
          </div>
        ))}
      </AccordionSection>
    </FormPanel>
  );
}
