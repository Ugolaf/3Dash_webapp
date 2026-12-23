import { useState, useEffect, useRef, useCallback } from 'react';
import { GridLayout } from 'react-grid-layout';
import { verticalCompactor } from 'react-grid-layout/core';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import type { SidePanelConfig, SidePanelCard, HAState, CardLayout, IndicatorCard, ScriptCard } from '../../types';
import type { HALike } from '../../services/haWebSocket';
import ScriptCardView from './cards/ScriptCardView';
import IndicatorCardView from './cards/IndicatorCardView';
import GraphCardView from './cards/GraphCardView';
import IndicatorModal from './cards/IndicatorModal';
import AlarmPanelModal from './cards/AlarmPanelModal';
import CallContactsModal from './cards/CallContactsModal';
import PinPromptModal from './cards/PinPromptModal';
import { cardColorVar, cardFollowedEntity } from './cardActions';
import { callContacts } from './callContacts';
import { expandFillSpacers, inReadingOrder, rowsThatFit, type GridItem } from './spacerLayout';
import { useDemoMode } from '../../contexts/DemoModeContext';
import { useSimulationMode } from '../../contexts/SimulationModeContext';
import { DEMO_ALARM_CODE } from '../../services/demoHAConnection';
import { DEMO_PANEL_PIN } from '../../data/simulationData';
import '../SidePanel/CardPropertiesPanel.css';

interface Props {
  config: SidePanelConfig;
  ha: HALike | null;
  cardStates: Record<string, HAState>;
  width: number;
  /** Height left for the cards (panel minus its footer buttons), to size fill spacers. */
  height?: number;
  editMode?: boolean;
  onLayoutChange?: (layouts: Record<string, CardLayout>) => void;
  onSetTemperature?: (entityId: string, temperature: number) => void;
  onSetHvacMode?: (entityId: string, mode: string) => void;
  onCardEdit?: (card: SidePanelCard) => void;
  onCardDelete?: (cardId: string) => void;
}

const MOBILE_QUERY = '(max-width: 768px)';

/** A protected card waiting for the PIN sheet's answer. */
interface PinRequest {
  card: ScriptCard;
  resolve: (ok: boolean) => void;
}

function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY);
    const handler = (e: MediaQueryListEvent) => setMobile(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);
  return mobile;
}

export default function CardGrid({ config, ha, cardStates, width, height = 0, editMode, onLayoutChange, onSetTemperature, onSetHvacMode, onCardEdit, onCardDelete }: Props) {
  const isMobile = useIsMobile();
  const [selectedIndicator, setSelectedIndicator] = useState<IndicatorCard | null>(null);
  /** Action card whose sheet (alarm keypad, people to call) is open. */
  const [sheetCard, setSheetCard] = useState<ScriptCard | null>(null);
  const [pinRequest, setPinRequest] = useState<PinRequest | null>(null);
  // Mirrors the open request so a newer one can dismiss it (its card must not wait forever).
  const pinRequestRef = useRef<PinRequest | null>(null);

  const requestPin = (card: ScriptCard) => new Promise<boolean>(resolve => {
    // Never run a protected action from the layout editor.
    if (editMode) {
      resolve(false);
      return;
    }
    pinRequestRef.current?.resolve(false);
    const request = { card, resolve };
    pinRequestRef.current = request;
    setPinRequest(request);
  });
  const closeSheet = useCallback(() => setSheetCard(null), []);
  const { demoMode } = useDemoMode();
  const { simulationMode } = useSimulationMode();

  const renderCardContent = (card: typeof config.cards[number]) => {
    switch (card.type) {
      case 'script':
      {
        const followed = cardFollowedEntity(card);
        return (
          <ScriptCardView
            card={card}
            ha={ha}
            state={followed ? cardStates[followed] : undefined}
            onOpenSheet={editMode ? undefined : () => setSheetCard(card)}
            confirmPin={() => requestPin(card)}
          />
        );
      }
      case 'indicator':
        return (
          <div onClick={() => !editMode && setSelectedIndicator(card)} style={{ cursor: editMode ? undefined : 'pointer', width: '100%', height: '100%' }}>
            <IndicatorCardView card={card} state={cardStates[card.entityId]} />
          </div>
        );
      case 'graph':
        return <GraphCardView card={card} />;
      case 'spacer':
        // Invisible on the dashboard; a dashed box in the editor so it can be dragged and selected.
        return editMode
          ? <div className="spacer-card">{card.fill ? 'Space · fills to the bottom' : 'Space'}</div>
          : null;
    }
  };

  const renderCard = (card: typeof config.cards[number]) => (
    <>
      {renderCardContent(card)}
      {editMode && (
        <div className="card-edit-overlay">
          <button
            className="card-edit-btn card-edit-btn-delete"
            onClick={e => { e.stopPropagation(); onCardDelete?.(card.id); }}
            title="Delete card"
          >&#x2715;</button>
          <button
            className="card-edit-btn card-edit-btn-edit"
            onClick={e => { e.stopPropagation(); onCardEdit?.(card); }}
            title="Edit card"
          >&#x270E;</button>
        </div>
      )}
    </>
  );

  const cols = config.columns ?? 4;
  const rowHeight = config.rowHeight ?? 80;
  const MARGIN = 8;

  const fillIds = new Set(config.cards.filter(c => c.type === 'spacer' && c.fill).map(c => c.id));
  const layout = expandFillSpacers(
    config.cards.map(card => ({
      i: card.id,
      x: card.layout.x,
      y: card.layout.y,
      w: card.layout.w,
      h: card.layout.h,
      minW: 1,
      minH: 1,
      // Its height is computed, so a resize handle would do nothing.
      isResizable: fillIds.has(card.id) ? false : undefined,
    })),
    fillIds,
    cols,
    rowsThatFit(height, rowHeight, MARGIN),
    (items: GridItem[]) => verticalCompactor.compact(items, cols),
  );
  const rowsOf = new Map(layout.map(item => [item.i, item]));

  const handleLayoutChange = (newLayout: readonly { i: string; x: number; y: number; w: number; h: number }[]) => {
    if (!onLayoutChange) return;
    const layouts: Record<string, CardLayout> = {};
    const own = new Map(config.cards.map(c => [c.id, c.layout]));
    for (const item of newLayout) {
      // A fill spacer is sized from the screen: keep its own size, save only the row.
      const spacer = fillIds.has(item.i) ? own.get(item.i) : undefined;
      layouts[item.i] = spacer
        ? { ...spacer, y: item.y }
        : { x: item.x, y: item.y, w: item.w, h: item.h };
    }
    onLayoutChange(layouts);
  };

  const alarmModal = sheetCard?.alarmEntityId && (
    <AlarmPanelModal
      key={sheetCard.id}
      entityId={sheetCard.alarmEntityId}
      title={sheetCard.title}
      icon={sheetCard.icon}
      color={cardColorVar(sheetCard.color)}
      state={cardStates[sheetCard.alarmEntityId]}
      ha={ha}
      hint={demoMode || simulationMode ? `Demo code: ${DEMO_ALARM_CODE}` : undefined}
      onClose={closeSheet}
    />
  );

  const callModal = sheetCard && !sheetCard.alarmEntityId && callContacts(sheetCard).length > 0 && (
    <CallContactsModal
      key={sheetCard.id}
      card={sheetCard}
      states={cardStates}
      ha={ha}
      onClose={closeSheet}
    />
  );

  const pinModal = pinRequest && (
    <PinPromptModal
      key={pinRequest.card.id}
      title={pinRequest.card.title}
      icon={pinRequest.card.icon}
      color={cardColorVar(pinRequest.card.color)}
      pin={config.pin}
      // Only the simulation config carries the demo PIN; demo mode uses the user's own.
      hint={simulationMode ? `Demo PIN: ${DEMO_PANEL_PIN}` : undefined}
      onResult={ok => {
        pinRequest.resolve(ok);
        pinRequestRef.current = null;
        setPinRequest(null);
      }}
    />
  );

  const modal = selectedIndicator && (
    <IndicatorModal
      card={selectedIndicator}
      state={cardStates[selectedIndicator.entityId]}
      climateState={selectedIndicator.climateEntityId ? cardStates[selectedIndicator.climateEntityId] : undefined}
      visible
      onClose={() => setSelectedIndicator(null)}
      onSetTemperature={onSetTemperature ?? (() => {})}
      onSetHvacMode={onSetHvacMode ?? (() => {})}
    />
  );

  // Mobile without edit mode: CSS grid matching configured columns
  if (isMobile && !editMode) {
    return (
      <>
        <div
          className="side-panel-auto-grid"
          style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridAutoRows: rowHeight }}
        >
          {inReadingOrder(config.cards).map(card => (
            <div
              key={card.id}
              className="side-panel-auto-grid-item"
              style={{
                position: 'relative',
                gridColumn: `span ${Math.min(rowsOf.get(card.id)?.w ?? card.layout.w, cols)}`,
                gridRow: `span ${rowsOf.get(card.id)?.h ?? card.layout.h}`,
              }}
            >
              {renderCard(card)}
            </div>
          ))}
        </div>
        {modal}
        {alarmModal}
        {callModal}
        {pinModal}
      </>
    );
  }

  // Desktop or mobile edit mode: GridLayout
  return (
    <>
      <GridLayout
        className="side-panel-grid"
        layout={layout}
        width={width}
        gridConfig={{
          cols,
          rowHeight,
          margin: [MARGIN, MARGIN] as const,
          containerPadding: [0, 0] as const,
          maxRows: Infinity,
        }}
        dragConfig={{ enabled: !!editMode, bounded: false }}
        resizeConfig={{ enabled: !!editMode, handles: ['se'] }}
        // Only edits are saved: while viewing, positions depend on the screen height.
        onLayoutChange={editMode ? handleLayoutChange : undefined}
      >
        {config.cards.map(card => (
          <div key={card.id} style={{ position: 'relative' }}>
            {renderCard(card)}
          </div>
        ))}
      </GridLayout>
      {modal}
      {alarmModal}
      {callModal}
      {pinModal}
    </>
  );
}
