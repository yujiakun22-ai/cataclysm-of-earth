import { ROLE_ARCHETYPE_LABELS, ROLE_DEFINITIONS } from '../data/roles.js';
import type { CardInstance, RaceId, RoleArchetype, RoleId, TimeOfDay, TruthDisclosure } from '../types/game.js';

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
  const effectiveRoll = isTipsy ? Math.max(1, clampedRaw - 3) : clampedRaw;

  const isCrit = !isTipsy && (clampedRaw === 20 || (roleId === 'demon_ranger' && clampedRaw === 19));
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
  if (consecutiveDays >= 2) return 'NIGHT';
  if (consecutiveNights >= 2) return 'DAY';
  return rng() < 0.45 ? 'NIGHT' : 'DAY';
}

const TABOO_PATTERNS = [
  /为\s*什\s*么/i,
  /爲\s*什\s*麼/i,
  /为\s*啥/i,
  /凭\s*什\s*么/i,
  /干\s*嘛/i,
  /wei\s*shen\s*me/i,
  /\bwhy\b/i,
  /wsm/i,
];

export function detectTabooWhy(message: string): boolean {
  const normalized = message.trim();
  if (!normalized) return false;
  return TABOO_PATTERNS.some((re) => re.test(normalized));
}

export function canDiscardAllToDefend(handCount: number): boolean {
  return handCount >= 2;
}

export interface TruthContext {
  roleId: RoleId;
  raceId: RaceId;
  gold: number;
  hand: CardInstance[];
  round: number;
  existingDisclosures: TruthDisclosure[];
  allActiveRoleIds: RoleId[];
  rng?: () => number;
}

export function buildNextTruthDisclosure(ctx: TruthContext): {
  disclosure: TruthDisclosure;
  revealedCardUids: string[];
} {
  const count = ctx.existingDisclosures.length;
  const rng = ctx.rng ?? Math.random;
  const id = `truth_${ctx.round}_${count + 1}_${Math.floor(rng() * 10000)}`;

  if (count === 0) {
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

  if (count === 1 && ctx.hand.length > 0) {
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

  if (count <= 2) {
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

/**
 * Generates a convincing FAKE truth disclosure when a player consumes【瞒天过海】to bluff the table!
 */
export function buildFakeTruthDisclosure(ctx: TruthContext): TruthDisclosure {
  const rng = ctx.rng ?? Math.random;
  const count = ctx.existingDisclosures.length;
  const id = `truth_${ctx.round}_${count + 1}_${Math.floor(rng() * 10000)}`;
  const uniqueActive = [...new Set(ctx.allActiveRoleIds)];

  if (count === 0) {
    const myArch: RoleArchetype = ROLE_DEFINITIONS[ctx.roleId].archetype;
    const fakeArch: RoleArchetype = myArch === 'shadow_raid' ? 'control_rush' : 'shadow_raid';
    const fakeRoles = uniqueActive.filter((r) => ROLE_DEFINITIONS[r].archetype === fakeArch);
    const fakeExcluded = uniqueActive.filter((r) => ROLE_DEFINITIONS[r].archetype !== fakeArch);
    const fakeNames =
      fakeRoles.length > 0
        ? fakeRoles.map((r) => ROLE_DEFINITIONS[r].name).join('/')
        : ROLE_ARCHETYPE_LABELS[fakeArch];
    return {
      id,
      tier: 1,
      round: ctx.round,
      summary: `【真心话①】身份属于「${ROLE_ARCHETYPE_LABELS[fakeArch]}」（可能是 ${fakeNames}），当前精确持有 ${ctx.gold} 个金元宝`,
      claimedExcludedRoles: fakeExcluded,
      isFake: true,
    };
  }

  if (count === 1) {
    return {
      id,
      tier: 2,
      round: ctx.round,
      summary: '【真心话②】亮出底牌：「顺手牵羊」、「扑克突袭 ♥10」',
      isFake: true,
    };
  }

  // Pretend to exclude their ACTUAL role to throw detectives off the scent!
  const otherRoles = uniqueActive.filter((r) => r !== ctx.roleId);
  const decoys = otherRoles.slice(0, 2);
  const fakeExcludedIds = [ctx.roleId, ...decoys].sort(() => rng() - 0.5);
  const fakeExcluded = fakeExcludedIds.map((r) => ROLE_DEFINITIONS[r].name).join(' / ');

  return {
    id,
    tier: 3,
    round: ctx.round,
    summary: `【真心话③】身份排雷：绝不是「${fakeExcluded}」`,
    claimedExcludedRoles: fakeExcludedIds,
    isFake: true,
  };
}
