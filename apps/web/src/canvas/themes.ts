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
  yBottom: number;
  yTop: number;
  rockHex: string;
  rockLightHex: string;
  rockDarkHex: string;
  trimHex: string;
  capHex: string;
  hasMoss: boolean;
  hasColonnade: boolean;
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

export const BOARD_TILE_COUNT = 42;
export const ASTROLABE_INNER_RADIUS = 6.25;
export const ASTROLABE_OUTER_RADIUS = 7.95;
export const ASTROLABE_Y = -0.32;
export const SUMMIT_DAIS_Y = 8.52;
export const SUMMIT_DAIS_RADIUS = 1.52;
export const SPIRE_PEAK_Y = 12.65;

/**
 * Single flagship style: Sōkaizan Seven-Tier Celestial Spire (七重通天创界山).
 * Refined stone-and-brass tile bezels paired with jewel-toned enamel insets.
 */
export const BOARD_PALETTE: BoardPalette = {
  name: '七重通天圣峰',
  subtitle: '创 界 山',
  accent: '#f4c973',
  rim: '#b98947',
  base: '#3c5f63',
  shadow: '#171c34',
  faces: {
    start: '#5cc4e6',
    gold: '#f0b63a',
    draw: '#2fb59a',
    rent: '#4b82d6',
    event: '#9164d4',
    maze_slot: '#e07a38',
    altar: '#d44c63',
    shop: '#3ec28c',
    hazard: '#df4e3e',
    summit: '#fff0a6',
  },
};

export const TILE_ICONS: Record<TileType, string> = {
  start: '🚩',
  gold: '💰',
  draw: '🃏',
  rent: '🏠',
  event: '✨',
  maze_slot: '🧱',
  altar: '⛩️',
  shop: '🛡️',
  hazard: '🌋',
  summit: '🏆',
};

/**
 * 7 stacked biome-graded cliff tiers rising from mossy twilight teal -> warm terracotta -> ivory-gold marble.
 */
export const SPIRE_TIERS: readonly SpireTierSpec[] = [
  {
    index: 0,
    name: '沧溟苔阶',
    yBottom: 0.35,
    yTop: 1.95,
    rockHex: '#284f57',
    rockLightHex: '#3a6c73',
    rockDarkHex: '#19353c',
    trimHex: '#9d7c4a',
    capHex: '#3d7a58',
    hasMoss: true,
    hasColonnade: false,
    hasLanterns: false,
  },
  {
    index: 1,
    name: '翠瀑幽崖',
    yBottom: 1.95,
    yTop: 3.22,
    rockHex: '#366160',
    rockLightHex: '#4c7d76',
    rockDarkHex: '#213f40',
    trimHex: '#ab854d',
    capHex: '#4b8a61',
    hasMoss: true,
    hasColonnade: false,
    hasLanterns: true,
  },
  {
    index: 2,
    name: '琥珀断壁',
    yBottom: 3.22,
    yTop: 4.46,
    rockHex: '#7d4f3d',
    rockLightHex: '#a36a4e',
    rockDarkHex: '#503025',
    trimHex: '#c29252',
    capHex: '#8d7252',
    hasMoss: false,
    hasColonnade: false,
    hasLanterns: true,
  },
  {
    index: 3,
    name: '赤陶古垣',
    yBottom: 4.46,
    yTop: 5.68,
    rockHex: '#9f573d',
    rockLightHex: '#c6784f',
    rockDarkHex: '#663424',
    trimHex: '#d1a058',
    capHex: '#b7895c',
    hasMoss: false,
    hasColonnade: false,
    hasLanterns: true,
  },
  {
    index: 4,
    name: '鎏金云阙',
    yBottom: 5.68,
    yTop: 6.9,
    rockHex: '#c4986a',
    rockLightHex: '#dec096',
    rockDarkHex: '#87633f',
    trimHex: '#e0b363',
    capHex: '#e6d2b1',
    hasMoss: false,
    hasColonnade: true,
    hasLanterns: true,
  },
  {
    index: 5,
    name: '象牙天梯',
    yBottom: 6.9,
    yTop: 8.22,
    rockHex: '#dfd2bc',
    rockLightHex: '#f5ede0',
    rockDarkHex: '#a8977c',
    trimHex: '#ecc36f',
    capHex: '#faf4e8',
    hasMoss: false,
    hasColonnade: true,
    hasLanterns: true,
  },
  {
    index: 6,
    name: '虹冠金殿',
    yBottom: 8.22,
    yTop: SUMMIT_DAIS_Y,
    rockHex: '#efe5d2',
    rockLightHex: '#fffaf0',
    rockDarkHex: '#bfb094',
    trimHex: '#f4cf7a',
    capHex: '#fff6d6',
    hasMoss: false,
    hasColonnade: true,
    hasLanterns: true,
  },
];

/** Sample the continuous 3D spiral envelope for normalized progress t in [0, 1]. */
export function spiralEnvelope(t: number): { radius: number; y: number; scale: number } {
  const c = Math.max(0, Math.min(1, t));
  return {
    radius: 4.68 - 2.86 * Math.pow(c, 0.9),
    y: 0.96 + 7.12 * Math.pow(c, 0.96),
    scale: 1.0 - 0.14 * c,
  };
}

/**
 * Returns the inner cliff drum radius at a given world height y so the solid spire
 * hugs cleanly behind the inner edge of the spiral stepping tiles without overlapping them.
 */
export function spireCoreRadius(y: number): number {
  if (y <= 0.35) {
    const downT = Math.max(0, Math.min(1, (0.35 - y) / 4.4));
    return 4.22 * (1 - Math.pow(downT, 0.78));
  }
  const u = Math.max(0, Math.min(1, (y - 0.96) / 7.12));
  const t = Math.pow(u, 1 / 0.96);
  const { radius, scale } = spiralEnvelope(t);
  return Math.max(1.26, radius - 0.49 * scale);
}

function tierIndexForY(y: number): number {
  for (let i = 0; i < SPIRE_TIERS.length; i++) {
    if (y <= SPIRE_TIERS[i].yTop || i === SPIRE_TIERS.length - 1) return i;
  }
  return SPIRE_TIERS.length - 1;
}

const TILE_POSES: TileWorldPose[] = (() => {
  const poses: TileWorldPose[] = [];
  // Start slightly front-left of +Z so tiles climb visually left -> right upward from the hero camera.
  let angle = -0.38;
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
      tierIndex: tierIndexForY(y),
    });
    const arcStep = 1.14 - 0.15 * t;
    angle += arcStep / radius;
  }
  // Tile 41 (step 42): Summit Crown Sanctuary Dais centered at the peak.
  poses.push({
    index: BOARD_TILE_COUNT - 1,
    x: 0,
    y: SUMMIT_DAIS_Y,
    z: 0,
    radius: 0,
    angle: 0,
    scale: 1.24,
    tierIndex: 6,
  });
  return poses;
})();

export function tileWorldPose(index: number): TileWorldPose {
  const clamped = Math.max(0, Math.min(TILE_POSES.length - 1, index));
  return TILE_POSES[clamped];
}

/**
 * Tile indices where a miniature sanctuary archway spans the spiral path (tier transitions + start + final gate).
 */
export const ARCHWAY_TILE_INDICES: readonly number[] = [0, 7, 14, 21, 27, 33, 39];

/**
 * 2.5D Lite SVG viewport dimensions and shared front-facing 7-tier climbing switchback layout.
 * All 42 tiles remain simultaneously unobstructed in 2D without needing to orbit.
 */
export const sceneWidth = 940;
export const sceneHeight = 580;

export const LITE_D20_POS = { x: 184, y: 404 } as const;

interface SwitchbackRow {
  count: number;
  dir: 1 | -1;
  halfSpan: number;
  yStart: number;
  yEnd: number;
  tierIndex: number;
}

const SWITCHBACK_ROWS: readonly SwitchbackRow[] = [
  { count: 8, dir: 1, halfSpan: 224, yStart: 500, yEnd: 486, tierIndex: 0 },
  { count: 8, dir: -1, halfSpan: 210, yStart: 444, yEnd: 430, tierIndex: 1 },
  { count: 7, dir: 1, halfSpan: 176, yStart: 386, yEnd: 373, tierIndex: 2 },
  { count: 6, dir: -1, halfSpan: 146, yStart: 330, yEnd: 318, tierIndex: 3 },
  { count: 5, dir: 1, halfSpan: 116, yStart: 274, yEnd: 264, tierIndex: 4 },
  { count: 4, dir: -1, halfSpan: 86, yStart: 220, yEnd: 212, tierIndex: 5 },
  { count: 3, dir: 1, halfSpan: 58, yStart: 172, yEnd: 168, tierIndex: 5 },
];

export interface TilePoint25D {
  x: number;
  y: number;
  tierIndex: number;
}

const TILE_POINTS_25D: TilePoint25D[] = (() => {
  const pts: TilePoint25D[] = [];
  for (const row of SWITCHBACK_ROWS) {
    for (let k = 0; k < row.count; k++) {
      const u = row.count === 1 ? 0.5 : k / (row.count - 1);
      const signed = (u * 2 - 1) * row.dir;
      const archLift = Math.sin(u * Math.PI) * 5;
      pts.push({
        x: Math.round((470 + signed * row.halfSpan) * 10) / 10,
        y: Math.round((row.yStart + (row.yEnd - row.yStart) * u - archLift) * 10) / 10,
        tierIndex: row.tierIndex,
      });
    }
  }
  // Tile 41 (step 42): Summit dais centered beneath the golden temple dome.
  pts.push({ x: 470, y: 128, tierIndex: 6 });
  return pts;
})();

export function tilePoint(index: number): TilePoint25D {
  const clamped = Math.max(0, Math.min(TILE_POINTS_25D.length - 1, index));
  return TILE_POINTS_25D[clamped];
}
