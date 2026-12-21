import { PLAYER_COLORS, type PlayerPublicView } from '@cataclysm/shared';

export type PawnStyleId =
  | 'astronaut'
  | 'robot'
  | 'bunny'
  | 'chef'
  | 'cowboy'
  | 'propeller'
  | 'afro'
  | 'dino';

export interface PawnStyleDef {
  id: PawnStyleId;
  label: string;
}

/**
 * 8 highly distinct, playful minifigure silhouettes.
 * Intentionally neutral & assigned strictly by seat/color (NEVER by secret roleId)
 * so hidden identities are never leaked or confused.
 */
export const PAWN_STYLES: readonly PawnStyleDef[] = [
  { id: 'astronaut', label: '宇航员' },
  { id: 'robot', label: '机器人' },
  { id: 'bunny', label: '长耳兔' },
  { id: 'chef', label: '大厨' },
  { id: 'cowboy', label: '牛仔' },
  { id: 'propeller', label: '竹蜻蜓' },
  { id: 'afro', label: '爆炸头' },
  { id: 'dino', label: '小恐龙' },
];

const SEED_IDX_RE = /_(\d+)$/;

function preferredStyleIndex(
  player: Pick<PlayerPublicView, 'avatarSeed' | 'colorHex'>,
  seatIdx: number,
): number {
  const m = SEED_IDX_RE.exec(player.avatarSeed ?? '');
  if (m) return Number(m[1]) % PAWN_STYLES.length;
  const colorIdx = PLAYER_COLORS.findIndex(
    (c) => c.toLowerCase() === (player.colorHex ?? '').toLowerCase(),
  );
  if (colorIdx >= 0) return colorIdx % PAWN_STYLES.length;
  return seatIdx % PAWN_STYLES.length;
}

/**
 * Assigns every player in the match a unique silhouette (up to 8 players),
 * derived deterministically from seat/avatarSeed/color rather than secret role.
 */
export function buildPawnStyleMap(
  players: ReadonlyArray<Pick<PlayerPublicView, 'id' | 'avatarSeed' | 'colorHex'>>,
): Map<string, PawnStyleDef> {
  const used = new Set<number>();
  const map = new Map<string, PawnStyleDef>();
  players.forEach((p, seatIdx) => {
    let idx = preferredStyleIndex(p, seatIdx);
    for (let step = 0; step < PAWN_STYLES.length && used.has(idx); step++) {
      idx = (idx + 1) % PAWN_STYLES.length;
    }
    used.add(idx);
    map.set(p.id, PAWN_STYLES[idx]);
  });
  return map;
}

export function shortPawnName(name: string, maxChars: number): string {
  const cleaned = name.replace(/^AI[·•.\s]*/, '');
  const base = cleaned || name;
  return base.length > maxChars ? `${base.slice(0, maxChars)}…` : base;
}

export interface TileSlot3D {
  dx: number;
  dz: number;
  crowdScale: number;
  labelLift: number;
}

// Default 3D camera sits at (+8.5, 11.4, +8.5), i.e. +45deg azimuth around Y.
const CAM_ANGLE = Math.PI / 4;

/**
 * Computes non-overlapping 3D offsets on a 1.11x1.11 tile.
 * Slot 0 is always positioned at the camera-facing front so the local player
 * (sorted first) is never obscured behind taller neighbors.
 */
export function computeTileSlots3D(count: number, facingAngle = CAM_ANGLE): TileSlot3D[] {
  if (count <= 1) {
    return [{ dx: 0, dz: 0, crowdScale: 1.0, labelLift: 0 }];
  }
  if (count === 2) {
    // Side-by-side relative to camera diagonal, slot 0 slightly closer
    const a0 = facingAngle + 1.08;
    const a1 = facingAngle - 1.9;
    const r = 0.3;
    return [
      { dx: Math.cos(a0) * r, dz: Math.sin(a0) * r, crowdScale: 0.94, labelLift: 0 },
      { dx: Math.cos(a1) * r, dz: Math.sin(a1) * r, crowdScale: 0.94, labelLift: 0.1 },
    ];
  }
  if (count === 3) {
    const r = 0.34;
    const angles = [facingAngle, facingAngle + (Math.PI * 2) / 3, facingAngle - (Math.PI * 2) / 3];
    const lifts = [0, 0.14, 0.26];
    return angles.map((a, i) => ({
      dx: Math.cos(a) * r,
      dz: Math.sin(a) * r,
      crowdScale: 0.87,
      labelLift: lifts[i],
    }));
  }
  if (count === 4) {
    // Diamond aligned toward camera: front, right, left, back
    const r = 0.36;
    const angles = [
      facingAngle,
      facingAngle + Math.PI / 2,
      facingAngle - Math.PI / 2,
      facingAngle + Math.PI,
    ];
    const lifts = [0, 0.08, 0.22, 0.36];
    return angles.map((a, i) => ({
      dx: Math.cos(a) * r,
      dz: Math.sin(a) * r,
      crowdScale: 0.84,
      labelLift: lifts[i],
    }));
  }

  // 5..8 players: crisp ring with alternating label lifts to prevent pill pileup
  const r = count <= 6 ? 0.39 : 0.42;
  const crowdScale = count <= 6 ? 0.77 : 0.71;
  // Interleave indices left/right from front so slot 0 is front and slot 1 is front-right
  const order: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i === 0) order.push(0);
    else if (i % 2 === 1) order.push(Math.ceil(i / 2));
    else order.push(count - i / 2);
  }
  return order.map((ringPos, i) => {
    const a = facingAngle + (Math.PI * 2 * ringPos) / count;
    const extraR = i === 0 ? 0.03 : 0;
    const liftBand = i === 0 ? 0 : (i % 3) * 0.24;
    return {
      dx: Math.cos(a) * (r + extraR),
      dz: Math.sin(a) * (r + extraR),
      crowdScale,
      labelLift: liftBand,
    };
  });
}

export interface TileSlot25D {
  dx: number;
  dy: number;
  scale: number;
  labelLift: number;
}

/**
 * Computes staggered 2.5D SVG offsets on a tile.
 * Slot 0 is placed front-center for the local player.
 */
export function computeTileSlots25D(count: number): TileSlot25D[] {
  if (count <= 1) {
    return [{ dx: 0, dy: 0, scale: 1, labelLift: 0 }];
  }
  if (count === 2) {
    return [
      { dx: -15, dy: 2, scale: 0.94, labelLift: 0 },
      { dx: 15, dy: -2, scale: 0.94, labelLift: 0 },
    ];
  }
  if (count === 3) {
    return [
      { dx: 0, dy: 5, scale: 0.9, labelLift: 0 },
      { dx: -22, dy: -6, scale: 0.86, labelLift: 0 },
      { dx: 22, dy: -6, scale: 0.86, labelLift: 0 },
    ];
  }
  // Two staggered rows: front row holds slot 0 (center), back row holds remaining
  const frontCount = Math.ceil(count / 2);
  const backCount = count - frontCount;
  const scale = count <= 4 ? 0.86 : count <= 6 ? 0.78 : 0.72;
  const frontSpacing = count <= 4 ? 26 : count <= 6 ? 24 : 20;
  const backSpacing = count <= 4 ? 28 : count <= 6 ? 25 : 21;

  const frontXs: number[] = [];
  for (let i = 0; i < frontCount; i++) {
    frontXs.push((i - (frontCount - 1) / 2) * frontSpacing);
  }
  // Pick the index closest to x=0 as slot 0
  frontXs.sort((a, b) => Math.abs(a) - Math.abs(b));

  const slots: TileSlot25D[] = frontXs.map((dx, i) => ({
    dx,
    dy: 6,
    scale,
    labelLift: i === 0 ? 0 : 0,
  }));
  for (let i = 0; i < backCount; i++) {
    const dx = (i - (backCount - 1) / 2) * backSpacing;
    slots.push({ dx, dy: -11, scale, labelLift: 2 });
  }
  return slots;
}
