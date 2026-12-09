import { useState, useEffect, useCallback, useMemo } from 'react';
import { generateUUID } from '../utils/uuid';
import type { GatePathConfig, LightPosition } from '../types';
import EntityPicker, { type HAEntityOption } from './EntityPicker';
import { FormPanel, AccordionSection } from './FormPanel';

interface Props {
  open: boolean;
  editPath: GatePathConfig | null;
  /** Owned by the editor: each click on the model while tracing appends one. */
  points: LightPosition[];
  onPointsChange: (points: LightPosition[]) => void;
  tracing: boolean;
  onStartTracing: () => void;
  onStopTracing: () => void;
  onSave: (cfg: GatePathConfig) => void;
  onClose: () => void;
  haEntities?: HAEntityOption[];
}

export default function GatePathForm({
  open,
  editPath,
  points,
  onPointsChange,
  tracing,
  onStartTracing,
  onStopTracing,
  onSave,
  onClose,
  haEntities = [],
}: Props) {
  const [label, setLabel] = useState('');
  const [timerEntityId, setTimerEntityId] = useState('');

  const timerEntities = useMemo(() => haEntities.filter((e) => e.entity_id.startsWith('timer.')), [haEntities]);

  useEffect(() => {
    if (!open) return;
    setLabel(editPath?.label ?? '');
    setTimerEntityId(editPath?.timerEntityId ?? '');
  }, [open, editPath]);

  const handleSave = useCallback(() => {
    const id = timerEntityId.trim();
    if (!id) {
      alert('A timer entity is required (e.g. timer.gate_pass)');
      return;
    }
    if (points.length < 2) {
      alert('Click at least two points on the ground: the gate first, then toward the door');
      return;
    }
    onSave({
      id: editPath?.id ?? generateUUID(),
      label: label.trim() || 'Gate pass',
      timerEntityId: id,
      points,
    });
  }, [editPath, label, timerEntityId, points, onSave]);

  const footer = (
    <>
      <button className="btn btn-primary" onClick={tracing ? onStopTracing : onStartTracing}>
        {tracing ? '✓ Done Tracing' : '✏️ Click to Add Points'}
      </button>
      <button className="btn btn-success" onClick={handleSave}>
        &#10003; Save Path
      </button>
      <button className="btn btn-ghost" onClick={onClose}>
        Cancel
      </button>
    </>
  );

  return (
    <FormPanel
      open={open}
      title={editPath ? 'Edit Gate Path' : 'Add Gate Path'}
      onClose={onClose}
      footer={footer}
    >
      <AccordionSection title="Timer" defaultOpen>
        <div className="field-group">
          <label className="field-label">Timer</label>
          <EntityPicker
            value={timerEntityId}
            onChange={setTimerEntityId}
            onSelect={(e) => { if (!label.trim() && e.friendly_name) setLabel(e.friendly_name); }}
            placeholder="timer.gate_pass"
            entities={timerEntities}
            className="field-input"
          />
        </div>
        <div className="field-group">
          <label className="field-label">Label</label>
          <input
            type="text"
            className="field-input"
            placeholder="e.g. Gate pass"
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>
      </AccordionSection>

      <AccordionSection title={`Path (${points.length} points)`} defaultOpen>
        <div className={`placement-hint${open ? ' visible' : ''}`}>
          Start tracing, then click the ground from the gate to the door — one
          click per bend. The path shows while the timer runs, with its countdown.
        </div>
        {points.map((p, i) => (
          <div key={i} className="pos-grid">
            <span className="pos-axis" style={{ color: i === 0 ? '#30d158' : 'var(--muted)' }}>
              {i === 0 ? 'Gate' : i + 1}
            </span>
            <span className="field-label" style={{ margin: 0 }}>
              x {p.x.toFixed(2)} · y {p.z.toFixed(2)}
            </span>
            <button
              className="btn btn-ghost"
              title="Remove point"
              onClick={() => onPointsChange(points.filter((_, j) => j !== i))}
            >
              &times;
            </button>
          </div>
        ))}
        <div className="field-group" style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost" disabled={points.length === 0} onClick={() => onPointsChange(points.slice(0, -1))}>
            Undo last
          </button>
          <button className="btn btn-ghost" disabled={points.length === 0} onClick={() => onPointsChange([])}>
            Clear
          </button>
        </div>
      </AccordionSection>
    </FormPanel>
  );
}
