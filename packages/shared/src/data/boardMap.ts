import type { BoardTile, TileType } from '../types/game.js';

interface TileBlueprint {
  type: TileType;
  label: string;
  description: string;
  gridX: number;
  gridY: number;
  elevation: number;
  zoneIndex: number;
  ring: BoardTile['ring'];
  legoColor: number;
}

const IRON_PALETTE = {
  red: 0xb9383c,
  blue: 0x3b6ea5,
  yellow: 0xd49d35,
  green: 0x368c74,
  orange: 0xc96c2b,
  purple: 0x6f55a6,
  volcano: 0xc84b24,
  gold: 0xe6c87a,
};

const TILE_META: Record<TileType, { label: string; description: string; color: number }> = {
  start: { label: '黑松营地起点', description: '风雪将至，众人集结山麓石桥，踏上攀登凛冬创界山征程！', color: IRON_PALETTE.blue },
  gold: { label: '元宝金库', description: '获得 +2 金元宝（若当前元宝最少则额外 +1）', color: IRON_PALETTE.yellow },
  draw: { label: '杂烩抽牌', description: '从公共混装牌堆摸取 2 张手牌', color: IRON_PALETTE.green },
  rent: { label: '关隘收租', description: '无人占领可花 2 元宝设关当房东；路过需向房东交 1 元宝', color: IRON_PALETTE.blue },
  event: { label: '展博突发事件', description: '触发陆展博离谱随机事件！', color: IRON_PALETTE.purple },
  maze_slot: {
    label: '咽喉迷宫位',
    description: '空位落脚免费获 1 张路障卡（满手牌转 +1 元宝）；在此建迷宫墙耐久加固为 2，撞墙额外扣 1 元宝',
    color: IRON_PALETTE.orange,
  },
  altar: { label: '神鬼祭坛', description: '可向 AI 展博献祭，获得元宝与随机庇护', color: IRON_PALETTE.red },
  shop: { label: '营地补给铺', description: '花 2 元宝补充护盾或摸 2 张精选牌', color: IRON_PALETTE.green },
  hazard: {
    label: '绝壁裂隙带',
    description: '高风险博弈格：60% 触发崩塌退 2 格或落石扣 1 血，40% 乘顺风冲 2 格并获 +2 元宝',
    color: IRON_PALETTE.volcano,
  },
  summit: { label: '凛冬创界山巅', description: '率先登顶第 60 格冰冠圣坛，即刻吹响飞跃创界山胜利号角！', color: IRON_PALETTE.gold },
};

/**
 * 60-tile towering climbing path split cleanly into 5 altitude biome zones x 12 tiles each:
 * Zone 0 (Steps 1..12):  黑松苔谷 — Misty pine valley & stone start bridge
 * Zone 1 (Steps 13..24): 峭壁古堡 — Sheer slate cliffs, watchtowers & suspension bridges
 * Zone 2 (Steps 25..36): 黑曜熔隙 — Volcanic basalt crags & glowing magma fissures
 * Zone 3 (Steps 37..48): 寒霜冰脊 — Above-clouds frozen waterfalls & frost ledges
 * Zone 4 (Steps 49..60): 凛冬雪巅 — Snow-capped alpine summit & Iron-Ice Crown Altar (Step 60)
 */
const CLIMB_TRACK: Array<{
  x: number;
  y: number;
  elevation: number;
  zoneIndex: number;
  ring: BoardTile['ring'];
  type: TileType;
}> = [
  // Zone 0 · 黑松苔谷 (Steps 1..12)
  { x: 0, y: 7, elevation: 0.0, zoneIndex: 0, ring: 'outer', type: 'start' },
  { x: 1, y: 7, elevation: 0.1, zoneIndex: 0, ring: 'outer', type: 'draw' },
  { x: 2, y: 7, elevation: 0.2, zoneIndex: 0, ring: 'outer', type: 'gold' },
  { x: 3, y: 7, elevation: 0.3, zoneIndex: 0, ring: 'outer', type: 'rent' },
  { x: 4, y: 7, elevation: 0.35, zoneIndex: 0, ring: 'outer', type: 'event' },
  { x: 5, y: 7, elevation: 0.45, zoneIndex: 0, ring: 'outer', type: 'draw' },
  { x: 6, y: 7, elevation: 0.5, zoneIndex: 0, ring: 'outer', type: 'gold' },
  { x: 7, y: 7, elevation: 0.6, zoneIndex: 0, ring: 'outer', type: 'maze_slot' },
  { x: 7, y: 6, elevation: 0.65, zoneIndex: 0, ring: 'outer', type: 'rent' },
  { x: 7, y: 5, elevation: 0.72, zoneIndex: 0, ring: 'outer', type: 'shop' },
  { x: 7, y: 4, elevation: 0.8, zoneIndex: 0, ring: 'outer', type: 'draw' },
  { x: 7, y: 3, elevation: 0.9, zoneIndex: 0, ring: 'outer', type: 'gold' },

  // Zone 1 · 峭壁古堡 (Steps 13..24)
  { x: 7, y: 2, elevation: 1.0, zoneIndex: 1, ring: 'middle', type: 'event' },
  { x: 7, y: 1, elevation: 1.1, zoneIndex: 1, ring: 'middle', type: 'maze_slot' },
  { x: 7, y: 0, elevation: 1.2, zoneIndex: 1, ring: 'middle', type: 'rent' },
  { x: 6, y: 0, elevation: 1.3, zoneIndex: 1, ring: 'middle', type: 'draw' },
  { x: 5, y: 0, elevation: 1.4, zoneIndex: 1, ring: 'middle', type: 'altar' },
  { x: 4, y: 0, elevation: 1.5, zoneIndex: 1, ring: 'middle', type: 'gold' },
  { x: 3, y: 0, elevation: 1.6, zoneIndex: 1, ring: 'middle', type: 'event' },
  { x: 2, y: 0, elevation: 1.7, zoneIndex: 1, ring: 'middle', type: 'maze_slot' },
  { x: 1, y: 0, elevation: 1.78, zoneIndex: 1, ring: 'middle', type: 'rent' },
  { x: 0, y: 0, elevation: 1.85, zoneIndex: 1, ring: 'middle', type: 'shop' },
  { x: 0, y: 1, elevation: 1.92, zoneIndex: 1, ring: 'middle', type: 'draw' },
  { x: 0, y: 2, elevation: 2.0, zoneIndex: 1, ring: 'middle', type: 'gold' },

  // Zone 2 · 黑曜熔隙 (Steps 25..36)
  { x: 0, y: 3, elevation: 2.1, zoneIndex: 2, ring: 'mountain', type: 'hazard' },
  { x: 0, y: 4, elevation: 2.2, zoneIndex: 2, ring: 'mountain', type: 'gold' },
  { x: 0, y: 5, elevation: 2.3, zoneIndex: 2, ring: 'mountain', type: 'maze_slot' },
  { x: 1, y: 5, elevation: 2.4, zoneIndex: 2, ring: 'mountain', type: 'event' },
  { x: 2, y: 5, elevation: 2.5, zoneIndex: 2, ring: 'mountain', type: 'draw' },
  { x: 3, y: 5, elevation: 2.6, zoneIndex: 2, ring: 'mountain', type: 'hazard' },
  { x: 4, y: 5, elevation: 2.7, zoneIndex: 2, ring: 'mountain', type: 'altar' },
  { x: 5, y: 5, elevation: 2.8, zoneIndex: 2, ring: 'mountain', type: 'rent' },
  { x: 5, y: 4, elevation: 2.9, zoneIndex: 2, ring: 'mountain', type: 'maze_slot' },
  { x: 5, y: 3, elevation: 3.0, zoneIndex: 2, ring: 'mountain', type: 'gold' },
  { x: 5, y: 2, elevation: 3.1, zoneIndex: 2, ring: 'mountain', type: 'shop' },
  { x: 5, y: 1, elevation: 3.2, zoneIndex: 2, ring: 'mountain', type: 'hazard' },

  // Zone 3 · 寒霜冰脊 (Steps 37..48)
  { x: 4, y: 1, elevation: 3.35, zoneIndex: 3, ring: 'mountain', type: 'event' },
  { x: 3, y: 1, elevation: 3.5, zoneIndex: 3, ring: 'mountain', type: 'draw' },
  { x: 2, y: 1, elevation: 3.62, zoneIndex: 3, ring: 'mountain', type: 'maze_slot' },
  { x: 1, y: 1, elevation: 3.75, zoneIndex: 3, ring: 'mountain', type: 'gold' },
  { x: 1, y: 2, elevation: 3.88, zoneIndex: 3, ring: 'mountain', type: 'hazard' },
  { x: 1, y: 3, elevation: 4.0, zoneIndex: 3, ring: 'mountain', type: 'altar' },
  { x: 1, y: 4, elevation: 4.12, zoneIndex: 3, ring: 'mountain', type: 'draw' },
  { x: 2, y: 4, elevation: 4.24, zoneIndex: 3, ring: 'mountain', type: 'rent' },
  { x: 3, y: 4, elevation: 4.36, zoneIndex: 3, ring: 'mountain', type: 'maze_slot' },
  { x: 4, y: 4, elevation: 4.48, zoneIndex: 3, ring: 'mountain', type: 'gold' },
  { x: 4, y: 3, elevation: 4.6, zoneIndex: 3, ring: 'mountain', type: 'event' },
  { x: 4, y: 2, elevation: 4.72, zoneIndex: 3, ring: 'mountain', type: 'shop' },

  // Zone 4 · 凛冬雪巅 (Steps 49..60)
  { x: 3.5, y: 2, elevation: 4.88, zoneIndex: 4, ring: 'mountain', type: 'maze_slot' },
  { x: 3, y: 2, elevation: 5.04, zoneIndex: 4, ring: 'mountain', type: 'gold' },
  { x: 2.5, y: 2, elevation: 5.2, zoneIndex: 4, ring: 'mountain', type: 'hazard' },
  { x: 2, y: 2, elevation: 5.36, zoneIndex: 4, ring: 'mountain', type: 'event' },
  { x: 2, y: 2.5, elevation: 5.52, zoneIndex: 4, ring: 'mountain', type: 'draw' },
  { x: 2, y: 3, elevation: 5.68, zoneIndex: 4, ring: 'mountain', type: 'altar' },
  { x: 2.5, y: 3, elevation: 5.84, zoneIndex: 4, ring: 'mountain', type: 'maze_slot' },
  { x: 3, y: 3, elevation: 6.0, zoneIndex: 4, ring: 'mountain', type: 'hazard' },
  { x: 3, y: 2.6, elevation: 6.16, zoneIndex: 4, ring: 'mountain', type: 'gold' },
  { x: 2.7, y: 2.4, elevation: 6.32, zoneIndex: 4, ring: 'mountain', type: 'event' },
  { x: 2.4, y: 2.5, elevation: 6.48, zoneIndex: 4, ring: 'mountain', type: 'hazard' },

  // Step 60: 凛冬创界山巅 (Summit Iron-Ice Crown Sanctuary!)
  { x: 2.5, y: 2.5, elevation: 7.2, zoneIndex: 4, ring: 'summit', type: 'summit' },
];

export const BOARD_TILES: BoardTile[] = CLIMB_TRACK.map((item, idx) => {
  const meta = TILE_META[item.type];
  const bp: TileBlueprint = {
    type: item.type,
    label: meta.label,
    description: meta.description,
    gridX: item.x,
    gridY: item.y,
    elevation: item.elevation,
    zoneIndex: item.zoneIndex,
    ring: item.ring,
    legoColor: meta.color,
  };
  return {
    index: idx,
    stepNumber: idx + 1,
    ...bp,
  };
});

export const TOTAL_BOARD_TILES = BOARD_TILES.length; // 60
export const SUMMIT_TILE_INDEX = BOARD_TILES.length - 1; // 59
export const DEFAULT_MAX_ROUNDS = 0; // 0 = 不限制回合数（房主可在建房大厅按需设限）
