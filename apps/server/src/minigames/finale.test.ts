import { describe, expect, it } from 'vitest';
import {
  BacardiGuessFinaleSession,
  ShowdownFinaleSession,
  SUMMIT_TILE_INDEX,
  UnoBombFinaleSession,
  type ServerPlayerState,
} from '@cataclysm/shared';
import { GameRoomEngine } from '../engine/gameEngine.js';
import { projectRoomForViewer } from '../projector/viewProjector.js';
import { evaluatePokerHand } from './showdownPlugin.js';

function createSeededRng(seed = 123): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function startMatch(engine: GameRoomEngine, hostId: string): void {
  const res = engine.startGame(hostId);
  expect(res.ok).toBe(true);
  for (const p of engine.state.players) {
    if (!p.isBot && p.tabooKeyword === null) {
      expect(
        engine.handleAction(p.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: `禁词_${p.name.slice(0, 3)}` }).ok,
      ).toBe(true);
    }
  }
}

describe('Chuangjie Finale Minigames & Ghost Interference (M3)', () => {
  it('evaluates poker hand ranks accurately', () => {
    const flush = evaluatePokerHand([
      { uid: '1', suit: 'spade', rank: 14, label: '♠A' },
      { uid: '2', suit: 'spade', rank: 11, label: '♠J' },
      { uid: '3', suit: 'spade', rank: 9, label: '♠9' },
      { uid: '4', suit: 'spade', rank: 6, label: '♠6' },
      { uid: '5', suit: 'spade', rank: 2, label: '♠2' },
    ]);
    const pair = evaluatePokerHand([
      { uid: '1', suit: 'spade', rank: 14, label: '♠A' },
      { uid: '2', suit: 'heart', rank: 14, label: '♥A' },
      { uid: '3', suit: 'club', rank: 9, label: '♣9' },
      { uid: '4', suit: 'diamond', rank: 6, label: '♦6' },
      { uid: '5', suit: 'spade', rank: 2, label: '♠2' },
    ]);
    expect(flush.label).toContain('同花');
    expect(pair.label).toBe('一对');
    expect(flush.score).toBeGreaterThan(pair.score);
  });

  it('runs Showdown Finale with Ghost Reveal interference and hides unrevealed opponent cards', () => {
    const engine = new GameRoomEngine('FIN001', '展博', 's1', createSeededRng(10));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { preferredFinale: 'showdown' });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    engine.state.players[0].position = SUMMIT_TILE_INDEX;
    engine.triggerChuangjieFinale(hostId, '测试登顶');
    expect(engine.state.phase).toBe('FINALE_MINIGAME');
    expect(engine.state.finale?.id).toBe('showdown');

    const finalistId = engine.state.finale!.finalistIds[0];
    const otherFinalistId = engine.state.finale!.finalistIds[1];
    const ghostId = engine.state.finale!.ghostIds[0];

    // Anti-cheat: finalist sees own 5 cards, only 1 face-up card of opponent
    const fView = projectRoomForViewer(engine.state, finalistId, false);
    expect(fView.finale?.id).toBe('showdown');
    if (fView.finale?.id === 'showdown') {
      const meSlot = fView.finale.finalists.find((f) => f.playerId === finalistId)!;
      const otherSlot = fView.finale.finalists.find((f) => f.playerId === otherFinalistId)!;
      expect(meSlot.visibleCards).toHaveLength(5);
      expect(otherSlot.visibleCards).toHaveLength(1);
    }

    // Ghost uses GHOST_REVEAL on otherFinalist
    const gView = projectRoomForViewer(engine.state, ghostId, false);
    expect(gView.finale?.isGhost).toBe(true);
    const revealCard = gView.finale!.myGhostCards.find((c) => c.kind === 'GHOST_REVEAL')!;
    const gRes = engine.handleAction(ghostId, {
      type: 'GHOST_INTERFERE',
      ghostCardUid: revealCard.uid,
      targetPlayerId: otherFinalistId,
    });
    expect(gRes.ok).toBe(true);

    const fViewAfter = projectRoomForViewer(engine.state, finalistId, false);
    if (fViewAfter.finale?.id === 'showdown') {
      const otherSlot = fViewAfter.finale.finalists.find((f) => f.playerId === otherFinalistId)!;
      expect(otherSlot.visibleCards).toHaveLength(2);
    }

    // Make all bots and simulate to completion
    engine.state.players.forEach((p) => (p.isBot = true));
    let t = Date.now();
    for (let i = 0; i < 40 && engine.state.phase !== 'GAME_OVER'; i++) {
      t += 2000;
      engine.tick(t);
    }
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.winnerIds).toHaveLength(1);
  });

  it('runs UNO Bomb Finale with Ghost Add-Bomb guard & active-bomb boost to GAME_OVER', () => {
    const engine = new GameRoomEngine('FIN002', '一菲', 's2', createSeededRng(20));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { preferredFinale: 'uno_bomb' });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    engine.triggerChuangjieFinale(hostId, '测试UNO');
    expect(engine.state.finale?.id).toBe('uno_bomb');

    // Find the ghost holding GHOST_ADD_BOMB (each ghost gets 1 card in Phase 2)
    const bombGhostId = engine.state.finale!.ghostIds.find((gid) =>
      projectRoomForViewer(engine.state, gid, false).finale?.myGhostCards.some(
        (c) => c.kind === 'GHOST_ADD_BOMB',
      ),
    )!;
    const gView = projectRoomForViewer(engine.state, bombGhostId, false);
    expect(gView.finale!.myGhostCards).toHaveLength(1);
    const bombCard = gView.finale!.myGhostCards.find((c) => c.kind === 'GHOST_ADD_BOMB')!;

    // Phase 2: Cannot stack +1 bomb out of thin air when bombStack === 0 (card must NOT be burned!)
    expect(
      engine.handleAction(bombGhostId, {
        type: 'GHOST_INTERFERE',
        ghostCardUid: bombCard.uid,
      }).ok,
    ).toBe(false);
    expect(
      projectRoomForViewer(engine.state, bombGhostId, false).finale!.myGhostCards.some(
        (c) => c.uid === bombCard.uid,
      ),
    ).toBe(true);

    // Give active finalist a +2 bomb card and play it so bombStack becomes 2
    const unoInternal = engine.state.finale as unknown as {
      slots: Array<{
        playerId: string;
        hand: Array<{ uid: string; color: 'red' | 'blue' | 'green' | 'yellow' | 'wild'; value: string; label: string }>;
      }>;
      activeColor: 'red' | 'blue' | 'green' | 'yellow';
    };
    const activeSlot = unoInternal.slots[0];
    const injectedBomb = {
      uid: 'ub_test_plus2',
      color: unoInternal.activeColor,
      value: '+2',
      label: '+2炸弹',
    };
    activeSlot.hand.unshift(injectedBomb);
    expect(
      engine.handleAction(activeSlot.playerId, {
        type: 'FINALE_ACTION',
        action: 'UNO_PLAY',
        cardUid: injectedBomb.uid,
      }).ok,
    ).toBe(true);

    // Now that bombStack === 2, ghost can boost it to 3!
    expect(
      engine.handleAction(bombGhostId, {
        type: 'GHOST_INTERFERE',
        ghostCardUid: bombCard.uid,
      }).ok,
    ).toBe(true);

    const checkView = projectRoomForViewer(engine.state, hostId, false);
    if (checkView.finale?.id === 'uno_bomb') {
      expect(checkView.finale.bombStack).toBe(3);
    }

    engine.state.players.forEach((p) => (p.isBot = true));
    let t = Date.now();
    for (let i = 0; i < 200 && engine.state.phase !== 'GAME_OVER'; i++) {
      t += 1500;
      engine.tick(t);
    }
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.winnerIds).toHaveLength(1);
  });

  it('runs Bacardi Guess Finale with private bottle peek isolation and Ghost Shuffle to GAME_OVER', () => {
    const engine = new GameRoomEngine('FIN003', '美嘉', 's3', createSeededRng(30));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { preferredFinale: 'bacardi_guess' });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    engine.triggerChuangjieFinale(hostId, '测试冰锐盲猜');
    expect(engine.state.finale?.id).toBe('bacardi_guess');

    const f0 = engine.state.finale!.finalistIds[0];
    const f1 = engine.state.finale!.finalistIds[1];
    const shufGhostId = engine.state.finale!.ghostIds.find((gid) =>
      projectRoomForViewer(engine.state, gid, false).finale?.myGhostCards.some(
        (c) => c.kind === 'GHOST_SHUFFLE_TWO',
      ),
    )!;

    expect(
      engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'BACARDI_PEEK', bottleIndex: 2 }).ok,
    ).toBe(true);

    // Anti-cheat: f0 knows bottle 2's quality, f1 does NOT!
    const v0 = projectRoomForViewer(engine.state, f0, false);
    const v1 = projectRoomForViewer(engine.state, f1, false);
    if (v0.finale?.id === 'bacardi_guess' && v1.finale?.id === 'bacardi_guess') {
      expect(v0.finale.bottles[2].knownQuality).toBeDefined();
      expect(v1.finale.bottles[2].knownQuality).toBeUndefined();
    }

    // Ghost shuffles two bottles!
    const gv = projectRoomForViewer(engine.state, shufGhostId, false);
    const shuf = gv.finale!.myGhostCards.find((c) => c.kind === 'GHOST_SHUFFLE_TWO')!;
    expect(
      engine.handleAction(shufGhostId, {
        type: 'GHOST_INTERFERE',
        ghostCardUid: shuf.uid,
        bottleIndex: 0,
        secondBottleIndex: 2,
      }).ok,
    ).toBe(true);

    engine.state.players.forEach((p) => (p.isBot = true));
    let t = Date.now();
    for (let i = 0; i < 60 && engine.state.phase !== 'GAME_OVER'; i++) {
      t += 2000;
      engine.tick(t);
    }
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.winnerIds).toHaveLength(1);
  });

  it('throttles AI ticks in Showdown finale according to botSpeed while still finishing reveal promptly', () => {
    const engine = new GameRoomEngine('FIN004', '房主', 's4', createSeededRng(40));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { preferredFinale: 'showdown', botSpeed: 'normal' });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    engine.triggerChuangjieFinale(hostId, '测试节流');
    expect(engine.state.phase).toBe('FINALE_MINIGAME');

    const base = Date.now();
    // First tick runs 1 bot action; an immediate 350ms tick must be throttled under normal botSpeed (1200ms)
    expect(engine.tick(base + 2000)).toBe(true);
    expect(engine.tick(base + 2350)).toBe(false);
  });

  it('compares poker hands without base-15 carry overflow across quads, full houses, two pairs, and wheel straights (P0-3)', () => {
    const mk = (ranks: number[], suits?: Array<'spade' | 'heart' | 'club' | 'diamond'>) =>
      ranks.map((r, i) => ({
        uid: `c_${i}_${r}`,
        suit: suits ? suits[i] : (['spade', 'heart', 'club', 'diamond', 'spade'] as const)[i],
        rank: r,
        label: String(r),
      }));

    // 6-6-6-6-2 MUST beat 5-5-5-5-A
    expect(evaluatePokerHand(mk([6, 6, 6, 6, 2])).score).toBeGreaterThan(
      evaluatePokerHand(mk([5, 5, 5, 5, 14])).score,
    );
    // 9-9-9-2-2 MUST beat 8-8-8-A-A
    expect(evaluatePokerHand(mk([9, 9, 9, 2, 2])).score).toBeGreaterThan(
      evaluatePokerHand(mk([8, 8, 8, 14, 14])).score,
    );
    // 8-8-3-3-4 MUST beat 8-8-2-2-A
    expect(evaluatePokerHand(mk([8, 8, 3, 3, 4])).score).toBeGreaterThan(
      evaluatePokerHand(mk([8, 8, 2, 2, 14])).score,
    );
    // 2-3-4-5-6 straight MUST beat A-2-3-4-5 wheel straight
    expect(evaluatePokerHand(mk([6, 5, 4, 3, 2])).score).toBeGreaterThan(
      evaluatePokerHand(mk([14, 5, 4, 3, 2])).score,
    );
  });

  it('rewards Showdown raises with +1 swap & tie-break priority and keeps AI pairs intact (P0-2 & P0-6)', () => {
    const engine = new GameRoomEngine('SDRAISE', '梭哈王', 's5', createSeededRng(50));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4, preferredFinale: 'showdown' });
    engine.fillBots(hostId);
    startMatch(engine, hostId);
    engine.state.players[0].gold = 6;
    engine.state.players[1].gold = 6;
    engine.triggerChuangjieFinale(hostId, '测试梭哈加注');

    const f0 = engine.state.finale!.finalistIds[0];
    const f1 = engine.state.finale!.finalistIds[1];

    const vBefore = projectRoomForViewer(engine.state, f0, false);
    expect(vBefore.finale?.id).toBe('showdown');
    const slot0Before =
      vBefore.finale?.id === 'showdown'
        ? vBefore.finale.finalists.find((f) => f.playerId === f0)!
        : null!;
    expect(slot0Before.bet).toBe(10);

    // Raising spends 15 chips, increases bet & pot, and grants +1 extra swap!
    expect(engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'SHOWDOWN_RAISE' }).ok).toBe(true);
    const vAfter = projectRoomForViewer(engine.state, f0, false);
    const slot0After =
      vAfter.finale?.id === 'showdown'
        ? vAfter.finale.finalists.find((f) => f.playerId === f0)!
        : null!;
    expect(slot0After.chips).toBe(slot0Before.chips - 15);
    expect(slot0After.bet).toBe(25);
    expect(slot0After.swapsLeft).toBe(slot0Before.swapsLeft + 1);

    // AI with a low pair [2, 2, A, K, 9] must swap singleton 9, NOT break its pair of 2s!
    const showdownSlots = (
      engine.state.finale as unknown as {
        slots: Array<{
          playerId: string;
          hand: Array<{ uid: string; suit: 'spade' | 'heart' | 'club' | 'diamond'; rank: number; label: string }>;
          swapsLeft: number;
          locked: boolean;
        }>;
      }
    ).slots;
    const botSlot = showdownSlots.find((s) => s.playerId === f1)!;
    botSlot.hand = [
      { uid: 'p2a', suit: 'spade', rank: 2, label: '♠2' },
      { uid: 'p2b', suit: 'heart', rank: 2, label: '♥2' },
      { uid: 'pA', suit: 'club', rank: 14, label: '♣A' },
      { uid: 'pK', suit: 'diamond', rank: 13, label: '♦K' },
      { uid: 'p9', suit: 'spade', rank: 9, label: '♠9' },
    ];
    botSlot.swapsLeft = 1;
    botSlot.locked = false;
    engine.tick(Date.now() + 5000);
    expect(botSlot.hand.some((c) => c.uid === 'p2a')).toBe(true);
    expect(botSlot.hand.some((c) => c.uid === 'p2b')).toBe(true);
    expect(botSlot.hand.filter((c) => c.rank === 2).length).toBeGreaterThanOrEqual(2);
    expect(botSlot.hand.some((c) => c.uid === 'p9')).toBe(false);

    // Identical poker hands tie-break in favor of higher committed bet (the raiser f0!)
    const f0Slot = showdownSlots.find((s) => s.playerId === f0)!;
    const sameHand = [
      { uid: 't1', suit: 'spade' as const, rank: 14, label: '♠A' },
      { uid: 't2', suit: 'heart' as const, rank: 14, label: '♥A' },
      { uid: 't3', suit: 'club' as const, rank: 10, label: '♣10' },
      { uid: 't4', suit: 'diamond' as const, rank: 8, label: '♦8' },
      { uid: 't5', suit: 'spade' as const, rank: 4, label: '♠4' },
    ];
    f0Slot.hand = sameHand.map((c, idx) => ({ ...c, uid: `a_${idx}` }));
    botSlot.hand = sameHand.map((c, idx) => ({ ...c, uid: `b_${idx}` }));
    expect(engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'SHOWDOWN_LOCK' }).ok).toBe(true);
    botSlot.locked = true;
    engine.tick(Date.now() + 10_000);
    engine.tick(Date.now() + 20_000);
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.winnerIds).toEqual([f0]);
  });

  it('enforces Bacardi stage/re-peek guards, invalidates peeked intel on ghost shuffle, and blocks shuffling claimed bottles (P0-4)', () => {
    const engine = new GameRoomEngine('BACP04', '品酒师', 's6', createSeededRng(60));
    const hostId = engine.state.players[0].id;
    // Use 8-player room so 4 ghosts have 2 GHOST_SHUFFLE_TWO holders (1 card each in Phase 2)
    engine.updateConfig(hostId, { maxPlayers: 8, preferredFinale: 'bacardi_guess' });
    engine.fillBots(hostId);
    startMatch(engine, hostId);
    // Keep gold low so baseline peek count is deterministic (leader=2, others=1)
    engine.state.players.forEach((p) => {
      p.gold = 0;
      p.hasSummitMark = false;
    });
    engine.triggerChuangjieFinale(hostId, '测试冰锐漏洞修复');

    const finalists = engine.state.finale!.finalistIds;
    const f0 = finalists[0];
    const shufGhosts = engine.state.finale!.ghostIds.filter((gid) =>
      projectRoomForViewer(engine.state, gid, false).finale?.myGhostCards.some(
        (c) => c.kind === 'GHOST_SHUFFLE_TWO',
      ),
    );
    expect(shufGhosts.length).toBeGreaterThanOrEqual(2);
    const ghostId = shufGhosts[0];
    const ghost2 = shufGhosts[1];

    // 1. Cannot claim a bottle during PEEK_AND_BLUFF stage
    expect(
      engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'BACARDI_CLAIM', bottleIndex: 0 }).ok,
    ).toBe(false);

    // 2. Peeking bottle 2 succeeds; re-peeking bottle 2 MUST be rejected without wasting peeksLeft!
    expect(
      engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'BACARDI_PEEK', bottleIndex: 2 }).ok,
    ).toBe(true);
    const afterFirstPeek = projectRoomForViewer(engine.state, f0, false);
    const peeksBeforeDup =
      afterFirstPeek.finale?.id === 'bacardi_guess' ? afterFirstPeek.finale.peeksLeftForMe : -1;
    expect(
      engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'BACARDI_PEEK', bottleIndex: 2 }).ok,
    ).toBe(false);
    const afterDupPeek = projectRoomForViewer(engine.state, f0, false);
    expect(
      afterDupPeek.finale?.id === 'bacardi_guess' ? afterDupPeek.finale.peeksLeftForMe : -1,
    ).toBe(peeksBeforeDup);

    // 3. Ghost shuffles bottles 0 and 2 -> f0's peek on bottle 2 MUST become intelInvalidated!
    const gv = projectRoomForViewer(engine.state, ghostId, false);
    const shuf = gv.finale!.myGhostCards.find((c) => c.kind === 'GHOST_SHUFFLE_TWO')!;
    expect(
      engine.handleAction(ghostId, {
        type: 'GHOST_INTERFERE',
        ghostCardUid: shuf.uid,
        bottleIndex: 0,
        secondBottleIndex: 2,
      }).ok,
    ).toBe(true);

    const afterShuffleView = projectRoomForViewer(engine.state, f0, false);
    if (afterShuffleView.finale?.id === 'bacardi_guess') {
      expect(afterShuffleView.finale.bottles[2].knownQuality).toBeUndefined();
      expect(afterShuffleView.finale.bottles[2].intelInvalidated).toBe(true);
    }

    // Finish peeking for all finalists to enter CLAIM_BOTTLE, claim bottle 1, then verify ghost2 cannot shuffle claimed bottle 1!
    expect(
      engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'BACARDI_PEEK', bottleIndex: 1 }).ok,
    ).toBe(true);
    for (const fid of finalists.slice(1)) {
      expect(
        engine.handleAction(fid, { type: 'FINALE_ACTION', action: 'BACARDI_PEEK', bottleIndex: 3 }).ok,
      ).toBe(true);
    }
    expect(
      engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'BACARDI_CLAIM', bottleIndex: 1 }).ok,
    ).toBe(true);

    const gv2 = projectRoomForViewer(engine.state, ghost2, false);
    const shuf2 = gv2.finale!.myGhostCards.find((c) => c.kind === 'GHOST_SHUFFLE_TWO')!;
    expect(
      engine.handleAction(ghost2, {
        type: 'GHOST_INTERFERE',
        ghostCardUid: shuf2.uid,
        bottleIndex: 1,
        secondBottleIndex: 4,
      }).ok,
    ).toBe(false);
    // Card must NOT have been burned on rejected shuffle!
    const gv2After = projectRoomForViewer(engine.state, ghost2, false);
    expect(gv2After.finale!.myGhostCards.some((c) => c.uid === shuf2.uid)).toBe(true);
  });

  it('generates unique UNO card UIDs across deck reshuffles and honors ghost force-color choice (P0-8 & P0-9)', () => {
    const engine = new GameRoomEngine('UNOUID', '炸弹王', 's7', createSeededRng(70));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4, preferredFinale: 'uno_bomb' });
    engine.fillBots(hostId);
    startMatch(engine, hostId);
    engine.triggerChuangjieFinale(hostId, '测试UNO重洗与变色');

    // Ghost chooses green explicitly
    const ghostId = engine.state.finale!.ghostIds[0];
    const gv = projectRoomForViewer(engine.state, ghostId, false);
    const colorCard = gv.finale!.myGhostCards.find((c) => c.kind === 'GHOST_FORCE_COLOR')!;
    expect(
      engine.handleAction(ghostId, {
        type: 'GHOST_INTERFERE',
        ghostCardUid: colorCard.uid,
        chosenColor: 'green',
      }).ok,
    ).toBe(true);
    const vAfterColor = projectRoomForViewer(engine.state, hostId, false);
    if (vAfterColor.finale?.id === 'uno_bomb') {
      expect(vAfterColor.finale.activeColor).toBe('green');
    }

    // Force 150 draws (crossing multiple full 64-card deck reshuffles) and verify zero duplicate UIDs!
    const unoSession = engine.state.finale as unknown as {
      drawOne: () => { uid: string };
    };
    const seen = new Set<string>();
    for (let i = 0; i < 150; i++) {
      const card = unoSession.drawOne();
      expect(seen.has(card.uid)).toBe(false);
      seen.add(card.uid);
    }
    expect(seen.size).toBe(150);
  });
});

function makeMockPlayer(
  id: string,
  name: string,
  overrides: Partial<ServerPlayerState> = {},
): ServerPlayerState {
  return {
    id,
    name,
    avatarSeed: id,
    avatarUrl: null,
    reconnectToken: `tok_${id}`,
    socketId: null,
    isHost: false,
    isBot: false,
    isConnected: true,
    isReady: true,
    isAlive: true,
    isGhost: false,
    roleId: 'demon_ranger',
    hp: 3,
    maxHp: 3,
    gold: 0,
    position: 0,
    hand: [],
    hiddenAttacks: [],
    pendingPactChoices: null,
    kunlunEnergy: 0,
    truthDisclosures: [],
    fakeRevealedCards: [],
    inspectedRoles: {},
    peekedNextTimeOfDay: null,
    peekedForecast: [],
    hasRiggedDraw: false,
    hasVisitedAltar: false,
    markFragments: 0,
    accusedThisTurn: false,
    daredThisTurn: false,
    nightArmorReady: false,
    elderThunderCooldown: 0,
    rangerNightSkillCooldown: 0,
    questProgress: 0,
    questCompleted: false,
    isTipsy: false,
    isCursedDice: false,
    dicePenalty: 0,
    chatMutedUntilRound: 0,
    isRooted: false,
    isSilencedCards: false,
    hasShield: false,
    hasPactReflect: false,
    hasPactRevive: false,
    hasSummitMark: false,
    hasPact: false,
    usedElderAlarmImmunity: false,
    tabooKeyword: null,
    roleExposedPublicly: false,
    colorHex: '#f59e0b',
    nightSubmission: null,
    hasSubmittedBribe: false,
    hasSubmittedPact: false,
    hasSkippedWindow: false,
    dayHasActedPrimary: false,
    cardsPlayedThisTurn: 0,
    activePartyPrompt: null,
    hpHistory: [],
    deathSummary: null,
    lastGhostPrankRound: -1,
    totalGoldEarned: 0,
    whyTrapsTriggered: 0,
    thunderMisjudgeCount: 0,
    truthDefensesCount: 0,
    cardsPlayedCount: 0,
    damageDealt: 0,
    mazeWallsPlaced: 0,
    eliminatedRound: null,
    reachedFinale: false,
    ...overrides,
  };
}

describe('Finale Minigames Phase 2 (P1) — Advantage Stacking, Gold Conversion & Ghost Balance', () => {
  it('stacks isLeader AND hasSummitMark advantages across all 3 minigames without overwriting', () => {
    const pBoth = makeMockPlayer('p_both', '双料王', { gold: 0, hasSummitMark: true });
    const pLeader = makeMockPlayer('p_lead', '登顶王', { gold: 0, hasSummitMark: false });
    const pMark = makeMockPlayer('p_mark', '印记王', { gold: 0, hasSummitMark: true });
    const pBase = makeMockPlayer('p_base', '普通人', { gold: 0, hasSummitMark: false });
    const g1 = makeMockPlayer('g1', '幽灵1', { isGhost: true });

    // 1. Showdown stacking: swaps = 1 + leader(1) + mark(1), chips = 30 + leader(15) + mark(10)
    const sd1 = new ShowdownFinaleSession([pBoth, pMark, pBase], [g1], pBoth.id, createSeededRng(101));
    const sd1View = sd1.projectView(pBoth.id, false);
    expect(sd1View.id).toBe('showdown');
    if (sd1View.id === 'showdown') {
      const both = sd1View.finalists.find((f) => f.playerId === pBoth.id)!;
      const mark = sd1View.finalists.find((f) => f.playerId === pMark.id)!;
      const base = sd1View.finalists.find((f) => f.playerId === pBase.id)!;
      expect(both.swapsLeft).toBe(3);
      expect(both.chips).toBe(55);
      expect(both.isSummitLeader).toBe(true);
      expect(both.hasSummitMark).toBe(true);
      expect(mark.swapsLeft).toBe(2);
      expect(mark.chips).toBe(40);
      expect(base.swapsLeft).toBe(1);
      expect(base.chips).toBe(30);
    }
    const sd2 = new ShowdownFinaleSession([pLeader, pBase], [g1], pLeader.id, createSeededRng(102));
    const sd2View = sd2.projectView(pLeader.id, false);
    if (sd2View.id === 'showdown') {
      const lead = sd2View.finalists.find((f) => f.playerId === pLeader.id)!;
      expect(lead.swapsLeft).toBe(2);
      expect(lead.chips).toBe(45);
    }

    // 2. UNO Bomb stacking: startCards = 5 - leader(1) - mark(1) => 3 for both, 4 for single, 5 for base
    const uno1 = new UnoBombFinaleSession([pBoth, pMark, pBase], [g1], pBoth.id, createSeededRng(103));
    const uno1View = uno1.projectView(pBoth.id, false);
    if (uno1View.id === 'uno_bomb') {
      expect(uno1View.finalists.find((f) => f.playerId === pBoth.id)!.handCount).toBe(3);
      expect(uno1View.finalists.find((f) => f.playerId === pMark.id)!.handCount).toBe(4);
      expect(uno1View.finalists.find((f) => f.playerId === pBase.id)!.handCount).toBe(5);
    }
    const uno2 = new UnoBombFinaleSession([pLeader, pBase], [g1], pLeader.id, createSeededRng(104));
    const uno2View = uno2.projectView(pLeader.id, false);
    if (uno2View.id === 'uno_bomb') {
      expect(uno2View.finalists.find((f) => f.playerId === pLeader.id)!.handCount).toBe(4);
    }

    // 3. Bacardi Guess stacking: peeks = 1 + leader(1) + mark(1) => 3 for both, 2 for single, 1 for base
    const bac1 = new BacardiGuessFinaleSession([pBoth, pMark, pBase], [g1], pBoth.id, createSeededRng(105));
    expect(
      (bac1.projectView(pBoth.id, false) as { peeksLeftForMe: number }).peeksLeftForMe,
    ).toBe(3);
    expect(
      (bac1.projectView(pMark.id, false) as { peeksLeftForMe: number }).peeksLeftForMe,
    ).toBe(2);
    expect(
      (bac1.projectView(pBase.id, false) as { peeksLeftForMe: number }).peeksLeftForMe,
    ).toBe(1);
    const bac2 = new BacardiGuessFinaleSession([pLeader, pBase], [g1], pLeader.id, createSeededRng(106));
    expect(
      (bac2.projectView(pLeader.id, false) as { peeksLeftForMe: number }).peeksLeftForMe,
    ).toBe(2);
  });

  it('converts gold to +10 chips per 3 gold in Showdown, supports SHOWDOWN_PEEK & AI raises, and exposes REVEAL metadata', () => {
    const pRich = makeMockPlayer('p_rich', '土豪', { gold: 9 }); // +30 goldBonusChips => 60 chips
    const pMid = makeMockPlayer('p_mid', '中产', { gold: 5, isBot: true }); // +10 goldBonusChips => 40 chips
    const pPoor = makeMockPlayer('p_poor', '穷光蛋', { gold: 2 }); // +0 goldBonusChips => 30 chips
    const g1 = makeMockPlayer('g1', '幽灵', { isGhost: true });

    const sd = new ShowdownFinaleSession([pRich, pMid, pPoor], [g1], null, createSeededRng(201));
    const viewRichBefore = sd.projectView(pRich.id, false);
    expect(viewRichBefore.id).toBe('showdown');
    if (viewRichBefore.id === 'showdown') {
      expect(viewRichBefore.revealEndsAt).toBeNull();
      expect(viewRichBefore.revealDurationMs).toBe(5500);
      const rSlot = viewRichBefore.finalists.find((f) => f.playerId === pRich.id)!;
      const mSlot = viewRichBefore.finalists.find((f) => f.playerId === pMid.id)!;
      const pSlot = viewRichBefore.finalists.find((f) => f.playerId === pPoor.id)!;
      expect(rSlot.goldBonusChips).toBe(30);
      expect(rSlot.chips).toBe(60);
      expect(mSlot.goldBonusChips).toBe(10);
      expect(mSlot.chips).toBe(40);
      expect(pSlot.goldBonusChips).toBe(0);
      expect(pSlot.chips).toBe(30);
      // Initially pRich only sees 1 face-up card of pPoor
      expect(pSlot.visibleCards).toHaveLength(1);
    }

    // pRich spends 20 chips on SHOWDOWN_PEEK targeting pPoor -> private to pRich only!
    const peekRes = sd.handleAction(pRich.id, {
      action: 'SHOWDOWN_PEEK',
      targetPlayerId: pPoor.id,
    });
    expect(peekRes.ok).toBe(true);

    const viewRichAfter = sd.projectView(pRich.id, false);
    const viewMidAfter = sd.projectView(pMid.id, false);
    if (viewRichAfter.id === 'showdown' && viewMidAfter.id === 'showdown') {
      const rSlot = viewRichAfter.finalists.find((f) => f.playerId === pRich.id)!;
      expect(rSlot.chips).toBe(40);
      expect(rSlot.peeksUsed).toBe(1);
      // pRich sees 2 cards of pPoor, but pMid STILL only sees 1!
      expect(
        viewRichAfter.finalists.find((f) => f.playerId === pPoor.id)!.visibleCards,
      ).toHaveLength(2);
      expect(
        viewMidAfter.finalists.find((f) => f.playerId === pPoor.id)!.visibleCards,
      ).toHaveLength(1);
    }

    // Force pMid bot to hold a weak High Card with 0 swaps left and 40 chips -> AI should spend chips on SHOWDOWN_RAISE!
    const sdInternal = sd as unknown as {
      slots: Array<{
        playerId: string;
        hand: Array<{ uid: string; suit: 'spade' | 'heart' | 'club' | 'diamond'; rank: number; label: string }>;
        swapsLeft: number;
        raisesUsed: number;
        locked: boolean;
      }>;
    };
    const midSlot = sdInternal.slots.find((s) => s.playerId === pMid.id)!;
    midSlot.hand = [
      { uid: 'h1', suit: 'spade', rank: 2, label: '♠2' },
      { uid: 'h2', suit: 'heart', rank: 5, label: '♥5' },
      { uid: 'h3', suit: 'club', rank: 8, label: '♣8' },
      { uid: 'h4', suit: 'diamond', rank: 10, label: '♦10' },
      { uid: 'h5', suit: 'spade', rank: 13, label: '♠K' },
    ];
    midSlot.swapsLeft = 0;
    const map = new Map<string, ServerPlayerState>([
      [pRich.id, pRich],
      [pMid.id, pMid],
      [pPoor.id, pPoor],
      [g1.id, g1],
    ]);
    sd.tick(Date.now(), map);
    expect(midSlot.raisesUsed).toBe(1);
    expect(midSlot.swapsLeft).toBe(1);

    // Lock everyone and verify REVEAL metadata (revealEndsAt & revealDurationMs)
    expect(sd.handleAction(pRich.id, { action: 'SHOWDOWN_LOCK' }).ok).toBe(true);
    expect(sd.handleAction(pPoor.id, { action: 'SHOWDOWN_LOCK' }).ok).toBe(true);
    expect(sd.handleAction(pMid.id, { action: 'SHOWDOWN_LOCK' }).ok).toBe(true);
    const revealView = sd.projectView(pRich.id, false);
    if (revealView.id === 'showdown') {
      expect(revealView.stage).toBe('REVEAL');
      expect(revealView.revealEndsAt).toBeTypeOf('number');
      expect(revealView.revealEndsAt).toBe(revealView.deadlineMs);
      expect(revealView.revealDurationMs).toBe(5500);
    }
  });

  it('converts gold to UNO_GOLD_DEFUSE charges and hand reduction (min 3, overflow -> defuse) and supports halving bomb OR changing color', () => {
    const pBothRich = makeMockPlayer('p_br', '满配王', { gold: 5, hasSummitMark: true });
    const pGoldOnly = makeMockPlayer('p_go', '富豪', { gold: 10, hasSummitMark: false });
    const pPoor = makeMockPlayer('p_pr', '平民', { gold: 4, hasSummitMark: false });
    const g1 = makeMockPlayer('g1', '幽灵', { isGhost: true });

    const uno = new UnoBombFinaleSession(
      [pBothRich, pGoldOnly, pPoor],
      [g1],
      pBothRich.id,
      createSeededRng(301),
    );
    const v0 = uno.projectView(pBothRich.id, false);
    expect(v0.id).toBe('uno_bomb');
    if (v0.id === 'uno_bomb') {
      const br = v0.finalists.find((f) => f.playerId === pBothRich.id)!;
      const go = v0.finalists.find((f) => f.playerId === pGoldOnly.id)!;
      const pr = v0.finalists.find((f) => f.playerId === pPoor.id)!;
      // Leader + Mark already drops to 3 cards; gold>=5 reduction is capped at min 3 and converts to +1 bonus defuseCharge!
      expect(br.handCount).toBe(3);
      expect(br.goldHandReduction).toBe(0);
      expect(br.defuseCharges).toBe(2);
      // 10 gold, no leader/mark: 5 -> 4 cards (goldHandReduction=1), 2 defuseCharges
      expect(go.handCount).toBe(4);
      expect(go.goldHandReduction).toBe(1);
      expect(go.defuseCharges).toBe(2);
      // 4 gold: 5 cards, 0 reduction, 0 defuseCharges
      expect(pr.handCount).toBe(5);
      expect(pr.goldHandReduction).toBe(0);
      expect(pr.defuseCharges).toBe(0);
    }

    // Mode 1: When bombStack === 0, UNO_GOLD_DEFUSE changes activeColor (rejects same color without burning charge)
    const activeColorBefore =
      v0.id === 'uno_bomb' ? v0.activeColor : ('red' as const);
    expect(
      uno.handleAction(pBothRich.id, {
        action: 'UNO_GOLD_DEFUSE',
        chosenColor: activeColorBefore,
      }).ok,
    ).toBe(false);

    const targetColor = activeColorBefore === 'blue' ? 'green' : 'blue';
    const colorDefuseRes = uno.handleAction(pBothRich.id, {
      action: 'UNO_GOLD_DEFUSE',
      chosenColor: targetColor,
    });
    expect(colorDefuseRes.ok).toBe(true);
    const vAfterColor = uno.projectView(pBothRich.id, false);
    if (vAfterColor.id === 'uno_bomb') {
      expect(vAfterColor.activeColor).toBe(targetColor);
      // Turn MUST remain on pBothRich so they can play a matching card!
      expect(vAfterColor.activeFinalistId).toBe(pBothRich.id);
      expect(
        vAfterColor.finalists.find((f) => f.playerId === pBothRich.id)!.defuseCharges,
      ).toBe(1);
    }

    // Mode 2: When bombStack > 0, UNO_GOLD_DEFUSE halves bombStack (min 1 reduction)
    const unoInternal = uno as unknown as { bombStack: number };
    unoInternal.bombStack = 5;
    expect(uno.handleAction(pBothRich.id, { action: 'UNO_GOLD_DEFUSE' }).ok).toBe(true);
    const vAfterHalve = uno.projectView(pBothRich.id, false);
    if (vAfterHalve.id === 'uno_bomb') {
      expect(vAfterHalve.bombStack).toBe(2); // floor(5/2) = 2 (reduced by 3)
      expect(
        vAfterHalve.finalists.find((f) => f.playerId === pBothRich.id)!.defuseCharges,
      ).toBe(0);
    }

    // With 0 charges left, another UNO_GOLD_DEFUSE fails cleanly
    expect(uno.handleAction(pBothRich.id, { action: 'UNO_GOLD_DEFUSE' }).ok).toBe(false);

    // Also verify bombStack === 1 halves to 0 (min 1 reduction)
    const unoOne = new UnoBombFinaleSession([pGoldOnly, pPoor], [g1], pGoldOnly.id, createSeededRng(302));
    (unoOne as unknown as { bombStack: number }).bombStack = 1;
    expect(unoOne.handleAction(pGoldOnly.id, { action: 'UNO_GOLD_DEFUSE' }).ok).toBe(true);
    const vOne = unoOne.projectView(pGoldOnly.id, false);
    if (vOne.id === 'uno_bomb') {
      expect(vOne.bombStack).toBe(0);
    }
  });

  it('converts gold to Bacardi extra peeks (cap +2) & sealCharges, seals bottles against GHOST_SHUFFLE_TWO, and accepts bottleId alias', () => {
    const pWhale = makeMockPlayer('p_whale', '元宝巨鳄', { gold: 15, hasSummitMark: true });
    const pMid = makeMockPlayer('p_mid', '小富', { gold: 5, hasSummitMark: false });
    const pZero = makeMockPlayer('p_zero', '零元购', { gold: 0, hasSummitMark: false });
    const g1 = makeMockPlayer('g1', '幽灵1', { isGhost: true });
    const g2 = makeMockPlayer('g2', '幽灵2', { isGhost: true });

    const bac = new BacardiGuessFinaleSession(
      [pWhale, pMid, pZero],
      [g1, g2],
      pWhale.id,
      createSeededRng(401),
    );
    const vw = bac.projectView(pWhale.id, false);
    const vm = bac.projectView(pMid.id, false);
    const vz = bac.projectView(pZero.id, false);
    expect(vw.id).toBe('bacardi_guess');
    if (vw.id === 'bacardi_guess' && vm.id === 'bacardi_guess' && vz.id === 'bacardi_guess') {
      // pWhale: 1 base + 1 leader + 1 mark + 2 gold(capped) = 5 peeks, 2 sealCharges
      expect(vw.peeksLeftForMe).toBe(5);
      expect(vw.goldBonusPeeksForMe).toBe(2);
      expect(vw.sealChargesForMe).toBe(2);
      expect(vw.sealedBottleIds).toEqual([]);
      // pMid: 1 base + 1 gold = 2 peeks, 1 sealCharge
      expect(vm.peeksLeftForMe).toBe(2);
      expect(vm.goldBonusPeeksForMe).toBe(1);
      expect(vm.sealChargesForMe).toBe(1);
      // pZero: 1 peek, 0 sealCharges
      expect(vz.peeksLeftForMe).toBe(1);
      expect(vz.goldBonusPeeksForMe).toBe(0);
      expect(vz.sealChargesForMe).toBe(0);
    }

    // Seal bottle 2 using bottleId alias
    expect(
      bac.handleAction(pWhale.id, { action: 'BACARDI_SEAL_BOTTLE', bottleId: 2 }).ok,
    ).toBe(true);
    // Duplicate seal on bottle 2 is rejected without wasting charge
    expect(
      bac.handleAction(pWhale.id, { action: 'BACARDI_SEAL_BOTTLE', bottleIndex: 2 }).ok,
    ).toBe(false);
    // pZero with 0 charges cannot seal
    expect(
      bac.handleAction(pZero.id, { action: 'BACARDI_SEAL_BOTTLE', bottleIndex: 0 }).ok,
    ).toBe(false);

    const vwAfterSeal = bac.projectView(pWhale.id, false);
    if (vwAfterSeal.id === 'bacardi_guess') {
      expect(vwAfterSeal.sealChargesForMe).toBe(1);
      expect(vwAfterSeal.sealedBottleIds).toEqual([2]);
      expect(vwAfterSeal.bottles[2].isSealed).toBe(true);
      expect(vwAfterSeal.bottles[2].sealedByPlayerId).toBe(pWhale.id);
    }

    // Ghost with GHOST_SHUFFLE_TWO MUST be blocked from shuffling sealed bottle 2 (card NOT burned!)
    const shufGhost = [g1, g2].find((g) =>
      bac.ghostHands[g.id].some((c) => c.kind === 'GHOST_SHUFFLE_TWO'),
    )!;
    const shufCard = bac.ghostHands[shufGhost.id][0];
    expect(
      bac.handleGhostInterfere(shufGhost.id, {
        ghostCardUid: shufCard.uid,
        bottleIndex: 0,
        secondBottleIndex: 2,
      }).ok,
    ).toBe(false);
    expect(bac.ghostHands[shufGhost.id]).toHaveLength(1);

    // Shuffling two unsealed unclaimed bottles (0 and 4) succeeds!
    expect(
      bac.handleGhostInterfere(shufGhost.id, {
        ghostCardUid: shufCard.uid,
        bottleIndex: 0,
        secondBottleIndex: 4,
      }).ok,
    ).toBe(true);
    expect(bac.ghostHands[shufGhost.id]).toHaveLength(0);
  });

  it('caps 6–8 player ghosts to 1 disruption card each across all 3 minigames and blocks Showdown tampering on locked finalists', () => {
    for (const finaleId of ['showdown', 'uno_bomb', 'bacardi_guess'] as const) {
      for (const maxPlayers of [6, 8] as const) {
        const engine = new GameRoomEngine(`BAL${maxPlayers}${finaleId[0]}`, '房主', 's_bal', createSeededRng(500 + maxPlayers));
        const hostId = engine.state.players[0].id;
        engine.updateConfig(hostId, { maxPlayers, preferredFinale: finaleId });
        engine.fillBots(hostId);
        engine.startGame(hostId);
        engine.triggerChuangjieFinale(hostId, `测试${maxPlayers}人幽灵平衡`);

        const ghostIds = engine.state.finale!.ghostIds;
        expect(ghostIds.length).toBe(maxPlayers - Math.min(4, Math.ceil(maxPlayers / 2)));
        let totalGhostCards = 0;
        for (const gid of ghostIds) {
          const gv = projectRoomForViewer(engine.state, gid, false);
          expect(gv.finale!.myGhostCards).toHaveLength(1);
          totalGhostCards += gv.finale!.myGhostCards.length;
        }
        // 6-player => 3 cards total; 8-player => 4 cards total (never 6–8!)
        expect(totalGhostCards).toBe(ghostIds.length);
      }
    }

    // Showdown: ghosts CANNOT swap or reveal a locked finalist's hand (and card is NOT burned!)
    const f1 = makeMockPlayer('f1', '锁牌王');
    const f2 = makeMockPlayer('f2', '未锁牌');
    const gRev = makeMockPlayer('g_rev', '掀牌鬼', { isGhost: true });
    const gSwap = makeMockPlayer('g_swap', '换牌鬼', { isGhost: true });

    const sd = new ShowdownFinaleSession([f1, f2], [gRev, gSwap], f1.id, createSeededRng(601));
    expect(sd.handleAction(f1.id, { action: 'SHOWDOWN_LOCK' }).ok).toBe(true);

    const revCard = sd.ghostHands[gRev.id][0];
    const swapCard = sd.ghostHands[gSwap.id][0];
    expect(revCard.kind).toBe('GHOST_REVEAL');
    expect(swapCard.kind).toBe('GHOST_SWAP_CARD');

    // Both cards rejected on locked f1 without consuming cards
    expect(
      sd.handleGhostInterfere(gRev.id, { ghostCardUid: revCard.uid, targetPlayerId: f1.id }).ok,
    ).toBe(false);
    expect(sd.ghostHands[gRev.id]).toHaveLength(1);

    expect(
      sd.handleGhostInterfere(gSwap.id, { ghostCardUid: swapCard.uid, targetPlayerId: f1.id }).ok,
    ).toBe(false);
    expect(sd.ghostHands[gSwap.id]).toHaveLength(1);

    // Both cards succeed on unlocked f2!
    expect(
      sd.handleGhostInterfere(gRev.id, { ghostCardUid: revCard.uid, targetPlayerId: f2.id }).ok,
    ).toBe(true);
    expect(
      sd.handleGhostInterfere(gSwap.id, { ghostCardUid: swapCard.uid, targetPlayerId: f2.id }).ok,
    ).toBe(true);
  });

  it('has UNO bots use UNO_GOLD_DEFUSE to survive lethal bombs and Bacardi bots seal discovered blueberry_king', () => {
    // 1. UNO bot with 6 cards + bombStack 4 (lethal 10 >= 9) uses UNO_GOLD_DEFUSE to halve bomb -> survives at 8/9!
    const botUno = makeMockPlayer('b_uno', '拆弹机器人', { gold: 5, isBot: true });
    const oppUno = makeMockPlayer('o_uno', '对手', { gold: 0 });
    const uno = new UnoBombFinaleSession([botUno, oppUno], [], botUno.id, createSeededRng(701));
    const unoInternal = uno as unknown as {
      slots: Array<{
        playerId: string;
        hand: Array<{ uid: string; color: 'red' | 'blue' | 'green' | 'yellow' | 'wild'; value: string; label: string }>;
        defuseCharges: number;
        eliminated: boolean;
      }>;
      bombStack: number;
    };
    const bSlot = unoInternal.slots[0];
    bSlot.hand = [
      { uid: 'x1', color: 'red', value: '1', label: '1' },
      { uid: 'x2', color: 'red', value: '2', label: '2' },
      { uid: 'x3', color: 'blue', value: '3', label: '3' },
      { uid: 'x4', color: 'green', value: '4', label: '4' },
      { uid: 'x5', color: 'yellow', value: '5', label: '5' },
      { uid: 'x6', color: 'yellow', value: '6', label: '6' },
    ];
    unoInternal.bombStack = 4;
    const unoPlayers = new Map<string, ServerPlayerState>([
      [botUno.id, botUno],
      [oppUno.id, oppUno],
    ]);
    // Tick 1: bot uses UNO_GOLD_DEFUSE -> bombStack 4 -> 2, defuseCharges 1 -> 0
    uno.tick(Date.now(), unoPlayers);
    expect(unoInternal.bombStack).toBe(2);
    expect(bSlot.defuseCharges).toBe(0);
    expect(bSlot.eliminated).toBe(false);
    // Tick 2: bot draws halved bomb (+2) -> 8 cards (< 9), survives!
    uno.tick(Date.now() + 1000, unoPlayers);
    expect(bSlot.hand).toHaveLength(8);
    expect(bSlot.eliminated).toBe(false);

    // 2. Bacardi bot discovers blueberry_king and seals it with gold sealCharge
    const botBac = makeMockPlayer('b_bac', '封条机器人', { gold: 5, isBot: true });
    const oppBac = makeMockPlayer('o_bac', '对手', { gold: 0 });
    const bac = new BacardiGuessFinaleSession([botBac, oppBac], [], botBac.id, createSeededRng(702));
    const bacInternal = bac as unknown as {
      bottles: Array<{ index: number; quality: string; sealedByPlayerId: string | null }>;
      slots: Array<{ playerId: string; peekedBottles: Record<number, string>; sealCharges: number }>;
    };
    const kingBottle = bacInternal.bottles.find((b) => b.quality === 'blueberry_king')!;
    bacInternal.slots[0].peekedBottles[kingBottle.index] = 'blueberry_king';
    const bacPlayers = new Map<string, ServerPlayerState>([
      [botBac.id, botBac],
      [oppBac.id, oppBac],
    ]);
    bac.tick(Date.now(), bacPlayers);
    expect(kingBottle.sealedByPlayerId).toBe(botBac.id);
    expect(bacInternal.slots[0].sealCharges).toBe(0);
  });

  it('routes Phase 2 FINALE_ACTION commands (SHOWDOWN_PEEK, UNO_GOLD_DEFUSE, BACARDI_SEAL_BOTTLE) through GameRoomEngine.handleAction', () => {
    // 1. SHOWDOWN_PEEK via GameRoomEngine
    const sdEngine = new GameRoomEngine('E2ESD1', '房主', 's_e1', createSeededRng(801));
    const sdHost = sdEngine.state.players[0].id;
    sdEngine.updateConfig(sdHost, { maxPlayers: 4, preferredFinale: 'showdown' });
    sdEngine.fillBots(sdHost);
    startMatch(sdEngine, sdHost);
    sdEngine.state.players[0].gold = 9;
    sdEngine.triggerChuangjieFinale(sdHost, '端到端梭哈窥牌');
    const [sf0, sf1] = sdEngine.state.finale!.finalistIds;
    expect(
      sdEngine.handleAction(sf0, {
        type: 'FINALE_ACTION',
        action: 'SHOWDOWN_PEEK',
        targetPlayerId: sf1,
      }).ok,
    ).toBe(true);

    // 2. UNO_GOLD_DEFUSE via GameRoomEngine
    const unoEngine = new GameRoomEngine('E2EUN1', '房主', 's_e2', createSeededRng(802));
    const unoHost = unoEngine.state.players[0].id;
    unoEngine.updateConfig(unoHost, { maxPlayers: 4, preferredFinale: 'uno_bomb' });
    unoEngine.fillBots(unoHost);
    startMatch(unoEngine, unoHost);
    unoEngine.state.players[0].gold = 5;
    unoEngine.triggerChuangjieFinale(unoHost, '端到端UNO拆弹');
    const unoView = projectRoomForViewer(unoEngine.state, unoHost, false);
    const altColor =
      unoView.finale?.id === 'uno_bomb' && unoView.finale.activeColor === 'red' ? 'blue' : 'red';
    expect(
      unoEngine.handleAction(unoHost, {
        type: 'FINALE_ACTION',
        action: 'UNO_GOLD_DEFUSE',
        chosenColor: altColor,
      }).ok,
    ).toBe(true);

    // 3. BACARDI_SEAL_BOTTLE (using bottleId alias) via GameRoomEngine
    const bacEngine = new GameRoomEngine('E2EBC1', '房主', 's_e3', createSeededRng(803));
    const bacHost = bacEngine.state.players[0].id;
    bacEngine.updateConfig(bacHost, { maxPlayers: 4, preferredFinale: 'bacardi_guess' });
    bacEngine.fillBots(bacHost);
    startMatch(bacEngine, bacHost);
    bacEngine.state.players[0].gold = 5;
    bacEngine.triggerChuangjieFinale(bacHost, '端到端冰锐封条');
    expect(
      bacEngine.handleAction(bacHost, {
        type: 'FINALE_ACTION',
        action: 'BACARDI_SEAL_BOTTLE',
        bottleId: 1,
      }).ok,
    ).toBe(true);
    const bacView = projectRoomForViewer(bacEngine.state, bacHost, false);
    if (bacView.finale?.id === 'bacardi_guess') {
      expect(bacView.finale.sealedBottleIds).toEqual([1]);
    }
  });
});
