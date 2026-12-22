import { describe, expect, it } from 'vitest';
import {
  BOT_TABOO_KEYWORDS,
  buildFakeTruthDisclosure,
  buildFakeTruthWithCards,
  buildNextTruthDisclosure,
  canDiscardAllToDefend,
  computeTruthGoldReward,
  countTabooKeywordChars,
  detectTabooKeyword,
  detectTabooKeywords,
  determineNextTimeOfDay,
  hasExhaustedAllTruthTiers,
  mapD20Result,
  validateTabooKeyword,
} from './engineRules.js';
import { GameActionSchema, RoomConfigUpdateSchema } from '../types/protocol.js';
import { createStarterDeck } from '../data/cards.js';
import { BOARD_TILES, SUMMIT_TILE_INDEX } from '../data/boardMap.js';
import * as rolesModule from '../data/roles.js';
import { formatRoleQuestDesc, getMidwayQuestTileIndex } from '../data/roles.js';
import { ALL_HIDDEN_ATTACK_IDS } from '../data/hiddenAttacks.js';
import { ALL_DARE_IDS } from '../data/dares.js';

describe('engineRules (M2 full deck & mechanics)', () => {
  it('maps D20 rolls accurately including fumble, lucky 6, crit 20, demon ranger 19, and 0/1/2 mutant die', () => {
    expect(mapD20Result(1)).toMatchObject({ steps: 0, isFumble: true, isCrit: false });
    expect(mapD20Result(6)).toMatchObject({ steps: 3, bonusGold: 1, isCrit: false });
    expect(mapD20Result(20)).toMatchObject({ steps: 6, isCrit: true, isFumble: false });
    expect(mapD20Result(19, 'demon_ranger')).toMatchObject({ steps: 6, isCrit: true });
    expect(mapD20Result(19, 'mage')).toMatchObject({ steps: 6, isCrit: false });
    expect(mapD20Result(20, 'demon_ranger', true)).toMatchObject({ steps: 5, isCrit: false });

    // Cursed 0/1/2 mutant die
    const mutant = mapD20Result(20, 'demon_ranger', false, true);
    expect(mutant.isCursedDice).toBe(true);
    expect(mutant.isCrit).toBe(false);
    expect(mutant.steps).toBeGreaterThanOrEqual(0);
    expect(mutant.steps).toBeLessThanOrEqual(2);
  });

  it('enforces day/night anti-streak guarantees and 0.34 base night probability (Phase 2)', () => {
    expect(determineNextTimeOfDay(1, 0, 0)).toBe('DAY');
    expect(determineNextTimeOfDay(4, 2, 0, () => 0.99)).toBe('NIGHT');
    // Strictly forbids consecutive nights (consecutiveNights >= 1 MUST return DAY)
    expect(determineNextTimeOfDay(5, 0, 1, () => 0.01)).toBe('DAY');
    expect(determineNextTimeOfDay(5, 0, 2, () => 0.01)).toBe('DAY');
    // Lowered base night probability from 0.45 to 0.34
    expect(determineNextTimeOfDay(4, 1, 0, () => 0.33)).toBe('NIGHT');
    expect(determineNextTimeOfDay(4, 1, 0, () => 0.34)).toBe('DAY');
    expect(determineNextTimeOfDay(4, 1, 0, () => 0.40)).toBe('DAY');
  });

  it('applies ghost wisp dicePenalty (-2) and gates truth gold reward on new unexposed tiers (Phase 2)', () => {
    // Normal roll 7 -> 4 steps; with dicePenalty 2 -> effective 5 -> 2 steps
    expect(mapD20Result(7, 'mage', false, false, 0)).toMatchObject({ steps: 4, isCrit: false });
    expect(mapD20Result(7, 'mage', false, false, 2)).toMatchObject({ steps: 2, isCrit: false });
    // Roll 20 with dicePenalty 2 -> effective 18 -> 6 steps, NO crit
    expect(mapD20Result(20, 'mage', false, false, 2)).toMatchObject({ steps: 6, isCrit: false });

    // Truth anti-inflation reward
    expect(computeTruthGoldReward([], false)).toBe(2);
    expect(computeTruthGoldReward([{ id: '1', tier: 3, round: 2, summary: 'x' }], false)).toBe(2);
    expect(computeTruthGoldReward([{ id: '1', tier: 4, round: 2, summary: 'x' }], false)).toBe(0);
    expect(computeTruthGoldReward([], true)).toBe(0);

    // Protocol schemas validate Phase 2 config & actions + Wave 2 FINALE_ACTION additions
    expect(RoomConfigUpdateSchema.safeParse({ turnTimeoutSec: 0 }).success).toBe(true);
    expect(RoomConfigUpdateSchema.safeParse({ turnTimeoutSec: 45 }).success).toBe(true);
    expect(RoomConfigUpdateSchema.safeParse({ turnTimeoutSec: 60 }).success).toBe(true);
    expect(RoomConfigUpdateSchema.safeParse({ turnTimeoutSec: 30 }).success).toBe(false);
    expect(GameActionSchema.safeParse({ type: 'TILE_CHOICE', choice: 'buy' }).success).toBe(true);
    expect(GameActionSchema.safeParse({ type: 'DISCARD_HAND_CARD', cardUids: ['c1'] }).success).toBe(true);
    expect(GameActionSchema.safeParse({ type: 'SANDBOX_JUMP_TILE', tileIndex: 25 }).success).toBe(true);
    expect(GameActionSchema.safeParse({ type: 'SANDBOX_SWITCH_ROLE', roleId: 'demon_lord' }).success).toBe(true);
    expect(
      GameActionSchema.safeParse({
        type: 'FINALE_ACTION',
        action: 'SHOWDOWN_PEEK',
        targetPlayerId: 'p_1',
      }).success,
    ).toBe(true);
    expect(
      GameActionSchema.safeParse({
        type: 'FINALE_ACTION',
        action: 'UNO_GOLD_DEFUSE',
        chosenColor: 'blue',
      }).success,
    ).toBe(true);
    expect(
      GameActionSchema.safeParse({
        type: 'FINALE_ACTION',
        action: 'BACARDI_SEAL_BOTTLE',
        bottleId: 2,
      }).success,
    ).toBe(true);
  });

  it('validates >=3-char custom taboo keywords and detects any global keyword in chat messages', () => {
    expect(countTabooKeywordChars('为什么')).toBe(3);
    expect(countTabooKeywordChars('哈 哈')).toBe(2);
    expect(countTabooKeywordChars('别!!')).toBe(1);
    expect(countTabooKeywordChars('abc')).toBe(3);

    expect(validateTabooKeyword('')).toMatchObject({ ok: false });
    expect(validateTabooKeyword('哈哈')).toMatchObject({ ok: false });
    expect(validateTabooKeyword('哈 哈')).toMatchObject({ ok: false });
    expect(validateTabooKeyword('啊！！')).toMatchObject({ ok: false });
    expect(validateTabooKeyword('超过十六个字符的超长禁词是不允许被提交的')).toMatchObject({ ok: false });
    expect(validateTabooKeyword('  不要打我  ')).toEqual({ ok: true, keyword: '不要打我' });
    expect(validateTabooKeyword('abc')).toEqual({ ok: true, keyword: 'abc' });

    expect(BOT_TABOO_KEYWORDS.every((kw) => validateTabooKeyword(kw).ok)).toBe(true);
    expect(
      GameActionSchema.safeParse({ type: 'SUBMIT_TABOO_KEYWORD', keyword: '不要打我' }).success,
    ).toBe(true);

    const pool = ['不要打我', 'HelloWorld', '秘密苹果'];
    // Fixed "为什么" no longer triggers when not in active pool
    expect(detectTabooKeywords('你为什么打我？', pool)).toEqual([]);
    // Matches any player's keyword case-insensitively and ignoring spaces
    expect(detectTabooKeyword('求你不要打我呀', pool)).toBe('不要打我');
    expect(detectTabooKeyword('求你 不 要 打 我 呀', pool)).toBe('不要打我');
    expect(detectTabooKeyword('say helloworld now', pool)).toBe('HelloWorld');
    expect(detectTabooKeywords('秘密 苹果 和 不要打我', pool)).toEqual(['不要打我', '秘密苹果']);
    expect(detectTabooKeywords('这把稳了，冲创界山！', pool)).toEqual([]);
  });

  it('requires at least 2 cards to discard-all defend', () => {
    expect(canDiscardAllToDefend(0)).toBe(false);
    expect(canDiscardAllToDefend(1)).toBe(false);
    expect(canDiscardAllToDefend(2)).toBe(true);
  });

  it('escalates truth disclosures across tiers 1 to 4 and supports fake bluffing', () => {
    const deck = createStarterDeck(() => 0.5);
    const hand = deck.slice(0, 3);
    const allRoles = ['immortal_elder', 'mage', 'assassin', 'demon_ranger', 'thief', 'demon_lord'] as const;

    const t1 = buildNextTruthDisclosure({
      roleId: 'assassin',
      gold: 3,
      hand,
      round: 2,
      existingDisclosures: [],
      allActiveRoleIds: [...allRoles],
    });
    expect(t1.disclosure.tier).toBe(1);
    expect(t1.disclosure.summary).toContain('暗夜奇袭系');
    expect(t1.disclosure.claimedExcludedRoles).toContain('mage');
    expect(t1.disclosure.claimedExcludedRoles).not.toContain('assassin');

    const fake1 = buildFakeTruthDisclosure({
      roleId: 'assassin',
      gold: 3,
      hand,
      round: 2,
      existingDisclosures: [],
      allActiveRoleIds: [...allRoles],
    });
    expect(fake1.isFake).toBe(true);
    expect(fake1.summary).toContain('控场破局系');
    expect(fake1.claimedExcludedRoles).toContain('assassin');

    const fake2 = buildFakeTruthDisclosure({
      roleId: 'assassin',
      gold: 3,
      hand,
      round: 3,
      existingDisclosures: [t1.disclosure],
      allActiveRoleIds: [...allRoles],
    });
    expect(fake2.isFake).toBe(true);
    expect(fake2.tier).toBe(2);
    expect(fake2.summary).toContain('【真心话②】');

    const t2 = buildNextTruthDisclosure({
      roleId: 'assassin',
      gold: 3,
      hand,
      round: 3,
      existingDisclosures: [t1.disclosure],
      allActiveRoleIds: [...allRoles],
    });
    expect(t2.disclosure.tier).toBe(2);
    expect(t2.revealedCardUids.length).toBe(2);

    const t3 = buildNextTruthDisclosure({
      roleId: 'assassin',
      gold: 3,
      hand,
      round: 4,
      existingDisclosures: [t1.disclosure, t2.disclosure],
      allActiveRoleIds: [...allRoles],
    });
    expect(t3.disclosure.tier).toBe(3);
    expect(t3.disclosure.summary).not.toContain('杀手');

    const t4 = buildNextTruthDisclosure({
      roleId: 'assassin',
      gold: 3,
      hand,
      round: 5,
      existingDisclosures: [t1.disclosure, t2.disclosure, t3.disclosure],
      allActiveRoleIds: [...allRoles],
    });
    expect(t4.disclosure.tier).toBe(4);
    expect(t4.disclosure.summary).toContain('顺位第一');
  });

  it('has full 96-card deck, 12 hidden attacks, 4 dare contracts, and 60-tile board (5 altitude biomes x 12)', () => {
    expect(createStarterDeck(() => 0.3)).toHaveLength(96);
    expect(ALL_HIDDEN_ATTACK_IDS).toHaveLength(12);
    expect(ALL_DARE_IDS).toHaveLength(4);
    expect(BOARD_TILES).toHaveLength(60);
    expect(SUMMIT_TILE_INDEX).toBe(59);
    expect(BOARD_TILES[SUMMIT_TILE_INDEX].type).toBe('summit');
    for (let z = 0; z < 5; z++) {
      expect(BOARD_TILES.filter((t) => t.zoneIndex === z)).toHaveLength(12);
    }
  });

  it('generates hand-matched fake Tier 2 revealed cards and decoy Tier 4 clue (P0-8)', () => {
    const deck = createStarterDeck(() => 0.4);
    const allRoles = ['immortal_elder', 'mage', 'assassin', 'demon_ranger', 'thief', 'demon_lord'] as const;

    const t1 = buildNextTruthDisclosure({
      roleId: 'assassin',
      gold: 3,
      hand: deck.slice(0, 3),
      round: 2,
      existingDisclosures: [],
      allActiveRoleIds: [...allRoles],
    });

    // With 1 card in hand, fake Tier 2 must reveal exactly 1 card with realistic non-fake UID
    const fake2Single = buildFakeTruthWithCards({
      roleId: 'assassin',
      gold: 3,
      hand: deck.slice(0, 1),
      round: 3,
      existingDisclosures: [t1.disclosure],
      allActiveRoleIds: [...allRoles],
      rng: () => 0.2,
    });
    expect(fake2Single.disclosure.tier).toBe(2);
    expect(fake2Single.fakeRevealedCards).toHaveLength(1);
    expect(fake2Single.fakeRevealedCards[0].uid).not.toContain('fake');
    expect(fake2Single.disclosure.summary).toContain(fake2Single.fakeRevealedCards[0].name);

    // Tier 4 fake truth must return tier 4 with decoy clueKeyword (not duplicate tier 3!)
    const fake3 = buildFakeTruthDisclosure({
      roleId: 'assassin',
      gold: 3,
      hand: deck.slice(0, 3),
      round: 4,
      existingDisclosures: [t1.disclosure, fake2Single.disclosure],
      allActiveRoleIds: [...allRoles],
      rng: () => 0.3,
    });
    expect(fake3.tier).toBe(3);

    const fake4 = buildFakeTruthDisclosure({
      roleId: 'assassin',
      gold: 3,
      hand: deck.slice(0, 3),
      round: 5,
      existingDisclosures: [t1.disclosure, fake2Single.disclosure, fake3],
      allActiveRoleIds: [...allRoles],
      rng: () => 0.3,
    });
    expect(fake4.tier).toBe(4);
    expect(fake4.isFake).toBe(true);
    expect(fake4.summary).toContain('【真心话④·核心情报】身份特征：');
    expect(fake4.summary).not.toContain('顺位第一');
  });

  it('scales midway quest thresholds and descriptions dynamically for short lesson maps (P0-5)', () => {
    expect(getMidwayQuestTileIndex(59)).toBe(30);
    expect(getMidwayQuestTileIndex(29)).toBe(15);
    expect(getMidwayQuestTileIndex(25)).toBe(13);
    expect(getMidwayQuestTileIndex(19)).toBe(10);

    expect(formatRoleQuestDesc('demon_ranger', 59)).toContain('第 31 格');
    expect(formatRoleQuestDesc('demon_ranger', 29)).toContain('第 16 格');
    expect(formatRoleQuestDesc('demon_ranger', 19)).toContain('第 11 格');
    expect(formatRoleQuestDesc('kunlun_slave', 25)).toContain('第 14 格');
  });

  it('supports Phase 3 dead-code cleanup, truth tier exhaustion, proxyPlayerId protocol, and reworked tiles', () => {
    // 1. 4-race zombie definitions removed
    expect('RACE_DEFINITIONS' in rolesModule).toBe(false);

    // 2. hasExhaustedAllTruthTiers checks tier >= 4
    expect(hasExhaustedAllTruthTiers([])).toBe(false);
    expect(hasExhaustedAllTruthTiers([{ id: 't3', tier: 3, round: 2, summary: 'tier3' }])).toBe(false);
    expect(hasExhaustedAllTruthTiers([{ id: 't4', tier: 4, round: 3, summary: 'tier4' }])).toBe(true);

    // 3. PLAY_CARD schema accepts optional proxyPlayerId for 借刀杀人
    expect(
      GameActionSchema.safeParse({
        type: 'PLAY_CARD',
        cardUid: 'card_borrow_1',
        targetPlayerId: 'p_b',
        proxyPlayerId: 'p_a',
      }).success,
    ).toBe(true);

    // 4. All 9 maze_slot tiles and hazard tiles carry updated Phase 3 descriptions
    const mazeSlots = BOARD_TILES.filter((t) => t.type === 'maze_slot');
    expect(mazeSlots).toHaveLength(9);
    expect(mazeSlots[0].description).toContain('耐久');
    const hazardTiles = BOARD_TILES.filter((t) => t.type === 'hazard');
    expect(hazardTiles.length).toBeGreaterThan(0);
    expect(hazardTiles[0].description).toContain('60%');
    expect(hazardTiles[0].description).toContain('40%');
  });
});
