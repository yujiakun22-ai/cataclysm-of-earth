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
});
