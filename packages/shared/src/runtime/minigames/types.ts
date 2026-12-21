import type {
  ClientFinaleView,
  FinaleMinigameId,
  GhostCardInstance,
} from '../../types/minigame.js';
import type { ServerPlayerState } from '../types.js';

export interface FinaleActionInput {
  action:
    | 'SHOWDOWN_SWAP'
    | 'SHOWDOWN_RAISE'
    | 'SHOWDOWN_PEEK'
    | 'SHOWDOWN_LOCK'
    | 'UNO_PLAY'
    | 'UNO_DRAW'
    | 'UNO_GOLD_DEFUSE'
    | 'BACARDI_PEEK'
    | 'BACARDI_BLUFF'
    | 'BACARDI_CLAIM'
    | 'BACARDI_SEAL_BOTTLE';
  cardUid?: string;
  targetPlayerId?: string;
  chosenColor?: 'red' | 'blue' | 'green' | 'yellow';
  bottleIndex?: number;
  /** Optional alias for bottleIndex (0..4), e.g. for BACARDI_SEAL_BOTTLE */
  bottleId?: number;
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

  // Balance 6–8 player finales: each ghost receives exactly 1 high-impact disruption card
  // distributed evenly across the minigame's 2 ghost card archetypes.
  ghostIds.forEach((gid, idx) => {
    const pickSecond = idx % 2 === 1;
    if (finaleId === 'showdown') {
      hands[gid] = [
        pickSecond
          ? {
              uid: `gc_${++seq}`,
              kind: 'GHOST_SWAP_CARD',
              name: '偷天换牌',
              description: '暗中把 1 名未锁牌决赛选手的 1 张底牌随机替换成牌堆新牌！',
            }
          : {
              uid: `gc_${++seq}`,
              kind: 'GHOST_REVEAL',
              name: '幽灵掀牌',
              description: '强行翻开 1 名未锁牌决赛选手的 1 张暗牌向全场曝光！',
            },
      ];
    } else if (finaleId === 'uno_bomb') {
      hands[gid] = [
        pickSecond
          ? {
              uid: `gc_${++seq}`,
              kind: 'GHOST_ADD_BOMB',
              name: '火上浇油 +1',
              description: '当场上有激活中的 +2/+4 定时炸弹时，偷偷再塞 +1 张罚牌！',
            }
          : {
              uid: `gc_${++seq}`,
              kind: 'GHOST_FORCE_COLOR',
              name: '强制变色',
              description: '突然篡改当前 UNO 场上颜色，坑害正在出牌的选手！',
            },
      ];
    } else {
      hands[gid] = [
        pickSecond
          ? {
              uid: `gc_${++seq}`,
              kind: 'GHOST_SHUFFLE_TWO',
              name: '鬼手调包',
              description: '趁大家不注意，偷偷互换桌上 2 瓶未锁定且未贴封条的百加得冰锐！',
            }
          : {
              uid: `gc_${++seq}`,
              kind: 'GHOST_PEEK_BOTTLE',
              name: '幽灵透视弹幕',
              description: '偷看桌上 1 瓶冰锐的真实品质，并向全场发一条匿名弹幕（可好心可误导）！',
            },
      ];
    }
  });
  return hands;
}
