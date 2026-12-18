import { describe, expect, it } from 'vitest';
import {
  buildFakeTruthDisclosure,
  buildNextTruthDisclosure,
  canDiscardAllToDefend,
  detectTabooWhy,
  determineNextTimeOfDay,
  mapD20Result,
} from './engineRules.js';
import { createStarterDeck } from '../data/cards.js';
import { BOARD_TILES, SUMMIT_TILE_INDEX } from '../data/boardMap.js';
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

  it('enforces day/night anti-streak guarantees', () => {
    expect(determineNextTimeOfDay(1, 0, 0)).toBe('DAY');
    expect(determineNextTimeOfDay(4, 2, 0, () => 0.99)).toBe('NIGHT');
    expect(determineNextTimeOfDay(5, 0, 2, () => 0.01)).toBe('DAY');
  });

  it('detects forbidden "为什么" and variants in chat messages', () => {
    expect(detectTabooWhy('你为什么打我？')).toBe(true);
    expect(detectTabooWhy('为 什 么 啊')).toBe(true);
    expect(detectTabooWhy('凭什么我踩迷宫')).toBe(true);
    expect(detectTabooWhy('why did you steal my gold')).toBe(true);
    expect(detectTabooWhy('为啥又是我')).toBe(true);
    expect(detectTabooWhy('这把稳了，冲创界山！')).toBe(false);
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
      raceId: 'fiend',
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
      raceId: 'fiend',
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
      raceId: 'fiend',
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
      raceId: 'fiend',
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
      raceId: 'fiend',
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
      raceId: 'fiend',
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
});
