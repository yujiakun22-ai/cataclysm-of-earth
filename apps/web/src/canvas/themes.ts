import type { TileType } from '@cataclysm/shared';

export interface BoardPalette {
  name: string;
  subtitle: string;
  accent: string;
  rim: string;
  base: string;
  shadow: string;
  faces: Record<TileType, string>;
}

export interface SpireTierSpec {
  index: number;
  name: string;
  subtitle: string;
  stepRange: [number, number];
  yBottom: number;
  yTop: number;
  rockHex: string;
  rockLightHex: string;
  rockDarkHex: string;
  trimHex: string;
  capHex: string;
  gaugeHex: string;
  hasMoss: boolean;
  hasCastle: boolean;
  hasMagma: boolean;
  hasFrost: boolean;
  hasSnow: boolean;
  hasLanterns: boolean;
}

export interface TileWorldPose {
  index: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Azimuth in radians: x = r * sin(angle), z = r * cos(angle). angle = 0 faces +Z (front). */
  angle: number;
  scale: number;
  tierIndex: number;
}

export const BOARD_TILE_COUNT = 60;
export const SUMMIT_DAIS_Y = 14.35;
export const SUMMIT_DAIS_RADIUS = 1.9;
export const SPIRE_PEAK_Y = 18.7;

/**
 * Scheme A Flagship Style: Winter Iron Peak (凛冬铁峰 — 暗黑写实影视史诗风).
 * Forged dark iron & weathered bronze bezels paired with moody jewel-toned medieval stone tablets.
 */
export const BOARD_PALETTE: BoardPalette = {
  name: '凛冬铁峰',
  subtitle: '创 界 山',
  accent: '#d8b47c',
  rim: '#8d6e43',
  base: '#2b3642',
  shadow: '#0a0f17',
  faces: {
    start: '#3d7a8f',
    gold: '#c89634',
    draw: '#2d8272',
    rent: '#3f699e',
    event: '#70549c',
    maze_slot: '#b8642e',
    altar: '#a83c48',
    shop: '#358865',
    hazard: '#bf4428',
    summit: '#d9ecff',
  },
};

export const TILE_ICONS: Record<TileType, string> = {
  start: '🚩',
  gold: '💰',
  draw: '🃏',
  rent: '🏰',
  event: '✨',
  maze_slot: '🧱',
  altar: '⛩️',
  shop: '🛡️',
  hazard: '🌋',
  summit: '👑',
};

/**
 * 5 towering altitude biome strata (12 tiles each = 60 tiles total):
 * Pine Valley -> Cliff Fortress -> Obsidian Magma -> Frost Glacier -> Winter Snow Summit
 */
export const SPIRE_TIERS: readonly SpireTierSpec[] = [
  {
    index: 0,
    name: '黑松苔谷',
    subtitle: '海拔 I · 山麓古道',
    stepRange: [1, 12],
    yBottom: -0.35,
    yTop: 3.65,
    rockHex: '#2c3937',
    rockLightHex: '#435750',
    rockDarkHex: '#182120',
    trimHex: '#7d6847',
    capHex: '#355442',
    gaugeHex: '#3b6e56',
    hasMoss: true,
    hasCastle: false,
    hasMagma: false,
    hasFrost: false,
    hasSnow: false,
    hasLanterns: true,
  },
  {
    index: 1,
    name: '峭壁古堡',
    subtitle: '海拔 II · 铁链箭楼',
    stepRange: [13, 24],
    yBottom: 3.65,
    yTop: 6.45,
    rockHex: '#3e4854',
    rockLightHex: '#5c6978',
    rockDarkHex: '#222831',
    trimHex: '#a38050',
    capHex: '#566270',
    gaugeHex: '#6c7b8c',
    hasMoss: false,
    hasCastle: true,
    hasMagma: false,
    hasFrost: false,
    hasSnow: false,
    hasLanterns: true,
  },
  {
    index: 2,
    name: '黑曜熔隙',
    subtitle: '海拔 III · 火山裂壁',
    stepRange: [25, 36],
    yBottom: 6.45,
    yTop: 9.25,
    rockHex: '#28252b',
    rockLightHex: '#453b3a',
    rockDarkHex: '#151318',
    trimHex: '#b85c2a',
    capHex: '#3d3130',
    gaugeHex: '#d95b26',
    hasMoss: false,
    hasCastle: false,
    hasMagma: true,
    hasFrost: false,
    hasSnow: false,
    hasLanterns: true,
  },
  {
    index: 3,
    name: '寒霜冰脊',
    subtitle: '海拔 IV · 破云冰瀑',
    stepRange: [37, 48],
    yBottom: 9.25,
    yTop: 12.1,
    rockHex: '#5d748a',
    rockLightHex: '#8fa9c2',
    rockDarkHex: '#314356',
    trimHex: '#8eb8d9',
    capHex: '#bed8ec',
    gaugeHex: '#6cb7de',
    hasMoss: false,
    hasCastle: false,
    hasMagma: false,
    hasFrost: true,
    hasSnow: false,
    hasLanterns: true,
  },
  {
    index: 4,
    name: '凛冬雪巅',
    subtitle: '海拔 V · 暴雪圣冠',
    stepRange: [49, 60],
    yBottom: 12.1,
    yTop: SUMMIT_DAIS_Y,
    rockHex: '#b8cce0',
    rockLightHex: '#eff6fc',
    rockDarkHex: '#647c94',
    trimHex: '#c6ddf2',
    capHex: '#f5faff',
    gaugeHex: '#e6f3ff',
    hasMoss: false,
    hasCastle: false,
    hasMagma: false,
    hasFrost: true,
    hasSnow: true,
    hasLanterns: true,
  },
];

/** Sample the towering 3D mountain climbing spiral for normalized progress t in [0, 1] (Tiles 1..59). */
export function spiralEnvelope(t: number): { radius: number; y: number; scale: number } {
  const c = Math.max(0, Math.min(1, t));
  return {
    radius: 7.45 - 5.38 * Math.pow(c, 0.84),
    y: 0.85 + 12.95 * Math.pow(c, 0.96),
    scale: 1.04 - 0.18 * c,
  };
}

/**
 * Returns the inner sculpted mountain cliff radius at a given world height y so the solid alpine
 * massif hugs cleanly BEHIND the inner edge of all 60 spiral stepping tiles with guaranteed zero occlusion.
 */
export function spireCoreRadius(y: number): number {
  if (y <= 0.35) {
    const downT = Math.max(0, Math.min(1, (0.35 - y) / 1.8));
    return 6.85 + downT * 2.4;
  }
  const u = Math.max(0, Math.min(1, (y - 0.85) / 12.95));
  const t = Math.pow(u, 1 / 0.96);
  const { radius, scale } = spiralEnvelope(t);
  // Tile half-depth is 0.45 * scale; keep cliff face at least 0.72 * scale inward so rock NEVER pokes through tiles
  return Math.max(1.26, radius - 0.74 * scale);
}

const TILE_POSES: TileWorldPose[] = (() => {
  const poses: TileWorldPose[] = [];
  // Start front-left of +Z so the climbing path sweeps left -> right upward across the epic front cliff face
  let angle = -0.52;
  for (let i = 0; i < BOARD_TILE_COUNT - 1; i++) {
    const t = i / (BOARD_TILE_COUNT - 2);
    const { radius, y, scale } = spiralEnvelope(t);
    poses.push({
      index: i,
      x: Math.sin(angle) * radius,
      y,
      z: Math.cos(angle) * radius,
      radius,
      angle,
      scale,
      tierIndex: Math.min(SPIRE_TIERS.length - 1, Math.floor(i / 12)),
    });
    const arcStep = 1.2 - 0.18 * t;
    angle += arcStep / radius;
  }
  // Tile 59 (step 60): Summit Iron-Ice Crown Sanctuary Dais centered at the peak.
  poses.push({
    index: BOARD_TILE_COUNT - 1,
    x: 0,
    y: SUMMIT_DAIS_Y,
    z: 0,
    radius: 0,
    angle: 0,
    scale: 1.26,
    tierIndex: 4,
  });
  return poses;
})();

export function tileWorldPose(index: number): TileWorldPose {
  const clamped = Math.max(0, Math.min(TILE_POSES.length - 1, index));
  return TILE_POSES[clamped];
}

/**
 * Tile indices where a biome-matched medieval stone/iron/frost archway spans the climbing path
 * (Trailhead + every 12-tile biome transition + final summit gate).
 */
export const ARCHWAY_TILE_INDICES: readonly number[] = [0, 12, 24, 36, 48, 57];

/**
 * 2.5D Painted Epic Board (16:9 full-bleed Winter Iron Peak canvas matching Scheme A design).
 * All 60 tiles are mapped along the actual painted bridges, cliff terraces, volcanic basalt plateau,
 * frozen glacier ledges, and snowy S-curve summit path with natural perspective depth scaling.
 */
export const sceneWidth = 1600;
export const sceneHeight = 900;

export const LITE_D20_POS = { x: 291, y: 745 } as const;
export const LITE_SIREN_POS = { x: 1320, y: 740 } as const;

export interface TilePoint25D {
  x: number;
  y: number;
  tierIndex: number;
  scale: number;
}

const RAW_POINTS_25D: ReadonlyArray<readonly [number, number]> = [
  // Zone 0 · 黑松苔谷 (Steps 1..12): stone bridge -> campfire pine valley -> right watchtower wooden bridge
  [610, 738], [686, 732], [762, 725], [838, 718], [914, 710], [988, 698],
  [1058, 680], [1102, 646], [1034, 628], [958, 624], [882, 622], [806, 618],

  // Zone 1 · 峭壁古堡 (Steps 13..24): middle terrace -> stone viaduct -> left castle tower -> suspension bridge
  [730, 612], [656, 602], [584, 586], [524, 560], [538, 526], [602, 512],
  [668, 512], [736, 516], [804, 518], [872, 514], [938, 506], [1002, 492],

  // Zone 2 · 黑曜熔隙 (Steps 25..36): fractured volcanic basalt plateau & glowing magma fissures -> iron gate
  [1048, 464], [990, 448], [924, 446], [858, 446], [792, 444], [726, 440],
  [664, 428], [718, 408], [784, 404], [850, 402], [916, 398], [982, 392],

  // Zone 3 · 寒霜冰脊 (Steps 37..48): above cloud sea -> frozen waterfalls & frost glacier ledges
  [934, 368], [868, 364], [802, 360], [736, 356], [670, 350], [614, 336],
  [668, 318], [730, 314], [792, 310], [854, 306], [914, 298], [962, 282],

  // Zone 4 · 凛冬雪巅 (Steps 49..60): snowy alpine S-curve switchback -> Ice-Crown Summit Altar (Step 60!)
  [924, 272], [868, 268], [812, 264], [756, 260], [700, 250], [734, 230],
  [790, 224], [846, 218], [892, 202], [842, 186], [770, 184], [802, 152],
];

const TILE_POINTS_25D: TilePoint25D[] = RAW_POINTS_25D.map(([x, y], idx) => {
  const isSummit = idx === RAW_POINTS_25D.length - 1;
  const t = idx / Math.max(1, RAW_POINTS_25D.length - 2);
  return {
    x,
    y,
    tierIndex: Math.min(SPIRE_TIERS.length - 1, Math.floor(idx / 12)),
    scale: isSummit ? 1.14 : Math.round((1.08 - 0.3 * t) * 100) / 100,
  };
});

export function tilePoint(index: number): TilePoint25D {
  const clamped = Math.max(0, Math.min(TILE_POINTS_25D.length - 1, index));
  return TILE_POINTS_25D[clamped];
}
