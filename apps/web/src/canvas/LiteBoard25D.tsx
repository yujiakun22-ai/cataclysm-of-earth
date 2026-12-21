import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import { BOARD_TILES, SUMMIT_TILE_INDEX, type BoardTile, type ClientGameView, type PlayerPublicView } from '@cataclysm/shared';
import type { ActiveActionFx } from '../components/cardActionMeta';
import { BoardArt } from './BoardArt';
import { LITE_D20_POS, sceneHeight, sceneWidth, tilePoint } from './themes';
import { buildPawnStyleMap, computeTileSlots25D, shortPawnName } from './pawnStyles';
import { PawnFigureSvg25D } from './PawnAvatarSvg';
import type { BoardPickHit, BoardPickerHandle } from './ThreeLegoBoard';
import type { SeasonClimateSpec } from './climateSystem';

interface LiteBoard25DProps {
  view: ClientGameView;
  seasonSpec: SeasonClimateSpec;
  operatingPlayerId?: string | null;
  canPickPlayer: boolean;
  isDraggingCard?: boolean;
  hoveredTargetId?: string | null;
  activeFx?: ActiveActionFx | null;
  onPickPlayer?: (p: PlayerPublicView) => void;
  onHoverTile: (t: BoardTile | null) => void;
  onPinTile: (t: BoardTile) => void;
  onClearSelection?: () => void;
}

interface CrowdedCluster25D {
  tileIdx: number;
  x: number;
  y: number;
  scale: number;
  members: PlayerPublicView[];
}

/** Computes crisp radial fan offsets in SVG space so 2-3 labels on a tile never collide. */
function computeLabelFanOffset25D(
  count: number,
  rankIdx: number,
  isMe: boolean,
  isActive: boolean,
  tileHasMe: boolean,
  tileHasDistinctActive: boolean,
  scale: number,
): { ox: number; oy: number } {
  if (count <= 1) return { ox: 0, oy: 0 };
  if (count === 2) {
    return rankIdx === 0 ? { ox: -42 * scale, oy: -6 * scale } : { ox: 44 * scale, oy: 4 * scale };
  }
  if (count === 3) {
    if (rankIdx === 0) return { ox: 0, oy: -24 * scale };
    if (rankIdx === 1) return { ox: -66 * scale, oy: -2 * scale };
    return { ox: 66 * scale, oy: -2 * scale };
  }
  // 4+ crowded cluster: hero labels (Me / Active) fan cleanly apart while bystanders fold into cluster pill
  if (isMe && tileHasDistinctActive) return { ox: -54 * scale, oy: -12 * scale };
  if (isActive && !isMe && tileHasMe) return { ox: 56 * scale, oy: -12 * scale };
  return { ox: 0, oy: -8 * scale };
}

export const LiteBoard25D = forwardRef<BoardPickerHandle, LiteBoard25DProps>(function LiteBoard25D(
  {
    view,
    seasonSpec,
    operatingPlayerId = null,
    canPickPlayer,
    isDraggingCard = false,
    hoveredTargetId = null,
    activeFx = null,
    onPickPlayer,
    onHoverTile,
    onPinTile,
    onClearSelection,
  },
  ref,
) {
  const beamGradId = useId();
  const activeBeamGradId = useId();
  const goalBeaconGradId = useId();
  const goalAuraGradId = useId();
  const lockedFogGradId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pawnCoordsRef = useRef<Array<{ player: PlayerPublicView; x: number; y: number }>>([]);
  const [expandedClusterTile, setExpandedClusterTile] = useState<number | null>(null);
  const [hoveredClusterTile, setHoveredClusterTile] = useState<number | null>(null);

  const goalIdx = view.config.goalTileIndex ?? SUMMIT_TILE_INDEX;
  const isShortMap = goalIdx < SUMMIT_TILE_INDEX;
  const mePriv = view.me;
  const myPlayerId = mePriv?.playerId ?? null;
  const activeId = operatingPlayerId ?? view.activePlayerId;
  const myPub = mePriv ? view.players.find((p) => p.id === mePriv.playerId) : null;
  const styleMap = buildPawnStyleMap(view.players);

  useImperativeHandle(ref, () => ({
    pickPlayerAtClientPoint: (clientX: number, clientY: number): BoardPickHit | null => {
      if (!canPickPlayer) return null;
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      // Both BoardArt and overlay SVG share preserveAspectRatio="xMidYMid slice"
      const scale = Math.max(rect.width / sceneWidth, rect.height / sceneHeight);
      const offsetX = rect.left + (rect.width - sceneWidth * scale) * 0.5;
      const offsetY = rect.top + (rect.height - sceneHeight * scale) * 0.5;

      let best: { player: PlayerPublicView; dist: number; cx: number; cy: number } | null = null;
      for (const entry of pawnCoordsRef.current) {
        if (!entry.player.isAlive || entry.player.id === myPlayerId) continue;
        const cx = offsetX + entry.x * scale;
        const cy = offsetY + (entry.y - 24) * scale;
        const d = Math.hypot(clientX - cx, clientY - cy);
        if (d <= 48 && (!best || d < best.dist)) {
          best = { player: entry.player, dist: d, cx, cy };
        }
      }
      return best ? { player: best.player, clientX: best.cx, clientY: best.cy } : null;
    },
  }));

  const reachableTileSet = new Set<number>();
  if (mePriv?.canPlayDayAction && !mePriv.dayHasActedPrimary && myPub?.isAlive && !myPub.isRooted) {
    const minS = myPub.isCursedDice ? 1 : 2;
    const maxS = myPub.isCursedDice ? 2 : 6;
    for (let s = minS; s <= maxS; s++) {
      const targetIdx = Math.min(goalIdx, myPub.position + s);
      if (targetIdx !== myPub.position) {
        reachableTileSet.add(targetIdx);
      }
    }
  }
  const reachableTiles = [...reachableTileSet];

  const byTile = new Map<number, PlayerPublicView[]>();
  for (const p of view.players) {
    if (!p.isAlive) continue;
    const list = byTile.get(p.position) ?? [];
    list.push(p);
    byTile.set(p.position, list);
  }

  // Collapse stale cluster expansion if players have dispersed below 4 on that tile
  useEffect(() => {
    if (expandedClusterTile !== null && (byTile.get(expandedClusterTile)?.length ?? 0) < 4) {
      setExpandedClusterTile(null);
    }
    if (hoveredClusterTile !== null && (byTile.get(hoveredClusterTile)?.length ?? 0) < 4) {
      setHoveredClusterTile(null);
    }
  }, [view.players, expandedClusterTile, hoveredClusterTile]);

  const beam = activeFx?.beam ?? null;
  const pawnCoords: Array<{ player: PlayerPublicView; x: number; y: number }> = [];
  pawnCoordsRef.current = pawnCoords;
  const crowdedClusters: CrowdedCluster25D[] = [];

  const handleClearBackground = () => {
    setExpandedClusterTile(null);
    setHoveredClusterTile(null);
    onClearSelection?.();
  };

  return (
    <div className="relative h-full w-full">
      <BoardArt
        seasonSpec={seasonSpec}
        hover={onHoverTile}
        inspect={onPinTile}
        onClear={handleClearBackground}
      />
      <svg
        ref={svgRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={beamGradId} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.42" />
            <stop offset="45%" stopColor="#22d3ee" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={activeBeamGradId} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#fde047" stopOpacity="0.46" />
            <stop offset="45%" stopColor="#facc15" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={goalBeaconGradId} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#fef08a" stopOpacity="0.62" />
            <stop offset="42%" stopColor="#f59e0b" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={goalAuraGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fef08a" stopOpacity="0.72" />
            <stop offset="52%" stopColor="#f59e0b" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={lockedFogGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#070e1a" stopOpacity="0.86" />
            <stop offset="65%" stopColor="#132033" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#1e293b" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Night dim overlay */}
        {view.timeOfDay === 'NIGHT' && (
          <rect x="0" y="0" width="1600" height="900" fill="#050c1b" opacity="0.46" />
        )}

        {/* D20 numeric text anchored right onto the painted bottom-left crystal sapphire D20 */}
        <text
          x={LITE_D20_POS.x}
          y={LITE_D20_POS.y + 8}
          textAnchor="middle"
          fill="#f2f9ff"
          fontSize="24"
          fontWeight="900"
          stroke="#0a1f36"
          strokeWidth="4.5"
          paintOrder="stroke"
        >
          {view.lastDiceRoll?.rawRoll ?? 20}
        </text>

        {/* Reachable tiles highlight */}
        {reachableTiles.map((idx) => {
          const pt = tilePoint(idx);
          const dyn = view.tiles[idx];
          const danger = Boolean(dyn?.hasDarkRift || dyn?.hasMazeWall);
          const rx = 34 * pt.scale;
          const ry = 17 * pt.scale;
          return (
            <polygon
              key={`reach_${idx}`}
              points={`${pt.x},${pt.y - ry} ${pt.x + rx},${pt.y} ${pt.x},${pt.y + ry} ${pt.x - rx},${pt.y}`}
              fill={danger ? '#f43f5e' : '#38bdf8'}
              fillOpacity="0.28"
              stroke={danger ? '#fda4af' : '#bae6fd'}
              strokeWidth="3.2"
            />
          );
        })}

        {/* Short-map locked fog & dim veil over tiles beyond goalIdx (index > goalIdx) */}
        {isShortMap && (() => {
          const lockedTiles = BOARD_TILES.filter((t) => t.index > goalIdx);
          const lockedTrailPts = BOARD_TILES.filter((t) => t.index >= goalIdx)
            .map((t) => {
              const p = tilePoint(t.index);
              return `${p.x},${p.y}`;
            })
            .join(' ');
          const origSummitPt = tilePoint(SUMMIT_TILE_INDEX);
          return (
            <g>
              <circle
                cx={origSummitPt.x}
                cy={origSummitPt.y}
                r="92"
                fill={`url(#${lockedFogGradId})`}
              />
              {lockedTrailPts && (
                <polyline
                  points={lockedTrailPts}
                  fill="none"
                  stroke="#08101c"
                  strokeWidth="13"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  opacity="0.7"
                />
              )}
              {lockedTiles.map((t) => {
                const pt = tilePoint(t.index);
                const isOrigSummit = t.index === SUMMIT_TILE_INDEX;
                const rx = (isOrigSummit ? 44 : 32) * pt.scale;
                const ry = (isOrigSummit ? 22 : 16) * pt.scale;
                const depth = (isOrigSummit ? 10 : 7.5) * pt.scale;
                return (
                  <g key={`locked_${t.index}`} transform={`translate(${pt.x} ${pt.y})`}>
                    <polygon
                      points={`${-rx},0 0,${ry} ${rx},0 ${rx},${depth} 0,${ry + depth} ${-rx},${depth}`}
                      fill="#060b14"
                      fillOpacity="0.78"
                    />
                    <polygon
                      points={`0,${-ry} ${rx},0 0,${ry} ${-rx},0`}
                      fill="#09111f"
                      fillOpacity="0.74"
                      stroke="#475569"
                      strokeWidth="1.2"
                      strokeDasharray="3 3"
                    />
                    <ellipse
                      cy={-2 * pt.scale}
                      rx={rx * 0.72}
                      ry={ry * 0.56}
                      fill="#94a3b8"
                      fillOpacity="0.16"
                    />
                    {isOrigSummit && (
                      <text
                        y="4"
                        textAnchor="middle"
                        fill="#94a3b8"
                        fontSize="13"
                        fontWeight="800"
                        opacity="0.85"
                      >
                        🔒 封雾
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })()}

        {/* Summit Crown & Golden Beacon anchored strictly on the actual goalIdx tile */}
        {isShortMap && (() => {
          const g = tilePoint(goalIdx);
          const rx = 38 * g.scale;
          const ry = 19 * g.scale;
          return (
            <g transform={`translate(${g.x} ${g.y})`}>
              <circle
                className="peak-light"
                cy={-4 * g.scale}
                r={68 * g.scale}
                fill={`url(#${goalAuraGradId})`}
              />
              <polygon
                points={`${-22 * g.scale},0 ${22 * g.scale},0 ${12 * g.scale},${-116 * g.scale} ${-12 * g.scale},${-116 * g.scale}`}
                fill={`url(#${goalBeaconGradId})`}
              />
              <polygon
                points={`0,${-ry} ${rx},0 0,${ry} ${-rx},0`}
                fill="#facc15"
                fillOpacity="0.28"
                stroke="#fef08a"
                strokeWidth="3.2"
              />
              <polygon
                points={`0,${-ry} ${rx},0 0,${ry} ${-rx},0`}
                fill="none"
                stroke="#fde047"
                strokeWidth="2.2"
              >
                <animateTransform
                  attributeName="transform"
                  type="scale"
                  from="1"
                  to="1.45"
                  dur="1.6s"
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="stroke-opacity"
                  from="0.9"
                  to="0"
                  dur="1.6s"
                  repeatCount="indefinite"
                />
              </polygon>
              <g transform={`translate(0 ${-48 * g.scale})`}>
                <rect
                  x="-54"
                  y="-16"
                  width="108"
                  height="24"
                  rx="12"
                  fill="rgba(28, 17, 6, 0.94)"
                  stroke="#fde047"
                  strokeWidth="2.2"
                />
                <text
                  y="1"
                  textAnchor="middle"
                  fill="#fef08a"
                  fontSize="13.5"
                  fontWeight="900"
                >
                  👑 终点 第{goalIdx + 1}格
                </text>
              </g>
            </g>
          );
        })()}

        {/* Tile dynamic markers */}
        {Object.entries(view.tiles).map(([k, dyn]) => {
          const idx = Number(k);
          if (idx > goalIdx) return null;
          if (!dyn.hasMazeWall && !dyn.hasDarkRift && !dyn.ghostPrankBy && !dyn.ownerPlayerId) return null;
          const pt = tilePoint(idx);
          const owner = dyn.ownerPlayerId ? view.players.find((p) => p.id === dyn.ownerPlayerId) : null;
          const wallDur = dyn.hasMazeWall ? Math.max(1, dyn.mazeWallDurability ?? 1) : 0;
          const isReinforcedWall = wallDur >= 2;
          return (
            <g key={`dyn_${idx}`} transform={`translate(${pt.x} ${pt.y})`}>
              {dyn.hasMazeWall && (
                isReinforcedWall ? (
                  <g>
                    {/* Fortified golden-iron maze_slot battlement (durability >= 2) */}
                    <rect
                      x="-22"
                      y="-33"
                      width="44"
                      height="27"
                      rx="5"
                      fill="#451a03"
                      stroke="#fde047"
                      strokeWidth="2.4"
                    />
                    <rect
                      x="-18"
                      y="-29"
                      width="36"
                      height="19"
                      rx="3"
                      fill="#d97706"
                      fillOpacity="0.88"
                      stroke="#fef08a"
                      strokeWidth="1.2"
                    />
                    {/* Twin iron flank merlons */}
                    <rect x="-22" y="-38" width="9" height="6" rx="1.5" fill="#92400e" stroke="#fde047" strokeWidth="1.4" />
                    <rect x="-4.5" y="-38" width="9" height="6" rx="1.5" fill="#92400e" stroke="#fde047" strokeWidth="1.4" />
                    <rect x="13" y="-38" width="9" height="6" rx="1.5" fill="#92400e" stroke="#fde047" strokeWidth="1.4" />
                    {/* Crisp x2 durability shield badge */}
                    <rect
                      x="-18"
                      y="-55"
                      width="36"
                      height="16"
                      rx="8"
                      fill="rgba(28, 17, 4, 0.96)"
                      stroke="#fde047"
                      strokeWidth="1.6"
                    />
                    <text
                      y="-43.5"
                      textAnchor="middle"
                      fill="#fef08a"
                      fontSize="10.5"
                      fontWeight="900"
                    >
                      🛡️×{wallDur}
                    </text>
                  </g>
                ) : (
                  <g>
                    <rect x="-18" y="-28" width="36" height="22" rx="4" fill="#ea580c" stroke="#ffedd5" strokeWidth="2" />
                    <line x1="-18" y1="-17" x2="18" y2="-17" stroke="#9a3412" strokeWidth="1.4" />
                    <line x1="0" y1="-28" x2="0" y2="-17" stroke="#9a3412" strokeWidth="1.4" />
                    <line x1="-8" y1="-17" x2="-8" y2="-6" stroke="#9a3412" strokeWidth="1.4" />
                    <line x1="8" y1="-17" x2="8" y2="-6" stroke="#9a3412" strokeWidth="1.4" />
                  </g>
                )
              )}
              {dyn.hasDarkRift && (
                <ellipse cy="-14" rx="16" ry="7" fill="#581c87" stroke="#f43f5e" strokeWidth="2.5" />
              )}
              {dyn.ghostPrankBy && (
                <circle cy="-18" r="9" fill="#a855f7" fillOpacity="0.82" stroke="#67e8f9" strokeWidth="2" />
              )}
              {owner && (
                <g transform="translate(26 -14)">
                  <line x1="0" y1="6" x2="0" y2="-16" stroke="#fef3c7" strokeWidth="2" />
                  <polygon points="0,-16 14,-11 0,-6" fill={owner.colorHex} />
                </g>
              )}
            </g>
          );
        })}

        {/* Alive player pawns (real nicknames + radial fan-offset labels for 2-3 + merged cluster pill for 4+) */}
        {[...byTile.entries()].map(([tileIdx, rawGroup]) => {
          const base = tilePoint(tileIdx);
          const sorted = [...rawGroup].sort((a, b) => {
            const aRank = a.id === myPlayerId ? 2 : a.id === activeId ? 1 : 0;
            const bRank = b.id === myPlayerId ? 2 : b.id === activeId ? 1 : 0;
            return bRank - aRank;
          });
          const slots = computeTileSlots25D(sorted.length);
          const isCrowded = sorted.length >= 2;
          const isClustered = sorted.length >= 4;
          const tileHasMe = Boolean(myPlayerId && sorted.some((p) => p.id === myPlayerId));
          const tileHasDistinctActive = Boolean(
            activeId && activeId !== myPlayerId && sorted.some((p) => p.id === activeId),
          );

          if (isClustered) {
            crowdedClusters.push({
              tileIdx,
              x: base.x,
              y: base.y,
              scale: base.scale,
              members: sorted,
            });
          }

          // Paint back-to-front so local player & active operator render on top in SVG order
          const items = sorted
            .map((player, rankIdx) => ({ player, slot: slots[rankIdx], rankIdx }))
            .sort((a, b) => {
              const aPrio = a.player.id === myPlayerId ? 2 : a.player.id === activeId ? 1 : 0;
              const bPrio = b.player.id === myPlayerId ? 2 : b.player.id === activeId ? 1 : 0;
              if (aPrio !== bPrio) return aPrio - bPrio;
              return a.slot.dy - b.slot.dy;
            });

          return items.map(({ player, slot, rankIdx }) => {
            const px = base.x + slot.dx * 1.45 * base.scale;
            const py = base.y - 12 * base.scale + slot.dy * 1.35 * base.scale;
            pawnCoords.push({ player, x: px, y: py });
            const isMe = player.id === myPlayerId;
            const isActive = activeId === player.id;
            const pickable = canPickPlayer && player.id !== myPlayerId && player.isAlive;
            const isHovered = pickable && hoveredTargetId === player.id;
            const styleDef = styleMap.get(player.id)!;
            const figScale = slot.scale * base.scale * 1.32 * (isMe ? 1.16 : isActive ? 1.08 : 1);

            // Always show real player nickname (3-4 chars + ellipsis when crowded; NEVER model label!)
            const labelText = isMe
              ? `${isActive ? '⚡ ' : ''}我·${shortPawnName(player.name, isCrowded ? 3 : 4)}`
              : isActive
                ? `⚡ ${shortPawnName(player.name, isCrowded ? 3 : 4)}·操作中`
                : isCrowded
                  ? shortPawnName(player.name, pickable ? 4 : 3)
                  : shortPawnName(player.name, 5);
            const labelW = Math.max(46, labelText.length * 13 + 22);

            // On 4+ crowded tiles, keep Me, Active & Hovered target pills visible and cleanly fanned;
            // bystanders are folded into the interactive cluster pill to prevent smearing!
            const showIndividualLabel = !isClustered || isMe || isActive || isHovered;
            const fan = computeLabelFanOffset25D(
              sorted.length,
              rankIdx,
              isMe,
              isActive,
              tileHasMe,
              tileHasDistinctActive,
              base.scale,
            );
            const baseLabelY = isMe
              ? -78 * base.scale
              : isActive
                ? tileHasMe && !isClustered
                  ? -106 * base.scale
                  : Math.min(-74 * base.scale, (-60 - slot.labelLift * 1.3) * base.scale)
                : (-58 - slot.labelLift * 1.3) * base.scale;
            const labelX = fan.ox;
            const labelY = baseLabelY + fan.oy;
            const drawLeader = showIndividualLabel && Math.abs(labelX) > 10;

            return (
              <g
                key={player.id}
                transform={`translate(${px} ${py})`}
                style={{
                  transition: 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)',
                  pointerEvents: pickable ? 'auto' : 'none',
                  cursor: pickable ? 'pointer' : 'default',
                }}
                onClick={
                  pickable
                    ? (e) => {
                        e.stopPropagation();
                        onPickPlayer?.(player);
                      }
                    : undefined
                }
              >
                {isMe && (
                  <>
                    <polygon
                      points="-14,3 14,3 9,-72 -9,-72"
                      fill={`url(#${isActive ? activeBeamGradId : beamGradId})`}
                      pointerEvents="none"
                    />
                    <ellipse
                      cy="3"
                      rx={20 * figScale}
                      ry={9.5 * figScale}
                      fill={isActive ? '#fde047' : '#22d3ee'}
                      fillOpacity="0.32"
                      stroke={isActive ? '#fef08a' : '#67e8f9'}
                      strokeWidth="2.8"
                    />
                  </>
                )}
                {pickable && (
                  <>
                    <circle cy="-16" r="28" fill="transparent" />
                    <ellipse
                      cy="3"
                      rx={(isHovered ? 30 : 22) * figScale}
                      ry={(isHovered ? 14 : 10.5) * figScale}
                      fill={isHovered ? '#facc15' : '#f43f5e'}
                      fillOpacity={isHovered ? '0.48' : '0.36'}
                      stroke={isHovered ? '#fef08a' : '#fda4af'}
                      strokeWidth={isHovered ? '3.5' : '2.5'}
                    />
                    {isHovered && (
                      <circle
                        cy="-16"
                        r="26"
                        fill="none"
                        stroke="#fde047"
                        strokeWidth="2.5"
                        strokeDasharray="6 4"
                      />
                    )}
                  </>
                )}
                {isActive && (
                  <>
                    {!isMe && (
                      <polygon
                        points="-13,3 13,3 8,-70 -8,-70"
                        fill={`url(#${activeBeamGradId})`}
                        pointerEvents="none"
                      />
                    )}
                    <ellipse
                      cy="3"
                      rx={(isMe ? 24 : 19) * figScale}
                      ry={(isMe ? 11.5 : 9) * figScale}
                      fill="#facc15"
                      fillOpacity={isMe ? '0.18' : '0.38'}
                      stroke="#fef08a"
                      strokeWidth="2.8"
                    />
                    <ellipse
                      cy="3"
                      rx={(isMe ? 24 : 19) * figScale}
                      ry={(isMe ? 11.5 : 9) * figScale}
                      fill="none"
                      stroke="#fde047"
                      strokeWidth="2.2"
                    >
                      <animate
                        attributeName="rx"
                        from={(isMe ? 22 : 18) * figScale}
                        to={(isMe ? 36 : 31) * figScale}
                        dur="1.25s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="ry"
                        from={(isMe ? 10.5 : 8.5) * figScale}
                        to={(isMe ? 17.5 : 15) * figScale}
                        dur="1.25s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="stroke-opacity"
                        from="0.9"
                        to="0"
                        dur="1.25s"
                        repeatCount="indefinite"
                      />
                    </ellipse>
                  </>
                )}
                <ellipse cy="3" rx={11 * figScale} ry={5 * figScale} fill="#000" fillOpacity="0.48" />
                <g transform={`scale(${figScale})`}>
                  <PawnFigureSvg25D styleId={styleDef.id} colorHex={player.colorHex} />
                </g>
                {player.hasShield && (
                  <circle cy={-16 * figScale} r={18 * figScale} fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeOpacity="0.88" />
                )}
                {(isMe || isActive) && (
                  <polygon
                    className="pawn-beacon-25d"
                    points="0,-58 -8,-70 8,-70"
                    fill={isActive ? '#fef08a' : '#67e8f9'}
                    stroke={isActive ? '#422006' : '#083344'}
                    strokeWidth="1.8"
                  />
                )}
                {drawLeader && (
                  <line
                    x1="0"
                    y1={-32 * figScale}
                    x2={labelX * 0.78}
                    y2={labelY + 5}
                    stroke={isMe ? '#67e8f9' : isActive ? '#fde047' : 'rgba(226,232,240,0.62)'}
                    strokeWidth="1.5"
                    strokeDasharray="3 2.5"
                    pointerEvents="none"
                  />
                )}
                {showIndividualLabel && (
                  <g transform={`translate(${labelX} ${labelY})`}>
                    <rect
                      x={-labelW / 2}
                      y="-17"
                      width={labelW}
                      height="22"
                      rx="11"
                      fill={
                        isMe
                          ? isActive
                            ? '#422006'
                            : '#083344'
                          : pickable
                            ? '#4c0519'
                            : isActive
                              ? '#301c08'
                              : 'rgba(10,15,24,0.92)'
                      }
                      stroke={
                        isMe
                          ? isActive
                            ? '#fde047'
                            : '#38bdf8'
                          : pickable
                            ? '#fb7185'
                            : isActive
                              ? '#fde047'
                              : 'rgba(216,180,124,0.55)'
                      }
                      strokeWidth={isMe || isActive ? '2.2' : '1.4'}
                    />
                    <circle cx={-labelW / 2 + 9} cy="-6" r="3.8" fill={player.colorHex} />
                    <text
                      x="5"
                      y="-1.5"
                      textAnchor="middle"
                      fill={isMe ? (isActive ? '#fef08a' : '#cffafe') : isActive ? '#fef08a' : '#f8fafc'}
                      fontSize={isMe ? '13.5' : isCrowded ? '12' : '13'}
                      fontWeight="900"
                    >
                      {labelText}
                    </text>
                  </g>
                )}
              </g>
            );
          });
        })}

        {/* Crowded Tile (>= 4 pawns) Merged Expandable Cluster Pills (rendered cleanly on top of all pawns!) */}
        {crowdedClusters.map((cluster) => {
          const isOpen =
            !isDraggingCard &&
            (expandedClusterTile === cluster.tileIdx || hoveredClusterTile === cluster.tileIdx);
          const pillW = 128;
          const pillH = 26;
          // Anchor pill cleanly below the tile edge so it doesn't collide with Me/Active hero badges above
          const pillX = Math.max(96, Math.min(sceneWidth - 96, cluster.x));
          const pillY = Math.max(66, Math.min(sceneHeight - 46, cluster.y + 34 * cluster.scale));

          const rowH = 27;
          const cardW = 192;
          const cardH = 28 + cluster.members.length * rowH + 8;
          const cardX = Math.max(cardW / 2 + 16, Math.min(sceneWidth - cardW / 2 - 16, pillX));
          // Open upward if near bottom edge, otherwise open downward/upward cleanly in bounds
          const openAbove = pillY + cardH + 20 > sceneHeight;
          const cardTopY = openAbove
            ? Math.max(24, pillY - pillH / 2 - cardH - 8)
            : pillY + pillH / 2 + 8;

          return (
            <g
              key={`cluster_${cluster.tileIdx}`}
              style={{
                pointerEvents: isDraggingCard ? 'none' : 'auto',
              }}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse' && !isDraggingCard) {
                  setHoveredClusterTile(cluster.tileIdx);
                }
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') {
                  setHoveredClusterTile((prev) => (prev === cluster.tileIdx ? null : prev));
                }
              }}
            >
              {/* Expandable Cluster Pill */}
              <g
                transform={`translate(${pillX} ${pillY})`}
                style={{ cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedClusterTile((prev) => (prev === cluster.tileIdx ? null : cluster.tileIdx));
                  setHoveredClusterTile(null);
                }}
              >
                <rect
                  x={-pillW / 2}
                  y={-pillH / 2}
                  width={pillW}
                  height={pillH}
                  rx="13"
                  fill="rgba(14, 21, 33, 0.96)"
                  stroke={isOpen ? '#fde047' : '#d8b47c'}
                  strokeWidth={isOpen ? '2.4' : '1.8'}
                />
                <text
                  y="4.5"
                  textAnchor="middle"
                  fill={isOpen ? '#fef08a' : '#f6e1ba'}
                  fontSize="12.5"
                  fontWeight="900"
                >
                  第 {cluster.tileIdx + 1} 格 · {cluster.members.length} 人 {isOpen ? '▴' : '▾'}
                </text>
              </g>

              {/* Expanded Member Roster Popover */}
              {isOpen && (
                <g
                  transform={`translate(${cardX} ${cardTopY})`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <rect
                    x={-cardW / 2}
                    y="0"
                    width={cardW}
                    height={cardH}
                    rx="12"
                    fill="rgba(10, 15, 25, 0.96)"
                    stroke="#d8b47c"
                    strokeWidth="2"
                  />
                  <text
                    x={-cardW / 2 + 12}
                    y="19"
                    fill="#d8b47c"
                    fontSize="11.5"
                    fontWeight="900"
                  >
                    第 {cluster.tileIdx + 1} 格同格玩家（{cluster.members.length}人）
                  </text>
                  <line
                    x1={-cardW / 2 + 10}
                    y1="26"
                    x2={cardW / 2 - 10}
                    y2="26"
                    stroke="rgba(216,180,124,0.3)"
                    strokeWidth="1"
                  />
                  {cluster.members.map((member, idx) => {
                    const rowY = 31 + idx * rowH;
                    const isMemberMe = member.id === myPlayerId;
                    const isMemberActive = member.id === activeId;
                    const rowPickable = canPickPlayer && !isMemberMe && member.isAlive;
                    return (
                      <g
                        key={member.id}
                        transform={`translate(0 ${rowY})`}
                        style={{ cursor: rowPickable ? 'pointer' : 'default' }}
                        onClick={
                          rowPickable
                            ? (e) => {
                                e.stopPropagation();
                                onPickPlayer?.(member);
                                setExpandedClusterTile(null);
                                setHoveredClusterTile(null);
                              }
                            : undefined
                        }
                      >
                        <rect
                          x={-cardW / 2 + 8}
                          y="0"
                          width={cardW - 16}
                          height={rowH - 4}
                          rx="7"
                          fill={
                            rowPickable
                              ? 'rgba(76, 5, 25, 0.85)'
                              : isMemberMe
                                ? 'rgba(8, 51, 68, 0.85)'
                                : isMemberActive
                                  ? 'rgba(66, 32, 6, 0.85)'
                                  : 'rgba(15, 23, 42, 0.72)'
                          }
                          stroke={
                            rowPickable
                              ? '#fb7185'
                              : isMemberActive
                                ? '#fde047'
                                : isMemberMe
                                  ? '#38bdf8'
                                  : 'rgba(148,163,184,0.22)'
                          }
                          strokeWidth="1.2"
                        />
                        <circle cx={-cardW / 2 + 21} cy={(rowH - 4) / 2} r="4.5" fill={member.colorHex} />
                        <text
                          x={-cardW / 2 + 32}
                          y={(rowH - 4) / 2 + 4}
                          fill="#f8fafc"
                          fontSize="12"
                          fontWeight="800"
                        >
                          {shortPawnName(member.name, 5)}
                        </text>
                        {(isMemberMe || isMemberActive || rowPickable) && (
                          <text
                            x={cardW / 2 - 16}
                            y={(rowH - 4) / 2 + 3.5}
                            textAnchor="end"
                            fill={
                              rowPickable
                                ? '#fda4af'
                                : isMemberActive
                                  ? '#fde047'
                                  : '#67e8f9'
                            }
                            fontSize="10.5"
                            fontWeight="900"
                          >
                            {rowPickable ? '点选' : isMemberMe ? '我' : '⚡行动'}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              )}
            </g>
          );
        })}

        {/* Upgraded real-time 2.5D Card Action VFX */}
        {beam && (() => {
          const p1 = tilePoint(beam.fromTileIndex);
          const p2 = tilePoint(beam.toTileIndex);
          const fromPlayer = view.players.find((p) => p.id === beam.fromPlayerId);
          const casterHex = fromPlayer?.colorHex ?? beam.accentHex;
          const accent = beam.blockedBy === 'shield' ? '#38bdf8' : beam.accentHex;
          const isSelfOrAll = beam.targetScope === 'self' || beam.targetScope === 'all';
          const isBoomerang = beam.vfx === 'snatch';

          if (beam.targetScope === 'all') {
            return (
              <g key={beam.id}>
                <circle cx="800" cy="450" r="140" fill="none" stroke={accent} strokeWidth="8" strokeOpacity="0.8">
                  <animate attributeName="r" from="60" to="560" dur="1.3s" repeatCount="2" />
                  <animate attributeName="stroke-opacity" from="0.9" to="0" dur="1.3s" repeatCount="2" />
                </circle>
                <ellipse cx={p1.x} cy={p1.y - 8} rx="34" ry="16" fill={casterHex} fillOpacity="0.3" stroke="#fef08a" strokeWidth="3.5" />
                {beam.extraTargetIds?.map((tid) => {
                  const tp = view.players.find((p) => p.id === tid);
                  if (!tp || tid === beam.fromPlayerId) return null;
                  const pt = tilePoint(tp.position);
                  const mx = (p1.x + pt.x) / 2;
                  const my = Math.min(p1.y, pt.y) - 90;
                  return (
                    <path
                      key={tid}
                      d={`M ${p1.x} ${p1.y - 22} Q ${mx} ${my} ${pt.x} ${pt.y - 22}`}
                      fill="none"
                      stroke={accent}
                      strokeWidth="5"
                      strokeDasharray="12 10"
                      strokeLinecap="round"
                      className="drag-aim-flow"
                    />
                  );
                })}
                <g transform="translate(800 430)">
                  <rect x="-150" y="-26" width="300" height="44" rx="14" fill="rgba(12,16,30,0.92)" stroke={accent} strokeWidth="2.6" />
                  <text y="-6" textAnchor="middle" fill="#fef08a" fontSize="13.5" fontWeight="900">
                    {beam.icon} {beam.fromPlayerName} · 【{beam.label}】
                  </text>
                  <text y="11" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="800">
                    {beam.effectSummary}
                  </text>
                </g>
              </g>
            );
          }

          if (isSelfOrAll || (p1.x === p2.x && p1.y === p2.y)) {
            const sameTileTarget =
              beam.targetScope !== 'self' &&
              beam.toPlayerName &&
              beam.toPlayerId !== beam.fromPlayerId;
            return (
              <g key={beam.id}>
                <circle cx={p1.x} cy={p1.y - 22} r="28" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="4">
                  <animate attributeName="r" values="20;58;20" dur="1.6s" repeatCount="indefinite" />
                  <animate attributeName="stroke-opacity" values="0.95;0.2;0.95" dur="1.6s" repeatCount="indefinite" />
                </circle>
                <ellipse cx={p1.x} cy={p1.y - 8} rx="32" ry="15" fill="none" stroke="#fef08a" strokeWidth="3.5" />
                <g transform={`translate(${Math.max(240, Math.min(1360, p1.x))} ${Math.max(96, p1.y - 102)})`}>
                  <rect x="-152" y="-24" width="304" height="42" rx="13" fill="rgba(12,16,30,0.92)" stroke={accent} strokeWidth="2.5" />
                  <text y="-5" textAnchor="middle" fill="#fef08a" fontSize="13" fontWeight="900">
                    {sameTileTarget
                      ? `${beam.icon} ${beam.fromPlayerName} ➔ ${beam.toPlayerName} · ${beam.label}`
                      : `${beam.icon} ${beam.fromPlayerName} · 【${beam.label}】`}
                  </text>
                  <text y="11" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="800">
                    {beam.effectSummary}
                  </text>
                </g>
              </g>
            );
          }

          const sx = p1.x;
          const sy = p1.y - 22;
          const ex = p2.x;
          const ey = p2.y - 22;
          const mx = (sx + ex) / 2;
          const my = Math.max(46, Math.min(sy, ey) - (beam.targetScope === 'tile' ? 145 : 95));
          const pathD = `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`;
          const revPathD = `M ${ex} ${ey} Q ${mx} ${my} ${sx} ${sy}`;
          const ang = (Math.atan2(ey - my, ex - mx) * 180) / Math.PI;
          const labelX = Math.max(240, Math.min(1360, mx));
          const labelY = Math.max(90, (sy + 2 * my + ey) / 4 - 28);

          return (
            <g key={beam.id}>
              <ellipse cx={p1.x} cy={p1.y - 8} rx="30" ry="14" fill={casterHex} fillOpacity="0.28" stroke={casterHex} strokeWidth="3.2" />
              <ellipse cx={p2.x} cy={p2.y - 8} rx="36" ry="17" fill={accent} fillOpacity="0.34" stroke="#fef08a" strokeWidth="3.5" />
              <circle cx={ex} cy={ey} r="14" fill="none" stroke={accent} strokeWidth="4.5" strokeOpacity="0">
                <animate attributeName="r" begin="0.72s" from="10" to="68" dur="0.9s" fill="freeze" />
                <animate attributeName="stroke-opacity" begin="0.72s" from="0.98" to="0" dur="0.9s" fill="freeze" />
              </circle>

              <path d={pathD} fill="none" stroke={accent} strokeWidth="14" strokeOpacity="0.3" strokeLinecap="round" />
              <path d={pathD} fill="none" stroke={accent} strokeWidth="5.5" strokeLinecap="round" />
              <path
                d={pathD}
                fill="none"
                stroke="#ffffff"
                strokeWidth="3"
                strokeDasharray="11 13"
                strokeLinecap="round"
                className="drag-aim-flow"
              />

              <g transform={`translate(${ex} ${ey}) rotate(${ang})`}>
                <polygon points="8,0 -13,-10 -7,0 -13,10" fill="#fef08a" stroke="#0f172a" strokeWidth="2.2" />
              </g>

              <g>
                <circle r="15" fill="#0f172a" fillOpacity="0.9" stroke={accent} strokeWidth="3" />
                <text y="5" textAnchor="middle" fontSize="15">
                  {beam.icon}
                </text>
                <animateMotion dur="0.72s" fill="freeze" path={pathD} />
              </g>
              {isBoomerang && (
                <g opacity="0">
                  <set attributeName="opacity" to="1" begin="0.72s" />
                  <circle r="13" fill="#0f172a" stroke="#facc15" strokeWidth="2.8" />
                  <text y="4.5" textAnchor="middle" fontSize="13">🃏</text>
                  <animateMotion begin="0.72s" dur="0.62s" fill="freeze" path={revPathD} />
                </g>
              )}

              <g transform={`translate(${labelX} ${labelY})`}>
                <rect x="-152" y="-26" width="304" height="44" rx="13" fill="rgba(12,16,30,0.93)" stroke={accent} strokeWidth="2.6" />
                <text y="-6" textAnchor="middle" fill="#fef08a" fontSize="12.5" fontWeight="900">
                  {beam.icon} {beam.fromPlayerName} ➔ {beam.toPlayerName ?? ''} · {beam.label}
                </text>
                <text y="11" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="800">
                  {beam.effectSummary}
                </text>
              </g>
            </g>
          );
        })()}
      </svg>
    </div>
  );
});
