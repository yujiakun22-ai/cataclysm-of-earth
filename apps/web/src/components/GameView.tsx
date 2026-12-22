import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  BellRing,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Dice5,
  Flame,
  Ghost,
  Info,
  Lightbulb,
  LogOut,
  Moon,
  SkipForward,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  DARE_CONTRACTS,
  DEFAULT_ACTION_BEAM_DURATION_MS,
  formatRoleQuestDesc,
  HIDDEN_ATTACK_POOL,
  ROLE_DEFINITIONS,
  ROLE_IDS,
  SUMMIT_TILE_INDEX,
  type ActionBeamView,
  type BotSpeedMode,
  type CardInstance,
  type ClientGameView,
  type HiddenAttackId,
  type PersonalHpEvent,
  type PlayerPublicView,
  type RoleId,
} from '@cataclysm/shared';
import { IsometricBoard, type BoardPickerHandle } from '../canvas/IsometricBoard';
import { buildPawnStyleMap } from '../canvas/pawnStyles';
import { PawnPortraitSvg } from '../canvas/PawnAvatarSvg';
import { InterruptModals } from './InterruptModals';
import { BribePactModal } from './BribePactModal';
import { FinaleArenaModal } from './FinaleArenaModal';
import { TabooSetupModal } from './TabooSetupModal';
import { HandCard } from './HandCard';
import { CardActionShowcase } from './CardActionShowcase';
import { CardDragGhost, CardTargetTray, type ActiveCardDrag } from './CardDragOverlay';
import type { ActiveActionFx } from './cardActionMeta';
import { soundEngine } from '../audio/soundEngine';
import { useGameStore } from '../stores/gameStore';
import { formatOperatorNames, getTurnHighlight } from './turnStatus';
import { GoldIngotIcon, HealthHearts, rankPlayersByProgress } from './playerIndicators';

import { Feed, MobileFeedDrawer, Roster, TableMenu } from './TablePanels';

interface GameViewProps {
  view: ClientGameView;
}

const HIDDEN_ATTACK_SUBTITLES: Record<HiddenAttackId, string> = {
  dim_strike: '改掷0/1/2异骰',
  swap_pos: '与目标互换格位',
  sky_maze: '前方直接砸高墙',
  steal_copy: '复制1牌+偷1元宝',
  double_why: '高压红警报QTE',
  force_bacardi: '领跑2人-1血微醺',
  extend_night: '锁定下轮必黑夜',
  gold_siphon: '吸首富2颗元宝',
  pact_reflect: '受击免伤反2血',
  uno_storm: '反转·全员退1弃1',
  card_seal: '破盾-1血+定身',
  earth_cataclysm: '暴退最多10格',
};

const BOT_SPEED_ORDER: readonly BotSpeedMode[] = ['paused', 'slow', 'normal', 'fast'];
const BOT_SPEED_LABELS: Record<BotSpeedMode, string> = {
  paused: '⏸ AI暂停',
  slow: '🐢 AI慢速',
  normal: '▶ AI标准',
  fast: '⚡ AI极速',
};

interface InspectedPowerInfo {
  key: string;
  title: string;
  badge: string;
  desc: string;
  statusNote: string;
}

export function GameView({ view }: GameViewProps) {
  const {
    sendAction,
    leaveRoom,
    selectedCardUid,
    setSelectedCardUid,
    selectedHiddenAttack,
    setSelectedHiddenAttack,
    selectingGoldDare,
    setSelectingGoldDare,
    selectedDareId,
    setSelectedDareId,
    showCoach,
    toggleCoach,
    showGuideModal,
  } = useGameStore();

  const [showRoleCard, setShowRoleCard] = useState(true);
  const [sandboxBarOpen, setSandboxBarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [sandboxJumpInput, setSandboxJumpInput] = useState('');
  const [showRolePoolPopover, setShowRolePoolPopover] = useState(false);
  const [showTabooPopover, setShowTabooPopover] = useState(false);
  const [mobileDrawerTab, setMobileDrawerTab] = useState<'none' | 'role' | 'coach' | 'powers'>('none');
  const [discardMode, setDiscardMode] = useState(false);
  const [discardUids, setDiscardUids] = useState<string[]>([]);
  const [inspectedPower, setInspectedPower] = useState<InspectedPowerInfo | null>(null);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [now, setNow] = useState(() => Date.now());
  const lastSeenHpEventIdRef = useRef<string | null>(null);
  const [damageAlert, setDamageAlert] = useState<{
    event: PersonalHpEvent;
    expiresAt: number;
  } | null>(null);

  // Real-time card action FX & global showcase state (keyed by local clock to avoid client/server skew)
  const lastSeenBeamIdRef = useRef<string | null | undefined>(undefined);
  const activeFxRef = useRef<ActiveActionFx | null>(null);
  const [activeFx, setActiveFx] = useState<ActiveActionFx | null>(null);
  const [previousFx, setPreviousFx] = useState<{ beam: ActionBeamView; expiresAtMs: number } | null>(null);

  // Card drag-to-use state
  const boardRef = useRef<BoardPickerHandle | null>(null);
  const handDockRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const [dragState, setDragState] = useState<ActiveCardDrag | null>(null);
  const dragStateRef = useRef<ActiveCardDrag | null>(null);
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const hoveredTargetIdRef = useRef<string | null>(null);
  const [selectedProxyPlayerId, setSelectedProxyPlayerId] = useState<string | null>(null);
  const selectedProxyPlayerIdRef = useRef<string | null>(null);
  const suppressClickUntilRef = useRef(0);
  const holdTimerRef = useRef<number | null>(null);
  const pendingDragRef = useRef<{
    card: CardInstance;
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    handScrollLeftStart: number;
    canScrollHand: boolean;
    isScrollingHand: boolean;
  } | null>(null);
  const [mobileAnchorTop, setMobileAnchorTop] = useState<number | null>(null);

  const latestHpEvent =
    view.me && view.me.recentHpEvents.length > 0
      ? view.me.recentHpEvents[view.me.recentHpEvents.length - 1]
      : null;

  useEffect(() => {
    if (!latestHpEvent) {
      lastSeenHpEventIdRef.current = null;
      setDamageAlert(null);
      return;
    }
    if (lastSeenHpEventIdRef.current === latestHpEvent.id) return;
    const isInitialSync = lastSeenHpEventIdRef.current === null;
    lastSeenHpEventIdRef.current = latestHpEvent.id;
    if (isInitialSync && Date.now() - latestHpEvent.timestamp > 4000) return;
    if (latestHpEvent.delta < 0) {
      soundEngine.playDamage();
      setDamageAlert({ event: latestHpEvent, expiresAt: Date.now() + 5200 });
    }
  }, [latestHpEvent]);

  // Sound effect triggers on key game state transitions
  useEffect(() => {
    if (view.alarmFlashUntilMs > Date.now()) {
      soundEngine.playAlarm();
    }
  }, [view.alarmFlashUntilMs]);

  useEffect(() => {
    if (!view.lastDiceRoll) return;
    if (view.lastDiceRoll.isCrit) soundEngine.playCrit();
    else soundEngine.playDice();
  }, [view.lastDiceRoll?.timestamp]);

  useEffect(() => {
    if (view.phase === 'NIGHT_ACTION') soundEngine.playNight();
    else if (view.phase === 'DAY_TURN_MAIN' && view.round > 0) soundEngine.playDay();
    else if (view.phase === 'GAME_OVER') soundEngine.playVictory();
  }, [view.phase, view.round]);

  useEffect(() => {
    const beam = view.lastActionBeam;
    const isModalBlockingPhase =
      view.phase === 'LOBBY' ||
      view.phase === 'SETUP_DEAL' ||
      view.phase === 'NIGHT_ACTION' ||
      view.phase === 'NIGHT_RESOLVE' ||
      view.phase === 'BRIBE_AND_PACT_WINDOW' ||
      view.phase === 'FINALE_MINIGAME' ||
      view.phase === 'GAME_OVER';
    if (isModalBlockingPhase || !beam) {
      // Preserve lastSeenBeamId on non-lobby phase switches so old beams never replay upon returning to DAY_TURN_MAIN
      lastSeenBeamIdRef.current = view.phase === 'LOBBY' || !beam ? null : beam.id;
      activeFxRef.current = null;
      setActiveFx(null);
      setPreviousFx(null);
      return;
    }

    const nowMs = Date.now();
    const isInitialSync = lastSeenBeamIdRef.current === undefined;

    if (lastSeenBeamIdRef.current === beam.id) {
      // Same card action: propagate live interrupt outcomeText & extend readable window
      const prev = activeFxRef.current;
      if (prev && prev.beam.id === beam.id && prev.beam.outcomeText !== beam.outcomeText) {
        const nextExpires = Math.max(prev.expiresAtMs, nowMs + (beam.outcomeText ? 3000 : 0));
        const updated: ActiveActionFx = {
          ...prev,
          beam,
          expiresAtMs: nextExpires,
          durationMs: Math.max(prev.durationMs, nextExpires - prev.startedAtMs),
        };
        activeFxRef.current = updated;
        setActiveFx(updated);
      }
      return;
    }

    lastSeenBeamIdRef.current = beam.id;
    if (isInitialSync && nowMs - beam.timestamp > 8000) return;

    const prev = activeFxRef.current;
    if (prev && prev.expiresAtMs - nowMs > 900) {
      setPreviousFx({ beam: prev.beam, expiresAtMs: nowMs + 3400 });
    }

    const dur = beam.durationMs || DEFAULT_ACTION_BEAM_DURATION_MS;
    const next: ActiveActionFx = {
      beam,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + dur,
      durationMs: dur,
    };
    activeFxRef.current = next;
    setActiveFx(next);
    setNow(nowMs);
    soundEngine.playCardAction(beam.vfx, beam.blockedBy);
  }, [view.lastActionBeam, view.phase]);

  useEffect(() => {
    if (activeFx && now >= activeFx.expiresAtMs) {
      activeFxRef.current = null;
      setActiveFx(null);
    }
    if (previousFx && now >= previousFx.expiresAtMs) {
      setPreviousFx(null);
    }
  }, [now, activeFx, previousFx]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), activeFx ? 160 : 400);
    return () => clearInterval(t);
  }, [Boolean(activeFx)]);

  const me = view.me;
  const myPublic = view.players.find((p) => p.id === me?.playerId);
  const myRole = me ? ROLE_DEFINITIONS[me.roleId] : null;
  const goalIdx = view.config.goalTileIndex ?? SUMMIT_TILE_INDEX;
  const goalSteps = Math.max(1, goalIdx + 1);
  const remainingTimeoutSec =
    view.phaseTimeoutSec && view.phaseDeadlineMs
      ? Math.max(0, Math.ceil((view.phaseDeadlineMs - now) / 1000))
      : null;
  const isMyDayTurn = Boolean(me?.canPlayDayAction);
  const hasExcessHand = Boolean(isMyDayTurn && me && me.excessHandCount > 0);
  const canPlayCards = Boolean(
    isMyDayTurn && !myPublic?.isSilencedCards && (me?.cardsPlayedThisTurn ?? 0) < 2,
  );
  const canPlayCardsRef = useRef(canPlayCards);
  canPlayCardsRef.current = canPlayCards;
  const isAlarmFlashing = view.alarmFlashUntilMs > now;
  const selectedCard = me?.hand.find((c) => c.uid === selectedCardUid) ?? null;
  const draggedCard = dragState ? me?.hand.find((c) => c.uid === dragState.card.uid) ?? dragState.card : null;
  const activeCard = draggedCard ?? selectedCard;
  const isDraggingCard = Boolean(dragState);
  const selectedHiddenDef = selectedHiddenAttack ? HIDDEN_ATTACK_POOL[selectedHiddenAttack] : null;
  const dareCost = me?.roleId === 'thief' ? 4 : 5;
  const canAffordDare = Boolean(
    isMyDayTurn && !me?.daredThisTurn && myPublic && myPublic.gold >= dareCost,
  );
  const shouldHighlightEndTurn = Boolean(
    isMyDayTurn &&
      me?.dayHasActedPrimary &&
      (me.cardsPlayedThisTurn >= 2 || me.hand.length === 0 || myPublic?.isSilencedCards),
  );

  const needsPlayerPick = Boolean(
    isMyDayTurn &&
      ((activeCard && activeCard.requiresTarget) ||
        (selectedHiddenDef && selectedHiddenDef.requiresTarget) ||
        (selectingGoldDare && selectedDareId)),
  );
  const showTargetTray = Boolean(
    needsPlayerPick || (isDraggingCard && activeCard && !activeCard.requiresTarget),
  );

  const updateHoveredTarget = useCallback((nextId: string | null, playSound = false) => {
    if (hoveredTargetIdRef.current === nextId) return;
    hoveredTargetIdRef.current = nextId;
    setHoveredTargetId(nextId);
    if (playSound && nextId) soundEngine.playTargetLock();
  }, []);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const cancelDrag = useCallback(() => {
    clearHoldTimer();
    pendingDragRef.current = null;
    if (dragStateRef.current) {
      dragStateRef.current = null;
      setDragState(null);
      updateHoveredTarget(null);
    }
  }, [clearHoldTimer, updateHoveredTarget]);

  const updateSelectedProxyPlayerId = useCallback((nextId: string | null) => {
    selectedProxyPlayerIdRef.current = nextId;
    setSelectedProxyPlayerId(nextId);
  }, []);

  const resolveValidProxyId = useCallback((card: CardInstance, targetId: string): string | undefined => {
    if (card.kind !== 'stratagem_borrow_knife') return undefined;
    const proxyId = selectedProxyPlayerIdRef.current;
    if (!proxyId || proxyId === targetId) return undefined;
    const curView = viewRef.current;
    const selfId = curView.me?.playerId;
    const valid = curView.players.some((p) => p.id === proxyId && p.isAlive && p.id !== selfId);
    return valid ? proxyId : undefined;
  }, []);

  const cancelAllTargeting = useCallback(() => {
    cancelDrag();
    setSelectedCardUid(null);
    setSelectedHiddenAttack(null);
    setSelectingGoldDare(false);
    setSelectedDareId(null);
    updateSelectedProxyPlayerId(null);
    updateHoveredTarget(null);
  }, [cancelDrag, setSelectedCardUid, setSelectedHiddenAttack, setSelectingGoldDare, setSelectedDareId, updateHoveredTarget, updateSelectedProxyPlayerId]);

  const resolveDropAtPoint = useCallback(
    (card: CardInstance, clientX: number, clientY: number, originY?: number) => {
      const curView = viewRef.current;
      const selfId = curView.me?.playerId ?? null;

      if (!card.requiresTarget) {
        let overZone = false;
        const els = document.elementsFromPoint(clientX, clientY);
        for (const el of els) {
          if (el instanceof Element && el.closest('[data-drop-zone="self"]')) {
            overZone = true;
            break;
          }
        }
        if (!overZone && handDockRef.current) {
          const dockRect = handDockRef.current.getBoundingClientRect();
          if (clientY < dockRect.top + 4) overZone = true;
        }
        if (!overZone && typeof originY === 'number' && clientY < originY - 68) {
          overZone = true;
        }
        return {
          targetId: null as string | null,
          snapX: null as number | null,
          snapY: null as number | null,
          isOverSelfZone: overZone,
        };
      }

      // 1. Check popped-up target tray cards & left Roster seats
      const els = document.elementsFromPoint(clientX, clientY);
      for (const el of els) {
        if (!(el instanceof Element)) continue;
        const dropEl = el.closest<HTMLElement>('[data-drop-player-id]');
        if (!dropEl) continue;
        const pid = dropEl.dataset.dropPlayerId;
        if (!pid || pid === selfId) continue;
        const player = curView.players.find((p) => p.id === pid && p.isAlive);
        if (player) {
          const r = dropEl.getBoundingClientRect();
          return {
            targetId: player.id,
            snapX: r.left + r.width * 0.5,
            snapY: r.top + r.height * 0.5,
            isOverSelfZone: false,
          };
        }
      }

      // 2. Check 3D / 2.5D board pawns via magnetic hit-testing
      const boardHit = boardRef.current?.pickPlayerAtClientPoint(clientX, clientY);
      if (boardHit && boardHit.player.isAlive && boardHit.player.id !== selfId) {
        return {
          targetId: boardHit.player.id,
          snapX: boardHit.clientX,
          snapY: boardHit.clientY,
          isOverSelfZone: false,
        };
      }

      return { targetId: null, snapX: null, snapY: null, isOverSelfZone: false };
    },
    [],
  );

  const beginDragFromPending = useCallback(
    (
      pending: NonNullable<typeof pendingDragRef.current>,
      clientX: number,
      clientY: number,
    ) => {
      clearHoldTimer();
      if (handDockRef.current) {
        setMobileAnchorTop(handDockRef.current.getBoundingClientRect().top);
      }
      const movedDistance = Math.hypot(clientX - pending.startX, clientY - pending.startY);
      const hit = resolveDropAtPoint(pending.card, clientX, clientY, pending.originY);
      const nextDrag: ActiveCardDrag = {
        card: pending.card,
        pointerId: pending.pointerId,
        originX: pending.originX,
        originY: pending.originY,
        pointerX: clientX,
        pointerY: clientY,
        snapX: hit.snapX,
        snapY: hit.snapY,
        hoveredTargetId: hit.targetId,
        isOverSelfZone: hit.isOverSelfZone,
        movedDistance,
      };
      dragStateRef.current = nextDrag;
      setDragState(nextDrag);
      setSelectedHiddenAttack(null);
      setSelectingGoldDare(false);
      updateHoveredTarget(hit.targetId, true);
      soundEngine.playCardLift();
      if (pending.pointerType === 'touch' && typeof navigator !== 'undefined') {
        navigator.vibrate?.(10);
      }
    },
    [clearHoldTimer, resolveDropAtPoint, setSelectedHiddenAttack, setSelectingGoldDare, updateHoveredTarget],
  );

  // Global pointer + touch-scroll-lock listeners during pending/active card drag
  useEffect(() => {
    const onPointerMove = (ev: PointerEvent) => {
      const pending = pendingDragRef.current;
      const active = dragStateRef.current;
      if (active) {
        if (ev.pointerId !== active.pointerId) return;
        if (!canPlayCardsRef.current) {
          cancelDrag();
          return;
        }
        ev.preventDefault();
        const hit = resolveDropAtPoint(active.card, ev.clientX, ev.clientY, active.originY);
        const startX = pending ? pending.startX : active.originX;
        const startY = pending ? pending.startY : active.originY;
        const movedDistance = Math.max(
          active.movedDistance,
          Math.hypot(ev.clientX - startX, ev.clientY - startY),
        );
        const updated: ActiveCardDrag = {
          ...active,
          pointerX: ev.clientX,
          pointerY: ev.clientY,
          snapX: hit.snapX,
          snapY: hit.snapY,
          hoveredTargetId: hit.targetId,
          isOverSelfZone: hit.isOverSelfZone,
          movedDistance,
        };
        dragStateRef.current = updated;
        setDragState(updated);
        updateHoveredTarget(hit.targetId, true);
        return;
      }

      if (!pending || ev.pointerId !== pending.pointerId) return;
      const dx = ev.clientX - pending.startX;
      const dy = ev.clientY - pending.startY;
      const dist = Math.hypot(dx, dy);

      if (pending.pointerType === 'touch') {
        // If hand strip is overflowing horizontally and user clearly swipes sideways,
        // manually scroll the hand container cleanly without triggering browser pointercancel.
        if (pending.isScrollingHand) {
          ev.preventDefault();
          if (handDockRef.current) {
            handDockRef.current.scrollLeft = pending.handScrollLeftStart - dx;
          }
          return;
        }

        if (pending.canScrollHand && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.45) {
          clearHoldTimer();
          pending.isScrollingHand = true;
          ev.preventDefault();
          if (handDockRef.current) {
            handDockRef.current.scrollLeft = pending.handScrollLeftStart - dx;
          }
          return;
        }

        // Forgiving upward cone (or any 8px drag when hand does not need horizontal scrolling)
        const liftedUpward = dy <= -8 && Math.abs(dy) >= Math.abs(dx) * 0.55;
        if (liftedUpward || (!pending.canScrollHand && dist >= 8)) {
          ev.preventDefault();
          beginDragFromPending(pending, ev.clientX, ev.clientY);
        }
        return;
      }

      if (dist >= 10) {
        ev.preventDefault();
        beginDragFromPending(pending, ev.clientX, ev.clientY);
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const pending = pendingDragRef.current;
      const active = dragStateRef.current;
      if (pending && ev.pointerId === pending.pointerId) {
        clearHoldTimer();
        if (pending.isScrollingHand) {
          suppressClickUntilRef.current = performance.now() + 360;
        }
        pendingDragRef.current = null;
      }
      if (!active || ev.pointerId !== active.pointerId) return;

      // Mobile browsers may dispatch synthetic click up to ~300ms after pointerup
      suppressClickUntilRef.current = performance.now() + 420;

      const hit = resolveDropAtPoint(active.card, ev.clientX, ev.clientY, active.originY);
      const stillPlayable =
        canPlayCardsRef.current &&
        Boolean(viewRef.current.me?.hand.some((c) => c.uid === active.card.uid));

      dragStateRef.current = null;
      setDragState(null);
      updateHoveredTarget(null);

      if (!stillPlayable) {
        setSelectedCardUid(null);
        return;
      }

      if (active.card.requiresTarget) {
        if (hit.targetId) {
          const proxyPlayerId = resolveValidProxyId(active.card, hit.targetId);
          setSelectedCardUid(null);
          updateSelectedProxyPlayerId(null);
          void sendAction({
            type: 'PLAY_CARD',
            cardUid: active.card.uid,
            targetPlayerId: hit.targetId,
            ...(proxyPlayerId ? { proxyPlayerId } : {}),
          });
        } else {
          // Dropped on blank space (not over a valid target): keep card selected with target tray open for effortless picking!
          setSelectedCardUid(active.card.uid);
        }
      } else if (hit.isOverSelfZone) {
        setSelectedCardUid(null);
        updateSelectedProxyPlayerId(null);
        void sendAction({ type: 'PLAY_CARD', cardUid: active.card.uid });
      }
    };

    const onPointerCancel = (ev: PointerEvent) => {
      const pending = pendingDragRef.current;
      const active = dragStateRef.current;
      if (
        (pending && ev.pointerId === pending.pointerId) ||
        (active && ev.pointerId === active.pointerId)
      ) {
        cancelDrag();
      }
    };

    // Guard iOS Safari / Android Chrome from starting native scroll on the very first touchmove frame
    // whenever the finger started on a playable card (both pending and active drag/hand-swipe).
    const onTouchMove = (ev: TouchEvent) => {
      if (dragStateRef.current || pendingDragRef.current) {
        if (ev.cancelable) ev.preventDefault();
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setInspectedPower(null);
        setShowRolePoolPopover(false);
        setMobileDrawerTab('none');
        setDiscardMode(false);
        setDiscardUids([]);
        cancelAllTargeting();
      }
    };

    const onContextMenu = (ev: MouseEvent) => {
      if (dragStateRef.current || pendingDragRef.current) {
        ev.preventDefault();
        cancelDrag();
      }
    };

    const onBlur = () => cancelDrag();

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('blur', onBlur);
    };
  }, [beginDragFromPending, cancelAllTargeting, cancelDrag, clearHoldTimer, resolveDropAtPoint, resolveValidProxyId, sendAction, setSelectedCardUid, updateHoveredTarget, updateSelectedProxyPlayerId]);

  // Keep mobile viewport target tray anchored neatly above the hand dock on scroll/resize
  useEffect(() => {
    if (!showTargetTray) return;
    const syncAnchor = () => {
      if (handDockRef.current) {
        setMobileAnchorTop(handDockRef.current.getBoundingClientRect().top);
      }
    };
    syncAnchor();
    window.addEventListener('scroll', syncAnchor, { passive: true });
    window.addEventListener('resize', syncAnchor, { passive: true });
    return () => {
      window.removeEventListener('scroll', syncAnchor);
      window.removeEventListener('resize', syncAnchor);
    };
  }, [showTargetTray]);

  // Auto-cancel drag if turn ends, silenced, cap reached, or card disappears
  useEffect(() => {
    const active = dragStateRef.current;
    if (!canPlayCards) {
      cancelDrag();
      if (selectedCardUid) setSelectedCardUid(null);
      return;
    }
    if (active && !me?.hand.some((c) => c.uid === active.card.uid)) {
      cancelDrag();
    }
  }, [canPlayCards, me?.hand, cancelDrag, selectedCardUid, setSelectedCardUid]);

  useEffect(() => {
    if (!needsPlayerPick && !isDraggingCard) {
      updateHoveredTarget(null);
    } else {
      setMobileDrawerTab('none');
    }
  }, [needsPlayerPick, isDraggingCard, updateHoveredTarget]);

  useEffect(() => () => clearHoldTimer(), [clearHoldTimer]);

  useEffect(() => {
    if (view.phase === 'LOBBY' || view.phase === 'GAME_OVER') {
      setInspectedPower(null);
      setShowRolePoolPopover(false);
      setMobileDrawerTab('none');
      updateSelectedProxyPlayerId(null);
      setDiscardMode(false);
      setDiscardUids([]);
    }
  }, [view.phase, view.roomCode, updateSelectedProxyPlayerId]);

  useEffect(() => {
    if (activeCard?.kind !== 'stratagem_borrow_knife') {
      if (selectedProxyPlayerIdRef.current !== null) {
        updateSelectedProxyPlayerId(null);
      }
      return;
    }
    const proxyId = selectedProxyPlayerIdRef.current;
    if (
      proxyId &&
      !view.players.some((p) => p.id === proxyId && p.isAlive && p.id !== me?.playerId)
    ) {
      updateSelectedProxyPlayerId(null);
    }
  }, [activeCard?.kind, me?.playerId, view.players, updateSelectedProxyPlayerId]);

  useEffect(() => {
    if (!hasExcessHand) {
      setDiscardMode(false);
      setDiscardUids([]);
      return;
    }
    const maxExcess = me?.excessHandCount ?? 0;
    const validSet = new Set(me?.hand.map((c) => c.uid) ?? []);
    setDiscardUids((prev) => prev.filter((uid) => validSet.has(uid)).slice(0, maxExcess));
  }, [hasExcessHand, me?.excessHandCount, me?.hand]);

  useEffect(() => {
    if (me?.daredThisTurn && selectingGoldDare) {
      setSelectingGoldDare(false);
    }
  }, [me?.daredThisTurn, selectingGoldDare, setSelectingGoldDare]);

  const handleCardPointerDown = (card: CardInstance, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (discardMode) return;
    if (!canPlayCards) return;
    if (e.pointerType === 'mouse' && e.button !== 0) {
      cancelAllTargeting();
      return;
    }
    clearHoldTimer();
    const rect = e.currentTarget.getBoundingClientRect();
    const dockEl = handDockRef.current;
    const canScrollHand = Boolean(dockEl && dockEl.scrollWidth > dockEl.clientWidth + 4);
    const pending = {
      card,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left + rect.width * 0.5,
      originY: rect.top + rect.height * 0.5,
      handScrollLeftStart: dockEl?.scrollLeft ?? 0,
      canScrollHand,
      isScrollingHand: false,
    };
    pendingDragRef.current = pending;

    // Desktop uses pure >=10px movement threshold (no 150ms long-press click hijack); touch retains gentle press-and-hold
    const holdDelayMs = e.pointerType === 'touch' ? 210 : 0;
    if (holdDelayMs > 0) {
      holdTimerRef.current = window.setTimeout(() => {
        if (
          pendingDragRef.current === pending &&
          !pending.isScrollingHand &&
          !dragStateRef.current &&
          canPlayCardsRef.current
        ) {
          beginDragFromPending(pending, pending.startX, pending.startY);
        }
      }, holdDelayMs);
    }
  };

  const handlePlayerCardClick = (target: PlayerPublicView) => {
    if (!needsPlayerPick || !target.isAlive || target.id === me?.playerId) return;
    updateHoveredTarget(null);
    if (selectingGoldDare && selectedDareId) {
      sendAction({
        type: 'TRIGGER_GOLD_DARE',
        targetPlayerId: target.id,
        dareId: selectedDareId,
      });
      return;
    }
    if (selectedHiddenAttack) {
      sendAction({
        type: 'PLAY_HIDDEN_ATTACK',
        attackId: selectedHiddenAttack,
        targetPlayerId: target.id,
      });
      return;
    }
    if (selectedCard) {
      const proxyPlayerId = resolveValidProxyId(selectedCard, target.id);
      updateSelectedProxyPlayerId(null);
      sendAction({
        type: 'PLAY_CARD',
        cardUid: selectedCard.uid,
        targetPlayerId: target.id,
        ...(proxyPlayerId ? { proxyPlayerId } : {}),
      });
    }
  };

  const handleCardClick = (card: CardInstance) => {
    if (discardMode && hasExcessHand && me) {
      setDiscardUids((prev) => {
        if (prev.includes(card.uid)) return prev.filter((id) => id !== card.uid);
        if (prev.length >= me.excessHandCount) return prev;
        return [...prev, card.uid];
      });
      return;
    }
    if (performance.now() < suppressClickUntilRef.current) return;
    if (!canPlayCards) return;
    if (!card.requiresTarget) {
      sendAction({ type: 'PLAY_CARD', cardUid: card.uid });
      return;
    }
    setSelectedCardUid(selectedCardUid === card.uid ? null : card.uid);
  };

  const handleConfirmDiscard = async () => {
    if (discardUids.length === 0) return;
    const ok = await sendAction({ type: 'DISCARD_HAND_CARD', cardUids: discardUids });
    if (ok) {
      setDiscardUids([]);
      setDiscardMode(false);
    }
  };

  const toggleInspectedPower = (info: InspectedPowerInfo) => {
    setInspectedPower((prev) => (prev?.key === info.key ? null : info));
  };

  const handleHiddenAttackClick = (id: HiddenAttackId) => {
    const def = HIDDEN_ATTACK_POOL[id];
    if (!isMyDayTurn) {
      toggleInspectedPower({
        key: `hidden:${id}`,
        title: `[${def.code}] ${def.name}`,
        badge: def.requiresTarget ? '指定目标暗牌' : '全场/自身暗牌',
        desc: def.description,
        statusNote: '当前非你的白天回合，轮到你时点击即可免费发动（不占每回合 2 张手牌上限）。',
      });
      return;
    }
    setInspectedPower(null);
    if (!def.requiresTarget) {
      sendAction({ type: 'PLAY_HIDDEN_ATTACK', attackId: id });
      return;
    }
    setSelectedHiddenAttack(selectedHiddenAttack === id ? null : id);
  };

  const handleKunlunPowerClick = (mode: 'BOOST_SELF' | 'KNOCK_LEADER') => {
    const energy = me?.kunlunEnergy ?? 0;
    const ready = isMyDayTurn && energy >= 3;
    if (!ready) {
      toggleInspectedPower({
        key: `kunlun:${mode}`,
        title: mode === 'BOOST_SELF' ? '💳 钞能力 · 怒冲 4 格' : '💥 钞能力 · 击退头名',
        badge: `点卡能量 ${energy}/3`,
        desc:
          mode === 'BOOST_SELF'
            ? '消耗 3 点点卡能量，强行向前冲刺 4 格并立刻摸取 1 张精选神卡，同时推进昆仑奴秘密任务！'
            : '消耗 3 点点卡能量，强行将当前领跑对手打退 4 格并直接击碎其法力护盾，同时推进昆仑奴秘密任务！',
        statusNote:
          energy < 3
            ? `能量尚未攒满（当前 ${energy}/3）：开局自带 1 点，每次黑夜静修自动 +1 能量，满 3 点即可在白天回合爆发！`
            : '点卡能量已满 3/3！等待轮到你的白天回合即可随时爆发。',
      });
      return;
    }
    setInspectedPower(null);
    void sendAction({ type: 'KUNLUN_CASH_POWER', mode });
  };

  const activePlayer = view.players.find((p) => p.id === view.activePlayerId);
  const turnHighlight = useMemo(() => getTurnHighlight(view), [view]);
  const pawnStyleMap = useMemo(() => buildPawnStyleMap(view.players), [view.players]);
  const spotlightPawnStyle = turnHighlight.primaryOperator
    ? pawnStyleMap.get(turnHighlight.primaryOperator.id) ?? null
    : null;
  const latestLog = view.logs[view.logs.length - 1] ?? null;
  const showBigBroadcast = Boolean(latestLog && now - latestLog.timestamp < 5500);
  const showDamageAlert = Boolean(damageAlert && damageAlert.expiresAt > now);
  const isDamageFlashing = Boolean(damageAlert && damageAlert.expiresAt - now > 4200);
  const hoveredTargetPlayer = hoveredTargetId
    ? view.players.find((p) => p.id === hoveredTargetId) ?? null
    : null;
  const rankedRoster = useMemo(() => rankPlayersByProgress(view.players), [view.players]);
  const hoveredTargetRank = hoveredTargetPlayer
    ? rankedRoster.byId.get(hoveredTargetPlayer.id)?.rank ?? null
    : null;

  // Context-aware Coach Hint
  const coachTip = (() => {
    if (view.isSpectator) return '👀 观战中：点击菜单中的玩法图鉴可随时熟悉规则。';
    if (view.phase === 'SETUP_DEAL') {
      return '🚨 开局设词阶段：请每位玩家暗中设定 1 个至少 3 字的全局禁词，全员锁定后自动进入第 1 轮！';
    }
    if (view.phase === 'NIGHT_ACTION') {
      return '🌙 黑夜阶段：请在弹窗里发动你的职业夜间技能，完成后天亮自动白拿 +2 张混装手牌！';
    }
    if (view.phase === 'BRIBE_AND_PACT_WINDOW') {
      return '⛩️ 轮间密室：可以花元宝暗拍贿赂 AI 展博走后门，或签约拿免死+隐藏暗牌；不操作点【跳过 / 完成进下轮】立刻继续！';
    }
    if (view.phase === 'INTERRUPT_RESPONSE') {
      return '⚡ 触发紧急中断！被攻击时手牌多怕泄密就【弃光手牌】，想攒 5 元宝放大冒险就选【说真心话】拿 +2 元宝！';
    }
    if (!isMyDayTurn) {
      return `当前是 ${activePlayer?.name ?? '其他玩家'} 的回合。点头像查阅情报、记录推理，轮到你时可花 2 元宝指认身份。`;
    }
    if (selectingGoldDare) {
      return selectedDareId
        ? `🔥 已选大冒险【${DARE_CONTRACTS[selectedDareId].name}】，现在点击对手目标或棋盘棋子即可发动！`
        : '🔥 先挑选 1 份大冒险合约，再点对手目标！';
    }
    if (activeCard && activeCard.requiresTarget) {
      return `🎯 已拿起【${activeCard.name}】，点选弹出托盘里的目标，或拖至棋盘棋子/头像松手打出！`;
    }
    if (isDraggingCard && activeCard && !activeCard.requiresTarget) {
      return `✨ 向上拖到棋盘松手即可释放【${activeCard.name}】，拖回手牌区取消！`;
    }
    if (selectedHiddenDef && selectedHiddenDef.requiresTarget) {
      return `🌑 已选中神鬼隐藏攻击【${selectedHiddenDef.name}】，现在点击对手目标即可释放！`;
    }
    if (!me?.dayHasActedPrimary) {
      if (myPublic?.isRooted) {
        return '⛓️ 你本回合被定身无法跑图，请先点【摸 2 牌】再出牌或结束回合！';
      }
      return '掷骰前进或摸 2 张牌。想验证推理？点对手头像，花 2 元宝指认身份。';
    }
    if (canAffordDare) {
      return `💰 你攒够 ${dareCost} 颗金元宝了！可以点【${dareCost}元宝大冒险】强行惩罚领跑对手，或者继续出牌 / 点【结束回合】。`;
    }
    return '✅ 本回合跑图/摸牌已完成！点击或向上拖拽手牌即可出牌（每回合最多出 2 张），不想出就点【结束回合】。';
  })();

  const hasMobilePowers = Boolean(
    (me?.hiddenAttacks.length ?? 0) > 0 ||
      me?.roleId === 'kunlun_slave' ||
      (myPublic && !myPublic.isAlive),
  );
  const mobilePowersUrgent = Boolean(
    (isMyDayTurn && (me?.hiddenAttacks.length ?? 0) > 0) ||
      (isMyDayTurn && me?.roleId === 'kunlun_slave' && (me?.kunlunEnergy ?? 0) >= 3) ||
      (myPublic && !myPublic.isAlive && me?.canPlaceGhostPrank),
  );
  const isBoardPaused =
    view.phase === 'SETUP_DEAL' ||
    view.phase === 'NIGHT_ACTION' ||
    view.phase === 'BRIBE_AND_PACT_WINDOW' ||
    view.phase === 'FINALE_MINIGAME' ||
    view.phase === 'GAME_OVER' ||
    showGuideModal;

  return (
    <div
      className={`game-table relative flex flex-col ${
        isAlarmFlashing ? 'alarm-strobe-overlay' : ''
      }`}
    >
      {/* MOBILE COMPACT SINGLE-ROW HEADER (< lg / 390×844) */}
      <header className="wood-panel flex h-11 shrink-0 items-center justify-between gap-1.5 border-x-0 border-t-0 px-2 py-1 lg:hidden">
        <span
          className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10.5px] font-black ${
            view.timeOfDay === 'NIGHT'
              ? 'border-sky-400/50 bg-indigo-950/90 text-sky-100'
              : 'border-[#d8b06c]/60 bg-[#2b1f12]/90 text-[#f3dfb8]'
          }`}
          title={view.timeOfDay === 'NIGHT' ? '黑桃黑夜' : '红桃白天'}
        >
          {view.timeOfDay === 'NIGHT' ? (
            <Moon className="h-3 w-3 shrink-0 text-sky-300" />
          ) : (
            <Sun className="h-3 w-3 shrink-0 text-amber-300" />
          )}
          <span className="font-mono">
            {view.maxRounds > 0 ? `${view.round}/${view.maxRounds}` : `R${view.round}`}
          </span>
        </span>

        <div
          key={`m-${turnHighlight.transitionKey}`}
          role="status"
          aria-live="polite"
          className={`turn-pill-pop flex min-w-0 flex-1 items-center gap-1 rounded-full border px-2 py-0.5 transition-all ${
            turnHighlight.isMyActionRequired
              ? 'turn-pill-me border-yellow-200 text-stone-950'
              : 'bg-slate-950/85 text-amber-50'
          }`}
          style={
            turnHighlight.isMyActionRequired
              ? undefined
              : {
                  borderColor: turnHighlight.accentHex,
                  boxShadow: `0 0 10px ${turnHighlight.accentHex}55`,
                }
          }
        >
          {turnHighlight.primaryOperator && spotlightPawnStyle ? (
            <span
              className="grid h-5 w-5 shrink-0 place-items-center rounded-full border"
              style={{
                backgroundColor: turnHighlight.primaryOperator.colorHex,
                borderColor: turnHighlight.isMyActionRequired ? '#422006' : '#fef08a',
              }}
              aria-hidden="true"
            >
              <PawnPortraitSvg
                styleId={spotlightPawnStyle.id}
                colorHex={turnHighlight.primaryOperator.colorHex}
                avatarUrl={turnHighlight.primaryOperator.avatarUrl}
                className="h-[88%] w-[88%]"
              />
            </span>
          ) : (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: turnHighlight.accentHex }}
              aria-hidden="true"
            />
          )}
          <span className="min-w-0 flex-1 truncate text-[11px] font-black leading-tight">
            {turnHighlight.headerTitle}
          </span>
          {remainingTimeoutSec !== null && (
            <span
              aria-label={`剩余 ${remainingTimeoutSec} 秒`}
              className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-[0.5px] font-mono text-[9.5px] font-black ${
                remainingTimeoutSec <= 10
                  ? 'animate-pulse bg-rose-600 text-white'
                  : turnHighlight.isMyActionRequired
                    ? 'bg-stone-950/90 text-amber-300'
                    : 'bg-sky-500/25 text-sky-200'
              }`}
            >
              {remainingTimeoutSec}s
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!view.isSpectator && myPublic && (
            <div
              data-testid="my-gold-vault-mobile"
              title={`我的金元宝：${myPublic.gold}（大冒险需 ${dareCost}）`}
              className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border px-1.5 py-0.5 font-mono text-[11px] font-black tabular-nums ${
                myPublic.gold >= dareCost
                  ? 'border-yellow-300 bg-amber-500/30 text-yellow-200'
                  : 'border-amber-400/65 bg-amber-950/75 text-yellow-200'
              }`}
            >
              <GoldIngotIcon className="h-3.5 w-3.5 shrink-0" />
              <span>{myPublic.gold}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowTabooPopover((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-black transition ${
              isAlarmFlashing
                ? 'animate-pulse bg-red-600 text-white shadow-[0_0_12px_rgba(239,68,68,0.9)]'
                : 'border border-red-500/45 bg-red-950/60 text-red-200 hover:bg-red-900/60'
            }`}
            title={
              me?.myTabooKeyword
                ? `全局共 ${view.activeTabooKeywordCount} 个隐藏禁词（我设的禁词：「${me.myTabooKeyword}」）· 点击查看详情`
                : `全局共 ${view.activeTabooKeywordCount} 个隐藏禁词 · 聊天室触发即响红警报并罚喝冰锐！`
            }
          >
            <BellRing className="h-3 w-3 shrink-0" />
            <span>{isAlarmFlashing ? '警报!' : `🔒禁词×${view.activeTabooKeywordCount}`}</span>
          </button>

          <TableMenu
            view={view}
            compact
            muted={muted}
            onToggleMute={() => setMuted(soundEngine.toggleMute())}
            onLeaveRoom={leaveRoom}
          />
        </div>
      </header>

      {/* DESKTOP FORGED-IRON & ALPINE BRONZE HEADER BAR (>= lg, fixed 58px height to prevent 3D resize jitter) */}
      <header className="wood-panel hidden h-[58px] shrink-0 flex-nowrap items-center justify-between gap-2.5 border-x-0 border-t-0 px-4 py-1.5 lg:flex">
        <div className="flex shrink-0 items-center gap-2">
          <div className="shrink-0 whitespace-nowrap rounded-lg border border-[#b8925e]/55 bg-gradient-to-b from-[#243140]/85 to-[#0f1620]/95 px-2.5 py-1 font-mono text-xs font-black text-[#efd8b0] shadow-inner">
            房号 {view.roomCode}
          </div>

          {/* Forged Day/Night Dial */}
          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-[#b8925e]/40 bg-[#0b1018]/75 px-2.5 py-1 shadow-inner">
            <div className="flex items-center gap-1 rounded-full bg-black/50 p-0.5 text-[11px] font-black">
              <span
                className={`flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 transition ${
                  view.timeOfDay === 'DAY'
                    ? 'bg-gradient-to-r from-[#d8b06c] to-[#9f6f32] text-slate-950 shadow'
                    : 'text-slate-500'
                }`}
              >
                <Sun className="h-3 w-3" /> 红桃白天
              </span>
              <span
                className={`flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 transition ${
                  view.timeOfDay === 'NIGHT'
                    ? 'bg-gradient-to-r from-sky-700 to-indigo-800 text-sky-50 shadow'
                    : 'text-slate-500'
                }`}
              >
                <Moon className="h-3 w-3" /> 黑桃黑夜
              </span>
            </div>
            <span
              className={`whitespace-nowrap pr-1 text-xs font-black ${
                view.maxRounds > 0 && view.round >= view.maxRounds
                  ? 'text-amber-300'
                  : 'text-[#e6cca0]'
              }`}
              title={
                view.maxRounds > 0
                  ? `本局设定最大 ${view.maxRounds} 轮，达到上限若无人登顶将直接开启终局`
                  : '本局不限制轮数，率先登顶或成为唯一存活者触发终局'
              }
            >
              {view.maxRounds > 0
                ? `第 ${view.round}/${view.maxRounds} 轮${view.round >= view.maxRounds ? ' · 终轮' : ''}`
                : `第 ${view.round} 轮`}
            </span>
          </div>

          <div className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-500/25 bg-[#0b1018]/65 px-3 py-1 text-xs text-slate-300 xl:flex">
            <span>牌堆 {view.deckCount}</span>
            <span>·</span>
            <span>{view.turnDirection === 1 ? '↻ 顺时针' : '↺ 逆时针'}</span>
          </div>

          {/* Exact Role Composition Summary Pill & Popover (e.g., highlights 杀手 ×2 in 8-player matches) */}
          {view.roleComposition.length > 0 && (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowRolePoolPopover((v) => !v)}
                aria-expanded={showRolePoolPopover}
                title="点击查看本局精确职业配置表"
                className="flex items-center gap-1 whitespace-nowrap rounded-full border border-[#b8925e]/45 bg-[#121a24]/90 px-2.5 py-1 text-[11px] font-bold text-[#efd8b0] transition hover:border-amber-300 hover:bg-[#1a2534]"
              >
                <Users className="h-3 w-3 shrink-0 text-amber-300" />
                <span>职业池</span>
                {view.roleComposition
                  .filter((e) => e.count > 1)
                  .map((e) => (
                    <span
                      key={e.roleId}
                      className="rounded-full bg-rose-500/30 px-1.5 py-[0.5px] text-[10px] font-black text-rose-200"
                    >
                      {ROLE_DEFINITIONS[e.roleId].name}×{e.count}
                    </span>
                  ))}
              </button>
              {showRolePoolPopover && (
                <div
                  role="dialog"
                  aria-label="本局职业配置"
                  className="ornate-panel absolute left-0 top-full z-40 mt-1.5 w-64 rounded-2xl border-amber-400/45 bg-[#0e1520]/98 p-3 text-xs shadow-2xl backdrop-blur-md"
                >
                  <div className="mb-2 flex items-center justify-between text-[11px] font-black text-amber-200">
                    <span>🎭 本局职业配置（共 {view.players.length} 人）</span>
                    <button
                      type="button"
                      aria-label="关闭职业配置"
                      onClick={() => setShowRolePoolPopover(false)}
                      className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {view.roleComposition.map((entry) => {
                      const def = ROLE_DEFINITIONS[entry.roleId];
                      return (
                        <span
                          key={entry.roleId}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                            entry.count > 1
                              ? 'border-rose-300/75 bg-rose-500/25 text-rose-100'
                              : 'border-white/15 bg-black/35 text-slate-200'
                          }`}
                        >
                          <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: def.badgeColor }}
                          />
                          <span>{def.name}</span>
                          <span className="font-mono text-[10px] text-amber-200">×{entry.count}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Active Operator Spotlight Pill */}
        <div
          key={turnHighlight.transitionKey}
          role="status"
          aria-live="polite"
          className={`turn-pill-pop flex min-w-0 max-w-[440px] items-center gap-2.5 rounded-full border-2 px-3 py-1 transition-all ${
            turnHighlight.isMyActionRequired
              ? 'turn-pill-me border-yellow-200 text-stone-950'
              : 'bg-slate-950/85 text-amber-50'
          }`}
          style={
            turnHighlight.isMyActionRequired
              ? undefined
              : {
                  borderColor: turnHighlight.accentHex,
                  boxShadow: `0 0 20px ${turnHighlight.accentHex}70, inset 0 1px 0 rgba(255,255,255,0.18)`,
                }
          }
        >
          {turnHighlight.primaryOperator && spotlightPawnStyle ? (
            <span
              className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 shadow-md"
              style={{
                backgroundColor: turnHighlight.primaryOperator.colorHex,
                borderColor: turnHighlight.isMyActionRequired ? '#422006' : '#fef08a',
              }}
              aria-hidden="true"
            >
              <PawnPortraitSvg
                styleId={spotlightPawnStyle.id}
                colorHex={turnHighlight.primaryOperator.colorHex}
                avatarUrl={turnHighlight.primaryOperator.avatarUrl}
                className="h-[88%] w-[88%]"
              />
              <span
                className="operator-ping absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-black/60"
                style={{
                  backgroundColor: turnHighlight.isMyActionRequired ? '#dc2626' : '#fde047',
                }}
              />
            </span>
          ) : (
            <span className="relative flex h-3 w-3 shrink-0 items-center justify-center" aria-hidden="true">
              {turnHighlight.operatingIds.length > 0 && (
                <span
                  className="operator-ping absolute inline-flex h-full w-full rounded-full opacity-80"
                  style={{ backgroundColor: turnHighlight.accentHex }}
                />
              )}
              <span
                className="relative inline-flex h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: turnHighlight.accentHex }}
              />
            </span>
          )}

          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-black tracking-wide drop-shadow-sm">
                {turnHighlight.headerTitle}
              </span>
              {remainingTimeoutSec !== null ? (
                <span
                  aria-label={`剩余 ${remainingTimeoutSec} 秒`}
                  className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-2 py-[1px] font-mono text-[10.5px] font-black ${
                    remainingTimeoutSec <= 10
                      ? 'animate-pulse bg-rose-600 text-white shadow-[0_0_12px_rgba(244,63,94,0.8)]'
                      : turnHighlight.isMyActionRequired
                        ? 'bg-stone-950/90 text-amber-300'
                        : 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-300/50'
                  }`}
                >
                  <Timer className="h-3 w-3" />
                  {remainingTimeoutSec}s
                </span>
              ) : (
                turnHighlight.headerChip && (
                  <span
                    className={`shrink-0 whitespace-nowrap rounded-full px-2 py-[1px] text-[10px] font-black ${
                      turnHighlight.isMyActionRequired
                        ? 'bg-stone-950/90 text-amber-300'
                        : turnHighlight.isPausedAi
                          ? 'bg-amber-400/25 text-amber-200 ring-1 ring-amber-300/60'
                          : 'bg-white/15 text-amber-200'
                    }`}
                  >
                    {turnHighlight.headerChip}
                  </span>
                )
              )}
            </div>
            {turnHighlight.headerSub && (
              <div
                className={`truncate text-[11px] font-bold ${
                  turnHighlight.isMyActionRequired ? 'text-stone-900/85' : 'text-amber-100/80'
                }`}
              >
                {turnHighlight.headerSub}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!view.isSpectator && myPublic && (
            <div
              data-testid="my-gold-vault"
              title={`你当前拥有 ${myPublic.gold} 颗金元宝（攒满 ${dareCost} 颗可发动【大冒险】强行惩罚对手，指认身份需 2 颗）`}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-2 px-3 py-1 shadow-lg transition ${
                myPublic.gold >= dareCost
                  ? 'border-yellow-300 bg-gradient-to-r from-amber-500/35 via-yellow-500/25 to-amber-900/60 shadow-[0_0_18px_rgba(251,191,36,0.45)]'
                  : 'border-amber-400/75 bg-gradient-to-r from-amber-500/22 via-amber-900/45 to-[#161108]/95 shadow-[0_0_12px_rgba(245,158,11,0.24)]'
              }`}
            >
              <GoldIngotIcon className="h-4 w-4 shrink-0 drop-shadow-[0_0_6px_rgba(250,204,21,0.65)]" />
              <div className="flex items-baseline gap-1 leading-none">
                <span className="text-[11px] font-extrabold text-amber-200/90">我的元宝</span>
                <span className="font-mono text-base font-black tabular-nums text-yellow-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  {myPublic.gold}
                </span>
              </div>
              <span
                className={`hidden whitespace-nowrap rounded-full px-1.5 py-[2px] text-[10px] font-black xl:inline-block ${
                  myPublic.gold >= dareCost
                    ? 'bg-yellow-300 text-stone-950'
                    : 'border border-amber-300/35 bg-black/45 text-amber-200/85'
                }`}
              >
                {myPublic.gold >= dareCost ? '可放大冒险' : `大冒险 ${myPublic.gold}/${dareCost}`}
              </span>
            </div>
          )}
          <TableMenu view={view} />
          <button
            type="button"
            onClick={() => setShowTabooPopover((v) => !v)}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-black transition ${
              isAlarmFlashing
                ? 'animate-pulse bg-red-600 text-white shadow-[0_0_20px_rgba(239,68,68,0.9)]'
                : 'border border-red-500/40 bg-red-950/50 text-red-300 hover:bg-red-900/60'
            }`}
            title={
              me?.myTabooKeyword
                ? `全局共 ${view.activeTabooKeywordCount} 个隐藏禁词（我设的禁词：「${me.myTabooKeyword}」）· 点击查看详情`
                : `全局共 ${view.activeTabooKeywordCount} 个隐藏禁词 · 聊天室触发即响红警报并罚喝冰锐！`
            }
          >
            <BellRing className="h-3.5 w-3.5 shrink-0" />
            <span>{isAlarmFlashing ? '警报拉响!!' : `🔒 全局禁词×${view.activeTabooKeywordCount}`}</span>
          </button>

          <button
            type="button"
            onClick={() => setMuted(soundEngine.toggleMute())}
            className="shrink-0 rounded-lg border border-slate-500/45 bg-[#121a24] p-1.5 text-[#e6cca0] hover:border-[#d8b47c] hover:bg-[#1c2735]"
            title={muted ? '开启桌游音效' : '静音'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={leaveRoom}
            className="shrink-0 rounded-lg border border-slate-500/45 bg-[#121a24] p-1.5 text-slate-300 hover:border-slate-300 hover:bg-[#1c2735]"
            title="退出房间"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Personal Ghost Death Summary Banner (Self-only) */}
      {myPublic && !myPublic.isAlive && me?.deathSummary && (
        <div className="flex shrink-0 items-center gap-x-3 gap-y-1 overflow-x-auto whitespace-nowrap border-b border-rose-400/40 bg-rose-950/85 px-2.5 py-1 text-[11px] text-rose-100 lg:flex-wrap lg:justify-center lg:whitespace-normal lg:px-4 lg:py-1.5 lg:text-xs">
          <span className="font-black text-rose-200">
            💀 你已在第 {me.deathSummary.round} 轮阵亡化作场外幽灵 · 致命一击：{me.deathSummary.source}（HP{' '}
            {me.deathSummary.prevHp} → 0）
          </span>
          {me.recentHpEvents.length > 0 && (
            <span className="flex items-center gap-1.5 text-[10.5px] text-rose-200/90 lg:flex-wrap lg:text-[11px]">
              <span className="opacity-75">生命轨迹：</span>
              {me.recentHpEvents.map((ev) => (
                <span
                  key={ev.id}
                  className="rounded-md border border-rose-300/25 bg-black/35 px-1.5 py-0.5 font-mono"
                >
                  R{ev.round} {ev.source} {ev.prevHp}→{ev.newHp}
                </span>
              ))}
            </span>
          )}
        </div>
      )}

      {/* Secret Bribe Peek Banner or Party Prompt Banner */}
      {((me?.peekedForecast && me.peekedForecast.length > 0) ||
        me?.peekedNextTimeOfDay ||
        me?.activePartyPrompt) && (
        <div className="flex shrink-0 items-center gap-3 overflow-x-auto whitespace-nowrap border-b border-purple-400/30 bg-purple-950/70 px-2.5 py-1 text-[11px] font-bold text-purple-100 lg:flex-wrap lg:justify-center lg:gap-4 lg:whitespace-normal lg:px-4 lg:py-1.5 lg:text-xs">
          {me?.peekedForecast && me.peekedForecast.length > 0 ? (
            <span>
              🤫 天机密报：展博悄悄透露未来天象 ➔{' '}
              {me.peekedForecast.map((f, i) => (
                <span key={f.round}>
                  {i > 0 && ' · '}
                  第 {f.round} 轮{' '}
                  <strong className="text-amber-300">
                    {f.timeOfDay === 'NIGHT' ? '🌙 黑桃黑夜' : '☀️ 红桃白天'}
                  </strong>
                </span>
              ))}
              ！
            </span>
          ) : (
            me?.peekedNextTimeOfDay && (
              <span>
                🤫 天机密报：展博悄悄告诉你，下一轮必定是{' '}
                <strong className="text-amber-300">
                  {me.peekedNextTimeOfDay === 'NIGHT' ? '🌙 黑桃黑夜' : '☀️ 红桃白天'}
                </strong>
                ！
              </span>
            )
          )}
          {me?.activePartyPrompt && (
            <span className="text-pink-200">🎉 {me.activePartyPrompt}</span>
          )}
        </div>
      )}

      {/* MAIN WORKSPACE */}
      <div className="table-layout">
        <Roster
          view={view}
          pick={handlePlayerCardClick}
          hoveredTargetId={hoveredTargetId}
          isDraggingCard={isDraggingCard}
          activeFx={activeFx}
          onHoverTarget={(id) => updateHoveredTarget(id, false)}
          prompt={
            needsPlayerPick
              ? selectedDareId
                ? DARE_CONTRACTS[selectedDareId].name
                : selectedHiddenDef?.name ?? activeCard?.name ?? null
              : null
          }
        />
        <main
          className={`relative min-h-0 min-w-0 flex-1 transition-shadow ${
            isDamageFlashing ? 'ring-2 ring-inset ring-rose-500/80' : ''
          }`}
        >
          <IsometricBoard
            ref={boardRef}
            view={view}
            operatingPlayerId={turnHighlight.primaryOperator?.id ?? null}
            canPickPlayer={needsPlayerPick}
            isDraggingCard={isDraggingCard}
            hoveredTargetId={hoveredTargetId}
            activeFx={activeFx}
            paused={isBoardPaused}
            onPickPlayer={handlePlayerCardClick}
          />

          {/* Mobile Floating Corner Feed/Chat Drawer Button & Bottom Sheet (< lg only) */}
          <MobileFeedDrawer
            view={view}
            hidden={showTargetTray || (selectingGoldDare && isMyDayTurn)}
          />

          {view.phase === 'NIGHT_ACTION' && me && !me.canActNight && (
            <div className="absolute inset-x-0 bottom-5 z-20 mx-auto w-fit max-w-[90%] rounded-full border-2 border-indigo-300/70 bg-indigo-950/95 px-4 py-1.5 text-center text-xs font-bold text-indigo-100 shadow-[0_0_22px_rgba(129,140,248,0.55)]">
              🌙 你已提交夜间行动，
              {turnHighlight.operatingIds.length > 0
                ? `正在等待：${formatOperatorNames(view.players, turnHighlight.operatingIds, me.playerId, 4)} 提交……（${remainingTimeoutSec !== null ? `剩余 ${remainingTimeoutSec}s` : '不限时'}）`
                : '正在结算黎明战报……'}
            </div>
          )}

          {/* Urgent Personal HP-Drop Alert (pushed down cleanly when Card Action Showcase is active) */}
          {showDamageAlert && damageAlert && (
            <div
              className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3 transition-all ${
                activeFx ? 'top-48 sm:top-44' : 'top-14'
              }`}
            >
              <div
                role="status"
                aria-live="assertive"
                className="w-max max-w-[85%] rounded-2xl border-2 border-rose-400 bg-rose-950/95 px-4 py-2 text-center text-xs font-black text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.65)] backdrop-blur-md"
              >
                💔 你的生命 {damageAlert.event.delta}（HP {damageAlert.event.prevHp} →{' '}
                {damageAlert.event.newHp}）· 来源：{damageAlert.event.source}
              </div>
            </div>
          )}

          {/* Floating Collapsible Sandbox Quick Bar directly on the board surface */}
          {view.config.enableSandbox &&
            Boolean(myPublic?.isHost) &&
            !showTargetTray &&
            !(selectingGoldDare && isMyDayTurn) && (
              <div className="absolute bottom-2 left-2 z-20 max-w-[calc(100%-16px)] lg:bottom-10 lg:left-3 lg:max-w-[calc(100%-24px)]">
                {sandboxBarOpen ? (
                  <div className="ornate-panel flex max-h-[42dvh] flex-col gap-1.5 overflow-y-auto rounded-xl border-cyan-400/50 bg-[#0b1622]/94 px-2.5 py-2 text-[11px] shadow-2xl backdrop-blur-md lg:max-h-none lg:overflow-visible">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSandboxBarOpen(false)}
                        title="收起沙盒快捷条"
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2 py-1 font-black text-cyan-200 transition hover:bg-cyan-500/30"
                      >
                        <Wrench className="h-3 w-3" />
                        <span>沙盒快捷条</span>
                        <ChevronDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendAction({ type: 'SANDBOX_CMD', cmd: 'ADD_GOLD' })}
                        className="rounded-lg border border-amber-400/45 bg-amber-500/15 px-2 py-1 font-bold text-amber-200 transition hover:bg-amber-500/25"
                      >
                        💰 +5元宝
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendAction({ type: 'SANDBOX_CMD', cmd: 'FORCE_NIGHT' })}
                        className="rounded-lg border border-indigo-400/45 bg-indigo-500/15 px-2 py-1 font-bold text-indigo-200 transition hover:bg-indigo-500/25"
                      >
                        🌙 切黑夜
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendAction({ type: 'SANDBOX_CMD', cmd: 'OPEN_BRIBE_PACT' })}
                        className="rounded-lg border border-purple-400/45 bg-purple-500/15 px-2 py-1 font-bold text-purple-200 transition hover:bg-purple-500/25"
                      >
                        ⛩️ 密室
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void sendAction({ type: 'SANDBOX_CMD', cmd: 'TRIGGER_FINALE', finaleId: 'showdown' })
                        }
                        className="rounded-lg border border-sky-400/35 bg-sky-500/10 px-2 py-1 font-bold text-sky-200 transition hover:bg-sky-500/20"
                      >
                        🃏 梭哈
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void sendAction({ type: 'SANDBOX_CMD', cmd: 'TRIGGER_FINALE', finaleId: 'uno_bomb' })
                        }
                        className="rounded-lg border border-orange-400/35 bg-orange-500/10 px-2 py-1 font-bold text-orange-200 transition hover:bg-orange-500/20"
                      >
                        💣 UNO
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void sendAction({ type: 'SANDBOX_CMD', cmd: 'TRIGGER_FINALE', finaleId: 'bacardi_guess' })
                        }
                        className="rounded-lg border border-teal-400/35 bg-teal-500/10 px-2 py-1 font-bold text-teal-200 transition hover:bg-teal-500/20"
                      >
                        🍾 冰锐
                      </button>
                      {view.players.some((p) => p.isBot) && (
                        <button
                          type="button"
                          title="点击切换 AI 行动速度"
                          onClick={() => {
                            const idx = BOT_SPEED_ORDER.indexOf(view.config.botSpeed);
                            const next = BOT_SPEED_ORDER[(idx + 1) % BOT_SPEED_ORDER.length];
                            void sendAction({ type: 'SET_BOT_SPEED', speed: next });
                          }}
                          className="rounded-lg border border-slate-500/45 bg-slate-800/80 px-2 py-1 font-bold text-slate-200 transition hover:border-cyan-300/60 hover:text-white"
                        >
                          {BOT_SPEED_LABELS[view.config.botSpeed]}
                        </button>
                      )}
                    </div>

                    {/* Wave 2 Sandbox Tools: Jump to Tile & Switch Role */}
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-cyan-500/20 pt-1.5">
                      <span className="font-bold text-cyan-200/90">📍 跳格：</span>
                      {[
                        { label: '起点', idx: 0 },
                        { label: `山腰(${Math.ceil(goalIdx * 0.5) + 1})`, idx: Math.ceil(goalIdx * 0.5) },
                        { label: `临近(${Math.max(1, goalSteps - 1)})`, idx: Math.max(0, goalIdx - 1) },
                        { label: `终点(${goalSteps})`, idx: goalIdx },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => void sendAction({ type: 'SANDBOX_JUMP_TILE', tileIndex: preset.idx })}
                          className="rounded-md border border-sky-400/35 bg-sky-950/70 px-1.5 py-0.5 font-bold text-sky-200 transition hover:bg-sky-800/70"
                        >
                          {preset.label}
                        </button>
                      ))}
                      <form
                        className="inline-flex items-center gap-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const step = Number.parseInt(sandboxJumpInput.trim(), 10);
                          if (!Number.isInteger(step)) return;
                          const clampedIdx = Math.max(0, Math.min(goalIdx, step - 1));
                          void sendAction({ type: 'SANDBOX_JUMP_TILE', tileIndex: clampedIdx });
                          setSandboxJumpInput('');
                        }}
                      >
                        <input
                          type="number"
                          min={1}
                          max={goalSteps}
                          value={sandboxJumpInput}
                          onChange={(e) => setSandboxJumpInput(e.target.value)}
                          placeholder={`1-${goalSteps}`}
                          aria-label="跳至指定格数"
                          className="w-14 rounded-md border border-cyan-400/40 bg-black/55 px-1.5 py-0.5 font-mono text-[11px] text-cyan-100 placeholder:text-slate-500 focus:border-cyan-300 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-md bg-cyan-500/25 px-1.5 py-0.5 font-bold text-cyan-100 hover:bg-cyan-500/40"
                        >
                          跳
                        </button>
                      </form>

                      {me && (
                        <label className="ml-auto inline-flex items-center gap-1 font-bold text-amber-200">
                          <span>🎭 职业：</span>
                          <select
                            aria-label="沙盒切换我的职业"
                            value={me.roleId}
                            onChange={(e) =>
                              void sendAction({
                                type: 'SANDBOX_SWITCH_ROLE',
                                roleId: e.target.value as RoleId,
                              })
                            }
                            className="rounded-md border border-amber-400/45 bg-[#101925] px-1.5 py-0.5 text-[11px] font-bold text-amber-100 focus:border-amber-300 focus:outline-none"
                          >
                            {ROLE_IDS.map((rid) => (
                              <option key={rid} value={rid}>
                                {ROLE_DEFINITIONS[rid].name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSandboxBarOpen(true)}
                    className="ornate-panel inline-flex items-center gap-1 rounded-xl border-cyan-400/55 bg-[#0b1622]/90 px-2.5 py-1 text-[11px] font-black text-cyan-200 shadow-xl backdrop-blur-md transition hover:border-cyan-300 hover:bg-[#112438]"
                  >
                    <Wrench className="h-3 w-3" />
                    <span>🛠️ 沙盒快捷条</span>
                    <ChevronRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

          {/* Routine Floating Broadcast Pill (tucked bottom-right; hidden while targeting or showcase active) */}
          {showBigBroadcast &&
            latestLog &&
            !showTargetTray &&
            !activeFx &&
            !(selectingGoldDare && isMyDayTurn) && (
              <div className="pointer-events-none absolute bottom-10 right-3 z-20 flex justify-end sm:bottom-2.5">
                <div
                  className={`line-clamp-2 max-w-[min(82vw,340px)] rounded-xl border px-3 py-1.5 text-right text-[11px] font-bold shadow-2xl backdrop-blur-md transition-all sm:max-w-[380px] ${
                    latestLog.tone === 'alarm'
                      ? 'border-red-400 bg-red-950/90 text-red-100'
                      : latestLog.tone === 'gold'
                        ? 'border-amber-400 bg-amber-950/90 text-amber-100'
                        : latestLog.tone === 'danger'
                          ? 'border-rose-400 bg-rose-950/90 text-rose-100'
                          : 'border-cyan-400/50 bg-slate-950/85 text-cyan-100'
                  }`}
                >
                  {latestLog.text}
                </div>
              </div>
            )}

          {/* Pop-up Usable Targets Tray / Self-Cast Drop Zone (anchored over board on desktop & fixed above hand on mobile!) */}
          {showTargetTray && (
            <CardTargetTray
              view={view}
              activeCard={activeCard}
              selectedHiddenAttack={selectedHiddenAttack}
              selectedDareId={selectingGoldDare ? selectedDareId : null}
              selectedProxyPlayerId={selectedProxyPlayerId}
              isDragging={isDraggingCard}
              isOverSelfZone={Boolean(dragState?.isOverSelfZone)}
              hoveredTargetId={hoveredTargetId}
              mobileAnchorTop={mobileAnchorTop}
              onSelectProxy={updateSelectedProxyPlayerId}
              onHoverTarget={(id) => updateHoveredTarget(id, false)}
              onPickPlayer={handlePlayerCardClick}
              onCancel={cancelAllTargeting}
            />
          )}

          {/* 3-of-4 Gold Dare Picker Floating Strip */}
          {selectingGoldDare && isMyDayTurn && !selectedDareId && (
            <div className="wood-panel fixed inset-x-2.5 bottom-3 z-[55] max-h-[65dvh] overflow-y-auto rounded-2xl border-2 border-amber-400 p-3 shadow-2xl lg:absolute lg:inset-x-3 lg:bottom-3 lg:z-30 lg:max-h-none lg:overflow-visible">
              <div className="mb-2 flex items-center justify-between text-xs font-black text-amber-200">
                <span>🔥 第 1 步：挑选 1 份大冒险合约（消耗 {dareCost} 元宝），再点对手目标！</span>
                <button
                  onClick={() => setSelectingGoldDare(false)}
                  className="text-stone-400 hover:text-white"
                >
                  取消
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {view.availableDares.map((id) => {
                  const d = DARE_CONTRACTS[id];
                  const active = selectedDareId === id;
                  return (
                    <button
                      key={id}
                      onClick={() => setSelectedDareId(id)}
                      className={`rounded-xl border p-2 text-left text-xs transition ${
                        active
                          ? 'border-amber-300 bg-amber-500/30 text-white'
                          : 'border-amber-500/25 bg-black/45 text-stone-200 hover:border-amber-400'
                      }`}
                    >
                      <div className="font-black text-amber-200">{d.name}</div>
                      <div className="mt-0.5 text-[10px] opacity-85">{d.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </main>

        <Feed view={view}/>
      </div>

      {/* BOTTOM DOCK */}
      <footer
        className={`wood-panel relative shrink-0 border-x-0 border-b-0 px-2 pb-1.5 pt-1 transition-shadow lg:min-h-[222px] lg:px-4 lg:pb-2 lg:pt-1.5 ${
          turnHighlight.isMyActionRequired && isMyDayTurn ? 'dock-my-turn' : ''
        }`}
      >
        {view.isSpectator ? (
          <div className="py-2 text-center text-xs font-bold text-amber-200 lg:text-sm">
            👀 你当前处于【观战模式】，已自动隐藏所有玩家私密手牌、暗拍与暗身份防作弊。
          </div>
        ) : (
          <div className="mx-auto flex max-w-[1600px] flex-col gap-1.5 lg:gap-2">
            {/* MOBILE COLLAPSIBLE IDENTITY / POWERS / COACH UPWARD POPOVER SHEET (< lg) */}
            {mobileDrawerTab !== 'none' && (
              <div
                role="dialog"
                aria-label={
                  mobileDrawerTab === 'role'
                    ? '我的秘密身份'
                    : mobileDrawerTab === 'coach'
                      ? '展博新手教练'
                      : '暗牌与特殊能力'
                }
                className="ornate-panel absolute inset-x-2 bottom-full z-[35] mb-1.5 max-h-[54dvh] overflow-y-auto rounded-2xl border-amber-400/55 bg-[#0d1521]/98 p-3 text-xs shadow-2xl backdrop-blur-md lg:hidden"
              >
                <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                  <span className="font-black text-amber-200">
                    {mobileDrawerTab === 'role'
                      ? '🎭 我的秘密身份与任务'
                      : mobileDrawerTab === 'coach'
                        ? '💡 展博教练实时指引'
                        : '🌑 暗牌与专属技能'}
                  </span>
                  <button
                    type="button"
                    aria-label="收起面板"
                    onClick={() => setMobileDrawerTab('none')}
                    className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {mobileDrawerTab === 'role' && me && myRole && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="rounded-md px-2 py-0.5 text-xs font-black text-white"
                          style={{ backgroundColor: showRoleCard ? myRole.badgeColor : '#334155' }}
                        >
                          {showRoleCard ? myRole.name : '已隐藏身份'}
                        </span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-200/90">
                          {showRoleCard ? myRole.archetypeLabel : '***'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowRoleCard((v) => !v)}
                        className="rounded-lg border border-white/15 px-2 py-1 text-[11px] font-bold text-stone-200"
                      >
                        {showRoleCard ? '遮挡防窥' : '查看底牌'}
                      </button>
                    </div>
                    {myPublic && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-black/35 px-2.5 py-1.5">
                        <HealthHearts
                          hp={myPublic.hp}
                          maxHp={myPublic.maxHp}
                          health={myPublic.health}
                          size="xs"
                          showNumeric
                        />
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/65 bg-amber-500/20 px-2 py-[1px] font-mono text-[11px] font-black text-yellow-200">
                          <GoldIngotIcon className="h-3.5 w-3.5" />
                          {myPublic.gold} 元宝
                        </span>
                      </div>
                    )}
                    {showRoleCard && (
                      <div className="space-y-1 text-[11px] text-stone-200">
                        <div>
                          <span className="text-amber-300">秘密任务：</span>
                          {formatRoleQuestDesc(me.roleId, view.config.goalTileIndex)} ({me.questProgress}/{me.questTarget})
                          {me.questCompleted && <span className="ml-1 text-emerald-400">✔ 已完成</span>}
                        </div>
                        <div className="text-[10.5px] text-stone-400">{myRole.dayPassiveDesc}</div>
                        <div className="text-amber-200">
                          {myPublic?.hasSummitMark ? '◆ 已获登顶印记' : `◇ 印记碎片 ${me.markFragments}/2`}
                          {me.nightArmorReady && ' · 夜袭减伤可用'}
                          {isMyDayTurn && ` · 剩余出牌 ${2 - me.cardsPlayedThisTurn}`}
                        </div>
                        {(me.elderThunderCooldown > 0 ||
                          me.rangerNightSkillCooldown > 0 ||
                          me.dicePenalty > 0 ||
                          me.isChatMuted) && (
                          <div className="flex flex-wrap gap-1 pt-0.5 text-[10px]">
                            {me.elderThunderCooldown > 0 && (
                              <span className="rounded border border-amber-400/45 bg-amber-500/15 px-1.5 py-[0.5px] font-bold text-amber-200">
                                ⚡ 天雷冷却 {me.elderThunderCooldown} 夜
                              </span>
                            )}
                            {me.rangerNightSkillCooldown > 0 && (
                              <span className="rounded border border-emerald-400/45 bg-emerald-500/15 px-1.5 py-[0.5px] font-bold text-emerald-200">
                                💨 潜行/换位冷却 {me.rangerNightSkillCooldown} 夜
                              </span>
                            )}
                            {me.dicePenalty > 0 && (
                              <span className="rounded border border-violet-400/50 bg-violet-500/20 px-1.5 py-[0.5px] font-bold text-violet-200">
                                👻 鬼火减益 · 下次掷骰 -{me.dicePenalty}
                              </span>
                            )}
                            {me.isChatMuted && (
                              <span className="rounded border border-fuchsia-400/50 bg-fuchsia-500/20 px-1.5 py-[0.5px] font-bold text-fuchsia-200">
                                🔇 本轮鬼火封口禁言
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {mobileDrawerTab === 'coach' && (
                  <div className="flex items-start gap-2 leading-relaxed text-slate-100">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#d8b47c]" />
                    <p>{coachTip}</p>
                  </div>
                )}

                {mobileDrawerTab === 'powers' && me && (
                  <div className="space-y-2.5">
                    {me.hiddenAttacks.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-black text-purple-200">🌑 神鬼暗牌（不占出牌上限）</div>
                        <div className="flex flex-wrap gap-1.5">
                          {me.hiddenAttacks.map((atkId) => {
                            const def = HIDDEN_ATTACK_POOL[atkId];
                            const active = selectedHiddenAttack === atkId;
                            const subtitle = HIDDEN_ATTACK_SUBTITLES[atkId] ?? def.description;
                            return (
                              <div
                                key={atkId}
                                className={`inline-flex items-stretch overflow-hidden rounded-lg border ${
                                  active
                                    ? 'border-fuchsia-300 bg-fuchsia-600 text-white'
                                    : isMyDayTurn
                                      ? 'border-purple-400/60 bg-purple-900/75 text-purple-100'
                                      : 'border-purple-400/35 bg-purple-950/60 text-purple-100/80'
                                }`}
                              >
                                <button
                                  type="button"
                                  aria-disabled={!isMyDayTurn}
                                  onClick={() => {
                                    handleHiddenAttackClick(atkId);
                                    if (isMyDayTurn) setMobileDrawerTab('none');
                                  }}
                                  className="flex flex-col items-start px-2.5 py-1.5 text-left leading-tight"
                                >
                                  <span className="text-[11px] font-black">
                                    [{def.code}] {def.name} {def.requiresTarget ? '🎯' : '🌐'}
                                  </span>
                                  <span className="text-[9.5px] font-semibold text-purple-200/90">
                                    {subtitle}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  aria-label={`查看${def.name}详细说明`}
                                  onClick={() =>
                                    toggleInspectedPower({
                                      key: `hidden:${atkId}`,
                                      title: `[${def.code}] ${def.name}`,
                                      badge: def.requiresTarget ? '指定目标暗牌' : '全场/自身暗牌',
                                      desc: def.description,
                                      statusNote: isMyDayTurn
                                        ? '✅ 当前是你的白天回合，点击胶囊即可免费释放。'
                                        : '⏳ 轮到你的白天回合即可免费释放。',
                                    })
                                  }
                                  className="flex items-center border-l border-white/15 px-2 text-purple-200"
                                >
                                  <Info className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {me.roleId === 'kunlun_slave' && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-black text-cyan-200">
                          <span>💳 昆仑奴点卡能量：{me.kunlunEnergy}/3</span>
                          <button
                            type="button"
                            onClick={() =>
                              toggleInspectedPower({
                                key: 'kunlun:overview',
                                title: '💳 昆仑奴 · 100 元点卡钞能力',
                                badge: `能量 ${me.kunlunEnergy}/3`,
                                desc: '开局自带 1 点能量，每次黑夜静修 +2 元宝与 +1 能量。满 3 点可在白天二选一爆发：【冲 4 格+摸 1 牌】或【击退头名 4 格并破盾】！',
                                statusNote:
                                  me.kunlunEnergy >= 3
                                    ? '⚡ 能量已满！轮到你的白天回合即可发动。'
                                    : `还差 ${3 - me.kunlunEnergy} 次黑夜静修即可充能完毕。`,
                              })
                            }
                            className="inline-flex items-center gap-0.5 text-[10.5px] text-cyan-300"
                          >
                            <Info className="h-3 w-3" /> 说明
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            aria-disabled={!isMyDayTurn || me.kunlunEnergy < 3}
                            onClick={() => {
                              handleKunlunPowerClick('BOOST_SELF');
                              if (isMyDayTurn && me.kunlunEnergy >= 3) setMobileDrawerTab('none');
                            }}
                            className={`flex min-h-[42px] flex-col items-start justify-center rounded-xl px-2.5 py-1.5 text-left leading-tight ${
                              isMyDayTurn && me.kunlunEnergy >= 3
                                ? 'bg-cyan-400 text-slate-950'
                                : 'border border-cyan-400/35 bg-cyan-950/60 text-cyan-200/75'
                            }`}
                          >
                            <span className="text-[11px] font-black">⚡ 钞能力冲4格</span>
                            <span className="text-[9.5px] opacity-85">耗3能量·进4摸1</span>
                          </button>
                          <button
                            type="button"
                            aria-disabled={!isMyDayTurn || me.kunlunEnergy < 3}
                            onClick={() => {
                              handleKunlunPowerClick('KNOCK_LEADER');
                              if (isMyDayTurn && me.kunlunEnergy >= 3) setMobileDrawerTab('none');
                            }}
                            className={`flex min-h-[42px] flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left leading-tight ${
                              isMyDayTurn && me.kunlunEnergy >= 3
                                ? 'border-cyan-300 bg-cyan-900/90 text-cyan-50'
                                : 'border-cyan-400/30 bg-cyan-950/55 text-cyan-200/75'
                            }`}
                          >
                            <span className="text-[11px] font-black">💥 击退头名4格</span>
                            <span className="text-[9.5px] opacity-85">耗3能量·退4破盾</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {myPublic && !myPublic.isAlive && (
                      <div className="rounded-xl border border-purple-400/45 bg-purple-950/55 p-2.5">
                        <div className="mb-1.5 flex items-center gap-1.5 font-black text-purple-200">
                          <Ghost className="h-3.5 w-3.5" /> 场外幽灵鬼火恶作剧
                        </div>
                        <button
                          type="button"
                          disabled={!me.canPlaceGhostPrank}
                          onClick={() => {
                            void sendAction({ type: 'GHOST_PLACE_PRANK' });
                            setMobileDrawerTab('none');
                          }}
                          className="min-h-[40px] w-full rounded-lg bg-gradient-to-r from-purple-500 to-fuchsia-500 px-3 py-1.5 font-black text-white disabled:opacity-40"
                        >
                          {me.canPlaceGhostPrank ? '👻 投放幽灵恶作剧格（本轮1次）' : '本轮已投放，等待下轮'}
                        </button>
                      </div>
                    )}

                    {inspectedPower && (
                      <div className="rounded-xl border border-purple-300/50 bg-black/50 p-2.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-amber-200">{inspectedPower.title}</span>
                          <button
                            type="button"
                            onClick={() => setInspectedPower(null)}
                            className="text-slate-400"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="mt-1 leading-relaxed text-slate-100">{inspectedPower.desc}</p>
                        <p className="mt-1 text-[10.5px] text-amber-200/90">{inspectedPower.statusNote}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* MOBILE COMPACT 1-LINE COLLAPSIBLE CAPSULE BAR (Identity & Coach collapsed by default on < lg) */}
            {me && myRole && (
              <div className="flex h-8 items-center gap-1.5 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileDrawerTab((t) => (t === 'role' ? 'none' : 'role'))}
                  aria-expanded={mobileDrawerTab === 'role'}
                  className={`flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-xl border px-2 text-[11px] font-bold transition ${
                    mobileDrawerTab === 'role'
                      ? 'border-amber-300 bg-amber-500/20 text-amber-100'
                      : 'border-[#b8925e]/40 bg-[#0c131d]/90 text-slate-100'
                  }`}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: showRoleCard ? myRole.badgeColor : '#64748b' }}
                  />
                  <span className="truncate font-black">
                    {showRoleCard ? myRole.name : '隐藏身份'}
                  </span>
                  {myPublic && typeof myPublic.hp === 'number' && (
                    <span className="shrink-0 whitespace-nowrap font-mono text-[10px] font-black text-rose-300">
                      ♥{myPublic.hp}/{myPublic.maxHp}
                    </span>
                  )}
                  <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-amber-200/90">
                    {me.questCompleted ? '✔任务' : `${me.questProgress}/${me.questTarget}`}
                  </span>
                  {mobileDrawerTab === 'role' ? (
                    <ChevronDown className="ml-auto h-3.5 w-3.5 shrink-0 text-amber-300" />
                  ) : (
                    <ChevronUp className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                </button>

                {hasMobilePowers && (
                  <button
                    type="button"
                    onClick={() => setMobileDrawerTab((t) => (t === 'powers' ? 'none' : 'powers'))}
                    aria-expanded={mobileDrawerTab === 'powers'}
                    className={`inline-flex h-full shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2 text-[10.5px] font-black transition ${
                      mobileDrawerTab === 'powers'
                        ? 'border-fuchsia-300 bg-fuchsia-600/35 text-white'
                        : mobilePowersUrgent
                          ? 'border-purple-300/80 bg-purple-800/75 text-purple-50 shadow-[0_0_10px_rgba(192,132,252,0.45)]'
                          : 'border-purple-400/40 bg-purple-950/65 text-purple-200'
                    }`}
                  >
                    {me.hiddenAttacks.length > 0
                      ? `🌑暗牌×${me.hiddenAttacks.length}`
                      : me.roleId === 'kunlun_slave'
                        ? `💳${me.kunlunEnergy}/3`
                        : '👻鬼火'}
                  </button>
                )}

                {hasExcessHand && !discardMode && (
                  <button
                    type="button"
                    onClick={() => {
                      cancelAllTargeting();
                      setMobileDrawerTab('none');
                      setDiscardMode(true);
                      setDiscardUids([]);
                    }}
                    className="inline-flex h-full shrink-0 items-center gap-0.5 whitespace-nowrap rounded-xl border border-amber-300/70 bg-amber-500/25 px-2 text-[10.5px] font-black text-amber-100"
                  >
                    <Trash2 className="h-3 w-3" /> 弃{me.excessHandCount}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMobileDrawerTab((t) => (t === 'coach' ? 'none' : 'coach'))}
                  aria-expanded={mobileDrawerTab === 'coach'}
                  className={`inline-flex h-full shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2 text-[10.5px] font-bold transition ${
                    mobileDrawerTab === 'coach'
                      ? 'border-sky-300 bg-sky-500/25 text-sky-100'
                      : 'border-sky-400/30 bg-[#101c28]/85 text-sky-200'
                  }`}
                >
                  <Lightbulb className="h-3 w-3 text-[#d8b47c]" />
                  <span>教练</span>
                </button>
              </div>
            )}

            {/* MOBILE INLINE DISCARD CONFIRMATION STRIP (< lg, only when discardMode active) */}
            {hasExcessHand && discardMode && me && (
              <div className="flex items-center justify-between gap-1.5 rounded-xl border border-amber-400/60 bg-amber-950/65 px-2.5 py-1 text-[11px] text-amber-100 lg:hidden">
                <span className="truncate font-bold">
                  点选多余手牌（{discardUids.length}/{me.excessHandCount}）
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={discardUids.length === 0}
                    onClick={() => void handleConfirmDiscard()}
                    className="rounded-lg bg-rose-500 px-2 py-0.5 text-[10.5px] font-black text-white disabled:opacity-40"
                  >
                    确认弃置
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscardMode(false);
                      setDiscardUids([]);
                    }}
                    className="rounded-lg border border-white/20 px-2 py-0.5 text-[10.5px] font-bold text-stone-200"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            {/* DESKTOP Live Context-Aware Coach Hint Bar (>= lg, fixed single-line height to prevent 3D resize jitter) */}
            {showCoach ? (
              <div className="hidden h-8 items-center justify-between gap-2 rounded-xl border border-sky-400/25 bg-[#101c28]/80 px-3 text-xs text-slate-200 lg:flex">
                <div className="flex min-w-0 items-center gap-2" title={coachTip}>
                  <Lightbulb className="h-4 w-4 shrink-0 text-[#d8b47c]" />
                  <span className="min-w-0 truncate">
                    <strong className="text-[#e8c688]">展博教练：</strong>
                    {coachTip}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={toggleCoach}
                  className="shrink-0 whitespace-nowrap text-[10px] text-sky-300/75 hover:text-white"
                >
                  收起指引
                </button>
              </div>
            ) : (
              <div className="hidden justify-end lg:flex">
                <button
                  type="button"
                  onClick={toggleCoach}
                  className="flex items-center gap-1 text-[10px] text-sky-300/80 hover:text-sky-100"
                >
                  <Lightbulb className="h-3 w-3" /> 显示展博新手教练指引
                </button>
              </div>
            )}

            {/* DESKTOP Hidden Attack Slots & Kunlun Cash Power Bar (>= lg) */}
            {((me?.hiddenAttacks.length ?? 0) > 0 || me?.roleId === 'kunlun_slave') && (
              <div className="relative hidden flex-wrap items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-950/35 px-3 py-1.5 text-xs lg:flex">
                {/* Lightweight Explanation Popover (anchors right-0 for right-aligned Kunlun buttons, left-0 for hidden attacks) */}
                {inspectedPower && (
                  <div
                    role="dialog"
                    aria-label={inspectedPower.title}
                    className={`ornate-panel absolute bottom-full z-40 mb-2 w-full max-w-md rounded-2xl border-purple-300/60 bg-[#121626]/98 p-3 text-xs shadow-2xl backdrop-blur-md ${
                      inspectedPower.key.startsWith('kunlun:') ? 'right-0' : 'left-0'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-black text-amber-200">{inspectedPower.title}</span>
                        <span className="rounded-full border border-purple-400/45 bg-purple-500/20 px-2 py-[1px] text-[10px] font-bold text-purple-200">
                          {inspectedPower.badge}
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-label="关闭说明"
                        onClick={() => setInspectedPower(null)}
                        className="rounded-md p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-100">{inspectedPower.desc}</p>
                    <p className="mt-1.5 rounded-lg border border-white/10 bg-black/35 px-2 py-1 text-[11px] text-amber-200/90">
                      {inspectedPower.statusNote}
                    </p>
                  </div>
                )}

                {me && me.hiddenAttacks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-black text-purple-200">🌑 神鬼暗牌：</span>
                    {me.hiddenAttacks.map((atkId) => {
                      const def = HIDDEN_ATTACK_POOL[atkId];
                      const active = selectedHiddenAttack === atkId;
                      const subtitle = HIDDEN_ATTACK_SUBTITLES[atkId] ?? def.description;
                      const isInspected = inspectedPower?.key === `hidden:${atkId}`;
                      return (
                        <div
                          key={atkId}
                          className={`inline-flex items-stretch overflow-hidden rounded-lg border transition ${
                            active
                              ? 'border-fuchsia-300 bg-fuchsia-600 text-white shadow-[0_0_12px_rgba(217,70,239,0.55)]'
                              : isInspected
                                ? 'border-amber-300 bg-purple-900/90 text-purple-50'
                                : isMyDayTurn
                                  ? 'border-purple-400/60 bg-purple-900/75 text-purple-100 hover:bg-purple-800'
                                  : 'border-purple-400/35 bg-purple-950/60 text-purple-100/75 hover:border-purple-300/60'
                          }`}
                        >
                          <button
                            type="button"
                            aria-disabled={!isMyDayTurn}
                            onClick={() => handleHiddenAttackClick(atkId)}
                            className="flex flex-col items-start px-2.5 py-1 text-left leading-tight"
                          >
                            <span className="text-[11px] font-black">
                              [{def.code}] {def.name} {def.requiresTarget ? '🎯' : '🌐'}
                            </span>
                            <span className="text-[9.5px] font-semibold text-purple-200/90">
                              {subtitle}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`查看${def.name}详细说明`}
                            title="点击查看完整效果说明"
                            onClick={() =>
                              toggleInspectedPower({
                                key: `hidden:${atkId}`,
                                title: `[${def.code}] ${def.name}`,
                                badge: def.requiresTarget ? '指定目标暗牌' : '全场/自身暗牌',
                                desc: def.description,
                                statusNote: isMyDayTurn
                                  ? '✅ 当前是你的白天回合，点击左侧胶囊即可免费释放（不占 2 张手牌上限）。'
                                  : '⏳ 当前非你的白天回合，轮到你时点击左侧胶囊即可免费释放。',
                              })
                            }
                            className="flex items-center border-l border-white/15 px-1.5 text-purple-200/80 transition hover:bg-white/10 hover:text-white"
                          >
                            <Info className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {me?.roleId === 'kunlun_slave' && (
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        toggleInspectedPower({
                          key: 'kunlun:overview',
                          title: '💳 昆仑奴 · 100 元点卡钞能力',
                          badge: `能量 ${me.kunlunEnergy}/3`,
                          desc: '开局自带 1 点能量，每次黑夜静修获得 +2 元宝与 +1 点卡能量。攒满 3 点后，可在你的白天回合二选一爆发：【冲 4 格 + 摸 1 张精选神卡】或【击退当前头名 4 格并破盾】！',
                          statusNote:
                            me.kunlunEnergy >= 3
                              ? isMyDayTurn
                                ? '⚡ 能量已满！点击右侧任意按钮即可立刻发动钞能力。'
                                : '⚡ 能量已满！轮到你的白天回合即可爆发。'
                              : `还差 ${3 - me.kunlunEnergy} 次黑夜静修即可充能完毕。`,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-950/60 px-2 py-1 font-bold text-cyan-200 transition hover:border-cyan-300 hover:bg-cyan-900/60"
                    >
                      <span>💳 点卡能量：{me.kunlunEnergy}/3</span>
                      <Info className="h-3 w-3 text-cyan-300" />
                    </button>
                    <button
                      type="button"
                      aria-disabled={!isMyDayTurn || me.kunlunEnergy < 3}
                      onClick={() => handleKunlunPowerClick('BOOST_SELF')}
                      className={`flex flex-col items-start rounded-lg px-2.5 py-1 text-left leading-tight transition ${
                        isMyDayTurn && me.kunlunEnergy >= 3
                          ? 'bg-cyan-400 text-slate-950 shadow-[0_0_12px_rgba(34,211,238,0.45)] hover:bg-cyan-300'
                          : 'border border-cyan-400/35 bg-cyan-950/55 text-cyan-200/70 hover:border-cyan-300/60'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 text-[11px] font-black">
                        <Zap className="h-3 w-3" /> 钞能力冲4格
                      </span>
                      <span className="text-[9.5px] font-semibold opacity-85">
                        耗3能量 · 进4格摸1牌
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-disabled={!isMyDayTurn || me.kunlunEnergy < 3}
                      onClick={() => handleKunlunPowerClick('KNOCK_LEADER')}
                      className={`flex flex-col items-start rounded-lg border px-2.5 py-1 text-left leading-tight transition ${
                        isMyDayTurn && me.kunlunEnergy >= 3
                          ? 'border-cyan-300 bg-cyan-900/85 text-cyan-50 shadow-[0_0_10px_rgba(34,211,238,0.35)] hover:bg-cyan-800'
                          : 'border-cyan-400/30 bg-cyan-950/50 text-cyan-200/70 hover:border-cyan-300/60'
                      }`}
                    >
                      <span className="text-[11px] font-black">💥 钞能力击退头名</span>
                      <span className="text-[9.5px] font-semibold opacity-85">
                        耗3能量 · 头名退4格破盾
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* DESKTOP Regular-Phase Ghost Prank Bar for Eliminated Players (>= lg) */}
            {myPublic && !myPublic.isAlive && me && (
              <div className="hidden flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-400/45 bg-purple-950/55 px-3 py-2 text-xs text-purple-100 lg:flex">
                <div className="flex items-center gap-2">
                  <Ghost className="h-4 w-4 text-purple-300" />
                  <span>
                    <strong>场外幽灵互动：</strong>拒绝挂机！每轮可在领跑者前方投放 1 团【恶作剧鬼火】搅局，进入终局后还将解锁 2 张专属捣乱卡！
                  </span>
                </div>
                <button
                  disabled={!me.canPlaceGhostPrank}
                  onClick={() => sendAction({ type: 'GHOST_PLACE_PRANK' })}
                  className="rounded-lg bg-gradient-to-r from-purple-500 to-fuchsia-500 px-3 py-1.5 font-black text-white shadow hover:brightness-110 disabled:opacity-40"
                >
                  {me.canPlaceGhostPrank ? '👻 投放幽灵恶作剧格（本轮1次）' : '本轮已投放，等待下轮'}
                </button>
              </div>
            )}

            {/* DESKTOP Mid-turn Hand Overflow Interactive Discard Bar (>= lg) */}
            {hasExcessHand && me && (
              <div className="hidden flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/55 bg-amber-950/50 px-3 py-1.5 text-xs text-amber-100 lg:flex">
                <div className="flex items-center gap-2">
                  <Trash2 className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  {discardMode ? (
                    <span>
                      <strong>自选弃牌模式：</strong>点击下方手牌勾选要弃置的多余手牌（已选{' '}
                      <strong className="text-rose-200">{discardUids.length}</strong> / 最多 {me.excessHandCount} 张）
                    </span>
                  ) : (
                    <span>
                      <strong>手牌超出上限（{me.hand.length}/{me.maxHandSize}，多出 {me.excessHandCount} 张）：</strong>
                      回合中可自由保留/使用，结束回合将自动弃置最早手牌，也可现在自选弃置。
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {discardMode ? (
                    <>
                      <button
                        type="button"
                        disabled={discardUids.length === 0}
                        onClick={() => void handleConfirmDiscard()}
                        className="rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-black text-white shadow hover:bg-rose-400 disabled:opacity-40"
                      >
                        确认弃置（{discardUids.length}）
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDiscardMode(false);
                          setDiscardUids([]);
                        }}
                        className="rounded-lg border border-white/20 px-2.5 py-1 text-[11px] font-bold text-stone-200 hover:bg-white/10"
                      >
                        取消
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        cancelAllTargeting();
                        setDiscardMode(true);
                        setDiscardUids([]);
                      }}
                      className="rounded-lg border border-amber-300/60 bg-amber-500/20 px-2.5 py-1 text-[11px] font-black text-amber-100 transition hover:bg-amber-500/35"
                    >
                      🗑️ 自选弃置多余手牌
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex min-w-0 flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between lg:gap-3">
              {/* DESKTOP Secret Identity Mini Card (Forged-Iron Medallion, >= lg only; mobile uses collapsible capsule above) */}
              {me && myRole && (
                <div className="hidden w-full shrink-0 rounded-2xl border border-[#b8925e]/40 bg-[#0c131d]/85 p-3 shadow-inner lg:block lg:w-56 xl:w-72">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-md px-2 py-0.5 text-xs font-black text-white"
                        style={{ backgroundColor: showRoleCard ? myRole.badgeColor : undefined }}
                      >
                        {showRoleCard ? myRole.name : '已隐藏身份'}
                      </span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-200/90">
                        {showRoleCard ? myRole.archetypeLabel : '***'}
                      </span>
                    </div>
                    <button
                      onClick={() => setShowRoleCard((v) => !v)}
                      className="text-[11px] text-stone-400 hover:text-amber-300"
                    >
                      {showRoleCard ? '遮挡防窥' : '查看底牌'}
                    </button>
                  </div>
                  {myPublic && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-black/35 px-2.5 py-1.5">
                      <HealthHearts
                        hp={myPublic.hp}
                        maxHp={myPublic.maxHp}
                        health={myPublic.health}
                        size="xs"
                        showNumeric
                      />
                      <span
                        className="inline-flex items-center gap-1 rounded-full border border-amber-300/65 bg-amber-500/20 px-2 py-[1px] font-mono text-[11px] font-black text-yellow-200"
                        title={`当前拥有 ${myPublic.gold} 颗金元宝`}
                      >
                        <GoldIngotIcon className="h-3.5 w-3.5" />
                        {myPublic.gold} 元宝
                      </span>
                    </div>
                  )}
                  {showRoleCard && (
                    <div className="mt-1.5 space-y-1 text-[11px] text-stone-300">
                      <div>
                        <span className="text-amber-300">秘密任务：</span>
                        {formatRoleQuestDesc(me.roleId, view.config.goalTileIndex)} ({me.questProgress}/{me.questTarget})
                        {me.questCompleted && <span className="ml-1 text-emerald-400">✔ 已完成</span>}
                      </div>
                      <div className="text-[10px] text-stone-400">
                        {myRole.dayPassiveDesc}
                      </div>
                      <div className="truncate text-amber-200">
                        {myPublic?.hasSummitMark ? '◆ 已获登顶印记' : `◇ 印记碎片 ${me.markFragments}/2`}
                        {me.nightArmorReady && ' · 夜袭减伤可用'}
                        {isMyDayTurn && ` · 剩余出牌 ${2 - me.cardsPlayedThisTurn}`}
                      </div>
                      {(me.elderThunderCooldown > 0 ||
                        me.rangerNightSkillCooldown > 0 ||
                        me.dicePenalty > 0 ||
                        me.isChatMuted) && (
                        <div className="flex flex-wrap gap-1 pt-0.5 text-[10px]">
                          {me.elderThunderCooldown > 0 && (
                            <span className="rounded border border-amber-400/45 bg-amber-500/15 px-1.5 py-[0.5px] font-bold text-amber-200">
                              ⚡ 天雷冷却 {me.elderThunderCooldown} 夜
                            </span>
                          )}
                          {me.rangerNightSkillCooldown > 0 && (
                            <span className="rounded border border-emerald-400/45 bg-emerald-500/15 px-1.5 py-[0.5px] font-bold text-emerald-200">
                              💨 潜行/换位冷却 {me.rangerNightSkillCooldown} 夜
                            </span>
                          )}
                          {me.dicePenalty > 0 && (
                            <span className="rounded border border-violet-400/50 bg-violet-500/20 px-1.5 py-[0.5px] font-bold text-violet-200">
                              👻 鬼火减益 · 下次掷骰 -{me.dicePenalty}
                            </span>
                          )}
                          {me.isChatMuted && (
                            <span className="rounded border border-fuchsia-400/50 bg-fuchsia-500/20 px-1.5 py-[0.5px] font-bold text-fuchsia-200">
                              🔇 本轮鬼火封口禁言
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Fanned 3D Category-Themed Mixed Hand Cards (shared single ref across mobile & desktop) */}
              <div ref={handDockRef} className="hand-fan-container min-w-0 flex-1 overflow-x-auto">
                <div className="mx-auto flex w-fit min-w-full items-end justify-center gap-2 px-2 pb-1 pt-1.5 lg:gap-2.5 lg:px-3 lg:pb-1.5 lg:pt-3.5">
                  {me && me.hand.length === 0 && (
                    <div className="w-full py-6 text-center text-xs text-stone-400">当前手牌为空</div>
                  )}
                  {me?.hand.map((card, idx) => {
                    const isSelected = !discardMode && selectedCardUid === card.uid;
                    const isDragging = !discardMode && dragState?.card.uid === card.uid;
                    const isMarkedForDiscard = discardMode && discardUids.includes(card.uid);
                    const mid = (me.hand.length - 1) / 2;
                    const fanDeg = Math.max(-3.5, Math.min(3.5, (idx - mid) * 1.15));
                    const archY = Math.round(Math.abs(idx - mid) * 1.6);
                    const disabled = discardMode ? false : !canPlayCards;
                    return (
                      <HandCard
                        key={card.uid}
                        card={card}
                        disabled={disabled}
                        isSelected={isSelected}
                        isDragging={isDragging}
                        isMarkedForDiscard={isMarkedForDiscard}
                        fanDeg={fanDeg}
                        archY={archY}
                        onClick={handleCardClick}
                        onPointerDown={handleCardPointerDown}
                      />
                    );
                  })}
                </div>
              </div>

              {/* MOBILE 2x2 Touch-Friendly Primary Action Buttons (< lg, all >= 44px height) */}
              <div className="grid shrink-0 grid-cols-2 gap-1.5 lg:hidden">
                <button
                  type="button"
                  disabled={!isMyDayTurn || me?.dayHasActedPrimary || myPublic?.isRooted}
                  onClick={() => sendAction({ type: 'DAY_ROLL_D20' })}
                  className={`btn-tactile btn-tactile-cyan flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-black disabled:opacity-35 ${
                    isMyDayTurn && !me?.dayHasActedPrimary && !myPublic?.isRooted
                      ? 'ring-2 ring-amber-300 ring-offset-1 ring-offset-stone-950'
                      : ''
                  }`}
                >
                  <Dice5 className="h-4 w-4 shrink-0" />
                  <span>
                    {isMyDayTurn && !me?.dayHasActedPrimary ? '① ' : ''}
                    {myPublic?.isCursedDice ? '掷0/1/2异骰' : '掷 D20 跑图'}
                  </span>
                  {me && me.dicePenalty > 0 && (
                    <span className="rounded bg-violet-950/85 px-1 font-mono text-[10px] text-violet-200">
                      -{me.dicePenalty}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!isMyDayTurn || me?.dayHasActedPrimary}
                  onClick={() => sendAction({ type: 'DAY_DRAW_AND_PASS' })}
                  className="btn-tactile btn-tactile-amber flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-black disabled:opacity-35"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" /> 摸 2 牌
                </button>
                <button
                  type="button"
                  disabled={!canAffordDare}
                  onClick={() => setSelectingGoldDare(!selectingGoldDare)}
                  className={`btn-tactile flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-black disabled:opacity-45 ${
                    selectingGoldDare
                      ? 'btn-tactile-rose'
                      : canAffordDare
                        ? 'btn-tactile-amber ring-2 ring-yellow-300/90'
                        : 'btn-tactile-amber'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5 shrink-0" />
                  <span>{me?.daredThisTurn ? '已大冒险' : '大冒险'}</span>
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-200/40 bg-black/35 px-1.5 py-[0.5px] font-mono text-[10px] font-black text-yellow-200">
                    {me?.daredThisTurn ? '1/1' : `${myPublic?.gold ?? 0}/${dareCost}`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!isMyDayTurn}
                  onClick={() => sendAction({ type: 'END_DAY_TURN' })}
                  className={`btn-tactile flex min-h-[44px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-black disabled:opacity-35 ${
                    shouldHighlightEndTurn
                      ? 'btn-tactile-emerald ring-2 ring-emerald-200'
                      : 'btn-tactile-slate'
                  }`}
                >
                  <SkipForward className="h-3.5 w-3.5 shrink-0" />
                  <span>{isMyDayTurn && me?.dayHasActedPrimary ? '② 结束回合' : '结束回合'}</span>
                </button>
              </div>

              {/* DESKTOP 2-Step Guided Physical 2.5D Action Controls (>= lg) */}
              <div className="hidden shrink-0 flex-col items-stretch gap-2 lg:flex">
                <div className="flex gap-2">
                  <button
                    disabled={!isMyDayTurn || me?.dayHasActedPrimary || myPublic?.isRooted}
                    onClick={() => sendAction({ type: 'DAY_ROLL_D20' })}
                    className={`btn-tactile btn-tactile-cyan flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black disabled:opacity-35 ${
                      isMyDayTurn && !me?.dayHasActedPrimary && !myPublic?.isRooted
                        ? 'ring-2 ring-amber-300 ring-offset-2 ring-offset-stone-950'
                        : ''
                    }`}
                  >
                    <Dice5 className="h-4 w-4" />
                    {isMyDayTurn && !me?.dayHasActedPrimary ? '① ' : ''}
                    {myPublic?.isCursedDice ? '掷 0/1/2 异种骰' : '掷 D20 跑图'}
                    {me && me.dicePenalty > 0 && (
                      <span className="rounded bg-violet-950/85 px-1 py-[0.5px] font-mono text-[10px] text-violet-200">
                        -{me.dicePenalty}
                      </span>
                    )}
                  </button>
                  <button
                    disabled={!isMyDayTurn || me?.dayHasActedPrimary}
                    onClick={() => sendAction({ type: 'DAY_DRAW_AND_PASS' })}
                    className="btn-tactile btn-tactile-amber flex items-center justify-center gap-1 rounded-xl px-3 py-2.5 text-xs font-black disabled:opacity-35"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> 摸 2 牌
                  </button>
                </div>

                <div className="text-center text-[10px] text-amber-200/70">
                  D20 刻度：1摔倒 · 2~19走2~6格 · 20暴击连打
                </div>

                <div className="flex gap-2">
                  <button
                    disabled={!canAffordDare}
                    onClick={() => setSelectingGoldDare(!selectingGoldDare)}
                    title={
                      me?.daredThisTurn
                        ? '每回合最多发动 1 次大冒险（本回合已使用）'
                        : `消耗 ${dareCost} 颗金元宝发动大冒险（你当前拥有 ${myPublic?.gold ?? 0} 颗元宝）`
                    }
                    className={`btn-tactile flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black disabled:opacity-45 ${
                      selectingGoldDare
                        ? 'btn-tactile-rose'
                        : canAffordDare
                          ? 'btn-tactile-amber ring-2 ring-yellow-300/90'
                          : 'btn-tactile-amber'
                    }`}
                  >
                    <Flame className="h-3.5 w-3.5 shrink-0" />
                    <span>{me?.daredThisTurn ? '已大冒险' : '大冒险'}</span>
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-200/40 bg-black/35 px-1.5 py-[1px] font-mono text-[10px] font-black text-yellow-200">
                      {me?.daredThisTurn ? (
                        '1/1'
                      ) : (
                        <>
                          <GoldIngotIcon className="h-3 w-3" />
                          {myPublic?.gold ?? 0}/{dareCost}
                        </>
                      )}
                    </span>
                  </button>
                  <button
                    disabled={!isMyDayTurn}
                    onClick={() => sendAction({ type: 'END_DAY_TURN' })}
                    className={`btn-tactile flex items-center justify-center gap-1 rounded-xl px-3.5 py-2 text-xs font-black disabled:opacity-35 ${
                      shouldHighlightEndTurn
                        ? 'btn-tactile-emerald ring-2 ring-emerald-200'
                        : 'btn-tactile-slate'
                    }`}
                  >
                    <SkipForward className="h-3.5 w-3.5" /> {isMyDayTurn && me?.dayHasActedPrimary ? '② 结束回合' : '结束回合'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </footer>

      {/* Live Global Card Action Broadcast Spotlight (visible to all players & spectators) */}
      <CardActionShowcase
        view={view}
        activeFx={activeFx}
        previousFx={previousFx}
        now={now}
        hasTopSubBanner={Boolean(
          (myPublic && !myPublic.isAlive && me?.deathSummary) ||
            (me?.peekedForecast && me.peekedForecast.length > 0) ||
            me?.peekedNextTimeOfDay ||
            me?.activePartyPrompt,
        )}
        onDismiss={() => {
          activeFxRef.current = null;
          setActiveFx(null);
          setPreviousFx(null);
        }}
      />

      {/* Full-viewport Card Drag Ghost & Curved Aiming Arrow */}
      {dragState && (
        <CardDragGhost
          drag={dragState}
          hoveredTarget={hoveredTargetPlayer}
          hoveredRank={hoveredTargetRank}
        />
      )}

      {/* Personal Taboo Keyword Info Popover */}
      {showTabooPopover && (
        <div
          className="fixed inset-0 z-[55] flex items-start justify-end bg-black/35 p-3 pt-14 lg:pt-16"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowTabooPopover(false);
          }}
        >
          <div
            role="dialog"
            aria-label="全局隐藏禁词说明"
            className="wood-panel w-full max-w-xs rounded-2xl border border-red-400/55 p-3.5 text-xs text-stone-200 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-black text-red-300">
                🚨 全局隐藏禁词（共 {view.activeTabooKeywordCount} 个）
              </span>
              <button
                type="button"
                aria-label="关闭禁词说明"
                onClick={() => setShowTabooPopover(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {!view.isSpectator && me?.myTabooKeyword && (
              <div className="mt-2.5 rounded-xl border border-amber-400/40 bg-amber-950/35 px-3 py-2">
                <div className="text-[10px] font-bold text-amber-300">🔒 我暗设的禁词（仅自己可见）</div>
                <div className="mt-0.5 text-sm font-black text-amber-100">「{me.myTabooKeyword}」</div>
              </div>
            )}
            <p className="mt-2 leading-relaxed text-[11px] text-stone-300">
              本局每位玩家（含 AI）暗设的 ≥3 字关键词均已加入全局雷区，其他人的禁词全程保密。聊天框触发任意禁词立刻拉响红警报并罚喝百加得冰锐（HP -1 + 下轮微醺），场上魔王自动回血摸牌！
            </p>
          </div>
        </div>
      )}

      {/* Opening Taboo Keyword Setup / Bribe & Pact Window / Finale Arena / Interrupts / Night Modal / Game Over */}
      <TabooSetupModal view={view} />
      <BribePactModal view={view} />
      <FinaleArenaModal view={view} />
      <InterruptModals view={view} activeFx={activeFx} />
    </div>
  );
}
