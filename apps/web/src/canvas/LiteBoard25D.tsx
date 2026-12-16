import type { BoardTile, ClientGameView, PlayerPublicView } from '@cataclysm/shared';
import { BoardArt } from './BoardArt';
import { tilePoint, type TableTheme } from './themes';

interface LiteBoard25DProps {
  view: ClientGameView;
  theme: TableTheme;
  canPickPlayer: boolean;
  onPickPlayer?: (p: PlayerPublicView) => void;
  onHoverTile: (t: BoardTile | null) => void;
  onPinTile: (t: BoardTile) => void;
}

export function LiteBoard25D({
  view,
  theme,
  canPickPlayer,
  onPickPlayer,
  onHoverTile,
  onPinTile,
}: LiteBoard25DProps) {
  const goalIdx = view.config.goalTileIndex ?? 41;
  const mePriv = view.me;
  const myPub = mePriv ? view.players.find((p) => p.id === mePriv.playerId) : null;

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
      <BoardArt theme={theme} hover={onHoverTile} inspect={onPinTile} />
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 940 580"
        aria-hidden="true"
      >
        {/* Night dim overlay */}
        {view.timeOfDay === 'NIGHT' && (
          <rect x="0" y="0" width="940" height="580" fill="#0b1026" opacity="0.38" />
        )}

        {/* D20 numeric text on SVG corner die */}
        <text
          x="817"
          y="466"
          textAnchor="middle"
          fill="#fff6cf"
          fontSize="21"
          fontWeight="900"
          transform="rotate(12 817 458)"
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

        {/* Alive player pawns */}
        {[...byTile.entries()].map(([tileIdx, group]) => {
          const base = tilePoint(tileIdx);
          return group.map((player, idx) => {
            const spread = group.length === 1 ? 0 : (idx - (group.length - 1) / 2) * 18;
            const px = base.x + spread;
            const py = base.y - 14 + (idx % 2) * 5;
            const isActive = view.activePlayerId === player.id;
            const pickable = canPickPlayer && player.id !== mePriv?.playerId && player.isAlive;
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
                {pickable && (
                  <ellipse cy="3" rx="20" ry="10" fill="#f43f5e" fillOpacity="0.35" stroke="#fda4af" strokeWidth="2.5" />
                )}
                {isActive && (
                  <ellipse cy="3" rx="17" ry="8.5" fill="#facc15" fillOpacity="0.35" stroke="#fef08a" strokeWidth="2.5" />
                )}
                <ellipse cy="3" rx="10" ry="5" fill="#000" fillOpacity="0.45" />
                <polygon points="-9,1 9,1 5,-19 -5,-19" fill={player.colorHex} stroke="#fff" strokeWidth="1.6" />
                <circle cy="-24" r="7" fill={player.colorHex} stroke="#fff" strokeWidth="1.6" />
                {player.hasShield && (
                  <circle cy="-14" r="16" fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeOpacity="0.88" />
                )}
                <text
                  y="-34"
                  textAnchor="middle"
                  fill={isActive ? '#fef08a' : '#fff'}
                  fontSize="11"
                  fontWeight="900"
                  stroke="#111827"
                  strokeWidth="3"
                  paintOrder="stroke"
                >
                  {group.length > 1 ? player.name.replace(/^AI·/, '').slice(0, 1) : player.name.slice(0, 5)}
                </text>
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
