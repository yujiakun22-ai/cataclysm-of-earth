import type {
  ActionBeamView,
  CardInstance,
  ClientGameView,
  DareContractId,
  HiddenAttackId,
  PlayerPublicView,
} from '@cataclysm/shared';
import { DARE_CONTRACTS, HIDDEN_ATTACK_POOL } from '@cataclysm/shared';

export interface ActiveActionFx {
  beam: ActionBeamView;
  startedAtMs: number;
  expiresAtMs: number;
  durationMs: number;
}

export interface TargetPreviewHint {
  text: string;
  tone: 'danger' | 'warn' | 'info' | 'gold';
}

const UNO_HEX: Record<NonNullable<CardInstance['unoColor']>, string> = {
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22c55e',
  yellow: '#facc15',
};

export function getCardAccentHex(card: CardInstance): string {
  switch (card.kind) {
    case 'poker_strike':
      return '#f43f5e';
    case 'uno_plus2':
      return card.unoColor ? UNO_HEX[card.unoColor] : '#ef4444';
    case 'uno_reverse':
      return card.unoColor ? UNO_HEX[card.unoColor] : '#38bdf8';
    case 'uno_skip':
      return card.unoColor ? UNO_HEX[card.unoColor] : '#22c55e';
    case 'uno_wild':
      return '#a855f7';
    case 'stratagem_snatch':
      return '#f59e0b';
    case 'stratagem_divert':
      return '#fb923c';
    case 'stratagem_deceive':
      return '#38bdf8';
    case 'stratagem_nullify':
      return '#10b981';
    case 'stratagem_borrow_knife':
      return '#e11d48';
    case 'stratagem_lure':
      return '#eab308';
    case 'chaos_maze':
      return '#f97316';
    case 'chaos_why_trap':
      return '#d946ef';
    case 'chaos_treasure':
      return '#facc15';
  }
}

export function getCardIcon(card: CardInstance): string {
  switch (card.kind) {
    case 'poker_strike':
      return '⚔️';
    case 'uno_plus2':
      return '💣';
    case 'uno_reverse':
      return '🔄';
    case 'uno_skip':
      return '🚫';
    case 'uno_wild':
      return '🌈';
    case 'stratagem_snatch':
      return '🪢';
    case 'stratagem_divert':
      return '💨';
    case 'stratagem_deceive':
      return '🛡️';
    case 'stratagem_nullify':
      return '☯️';
    case 'stratagem_borrow_knife':
      return '🗡️';
    case 'stratagem_lure':
      return '⛓️';
    case 'chaos_maze':
      return '🧱';
    case 'chaos_why_trap':
      return '🚨';
    case 'chaos_treasure':
      return '🎁';
  }
}

/**
 * Computes a concise, strictly public-info preview of what happens when targeting `target`.
 */
export function getTargetPreviewHint(
  source:
    | { type: 'card'; card: CardInstance }
    | { type: 'hidden'; id: HiddenAttackId }
    | { type: 'dare'; id: DareContractId },
  target: PlayerPublicView,
  goalSteps = 60,
  options?: { proxyPlayerName?: string | null; isSelectedProxy?: boolean },
): TargetPreviewHint {
  if (source.type === 'dare') {
    if (target.hasShield) {
      return { text: '🛡️ 有护盾（将破盾并减半大冒险效果）', tone: 'warn' };
    }
    const map: Record<DareContractId, string> = {
      heavy_burden: `退至第 ${Math.max(1, target.position - 1)} 格 · 改掷异种骰`,
      open_hand: `全手牌(${target.handCount})公开 2 轮 · HP -1`,
      duel_showdown: '拼点数 · 败者退3格弃1牌-1血',
      vow_of_silence: '弃2牌 · 微醺 · 下回合禁牌',
    };
    return { text: map[source.id] ?? DARE_CONTRACTS[source.id].name, tone: 'danger' };
  }

  if (source.type === 'hidden') {
    const map: Record<HiddenAttackId, string> = {
      dim_strike: '下回合改掷 0/1/2 异种骰',
      swap_pos: `与对方第 ${target.position + 1} 格互换`,
      sky_maze: `在前方第 ${Math.min(Math.max(1, goalSteps - 1), Math.max(2, target.position + 2))} 格砸高墙`,
      steal_copy: target.handCount > 0 ? '复制 1 张手牌 + 搜刮元宝' : '对方空手 · 仅搜刮元宝',
      double_why: '发起高压禁词 QTE',
      force_bacardi: 'HP -1 且微醺',
      extend_night: '锁定下轮黑夜',
      gold_siphon: '吸走最多 2 元宝',
      pact_reflect: '自身获得反噬暗印',
      uno_storm: '全员退1格弃1牌',
      card_seal: target.hasShield ? '破盾 · HP -1 · 定身 1 回合' : 'HP -1 · 定身 1 回合',
      earth_cataclysm: '撕裂底板 · 最多暴退 10 格！',
    };
    return { text: map[source.id] ?? HIDDEN_ATTACK_POOL[source.id].name, tone: 'danger' };
  }

  const { card } = source;
  if (card.isAttack) {
    if (target.hasPactReflect) {
      return { text: '⚠️ 有契约反噬！会反弹你 2 血', tone: 'warn' };
    }
    if (target.hasShield) {
      return { text: '🛡️ 有护盾（将挡下本次攻击）', tone: 'warn' };
    }
    if (card.kind === 'uno_plus2') {
      return {
        text: target.handCount < 2 ? '手牌<2必说真心话 + 退1格' : '防御二选一 · 额外退 1 格',
        tone: 'danger',
      };
    }
    if (card.kind === 'stratagem_borrow_knife') {
      if (options?.isSelectedProxy) {
        return {
          text: '🗡️ 已选为借刀方（点 TA 将改为自动换刀）',
          tone: 'warn',
        };
      }
      if (options?.proxyPlayerName) {
        return {
          text:
            target.handCount < 2
              ? `借 ${options.proxyPlayerName} 之刃 · 手牌<2必真心话`
              : `借 ${options.proxyPlayerName} 之刃 · 弃牌工具人+1币+1牌`,
          tone: 'danger',
        };
      }
      return {
        text: target.handCount < 2 ? '借刀强袭 · 必说真心话' : '借领跑者之刃逼迫防御 · 弃牌工具人+1币+1牌',
        tone: 'danger',
      };
    }
    return {
      text: target.handCount < 2 ? '手牌<2 · 逼迫说真心话' : '逼迫弃光手牌或说真心话',
      tone: 'danger',
    };
  }

  switch (card.kind) {
    case 'stratagem_snatch':
      return {
        text: target.handCount > 0 ? '随机顺走 1 牌 · 搜刮元宝' : '对方空手 · 仅搜刮元宝',
        tone: target.handCount > 0 ? 'gold' : 'warn',
      };
    case 'stratagem_divert': {
      const dest = Math.max(0, target.position - 3) + 1;
      const drop = target.position - (dest - 1);
      return {
        text: drop > 0 ? `退 ${drop} 格至第 ${dest} 格 · 己进 1 格` : '已在起点 · 仅己进 1 格',
        tone: drop > 0 ? 'info' : 'warn',
      };
    }
    case 'stratagem_lure':
      return {
        text: target.isRooted ? '对方已定身 · 塞1牌 己+1币' : '塞 1 牌并定身 · 己 +1 元宝',
        tone: target.isRooted ? 'warn' : 'info',
      };
    case 'uno_skip':
      return {
        text: target.isTipsy ? '对方已微醺 · 你仍摸 1 牌' : '贴微醺(下次-3) · 你摸 1 牌',
        tone: target.isTipsy ? 'warn' : 'info',
      };
    case 'chaos_why_trap':
      return { text: '发起禁词“为什么”QTE', tone: 'danger' };
    default:
      return { text: card.shortDesc ?? card.description, tone: 'info' };
  }
}

export function getSelfDropInfo(
  card: CardInstance,
  view: ClientGameView,
): { scopeLabel: string; targetBadge: string; effectHint: string; icon: string; accentHex: string } {
  const accentHex = getCardAccentHex(card);
  const icon = getCardIcon(card);
  switch (card.kind) {
    case 'uno_reverse': {
      const nextDir = view.turnDirection === 1 ? '↺ 逆时针' : '↻ 顺时针';
      return {
        scopeLabel: '释放到全场棋盘',
        targetBadge: '全体玩家',
        effectHint: `立刻将行动顺序翻转为【${nextDir}】，并摸 1 张牌`,
        icon,
        accentHex,
      };
    }
    case 'chaos_maze':
      return {
        scopeLabel: '上交给 AI 展博上帝',
        targetBadge: '领跑者前方',
        effectHint: '展博立刻在当前领跑者（或暗拍目标）前方砸下乐高迷宫高墙！',
        icon,
        accentHex,
      };
    case 'stratagem_deceive':
      return {
        scopeLabel: '对自己释放',
        targetBadge: '自身',
        effectHint: '摸 2 张手牌并在周身展开 1 层法力护盾',
        icon,
        accentHex,
      };
    case 'stratagem_nullify':
      return {
        scopeLabel: '对自己释放',
        targetBadge: '自身',
        effectHint: '清除微醺 / 异种骰 / 定身，并恢复 1 血与 +1 金元宝',
        icon,
        accentHex,
      };
    case 'uno_wild':
      return {
        scopeLabel: '对自己释放',
        targetBadge: '自身',
        effectHint: '清除全部负面状态，获得 +2 金元宝并摸 1 张牌',
        icon,
        accentHex,
      };
    case 'chaos_treasure':
      return {
        scopeLabel: '对自己释放',
        targetBadge: '自身',
        effectHint: '打开圣衣宝箱：获得 +2 金元宝并立刻前进 2 格',
        icon,
        accentHex,
      };
    default:
      return {
        scopeLabel: '拖到此处释放',
        targetBadge: '立即生效',
        effectHint: card.description,
        icon,
        accentHex,
      };
  }
}

export function beamToPreviewCard(beam: ActionBeamView): CardInstance | null {
  if (beam.sourceType !== 'card' || !beam.cardFamily || !beam.cardKind) return null;
  return {
    uid: `preview_${beam.id}`,
    kind: beam.cardKind,
    family: beam.cardFamily,
    name: beam.label,
    description: beam.effectSummary,
    shortDesc: beam.effectSummary,
    suit: beam.cardSuit,
    rank: beam.cardRank,
    unoColor: beam.cardUnoColor,
    requiresTarget: beam.targetScope === 'player',
    isAttack:
      beam.cardKind === 'poker_strike' ||
      beam.cardKind === 'uno_plus2' ||
      beam.cardKind === 'stratagem_borrow_knife',
  };
}
