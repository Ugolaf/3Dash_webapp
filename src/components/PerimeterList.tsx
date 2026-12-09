import type { GatePathConfig, PerimeterZoneConfig } from '../types';
import { isEventEntity } from '../utils/perimeter';

interface Props {
  zones: PerimeterZoneConfig[];
  paths: GatePathConfig[];
  selectedZoneIdx: number | null;
  selectedPathIdx: number | null;
  onSelectZone: (idx: number) => void;
  onDeleteZone: (idx: number) => void;
  onDuplicateZone: (idx: number) => void;
  onSelectPath: (idx: number) => void;
  onDeletePath: (idx: number) => void;
}

/** One tab for the whole perimeter: detection zones, then gate paths. */
export default function PerimeterList({
  zones,
  paths,
  selectedZoneIdx,
  selectedPathIdx,
  onSelectZone,
  onDeleteZone,
  onDuplicateZone,
  onSelectPath,
  onDeletePath,
}: Props) {
  if (zones.length === 0 && paths.length === 0) {
    return (
      <div className="list-empty">
        No perimeter on this floor.<br />
        Click <strong>Add Zone</strong> to draw what an outdoor detector watches,
        or <strong>Add Path</strong> for the gate-to-door path shown while a timer runs.
      </div>
    );
  }

  return (
    <>
      {zones.length > 0 && <div className="list-group-label">Zones</div>}
      {zones.map((z, i) => (
        <div
          key={z.id}
          className={`light-item${selectedZoneIdx === i ? ' selected' : ''}`}
          onClick={() => onSelectZone(i)}
        >
          <div className="light-item-icon">{isEventEntity(z.entityId) ? '🔔' : '📡'}</div>
          <div className="light-item-info">
            <div className="light-item-name">{z.label || z.entityId}</div>
            <div className="light-item-meta">
              {z.entityId} · {Math.round((z.angle * 180) / Math.PI)}° · {z.range} m{z.cameraEntityId ? ' · camera' : ''}
            </div>
          </div>
          <button
            className="light-item-dup"
            title="Duplicate"
            onClick={(e) => { e.stopPropagation(); onDuplicateZone(i); }}
          >
            &#x29C9;
          </button>
          <button
            className="light-item-del"
            onClick={(e) => { e.stopPropagation(); onDeleteZone(i); }}
          >
            &times;
          </button>
        </div>
      ))}

      {paths.length > 0 && <div className="list-group-label">Gate paths</div>}
      {paths.map((p, i) => (
        <div
          key={p.id}
          className={`light-item${selectedPathIdx === i ? ' selected' : ''}`}
          onClick={() => onSelectPath(i)}
        >
          <div className="light-item-icon">{'🚶'}</div>
          <div className="light-item-info">
            <div className="light-item-name">{p.label || p.timerEntityId}</div>
            <div className="light-item-meta">
              {p.timerEntityId} · {p.points.length} points
            </div>
          </div>
          <button
            className="light-item-del"
            onClick={(e) => { e.stopPropagation(); onDeletePath(i); }}
          >
            &times;
          </button>
        </div>
      ))}
    </>
  );
}
