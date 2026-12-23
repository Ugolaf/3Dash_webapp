import { useRef, useState, useEffect, useCallback } from 'react';
import { Settings, Plus, LogOut, PanelLeftOpen, PanelBottomOpen } from 'lucide-react';
import type { SidePanelConfig, SidePanelCard, HAState, CardLayout } from '../../types';
import type { HALike } from '../../services/haWebSocket';
import CardGrid from './CardGrid';
import GridEditBar from './GridEditBar';
import { hasVisibleCards } from './spacerLayout';
import './SidePanel.css';

interface Props {
  config: SidePanelConfig | undefined;
  ha: HALike | null;
  cardStates: Record<string, HAState>;
  onSettingsOpen?: () => void;
  /** Current panel size in px (width on desktop, height on mobile). */
  panelSize: number;
  /** Called while dragging the resize handle. */
  onPanelResize: (size: number) => void;
  /** Panel folded away into a small restore button (still shown in edit mode). */
  collapsed?: boolean;
  /** Dragging past the minimum size collapses; the restore button expands. */
  onCollapsedChange?: (collapsed: boolean) => void;
  editMode?: boolean;
  /** The card form is open: the grid is locked until it closes. */
  cardFormOpen?: boolean;
  onEditDone?: () => void;
  onLayoutChange?: (layouts: Record<string, CardLayout>) => void;
  onSetTemperature?: (entityId: string, temperature: number) => void;
  onSetHvacMode?: (entityId: string, mode: string) => void;
  onCardEdit?: (card: SidePanelCard) => void;
  onCardDelete?: (cardId: string) => void;
  /** Puts a deleted card back, with the positions the cards had before. */
  onCardRestore?: (card: SidePanelCard, layouts: Record<string, CardLayout>) => void;
  onCardAdd?: () => void;
  onExitSimulation?: () => void;
}

const NO_CARDS: SidePanelCard[] = [];
/** Glass inset from the window edge + inner padding + border, used until the first measurement. */
const PANEL_CHROME = 38;
const MIN_SIZE_DESKTOP = 350;
const MIN_SIZE_MOBILE = 120;
/** Size used when reopening a panel that was already at its minimum before being collapsed. */
const DEFAULT_SIZE_DESKTOP = 350;
const DEFAULT_SIZE_MOBILE = 280;
/** How far past the minimum size the handle must be dragged for release to collapse the panel. */
const COLLAPSE_OVERDRAG = 40;

export default function SidePanel({ config, ha, cardStates, onSettingsOpen, panelSize, onPanelResize, collapsed, onCollapsedChange, editMode, cardFormOpen, onEditDone, onLayoutChange, onSetTemperature, onSetHvacMode, onCardEdit, onCardDelete, onCardRestore, onCardAdd, onExitSimulation }: Props) {
  const innerRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const [gridSize, setGridSize] = useState({ width: panelSize - PANEL_CHROME, height: 200 });
  const dragging = useRef(false);
  /** Pixels dragged past the minimum size; the glass follows the pointer out of view. */
  const [overdrag, setOverdrag] = useState(0);
  // An empty panel is just chrome around a Settings button: hide it and float the controls instead.
  const hasCards = hasVisibleCards(config);
  const visible = (hasCards && !collapsed) || !!editMode;
  const cards = config?.cards ?? NO_CARDS;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<{ card: SidePanelCard; layouts: Record<string, CardLayout> } | null>(null);
  const selected = cards.find(c => c.id === selectedId);

  useEffect(() => {
    if (editMode) return;
    setSelectedId(null);
    setDeleted(null);
  }, [editMode]);

  // A card just added (or restored) is the one to place next.
  const knownIds = useRef<Set<string> | null>(null);
  useEffect(() => {
    const added = editMode && knownIds.current ? cards.filter(c => !knownIds.current?.has(c.id)) : [];
    if (added.length === 1) {
      setSelectedId(added[0].id);
      setDeleted(null);
    }
    knownIds.current = editMode ? new Set(cards.map(c => c.id)) : null;
  }, [cards, editMode]);

  const handleSelect = (cardId: string) => {
    setSelectedId(cardId);
    setDeleted(null);
  };
  const handleDelete = (card: SidePanelCard) => {
    setDeleted({ card, layouts: Object.fromEntries(cards.map(c => [c.id, c.layout])) });
    setSelectedId(null);
    onCardDelete?.(card.id);
  };
  const handleUndoDelete = () => {
    if (deleted) onCardRestore?.(deleted.card, deleted.layouts);
  };

  // Edit mode needs the panel open; an empty panel is already hidden.
  const canCollapse = hasCards && !editMode;

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    // Measure the real content box so the grid follows the glass inset and padding.
    // The height left for the cards stops above the footer buttons.
    const measure = () => {
      const box = getComputedStyle(el);
      const width = el.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
      const inner = el.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom);
      const height = Math.max(0, inner - (footerRef.current?.offsetHeight ?? 0));
      setGridSize(prev => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (footerRef.current) observer.observe(footerRef.current);
    return () => observer.disconnect();
  }, [visible, editMode, !!onExitSimulation, !!onSettingsOpen]);

  // Detect mobile layout (matches CSS media query)
  const isMobile = useCallback(() => window.matchMedia('(max-width: 768px)').matches, []);

  // Drag handling — works for both mouse and touch
  const onDragStart = useCallback((startX: number, startY: number) => {
    dragging.current = true;
    const startSize = panelSize;
    const mobile = isMobile();

    const minSize = mobile ? MIN_SIZE_MOBILE : MIN_SIZE_DESKTOP;
    const maxSize = mobile ? window.innerHeight * 0.7 : window.innerWidth * 0.5;
    let over = 0;

    const onMove = (clientX: number, clientY: number) => {
      if (!dragging.current) return;
      // Mobile: dragging up grows the bottom sheet. Desktop: dragging right grows the sidebar.
      const newSize = mobile ? startSize + (startY - clientY) : startSize + (clientX - startX);
      onPanelResize(Math.max(minSize, Math.min(newSize, maxSize)));
      // Below the minimum the panel stops shrinking and slides out with the pointer instead,
      // like dismissing an iOS sheet.
      over = canCollapse ? Math.max(0, minSize - newSize) : 0;
      setOverdrag(over);
    };

    const onEnd = () => {
      dragging.current = false;
      setOverdrag(0);
      if (over >= COLLAPSE_OVERDRAG) {
        // The drag clamped the size to the minimum; reopen at the size it had before instead.
        const defaultSize = mobile ? DEFAULT_SIZE_MOBILE : DEFAULT_SIZE_DESKTOP;
        onPanelResize(startSize > minSize + COLLAPSE_OVERDRAG ? startSize : Math.max(defaultSize, minSize));
        onCollapsedChange?.(true);
      }
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', onEnd);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', onEnd);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    const handleMouseMove = (e: MouseEvent) => onMove(e.clientX, e.clientY);
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1) onMove(e.touches[0].clientX, e.touches[0].clientY);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', onEnd);
    document.addEventListener('touchmove', handleTouchMove, { passive: true });
    document.addEventListener('touchend', onEnd);
    document.body.style.cursor = mobile ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';
  }, [panelSize, onPanelResize, onCollapsedChange, canCollapse, isMobile]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    onDragStart(e.clientX, e.clientY);
  }, [onDragStart]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      onDragStart(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, [onDragStart]);

  if (!visible) {
    return (
      <div className="side-panel-floating">
        {hasCards && collapsed && (
          <button
            className="floating-restore-btn glass"
            onClick={() => onCollapsedChange?.(false)}
            aria-label="Show panel"
            title="Show panel"
          >
            <PanelLeftOpen className="restore-icon-desktop" size={20} strokeWidth={1.75} />
            <PanelBottomOpen className="restore-icon-mobile" size={20} strokeWidth={1.75} />
          </button>
        )}
        {onSettingsOpen && (
          <button className="floating-settings-btn glass" onClick={onSettingsOpen} aria-label="Settings" title="Settings">
            <Settings size={20} strokeWidth={1.75} />
          </button>
        )}
        {onExitSimulation && (
          <button className="floating-exit-sim-btn glass" onClick={onExitSimulation}>
            <LogOut size={15} strokeWidth={2} />
            Exit Simulation
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`side-panel${overdrag > 0 ? ' collapsing' : ''}`}
      style={{
        width: `${panelSize}px`,
        '--collapse-offset': `${overdrag}px`,
        '--collapse-progress': Math.min(1, overdrag / COLLAPSE_OVERDRAG),
      } as React.CSSProperties}
    >
      <div className="side-panel-inner" ref={innerRef}>
        <div className="side-panel-content">
          {config && (hasCards || (editMode && cards.length > 0)) && (
            <CardGrid
              config={config}
              ha={ha}
              cardStates={cardStates}
              width={gridSize.width}
              height={gridSize.height}
              editMode={editMode}
              onLayoutChange={onLayoutChange}
              onSetTemperature={onSetTemperature}
              onSetHvacMode={onSetHvacMode}
              locked={cardFormOpen}
              selectedId={selectedId}
              onSelect={handleSelect}
            />
          )}
          {!editMode && (
            <div className="side-panel-footer" ref={footerRef}>
              {onSettingsOpen && (
                <button className="side-panel-settings-btn" onClick={onSettingsOpen}>
                  <Settings size={15} strokeWidth={1.75} />
                  Settings
                </button>
              )}
              {onExitSimulation && (
                <button className="side-panel-exit-sim-btn" onClick={onExitSimulation}>
                  <LogOut size={15} strokeWidth={2} />
                  Exit Simulation
                </button>
              )}
            </div>
          )}
        </div>
        {/* Outside the scrolling area: the edit controls stay in reach however long the grid is. */}
        {editMode && (
          <div className="side-panel-footer side-panel-edit-footer" ref={footerRef}>
            <GridEditBar
              cards={cards}
              cols={config?.columns ?? 4}
              selected={selected}
              formOpen={cardFormOpen}
              onUndoDelete={deleted ? handleUndoDelete : undefined}
              onLayoutChange={layouts => onLayoutChange?.(layouts)}
              onEdit={card => onCardEdit?.(card)}
              onDelete={handleDelete}
            />
            <div className="side-panel-edit-actions">
              <button className="side-panel-add-btn" disabled={cardFormOpen} onClick={onCardAdd}>
                <Plus size={17} strokeWidth={2} />
                Add Card
              </button>
              <button className="side-panel-done-btn" disabled={cardFormOpen} onClick={onEditDone}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
      <div
        className="side-panel-handle"
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
      >
        <div className="side-panel-handle-bar" />
      </div>
    </div>
  );
}
