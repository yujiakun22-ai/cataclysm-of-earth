import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import {
  Box,
  Compass,
  Crosshair,
  Eye,
  Layers,
  Mountain,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import { SUMMIT_TILE_INDEX, type BoardTile, type ClientGameView, type PlayerPublicView } from '@cataclysm/shared';
import type { ActiveActionFx } from '../components/cardActionMeta';
import { BOARD_PALETTE, SPIRE_TIERS, tileWorldPose } from './themes';
import { ThreeLegoBoard, type BoardPickerHandle, type CameraPreset } from './ThreeLegoBoard';
import { LiteBoard25D } from './LiteBoard25D';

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

  return (
    <div className="board-shell relative z-0 isolate h-full w-full overflow-hidden rounded-2xl border shadow-2xl">
      {renderMode === '3d' ? (
        <ThreeLegoBoard
          ref={innerRef}
          view={view}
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
          operatingPlayerId={operatingPlayerId}
          canPickPlayer={canPickPlayer}
          hoveredTargetId={hoveredTargetId}
          activeFx={activeFx}
          onPickPlayer={onPickPlayer}
          onHoverTile={setHoveredTile}
          onPinTile={pin}
        />
      )}

      {/* Top-Left Mountain Emblem */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-xl border border-amber-200/25 bg-slate-950/60 px-3 py-1.5 shadow-lg backdrop-blur-sm">
        <div className="text-[10px] font-bold tracking-[.38em] text-amber-200/90">
          {BOARD_PALETTE.subtitle}
        </div>
        <div className="text-sm font-black tracking-widest text-amber-100 sm:text-base">
          {BOARD_PALETTE.name}
        </div>
      </div>

      {/* Top-Right 3D Orbit, Auto-Follow & Mode Controls */}
      <div className="absolute right-3 top-3 z-20 flex max-w-[70%] flex-wrap items-center justify-end gap-1.5">
        {renderMode === '3d' && canFocusMe && (
          <button
            type="button"
            onClick={handleFocusMe}
            title="平滑拉近并转向自己的棋子"
            className="flex items-center gap-1 rounded-lg border border-cyan-300/55 bg-cyan-950/80 px-2 py-1 text-[11px] font-black text-cyan-100 backdrop-blur transition hover:border-cyan-200 hover:bg-cyan-900"
          >
            <Crosshair className="h-3 w-3 text-cyan-300" />
            <span>定位我</span>
          </button>
        )}
        {renderMode === '3d' && (
          <>
            <button
              type="button"
              aria-pressed={autoFollow}
              onClick={toggleAutoFollow}
              title={autoFollow ? '自动缓转跟拍已开启：轮换回合时自动转向当前行动者（拖拽可随时接管）' : '自动缓转跟拍已关闭：点击开启'}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold backdrop-blur transition ${
                autoFollow
                  ? 'border-emerald-300/55 bg-emerald-950/80 text-emerald-100 hover:bg-emerald-900/90'
                  : 'border-stone-400/35 bg-slate-950/75 text-stone-300 hover:border-stone-300 hover:text-white'
              }`}
            >
              <Compass className={`h-3 w-3 ${autoFollow ? 'text-emerald-300' : 'text-stone-400'}`} />
              <span className="hidden sm:inline">{autoFollow ? '跟拍开' : '跟拍关'}</span>
            </button>

            <button
              type="button"
              onClick={togglePreset}
              title={cameraPreset === 'hero' ? '切换至高空俯瞰，一屏全览 42 格' : '切回 26° 英雄全景仰望视角'}
              className="flex items-center gap-1 rounded-lg border border-amber-300/40 bg-slate-950/80 px-2 py-1 text-[11px] font-bold text-amber-100 backdrop-blur transition hover:border-amber-200 hover:bg-slate-900"
            >
              {cameraPreset === 'hero' ? (
                <>
                  <Eye className="h-3 w-3 text-amber-300" />
                  <span>俯瞰</span>
                </>
              ) : (
                <>
                  <Mountain className="h-3 w-3 text-amber-300" />
                  <span>全景</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setRotateSignal((n) => n + 1)}
              title="顺时针平滑旋转 90° 查看侧面/背面格位"
              aria-label="旋转视角 90 度"
              className="flex items-center gap-1 rounded-lg border border-amber-300/35 bg-slate-950/80 px-2 py-1 text-[11px] font-bold text-amber-100 backdrop-blur transition hover:border-amber-200 hover:bg-slate-900"
            >
              <RotateCw className="h-3 w-3" />
              <span className="hidden md:inline">转90°</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              title="复位正面全景视角"
              aria-label="复位视角"
              className="flex items-center gap-1 rounded-lg border border-amber-300/35 bg-slate-950/80 px-2 py-1 text-[11px] font-bold text-amber-100 backdrop-blur transition hover:border-amber-200 hover:bg-slate-900"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden md:inline">复位</span>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => switchMode(renderMode === '3d' ? '2.5d' : '3d')}
          title="切换 3D 浮空圣峰 / 2.5D 轻享省电视图"
          className="flex items-center gap-1 rounded-lg border border-amber-300/50 bg-slate-950/85 px-2.5 py-1 text-[11px] font-black text-amber-200 backdrop-blur transition hover:border-amber-200 hover:bg-slate-900"
        >
          {renderMode === '3d' ? (
            <>
              <Box className="h-3.5 w-3.5 text-cyan-300" /> 3D
            </>
          ) : (
            <>
              <Layers className="h-3.5 w-3.5 text-emerald-300" /> 2.5D
            </>
          )}
        </button>
      </div>

      {/* Tile Hover / Pin Info Card */}
      {info && (
        <div className="ornate-panel pointer-events-none absolute left-3 top-14 z-[21] max-w-xs rounded-xl px-3 py-2 text-xs shadow-xl backdrop-blur">
          <div className="flex flex-wrap items-center gap-1.5 font-black text-amber-200">
            <span>第 {info.stepNumber} 格</span>
            <span>·</span>
            <span>{info.label}</span>
            {infoTier && (
              <span className="rounded bg-amber-300/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-100/90">
                第 {infoTier.index + 1} 重 · {infoTier.name}
              </span>
            )}
          </div>
          <p className="mt-1 text-stone-200">{info.description}</p>
          {view.tiles[info.index]?.hasMazeWall && (
            <p className="mt-1 font-semibold text-orange-300">🧱 当前存在圣峰迷宫高墙！</p>
          )}
          {view.tiles[info.index]?.hasDarkRift && (
            <p className="mt-1 font-semibold text-fuchsia-300">🕳️ 当前潜伏魔王暗黑裂隙！</p>
          )}
          {view.tiles[info.index]?.ghostPrankBy && (
            <p className="mt-1 font-semibold text-purple-300">
              👻 幽灵 {view.tiles[info.index].ghostPrankBy} 埋下的恶作剧鬼火！
            </p>
          )}
        </div>
      )}

      {/* Recent D20 Roll Floating Plaque */}
      {view.lastDiceRoll && Date.now() - view.lastDiceRoll.timestamp < 9000 && (
        <div className="ornate-panel pointer-events-none absolute right-3 top-12 z-20 rounded-xl border-cyan-400/55 px-3.5 py-2 text-right shadow-xl backdrop-blur">
          <div className="text-[11px] text-cyan-200">
            🎲 {view.lastDiceRoll.playerName} 掷出{view.lastDiceRoll.isCursedDice ? '异种骰' : ' 20 面骰'}
          </div>
          <div className="flex items-baseline justify-end gap-2">
            <span className="text-2xl font-black text-cyan-200">{view.lastDiceRoll.rawRoll}</span>
            <span className="text-xs font-semibold text-amber-300">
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
        className={`pointer-events-none absolute bottom-2 left-3 z-10 flex flex-wrap gap-2 text-[11px] text-amber-100/85 transition-opacity duration-150 ${
          canPickPlayer || isDraggingCard ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span className="rounded-md border border-amber-200/20 bg-slate-950/60 px-2 py-0.5 backdrop-blur">
          {renderMode === '3d'
            ? '左键拖拽 360° 旋转 · 滚轮缩放 · 点击格子查规则'
            : '2.5D 七重展开视图 · 点击格子查看规则'}
        </span>
        <span className="rounded-md border border-amber-300/30 bg-slate-950/60 px-2 py-0.5 font-bold text-amber-200 backdrop-blur">
          第 {(view.config.goalTileIndex ?? SUMMIT_TILE_INDEX) + 1} 格 · 登顶决赛
        </span>
      </div>
    </div>
  );
});
