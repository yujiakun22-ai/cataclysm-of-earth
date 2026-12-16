import type { BoardTile, TileType } from '../types/game.js';

interface TileBlueprint {
  type: TileType;
  label: string;
  description: string;
  gridX: number;
  gridY: number;
  elevation: number;
  ring: BoardTile['ring'];
  legoColor: number;
}

const LEGO_PALETTE = {
  red: 0xe63946,
  blue: 0x3a86ff,
  yellow: 0xffbe0b,
  green: 0x2ec4b6,
  orange: 0xfb8500,
  purple: 0x8338ec,
  volcano: 0xd9480f,
  gold: 0xfacc15,
};

const TILE_META: Record<TileType, { label: string; description: string; color: number }> = {
  start: { label: '公寓茶几起点', description: '全楼停电，展博摊开乐高底板，游戏开始！', color: LEGO_PALETTE.blue },
  gold: { label: '元宝金库', description: '获得 +2 金元宝（若当前元宝最少则额外 +1）', color: LEGO_PALETTE.yellow },
  draw: { label: '杂烩抽牌', description: '从公共混装牌堆摸取 2 张手牌', color: LEGO_PALETTE.green },
  rent: { label: '公寓交房租', description: '无人占领可花 2 元宝当房东；路过需向房东交 1 元宝', color: LEGO_PALETTE.blue },
  event: { label: '展博突发事件', description: '触发陆展博离谱随机事件！', color: LEGO_PALETTE.purple },
  maze_slot: { label: '咽喉迷宫位', description: '易被迷宫卡砸下高墙封路；撞墙停步并弃 1 牌', color: LEGO_PALETTE.orange },
  altar: { label: '神鬼祭坛', description: '可向 AI 展博献祭，获得元宝与随机庇护', color: LEGO_PALETTE.red },
  shop: { label: '点卡杂货铺', description: '花 2 元宝补充护盾或摸 2 张精选牌', color: LEGO_PALETTE.green },
  hazard: { label: '山腰裂隙区', description: '高风险冲刺格：随机落石退 1 格或额外冲 2 格', color: LEGO_PALETTE.volcano },
  summit: { label: '创界山巅', description: '率先登顶即刻吹响飞跃创界山胜利号角！', color: LEGO_PALETTE.gold },
};

/**
 * 42-tile spiral climbing grid on a 9x9 isometric Lego baseplate.
 * Outer ring (0..19) -> Middle ring (20..33) -> Mountain slope (34..40) -> Summit (41)
 */
const SPIRAL_COORDS: Array<{ x: number; y: number; elevation: number; ring: BoardTile['ring']; type: TileType }> = [
  // Outer ring (level 0, perimeter of 0..6 x 0..6, 20 tiles)
  { x: 0, y: 6, elevation: 0, ring: 'outer', type: 'start' },
  { x: 1, y: 6, elevation: 0, ring: 'outer', type: 'draw' },
  { x: 2, y: 6, elevation: 0, ring: 'outer', type: 'gold' },
  { x: 3, y: 6, elevation: 0, ring: 'outer', type: 'rent' },
  { x: 4, y: 6, elevation: 0, ring: 'outer', type: 'event' },
  { x: 5, y: 6, elevation: 0, ring: 'outer', type: 'draw' },
  { x: 6, y: 6, elevation: 0, ring: 'outer', type: 'gold' },
  { x: 6, y: 5, elevation: 0, ring: 'outer', type: 'maze_slot' },
  { x: 6, y: 4, elevation: 0, ring: 'outer', type: 'rent' },
  { x: 6, y: 3, elevation: 0, ring: 'outer', type: 'shop' },
  { x: 6, y: 2, elevation: 0, ring: 'outer', type: 'draw' },
  { x: 6, y: 1, elevation: 0, ring: 'outer', type: 'event' },
  { x: 6, y: 0, elevation: 0, ring: 'outer', type: 'gold' },
  { x: 5, y: 0, elevation: 0, ring: 'outer', type: 'maze_slot' },
  { x: 4, y: 0, elevation: 0, ring: 'outer', type: 'rent' },
  { x: 3, y: 0, elevation: 0, ring: 'outer', type: 'draw' },

  // Middle ring (level 1, 14 tiles: steps 17..30)
  { x: 2, y: 0, elevation: 1, ring: 'middle', type: 'altar' },
  { x: 1, y: 0, elevation: 1, ring: 'middle', type: 'gold' },
  { x: 0, y: 0, elevation: 1, ring: 'middle', type: 'event' },
  { x: 0, y: 1, elevation: 1, ring: 'middle', type: 'maze_slot' },
  { x: 0, y: 2, elevation: 1, ring: 'middle', type: 'draw' },
  { x: 0, y: 3, elevation: 1, ring: 'middle', type: 'rent' },
  { x: 0, y: 4, elevation: 1, ring: 'middle', type: 'gold' },
  { x: 1, y: 4, elevation: 1, ring: 'middle', type: 'maze_slot' },
  { x: 2, y: 4, elevation: 1, ring: 'middle', type: 'shop' },
  { x: 3, y: 4, elevation: 1, ring: 'middle', type: 'event' },
  { x: 4, y: 4, elevation: 1, ring: 'middle', type: 'gold' },
  { x: 4, y: 3, elevation: 1, ring: 'middle', type: 'maze_slot' },
  { x: 4, y: 2, elevation: 1, ring: 'middle', type: 'altar' },
  { x: 4, y: 1, elevation: 1, ring: 'middle', type: 'draw' },

  // Mountain slope (level 2, 11 tiles: steps 31..41)
  { x: 3, y: 1, elevation: 2, ring: 'mountain', type: 'hazard' },
  { x: 2, y: 1, elevation: 2, ring: 'mountain', type: 'gold' },
  { x: 1, y: 1, elevation: 2, ring: 'mountain', type: 'maze_slot' },
  { x: 1, y: 2, elevation: 2, ring: 'mountain', type: 'event' },
  { x: 1, y: 3, elevation: 2, ring: 'mountain', type: 'hazard' },
  { x: 2, y: 3, elevation: 2, ring: 'mountain', type: 'draw' },
  { x: 3, y: 3, elevation: 2.5, ring: 'mountain', type: 'maze_slot' },
  { x: 3, y: 2, elevation: 2.8, ring: 'mountain', type: 'hazard' },
  { x: 2.5, y: 2, elevation: 3.2, ring: 'mountain', type: 'altar' },
  { x: 2, y: 2.4, elevation: 3.5, ring: 'mountain', type: 'gold' },
  { x: 2, y: 2, elevation: 3.8, ring: 'mountain', type: 'hazard' },

  // Summit (level 4.6, step 42!)
  { x: 2.5, y: 2.5, elevation: 4.6, ring: 'summit', type: 'summit' },
];

export const BOARD_TILES: BoardTile[] = SPIRAL_COORDS.map((item, idx) => {
  const meta = TILE_META[item.type];
  const bp: TileBlueprint = {
    type: item.type,
    label: meta.label,
    description: meta.description,
    gridX: item.x,
    gridY: item.y,
    elevation: item.elevation,
    ring: item.ring,
    legoColor: meta.color,
  };
  return {
    index: idx,
    stepNumber: idx + 1,
    ...bp,
  };
});

export const SUMMIT_TILE_INDEX = BOARD_TILES.length - 1; // 41
