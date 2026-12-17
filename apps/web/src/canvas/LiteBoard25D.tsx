import { useId } from 'react';
import type { BoardTile, ClientGameView, PlayerPublicView } from '@cataclysm/shared';
import { BoardArt } from './BoardArt';
import { LITE_D20_POS, tilePoint } from './themes';
import { buildPawnStyleMap, computeTileSlots25D, shortPawnName } from './pawnStyles';
import { PawnFigureSvg25D } from './PawnAvatarSvg';

interface LiteBoard25DProps {
  view: ClientGameView;
  canPickPlayer: boolean;
  onPickPlayer?: (p: PlayerPublicView) => void;
  onHoverTile: (t: BoardTile | null) => void;
  onPinTile: (t: BoardTile) => void;
}

export function LiteBoard25D({
  view,
  canPickPlayer,
  onPickPlayer,
  onHoverTile,
  onPinTile,
}: LiteBoard25DProps) {
  const beamGradId = useId();
  const goalIdx = view.config.goalTileIndex ?? 41;
  const mePriv = view.me;
  const myPlayerId = mePriv?.playerId ?? null;
  const myPub = mePriv ? view.players.find((p) => p.id === mePriv.playerId) : null;
  const styleMap = buildPawnStyleMap(view.players);

  const reachableTiles: number[] = [];
  if (mePriv?.canPlayDayAction && !mePriv.dayHasActedPrimary && myPub?.isAlive && !myPub.isRooted) {
    const minS = myPub.isCursedDice ? 1 : 2;
    const maxS = myPub.isCursedDice ? 2 : 6;
    for (let s = minS; s <= maxS; s++) {
      reachableTiles.push(Math.min(goalIdx, myPub.position + s));
    }
  }

  const byTile = new Map<number, PlayerPublicView[]>();
  for (const p of view.players) {
    if (!p.isAlive) continue;
    const list = byTile.get(p.position) ?? [];
    list.push(p);
    byTile.set(p.position, list);
  }

  const beam =
    view.lastActionBeam && Date.now() - view.lastActionBeam.timestamp < 1900
      ? view.lastActionBeam
      : null;

  return (
    <div className="relative h-full w-full">
      <BoardArt hover={onHoverTile} inspect={onPinTile} />
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 940 580"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={beamGradId} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.42" />
            <stop offset="45%" stopColor="#22d3ee" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Night dim overlay */}
        {view.timeOfDay === 'NIGHT' && (
          <rect x="0" y="0" width="940" height="580" fill="#0b1026" opacity="0.38" />
        )}

        {/* D20 numeric text on SVG astrolabe die */}
        <text
          x={LITE_D20_POS.x}
          y={LITE_D20_POS.y + 5}
          textAnchor="middle"
          fill="#fff6cf"
          fontSize="14"
          fontWeight="900"
          stroke="#10253f"
          strokeWidth="2.5"
          paintOrder="stroke"
        >
          {view.lastDiceRoll?.rawRoll ?? 20}
        </text>

        {/* Reachable tiles highlight */}
        {reachableTiles.map((idx) => {
          const pt = tilePoint(idx);
          const dyn = view.tiles[idx];
          const danger = Boolean(dyn?.hasDarkRift || dyn?.hasMazeWall);
          return (
            <ellipse
              key={`reach_${idx}`}
              cx={pt.x}
              cy={pt.y - 6}
              rx={28}
              ry={14}
              fill={danger ? '#f43f5e' : '#38bdf8'}
              fillOpacity="0.24"
              stroke={danger ? '#fda4af' : '#7dd3fc'}
              strokeWidth="2.5"
            />
          );
        })}

        {/* Short lesson goal flag */}
        {goalIdx < 41 && (() => {
          const g = tilePoint(goalIdx);
          return (
            <g transform={`translate(${g.x} ${g.y - 16})`}>
              <ellipse rx="30" ry="15" fill="#facc15" fillOpacity="0.25" stroke="#fef08a" strokeWidth="2.5" />
              <text
                y="-12"
                textAnchor="middle"
                fill="#fef08a"
                fontSize="13"
                fontWeight="900"
                stroke="#111827"
                strokeWidth="3"
                paintOrder="stroke"
              >
                🏁终点
              </text>
            </g>
          );
        })()}

        {/* Tile dynamic markers */}
        {Object.entries(view.tiles).map(([k, dyn]) => {
          const idx = Number(k);
          if (!dyn.hasMazeWall && !dyn.hasDarkRift && !dyn.ghostPrankBy && !dyn.ownerPlayerId) return null;
          const pt = tilePoint(idx);
          const owner = dyn.ownerPlayerId ? view.players.find((p) => p.id === dyn.ownerPlayerId) : null;
          return (
            <g key={`dyn_${idx}`} transform={`translate(${pt.x} ${pt.y})`}>
              {dyn.hasMazeWall && (
                <rect x="-18" y="-28" width="36" height="22" rx="4" fill="#ea580c" stroke="#ffedd5" strokeWidth="2" />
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

        {/* Alive player pawns (distinct silhouettes + self beacon + overlap stagger) */}
        {[...byTile.entries()].map(([tileIdx, rawGroup]) => {
          const base = tilePoint(tileIdx);
          const sorted = [...rawGroup].sort((a, b) => {
            const aRank = a.id === myPlayerId ? 2 : a.id === view.activePlayerId ? 1 : 0;
            const bRank = b.id === myPlayerId ? 2 : b.id === view.activePlayerId ? 1 : 0;
            return bRank - aRank;
          });
          const slots = computeTileSlots25D(sorted.length);
          const isCrowded = sorted.length >= 2;
          // Paint back-to-front so the local player (and front row) renders on top in SVG order
          const items = sorted
            .map((player, idx) => ({ player, slot: slots[idx] }))
            .sort((a, b) => {
              const aMe = a.player.id === myPlayerId ? 1 : 0;
              const bMe = b.player.id === myPlayerId ? 1 : 0;
              if (aMe !== bMe) return aMe - bMe;
              return a.slot.dy - b.slot.dy;
            });

          return items.map(({ player, slot }) => {
            const px = base.x + slot.dx;
            const py = base.y - 12 + slot.dy;
            const isMe = player.id === myPlayerId;
            const isActive = view.activePlayerId === player.id;
            const pickable = canPickPlayer && player.id !== myPlayerId && player.isAlive;
            const styleDef = styleMap.get(player.id)!;
            const figScale = slot.scale * 0.84 * (isMe ? 1.18 : isActive ? 1.07 : 1);
            const labelText = isMe
              ? isCrowded
                ? `我·${styleDef.label}`
                : `我·${shortPawnName(player.name, 4)}`
              : isCrowded
                ? shortPawnName(player.name, pickable || isActive ? 3 : sorted.length >= 4 ? 1 : 2)
                : shortPawnName(player.name, 5);
            const labelW = Math.max(26, labelText.length * 9 + 14);
            const labelY = isMe ? -58 : -44 - slot.labelLift;

            return (
              <g
                key={player.id}
                transform={`translate(${px} ${py})`}
                style={{
                  transition: 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)',
                  pointerEvents: pickable ? 'auto' : 'none',
                  cursor: pickable ? 'pointer' : 'default',
                }}
                onClick={pickable ? () => onPickPlayer?.(player) : undefined}
              >
                {isMe && (
                  <>
                    <polygon
                      points="-14,3 14,3 9,-72 -9,-72"
                      fill={`url(#${beamGradId})`}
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
                  <ellipse cy="3" rx={21 * figScale} ry={10 * figScale} fill="#f43f5e" fillOpacity="0.36" stroke="#fda4af" strokeWidth="2.5" />
                )}
                {isActive && (
                  <ellipse
                    cy="3"
                    rx={(isMe ? 24 : 18) * figScale}
                    ry={(isMe ? 11.5 : 8.5) * figScale}
                    fill="#facc15"
                    fillOpacity={isMe ? '0.16' : '0.35'}
                    stroke="#fef08a"
                    strokeWidth="2.5"
                  />
                )}
                <ellipse cy="3" rx={11 * figScale} ry={5 * figScale} fill="#000" fillOpacity="0.48" />
                <g transform={`scale(${figScale})`}>
                  <PawnFigureSvg25D styleId={styleDef.id} colorHex={player.colorHex} />
                </g>
                {player.hasShield && (
                  <circle cy={-16 * figScale} r={18 * figScale} fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeOpacity="0.88" />
                )}
                {isMe && (
                  <polygon
                    className="pawn-beacon-25d"
                    points="0,-46 -6,-55 6,-55"
                    fill={isActive ? '#fef08a' : '#67e8f9'}
                    stroke="#083344"
                    strokeWidth="1.4"
                  />
                )}
                <g transform={`translate(0 ${labelY})`}>
                  <rect
                    x={-labelW / 2}
                    y="-12"
                    width={labelW}
                    height="15"
                    rx="7.5"
                    fill={
                      isMe
                        ? isActive
                          ? '#422006'
                          : '#083344'
                        : pickable
                          ? '#4c0519'
                          : isActive
                            ? '#301c08'
                            : 'rgba(12,16,28,0.88)'
                    }
                    stroke={
                      isMe
                        ? isActive
                          ? '#fde047'
                          : '#22d3ee'
                        : pickable
                          ? '#fb7185'
                          : isActive
                            ? '#fde047'
                            : 'rgba(255,255,255,0.3)'
                    }
                    strokeWidth={isMe ? '1.6' : '1'}
                  />
                  <circle cx={-labelW / 2 + 6} cy="-4.5" r="2.6" fill={player.colorHex} />
                  <text
                    x="3.5"
                    y="-1.2"
                    textAnchor="middle"
                    fill={isMe ? (isActive ? '#fef08a' : '#cffafe') : isActive ? '#fef08a' : '#f8fafc'}
                    fontSize={isMe ? '9.5' : isCrowded ? '8.5' : '9.5'}
                    fontWeight="900"
                  >
                    {labelText}
                  </text>
                </g>
              </g>
            );
          });
        })}

        {/* Action beam */}
        {beam && (() => {
          const fromP = view.players.find((p) => p.id === beam.fromPlayerId);
          const toP = view.players.find((p) => p.id === beam.toPlayerId);
          if (!fromP || !toP) return null;
          const p1 = tilePoint(fromP.position);
          const p2 = tilePoint(toP.position);
          const mx = (p1.x + p2.x) / 2;
          const my = Math.min(p1.y, p2.y) - 65;
          return (
            <g>
              <path
                d={`M ${p1.x} ${p1.y - 18} Q ${mx} ${my} ${p2.x} ${p2.y - 18}`}
                fill="none"
                stroke={beam.colorHex}
                strokeWidth="4"
                strokeLinecap="round"
              />
              <text
                x={mx}
                y={my + 10}
                textAnchor="middle"
                fill="#fef08a"
                fontSize="13"
                fontWeight="900"
                stroke="#0f172a"
                strokeWidth="3.5"
                paintOrder="stroke"
              >
                ⚡ {beam.label}
              </text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
}
