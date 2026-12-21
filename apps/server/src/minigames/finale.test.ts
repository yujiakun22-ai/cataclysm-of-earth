import { describe, expect, it } from 'vitest';
import { SUMMIT_TILE_INDEX } from '@cataclysm/shared';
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
    engine.startGame(hostId);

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

  it('runs UNO Bomb Finale with Ghost Add-Bomb interference to GAME_OVER', () => {
    const engine = new GameRoomEngine('FIN002', '一菲', 's2', createSeededRng(20));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { preferredFinale: 'uno_bomb' });
    engine.fillBots(hostId);
    engine.startGame(hostId);

    engine.triggerChuangjieFinale(hostId, '测试UNO');
    expect(engine.state.finale?.id).toBe('uno_bomb');

    const ghostId = engine.state.finale!.ghostIds[0];
    const gView = projectRoomForViewer(engine.state, ghostId, false);
    const bombCard = gView.finale!.myGhostCards.find((c) => c.kind === 'GHOST_ADD_BOMB')!;
    expect(
      engine.handleAction(ghostId, {
        type: 'GHOST_INTERFERE',
        ghostCardUid: bombCard.uid,
      }).ok,
    ).toBe(true);

    const checkView = projectRoomForViewer(engine.state, hostId, false);
    if (checkView.finale?.id === 'uno_bomb') {
      expect(checkView.finale.bombStack).toBe(1);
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
    engine.startGame(hostId);

    engine.triggerChuangjieFinale(hostId, '测试冰锐盲猜');
    expect(engine.state.finale?.id).toBe('bacardi_guess');

    const f0 = engine.state.finale!.finalistIds[0];
    const f1 = engine.state.finale!.finalistIds[1];
    const ghostId = engine.state.finale!.ghostIds[0];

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
    engine.startGame(hostId);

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
    engine.startGame(hostId);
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
    expect(botSlot.hand.filter((c) => c.rank === 2)).toHaveLength(2);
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
    engine.updateConfig(hostId, { maxPlayers: 4, preferredFinale: 'bacardi_guess' });
    engine.fillBots(hostId);
    engine.startGame(hostId);
    engine.triggerChuangjieFinale(hostId, '测试冰锐漏洞修复');

    const f0 = engine.state.finale!.finalistIds[0];
    const f1 = engine.state.finale!.finalistIds[1];
    const ghostId = engine.state.finale!.ghostIds[0];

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

    // Finish peeking to enter CLAIM_BOTTLE, claim bottle 1, then verify another ghost cannot shuffle claimed bottle 1!
    expect(
      engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'BACARDI_PEEK', bottleIndex: 1 }).ok,
    ).toBe(true);
    expect(
      engine.handleAction(f1, { type: 'FINALE_ACTION', action: 'BACARDI_PEEK', bottleIndex: 3 }).ok,
    ).toBe(true);
    expect(
      engine.handleAction(f0, { type: 'FINALE_ACTION', action: 'BACARDI_CLAIM', bottleIndex: 1 }).ok,
    ).toBe(true);

    const ghost2 = engine.state.finale!.ghostIds[1];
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
    engine.startGame(hostId);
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
