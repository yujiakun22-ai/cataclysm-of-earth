import type { TileType } from '@cataclysm/shared';

export type TableTheme = 'ember' | 'aurora' | 'jade';
export interface Palette {
  id: TableTheme;
  name: string;
  accent: string;
  rim: string;
  base: string;
  shadow: string;
  faces: Record<TileType, string>;
}

export const TABLE_THEMES: Record<TableTheme, Palette> = {
  ember: {
    id: 'ember', name: '熔金火山', accent: '#ffb352', rim: '#b77547', base: '#753929', shadow: '#321723',
    faces: { start: '#ffd784', gold: '#ffc14e', draw: '#5acdbd', rent: '#70b0e1', event: '#bb93ed',
      maze_slot: '#ff8c53', altar: '#ff6880', shop: '#52bea6', hazard: '#ff6052', summit: '#fff29c' },
  },
  aurora: {
    id: 'aurora', name: '星轨冰晶', accent: '#79ecff', rim: '#437de2', base: '#163466', shadow: '#10102f',
    faces: { start: '#a2efff', gold: '#ffe482', draw: '#45dcd9', rent: '#82adff', event: '#bb98ff',
      maze_slot: '#f89bce', altar: '#da76fc', shop: '#69eaca', hazard: '#ff6e9c', summit: '#e1ffff' },
  },
  jade: {
    id: 'jade', name: '云雾仙山', accent: '#ffe49f', rim: '#ab9d64', base: '#357466', shadow: '#102f35',
    faces: { start: '#fff3c6', gold: '#f8cf74', draw: '#8ad9ac', rent: '#80bdbd', event: '#cbafdf',
      maze_slot: '#f6ad75', altar: '#ee907c', shop: '#5ed6b9', hazard: '#e7806e', summit: '#ffface' },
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

// 24 outer steps, 16 inner steps and two summit steps. Both 2.5D SVG and 3D Lego grid share this spiral topology.
export const sceneWidth = 940;
export const sceneHeight = 580;

export function tileGridCoord(index: number): { gx: number; gz: number; height: number } {
  const inner = index >= 24;
  const n = inner ? 4 : 6;
  const i = inner ? index - 24 : index;
  const inset = inner ? 1 : 0;
  let gx = inset + Math.max(0, Math.min(i, n, 3 * n - i));
  let gz = inset + Math.max(0, Math.min(n, 2 * n - i), i - 3 * n);
  if (index >= 40) {
    gx = index === 40 ? 2 : 3;
    gz = 6 - gx;
  }
  let height: number;
  if (index < 24) {
    height = 0.42 + (index / 23) * 0.48;
  } else if (index < 40) {
    height = 1.18 + ((index - 24) / 15) * 0.68;
  } else if (index === 40) {
    height = 2.14;
  } else {
    height = 2.48;
  }
  return { gx, gz, height };
}

export function tilePoint(index: number) {
  const { gx: x, gz: y } = tileGridCoord(index);
  const inner = index >= 24;
  return { x: 470 + (x - y) * 61, y: 85 + (x + y) * 34 - (index === 41 ? -17 : inner ? 7 : 0) };
}
