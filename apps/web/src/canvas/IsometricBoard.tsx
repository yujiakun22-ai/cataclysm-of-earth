import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Box,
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

interface IsometricBoardProps {
  view: ClientGameView;
  operatingPlayerId?: string | null;
  canPickPlayer?: boolean;
  isDraggingCard?: boolean;
  hoveredTargetId?: string | null;
  activeFx?: ActiveActionFx | null;
  onPickPlayer?: (p: PlayerPublicView) => void;
}

type BoardRenderMode = '3d' | '2.5d';
const MODE_KEY = 'cataclysm_board_render_mode';
const FOLLOW_KEY = 'cataclysm_board_auto_follow';
const CLIMATE_KEY = 'cataclysm_board_climate_mode';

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

function loadBoardMode(): BoardRenderMode {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === '2.5d' || saved === '3d') return saved;
  } catch {
    // ignore storage errors
  }
  return '3d';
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
    onPickPlayer,
  },
  ref,
) {
  const innerRef = useRef<BoardPickerHandle | null>(null);
  const [renderMode, setRenderMode] = useState<BoardRenderMode>(() => loadBoardMode());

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

  const switchMode = (next: BoardRenderMode) => {
    setRenderMode(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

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
          onPickPlayer={onPickPlayer}
          onHoverTile={setHoveredTile}
          onPinTile={pin}
          onFallback25D={() => switchMode('2.5d')}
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
          hoveredTargetId={hoveredTargetId}
          activeFx={activeFx}
          onPickPlayer={onPickPlayer}
          onHoverTile={setHoveredTile}
          onPinTile={pin}
        />
      )}

      {/* Top-Left Forged-Iron Mountain Emblem + Interactive Dynamic Season & Climate Badge */}
      <div className="absolute left-3 top-3 z-20 flex flex-wrap items-start gap-2">
        <div
          className="iron-crest pointer-events-none rounded-xl px-3.5 py-2 shadow-xl backdrop-blur-md"
          style={{ boxShadow: `0 10px 26px rgba(0,0,0,0.62), 0 0 18px ${seasonSpec.hudGlowHex}` }}
        >
          <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.34em] text-[#d8b47c]">
            <SeasonGlyph season={activeSeason} className="h-3 w-3" />
            <span>{BOARD_PALETTE.subtitle}</span>
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="text-sm font-black tracking-[0.14em] text-slate-100 drop-shadow sm:text-base">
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
            onClick={() => setClimateMenuOpen((v) => !v)}
            title={`${seasonSpec.lore}（点击查看或切换季节气候）`}
            className={`flex flex-col items-start rounded-xl border px-2.5 py-1.5 text-left shadow-lg backdrop-blur-md transition hover:brightness-115 ${seasonSpec.badgeBgClass} ${seasonSpec.badgeBorderClass} ${seasonSpec.badgeTextClass}`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-black">
              <SeasonGlyph season={activeSeason} className="h-3.5 w-3.5 shrink-0" />
              <span>{seasonSpec.badgeText}</span>
              <span className="rounded bg-black/35 px-1 py-[0.5px] text-[9px] font-bold opacity-85">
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
                <span className="font-mono text-[9px] opacity-80">
                  →{SEASON_SPECS[nextSeasonId].name} {secsToNextSeason}s
                </span>
              )}
            </div>
          </button>

          {climateMenuOpen && (
            <div className="ornate-panel absolute left-0 top-full z-30 mt-1.5 w-60 rounded-xl p-2.5 text-xs shadow-2xl backdrop-blur-md">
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

      {/* Top-Right Forged-Iron Camera & Mode Controls */}
      <div className="absolute right-3 top-3 z-20 flex max-w-[70%] flex-wrap items-center justify-end gap-1.5">
        {renderMode === '3d' && canFocusMe && (
          <button
            type="button"
            onClick={handleFocusMe}
            title="平滑拉近并转向自己的棋子"
            className="flex items-center gap-1 rounded-lg border border-sky-300/45 bg-[#122030]/88 px-2 py-1 text-[11px] font-black text-sky-100 shadow backdrop-blur transition hover:border-sky-200 hover:bg-[#193047]"
          >
            <Crosshair className="h-3 w-3 text-sky-300" />
            <span>定位我</span>
          </button>
        )}
        {renderMode === '3d' && (
          <>
            <button
              type="button"
              aria-pressed={autoFollow}
              onClick={toggleAutoFollow}
              title={
                autoFollow
                  ? '自动缓转跟拍已开启：轮换回合时自动转向当前行动者（拖拽可随时接管）'
                  : '自动缓转跟拍已关闭：点击开启'
              }
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold shadow backdrop-blur transition ${
                autoFollow
                  ? 'border-emerald-400/45 bg-[#112421]/88 text-emerald-100 hover:bg-[#18342f]'
                  : 'border-slate-500/40 bg-[#141c27]/85 text-slate-300 hover:border-slate-300 hover:text-white'
              }`}
            >
              <Compass className={`h-3 w-3 ${autoFollow ? 'text-emerald-300' : 'text-slate-400'}`} />
              <span className="hidden sm:inline">{autoFollow ? '跟拍开' : '跟拍关'}</span>
            </button>

            <button
              type="button"
              onClick={togglePreset}
              title={
                cameraPreset === 'hero'
                  ? `切换至高空俯瞰，一屏全览 ${goalSteps} 格山脉`
                  : '切回低仰角史诗攀登视角'
              }
              className="flex items-center gap-1 rounded-lg border border-[#b8925e]/45 bg-[#141c27]/88 px-2 py-1 text-[11px] font-bold text-[#ead2a8] shadow backdrop-blur transition hover:border-[#d8b47c] hover:bg-[#1e2938]"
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
              className="flex items-center gap-1 rounded-lg border border-[#b8925e]/35 bg-[#141c27]/85 px-2 py-1 text-[11px] font-bold text-slate-200 shadow backdrop-blur transition hover:border-[#d8b47c] hover:text-white"
            >
              <RotateCw className="h-3 w-3" />
              <span className="hidden md:inline">转90°</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              title="复位正面攀登全景视角"
              aria-label="复位视角"
              className="flex items-center gap-1 rounded-lg border border-[#b8925e]/35 bg-[#141c27]/85 px-2 py-1 text-[11px] font-bold text-slate-200 shadow backdrop-blur transition hover:border-[#d8b47c] hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden md:inline">复位</span>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => switchMode(renderMode === '3d' ? '2.5d' : '3d')}
          title="切换 3D 凛冬铁峰 / 2.5D 轻享展开视图"
          className="flex items-center gap-1 rounded-lg border border-[#b8925e]/55 bg-[#141c27]/90 px-2.5 py-1 text-[11px] font-black text-[#efd8b0] shadow backdrop-blur transition hover:border-[#e6c896] hover:bg-[#1e2a39]"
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
          {/* Active Altitude Biome Color Bands proportionally scaled strictly to 1..goalSteps */}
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

          {/* Live climber position pins */}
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
        <div className="ornate-panel pointer-events-none absolute left-3 top-[68px] z-[21] max-w-xs rounded-xl px-3 py-2 text-xs shadow-xl backdrop-blur">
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
          {view.tiles[info.index]?.hasMazeWall && (
            <p className="mt-1 font-semibold text-orange-300">🧱 当前存在峭壁迷宫高墙！</p>
          )}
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

      {/* Recent D20 Roll Floating Plaque (offset left of right-edge altitude gauge so they never overlap) */}
      {view.lastDiceRoll && Date.now() - view.lastDiceRoll.timestamp < 9000 && (
        <div className="ornate-panel pointer-events-none absolute right-3 top-14 z-20 rounded-xl border-sky-400/55 px-3.5 py-2 text-right shadow-xl backdrop-blur sm:right-16">
          <div className="text-[11px] text-sky-200">
            🎲 {view.lastDiceRoll.playerName} 掷出{view.lastDiceRoll.isCursedDice ? '异种骰' : ' 20 面骰'}
          </div>
          <div className="flex items-baseline justify-end gap-2">
            <span className="text-2xl font-black text-sky-200">{view.lastDiceRoll.rawRoll}</span>
            <span className="text-xs font-semibold text-[#e8c688]">
              {view.lastDiceRoll.isCrit
                ? '🔥 暴击连击 +6格'
                : view.lastDiceRoll.isFumble
                  ? '💥 大失败'
                  : `前进 ${view.lastDiceRoll.steps} 格`}
            </span>
          </div>
        </div>
      )}

      {/* Bottom Hint Bar (hidden while targeting tray / card drag overlay is open) */}
      <div
        className={`pointer-events-none absolute bottom-2 left-3 z-10 flex flex-wrap gap-2 text-[11px] text-slate-200/90 transition-opacity duration-150 ${
          canPickPlayer || isDraggingCard ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span className="rounded-md border border-[#b8925e]/30 bg-[#0d141e]/75 px-2 py-0.5 backdrop-blur">
          {renderMode === '3d'
            ? '左键旋转 · 右键拖拽上下平移 · 滚轮聚焦缩放 · 点击格子查规则'
            : `2.5D 史诗画卷 · ${goalSteps} 格${activeGaugeBands.length}重海拔 · 点击格子查看规则`}
        </span>
        <span className="rounded-md border border-sky-300/35 bg-[#0d141e]/80 px-2 py-0.5 font-bold text-sky-100 backdrop-blur">
          👑 第 {goalSteps} 格 · {isShortMap ? `${goalTier.name}终点决赛` : '凛冬雪巅决赛'}
        </span>
      </div>
    </div>
  );
});
