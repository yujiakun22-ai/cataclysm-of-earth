import { useCallback, useState } from 'react';
import { Box, Layers, RotateCcw } from 'lucide-react';
import type { BoardTile, ClientGameView, PlayerPublicView } from '@cataclysm/shared';
import { TABLE_THEMES, type TableTheme } from './themes';
import { ThreeLegoBoard } from './ThreeLegoBoard';
import { LiteBoard25D } from './LiteBoard25D';

interface IsometricBoardProps {
  theme: TableTheme;
  view: ClientGameView;
  canPickPlayer?: boolean;
  onPickPlayer?: (p: PlayerPublicView) => void;
}

type BoardRenderMode = '3d' | '2.5d';
const MODE_KEY = 'cataclysm_board_render_mode';

function loadBoardMode(): BoardRenderMode {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === '2.5d' || saved === '3d') return saved;
  } catch {
    // ignore storage errors
  }
  return '3d';
}

export function IsometricBoard({
  view,
  theme,
  canPickPlayer = false,
  onPickPlayer,
}: IsometricBoardProps) {
  const [renderMode, setRenderMode] = useState<BoardRenderMode>(() => loadBoardMode());
  const [hoveredTile, setHoveredTile] = useState<BoardTile | null>(null);
  const [pinnedTile, setPinnedTile] = useState<BoardTile | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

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

  const info = hoveredTile ?? pinnedTile;

  return (
    <div className="board-shell relative h-full w-full overflow-hidden rounded-2xl border shadow-2xl">
      {renderMode === '3d' ? (
        <ThreeLegoBoard
          view={view}
          theme={theme}
          canPickPlayer={canPickPlayer}
          onPickPlayer={onPickPlayer}
          onHoverTile={setHoveredTile}
          onPinTile={pin}
          onFallback25D={() => switchMode('2.5d')}
          resetSignal={resetSignal}
        />
      ) : (
        <LiteBoard25D
          view={view}
          theme={theme}
          canPickPlayer={canPickPlayer}
          onPickPlayer={onPickPlayer}
          onHoverTile={setHoveredTile}
          onPinTile={pin}
        />
      )}

      {/* Top-Left Mountain Emblem */}
      <div className="pointer-events-none absolute left-4 top-3 z-10">
        <div className="text-[10px] font-bold tracking-[.35em] text-amber-200/70">创 界 山</div>
        <div className="text-base font-black tracking-widest text-amber-100 drop-shadow">
          {TABLE_THEMES[theme].name}
        </div>
      </div>

      {/* Top-Right 3D Camera & Mode Controls */}
      <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
        {renderMode === '3d' && (
          <button
            type="button"
            onClick={() => setResetSignal((n) => n + 1)}
            title="复位 3D 最佳俯视角"
            className="flex items-center gap-1 rounded-lg border border-amber-300/35 bg-stone-950/80 px-2 py-1 text-[11px] font-bold text-amber-100 backdrop-blur transition hover:border-amber-300 hover:bg-stone-900"
          >
            <RotateCcw className="h-3 w-3" /> 复位视角
          </button>
        )}
        <button
          type="button"
          onClick={() => switchMode(renderMode === '3d' ? '2.5d' : '3d')}
          title="切换 3D 乐高沙盘 / 2.5D 轻享省电视图"
          className="flex items-center gap-1 rounded-lg border border-amber-300/45 bg-stone-950/85 px-2.5 py-1 text-[11px] font-black text-amber-200 backdrop-blur transition hover:border-amber-200 hover:bg-stone-900"
        >
          {renderMode === '3d' ? (
            <>
              <Box className="h-3.5 w-3.5 text-cyan-300" /> 3D 沙盘
            </>
          ) : (
            <>
              <Layers className="h-3.5 w-3.5 text-emerald-300" /> 2.5D 轻享
            </>
          )}
        </button>
      </div>

      {/* Tile Hover / Pin Info Card */}
      {info && (
        <div className="ornate-panel pointer-events-none absolute left-3 top-14 z-[21] max-w-xs rounded-xl px-3 py-2 text-xs shadow-xl backdrop-blur">
          <div className="flex items-center gap-2 font-black text-amber-200">
            <span>第 {info.stepNumber} 格</span>
            <span>·</span>
            <span>{info.label}</span>
          </div>
          <p className="mt-1 text-stone-200">{info.description}</p>
          {view.tiles[info.index]?.hasMazeWall && (
            <p className="mt-1 font-semibold text-orange-300">🧱 当前存在乐高迷宫高墙！</p>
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

      {/* Bottom Hint Bar */}
      <div className="pointer-events-none absolute bottom-2 left-3 z-10 flex flex-wrap gap-2 text-[11px] text-amber-100/80">
        <span className="rounded-md border border-amber-200/15 bg-black/55 px-2 py-0.5 backdrop-blur">
          {renderMode === '3d' ? '左键拖拽旋转 · 滚轮缩放 · 点击格子查规则' : '点击格子查看规则'}
        </span>
        <span className="rounded-md border border-amber-300/25 bg-black/55 px-2 py-0.5 font-bold text-amber-200 backdrop-blur">
          第 {(view.config.goalTileIndex ?? 41) + 1} 格 · 开启决赛
        </span>
      </div>
    </div>
  );
}
