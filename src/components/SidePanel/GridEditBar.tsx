import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Minus, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import type { CardLayout, SidePanelCard } from '../../types';
import { moveCard, resizeCard, toBoxes, toLayouts, type MoveDirection } from './gridEdit';
import type { GridItem } from './spacerLayout';

interface Props {
  cards: readonly SidePanelCard[];
  cols: number;
  /** Card the buttons act on; none shows a hint instead. */
  selected?: SidePanelCard;
  /** A card's form is open: it holds its own copy of the size, so the grid waits for it to close. */
  formOpen?: boolean;
  /** Offered right after a deletion: a slip of the finger must not cost a configured card. */
  onUndoDelete?: () => void;
  onLayoutChange: (layouts: Record<string, CardLayout>) => void;
  onEdit: (card: SidePanelCard) => void;
  onDelete: (card: SidePanelCard) => void;
}

const MOVES = [
  { direction: 'left', label: 'Move left', Icon: ArrowLeft },
  { direction: 'up', label: 'Move up', Icon: ArrowUp },
  { direction: 'down', label: 'Move down', Icon: ArrowDown },
  { direction: 'right', label: 'Move right', Icon: ArrowRight },
] as const satisfies readonly { direction: MoveDirection; label: string; Icon: typeof ArrowUp }[];

/** Finger-sized controls for the selected card, always visible under the grid. */
export default function GridEditBar({ cards, cols, selected, formOpen, onUndoDelete, onLayoutChange, onEdit, onDelete }: Props) {
  if (formOpen) {
    return (
      <div className="grid-edit-bar grid-edit-hint" role="status">
        <span>Save or cancel the card to keep arranging</span>
      </div>
    );
  }

  if (!selected) {
    return (
      <div className="grid-edit-bar grid-edit-hint" role="status">
        {onUndoDelete ? (
          <>
            <span>Card deleted</span>
            <button className="grid-edit-undo" onClick={onUndoDelete}>
              <Undo2 size={18} strokeWidth={2} />
              Undo
            </button>
          </>
        ) : (
          <span>Tap a card to move, resize or edit it</span>
        )}
      </div>
    );
  }

  const boxes = toBoxes(cards, cols);
  const box = boxes.find(b => b.i === selected.id);
  const isFill = selected.type === 'spacer' && !!selected.fill;
  const apply = (next: GridItem[] | null) => () => {
    if (next) onLayoutChange(toLayouts(cards, next));
  };

  const sizeControl = (name: string, value: number | undefined, dw: number, dh: number) => {
    // A fill space takes its size from the screen.
    const smaller = isFill ? null : resizeCard(boxes, selected.id, -dw, -dh, cols);
    const larger = isFill ? null : resizeCard(boxes, selected.id, dw, dh, cols);
    return (
      <div className="grid-edit-size" role="group" aria-label={name}>
        <button className="grid-edit-btn" disabled={!smaller} onClick={apply(smaller)} aria-label={`Decrease ${name.toLowerCase()}`}>
          <Minus size={20} strokeWidth={2} />
        </button>
        <span className="grid-edit-size-label">
          {name}
          <strong>{isFill ? 'Auto' : value}</strong>
        </span>
        <button className="grid-edit-btn" disabled={!larger} onClick={apply(larger)} aria-label={`Increase ${name.toLowerCase()}`}>
          <Plus size={20} strokeWidth={2} />
        </button>
      </div>
    );
  };

  return (
    <div className="grid-edit-bar">
      <div className="grid-edit-row">
        {MOVES.map(({ direction, label, Icon }) => {
          const next = moveCard(boxes, selected.id, direction, cols);
          return (
            <button key={direction} className="grid-edit-btn" disabled={!next} onClick={apply(next)} aria-label={label} title={label}>
              <Icon size={20} strokeWidth={2} />
            </button>
          );
        })}
        <button className="grid-edit-btn grid-edit-btn-edit" onClick={() => onEdit(selected)} aria-label="Edit card" title="Edit card">
          <Pencil size={19} strokeWidth={2} />
        </button>
        <button className="grid-edit-btn grid-edit-btn-delete" onClick={() => onDelete(selected)} aria-label="Delete card" title="Delete card">
          <Trash2 size={19} strokeWidth={2} />
        </button>
      </div>
      <div className="grid-edit-row">
        {sizeControl('Width', box?.w, 1, 0)}
        {sizeControl('Height', box?.h, 0, 1)}
      </div>
    </div>
  );
}
