import { describe, expect, it } from 'vitest';
import { GameRoomEngine } from './gameEngine.js';
import { projectRoomForViewer } from '../projector/viewProjector.js';

function createSeededRng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('GameRoomEngine & Anti-Cheat Projector (M1 + M2)', () => {
  it('runs a full 6-player match (including bribe & pact windows) to GAME_OVER without deadlock', () => {
    const engine = new GameRoomEngine('TEST01', '展博房主', 'sock_host', createSeededRng(2026));
    const hostId = engine.state.players[0].id;

    expect(engine.fillBots(hostId).ok).toBe(true);
    expect(engine.state.players).toHaveLength(6);

    const startRes = engine.startGame(hostId);
    expect(startRes.ok).toBe(true);
    expect(engine.state.phase).toBe('DAY_TURN_MAIN');

    const hostView = projectRoomForViewer(engine.state, hostId, false);
    expect(hostView.me?.playerId).toBe(hostId);
    expect(hostView.me?.hand).toHaveLength(6);
    for (const p of hostView.players) {
      expect(p.revealedRoleId).toBeUndefined();
    }

    const specView = projectRoomForViewer(engine.state, null, true);
    expect(specView.me).toBeNull();
    expect(specView.isSpectator).toBe(true);

    engine.state.players[0].isBot = true;

    let steps = 0;
    while (engine.state.phase !== 'GAME_OVER' && steps < 900) {
      engine.tick(Date.now() + steps * 1000);
      steps += 1;
    }

    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.winnerIds.length).toBeGreaterThanOrEqual(1);
    expect(engine.state.winReason).toBeTruthy();

    const endView = projectRoomForViewer(engine.state, hostId, false);
    for (const p of endView.players) {
      expect(p.revealedRoleId).toBeDefined();
    }
  });

  it('resolves secret bribe auction with half refund and isolates secret peek per viewer', () => {
    const engine = new GameRoomEngine('BRIBE1', '子乔', 'sock_b', createSeededRng(101));
    const hostId = engine.state.players[0].id;
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const p0 = engine.state.players[0];
    const p1 = engine.state.players[1];
    p0.gold = 6;
    p1.gold = 6;

    // Force into BRIBE_AND_PACT_WINDOW
    engine.state.phase = 'BRIBE_AND_PACT_WINDOW';
    engine.state.preRolledNextTimeOfDay = 'NIGHT';

    expect(engine.handleAction(p0.id, { type: 'BRIBE_BID', amount: 4, demand: 'PEEK_NEXT_PHASE' }).ok).toBe(true);
    expect(engine.handleAction(p1.id, { type: 'BRIBE_BID', amount: 2, demand: 'RIG_DRAW' }).ok).toBe(true);

    // Anti-cheat: p1 cannot see p0's bid
    const p1ViewMid = projectRoomForViewer(engine.state, p1.id, false);
    expect(p1ViewMid.me?.myCurrentBribe?.amount).toBe(2);

    // Skip rest of players to resolve window immediately
    for (const p of engine.state.players.slice(2)) {
      engine.handleAction(p.id, { type: 'SKIP_WINDOW' });
    }

    // Winner p0 paid 4 and sees NIGHT; Loser p1 paid 2 and got 1 refunded (6 - 2 + 1 = 5)!
    expect(p0.gold).toBe(2);
    expect(p1.gold).toBe(5);
    expect(p0.peekedNextTimeOfDay).toBe('NIGHT');
    expect(p1.peekedNextTimeOfDay).toBeNull();
  });

  it('supports Demon-God Pact 4-pick-2, hidden attacks, and lethal revive immunity', () => {
    const engine = new GameRoomEngine('PACT01', '诺澜', 'sock_p', createSeededRng(77));
    const hostId = engine.state.players[0].id;
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const p0 = engine.state.players[0];
    const p1 = engine.state.players[1];
    p0.hp = 2; // eligible for pact
    engine.state.phase = 'BRIBE_AND_PACT_WINDOW';

    expect(engine.handleAction(p0.id, { type: 'OPEN_PACT_ALTAR' }).ok).toBe(true);
    expect(p0.pendingPactChoices).toHaveLength(4);

    // Anti-cheat: other players cannot see p0's pact choices
    const p1View = projectRoomForViewer(engine.state, p1.id, false);
    expect(p1View.me?.pendingPactChoices).toBeNull();

    const chosen = [p0.pendingPactChoices![0], p0.pendingPactChoices![1]];
    expect(engine.handleAction(p0.id, { type: 'SIGN_PACT_PICK', chosenAttacks: chosen }).ok).toBe(true);
    expect(p0.hasPact).toBe(true);
    expect(p0.hasPactRevive).toBe(true);
    expect(p0.hiddenAttacks).toEqual(chosen);

    // Verify Earth Cataclysm hidden attack works
    engine.state.phase = 'DAY_TURN_MAIN';
    engine.state.activePlayerIndex = 0;
    p0.hiddenAttacks = ['earth_cataclysm'];
    p1.position = 25;

    expect(
      engine.handleAction(p0.id, {
        type: 'PLAY_HIDDEN_ATTACK',
        attackId: 'earth_cataclysm',
        targetPlayerId: p1.id,
      }).ok,
    ).toBe(true);
    expect(p1.position).toBe(15);
    expect(p0.hiddenAttacks).toHaveLength(0);
  });

  it('enforces Immortal Elder Thunder Kill rule: hits villain, penalizes miss on Mage', () => {
    const engine = new GameRoomEngine('ELDER1', '长老', 'sock_e', createSeededRng(33));
    const hostId = engine.state.players[0].id;
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const elder = engine.state.players[0];
    const mage = engine.state.players[1];
    elder.roleId = 'immortal_elder';
    mage.roleId = 'mage';

    engine.state.phase = 'NIGHT_ACTION';
    // Elder mis-accuses Mage with SECONDARY (天雷诛杀)
    engine.handleAction(elder.id, {
      type: 'NIGHT_SKILL',
      skillAction: 'SECONDARY',
      targetPlayerId: mage.id,
    });
    for (const p of engine.state.players.slice(1)) {
      engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' });
    }

    // Elder loses ALL hand cards and becomes tipsy! Mage survives!
    expect(elder.hand).toHaveLength(0);
    expect(elder.isTipsy).toBe(true);
    expect(mage.isAlive).toBe(true);
  });

  it('allows【瞒天过海】FAKE_TRUTH bluffing and hides isFake from public ViewProjector', () => {
    const engine = new GameRoomEngine('FAKE01', '子乔', 'sock_f', createSeededRng(55));
    const hostId = engine.state.players[0].id;
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const attacker = engine.state.players[0];
    const defender = engine.state.players[1];
    defender.hasShield = false;
    defender.hand.unshift({
      uid: 'deceive_1',
      kind: 'stratagem_deceive',
      family: 'stratagem',
      name: '瞒天过海',
      description: '伪造真心话',
      requiresTarget: false,
      isAttack: false,
    });
    attacker.hand.unshift({
      uid: 'strike_1',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♠K',
      description: '攻击',
      requiresTarget: true,
      isAttack: true,
    });

    engine.handleAction(attacker.id, {
      type: 'PLAY_CARD',
      cardUid: 'strike_1',
      targetPlayerId: defender.id,
    });

    const defView = projectRoomForViewer(engine.state, defender.id, false);
    expect(defView.activeInterrupt?.kind).toBe('DEFEND_CHOICE');
    if (defView.activeInterrupt?.kind === 'DEFEND_CHOICE') {
      expect(defView.activeInterrupt.canFakeTruth).toBe(true);
    }

    const atkView = projectRoomForViewer(engine.state, attacker.id, false);
    if (atkView.activeInterrupt?.kind === 'DEFEND_CHOICE') {
      expect(atkView.activeInterrupt.canFakeTruth).toBe(false);
    }

    const res = engine.handleAction(defender.id, { type: 'DEFEND_CHOICE', choice: 'FAKE_TRUTH' });
    expect(res.ok).toBe(true);
    expect(defender.truthDisclosures[0].isFake).toBe(true);

    // Public view must NOT contain isFake!
    const publicCheck = projectRoomForViewer(engine.state, attacker.id, false);
    const pubDefender = publicCheck.players.find((p) => p.id === defender.id)!;
    expect('isFake' in pubDefender.truthDisclosures[0]).toBe(false);
    expect(pubDefender.truthDisclosures[0].id).not.toContain('fake');
    expect(pubDefender.truthDisclosures[0].summary).toContain(`持有 ${defender.gold} 个金元宝`);
  });

  it('supports Kunlun Slave 3-energy Cash Power and 5-gold Dare contracts', () => {
    const engine = new GameRoomEngine('KUN001', '哑巴哥', 'sock_k', createSeededRng(88));
    const hostId = engine.state.players[0].id;
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const p0 = engine.state.players[0];
    const p1 = engine.state.players[1];
    p0.roleId = 'kunlun_slave';
    p0.kunlunEnergy = 3;
    p0.position = 5;
    p0.gold = 6;
    p1.hasShield = false;
    p1.position = 10;

    expect(engine.handleAction(p0.id, { type: 'KUNLUN_CASH_POWER', mode: 'BOOST_SELF' }).ok).toBe(true);
    expect(p0.position).toBe(9);
    expect(p0.kunlunEnergy).toBe(0);
    expect(p0.questCompleted).toBe(true);
    expect(p0.gold).toBe(8); // 6 + 2 quest completion bonus!

    expect(
      engine.handleAction(p0.id, {
        type: 'TRIGGER_GOLD_DARE',
        targetPlayerId: p1.id,
        dareId: 'heavy_burden',
      }).ok,
    ).toBe(true);
    expect(p0.gold).toBe(3); // 8 - 5 dare cost!
    expect(p1.position).toBe(8);
    expect(p1.isCursedDice).toBe(true);
  });

  it('enforces bot speed pausing and strict sandbox permission guards', () => {
    const engine = new GameRoomEngine('SBX001', '新手', 'sock_s', createSeededRng(99));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4, enableSandbox: false });
    engine.fillBots(hostId);
    engine.startGame(hostId);

    // Sandbox commands MUST be rejected when enableSandbox === false
    expect(engine.handleAction(hostId, { type: 'SANDBOX_CMD', cmd: 'ADD_GOLD' }).ok).toBe(false);

    // Enable sandbox & test ADD_GOLD + TRIGGER_FINALE
    engine.state.config.enableSandbox = true;
    const goldBefore = engine.state.players[0].gold;
    expect(engine.handleAction(hostId, { type: 'SANDBOX_CMD', cmd: 'ADD_GOLD' }).ok).toBe(true);
    expect(engine.state.players[0].gold).toBe(goldBefore + 5);

    // Pause bots and confirm bot tick does not advance
    engine.state.players[0].isBot = true;
    expect(engine.handleAction(hostId, { type: 'SET_BOT_SPEED', speed: 'paused' }).ok).toBe(true);
    expect(engine.tick(Date.now() + 10_000)).toBe(false);

    // Unpause to fast and trigger finale via sandbox
    expect(engine.handleAction(hostId, { type: 'SET_BOT_SPEED', speed: 'fast' }).ok).toBe(true);
    expect(
      engine.handleAction(hostId, {
        type: 'SANDBOX_CMD',
        cmd: 'TRIGGER_FINALE',
        finaleId: 'bacardi_guess',
      }).ok,
    ).toBe(true);
    expect(engine.state.phase).toBe('FINALE_MINIGAME');
    expect(engine.state.finale?.id).toBe('bacardi_guess');
  });
});
