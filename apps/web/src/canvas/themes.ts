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

// 24 outer steps, 16 inner steps and two summit steps. Both layers use this coordinate system.
export const sceneWidth = 940;
export const sceneHeight = 580;
export function tilePoint(index: number) {
  const inner = index >= 24;
  const n = inner ? 4 : 6;
  const i = inner ? index - 24 : index;
  const inset = inner ? 1 : 0;
  let x = inset + Math.max(0, Math.min(i, n, 3 * n - i));
  let y = inset + Math.max(0, Math.min(n, 2 * n - i), i - 3 * n);
  if (index >= 40) {
    x = index === 40 ? 2 : 3;
    y = 6 - x;
  }
  return { x: 470 + (x - y) * 61, y: 85 + (x + y) * 34 - (index === 41 ? -17 : inner ? 7 : 0) };
}
