import { memo } from 'react';
import { BOARD_TILES, SUMMIT_TILE_INDEX, type BoardTile, type TileType } from '@cataclysm/shared';
import {
  ArrowUpRight,
  Castle,
  Coins,
  Copy,
  Crown,
  Flame,
  Gem,
  Shield,
  Sparkles,
  TowerControl,
} from 'lucide-react';
import winterPeakBg from '../assets/winter_iron_peak_25d.jpg';
import { BOARD_PALETTE, LITE_SIREN_POS, tilePoint } from './themes';
import type { SeasonClimateSpec } from './climateSystem';

const SYMBOLS: Record<TileType, typeof Castle> = {
  start: ArrowUpRight,
  gold: Coins,
  draw: Copy,
  rent: TowerControl,
  event: Sparkles,
  maze_slot: Castle,
  altar: Gem,
  shop: Shield,
  hazard: Flame,
  summit: Crown,
};

const TIER_STONE_STYLE = [
  { slab: '#36443f', bevel: '#b9955e', side: '#19211f' }, // 0: 黑松苔谷
  { slab: '#465260', bevel: '#c8a369', side: '#1d242e' }, // 1: 峭壁古堡
  { slab: '#372b2a', bevel: '#db7a38', side: '#191213' }, // 2: 黑曜熔隙
  { slab: '#4f6d88', bevel: '#cde7fa', side: '#203244' }, // 3: 寒霜冰脊
  { slab: '#9dbbd6', bevel: '#f5fbff', side: '#3d5670' }, // 4: 凛冬雪巅
] as const;

const LEAF_COLORS = ['#f59e0b', '#ea580c', '#dc2626', '#fbbf24'] as const;

function diamondPoints(rx: number, ry: number, dy = 0): string {
  return `0,${-ry + dy} ${rx},${dy} 0,${ry + dy} ${-rx},${dy}`;
}

export const BoardArt = memo(function BoardArt({
  seasonSpec,
  hover,
  inspect,
  onClear,
}: {
  seasonSpec: SeasonClimateSpec;
  hover: (t: BoardTile | null) => void;
  inspect: (t: BoardTile) => void;
  onClear?: () => void;
}) {
  const pathPoints = BOARD_TILES.map((t) => {
    const pt = tilePoint(t.index);
    return `${pt.x},${pt.y}`;
  }).join(' ');

  const isWinterBlizzard = seasonSpec.snowIntensity >= 0.8;

  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      aria-label={`创界山凛冬铁峰 60 格史诗 2.5D 棋盘（${seasonSpec.badgeText}）`}
      onClick={() => onClear?.()}
    >
      <defs>
        <radialGradient id="summitIcePulse" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#d4f4ff" stopOpacity="0.9" />
          <stop offset="50%" stopColor="#7cc8f8" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#7cc8f8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="campfireGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffb347" stopOpacity="0.72" />
          <stop offset="55%" stopColor="#ff6a1a" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ff6a1a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="alarmAura">
          <stop offset="0%" stopColor="#ff3b3b" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#ef4444" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ff3b3b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="spindriftSweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#eef8ff" stopOpacity="0" />
          <stop offset="30%" stopColor="#f5fbff" stopOpacity="0.48" />
          <stop offset="70%" stopColor="#d8eeff" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#d8eeff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="summerRay" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff1b8" stopOpacity="0" />
          <stop offset="40%" stopColor="#ffe599" stopOpacity="0.36" />
          <stop offset="100%" stopColor="#ffe599" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Master Painted Scheme-A Mountain Artwork with Smooth Seasonal Color Grading */}
      <image
        href={winterPeakBg}
        x="0"
        y="0"
        width="1600"
        height="900"
        preserveAspectRatio="xMidYMid slice"
        style={{
          filter: seasonSpec.canvasFilter,
          transition: 'filter 1.6s ease',
        }}
      />

      {/* Atmospheric Seasonal Color Wash + Summer Sunbeams / Storm Lightning (always BEHIND tiles!) */}
      <g pointerEvents="none">
        <foreignObject x="0" y="0" width="1600" height="900">
          <div
            style={{
              width: '100%',
              height: '100%',
              background: seasonSpec.overlayTint,
              opacity: seasonSpec.overlayOpacity,
              transition: 'background 1.6s ease, opacity 1.6s ease',
            }}
          />
        </foreignObject>

        {/* Summer Warm Golden Sunbeams + Periodic Distant Mountain Lightning */}
        {seasonSpec.lightningIntensity > 0 && (
          <>
            <polygon points="240,0 560,0 920,440 520,440" fill="url(#summerRay)" opacity="0.65" />
            <rect
              className="summer-lightning-25d"
              x="0"
              y="0"
              width="1600"
              height="480"
              fill="#dff0ff"
              opacity="0"
            />
          </>
        )}

        {/* Flickering campfire & castle braziers warm glow */}
        <circle className="peak-light" cx="674" cy="668" r="56" fill="url(#campfireGlow)" />
        <circle className="peak-light" cx="512" cy="534" r="34" fill="url(#campfireGlow)" />
        <circle className="peak-light" cx="1078" cy="596" r="32" fill="url(#campfireGlow)" />

        {/* Summit Ice-Crown Sanctuary cold ethereal pulse & blowing spindrift */}
        <circle className="peak-light" cx="802" cy="152" r="78" fill="url(#summitIcePulse)" />
        <g style={{ opacity: seasonSpec.spindriftOpacity, transition: 'opacity 1.5s ease' }}>
          <ellipse
            className="spindrift-25d"
            cx="940"
            cy="145"
            rx="185"
            ry="24"
            transform="rotate(-11 940 145)"
            fill="url(#spindriftSweep)"
          />
          <ellipse
            className="spindrift-25d"
            cx="885"
            cy="192"
            rx="150"
            ry="18"
            transform="rotate(-7 885 192)"
            fill="url(#spindriftSweep)"
            style={{ animationDelay: '-2.4s' }}
          />
        </g>

        {/* Red Alarm Strobe Halo anchored directly onto the painted bottom-right crimson lantern */}
        <circle
          className="alarm-lamp"
          cx={LITE_SIREN_POS.x}
          cy={LITE_SIREN_POS.y}
          r="95"
          fill="url(#alarmAura)"
          opacity="0"
        />

        {/* Subtle Carved Bronze & Ice Connecting Climb Trail beneath the 60 Stones */}
        <polyline
          points={pathPoints}
          fill="none"
          stroke="#070c14"
          strokeWidth="12"
          strokeLinejoin="round"
          strokeLinecap="round"
          opacity="0.48"
        />
        <polyline
          points={pathPoints}
          fill="none"
          stroke="#dfb97d"
          strokeWidth="3.2"
          strokeDasharray="6 8"
          strokeLinejoin="round"
          strokeLinecap="round"
          opacity="0.72"
        />
      </g>

      {/* 60 Interactive Carved Isometric Forged-Stone Stepping Tiles (Always unobstructed on top of terrain!) */}
      {BOARD_TILES.map((t) => {
        const pt = tilePoint(t.index);
        const face = BOARD_PALETTE.faces[t.type];
        const stone = TIER_STONE_STYLE[pt.tierIndex] ?? TIER_STONE_STYLE[0];
        const Icon = SYMBOLS[t.type];
        const isSummit = t.index === SUMMIT_TILE_INDEX;
        const rx = (isSummit ? 42 : 30) * pt.scale;
        const ry = (isSummit ? 21 : 15) * pt.scale;
        const depth = (isSummit ? 9 : 6.5) * pt.scale;
        const innerRx = rx - 4.2 * pt.scale;
        const innerRy = ry - 2.3 * pt.scale;

        return (
          <g
            key={t.index}
            className="tile-art"
            transform={`translate(${pt.x} ${pt.y})`}
            tabIndex={0}
            role="button"
            aria-label={`第${t.stepNumber}格 ${t.label}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inspect(t);
              }
            }}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') hover(t);
            }}
            onPointerLeave={() => hover(null)}
            onClick={(e) => {
              e.stopPropagation();
              inspect(t);
            }}
          >
            {/* Soft contact shadow onto the painted cliff rock */}
            <ellipse cy={depth + 3} rx={rx * 1.04} ry={ry * 0.92} fill="#04070c" opacity="0.58" />

            {/* 3D Extruded Stone Slab Sides */}
            <polygon
              points={`${-rx},0 0,${ry} ${rx},0 ${rx},${depth} 0,${ry + depth} ${-rx},${depth}`}
              fill={stone.side}
              stroke="#080c12"
              strokeWidth="1.2"
            />

            {/* Forged-Stone & Antique-Bronze Outer Diamond Rim */}
            <polygon
              points={diamondPoints(rx, ry)}
              fill={stone.slab}
              stroke={stone.bevel}
              strokeWidth={isSummit ? 2.4 : 1.7}
              strokeLinejoin="round"
            />

            {/* Recessed Jewel-Toned Medieval Enamel Center */}
            <polygon
              points={diamondPoints(innerRx, innerRy)}
              fill={face}
              fillOpacity={isSummit ? 0.96 : 0.9}
              stroke="#0d131d"
              strokeWidth="1"
            />

            {/* Cold Specular Upper Rim Highlight */}
            <polyline
              points={`${-innerRx * 0.72},${-innerRy * 0.14} 0,${-innerRy * 0.88} ${innerRx * 0.72},${-innerRy * 0.14}`}
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.3"
              opacity="0.34"
            />

            {/* Crisp Icon + High-Contrast Step Number */}
            <g color={isSummit ? '#0e2438' : '#faf4e6'}>
              <Icon
                x={-16 * pt.scale}
                y={-5.5 * pt.scale}
                width={11.5 * pt.scale}
                height={11.5 * pt.scale}
                strokeWidth={2.5}
              />
              <text
                x={6.5 * pt.scale}
                y={4.2 * pt.scale}
                fill="currentColor"
                textAnchor="middle"
                fontWeight="900"
                fontSize={(isSummit ? 15.5 : 13.8) * pt.scale}
                fontFamily="Arial, sans-serif"
                stroke={isSummit ? '#eef8ff' : '#070b12'}
                strokeWidth="3"
                paintOrder="stroke"
              >
                {t.stepNumber}
              </text>
            </g>
          </g>
        );
      })}

      {/* Live Seasonal Weather Particle Overlay (Rain / Autumn Leaves / Alpine Snowfall) */}
      <g pointerEvents="none">
        {/* Spring Drizzle & Summer Rain Streaks */}
        {seasonSpec.rainIntensity > 0 && (
          <g opacity={seasonSpec.rainIntensity * 0.72}>
            {Array.from({ length: 54 }, (_, i) => {
              const rx = (i * 127 + 31) % 1580;
              const ry = (i * 83 + 17) % 720;
              const len = 26 + (i % 4) * 10;
              const dur = 1.05 + (i % 5) * 0.22;
              const delay = -((i * 0.19) % dur);
              return (
                <line
                  key={`rain_${i}`}
                  className="rain-streak-25d"
                  x1={rx}
                  y1={ry}
                  x2={rx + len * 0.24}
                  y2={ry + len}
                  stroke="#d0efff"
                  strokeWidth={i % 3 === 0 ? 1.8 : 1.2}
                  strokeLinecap="round"
                  style={{
                    animationDuration: `${dur.toFixed(2)}s`,
                    animationDelay: `${delay.toFixed(2)}s`,
                  }}
                />
              );
            })}
          </g>
        )}

        {/* Autumn Windblown Golden & Crimson Falling Leaves */}
        {seasonSpec.leafIntensity > 0 && (
          <g opacity={seasonSpec.leafIntensity * 0.92}>
            {Array.from({ length: 34 }, (_, i) => {
              const lx = (i * 151 + 29) % 1460;
              const ly = 260 + ((i * 79 + 43) % 520);
              const col = LEAF_COLORS[i % LEAF_COLORS.length];
              const dur = 5.4 + (i % 5) * 1.1;
              const delay = -((i * 0.67) % dur);
              return (
                <ellipse
                  key={`leaf_${i}`}
                  className="autumn-leaf-25d"
                  cx={lx}
                  cy={ly}
                  rx={6.5}
                  ry={3.4}
                  fill={col}
                  stroke="#451a03"
                  strokeWidth="0.7"
                  style={{
                    animationDuration: `${dur.toFixed(1)}s`,
                    animationDelay: `${delay.toFixed(2)}s`,
                  }}
                />
              );
            })}
          </g>
        )}

        {/* Summit Snowfall (always active near peak; surges to full-screen blizzard in Winter!) */}
        {Array.from({ length: isWinterBlizzard ? 64 : 26 }, (_, i) => {
          const sx = isWinterBlizzard ? (i * 137 + 41) % 1560 : 480 + ((i * 97 + 23) % 640);
          const sy = isWinterBlizzard ? (i * 71 + 19) % 680 : (i * 37 + 15) % 270;
          const r = i % 5 === 0 ? 3.3 : i % 2 === 0 ? 2.2 : 1.4;
          const dur = (isWinterBlizzard ? 4.4 : 6.2) + (i % 6) * 0.95;
          const delay = -((i * 0.73) % dur);
          return (
            <circle
              key={`snow_${i}`}
              className="snow-flake-25d"
              cx={sx}
              cy={sy}
              r={r}
              fill="#f0f8ff"
              opacity={(i % 3 === 0 ? 0.86 : 0.54) * (isWinterBlizzard ? 1 : 0.75)}
              style={{
                animationDuration: `${dur.toFixed(1)}s`,
                animationDelay: `${delay.toFixed(2)}s`,
              }}
            />
          );
        })}
      </g>
    </svg>
  );
});
