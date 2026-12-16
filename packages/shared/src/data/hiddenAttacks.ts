export type HiddenAttackId =
  | 'dim_strike'
  | 'swap_pos'
  | 'sky_maze'
  | 'steal_copy'
  | 'double_why'
  | 'force_bacardi'
  | 'extend_night'
  | 'gold_siphon'
  | 'pact_reflect'
  | 'uno_storm'
  | 'card_seal'
  | 'earth_cataclysm';

export interface HiddenAttackDefinition {
  id: HiddenAttackId;
  code: string;
  name: string;
  description: string;
  requiresTarget: boolean;
}

export const HIDDEN_ATTACK_POOL: Record<HiddenAttackId, HiddenAttackDefinition> = {
  dim_strike: {
    id: 'dim_strike',
    code: '01',
    name: '降维打击',
    description: '令目标下回合的 20 面骰退化为【0/1/2 异种骰】，龟速爬行！',
    requiresTarget: true,
  },
  swap_pos: {
    id: 'swap_pos',
    code: '02',
    name: '偷梁换柱',
    description: '强行与 1 名存活玩家互换当前棋盘位置！',
    requiresTarget: true,
  },
  sky_maze: {
    id: 'sky_maze',
    code: '03',
    name: '天降迷宫',
    description: '无视牌堆，直接召唤 1 座乐高迷宫高墙砸在目标正前方！',
    requiresTarget: true,
  },
  steal_copy: {
    id: 'steal_copy',
    code: '04',
    name: '暗渡陈仓',
    description: '秘密复制目标 1 张手牌，并顺走 1 个金元宝。',
    requiresTarget: true,
  },
  double_why: {
    id: 'double_why',
    code: '05',
    name: '连环逼问',
    description: '立刻对目标发动 1 次高压【灵魂拷问】红警报陷阱 QTE！',
    requiresTarget: true,
  },
  force_bacardi: {
    id: 'force_bacardi',
    code: '06',
    name: '强制冰锐',
    description: '给当前领跑的最多 2 名对手直接灌下百加得冰锐（HP -1 且微醺）！',
    requiresTarget: false,
  },
  extend_night: {
    id: 'extend_night',
    code: '07',
    name: '黑夜延长',
    description: '暗中操纵判定牌，强制下一轮必定进入【黑桃黑夜】！',
    requiresTarget: false,
  },
  gold_siphon: {
    id: 'gold_siphon',
    code: '08',
    name: '元宝虹吸',
    description: '从全场元宝最多的对手处吸走 2 个金元宝归自己所有！',
    requiresTarget: false,
  },
  pact_reflect: {
    id: 'pact_reflect',
    code: '09',
    name: '契约反噬',
    description: '给自己套上反噬暗印：下次遭到攻击时免伤并反弹攻击者 2 点血量！',
    requiresTarget: false,
  },
  uno_storm: {
    id: 'uno_storm',
    code: '10',
    name: 'UNO 逆转风暴',
    description: '立刻反转行动顺序，并令所有其他存活玩家后退 1 格并弃 1 张牌！',
    requiresTarget: false,
  },
  card_seal: {
    id: 'card_seal',
    code: '11',
    name: '点卡封印',
    description: '击碎目标的护盾、扣除其 1 点血量并令其下回合无法移动！',
    requiresTarget: true,
  },
  earth_cataclysm: {
    id: 'earth_cataclysm',
    code: '12',
    name: '大地裂变·终极',
    description: '撕裂目标脚下的乐高积木，使其直接跌回当前大环起点（最多暴退 10 格）！',
    requiresTarget: true,
  },
};

export const ALL_HIDDEN_ATTACK_IDS = Object.keys(HIDDEN_ATTACK_POOL) as HiddenAttackId[];
