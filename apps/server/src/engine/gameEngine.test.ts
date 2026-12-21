import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOARD_TILES,
  DEFAULT_MAX_ROUNDS,
  ELDER_THUNDER_DAMAGE,
  RoomConfigUpdateSchema,
  SUMMIT_TILE_INDEX,
} from '@cataclysm/shared';
import { GameRoomEngine } from './gameEngine.js';
import { logMatchAudit } from '../logger.js';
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
    expect(hostView.me?.hand).toHaveLength(4);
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
    // P0-8: gold & public wealth must NOT change mid-auction before resolution!
    expect(p0.gold).toBe(6);
    const p1ViewMidBefore = projectRoomForViewer(engine.state, p1.id, false);
    expect(p1ViewMidBefore.players.find((p) => p.id === p0.id)?.wealth).toBe('富甲一方');

    expect(engine.handleAction(p1.id, { type: 'BRIBE_BID', amount: 2, demand: 'RIG_DRAW' }).ok).toBe(true);

    // Anti-cheat: p1 cannot see p0's bid
    const p1ViewMid = projectRoomForViewer(engine.state, p1.id, false);
    expect(p1ViewMid.me?.myCurrentBribe?.amount).toBe(2);

    // Skip rest of players to resolve window immediately
    for (const p of engine.state.players.slice(2)) {
      engine.handleAction(p.id, { type: 'SKIP_WINDOW' });
    }

    // Winner p0 paid 4 and receives 2-round future forecast AFTER the round that just started!
    expect(p0.gold).toBe(2);
    expect(p1.gold).toBe(5);
    expect(p0.peekedForecast).toHaveLength(2);
    expect(p0.peekedForecast[0].round).toBe(engine.state.round + 1);
    expect(p0.peekedForecast[1].round).toBe(engine.state.round + 2);
    expect(p0.peekedNextTimeOfDay).toBe(p0.peekedForecast[0].timeOfDay);
    expect(p1.peekedNextTimeOfDay).toBeNull();
    expect(p1.peekedForecast).toHaveLength(0);

    // Anti-cheat: p1 never sees p0's forecast; p0 sees exact forecast
    const p0ViewAfter = projectRoomForViewer(engine.state, p0.id, false);
    const p1ViewAfter = projectRoomForViewer(engine.state, p1.id, false);
    expect(p0ViewAfter.me?.peekedForecast).toEqual(p0.peekedForecast);
    expect(p1ViewAfter.me?.peekedForecast).toEqual([]);

    // Verify both predicted future rounds actually come true when advancing rounds!
    const expectedRPlus1 = p0.peekedForecast[0].timeOfDay;
    const expectedRPlus2 = p0.peekedForecast[1].timeOfDay;
    const finishCurrentRound = () => {
      if (engine.state.phase === 'NIGHT_ACTION') {
        for (const p of engine.state.players) {
          if (p.isAlive) engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' });
        }
      } else if (engine.state.phase === 'DAY_TURN_MAIN') {
        for (let i = 0; i < engine.state.players.length && engine.state.phase === 'DAY_TURN_MAIN'; i++) {
          const cur = engine.state.players[engine.state.activePlayerIndex];
          engine.handleAction(cur.id, { type: 'END_DAY_TURN' });
        }
      }
      if (engine.state.phase === 'BRIBE_AND_PACT_WINDOW') {
        for (const p of engine.state.players) {
          if (p.isAlive) engine.handleAction(p.id, { type: 'SKIP_WINDOW' });
        }
      }
    };

    finishCurrentRound();
    expect(engine.state.timeOfDay).toBe(expectedRPlus1);
    expect(p0.peekedForecast).toHaveLength(1);
    expect(p0.peekedNextTimeOfDay).toBe(expectedRPlus2);

    finishCurrentRound();
    expect(engine.state.timeOfDay).toBe(expectedRPlus2);
    expect(p0.peekedForecast).toHaveLength(0);
    expect(p0.peekedNextTimeOfDay).toBeNull();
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

  it('stops immediately on lethal Dark Rift without triggering landing tile or crit, and keeps HP history private', () => {
    const engine = new GameRoomEngine('RIFT01', '黄四', 'sock_r', createSeededRng(123));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const activeIdx = engine.state.activePlayerIndex;
    const victim = engine.state.players[activeIdx];
    const observer = engine.state.players[(activeIdx + 1) % engine.state.players.length];

    const goldTile = BOARD_TILES.find((t) => t.type === 'gold' && t.index >= 1)!;
    victim.position = goldTile.index - 1;
    victim.hp = 1;
    victim.hasPactRevive = false;
    victim.isTipsy = false;
    victim.isCursedDice = false;
    const goldBefore = victim.gold;
    engine.state.tiles[goldTile.index].hasDarkRift = true;

    // Force next rng() call to roll natural 20 (isCrit = true)
    (engine as unknown as { rng: () => number }).rng = () => 0.999;

    const res = engine.handleAction(victim.id, { type: 'DAY_ROLL_D20' });
    expect(res.ok).toBe(true);

    // Died on Dark Rift: must NOT receive gold from tile, must NOT open 20-crit defend interrupt, and turn must advance!
    expect(victim.isAlive).toBe(false);
    expect(victim.hp).toBe(0);
    expect(victim.gold).toBe(goldBefore);
    expect(engine.state.activeInterrupt).toBeNull();
    expect(engine.state.phase).toBe('DAY_TURN_MAIN');
    expect(engine.state.activePlayerIndex).not.toBe(activeIdx);

    const riftLogIdx = engine.state.logs.findIndex((l) => l.text.includes('踩中第') && l.text.includes('暗黑裂隙'));
    const deathLogIdx = engine.state.logs.findIndex((l) => l.text.includes('血量归零，化作场外幽灵'));
    expect(riftLogIdx).toBeGreaterThanOrEqual(0);
    expect(deathLogIdx).toBeGreaterThan(riftLogIdx);

    // Self view includes private HP history & death summary
    const selfView = projectRoomForViewer(engine.state, victim.id, false);
    expect(selfView.me?.deathSummary).toMatchObject({
      source: '踩中魔王暗黑裂隙',
      prevHp: 1,
    });
    expect(selfView.me?.recentHpEvents.at(-1)).toMatchObject({
      prevHp: 1,
      newHp: 0,
      delta: -1,
      source: '踩中魔王暗黑裂隙',
    });

    // Observer view NEVER leaks numeric hp or victim's HP events
    const observerView = projectRoomForViewer(engine.state, observer.id, false);
    const victimPub = observerView.players.find((p) => p.id === victim.id)!;
    expect(victimPub.health).toBe('阵亡');
    expect(victimPub).not.toHaveProperty('hp');
    expect(observerView.me?.deathSummary).toBeNull();
  });

  it('rebalances Immortal Elder Thunder Kill to 3 shield-breaking damage instead of 5-HP instant wipe', () => {
    const engine = new GameRoomEngine('ELDR01', '长老', 'sock_e', createSeededRng(321));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const [elder, demon, p2, p3] = engine.state.players;
    elder.roleId = 'immortal_elder';
    demon.roleId = 'demon_lord';
    p2.roleId = 'mage';
    p3.roleId = 'thief';

    demon.hp = 5;
    demon.hasShield = true;
    demon.roleExposedPublicly = false;

    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;

    expect(
      engine.handleAction(elder.id, {
        type: 'NIGHT_SKILL',
        skillAction: 'SECONDARY',
        targetPlayerId: demon.id,
      }).ok,
    ).toBe(true);
    for (const p of [demon, p2, p3]) {
      expect(engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' }).ok).toBe(true);
    }

    // Full-HP Demon Lord survives with 2 HP, shield broken, and villain identity exposed
    expect(demon.hasShield).toBe(false);
    expect(demon.hp).toBe(5 - ELDER_THUNDER_DAMAGE);
    expect(demon.isAlive).toBe(true);
    expect(demon.roleExposedPublicly).toBe(true);

    // A second Thunder Kill finishes off a 2-HP Demon Lord
    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;

    expect(
      engine.handleAction(elder.id, {
        type: 'NIGHT_SKILL',
        skillAction: 'SECONDARY',
        targetPlayerId: demon.id,
      }).ok,
    ).toBe(true);
    for (const p of [demon, p2, p3]) {
      expect(engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' }).ok).toBe(true);
    }

    expect(demon.hp).toBe(0);
    expect(demon.isAlive).toBe(false);
    expect(demon.deathSummary?.source).toBe('神仙长老【天雷诛杀】');
  });

  it('writes per-match JSONL audit logs to workspace directory cleanly', () => {
    const tmpDir = path.resolve(process.cwd(), '../../data/test-audit-tmp');
    fs.rmSync(tmpDir, { recursive: true, force: true });
    try {
      logMatchAudit(
        'AUD999',
        'GAME:HP',
        { r: 3, player: '黄四', hp: '5->4', delta: -1, src: '踩中魔王暗黑裂隙' },
        tmpDir,
      );
      const logFile = path.join(tmpDir, 'AUD999.jsonl');
      expect(fs.existsSync(logFile)).toBe(true);
      const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n');
      expect(lines).toHaveLength(1);
      const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
      expect(parsed).toMatchObject({
        tag: 'GAME:HP',
        room: 'AUD999',
        r: 3,
        player: '黄四',
        hp: '5->4',
        delta: -1,
        src: '踩中魔王暗黑裂隙',
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports 3-lesson solo onboarding progression and standard progressive pacing (R1-2 Day, R3 Night, R4 Chamber)', () => {
    // 1. Lesson 1: 20-tile sprint, pure Daytime, accusation locked, reaching Tile 20 triggers bacardi_guess finale
    const l1 = new GameRoomEngine('LES001', '萌新1', 'sock_l1', createSeededRng(701));
    const l1Host = l1.state.players[0].id;
    l1.configureSoloLesson(1);
    l1.fillBots(l1Host);
    l1.startGame(l1Host);

    expect(l1.state.config.goalTileIndex).toBe(19);
    expect(l1.state.players).toHaveLength(4);
    expect(l1.state.timeOfDay).toBe('DAY');
    // Accuse is blocked in Lesson 1
    expect(
      l1.handleAction(l1Host, {
        type: 'ACCUSE_ROLE',
        targetPlayerId: l1.state.players[1].id,
        roleId: l1.state.players[1].roleId,
      }).ok,
    ).toBe(false);

    // Finish Round 1 -> Lesson 1 must stay DAY and skip chamber
    for (const p of l1.state.players) l1.handleAction(p.id, { type: 'END_DAY_TURN' });
    expect(l1.state.round).toBe(2);
    expect(l1.state.phase).toBe('DAY_TURN_MAIN');
    expect(l1.state.timeOfDay).toBe('DAY');

    // Reaching tile index 19 triggers bacardi_guess finale!
    const activeL1 = l1.state.players[l1.state.activePlayerIndex];
    activeL1.position = 18;
    activeL1.hasPact = false;
    activeL1.isTipsy = false;
    activeL1.isCursedDice = false;
    (l1 as unknown as { rng: () => number }).rng = () => 0.5;
    expect(l1.handleAction(activeL1.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(l1.state.phase).toBe('FINALE_MINIGAME');
    expect(l1.state.finale?.id).toBe('bacardi_guess');

    // 2. Standard progressive pacing: R1 DAY -> R2 DAY (no chamber) -> R3 NIGHT (no chamber) -> R4 DAY -> end of R4 opens Chamber!
    const std = new GameRoomEngine('PROG01', '房主', 'sock_prog', createSeededRng(702));
    const stdHost = std.state.players[0].id;
    std.updateConfig(stdHost, { maxPlayers: 4, progressivePacing: true });
    std.fillBots(stdHost);
    std.startGame(stdHost);

    expect(std.state.round).toBe(1);
    expect(std.state.timeOfDay).toBe('DAY');
    for (const p of std.state.players) std.handleAction(p.id, { type: 'END_DAY_TURN' });
    // End of R1 skips chamber -> directly R2 DAY
    expect(std.state.round).toBe(2);
    expect(std.state.phase).toBe('DAY_TURN_MAIN');
    expect(std.state.timeOfDay).toBe('DAY');

    for (const p of std.state.players) std.handleAction(p.id, { type: 'END_DAY_TURN' });
    // End of R2 skips chamber -> directly R3 NIGHT
    expect(std.state.round).toBe(3);
    expect(std.state.phase).toBe('NIGHT_ACTION');
    expect(std.state.timeOfDay).toBe('NIGHT');

    for (const p of std.state.players) std.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' });
    // End of R3 skips chamber -> directly R4 (force DAY for deterministic check)
    expect(std.state.round).toBe(4);
    std.state.timeOfDay = 'DAY';
    std.state.phase = 'DAY_TURN_MAIN';
    std.state.dayPlayersActedThisRound.clear();
    std.state.activePlayerIndex = 0;
    for (const p of std.state.players) {
      p.gold = 4;
      std.handleAction(p.id, { type: 'END_DAY_TURN' });
    }
    // End of R4 opens the Bribe & Pact chamber!
    expect(std.state.phase).toBe('BRIBE_AND_PACT_WINDOW');
  });

  it('supports ghost prank placement, paused turn timer restore, host migration, and post-game debrief', () => {
    const engine = new GameRoomEngine('UX8P01', '原房主', 'sock_h1', createSeededRng(808));
    const host = engine.state.players[0];
    const join2 = engine.joinPlayer('真人二号', 'sock_h2');
    expect(join2.ok).toBe(true);
    const p2 = join2.player!;
    engine.toggleReady(p2.id);
    engine.fillBots(host.id);
    engine.startGame(host.id);

    // 1. Host disconnect migrates isHost to connected human p2
    engine.handleDisconnect('sock_h1');
    expect(host.isHost).toBe(false);
    expect(p2.isHost).toBe(true);

    // Reconnect original host
    expect(engine.joinPlayer('原房主', 'sock_h1_re', host.reconnectToken).ok).toBe(true);
    expect(host.isConnected).toBe(true);

    // 2. Player operations have no turn/interrupt countdown (deadlines remain null) and still never force-timeout
    engine.state.activePlayerIndex = 0;
    expect(engine.state.phaseDeadlineMs).toBeNull();
    host.hand.unshift({
      uid: 'stk_timer',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♠K',
      description: '攻击',
      requiresTarget: true,
      isAttack: true,
    });
    p2.hand.unshift({
      uid: 'dec_timer',
      kind: 'stratagem_deceive',
      family: 'stratagem',
      name: '瞒天过海',
      description: '假话',
      requiresTarget: false,
      isAttack: false,
    });
    expect(engine.handleAction(host.id, { type: 'PLAY_CARD', cardUid: 'stk_timer', targetPlayerId: p2.id }).ok).toBe(true);
    expect(engine.state.lastActionBeam?.fromPlayerId).toBe(host.id);
    expect(engine.state.lastActionBeam?.toPlayerId).toBe(p2.id);
    expect(engine.state.phaseDeadlineMs).toBeNull();
    expect(engine.state.activeInterrupt?.deadlineMs).toBeNull();
    // Advancing wall clock far into the future must not auto-damage connected human defender
    expect(engine.tick(Date.now() + 600_000)).toBe(false);
    expect(engine.state.phase).toBe('INTERRUPT_RESPONSE');
    expect(engine.handleAction(p2.id, { type: 'DEFEND_CHOICE', choice: 'FAKE_TRUTH' }).ok).toBe(true);
    expect(engine.state.phaseDeadlineMs).toBeNull();

    // 3. Mid-game debrief is empty; GAME_OVER debrief exposes the fake truth!
    expect(projectRoomForViewer(engine.state, host.id, false).debrief).toHaveLength(0);
    // Other player's exact gold is hidden in PlayerPublicView during active match
    const p2PubMid = projectRoomForViewer(engine.state, host.id, false).players.find((p) => p.id === p2.id)!;
    expect(p2PubMid.gold).toBe(0);
    expect(['囊中羞涩', '小有积蓄', '富甲一方']).toContain(p2PubMid.wealth);

    // 4. Ghost prank placement during regular DAY_TURN_MAIN
    const ghost = engine.state.players[3];
    ghost.isAlive = false;
    ghost.isGhost = true;
    const prankRes = engine.handleAction(ghost.id, { type: 'GHOST_PLACE_PRANK', targetTileIndex: 5 });
    expect(prankRes.ok).toBe(true);
    expect(engine.state.tiles[5].ghostPrankBy).toBe(ghost.name);
    // Second prank in same round is rejected
    expect(engine.handleAction(ghost.id, { type: 'GHOST_PLACE_PRANK', targetTileIndex: 6 }).ok).toBe(false);

    // 5. GAME_OVER reveals debrief including FAKE_TRUTH bluff
    engine.state.phase = 'GAME_OVER';
    const endView = projectRoomForViewer(engine.state, host.id, false);
    expect(endView.debrief.some((d) => d.category === 'bluff' && d.text.includes('瞒天过海'))).toBe(true);
    expect(endView.players.find((p) => p.id === p2.id)?.gold).toBe(p2.gold);
  });

  it('records rich, anti-cheat-safe ActionBeamView metadata for targeted, self, global, maze, and shielded cards plus live outcomes', () => {
    const engine = new GameRoomEngine('VFX001', '展博', 'sock_v1', createSeededRng(4242));
    const host = engine.state.players[0];
    engine.updateConfig(host.id, { maxPlayers: 4 });
    engine.fillBots(host.id);
    engine.startGame(host.id);

    engine.state.activePlayerIndex = 0;
    const target = engine.state.players[1];
    const observer = engine.state.players[2];
    host.roleId = 'mage';
    host.position = 4;
    target.position = 10;
    target.hasShield = false;
    target.gold = 3;
    target.hand = [
      {
        uid: 'secret_victim_card',
        kind: 'uno_wild',
        family: 'uno',
        name: 'UNO 变色万能牌',
        description: 'secret',
        requiresTarget: false,
        isAttack: false,
      },
    ];

    // 1. Displacement targeted card captures pre-move tile indices & never leaks mage passive
    host.hand.unshift({
      uid: 'divert_vfx',
      kind: 'stratagem_divert',
      family: 'stratagem',
      name: '围魏救赵',
      description: 'desc',
      requiresTarget: true,
      isAttack: false,
    });
    expect(engine.handleAction(host.id, { type: 'PLAY_CARD', cardUid: 'divert_vfx', targetPlayerId: target.id }).ok).toBe(true);
    const divertView = projectRoomForViewer(engine.state, observer.id, false);
    expect(divertView.lastActionBeam).toMatchObject({
      fromPlayerId: host.id,
      fromPlayerName: host.name,
      toPlayerId: target.id,
      toPlayerName: target.name,
      targetScope: 'player',
      fromTileIndex: 4,
      toTileIndex: 10,
      vfx: 'divert',
      cardKind: 'stratagem_divert',
      cardFamily: 'stratagem',
      sourceType: 'card',
    });
    expect(divertView.lastActionBeam!.durationMs).toBeGreaterThanOrEqual(4500);
    expect(divertView.lastActionBeam!.effectSummary).not.toContain('法师');
    expect(divertView.lastActionBeam!.detailText).not.toContain('法师');

    // 2. Self card & global card & maze card
    host.cardsPlayedThisTurn = 0;
    host.hand.unshift({
      uid: 'rev_vfx',
      kind: 'uno_reverse',
      family: 'uno',
      name: 'UNO 反转方向',
      description: 'rev',
      unoColor: 'blue',
      requiresTarget: false,
      isAttack: false,
    });
    expect(engine.handleAction(host.id, { type: 'PLAY_CARD', cardUid: 'rev_vfx' }).ok).toBe(true);
    expect(engine.state.lastActionBeam?.targetScope).toBe('all');
    expect(engine.state.lastActionBeam?.vfx).toBe('uno_reverse');
    expect(engine.state.lastActionBeam?.cardUnoColor).toBe('blue');

    host.cardsPlayedThisTurn = 0;
    host.hand.unshift({
      uid: 'dec_vfx',
      kind: 'stratagem_deceive',
      family: 'stratagem',
      name: '瞒天过海',
      description: 'dec',
      requiresTarget: false,
      isAttack: false,
    });
    expect(engine.handleAction(host.id, { type: 'PLAY_CARD', cardUid: 'dec_vfx' }).ok).toBe(true);
    expect(engine.state.lastActionBeam?.targetScope).toBe('self');
    expect(engine.state.lastActionBeam?.vfx).toBe('deceive');

    host.cardsPlayedThisTurn = 0;
    host.hand.unshift({
      uid: 'maze_vfx',
      kind: 'chaos_maze',
      family: 'chaos',
      name: '乐高迷宫卡',
      description: 'maze',
      requiresTarget: false,
      isAttack: false,
    });
    expect(engine.handleAction(host.id, { type: 'PLAY_CARD', cardUid: 'maze_vfx' }).ok).toBe(true);
    expect(engine.state.lastActionBeam?.targetScope).toBe('tile');
    expect(engine.state.lastActionBeam?.vfx).toBe('maze_drop');
    expect(engine.state.tiles[engine.state.lastActionBeam!.toTileIndex].hasMazeWall).toBe(true);

    // 3. Snatch never leaks the stolen card name or exact target gold
    host.cardsPlayedThisTurn = 0;
    host.hand.unshift({
      uid: 'snatch_vfx',
      kind: 'stratagem_snatch',
      family: 'stratagem',
      name: '顺手牵羊',
      description: 'snatch',
      requiresTarget: true,
      isAttack: false,
    });
    expect(engine.handleAction(host.id, { type: 'PLAY_CARD', cardUid: 'snatch_vfx', targetPlayerId: target.id }).ok).toBe(true);
    const snatchBeam = engine.state.lastActionBeam!;
    expect(snatchBeam.vfx).toBe('snatch');
    expect(snatchBeam.effectSummary).not.toContain('变色万能');
    expect(snatchBeam.detailText).not.toContain('变色万能');

    // 4. Shield block records blockedBy='shield'
    target.hasShield = true;
    host.cardsPlayedThisTurn = 0;
    host.hand.unshift({
      uid: 'stk_shield',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♥K',
      description: 'stk',
      suit: 'heart',
      rank: 13,
      requiresTarget: true,
      isAttack: true,
    });
    expect(engine.handleAction(host.id, { type: 'PLAY_CARD', cardUid: 'stk_shield', targetPlayerId: target.id }).ok).toBe(true);
    expect(engine.state.lastActionBeam?.blockedBy).toBe('shield');
    expect(engine.state.lastActionBeam?.cardSuit).toBe('heart');

    // 5. FAKE_TRUTH resolution updates outcomeText cleanly without leaking bluff, and prior snapshot stays isolated
    target.hasShield = false;
    target.hand.unshift({
      uid: 'tgt_deceive',
      kind: 'stratagem_deceive',
      family: 'stratagem',
      name: '瞒天过海',
      description: 'dec',
      requiresTarget: false,
      isAttack: false,
    });
    host.cardsPlayedThisTurn = 0;
    host.hand.unshift({
      uid: 'stk_bluff',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♠K',
      description: 'stk',
      suit: 'spade',
      rank: 13,
      requiresTarget: true,
      isAttack: true,
    });
    expect(engine.handleAction(host.id, { type: 'PLAY_CARD', cardUid: 'stk_bluff', targetPlayerId: target.id }).ok).toBe(true);
    const beforeResolveSnap = projectRoomForViewer(engine.state, observer.id, false);
    const beamId = beforeResolveSnap.lastActionBeam!.id;
    expect(beforeResolveSnap.lastActionBeam!.outcomeText).toBeUndefined();

    expect(engine.handleAction(target.id, { type: 'DEFEND_CHOICE', choice: 'FAKE_TRUTH' }).ok).toBe(true);
    const afterResolveSnap = projectRoomForViewer(engine.state, observer.id, false);
    expect(afterResolveSnap.lastActionBeam!.id).toBe(beamId);
    expect(afterResolveSnap.lastActionBeam!.outcomeText).toContain('说出真心话');
    expect(afterResolveSnap.lastActionBeam!.outcomeText).not.toContain('瞒天过海');
    expect(afterResolveSnap.lastActionBeam!.outcomeText).not.toContain('伪造');
    expect(beforeResolveSnap.lastActionBeam!.outcomeText).toBeUndefined();
  });

  it('never times out connected human players in day, night, QTE, or chamber phases, while still auto-acting for disconnected players', () => {
    const engine = new GameRoomEngine('NOTM01', '房主', 'sock_nt1', createSeededRng(909));
    const host = engine.state.players[0];
    engine.updateConfig(host.id, { maxPlayers: 4, enableSandbox: true });
    engine.fillBots(host.id);
    engine.startGame(host.id);

    const farFuture = Date.now() + 3_600_000;
    // Day turn: connected host stays active indefinitely
    engine.state.activePlayerIndex = 0;
    expect(engine.state.phaseDeadlineMs).toBeNull();
    expect(engine.tick(farFuture)).toBe(false);
    expect(engine.state.phase).toBe('DAY_TURN_MAIN');
    expect(engine.state.activePlayerIndex).toBe(0);

    // Night action: bots auto-submit, connected host does NOT get auto-skipped
    expect(engine.handleAction(host.id, { type: 'SANDBOX_CMD', cmd: 'FORCE_NIGHT' }).ok).toBe(true);
    expect(engine.state.phaseDeadlineMs).toBeNull();
    engine.tick(farFuture + 10_000);
    expect(engine.tick(farFuture + 60_000)).toBe(false);
    expect(engine.state.phase).toBe('NIGHT_ACTION');
    expect(host.nightSubmission).toBeNull();

    // Bribe & Pact window: bots skip/act even when botSpeed is paused (no modal soft-lock), while connected host stays waiting
    host.gold = 3;
    expect(engine.handleAction(host.id, { type: 'SET_BOT_SPEED', speed: 'paused' }).ok).toBe(true);
    expect(engine.handleAction(host.id, { type: 'SANDBOX_CMD', cmd: 'OPEN_BRIBE_PACT' }).ok).toBe(true);
    expect(engine.state.phaseDeadlineMs).toBeNull();
    expect(engine.tick(farFuture + 100_000)).toBe(true);
    expect(engine.state.phase).toBe('BRIBE_AND_PACT_WINDOW');
    expect(host.hasSkippedWindow).toBe(false);
    expect(engine.state.players.slice(1).every((p) => p.hasSkippedWindow)).toBe(true);
    expect(engine.handleAction(host.id, { type: 'SKIP_WINDOW' }).ok).toBe(true);
    expect(engine.state.phase).not.toBe('BRIBE_AND_PACT_WINDOW');

    // WHY_QTE interrupt: connected host is not auto-failed
    engine.state.phase = 'DAY_TURN_MAIN';
    const bot = engine.state.players[1];
    engine.state.activePlayerIndex = 1;
    bot.hand.unshift({
      uid: 'why_nt',
      kind: 'chaos_why_trap',
      family: 'chaos',
      name: '灵魂拷问',
      description: 'qte',
      requiresTarget: true,
      isAttack: false,
    });
    expect(engine.handleAction(bot.id, { type: 'PLAY_CARD', cardUid: 'why_nt', targetPlayerId: host.id }).ok).toBe(true);
    expect(engine.state.phase).toBe('INTERRUPT_RESPONSE');
    expect(engine.state.activeInterrupt?.deadlineMs).toBeNull();
    expect(engine.tick(farFuture + 200_000)).toBe(false);
    expect(engine.state.phase).toBe('INTERRUPT_RESPONSE');

    // Disconnected human is auto-handled even while botSpeed is paused so rooms never deadlock
    engine.handleDisconnect('sock_nt1');
    expect(host.isConnected).toBe(false);
    expect(engine.tick(farFuture + 210_000)).toBe(true);
    expect(engine.state.phase).not.toBe('INTERRUPT_RESPONSE');
  });

  it('defaults to unlimited rounds in standard and solo lessons, and honors host-configured maxRounds cap', () => {
    // 1. Default standard room and all 3 solo lessons have maxRounds = 0 (unlimited)
    expect(DEFAULT_MAX_ROUNDS).toBe(0);
    const std = new GameRoomEngine('UNLIM1', '房主', 'sock_u1', createSeededRng(1001));
    const hostId = std.state.players[0].id;
    expect(std.state.config.maxRounds).toBe(0);

    for (const lesson of [1, 2, 3] as const) {
      const solo = new GameRoomEngine(`UNL_L${lesson}`, '学员', `sock_ul${lesson}`, createSeededRng(1000 + lesson));
      solo.configureSoloLesson(lesson);
      expect(solo.state.config.maxRounds).toBe(0);
    }

    // Schema accepts 0 (unlimited) and 5..99, rejects negative / 1..4 / >=100
    expect(RoomConfigUpdateSchema.safeParse({ maxRounds: 0 }).success).toBe(true);
    expect(RoomConfigUpdateSchema.safeParse({ maxRounds: 5 }).success).toBe(true);
    expect(RoomConfigUpdateSchema.safeParse({ maxRounds: 99 }).success).toBe(true);
    expect(RoomConfigUpdateSchema.safeParse({ maxRounds: 4 }).success).toBe(false);
    expect(RoomConfigUpdateSchema.safeParse({ maxRounds: 100 }).success).toBe(false);
    expect(RoomConfigUpdateSchema.safeParse({ maxRounds: -1 }).success).toBe(false);

    const skipChamberIfOpen = (eng: GameRoomEngine) => {
      if (eng.state.phase === 'BRIBE_AND_PACT_WINDOW') {
        for (const p of eng.state.players) eng.handleAction(p.id, { type: 'SKIP_WINDOW' });
      }
    };

    // Unlimited room does NOT force finale when advancing past Round 22
    std.updateConfig(hostId, { maxPlayers: 4, progressivePacing: false });
    std.fillBots(hostId);
    std.startGame(hostId);
    std.state.round = 22;
    std.state.timeOfDay = 'DAY';
    std.state.phase = 'DAY_TURN_MAIN';
    std.state.dayPlayersActedThisRound.clear();
    std.state.activePlayerIndex = 0;
    for (const p of std.state.players) std.handleAction(p.id, { type: 'END_DAY_TURN' });
    skipChamberIfOpen(std);
    expect(std.state.round).toBe(23);
    expect(std.state.phase).not.toBe('FINALE_MINIGAME');
    expect(std.state.phase).not.toBe('GAME_OVER');

    // 2. Host-configured maxRounds triggers final-round warning and forces finale after the cap
    const capped = new GameRoomEngine('CAP001', '房主', 'sock_c1', createSeededRng(1002));
    const capHostId = capped.state.players[0].id;
    expect(capped.updateConfig(capHostId, { maxPlayers: 4, maxRounds: 10, progressivePacing: false }).ok).toBe(true);
    capped.fillBots(capHostId);
    capped.startGame(capHostId);
    expect(projectRoomForViewer(capped.state, capHostId, false).maxRounds).toBe(10);

    // Advance from Round 9 -> Round 10 (logs final-round warning, stays in normal play)
    capped.state.round = 9;
    capped.state.timeOfDay = 'NIGHT';
    capped.state.phase = 'NIGHT_ACTION';
    for (const p of capped.state.players) p.nightSubmission = null;
    for (const p of capped.state.players) capped.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' });
    skipChamberIfOpen(capped);
    expect(capped.state.round).toBe(10);
    expect(capped.state.phase).not.toBe('FINALE_MINIGAME');
    expect(capped.state.logs.some((l) => l.text.includes('最后 1 轮'))).toBe(true);

    // Advance past Round 10 -> triggers FINALE_MINIGAME via finishByMaxRounds
    capped.state.timeOfDay = 'NIGHT';
    capped.state.phase = 'NIGHT_ACTION';
    for (const p of capped.state.players) p.nightSubmission = null;
    for (const p of capped.state.players) capped.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' });
    skipChamberIfOpen(capped);
    expect(capped.state.phase).toBe('FINALE_MINIGAME');
  });

  it('shatters the pact summit gate when all surviving players have signed a pact so unlimited games cannot deadlock', () => {
    const engine = new GameRoomEngine('PACTDL', '房主', 'sock_p1', createSeededRng(1003));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const p0 = engine.state.players[0];
    const p1 = engine.state.players[1];
    // While p1 is alive & unpacted, pacted p0 is still blocked at SUMMIT_TILE_INDEX - 1
    p0.hasPact = true;
    p1.hasPact = false;
    p0.position = SUMMIT_TILE_INDEX - 1;
    p0.isTipsy = false;
    p0.isCursedDice = false;
    engine.state.activePlayerIndex = 0;
    engine.state.phase = 'DAY_TURN_MAIN';
    (engine as unknown as { rng: () => number }).rng = () => 0.5; // D20 roll -> positive steps

    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBe(SUMMIT_TILE_INDEX - 1);
    expect(engine.state.phase).toBe('DAY_TURN_MAIN');

    // Once every surviving player has signed a pact, the gate shatters and p0 can summit cleanly
    for (const p of engine.state.players) {
      if (p.isAlive) p.hasPact = true;
    }
    p0.dayHasActedPrimary = false;
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBe(SUMMIT_TILE_INDEX);
    expect(engine.state.phase).toBe('FINALE_MINIGAME');
  });

  it('prevents Lesson 3 goal tile hazard bounce-back, scales midway quests, and resets tutorialLesson on restart (P0-5)', () => {
    const engine = new GameRoomEngine('LES3P0', '三课学员', 'sock_l3', createSeededRng(505));
    const hostId = engine.state.players[0].id;
    engine.configureSoloLesson(3);
    engine.fillBots(hostId);
    engine.startGame(hostId);

    expect(engine.state.config.tutorialLesson).toBe(3);
    expect(engine.state.config.goalTileIndex).toBe(29);
    expect(BOARD_TILES[29].type).toBe('hazard');

    const p0 = engine.state.players[0];
    p0.roleId = 'demon_ranger';
    p0.questProgress = 0;
    p0.questCompleted = false;
    p0.hasPact = false;
    p0.isTipsy = false;
    p0.isCursedDice = false;

    // Reaching tile 15 (midway of 29) completes demon_ranger quest even on 30-tile map!
    p0.position = 13;
    engine.state.activePlayerIndex = 0;
    (engine as unknown as { rng: () => number }).rng = () => 0.5;
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBeGreaterThanOrEqual(15);
    expect(p0.questCompleted).toBe(true);

    // Stepping onto Lesson 3 goal tile 29 (which is a hazard tile!) MUST immediately enter FINALE_MINIGAME without bouncing back!
    p0.position = 27;
    p0.dayHasActedPrimary = false;
    let calls = 0;
    // First rng() rolls D20=11 (4 steps -> lands on 29); subsequent calls return 0.0 (which would bounce back on hazard if not skipped!)
    (engine as unknown as { rng: () => number }).rng = () => (calls++ === 0 ? 0.5 : 0.0);
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBe(29);
    expect(engine.state.phase).toBe('FINALE_MINIGAME');
    expect(engine.state.finale?.id).toBe('showdown');

    // restartToLobby must reset tutorialLesson & goalTileIndex back to standard 60-tile lobby!
    expect(engine.restartToLobby(hostId).ok).toBe(true);
    expect(engine.state.config.tutorialLesson).toBeNull();
    expect(engine.state.config.goalTileIndex).toBe(SUMMIT_TILE_INDEX);
  });

  it('makes AI Mage shield itself (or use Arcane Insight when shielded) instead of shielding leading opponents (P0-6)', () => {
    const engine = new GameRoomEngine('MAGEAI', '房主', 'sock_m', createSeededRng(606));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 5 });
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const mage = engine.state.players[1];
    const leader = engine.state.players[2];
    mage.isBot = true;
    mage.roleId = 'mage';
    mage.hasShield = false;
    mage.position = 2;

    leader.isBot = true;
    leader.roleId = 'assassin';
    leader.hasShield = false;
    leader.position = 20;

    // Make host also skip night manually so only AI Mage acts
    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;
    engine.state.players[0].nightSubmission = { skillAction: 'SKIP' };
    for (const p of engine.state.players.slice(2)) {
      p.nightSubmission = { skillAction: 'SKIP' };
    }

    expect(engine.tick(Date.now() + 2000)).toBe(true);
    expect(mage.hasShield).toBe(true);
    expect(leader.hasShield).toBe(false);

    // Second night: AI Mage already has shield -> chooses SECONDARY (Arcane Insight: +1 gold)
    const goldBefore = mage.gold;
    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;
    engine.state.players[0].nightSubmission = { skillAction: 'SKIP' };
    for (const p of engine.state.players.slice(2)) {
      p.nightSubmission = { skillAction: 'SKIP' };
    }

    expect(engine.tick(Date.now() + 4000)).toBe(true);
    expect(mage.gold).toBe(goldBefore + 1);
    expect(leader.hasShield).toBe(false);
  });

  it('uses opaque randomized WHY_QTE option IDs and keeps FAKE_TRUTH handCount & Tier-2 revealedCards consistent (P0-8)', () => {
    const engine = new GameRoomEngine('ANTI08', '侦探', 'sock_a8', createSeededRng(808));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    engine.startGame(hostId);

    const attacker = engine.state.players[0];
    const target = engine.state.players[1];
    engine.state.activePlayerIndex = 0;

    // 1. WHY_QTE option IDs must never contain 'trap' or 'safe'
    attacker.hand.unshift({
      uid: 'why_opaque',
      kind: 'chaos_why_trap',
      family: 'chaos',
      name: '灵魂拷问',
      description: 'qte',
      requiresTarget: true,
      isAttack: false,
    });
    expect(engine.handleAction(attacker.id, { type: 'PLAY_CARD', cardUid: 'why_opaque', targetPlayerId: target.id }).ok).toBe(true);
    const qteView = projectRoomForViewer(engine.state, target.id, false);
    expect(qteView.activeInterrupt?.kind).toBe('WHY_QTE');
    if (qteView.activeInterrupt?.kind === 'WHY_QTE') {
      expect('trapOptionId' in qteView.activeInterrupt).toBe(false);
      for (const opt of qteView.activeInterrupt.options) {
        expect(opt.id).not.toMatch(/trap|safe/i);
      }
      // Answer safely to close interrupt
      const safeOpt = qteView.activeInterrupt.options.find(
        (o) => !o.text.includes('为什么'),
      )!;
      expect(engine.handleAction(target.id, { type: 'WHY_QTE_ANSWER', optionId: safeOpt.id }).ok).toBe(true);
    }

    // 2. FAKE_TRUTH keeps public handCount unchanged and populates revealedCards at Tier 2!
    target.hasShield = false;
    target.truthDisclosures = [
      { id: 't1_seed', tier: 1, round: 1, summary: '【真心话①】种子情报' },
    ];
    target.hand.unshift({
      uid: 'deceive_tier2',
      kind: 'stratagem_deceive',
      family: 'stratagem',
      name: '瞒天过海',
      description: 'fake',
      requiresTarget: false,
      isAttack: false,
    });
    const handCountBefore = target.hand.length;

    attacker.cardsPlayedThisTurn = 0;
    attacker.hand.unshift({
      uid: 'strike_t2',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♠K',
      description: 'atk',
      requiresTarget: true,
      isAttack: true,
    });
    expect(engine.handleAction(attacker.id, { type: 'PLAY_CARD', cardUid: 'strike_t2', targetPlayerId: target.id }).ok).toBe(true);
    expect(engine.handleAction(target.id, { type: 'DEFEND_CHOICE', choice: 'FAKE_TRUTH' }).ok).toBe(true);

    const obsView = projectRoomForViewer(engine.state, attacker.id, false);
    const pubTarget = obsView.players.find((p) => p.id === target.id)!;
    // Hand count must NOT drop by 1 when using 瞒天过海!
    expect(pubTarget.handCount).toBe(handCountBefore);
    // Tier 2 fake truth must populate public revealedCards matching the bluff!
    expect(pubTarget.revealedCards.length).toBeGreaterThanOrEqual(1);
    expect(pubTarget.truthDisclosures.at(-1)?.tier).toBe(2);
    expect(pubTarget.truthDisclosures.at(-1)?.summary).toContain(pubTarget.revealedCards[0].name);
  });
});
