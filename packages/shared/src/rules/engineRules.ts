import { ROLE_ARCHETYPE_LABELS, ROLE_DEFINITIONS } from '../data/roles.js';
import type { CardInstance, RoleArchetype, RoleId, TimeOfDay, TruthDisclosure } from '../types/game.js';

export interface D20Outcome {
  rawRoll: number;
  steps: number;
  isCrit: boolean;
  isFumble: boolean;
  isCursedDice?: boolean;
  bonusGold: number;
}

/**
 * Maps a raw D20 roll (1..20) into board steps & show-faithful special effects.
 * If isCursedDice (0/1/2 mutant six-sided die from Dim Strike / Heavy Burden),
 * player only rolls 0, 1, or 2 steps!
 */
export function mapD20Result(
  rawRoll: number,
  roleId?: RoleId,
  isTipsy = false,
  isCursedDice = false,
  dicePenalty = 0,
): D20Outcome {
  if (isCursedDice) {
    const mutantSteps = rawRoll % 3; // 0, 1, or 2
    return {
      rawRoll: mutantSteps,
      steps: mutantSteps,
      isCrit: false,
      isFumble: false,
      isCursedDice: true,
      bonusGold: 0,
    };
  }

  const clampedRaw = Math.max(1, Math.min(20, Math.round(rawRoll)));
  const totalPenalty = (isTipsy ? 3 : 0) + Math.max(0, Math.round(dicePenalty));
  const effectiveRoll = Math.max(1, clampedRaw - totalPenalty);

  const isCrit =
    !isTipsy &&
    totalPenalty === 0 &&
    (clampedRaw === 20 || (roleId === 'demon_ranger' && clampedRaw === 19));
  const isFumble = clampedRaw === 1;

  if (isFumble) {
    return { rawRoll: clampedRaw, steps: 0, isCrit: false, isFumble: true, bonusGold: 0 };
  }
  if (isCrit) {
    return { rawRoll: clampedRaw, steps: 6, isCrit: true, isFumble: false, bonusGold: 0 };
  }
  if (effectiveRoll <= 5) {
    return { rawRoll: clampedRaw, steps: 2, isCrit: false, isFumble: false, bonusGold: 0 };
  }
  if (effectiveRoll === 6) {
    return { rawRoll: clampedRaw, steps: 3, isCrit: false, isFumble: false, bonusGold: 1 };
  }
  if (effectiveRoll <= 12) {
    return { rawRoll: clampedRaw, steps: 4, isCrit: false, isFumble: false, bonusGold: 0 };
  }
  if (effectiveRoll <= 17) {
    return { rawRoll: clampedRaw, steps: 5, isCrit: false, isFumble: false, bonusGold: 0 };
  }
  return { rawRoll: clampedRaw, steps: 6, isCrit: false, isFumble: false, bonusGold: 0 };
}

export function determineNextTimeOfDay(
  round: number,
  consecutiveDays: number,
  consecutiveNights: number,
  rng: () => number = Math.random,
  warmupDayRounds = 2,
): TimeOfDay {
  if (round <= warmupDayRounds) return 'DAY';
  if (consecutiveNights >= 1) return 'DAY';
  if (consecutiveDays >= 2) return 'NIGHT';
  return rng() < 0.34 ? 'NIGHT' : 'DAY';
}

export const MIN_TABOO_KEYWORD_LENGTH = 3;
export const MAX_TABOO_KEYWORD_LENGTH = 16;

export const BOT_TABOO_KEYWORDS: readonly string[] = [
  '凭什么',
  '不是我',
  '救命啊',
  '太离谱',
  '真无语',
  '绝对不是',
  '我是好人',
  '别针对我',
  '没元宝了',
  '怎么回事',
  '怀疑你',
  '这不公平',
  '谁是魔王',
  '太惨了',
  '放过我吧',
  '有内鬼',
  '好险啊',
  '完蛋了',
  '饶了我',
  '太狠了',
];

export function normalizeTabooText(text: string): string {
  return text.replace(/\s+/g, '').toLowerCase();
}

/**
 * Counts meaningful characters (letters, CJK ideographs, digits) in a taboo keyword,
 * ignoring whitespace and punctuation so players cannot bypass the >=3-char rule with spaces or symbols.
 */
export function countTabooKeywordChars(raw: string): number {
  const matches = raw.match(/[\p{L}\p{N}]/gu);
  return matches ? matches.length : 0;
}

export function validateTabooKeyword(
  raw: string,
): { ok: true; keyword: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: `请输入至少 ${MIN_TABOO_KEYWORD_LENGTH} 个字的全局禁词` };
  }
  if (Array.from(trimmed).length > MAX_TABOO_KEYWORD_LENGTH) {
    return { ok: false, error: `禁词长度不能超过 ${MAX_TABOO_KEYWORD_LENGTH} 个字` };
  }
  if (countTabooKeywordChars(trimmed) < MIN_TABOO_KEYWORD_LENGTH) {
    return {
      ok: false,
      error: `禁词必须至少包含 ${MIN_TABOO_KEYWORD_LENGTH} 个有效字（汉字、字母或数字，不含空格与标点）`,
    };
  }
  return { ok: true, keyword: trimmed };
}

/**
 * Checks whether a chat message triggers any of the active global taboo keywords.
 * Matching is case-insensitive and ignores whitespace between characters.
 */
export function detectTabooKeywords(message: string, keywords: readonly string[]): string[] {
  const normalizedMessage = normalizeTabooText(message);
  if (!normalizedMessage || keywords.length === 0) return [];
  const matched: string[] = [];
  const seen = new Set<string>();
  for (const kw of keywords) {
    const trimmed = kw.trim();
    const normalizedKw = normalizeTabooText(trimmed);
    if (
      !normalizedKw ||
      countTabooKeywordChars(trimmed) < MIN_TABOO_KEYWORD_LENGTH ||
      seen.has(normalizedKw)
    ) {
      continue;
    }
    if (normalizedMessage.includes(normalizedKw)) {
      seen.add(normalizedKw);
      matched.push(trimmed);
    }
  }
  return matched;
}

export function detectTabooKeyword(message: string, keywords: readonly string[]): string | null {
  return detectTabooKeywords(message, keywords)[0] ?? null;
}

export function canDiscardAllToDefend(handCount: number): boolean {
  return handCount >= 2;
}

export interface TruthContext {
  roleId: RoleId;
  gold: number;
  hand: CardInstance[];
  round: number;
  existingDisclosures: TruthDisclosure[];
  allActiveRoleIds: RoleId[];
  rng?: () => number;
}

export function hasExhaustedAllTruthTiers(existingDisclosures: TruthDisclosure[]): boolean {
  const maxTier = existingDisclosures.reduce((max, d) => Math.max(max, d.tier), 0);
  return maxTier >= 4;
}

export function computeTruthGoldReward(
  existingDisclosures: TruthDisclosure[],
  roleExposedPublicly: boolean,
): number {
  if (roleExposedPublicly) return 0;
  const maxTier = existingDisclosures.reduce((max, d) => Math.max(max, d.tier), 0);
  return maxTier < 4 ? 2 : 0;
}

export function buildNextTruthDisclosure(ctx: TruthContext): {
  disclosure: TruthDisclosure;
  revealedCardUids: string[];
} {
  const count = ctx.existingDisclosures.length;
  const maxTier = ctx.existingDisclosures.reduce((max, d) => Math.max(max, d.tier), 0);
  const rng = ctx.rng ?? Math.random;
  const id = `truth_${ctx.round}_${count + 1}_${Math.floor(rng() * 10000)}`;

  if (maxTier < 1) {
    const uniqueActive = [...new Set(ctx.allActiveRoleIds)];
    const myArch: RoleArchetype = ROLE_DEFINITIONS[ctx.roleId].archetype;
    const sameRoles = uniqueActive.filter((r) => ROLE_DEFINITIONS[r].archetype === myArch);
    const excluded = uniqueActive.filter((r) => ROLE_DEFINITIONS[r].archetype !== myArch);
    const sameNames = sameRoles.map((r) => ROLE_DEFINITIONS[r].name).join('/');
    return {
      disclosure: {
        id,
        tier: 1,
        round: ctx.round,
        summary: `【真心话①】身份属于「${ROLE_ARCHETYPE_LABELS[myArch]}」（可能是 ${sameNames}），当前精确持有 ${ctx.gold} 个金元宝`,
        claimedExcludedRoles: excluded,
      },
      revealedCardUids: [],
    };
  }

  if (maxTier === 1 && ctx.hand.length > 0) {
    const sample = ctx.hand.slice(0, 2);
    const names = sample.map((c) => `「${c.name}」`).join('、');
    return {
      disclosure: {
        id,
        tier: 2,
        round: ctx.round,
        summary: `【真心话②】亮出底牌：${names}`,
      },
      revealedCardUids: sample.map((c) => c.uid),
    };
  }

  if (maxTier < 3) {
    const otherRoles = [...new Set(ctx.allActiveRoleIds)].filter((r) => r !== ctx.roleId);
    const shuffled = [...otherRoles].sort(() => rng() - 0.5);
    const excluded = shuffled.slice(0, Math.min(3, shuffled.length));
    const names = excluded.map((r) => ROLE_DEFINITIONS[r].name).join(' / ');
    return {
      disclosure: {
        id,
        tier: 3,
        round: ctx.round,
        summary: `【真心话③】身份排雷：绝不是「${names}」`,
        claimedExcludedRoles: excluded,
      },
      revealedCardUids: [],
    };
  }

  const clue = ROLE_DEFINITIONS[ctx.roleId].clueKeyword;
  return {
    disclosure: {
      id,
      tier: 4,
      round: ctx.round,
      summary: `【真心话④·核心情报】身份特征：${clue}`,
    },
    revealedCardUids: [],
  };
}

const FAKE_CARD_TEMPLATES: Array<() => Omit<CardInstance, 'uid'>> = [
  () => ({
    kind: 'poker_strike',
    family: 'poker',
    name: '扑克突袭 ♥10',
    description: '对 1 名存活玩家发动攻击，逼迫对方【弃光手牌】或【说出真心话】！',
    suit: 'heart',
    rank: 10,
    requiresTarget: true,
    isAttack: true,
    actionTag: 'attack',
    shortDesc: '逼对手弃牌或泄密',
  }),
  () => ({
    kind: 'poker_strike',
    family: 'poker',
    name: '扑克突袭 ♠J',
    description: '对 1 名存活玩家发动攻击，逼迫对方【弃光手牌】或【说出真心话】！',
    suit: 'spade',
    rank: 11,
    requiresTarget: true,
    isAttack: true,
    actionTag: 'attack',
    shortDesc: '逼对手弃牌或泄密',
  }),
  () => ({
    kind: 'poker_strike',
    family: 'poker',
    name: '扑克突袭 ♦9',
    description: '对 1 名存活玩家发动攻击，逼迫对方【弃光手牌】或【说出真心话】！',
    suit: 'diamond',
    rank: 9,
    requiresTarget: true,
    isAttack: true,
    actionTag: 'attack',
    shortDesc: '逼对手弃牌或泄密',
  }),
  () => ({
    kind: 'stratagem_snatch',
    family: 'stratagem',
    name: '顺手牵羊',
    description: '从 1 名目标玩家手中随机顺走 1 张牌并顺带摸 1 个金元宝。',
    requiresTarget: true,
    isAttack: false,
    actionTag: 'utility',
    shortDesc: '顺走敌1牌+1元宝',
  }),
  () => ({
    kind: 'stratagem_divert',
    family: 'stratagem',
    name: '围魏救赵',
    description: '令 1 名领跑玩家立刻后退 3 格，自己前进 1 格。',
    requiresTarget: true,
    isAttack: false,
    actionTag: 'position',
    shortDesc: '敌退3格 · 己进1格',
  }),
  () => ({
    kind: 'stratagem_nullify',
    family: 'stratagem',
    name: '无懈可击',
    description: '立刻解除自身的【冰锐眩晕/异种骰/定身】并获得 +1 血量与 +1 元宝。',
    requiresTarget: false,
    isAttack: false,
    actionTag: 'utility',
    shortDesc: '清负面 · 回1血+1币',
  }),
  () => ({
    kind: 'uno_plus2',
    family: 'uno',
    name: 'UNO +2 炸弹',
    description: '对 1 名目标扔出 +2 炸弹，强制其陷入【防御二选一】并额外后退 1 格！',
    unoColor: 'blue',
    requiresTarget: true,
    isAttack: true,
    actionTag: 'attack',
    shortDesc: '逼泄密并击退1格',
  }),
  () => ({
    kind: 'uno_reverse',
    family: 'uno',
    name: 'UNO 反转方向',
    description: '立刻反转白天行动顺序，并摸 1 张牌。',
    unoColor: 'green',
    requiresTarget: false,
    isAttack: false,
    actionTag: 'position',
    shortDesc: '反转顺逆序+摸1牌',
  }),
  () => ({
    kind: 'chaos_maze',
    family: 'chaos',
    name: '乐高迷宫卡',
    description: '上交给 AI 展博上帝！展博立刻在领跑者（或贿赂指定目标）前方砸下乐高高墙！',
    requiresTarget: false,
    isAttack: false,
    actionTag: 'position',
    shortDesc: '在头名前方砸高墙',
  }),
  () => ({
    kind: 'chaos_treasure',
    family: 'chaos',
    name: '圣衣宝箱',
    description: '打开展博藏起来的圣衣宝箱：直接获得 +2 金元宝与前进 2 格！',
    requiresTarget: false,
    isAttack: false,
    actionTag: 'position',
    shortDesc: '直冲2格 · +2元宝',
  }),
];

function buildFakeRevealedSample(count: number, rng: () => number): CardInstance[] {
  const pool = [...FAKE_CARD_TEMPLATES].sort(() => rng() - 0.5);
  const picked = pool.slice(0, Math.max(0, Math.min(count, pool.length)));
  return picked.map((factory, idx) => {
    const base = factory();
    const prefix =
      base.family === 'poker'
        ? 'pk'
        : base.family === 'stratagem'
          ? 'st'
          : base.family === 'uno'
            ? 'uno'
            : 'ch';
    const randTag = Math.floor(rng() * 8999 + 1000).toString(36);
    return {
      ...base,
      uid: `${prefix}_${idx + 1}_${randTag}`,
    };
  });
}

/**
 * Generates a convincing FAKE truth disclosure (plus matching fake revealed cards for Tier 2)
 * when a player consumes【瞒天过海】to bluff the table!
 */
export function buildFakeTruthWithCards(ctx: TruthContext): {
  disclosure: TruthDisclosure;
  fakeRevealedCards: CardInstance[];
} {
  const rng = ctx.rng ?? Math.random;
  const count = ctx.existingDisclosures.length;
  const maxTier = ctx.existingDisclosures.reduce((max, d) => Math.max(max, d.tier), 0);
  const id = `truth_${ctx.round}_${count + 1}_${Math.floor(rng() * 10000)}`;
  const uniqueActive = [...new Set(ctx.allActiveRoleIds)];

  if (maxTier < 1) {
    const myArch: RoleArchetype = ROLE_DEFINITIONS[ctx.roleId].archetype;
    const fakeArch: RoleArchetype = myArch === 'shadow_raid' ? 'control_rush' : 'shadow_raid';
    const fakeRoles = uniqueActive.filter((r) => ROLE_DEFINITIONS[r].archetype === fakeArch);
    const fakeExcluded = uniqueActive.filter((r) => ROLE_DEFINITIONS[r].archetype !== fakeArch);
    const fakeNames =
      fakeRoles.length > 0
        ? fakeRoles.map((r) => ROLE_DEFINITIONS[r].name).join('/')
        : ROLE_ARCHETYPE_LABELS[fakeArch];
    return {
      disclosure: {
        id,
        tier: 1,
        round: ctx.round,
        summary: `【真心话①】身份属于「${ROLE_ARCHETYPE_LABELS[fakeArch]}」（可能是 ${fakeNames}），当前精确持有 ${ctx.gold} 个金元宝`,
        claimedExcludedRoles: fakeExcluded,
        isFake: true,
      },
      fakeRevealedCards: [],
    };
  }

  if (maxTier === 1 && ctx.hand.length > 0) {
    const sampleCount = Math.min(2, ctx.hand.length);
    const fakeCards = buildFakeRevealedSample(sampleCount, rng);
    const names = fakeCards.map((c) => `「${c.name}」`).join('、');
    return {
      disclosure: {
        id,
        tier: 2,
        round: ctx.round,
        summary: `【真心话②】亮出底牌：${names}`,
        isFake: true,
      },
      fakeRevealedCards: fakeCards,
    };
  }

  if (maxTier < 3) {
    // Pretend to exclude their ACTUAL role to throw detectives off the scent!
    const otherRoles = uniqueActive.filter((r) => r !== ctx.roleId);
    const shuffledOthers = [...otherRoles].sort(() => rng() - 0.5);
    const decoys = shuffledOthers.slice(0, Math.min(2, shuffledOthers.length));
    const fakeExcludedIds = [ctx.roleId, ...decoys].sort(() => rng() - 0.5);
    const fakeExcluded = fakeExcludedIds.map((r) => ROLE_DEFINITIONS[r].name).join(' / ');

    return {
      disclosure: {
        id,
        tier: 3,
        round: ctx.round,
        summary: `【真心话③】身份排雷：绝不是「${fakeExcluded}」`,
        claimedExcludedRoles: fakeExcludedIds,
        isFake: true,
      },
      fakeRevealedCards: [],
    };
  }

  // Tier 4+: mimic the exact Tier 4 clue format using a plausible decoy active role!
  const otherRoles = uniqueActive.filter((r) => r !== ctx.roleId);
  const myArch = ROLE_DEFINITIONS[ctx.roleId].archetype;
  const preferredDecoys = otherRoles.filter((r) => ROLE_DEFINITIONS[r].archetype !== myArch);
  const pool = preferredDecoys.length > 0 ? preferredDecoys : otherRoles.length > 0 ? otherRoles : [ctx.roleId];
  const decoyRole = pool[Math.floor(rng() * pool.length)];
  const fakeClue = ROLE_DEFINITIONS[decoyRole].clueKeyword;
  return {
    disclosure: {
      id,
      tier: 4,
      round: ctx.round,
      summary: `【真心话④·核心情报】身份特征：${fakeClue}`,
      isFake: true,
    },
    fakeRevealedCards: [],
  };
}

/**
 * Generates a convincing FAKE truth disclosure when a player consumes【瞒天过海】to bluff the table!
 */
export function buildFakeTruthDisclosure(ctx: TruthContext): TruthDisclosure {
  return buildFakeTruthWithCards(ctx).disclosure;
}
