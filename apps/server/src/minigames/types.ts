import type {
  ClientFinaleView,
  FinaleMinigameId,
  GhostCardInstance,
} from '@cataclysm/shared';
import type { ServerPlayerState } from '../engine/types.js';

export interface FinaleActionInput {
  action:
    | 'SHOWDOWN_SWAP'
    | 'SHOWDOWN_RAISE'
    | 'SHOWDOWN_LOCK'
    | 'UNO_PLAY'
    | 'UNO_DRAW'
    | 'BACARDI_PEEK'
    | 'BACARDI_BLUFF'
    | 'BACARDI_CLAIM';
  cardUid?: string;
  chosenColor?: 'red' | 'blue' | 'green' | 'yellow';
  bottleIndex?: number;
  bluffText?: string;
}

export interface GhostInterfereInput {
  ghostCardUid: string;
  targetPlayerId?: string;
  chosenColor?: 'red' | 'blue' | 'green' | 'yellow';
  bottleIndex?: number;
  secondBottleIndex?: number;
  hintText?: string;
}

export interface FinaleActionResult {
  ok: boolean;
  error?: string;
  log?: string;
}

export interface FinaleSession {
  id: FinaleMinigameId;
  finalistIds: string[];
  ghostIds: string[];
  ghostHands: Record<string, GhostCardInstance[]>;
  handleAction(playerId: string, input: FinaleActionInput): FinaleActionResult;
  handleGhostInterfere(ghostId: string, input: GhostInterfereInput): FinaleActionResult;
  tick(now: number, playersById: Map<string, ServerPlayerState>): { changed: boolean; logs: string[] };
  projectView(viewerPlayerId: string | null, isSpectator: boolean): ClientFinaleView;
  getCompletion(now?: number): { done: boolean; winnerIds: string[]; summary: string } | null;
}

export function dealGhostCards(
  finaleId: FinaleMinigameId,
  ghostIds: string[],
): Record<string, GhostCardInstance[]> {
  const hands: Record<string, GhostCardInstance[]> = {};
  let seq = 0;

  for (const gid of ghostIds) {
    if (finaleId === 'showdown') {
      hands[gid] = [
        {
          uid: `gc_${++seq}`,
          kind: 'GHOST_REVEAL',
          name: '幽灵掀牌',
          description: '强行翻开 1 名决赛选手的 1 张暗牌向全场曝光！',
        },
        {
          uid: `gc_${++seq}`,
          kind: 'GHOST_SWAP_CARD',
          name: '偷天换牌',
          description: '暗中把 1 名决赛选手的 1 张底牌随机替换成牌堆新牌！',
        },
      ];
    } else if (finaleId === 'uno_bomb') {
      hands[gid] = [
        {
          uid: `gc_${++seq}`,
          kind: 'GHOST_FORCE_COLOR',
          name: '强制变色',
          description: '突然篡改当前 UNO 场上颜色，坑害正在出牌的选手！',
        },
        {
          uid: `gc_${++seq}`,
          kind: 'GHOST_ADD_BOMB',
          name: '火上浇油 +1',
          description: '往场上的定时炸弹里再偷偷塞 +1 张罚牌！',
        },
      ];
    } else {
      hands[gid] = [
        {
          uid: `gc_${++seq}`,
          kind: 'GHOST_PEEK_BOTTLE',
          name: '幽灵透视弹幕',
          description: '偷看桌上 1 瓶冰锐的真实品质，并向全场发一条匿名弹幕（可好心可误导）！',
        },
        {
          uid: `gc_${++seq}`,
          kind: 'GHOST_SHUFFLE_TWO',
          name: '鬼手调包',
          description: '趁大家不注意，偷偷互换桌上 2 瓶百加得冰锐的位置！',
        },
      ];
    }
  }
  return hands;
}
