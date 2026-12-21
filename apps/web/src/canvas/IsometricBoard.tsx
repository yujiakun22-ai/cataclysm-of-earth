import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Box,
  Camera,
  CloudLightning,
  CloudRain,
  Compass,
  Crosshair,
  Eye,
  Layers,
  Mountain,
  RotateCcw,
  RotateCw,
  Snowflake,
  Wind,
  X,
} from 'lucide-react';
import { SUMMIT_TILE_INDEX, type BoardTile, type ClientGameView, type PlayerPublicView } from '@cataclysm/shared';
import type { ActiveActionFx } from '../components/cardActionMeta';
import { BOARD_PALETTE, SPIRE_TIERS, tileWorldPose } from './themes';
import { ThreeLegoBoard, type BoardPickerHandle, type CameraPreset } from './ThreeLegoBoard';
import { LiteBoard25D } from './LiteBoard25D';
import {
  AUTO_SEASON_SECONDS,
  SEASON_ORDER,
  SEASON_SPECS,
  resolveSeasonForGameTime,
  type ClimateMode,
  type SeasonId,
} from './climateSystem';

export type { BoardPickHit, BoardPickerHandle } from './ThreeLegoBoard';

export interface IsometricBoardProps {
  view: ClientGameView;
  operatingPlayerId?: string | null;
  canPickPlayer?: boolean;
  isDraggingCard?: boolean;
  hoveredTargetId?: string | null;
  activeFx?: ActiveActionFx | null;
  paused?: boolean;
  onPickPlayer?: (p: PlayerPublicView) => void;
}

type BoardRenderMode = '3d' | '2.5d';
const MODE_KEY = 'cataclysm_board_render_mode';
const FOLLOW_KEY = 'cataclysm_board_auto_follow';
const CLIMATE_KEY = 'cataclysm_board_climate_mode';

function detectMobileOrCoarseViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const isNarrow = window.innerWidth < 768;
  let isCoarse = false;
  try {
    isCoarse = window.matchMedia('(pointer: coarse)').matches;
  } catch {
    isCoarse = false;
  }
  return isNarrow || isCoarse;
}

function useIsTouchOrMobile(): boolean {
  const [isTouchOrMobile, setIsTouchOrMobile] = useState<boolean>(() => detectMobileOrCoarseViewport());
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => setIsTouchOrMobile(detectMobileOrCoarseViewport());
    const mqNarrow = window.matchMedia?.('(max-width: 767px)');
    const mqCoarse = window.matchMedia?.('(pointer: coarse)');
    mqNarrow?.addEventListener?.('change', update);
    mqCoarse?.addEventListener?.('change', update);
    window.addEventListener('resize', update, { passive: true });
    return () => {
      mqNarrow?.removeEventListener?.('change', update);
      mqCoarse?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return isTouchOrMobile;
}

function loadClimateMode(): ClimateMode {
  try {
    const saved = localStorage.getItem(CLIMATE_KEY);
    if (saved === 'auto' || saved === 'spring' || saved === 'summer' || saved === 'autumn' || saved === 'winter') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function SeasonGlyph({ season, className = 'h-3 w-3' }: { season: SeasonId; className?: string }) {
  if (season === 'spring') return <CloudRain className={className} />;
  if (season === 'summer') return <CloudLightning className={className} />;
  if (season === 'autumn') return <Wind className={className} />;
  return <Snowflake className={className} />;
}

/**
 * Loads explicit user mode preference from localStorage.
 * When NO explicit preference exists, mobile/coarse-pointer devices default to '2.5d'
 * (preserving 1-click switch to '3d'), while desktop devices default to '3d'.
 */
function loadBoardMode(): BoardRenderMode {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === '2.5d' || saved === '3d') return saved;
  } catch {
    // ignore storage errors
  }
  return detectMobileOrCoarseViewport() ? '2.5d' : '3d';
}

function loadAutoFollow(): boolean {
  try {
    const saved = localStorage.getItem(FOLLOW_KEY);
    if (saved === '0') return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

export const IsometricBoard = forwardRef<BoardPickerHandle, IsometricBoardProps>(function IsometricBoard(
  {
    view,
    operatingPlayerId = null,
    canPickPlayer = false,
    isDraggingCard = false,
    hoveredTargetId = null,
    activeFx = null,
    paused = false,
    onPickPlayer,
  },
  ref,
) {
  const innerRef = useRef<BoardPickerHandle | null>(null);
  const [renderMode, setRenderMode] = useState<BoardRenderMode>(() => loadBoardMode());
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const isTouchOrMobile = useIsTouchOrMobile();

  useImperativeHandle(ref, () => ({
    pickPlayerAtClientPoint: (clientX: number, clientY: number) =>
      innerRef.current?.pickPlayerAtClientPoint(clientX, clientY) ?? null,
  }));

  const [autoFollow, setAutoFollow] = useState<boolean>(() => loadAutoFollow());
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('hero');
  const [presetSignal, setPresetSignal] = useState(0);
  const [rotateSignal, setRotateSignal] = useState(0);
  const [hoveredTile, setHoveredTile] = useState<BoardTile | null>(null);
  const [pinnedTile, setPinnedTile] = useState<BoardTile | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [focusMeSignal, setFocusMeSignal] = useState(0);
  const [climateMode, setClimateMode] = useState<ClimateMode>(() => loadClimateMode());
  const [climateMenuOpen, setClimateMenuOpen] = useState(false);
  const [mobileCamOpen, setMobileCamOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Live match clock powering automatic seasonal & climatic evolution over game time
  useEffect(() => {
    setElapsedSec(0);
  }, [view.roomCode]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-fade session fallback notice after 9 seconds so it stays unobtrusive
  useEffect(() => {
    if (!fallbackNotice) return;
    const t = window.setTimeout(() => setFallbackNotice(null), 9000);
    return () => window.clearTimeout(t);
  }, [fallbackNotice]);

  // Close mobile camera drawer when switching away from 3D or starting card targeting
  useEffect(() => {
    if (renderMode !== '3d' || canPickPlayer || isDraggingCard) {
      setMobileCamOpen(false);
    }
  }, [renderMode, canPickPlayer, isDraggingCard]);

  const selectClimateMode = (next: ClimateMode) => {
    setClimateMode(next);
    setClimateMenuOpen(false);
    try {
      localStorage.setItem(CLIMATE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const { season: activeSeason, spec: seasonSpec, progressInSeason } = resolveSeasonForGameTime(
    climateMode,
    view.round,
    elapsedSec,
  );
  const nextSeasonId = SEASON_ORDER[(SEASON_ORDER.indexOf(activeSeason) + 1) % SEASON_ORDER.length];
  const secsToNextSeason = Math.max(1, Math.ceil((1 - progressInSeason) * AUTO_SEASON_SECONDS));

  const canFocusMe = Boolean(
    view.me && view.players.some((p) => p.id === view.me?.playerId && p.isAlive),
  );

  const pin = useCallback((tile: BoardTile) => {
    setPinnedTile((prev) => (prev?.index === tile.index ? null : tile));
  }, []);

  const clearBoardPopovers = useCallback(() => {
    setPinnedTile(null);
    setClimateMenuOpen(false);
    setMobileCamOpen(false);
  }, []);

  /** Explicit user toggle — persists preference into localStorage. */
  const switchMode = (next: BoardRenderMode) => {
    setRenderMode(next);
    setFallbackNotice(null);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  /**
   * Automatic WebGL fallback — downgrades to 2.5D for the CURRENT SESSION ONLY!
   * NEVER writes '2.5d' to localStorage so transient StrictMode/GPU glitches cannot lock users out of 3D.
   */
  const handleAutoFallback25D = useCallback(() => {
    setRenderMode('2.5d');
    setFallbackNotice('WebGL 暂不可用，本次会话已切换至 2.5D 画卷');
  }, []);

  const toggleAutoFollow = () => {
    setAutoFollow((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(FOLLOW_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const togglePreset = () => {
    setCameraPreset((prev) => (prev === 'hero' ? 'top' : 'hero'));
    setPresetSignal((n) => n + 1);
  };

  const handleReset = () => {
    setCameraPreset('hero');
    setResetSignal((n) => n + 1);
  };

  const handleFocusMe = () => {
    setCameraPreset('hero');
    setFocusMeSignal((n) => n + 1);
  };

  const info = hoveredTile ?? pinnedTile;
  const infoTier = info ? SPIRE_TIERS[tileWorldPose(info.index).tierIndex] : null;
  const goalIdx = view.config.goalTileIndex ?? SUMMIT_TILE_INDEX;
  const goalSteps = Math.max(1, goalIdx + 1);
  const isShortMap = goalIdx < SUMMIT_TILE_INDEX;
  const goalTier = SPIRE_TIERS[tileWorldPose(goalIdx).tierIndex];
  const activeGaugeBands = SPIRE_TIERS.map((tier) => {
    const start = tier.stepRange[0];
    const end = Math.min(tier.stepRange[1], goalSteps);
    const span = Math.max(0, end - start + 1);
    return { tier, start, end, span };
  }).filter((b) => b.span > 0);
  const aliveClimbers = view.players.filter((p) => p.isAlive);
  const myPlayerId = view.me?.playerId ?? null;
  const leaderPos = aliveClimbers.reduce((best, p) => Math.max(best, Math.min(goalIdx, p.position)), 0);
  const leaderTier = SPIRE_TIERS[tileWorldPose(leaderPos).tierIndex];

  return (
    <div className="board-shell relative z-0 isolate h-full w-full overflow-hidden rounded-2xl border shadow-2xl">
      {renderMode === '3d' ? (
        <ThreeLegoBoard
          ref={innerRef}
          view={view}
          seasonSpec={seasonSpec}
          operatingPlayerId={operatingPlayerId}
          canPickPlayer={canPickPlayer}
          isDraggingCard={isDraggingCard}
          hoveredTargetId={hoveredTargetId}
          activeFx={activeFx}
          paused={paused}
          onPickPlayer={onPickPlayer}
          onHoverTile={setHoveredTile}
          onPinTile={pin}
          onClearSelection={clearBoardPopovers}
          onFallback25D={handleAutoFallback25D}
          autoFollow={autoFollow}
          cameraPreset={cameraPreset}
          presetSignal={presetSignal}
          rotateSignal={rotateSignal}
          resetSignal={resetSignal}
          focusMeSignal={focusMeSignal}
        />
      ) : (
        <LiteBoard25D
          ref={innerRef}
          view={view}
          seasonSpec={seasonSpec}
          operatingPlayerId={operatingPlayerId}
          canPickPlayer={canPickPlayer}
          isDraggingCard={isDraggingCard}
          hoveredTargetId={hoveredTargetId}
          activeFx={activeFx}
          onPickPlayer={onPickPlayer}
          onHoverTile={setHoveredTile}
          onPinTile={pin}
          onClearSelection={clearBoardPopovers}
        />
      )}

      {/* Top-Left Forged-Iron Mountain Emblem + Interactive Dynamic Season & Climate Badge */}
      <div className="absolute left-2.5 top-2.5 z-20 flex max-w-[calc(100%-86px)] flex-wrap items-start gap-1.5 sm:left-3 sm:top-3 sm:max-w-[52%] sm:gap-2">
        <div
          className="iron-crest pointer-events-none rounded-xl px-2.5 py-1.5 shadow-xl backdrop-blur-md sm:px-3.5 sm:py-2"
          style={{ boxShadow: `0 10px 26px rgba(0,0,0,0.62), 0 0 18px ${seasonSpec.hudGlowHex}` }}
        >
          <div className="flex items-center gap-1 text-[9px] font-bold tracking-[0.28em] text-[#d8b47c] sm:gap-1.5 sm:text-[10px] sm:tracking-[0.34em]">
            <SeasonGlyph season={activeSeason} className="h-3 w-3" />
            <span>{BOARD_PALETTE.subtitle}</span>
          </div>
          <div className="mt-0.5 flex items-baseline gap-1.5 sm:gap-2">
            <span className="text-xs font-black tracking-[0.12em] text-slate-100 drop-shadow sm:text-base sm:tracking-[0.14em]">
              {BOARD_PALETTE.name}
            </span>
            <span className="hidden rounded border border-sky-200/20 bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-sky-200/90 sm:inline">
              {leaderTier.name}
            </span>
          </div>
        </div>

        {/* Interactive Season & Weather Switcher Pill */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setClimateMenuOpen((v) => !v);
              setMobileCamOpen(false);
            }}
            title={`${seasonSpec.lore}（点击查看或切换季节气候）`}
            className={`flex flex-col items-start rounded-xl border px-2 py-1 text-left shadow-lg backdrop-blur-md transition hover:brightness-115 sm:px-2.5 sm:py-1.5 ${seasonSpec.badgeBgClass} ${seasonSpec.badgeBorderClass} ${seasonSpec.badgeTextClass}`}
          >
            <div className="flex items-center gap-1 text-[10.5px] font-black sm:gap-1.5 sm:text-[11px]">
              <SeasonGlyph season={activeSeason} className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span className="whitespace-nowrap">{seasonSpec.badgeText}</span>
              <span className="hidden rounded bg-black/35 px-1 py-[0.5px] text-[9px] font-bold opacity-85 sm:inline">
                {climateMode === 'auto' ? '随时间演进' : '已锁定'}
              </span>
            </div>
            <div className="mt-1 flex w-full items-center gap-1.5">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-black/45">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${climateMode === 'auto' ? Math.max(8, Math.round(progressInSeason * 100)) : 100}%`,
                    backgroundColor: seasonSpec.accentHex,
                  }}
                />
              </div>
              {climateMode === 'auto' && (
                <span className="hidden font-mono text-[9px] opacity-80 sm:inline">
                  →{SEASON_SPECS[nextSeasonId].name} {secsToNextSeason}s
                </span>
              )}
            </div>
          </button>

          {climateMenuOpen && (
            <div className="ornate-panel absolute left-0 top-full z-30 mt-1.5 w-56 max-w-[calc(100vw-32px)] rounded-xl p-2.5 text-xs shadow-2xl backdrop-blur-md sm:w-60">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-black text-[#efd8b0]">
                <span>创界山四季气候</span>
                <button
                  type="button"
                  onClick={() => selectClimateMode('auto')}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                    climateMode === 'auto'
                      ? 'bg-sky-400/25 text-sky-200 ring-1 ring-sky-300/60'
                      : 'bg-white/5 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  自动流转
                </button>
              </div>
              <p className="mb-2 text-[10px] leading-relaxed text-slate-300">{seasonSpec.lore}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {SEASON_ORDER.map((sid) => {
                  const sp = SEASON_SPECS[sid];
                  const active = activeSeason === sid;
                  return (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => selectClimateMode(sid)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                        active
                          ? `${sp.badgeBgClass} ${sp.badgeBorderClass} ${sp.badgeTextClass} ring-1 ring-white/40`
                          : 'border-white/10 bg-black/35 text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <SeasonGlyph season={sid} className="h-3.5 w-3.5 shrink-0" />
                      <span>{sp.name}·{sp.weatherLabel.slice(0, 2)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Top-Right Controls: Full 3D camera bar on >=sm; clean single 3D/2.5D pill on <sm (zero overlap!) */}
      <div className="absolute right-2.5 top-2.5 z-20 flex items-center justify-end gap-1.5 sm:right-3 sm:top-3 sm:max-w-[52%] sm:flex-wrap">
        {renderMode === '3d' && (
          <div className="hidden flex-wrap items-center justify-end gap-1.5 sm:flex">
            {canFocusMe && (
              <button
                type="button"
                onClick={handleFocusMe}
                title="平滑拉近并转向自己的棋子"
                className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-sky-300/45 bg-[#122030]/88 px-2 py-1 text-[11px] font-black text-sky-100 shadow backdrop-blur transition hover:border-sky-200 hover:bg-[#193047]"
              >
                <Crosshair className="h-3 w-3 text-sky-300" />
                <span>定位我</span>
              </button>
            )}
            <button
              type="button"
              aria-pressed={autoFollow}
              onClick={toggleAutoFollow}
              title={
                autoFollow
                  ? '自动缓转跟拍已开启：轮换回合时自动转向当前行动者（拖拽可随时接管）'
                  : '自动缓转跟拍已关闭：点击开启'
              }
              className={`flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-bold shadow backdrop-blur transition ${
                autoFollow
                  ? 'border-emerald-400/45 bg-[#112421]/88 text-emerald-100 hover:bg-[#18342f]'
                  : 'border-slate-500/40 bg-[#141c27]/85 text-slate-300 hover:border-slate-300 hover:text-white'
              }`}
            >
              <Compass className={`h-3 w-3 ${autoFollow ? 'text-emerald-300' : 'text-slate-400'}`} />
              <span>{autoFollow ? '跟拍开' : '跟拍关'}</span>
            </button>

            <button
              type="button"
              onClick={togglePreset}
              title={
                cameraPreset === 'hero'
                  ? `切换至高空俯瞰，一屏全览 ${goalSteps} 格山脉`
                  : '切回低仰角史诗攀登视角'
              }
              className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#b8925e]/45 bg-[#141c27]/88 px-2 py-1 text-[11px] font-bold text-[#ead2a8] shadow backdrop-blur transition hover:border-[#d8b47c] hover:bg-[#1e2938]"
            >
              {cameraPreset === 'hero' ? (
                <>
                  <Eye className="h-3 w-3 text-[#d8b47c]" />
                  <span>俯瞰</span>
                </>
              ) : (
                <>
                  <Mountain className="h-3 w-3 text-sky-200" />
                  <span>攀登视角</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setRotateSignal((n) => n + 1)}
              title="顺时针平滑旋转 90° 查看侧面/背面格位"
              aria-label="旋转视角 90 度"
              className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#b8925e]/35 bg-[#141c27]/85 px-2 py-1 text-[11px] font-bold text-slate-200 shadow backdrop-blur transition hover:border-[#d8b47c] hover:text-white"
            >
              <RotateCw className="h-3 w-3" />
              <span className="hidden md:inline">转90°</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              title="复位正面攀登全景视角"
              aria-label="复位视角"
              className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#b8925e]/35 bg-[#141c27]/85 px-2 py-1 text-[11px] font-bold text-slate-200 shadow backdrop-blur transition hover:border-[#d8b47c] hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden md:inline">复位</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => switchMode(renderMode === '3d' ? '2.5d' : '3d')}
          title="切换 3D 凛冬铁峰 / 2.5D 轻享展开视图"
          aria-label={renderMode === '3d' ? '切换至 2.5D 画卷' : '切换至 3D 沙盘'}
          className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#b8925e]/55 bg-[#141c27]/90 px-2.5 py-1 text-[11px] font-black text-[#efd8b0] shadow backdrop-blur transition hover:border-[#e6c896] hover:bg-[#1e2a39]"
        >
          {renderMode === '3d' ? (
            <>
              <Box className="h-3.5 w-3.5 text-sky-300" /> 3D
            </>
          ) : (
            <>
              <Layers className="h-3.5 w-3.5 text-emerald-300" /> 2.5D
            </>
          )}
        </button>
      </div>

      {/* Mobile (<sm) Floating Bottom-Right 3D Camera Control Pill (never collides with top-left season capsule!) */}
      {renderMode === '3d' && !canPickPlayer && !isDraggingCard && (
        <div className="absolute bottom-9 right-2.5 z-20 flex flex-col items-end gap-1.5 sm:hidden">
          {mobileCamOpen && (
            <div className="ornate-panel flex flex-col gap-1.5 rounded-xl p-2 shadow-2xl backdrop-blur-md">
              {canFocusMe && (
                <button
                  type="button"
                  onClick={() => {
                    handleFocusMe();
                    setMobileCamOpen(false);
                  }}
                  className="flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300/45 bg-[#122030]/92 px-3 py-1.5 text-xs font-black text-sky-100"
                >
                  <Crosshair className="h-3.5 w-3.5 text-sky-300" />
                  <span>定位我</span>
                </button>
              )}
              <button
                type="button"
                aria-pressed={autoFollow}
                onClick={toggleAutoFollow}
                className={`flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-bold ${
                  autoFollow
                    ? 'border-emerald-400/45 bg-[#112421]/92 text-emerald-100'
                    : 'border-slate-500/40 bg-[#141c27]/90 text-slate-300'
                }`}
              >
                <Compass className={`h-3.5 w-3.5 ${autoFollow ? 'text-emerald-300' : 'text-slate-400'}`} />
                <span>{autoFollow ? '跟拍开' : '跟拍关'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  togglePreset();
                  setMobileCamOpen(false);
                }}
                className="flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#b8925e]/45 bg-[#141c27]/92 px-3 py-1.5 text-xs font-bold text-[#ead2a8]"
              >
                {cameraPreset === 'hero' ? (
                  <>
                    <Eye className="h-3.5 w-3.5 text-[#d8b47c]" />
                    <span>高空俯瞰</span>
                  </>
                ) : (
                  <>
                    <Mountain className="h-3.5 w-3.5 text-sky-200" />
                    <span>攀登视角</span>
                  </>
                )}
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotateSignal((n) => n + 1)}
                  aria-label="旋转视角 90 度"
                  className="flex min-h-[36px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[#b8925e]/35 bg-[#141c27]/90 px-2.5 py-1.5 text-xs font-bold text-slate-200"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleReset();
                    setMobileCamOpen(false);
                  }}
                  aria-label="复位视角"
                  className="flex min-h-[36px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[#b8925e]/35 bg-[#141c27]/90 px-2.5 py-1.5 text-xs font-bold text-slate-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>复位</span>
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            aria-expanded={mobileCamOpen}
            aria-label="展开或收起 3D 视角控制"
            onClick={() => {
              setMobileCamOpen((v) => !v);
              setClimateMenuOpen(false);
            }}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-black shadow-xl backdrop-blur-md transition ${
              mobileCamOpen
                ? 'border-amber-300/75 bg-[#261c10]/95 text-amber-100'
                : 'border-[#b8925e]/60 bg-[#121c29]/92 text-[#efd8b0]'
            }`}
          >
            <Camera className="h-3.5 w-3.5 text-sky-300" />
            <span>视角</span>
          </button>
        </div>
      )}

      {/* Subtle Session-Only WebGL Auto-Fallback Notice */}
      {fallbackNotice && (
        <div className="ornate-panel absolute left-1/2 top-14 z-30 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 rounded-full border-amber-400/55 px-3 py-1 text-[11px] font-bold text-amber-100 shadow-xl backdrop-blur-md">
          <span className="truncate">{fallbackNotice}</span>
          <button
            type="button"
            onClick={() => {
              setFallbackNotice(null);
              setRenderMode('3d');
            }}
            className="shrink-0 rounded-full border border-sky-300/50 bg-sky-500/20 px-2 py-0.5 text-[10px] font-black text-sky-100 hover:bg-sky-500/35"
          >
            重试 3D
          </button>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => setFallbackNotice(null)}
            className="shrink-0 rounded-full p-0.5 text-slate-300 hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Right-Edge Forged-Iron Vertical Altitude Gauge strictly bound to goalIdx (1..goalSteps) */}
      <div
        className={`iron-crest pointer-events-none absolute right-3 top-1/2 z-10 hidden -translate-y-1/2 flex-col items-center gap-1.5 rounded-xl px-2 py-2.5 shadow-xl backdrop-blur-md transition-opacity duration-150 sm:flex ${
          canPickPlayer || isDraggingCard ? 'opacity-25' : 'opacity-95'
        }`}
        aria-label={`海拔进度标尺 1 至 ${goalSteps} 格`}
      >
        <div className="text-center leading-tight">
          <div className="text-[10px] font-black tracking-wider text-sky-100">
            {isShortMap ? '👑 终点' : '海拔'}
          </div>
          <div className="font-mono text-[9px] font-bold text-[#d8b47c]">1-{goalSteps}格</div>
        </div>

        <div className="relative h-44 w-2.5 overflow-visible rounded-full border border-[#b8925e]/50 bg-[#0b1018]/90 shadow-inner">
          <div className="flex h-full w-full flex-col-reverse overflow-hidden rounded-full opacity-90">
            {activeGaugeBands.map(({ tier, start, end, span }) => (
              <div
                key={tier.index}
                className="border-t border-black/35 first:border-t-0"
                style={{ flexGrow: span, backgroundColor: tier.gaugeHex }}
                title={`${tier.name}（${start}–${end}格）`}
              />
            ))}
          </div>

          {aliveClimbers.map((p) => {
            const clampedPos = Math.max(0, Math.min(goalIdx, p.position));
            const pct = Math.max(0, Math.min(100, (clampedPos / Math.max(1, goalIdx)) * 100));
            const isMe = p.id === myPlayerId;
            const isOp = p.id === operatingPlayerId;
            return (
              <span
                key={p.id}
                className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 rounded-full border transition-all duration-300 ${
                  isMe
                    ? 'z-20 h-3 w-3 border-white shadow-[0_0_8px_rgba(125,211,252,0.95)]'
                    : isOp
                      ? 'z-10 h-2.5 w-2.5 border-amber-200 shadow-[0_0_8px_rgba(250,204,21,0.9)]'
                      : 'h-2 w-2 border-black/75'
                }`}
                style={{
                  bottom: `${pct}%`,
                  backgroundColor: p.colorHex,
                }}
              />
            );
          })}
        </div>

        <div className="text-center leading-tight">
          <div className="font-mono text-[9px] font-black text-sky-200/95">
            ▲{leaderPos + 1}/{goalSteps}
          </div>
          <div className="max-w-[48px] truncate text-[8.5px] font-bold text-slate-300">
            {leaderTier.name}
          </div>
        </div>
      </div>

      {/* Tile Hover / Pin Info Card */}
      {info && (
        <div className="ornate-panel pointer-events-none absolute left-2.5 top-[64px] z-[21] max-w-[calc(100%-20px)] rounded-xl px-3 py-2 text-xs shadow-xl backdrop-blur sm:left-3 sm:top-[68px] sm:max-w-xs">
          <div className="flex flex-wrap items-center gap-1.5 font-black text-[#efd8b0]">
            <span>第 {info.stepNumber} 格</span>
            <span>·</span>
            <span>{info.index === goalIdx && isShortMap ? '本局终点冠座' : info.label}</span>
            {infoTier && (
              <span className="rounded border border-sky-200/20 bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-sky-100">
                {infoTier.name}
              </span>
            )}
          </div>
          {info.index > goalIdx ? (
            <p className="mt-1 font-semibold text-slate-400">
              🔒 短途教学未开放区域（本局终点为第 {goalSteps} 格，上方区域已封雾锁定）
            </p>
          ) : info.index === goalIdx && isShortMap ? (
            <p className="mt-1 font-semibold text-amber-200">
              👑 本局终局登顶格！率先踏入此处将跳过陷阱并直接开启创界山决赛！
            </p>
          ) : (
            <p className="mt-1 text-slate-200">{info.description}</p>
          )}
          {(() => {
            const tileDyn = view.tiles[info.index];
            const wallDur = tileDyn?.hasMazeWall ? Math.max(1, tileDyn.mazeWallDurability ?? 1) : 0;
            const isMazeSlot = info.type === 'maze_slot';
            if (tileDyn?.hasMazeWall) {
              if (wallDur >= 2) {
                return (
                  <p className="mt-1 font-semibold text-amber-300">
                    🛡️ 咽喉加固迷宫墙（耐久 ×{wallDur}）：需撞击 {wallDur} 次才可破除，每次停步并扣 -1 元宝过路费！
                  </p>
                );
              }
              return (
                <p className="mt-1 font-semibold text-orange-300">
                  {isMazeSlot
                    ? '🧱 咽喉迷宫高墙（剩余耐久 ×1，已受损）：再撞 1 次破除并停步，且扣 -1 元宝过路费！'
                    : `🧱 当前存在峭壁迷宫高墙（耐久 ×${wallDur}）：撞击 1 次破除并停步！`}
                </p>
              );
            }
            if (isMazeSlot && info.index <= goalIdx && !(info.index === goalIdx && isShortMap)) {
              return (
                <p className="mt-1 font-semibold text-emerald-300">
                  ✨ 空置咽喉位：落脚可免费获 1 张路障卡（满手转 +1 元宝）；在此筑墙将自动加固为 ×2 耐久！
                </p>
              );
            }
            return null;
          })()}
          {view.tiles[info.index]?.hasDarkRift && (
            <p className="mt-1 font-semibold text-fuchsia-300">
              {view.tiles[info.index]?.darkRiftOwnerId && view.tiles[info.index]?.darkRiftOwnerId === myPlayerId
                ? '🕳️ 你埋下的魔王暗黑裂隙（自身免疫且经过可获 +1 元宝）！'
                : '🕳️ 当前潜伏魔王暗黑裂隙！'}
            </p>
          )}
          {view.tiles[info.index]?.ghostPrankBy && (
            <p className="mt-1 font-semibold text-purple-300">
              👻 幽灵 {view.tiles[info.index].ghostPrankBy} 埋下的恶作剧鬼火！
            </p>
          )}
        </div>
      )}

      {/* Recent D20 Roll Floating Plaque (clears MobileFeedDrawer top-12 pill on <lg and altitude gauge on >=sm) */}
      {view.lastDiceRoll && Date.now() - view.lastDiceRoll.timestamp < 9000 && (
        <div className="ornate-panel pointer-events-none absolute right-2.5 top-[88px] z-20 rounded-xl border-sky-400/55 px-3 py-1.5 text-right shadow-xl backdrop-blur sm:right-16 lg:top-14 sm:px-3.5 sm:py-2">
          <div className="text-[10.5px] text-sky-200 sm:text-[11px]">
            🎲 {view.lastDiceRoll.playerName} 掷出{view.lastDiceRoll.isCursedDice ? '异种骰' : ' 20 面骰'}
          </div>
          <div className="flex items-baseline justify-end gap-2">
            <span className="text-xl font-black text-sky-200 sm:text-2xl">{view.lastDiceRoll.rawRoll}</span>
            <span className="text-[11px] font-semibold text-[#e8c688] sm:text-xs">
              {view.lastDiceRoll.isCrit
                ? '🔥 暴击连击 +6格'
                : view.lastDiceRoll.isFumble
                  ? '💥 大失败'
                  : `前进 ${view.lastDiceRoll.steps} 格`}
            </span>
          </div>
        </div>
      )}

      {/* Bottom Hint Bar (switches to touch-friendly copy on mobile/coarse pointers, zero 左键/右键/Esc!) */}
      <div
        className={`pointer-events-none absolute bottom-2 left-2.5 right-2.5 z-10 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-200/90 transition-opacity duration-150 sm:left-3 sm:right-auto sm:gap-2 sm:text-[11px] ${
          canPickPlayer || isDraggingCard ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span className="max-w-full truncate rounded-md border border-[#b8925e]/30 bg-[#0d141e]/78 px-2 py-0.5 backdrop-blur">
          {renderMode === '3d'
            ? isTouchOrMobile
              ? '单指旋转 · 双指缩放 · 点击格子查规则 · 点空白处取消'
              : '左键旋转 · 右键拖拽上下平移 · 滚轮聚焦缩放 · 点击格子查规则'
            : isTouchOrMobile
              ? '2.5D 轻享画卷 · 点击格子查规则 · 点空白处取消'
              : `2.5D 史诗画卷 · ${goalSteps} 格${activeGaugeBands.length}重海拔 · 点击格子查看规则`}
        </span>
        <span className="hidden rounded-md border border-sky-300/35 bg-[#0d141e]/80 px-2 py-0.5 font-bold text-sky-100 backdrop-blur sm:inline">
          👑 第 {goalSteps} 格 · {isShortMap ? `${goalTier.name}终点决赛` : '凛冬雪巅决赛'}
        </span>
      </div>
    </div>
  );
});
