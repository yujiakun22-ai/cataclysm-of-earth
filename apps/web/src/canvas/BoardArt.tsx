import { memo } from 'react';
import { BOARD_TILES, SUMMIT_TILE_INDEX, type BoardTile, type TileType } from '@cataclysm/shared';
import {
  ArrowUpRight,
  Castle,
  Coins,
  Copy,
  Flame,
  Gem,
  House,
  ShoppingBag,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { BOARD_PALETTE, LITE_D20_POS, SPIRE_TIERS, tilePoint } from './themes';

const SYMBOLS: Record<TileType, typeof House> = {
  start: ArrowUpRight,
  gold: Coins,
  draw: Copy,
  rent: House,
  event: Sparkles,
  maze_slot: Castle,
  altar: Gem,
  shop: ShoppingBag,
  hazard: Flame,
  summit: Trophy,
};

function SpireBackdrop() {
  const pathPoints = BOARD_TILES.map((t) => {
    const pt = tilePoint(t.index);
    return `${pt.x},${pt.y}`;
  }).join(' ');

  return (
    <g pointerEvents="none">
      {/* Twilight-indigo to sunset-gold sky gradient */}
      <rect width="940" height="580" fill="url(#spireSky)" />
      {/* Warm left-horizon sunrise/sunset glow */}
      <ellipse cx="145" cy="255" rx="340" ry="215" fill="url(#sunGlow)" />

      {/* Subtle twinkling starfield across upper sky & lower abyss */}
      {Array.from({ length: 88 }, (_, i) => {
        const cx = (i * 89 + 29) % 928;
        const cy = i < 58 ? (i * 47 + 13) % 210 : 385 + ((i * 61 + 17) % 188);
        const r = i % 7 === 0 ? 1.9 : i % 3 === 0 ? 1.25 : 0.85;
        return (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={r}
            fill={i % 4 === 0 ? '#ffe7ad' : '#dbe8ff'}
            opacity={i % 5 === 0 ? 0.82 : 0.4}
          />
        );
      })}

      {/* Billowing distant cloud banks flanking the horizon */}
      <g opacity="0.72">
        {[
          [55, 290, 120, 48, '#ffdcb3'],
          [165, 315, 138, 52, '#f9cfa4'],
          [270, 345, 110, 40, '#d8b7b0'],
          [72, 395, 150, 56, '#c7aed0'],
          [885, 285, 130, 50, '#787ba8'],
          [775, 325, 136, 52, '#696c9a'],
          [845, 408, 155, 58, '#555885'],
          [140, 495, 180, 62, '#4a4d78'],
          [790, 500, 185, 62, '#3d416a'],
          [470, 548, 320, 64, '#242950'],
        ].map(([cx, cy, rx, ry, fill], idx) => (
          <ellipse
            key={idx}
            cx={cx as number}
            cy={cy as number}
            rx={rx as number}
            ry={ry as number}
            fill={fill as string}
            opacity="0.58"
          />
        ))}
      </g>

      {/* Descending golden divine god-rays */}
      <g opacity="0.45">
        <polygon points="418,0 522,0 605,210 335,210" fill="url(#godRay)" />
        <polygon points="444,0 496,0 545,190 395,190" fill="url(#godRay)" />
      </g>

      {/* Recessed circular dark-walnut & burnished-brass astrolabe compass ring */}
      <g transform="translate(470 468)">
        <ellipse rx="368" ry="102" fill="#090c1d" opacity="0.62" cy="14" />
        <ellipse rx="362" ry="96" fill="url(#brassGrad)" />
        <ellipse rx="350" ry="88" fill="#3a2417" stroke="#f5cf7a" strokeWidth="2.5" />
        <ellipse rx="312" ry="74" fill="none" stroke="#c89544" strokeWidth="1.6" strokeDasharray="5 7" />
        <ellipse rx="276" ry="62" fill="#101530" stroke="#e9bf68" strokeWidth="3.5" />
        {/* Inner starry abyss vignette inside the astrolabe ring */}
        <ellipse rx="270" ry="58" fill="url(#abyssWell)" />
        {/* Cardinal compass spikes */}
        <polygon points="-392,0 -356,-12 -356,12" fill="#e9bf68" />
        <polygon points="392,0 356,-12 356,12" fill="#e9bf68" />
        <polygon points="0,114 -16,90 16,90" fill="#f2ca74" />
      </g>

      {/* 4 heavy bronze catenary anchor chains */}
      <g fill="none" stroke="#8a632e" strokeWidth="4.5" strokeLinecap="round" strokeDasharray="7 5">
        <path d="M 192 486 Q 238 498 278 446" />
        <path d="M 748 486 Q 702 498 662 446" />
        <path d="M 248 416 Q 282 422 308 398" strokeWidth="3.2" opacity="0.72" />
        <path d="M 692 416 Q 658 422 632 398" strokeWidth="3.2" opacity="0.72" />
      </g>

      {/* Floating jagged inverted mountain underside roots plunging into the abyss */}
      <g>
        <polygon points="244,496 310,542 368,520 422,556 470,566 518,554 574,522 630,540 696,496" fill="#132631" />
        <polygon points="294,496 356,536 410,518 470,558 532,518 586,534 646,496" fill="#1d3b46" />
      </g>

      {/* 6 stacked biome-graded cliff tiers narrowing dramatically skyward */}
      {[
        { yTop: 444, yBot: 504, wTop: 228, wBot: 252, tier: SPIRE_TIERS[0] },
        { yTop: 386, yBot: 446, wTop: 196, wBot: 222, tier: SPIRE_TIERS[1] },
        { yTop: 328, yBot: 388, wTop: 166, wBot: 190, tier: SPIRE_TIERS[2] },
        { yTop: 272, yBot: 330, wTop: 136, wBot: 160, tier: SPIRE_TIERS[3] },
        { yTop: 218, yBot: 274, wTop: 108, wBot: 130, tier: SPIRE_TIERS[4] },
        { yTop: 146, yBot: 220, wTop: 72, wBot: 102, tier: SPIRE_TIERS[5] },
      ].map(({ yTop, yBot, wTop, wBot, tier }) => (
        <g key={tier.index}>
          {/* Main shaded cliff trapezoid */}
          <polygon
            points={`${470 - wBot},${yBot} ${470 - wTop},${yTop} ${470 + wTop},${yTop} ${470 + wBot},${yBot}`}
            fill={tier.rockHex}
            stroke={tier.rockDarkHex}
            strokeWidth="1.6"
          />
          {/* Sunlit left facet */}
          <polygon
            points={`${470 - wBot},${yBot} ${470 - wTop},${yTop} ${470 - wTop * 0.2},${yTop} ${470 - wBot * 0.12},${yBot}`}
            fill={tier.rockLightHex}
            opacity="0.58"
          />
          {/* Deep shadowed right facet */}
          <polygon
            points={`${470 + wTop * 0.32},${yTop} ${470 + wTop},${yTop} ${470 + wBot},${yBot} ${470 + wBot * 0.36},${yBot}`}
            fill={tier.rockDarkHex}
            opacity="0.5"
          />
          {/* Molded cornice / mossy cap rim */}
          <line
            x1={470 - wTop - 4}
            y1={yTop}
            x2={470 + wTop + 4}
            y2={yTop}
            stroke={tier.hasMoss ? tier.capHex : tier.trimHex}
            strokeWidth={tier.hasMoss ? 5 : 3.2}
            strokeLinecap="round"
          />
        </g>
      ))}

      {/* Shimmering cascading waterfalls plunging down tiers into the abyss */}
      <g fill="url(#wfGrad)" opacity="0.86">
        <path d="M 332 390 L 348 390 L 354 532 L 326 532 Z" />
        <path d="M 594 332 L 608 332 L 614 528 L 588 528 Z" />
        <path d="M 402 276 L 414 276 L 418 390 L 398 390 Z" />
        <path d="M 526 222 L 536 222 L 540 330 L 522 330 Z" />
      </g>

      {/* Wispy swirling mid-spire cloud ribbons */}
      <g opacity="0.62">
        <path
          d="M 205 392 Q 250 374 300 390 Q 332 380 356 394 Q 305 408 242 406 Z"
          fill="#fff0da"
        />
        <path
          d="M 735 396 Q 686 378 638 394 Q 608 384 584 398 Q 635 412 698 410 Z"
          fill="#d6d2ea"
        />
        <path
          d="M 290 278 Q 330 264 368 278 Q 330 290 290 278 Z"
          fill="#fff3e2"
        />
        <path
          d="M 648 282 Q 610 268 572 282 Q 610 294 648 282 Z"
          fill="#ded9ee"
        />
        <path
          d="M 358 148 Q 396 136 426 146 Q 392 158 358 148 Z"
          fill="#fff6e8"
        />
        <path
          d="M 582 148 Q 544 136 514 146 Q 548 158 582 148 Z"
          fill="#f2e8f6"
        />
      </g>

      {/* Tier 7 · Summit Crown Golden Sanctuary Temple + Iridescent Rainbow Halo */}
      <g transform="translate(470 116)">
        <ellipse className="peak-light" cy="-74" rx="78" ry="30" fill="url(#rainbowHalo)" />
        <circle className="peak-light" cy="-74" r="30" fill="url(#aura)" opacity="0.72" />
        {/* Petite flanking side pinnacles */}
        {[-52, 52].map((ox) => (
          <g key={ox} transform={`translate(${ox} -12)`}>
            <rect x="-6" y="-26" width="12" height="28" fill="#efe4cf" stroke="#b98947" strokeWidth="1.2" />
            <polygon points="-8,-26 0,-42 8,-26" fill="#f3c559" />
          </g>
        ))}
        {/* Open ivory-and-gold rotunda columns */}
        <rect x="-38" y="-50" width="76" height="8" rx="2" fill="#f2e8d4" stroke="#c89544" strokeWidth="1.5" />
        {[-30, -16, 16, 30].map((cx) => (
          <rect key={cx} x={cx - 3.2} y="-42" width="6.4" height="40" fill="#f5ede0" stroke="#c89544" strokeWidth="1" />
        ))}
        <rect x="-12" y="-36" width="24" height="32" rx="12" fill="#fff0b5" opacity="0.65" />
        {/* Ribbed golden ogee dome + finial */}
        <path d="M -36 -50 Q -32 -76 0 -86 Q 32 -76 36 -50 Z" fill="url(#domeGrad)" stroke="#9e6d21" strokeWidth="1.5" />
        <line x1="0" y1="-86" x2="0" y2="-102" stroke="#ffe599" strokeWidth="2.8" strokeLinecap="round" />
        <circle cy="-90" r="4" fill="#fff3bd" />
      </g>

      {/* Continuous glowing golden guide line connecting tiles 1 -> 42 */}
      <polyline
        points={pathPoints}
        fill="none"
        stroke="#ffe394"
        strokeWidth="5"
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity="0.34"
      />
      <polyline
        points={pathPoints}
        fill="none"
        stroke="#fff3c4"
        strokeWidth="1.8"
        strokeDasharray="4 6"
        opacity="0.68"
      />

      {/* 4 Signature Relic Props on the outer astrolabe ring */}
      {/* Crystal D20 (mid-left, matches LITE_D20_POS) */}
      <g transform={`translate(${LITE_D20_POS.x} ${LITE_D20_POS.y})`}>
        <ellipse cy="22" rx="26" ry="8" fill="#070a18" opacity="0.52" />
        <polygon points="0,-24 22,-10 20,14 0,25 -20,14 -22,-10" fill="#4696cc" stroke="#fde68a" strokeWidth="2" />
        <polygon points="0,-24 -14,9 14,9" fill="#8ad8ff" opacity="0.82" />
        <polygon points="-14,9 -20,14 0,25 20,14 14,9" fill="#235785" />
      </g>

      {/* Red Rotating Alarm Siren (front-left) */}
      <g transform="translate(218 518)">
        <ellipse cy="14" rx="22" ry="7" fill="#070a18" opacity="0.5" />
        <rect x="-18" y="2" width="36" height="12" rx="5" fill="#262938" stroke="#d9aa56" strokeWidth="1.5" />
        <path d="M -13 4 V -6 A 13 13 0 0 1 13 -6 V 4 Q 0 9 -13 4" fill="#c81e3a" stroke="#ff8a7a" strokeWidth="1.5" />
        <circle className="alarm-lamp" r="34" fill="url(#alarmAura)" opacity="0" />
      </g>

      {/* 3 Classic Boat-Shaped Gold Sycee Ingots (front-right) */}
      <g transform="translate(722 520)">
        <ellipse cy="12" rx="28" ry="8" fill="#070a18" opacity="0.5" />
        {[
          [-12, 3],
          [12, 3],
          [0, -9],
        ].map(([ox, oy], idx) => (
          <g key={idx} transform={`translate(${ox} ${oy})`}>
            <path d="M -15 -1 Q -10 10 0 10 Q 10 10 15 -1 Q 6 3 0 3 Q -6 3 -15 -1 Z" fill="#f5b82e" stroke="#7c4a0c" strokeWidth="1.4" />
            <ellipse cy="-2" rx="6.5" ry="5" fill="#ffe07a" />
          </g>
        ))}
      </g>

      {/* Turquoise Bacardi Breezer Glass Bottle (mid-right) */}
      <g transform="translate(758 400) rotate(10)">
        <ellipse cy="28" rx="16" ry="5" fill="#070a18" opacity="0.48" />
        <path d="M -5 -26 H 5 V -8 Q 5 -4 11 2 V 23 Q 0 29 -11 23 V 2 Q -5 -4 -5 -8 Z" fill="#2cc2b8" stroke="#99f6e4" strokeWidth="1.6" />
        <path d="M -10 5 Q 0 8 10 5 V 18 Q 0 21 -10 18 Z" fill="#fef3c7" />
        <rect x="-7" y="-30" width="14" height="6" rx="2" fill="#f0c15a" />
      </g>
    </g>
  );
}

export const BoardArt = memo(function BoardArt({
  hover,
  inspect,
}: {
  hover: (t: BoardTile | null) => void;
  inspect: (t: BoardTile) => void;
}) {
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 940 580" aria-label="创界山七重通天圣峰棋盘">
      <defs>
        <linearGradient id="spireSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#172047" />
          <stop offset="42%" stopColor="#4c4a76" />
          <stop offset="68%" stopColor="#947472" />
          <stop offset="100%" stopColor="#121632" />
        </linearGradient>
        <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffe7b0" stopOpacity="0.92" />
          <stop offset="45%" stopColor="#f3b676" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#f3b676" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="abyssWell" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#1c224a" />
          <stop offset="70%" stopColor="#0e122b" />
          <stop offset="100%" stopColor="#070917" />
        </radialGradient>
        <linearGradient id="brassGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f8dc94" />
          <stop offset="50%" stopColor="#c28e3d" />
          <stop offset="100%" stopColor="#7d541e" />
        </linearGradient>
        <linearGradient id="domeGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff1b0" />
          <stop offset="52%" stopColor="#f2be4c" />
          <stop offset="100%" stopColor="#b0741a" />
        </linearGradient>
        <linearGradient id="godRay" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe7a8" stopOpacity="0" />
          <stop offset="40%" stopColor="#ffe59e" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffe59e" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="wfGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d8f9ff" stopOpacity="0.95" />
          <stop offset="65%" stopColor="#7cdcf2" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#b6f1ff" stopOpacity="0.1" />
        </linearGradient>
        <radialGradient id="rainbowHalo" cx="50%" cy="50%" r="50%">
          <stop offset="30%" stopColor="#fff4b8" stopOpacity="0" />
          <stop offset="52%" stopColor="#ffe484" stopOpacity="0.72" />
          <stop offset="64%" stopColor="#6cf2c8" stopOpacity="0.62" />
          <stop offset="76%" stopColor="#6eb4ff" stopOpacity="0.58" />
          <stop offset="88%" stopColor="#c07cff" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#c07cff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="aura">
          <stop stopColor="#fff1b0" />
          <stop offset="1" stopColor="#fff1b0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="alarmAura">
          <stop stopColor="#ff3b3b" />
          <stop offset="1" stopColor="#ff3b3b" stopOpacity="0" />
        </radialGradient>
      </defs>

      <SpireBackdrop />

      {/* 42 beveled stone-and-brass stepping tiles ascending the 7 tiers */}
      {BOARD_TILES.map((t) => {
        const { x, y } = tilePoint(t.index);
        const face = BOARD_PALETTE.faces[t.type];
        const Icon = SYMBOLS[t.type];
        const isSummit = t.index === SUMMIT_TILE_INDEX;
        const hw = isSummit ? 34 : 25;
        const hh = isSummit ? 17 : 13;

        return (
          <g
            key={t.index}
            className="tile-art"
            transform={`translate(${x} ${y})`}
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
            onClick={() => inspect(t)}
          >
            {/* Stone base thickness */}
            <rect
              x={-hw}
              y={-hh + 6}
              width={hw * 2}
              height={hh * 2 + 2}
              rx={isSummit ? 12 : 6}
              fill="#6f522a"
              stroke="#1f150c"
              strokeWidth="1.2"
            />
            {/* Carved ivory-stone top bezel */}
            <rect
              x={-hw}
              y={-hh}
              width={hw * 2}
              height={hh * 2}
              rx={isSummit ? 12 : 6}
              fill="#e9dcc2"
              stroke="#c89544"
              strokeWidth="1.8"
            />
            {/* Glazed jewel-toned enamel inset */}
            <rect
              x={-hw + 4}
              y={-hh + 3.5}
              width={hw * 2 - 8}
              height={hh * 2 - 7}
              rx={isSummit ? 8 : 4}
              fill={face}
              stroke="#2a1d14"
              strokeWidth="0.9"
            />
            {/* Specular highlight edge */}
            <rect
              x={-hw + 6}
              y={-hh + 5}
              width={hw * 2 - 12}
              height={(hh * 2 - 10) * 0.42}
              rx={2.5}
              fill="#ffffff"
              opacity="0.24"
            />
            {/* Crisp icon & step number */}
            <g color={isSummit ? '#3b2408' : '#181426'}>
              <Icon x={isSummit ? -21 : -16} y={-6} width={12} height={12} strokeWidth={2.5} />
              <text
                x={isSummit ? 7 : 6}
                y={4.5}
                fill="currentColor"
                textAnchor="middle"
                fontWeight="900"
                fontSize={isSummit ? 14 : 12.5}
                fontFamily="Arial, sans-serif"
              >
                {t.stepNumber}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
});
