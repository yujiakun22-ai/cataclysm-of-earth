import type { CardInstance } from '../types/game.js';

let cardSeq = 0;

function makeUid(prefix: string): string {
  cardSeq += 1;
  return `${prefix}_${cardSeq}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Full 96-card mixed deck per GDD Section 6:
 * - 32 Three-Kingdoms Stratagem Cards
 * - 24 UNO Action Cards
 * - 24 Standard Poker Strike Cards
 * - 16 Lego Maze & Chaos Cards
 */
export function createStarterDeck(rng: () => number = Math.random): CardInstance[] {
  const cards: CardInstance[] = [];

  // 1. Poker Strike Cards (24 cards: 4 suits x 6 ranks)
  const suits: Array<'spade' | 'heart' | 'club' | 'diamond'> = ['spade', 'heart', 'club', 'diamond'];
  const suitLabels = { spade: '♠', heart: '♥', club: '♣', diamond: '♦' };
  const ranks = [7, 8, 9, 10, 11, 13];
  const rankLabels: Record<number, string> = { 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 13: 'K' };

  for (const suit of suits) {
    for (const rank of ranks) {
      cards.push({
        uid: makeUid('pk'),
        kind: 'poker_strike',
        family: 'poker',
        name: `扑克突袭 ${suitLabels[suit]}${rankLabels[rank]}`,
        description: '对 1 名存活玩家发动攻击，逼迫对方【弃光手牌】或【说出真心话】！',
        suit,
        rank,
        requiresTarget: true,
        isAttack: true,
        actionTag: 'attack',
        shortDesc: '逼对手弃牌或泄密',
      });
    }
  }

  // 2. Three-Kingdoms Stratagem Cards (32 cards)
  for (let i = 0; i < 6; i++) {
    cards.push({
      uid: makeUid('st'),
      kind: 'stratagem_snatch',
      family: 'stratagem',
      name: '顺手牵羊',
      description: '从 1 名目标玩家手中随机顺走 1 张牌并顺带摸 1 个金元宝。',
      requiresTarget: true,
      isAttack: false,
      actionTag: 'utility',
      shortDesc: '顺走敌1牌+1元宝',
    });
  }
  for (let i = 0; i < 6; i++) {
    cards.push({
      uid: makeUid('st'),
      kind: 'stratagem_divert',
      family: 'stratagem',
      name: '围魏救赵',
      description: '令 1 名领跑玩家立刻后退 3 格，自己前进 1 格。',
      requiresTarget: true,
      isAttack: false,
      actionTag: 'position',
      shortDesc: '敌退3格 · 己进1格',
    });
  }
  for (let i = 0; i < 6; i++) {
    cards.push({
      uid: makeUid('st'),
      kind: 'stratagem_deceive',
      family: 'stratagem',
      name: '瞒天过海',
      description: '主动打出：摸 2 牌并获护盾；或在受击防御时消耗本牌【伪造假真心话】骗过全场！',
      requiresTarget: false,
      isAttack: false,
      actionTag: 'utility',
      shortDesc: '摸2牌获盾/伪造假话',
    });
  }
  for (let i = 0; i < 5; i++) {
    cards.push({
      uid: makeUid('st'),
      kind: 'stratagem_nullify',
      family: 'stratagem',
      name: '无懈可击',
      description: '立刻解除自身的【冰锐眩晕/异种骰/定身】并获得 +1 血量与 +1 元宝。',
      requiresTarget: false,
      isAttack: false,
      actionTag: 'utility',
      shortDesc: '清负面 · 回1血+1币',
    });
  }
  for (let i = 0; i < 5; i++) {
    cards.push({
      uid: makeUid('st'),
      kind: 'stratagem_borrow_knife',
      family: 'stratagem',
      name: '借刀杀人',
      description: '指定工具人 A 借刀强袭目标 B，逼迫 B 陷入【防御二选一】；若 B 选择弃光手牌，A 渔翁得利获得 +1 元宝并摸 1 牌！',
      requiresTarget: true,
      isAttack: true,
      actionTag: 'attack',
      shortDesc: '借A刀袭B·B弃牌A得1币1牌',
    });
  }
  for (let i = 0; i < 4; i++) {
    cards.push({
      uid: makeUid('st'),
      kind: 'stratagem_lure',
      family: 'stratagem',
      name: '欲擒故纵',
      description: '大方塞给目标 1 张牌，但将其定身（下回合无法掷骰前进）并令自己 +1 元宝！',
      requiresTarget: true,
      isAttack: false,
      actionTag: 'position',
      shortDesc: '定身对手 · 己+1币',
    });
  }

  // 3. UNO Action Cards (24 cards)
  const colors: Array<'red' | 'blue' | 'green' | 'yellow'> = ['red', 'blue', 'green', 'yellow'];
  for (let i = 0; i < 8; i++) {
    cards.push({
      uid: makeUid('uno'),
      kind: 'uno_plus2',
      family: 'uno',
      name: 'UNO +2 炸弹',
      description: '对 1 名目标扔出 +2 炸弹，强制其陷入【防御二选一】并额外后退 1 格！',
      unoColor: colors[i % 4],
      requiresTarget: true,
      isAttack: true,
      actionTag: 'attack',
      shortDesc: '逼泄密并击退1格',
    });
  }
  for (let i = 0; i < 6; i++) {
    cards.push({
      uid: makeUid('uno'),
      kind: 'uno_reverse',
      family: 'uno',
      name: 'UNO 反转方向',
      description: '立刻反转白天行动顺序，并摸 1 张牌。',
      unoColor: colors[i % 4],
      requiresTarget: false,
      isAttack: false,
      actionTag: 'position',
      shortDesc: '反转顺逆序+摸1牌',
    });
  }
  for (let i = 0; i < 6; i++) {
    cards.push({
      uid: makeUid('uno'),
      kind: 'uno_skip',
      family: 'uno',
      name: 'UNO 跳过禁令',
      description: '给 1 名对手贴上【微醺减速】标记，使其下次跑图点数 -3 并摸 1 牌。',
      unoColor: colors[i % 4],
      requiresTarget: true,
      isAttack: false,
      actionTag: 'position',
      shortDesc: '令敌微醺减速+摸1牌',
    });
  }
  for (let i = 0; i < 4; i++) {
    cards.push({
      uid: makeUid('uno'),
      kind: 'uno_wild',
      family: 'uno',
      name: 'UNO 变色万能牌',
      description: '自由切换局势：立刻获得 +2 金元宝、摸 1 张牌并清除自身负面状态！',
      unoColor: colors[i % 4],
      requiresTarget: false,
      isAttack: false,
      actionTag: 'utility',
      shortDesc: '清负面 · +2币+摸1牌',
    });
  }

  // 4. Lego Maze & Chaos Cards (16 cards)
  for (let i = 0; i < 6; i++) {
    cards.push({
      uid: makeUid('ch'),
      kind: 'chaos_maze',
      family: 'chaos',
      name: '乐高迷宫卡',
      description: '上交给 AI 展博上帝！展博立刻在领跑者（或贿赂指定目标）前方砸下乐高高墙！',
      requiresTarget: false,
      isAttack: false,
      actionTag: 'position',
      shortDesc: '在头名前方砸高墙',
    });
  }
  for (let i = 0; i < 6; i++) {
    cards.push({
      uid: makeUid('ch'),
      kind: 'chaos_why_trap',
      family: 'chaos',
      name: '灵魂拷问（警报陷阱）',
      description: '对 1 名玩家发起反问 QTE！若对方手滑点到含本局禁词的选项，立刻响红警报并灌冰锐！',
      requiresTarget: true,
      isAttack: false,
      actionTag: 'attack',
      shortDesc: '禁词拷问陷阱',
    });
  }
  for (let i = 0; i < 4; i++) {
    cards.push({
      uid: makeUid('ch'),
      kind: 'chaos_treasure',
      family: 'chaos',
      name: '圣衣宝箱',
      description: '打开展博藏起来的圣衣宝箱：直接获得 +2 金元宝与前进 2 格！',
      requiresTarget: false,
      isAttack: false,
      actionTag: 'position',
      shortDesc: '直冲2格 · +2元宝',
    });
  }

  return shuffleArray(cards, rng);
}

export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const WHY_QTE_PROMPTS: Array<{
  prompt: string;
  buildTrapText: (keyword: string) => string;
  safeOptions: string[];
}> = [
  {
    prompt: '“展博刚刚把迷宫墙直接砸你脸上了，你此刻最想脱口而出的一句话是——”',
    buildTrapText: (keyword) => `这也太坑了吧，${keyword}！！`,
    safeOptions: [
      '我接受命运的安排！',
      '展博老师规则真严谨！',
      '淡定，我稳如泰山！',
      '区区高墙难不倒我！',
    ],
  },
  {
    prompt: '“有人半夜顺走了你的元宝还让你交房租，你脱口而出——”',
    buildTrapText: (keyword) => `气死我了！${keyword}啊？！`,
    safeOptions: [
      '没事，格局打开！',
      '区区元宝身外之物！',
      '恭喜发财，我下次再赚！',
      '笑纳了，继续爬创界山！',
    ],
  },
  {
    prompt: '“刚准备登顶创界山结果摇出了大失败 1 点，你大喊——”',
    buildTrapText: (keyword) => `天呐，${keyword}！`,
    safeOptions: [
      '这骰子绝对很公平！',
      '我自愿在原地欣赏风景！',
      '原地歇歇脚也不错！',
      '下回合一定二十点暴击！',
    ],
  },
];

export const SAFE_QTE_FALLBACK_OPTIONS: readonly string[] = [
  '保持冷静，沉默是金！',
  '微笑面对一切！',
  '继续前进，绝不嘴瓢！',
  '嗯嗯，我都听展博的！',
  '……（保持沉默）',
  '👍（只比个赞）',
];

export const ZHANBO_LINES = {
  gameStart: '欢迎来到我闭关七天七夜呕心沥血研发的《开天辟地之大地的裂变》！全员暗设的全局禁词已生效，聊天室触发任意禁词立刻拉响红警报！',
  nightFall: '全楼停电！黑桃降临——天黑请闭眼，各职业按顺序悄悄执行你们的秘密任务！',
  dayBreak: '红桃降临，天亮了！请各位摸牌互坑或者掷出神圣的 20 面骰攀登创界山！',
  alarmWhy: '哔——哔——哔——！警报拉响！有人说出了禁忌词！快把百加得冰锐端上来！',
  crit20: '哇塞！20 点超级大暴击！！触发传说中的【连续攻击】，对手准备接招吧！',
  fumble1: '哈哈哈哈 1 点大失败！你踩到一块散落的乐高积木，疼得原地抱脚！',
  mazeDrop: '收到迷宫卡！作为至高无上的 AI 展博上帝，我决定把这堵墙严丝合缝地堵在领跑者脸上！',
  goldDare: '集齐金元宝！发动强制大冒险特权！',
  bribeOpen: '本轮结束！进入【暗拍贿赂 & 神鬼契约】密室时间——不限时思考，全员就绪后自动进入下轮！',
  bribeWin: '咳咳，某位不愿透露姓名的有缘人很有诚意，AI 展博上帝决定稍微偏心那么亿点点……',
  pactSigned: '雷声轰鸣！有人与上帝签下了【神鬼契约】——放弃直登优先权，换取免死庇护与 2 张传说隐藏攻击！',
  elderThunderHit: '正道的光！神仙长老发动【天雷诛杀】一击识破邪道真身！',
  elderThunderMiss: '糟糕！！神仙长老误判正道良民！根据展博铁律，长老当场丧失全部手牌并罚喝冰锐！',
  kunlunCash: '沉默爆发！昆仑奴攒满 100 元点卡能量，发动钞能力强行改写战局！',
};
