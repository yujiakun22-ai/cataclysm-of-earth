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

function startMatch(engine: GameRoomEngine, hostId: string): void {
  const res = engine.startGame(hostId);
  expect(res.ok).toBe(true);
  for (const p of engine.state.players) {
    if (!p.isBot && p.tabooKeyword === null) {
      expect(
        engine.handleAction(p.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: '开局禁词测' }).ok,
      ).toBe(true);
    }
  }
}

describe('GameRoomEngine & Anti-Cheat Projector (M1 + M2)', () => {
  it('runs a full 6-player match (including bribe & pact windows) to GAME_OVER without deadlock', () => {
    const engine = new GameRoomEngine('TEST01', '展博房主', 'sock_host', createSeededRng(2026));
    const hostId = engine.state.players[0].id;

    expect(engine.fillBots(hostId).ok).toBe(true);
    expect(engine.state.players).toHaveLength(6);

    const startRes = engine.startGame(hostId);
    expect(startRes.ok).toBe(true);
    expect(engine.state.phase).toBe('SETUP_DEAL');
    expect(
      engine.handleAction(hostId, { type: 'SUBMIT_TABOO_KEYWORD', keyword: '不要针对我' }).ok,
    ).toBe(true);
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
    startMatch(engine, hostId);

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

    // Anti-cheat: p1 cannot see p0's bid; decoupled flags let both players explicitly conclude via SKIP_WINDOW
    const p1ViewMid = projectRoomForViewer(engine.state, p1.id, false);
    expect(p1ViewMid.me?.myCurrentBribe?.amount).toBe(2);
    expect(p1ViewMid.me?.hasSubmittedBribe).toBe(true);
    expect(p0.hasSkippedWindow).toBe(false);
    expect(p1.hasSkippedWindow).toBe(false);

    // Explicit Skip/Done from all alive players resolves the chamber window
    for (const p of engine.state.players) {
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
    startMatch(engine, hostId);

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
    startMatch(engine, hostId);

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
    startMatch(engine, hostId);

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
    startMatch(engine, hostId);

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

    engine.state.availableDares = ['heavy_burden', 'open_hand', 'duel_showdown'];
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
    startMatch(engine, hostId);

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
    startMatch(engine, hostId);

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
    startMatch(engine, hostId);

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

    // Full-HP Demon Lord survives with 2 HP, shield broken, villain identity exposed, and Elder Thunder enters 1-night cooldown
    expect(demon.hasShield).toBe(false);
    expect(demon.hp).toBe(5 - ELDER_THUNDER_DAMAGE);
    expect(demon.isAlive).toBe(true);
    expect(demon.roleExposedPublicly).toBe(true);
    expect(elder.elderThunderCooldown).toBe(1);
    expect(projectRoomForViewer(engine.state, elder.id, false).me?.elderThunderCooldown).toBe(1);

    // Immediate next night: Thunder Kill MUST be rejected while on 1-night cooldown!
    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;
    expect(
      engine.handleAction(elder.id, {
        type: 'NIGHT_SKILL',
        skillAction: 'SECONDARY',
        targetPlayerId: demon.id,
      }).ok,
    ).toBe(false);

    // Elder uses SKIP/PRIMARY on the cooldown night -> cooldown clears back to 0!
    for (const p of [elder, demon, p2, p3]) {
      expect(engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' }).ok).toBe(true);
    }
    expect(elder.elderThunderCooldown).toBe(0);

    // Next night after cooldown clears: second Thunder Kill finishes off the 2-HP Demon Lord!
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
    startMatch(l1, l1Host);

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
    startMatch(std, stdHost);

    const finishDayRound = (eng: GameRoomEngine) => {
      const startRound = eng.state.round;
      for (let i = 0; i < eng.state.players.length && eng.state.phase === 'DAY_TURN_MAIN' && eng.state.round === startRound; i++) {
        const cur = eng.state.players[eng.state.activePlayerIndex];
        eng.handleAction(cur.id, { type: 'END_DAY_TURN' });
      }
    };

    expect(std.state.round).toBe(1);
    expect(std.state.timeOfDay).toBe('DAY');
    finishDayRound(std);
    // End of R1 skips chamber -> directly R2 DAY (and daytime starter rotated to seat 1!)
    expect(std.state.round).toBe(2);
    expect(std.state.phase).toBe('DAY_TURN_MAIN');
    expect(std.state.timeOfDay).toBe('DAY');
    expect(std.state.activePlayerIndex).toBe(1);

    finishDayRound(std);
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
    startMatch(engine, host.id);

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
    startMatch(engine, host.id);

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
    startMatch(engine, host.id);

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
    startMatch(std, hostId);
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
    startMatch(capped, capHostId);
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
    startMatch(engine, hostId);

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
    startMatch(engine, hostId);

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
    startMatch(engine, hostId);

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
    startMatch(engine, hostId);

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
    const attackerQteView = projectRoomForViewer(engine.state, attacker.id, false);
    expect(qteView.activeInterrupt?.kind).toBe('WHY_QTE');
    expect(attackerQteView.activeInterrupt?.kind).toBe('WHY_QTE');
    if (attackerQteView.activeInterrupt?.kind === 'WHY_QTE') {
      // Anti-cheat: non-target viewers must NEVER receive target's QTE options containing their secret keyword!
      expect(attackerQteView.activeInterrupt.options).toEqual([]);
    }
    if (qteView.activeInterrupt?.kind === 'WHY_QTE') {
      expect('trapOptionId' in qteView.activeInterrupt).toBe(false);
      expect(qteView.activeInterrupt.options).toHaveLength(3);
      for (const opt of qteView.activeInterrupt.options) {
        expect(opt.id).not.toMatch(/trap|safe/i);
      }
      // Exactly 1 option embeds target's own taboo keyword
      expect(
        qteView.activeInterrupt.options.filter((o) => o.text.includes(target.tabooKeyword!)),
      ).toHaveLength(1);
      // Answer safely to close interrupt
      const safeOpt = qteView.activeInterrupt.options.find(
        (o) => !o.text.includes(target.tabooKeyword!),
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

  // =========================================================================
  // Phase 2 (P1) Comprehensive Regression Tests
  // =========================================================================

  it('rotates daytime first-player seat across alive players and enforces optional soft turn timeouts (Phase 2 III.1)', () => {
    const engine = new GameRoomEngine('ROT001', '房主', 'sock_rot', createSeededRng(2001));
    const hostId = engine.state.players[0].id;
    expect(engine.updateConfig(hostId, { maxPlayers: 4, turnTimeoutSec: 45, progressivePacing: false }).ok).toBe(true);
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    const p0 = engine.state.players[0];
    const p1 = engine.state.players[1];
    const p2 = engine.state.players[2];
    expect(engine.state.activePlayerIndex).toBe(0);
    expect(projectRoomForViewer(engine.state, hostId, false).dayFirstPlayerId).toBe(p0.id);
    expect(projectRoomForViewer(engine.state, hostId, false).phaseTimeoutSec).toBe(45);
    expect(engine.state.phaseDeadlineMs).not.toBeNull();

    // Soft timeout on DAY_TURN_MAIN auto-draws 2 cards & advances turn for connected human!
    const handBefore = p0.hand.length;
    const expiry = (engine.state.phaseDeadlineMs ?? Date.now()) + 100;
    expect(engine.tick(expiry)).toBe(true);
    expect(p0.hand.length).toBe(Math.min(6, handBefore + 2));
    expect(engine.state.activePlayerIndex).toBe(1);

    // Finish Round 1 (force next rounds to DAY and eliminate seat 2 to verify skipping dead seats)
    engine.state.preRolledNextTimeOfDay = 'DAY';
    while (engine.state.phase === 'DAY_TURN_MAIN' && engine.state.round === 1) {
      const cur = engine.state.players[engine.state.activePlayerIndex];
      engine.handleAction(cur.id, { type: 'END_DAY_TURN' });
    }
    expect(engine.state.round).toBe(2);
    expect(engine.state.activePlayerIndex).toBe(1); // Rotated from 0 -> 1!
    expect(projectRoomForViewer(engine.state, hostId, false).dayFirstPlayerId).toBe(p1.id);

    // Eliminate seat 2, finish Round 2 + Chamber -> Round 3 should skip dead seat 2 and start at seat 3!
    p2.isAlive = false;
    p2.isGhost = true;
    engine.state.preRolledNextTimeOfDay = 'DAY';
    while (engine.state.phase === 'DAY_TURN_MAIN' && engine.state.round === 2) {
      const cur = engine.state.players[engine.state.activePlayerIndex];
      engine.handleAction(cur.id, { type: 'END_DAY_TURN' });
    }
    // Bribe & Pact window opens at end of Round 2 -> verify soft timeout auto-closes chamber!
    expect(engine.state.phase).toBe('BRIBE_AND_PACT_WINDOW');
    expect(engine.state.phaseDeadlineMs).not.toBeNull();
    expect(engine.tick((engine.state.phaseDeadlineMs ?? Date.now()) + 100)).toBe(true);
    expect(engine.state.round).toBe(3);
    expect(engine.state.phase).toBe('DAY_TURN_MAIN');
    expect(engine.state.activePlayerIndex).toBe(3);

    // Night timeout auto-skips connected human; FORCE_NIGHT clears pendingTileChoice and computes deadline automatically
    engine.state.config.enableSandbox = true;
    engine.state.pendingTileChoice = {
      playerId: p0.id,
      playerName: p0.name,
      tileIndex: 3,
      stepNumber: 4,
      tileType: 'rent',
      cost: 2,
      buyLabel: 'buy',
      buyDescription: 'buy',
      skipLabel: 'skip',
      skipDescription: 'skip',
    };
    engine.handleAction(hostId, { type: 'SANDBOX_CMD', cmd: 'FORCE_NIGHT' });
    expect(engine.state.pendingTileChoice).toBeNull();
    expect(engine.state.phaseDeadlineMs).not.toBeNull();
    expect(engine.tick(engine.state.phaseDeadlineMs! + 100)).toBe(true);
    expect(engine.state.phase).not.toBe('NIGHT_ACTION');
  });

  it('distinguishes walking/stealth (wall-blocked, triggers rift) vs teleport/swap (bypasses walls) and updates quests (Phase 2 III.1 & III.2)', () => {
    const engine = new GameRoomEngine('MOV001', '妖侠', 'sock_mv', createSeededRng(2002));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    const [ranger, target, p2, p3] = engine.state.players;
    ranger.roleId = 'demon_ranger';
    target.roleId = 'mage';
    ranger.position = 4;
    // Place maze wall on tile 5 -> walking/stealth from 4 by +2 MUST stop at tile 5!
    engine.state.tiles[5].hasMazeWall = true;

    // 1. Stealth (PRIMARY) moves +2 max and is blocked by maze wall at tile 5
    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;
    expect(engine.handleAction(ranger.id, { type: 'NIGHT_SKILL', skillAction: 'PRIMARY' }).ok).toBe(true);
    for (const p of [target, p2, p3]) {
      engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' });
    }
    expect(ranger.position).toBe(5);
    expect(engine.state.tiles[5].hasMazeWall).toBe(false);
    // Shared 1-night cooldown activates!
    expect(ranger.rangerNightSkillCooldown).toBe(1);
    expect(projectRoomForViewer(engine.state, ranger.id, false).me?.rangerNightSkillCooldown).toBe(1);

    // Next night: BOTH PRIMARY and SECONDARY must be rejected while on cooldown!
    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;
    expect(engine.handleAction(ranger.id, { type: 'NIGHT_SKILL', skillAction: 'PRIMARY' }).ok).toBe(false);
    expect(
      engine.handleAction(ranger.id, { type: 'NIGHT_SKILL', skillAction: 'SECONDARY', targetPlayerId: target.id }).ok,
    ).toBe(false);
    // Skipping 1 night clears cooldown
    for (const p of engine.state.players) {
      expect(engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' }).ok).toBe(true);
    }
    expect(ranger.rangerNightSkillCooldown).toBe(0);

    // 2. Teleport/swap (SECONDARY 疾风换位) bypasses maze walls AND updates secret mission threshold!
    ranger.position = 5;
    target.position = 32; // >= midway (30)
    engine.state.tiles[10].hasMazeWall = true; // wall between 5 and 32
    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;
    expect(
      engine.handleAction(ranger.id, { type: 'NIGHT_SKILL', skillAction: 'SECONDARY', targetPlayerId: target.id }).ok,
    ).toBe(true);
    for (const p of [target, p2, p3]) {
      engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' });
    }
    expect(ranger.position).toBe(32);
    expect(target.position).toBe(5);
    expect(engine.state.tiles[10].hasMazeWall).toBe(true); // bypassed!
    expect(ranger.questCompleted).toBe(true); // updated secret mission!
    expect(ranger.rangerNightSkillCooldown).toBe(1); // shared cooldown triggered!

    // 3. Movement card (chaos_treasure +2) is walking and stops on maze wall
    engine.state.phase = 'DAY_TURN_MAIN';
    engine.state.activePlayerIndex = 0;
    ranger.position = 12;
    ranger.cardsPlayedThisTurn = 0;
    engine.state.tiles[13].hasMazeWall = true;
    ranger.hand.unshift({
      uid: 'treasure_wall_test',
      kind: 'chaos_treasure',
      family: 'chaos',
      name: '圣衣宝箱',
      description: '+2',
      requiresTarget: false,
      isAttack: false,
    });
    expect(engine.handleAction(ranger.id, { type: 'PLAY_CARD', cardUid: 'treasure_wall_test' }).ok).toBe(true);
    expect(ranger.position).toBe(13); // blocked at 13 instead of jumping to 14!
    expect(engine.state.tiles[13].hasMazeWall).toBe(false);
  });

  it('enforces neutral Thief vs Elder Thunder, Demon Lord self-rift immunity & trigger-only quest, and Assassin backlash guard (Phase 2 III.2)', () => {
    const engine = new GameRoomEngine('ROLE2P', '测试', 'sock_r2', createSeededRng(2003));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 8 });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    // 8-player roleComposition exposes assassin x2
    const comp = projectRoomForViewer(engine.state, hostId, false).roleComposition;
    expect(comp.find((c) => c.roleId === 'assassin')?.count).toBe(2);

    const [elder, thief, demon, assassin, ...rest] = engine.state.players;
    elder.roleId = 'immortal_elder';
    thief.roleId = 'thief';
    demon.roleId = 'demon_lord';
    assassin.roleId = 'assassin';
    demon.questProgress = 0;
    demon.questCompleted = false;

    // 1. Demon Lord rift target tile restricted to 1..goalTileIndex-1
    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;
    expect(
      engine.handleAction(demon.id, { type: 'NIGHT_SKILL', skillAction: 'PRIMARY', targetTileIndex: 0 }).ok,
    ).toBe(false);
    expect(
      engine.handleAction(demon.id, {
        type: 'NIGHT_SKILL',
        skillAction: 'PRIMARY',
        targetTileIndex: engine.state.config.goalTileIndex,
      }).ok,
    ).toBe(false);

    // Place valid dark rift at tile 7 (so rolling 4 steps from tile 6 lands on tile 10 'draw', isolating +1 rift gold!)
    const elderHandCountBefore = elder.hand.length;
    expect(
      engine.handleAction(demon.id, { type: 'NIGHT_SKILL', skillAction: 'PRIMARY', targetTileIndex: 7 }).ok,
    ).toBe(true);
    expect(
      engine.handleAction(elder.id, { type: 'NIGHT_SKILL', skillAction: 'SECONDARY', targetPlayerId: thief.id }).ok,
    ).toBe(true);
    for (const p of [thief, assassin, ...rest]) {
      engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' });
    }

    // Thief is neutral: Elder is NOT punished (keeps hand + gets night +2 cards, NOT tipsy), Thief unharmed & inspected!
    expect(elder.hand.length).toBe(elderHandCountBefore + 2);
    expect(elder.isTipsy).toBe(false);
    expect(elder.inspectedRoles[thief.id]).toBe('thief');
    expect(thief.hp).toBe(5);

    // Demon Lord placing rift MUST NOT increment questProgress!
    expect(engine.state.tiles[7].hasDarkRift).toBe(true);
    expect(engine.state.tiles[7].darkRiftOwnerId).toBe(demon.id);
    expect(demon.questProgress).toBe(0);
    // Anti-cheat: Demon sees own darkRiftOwnerId, other players do NOT!
    expect(projectRoomForViewer(engine.state, demon.id, false).tiles[7].darkRiftOwnerId).toBe(demon.id);
    expect(projectRoomForViewer(engine.state, elder.id, false).tiles[7].darkRiftOwnerId).toBeUndefined();

    // Demon Lord walking across OWN dark rift: immune, gains +1 gold, rift remains active!
    engine.state.phase = 'DAY_TURN_MAIN';
    engine.state.timeOfDay = 'DAY';
    engine.state.activePlayerIndex = engine.state.players.indexOf(demon);
    demon.position = 6;
    demon.dayHasActedPrimary = false;
    demon.isTipsy = false;
    demon.isCursedDice = false;
    const demonGoldBefore = demon.gold;
    const demonHpBefore = demon.hp;
    (engine as unknown as { rng: () => number }).rng = () => 0.5; // D20=11 -> 4 steps: 6 -> 10 (draw tile, 0 gold) across rift at 7!
    expect(engine.handleAction(demon.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(demon.hp).toBe(demonHpBefore);
    expect(demon.gold).toBe(demonGoldBefore + 1);
    expect(demon.position).toBe(10);
    expect(engine.state.tiles[7].hasDarkRift).toBe(true); // still active for opponents!
    expect(demon.questProgress).toBe(0); // own passage doesn't count!

    // Another player (thief) steps on tile 7 -> takes 1 dmg, consumes rift, increments Demon Lord quest!
    engine.state.activePlayerIndex = engine.state.players.indexOf(thief);
    thief.position = 6;
    thief.dayHasActedPrimary = false;
    thief.isTipsy = false;
    thief.isCursedDice = false;
    expect(engine.handleAction(thief.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(thief.position).toBe(7);
    expect(thief.hp).toBe(4);
    expect(engine.state.tiles[7].hasDarkRift).toBe(false);
    expect(demon.questProgress).toBe(1);

    // 2. Assassin backlash kill (pact_reflect) MUST NOT falsely expose Assassin!
    engine.state.timeOfDay = 'DAY';
    engine.state.phase = 'DAY_TURN_MAIN';
    engine.state.activePlayerIndex = engine.state.players.indexOf(thief);
    thief.hp = 2;
    thief.hasPactRevive = false;
    assassin.hasPactReflect = true;
    assassin.roleExposedPublicly = false;
    thief.cardsPlayedThisTurn = 0;
    thief.hand.unshift({
      uid: 'atk_into_reflect',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♠K',
      description: 'atk',
      requiresTarget: true,
      isAttack: true,
    });
    expect(
      engine.handleAction(thief.id, { type: 'PLAY_CARD', cardUid: 'atk_into_reflect', targetPlayerId: assassin.id }).ok,
    ).toBe(true);
    expect(thief.isAlive).toBe(false);
    expect(assassin.roleExposedPublicly).toBe(false); // backlash MUST NOT expose Assassin!
  });

  it('fixes Truth inflation, optional rent/shop TILE_CHOICE, dead landlord rent, dares, Thief bribe tie-break, Pact revive, decoupled chamber, and hand overflow (Phase 2 III.3)', () => {
    const engine = new GameRoomEngine('ECO001', '经济学家', 'sock_ec', createSeededRng(2004));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    const [p0, p1, p2, p3] = engine.state.players;
    p0.roleId = 'mage';
    p1.roleId = 'thief';

    // 1. Truth defense anti-inflation: Tier 4 already reached -> 0 gold!
    p1.hasShield = false;
    p1.gold = 3;
    p1.truthDisclosures = [
      { id: 'd1', tier: 1, round: 1, summary: 't1' },
      { id: 'd2', tier: 2, round: 1, summary: 't2' },
      { id: 'd3', tier: 3, round: 1, summary: 't3' },
      { id: 'd4', tier: 4, round: 1, summary: 't4' },
    ];
    p0.hand.unshift({
      uid: 'stk_inf',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♥10',
      description: 'atk',
      requiresTarget: true,
      isAttack: true,
    });
    engine.state.activePlayerIndex = 0;
    expect(engine.handleAction(p0.id, { type: 'PLAY_CARD', cardUid: 'stk_inf', targetPlayerId: p1.id }).ok).toBe(true);
    const intrView = projectRoomForViewer(engine.state, p1.id, false).activeInterrupt;
    expect(intrView?.kind === 'DEFEND_CHOICE' && intrView.truthGoldReward).toBe(0);
    expect(engine.handleAction(p1.id, { type: 'DEFEND_CHOICE', choice: 'TRUTH' }).ok).toBe(true);
    expect(p1.gold).toBe(3); // 0 gold granted!

    // Also 0 gold if identity is already publicly exposed even at tier 0!
    p2.hasShield = false;
    p2.gold = 2;
    p2.truthDisclosures = [];
    p2.roleExposedPublicly = true;
    p0.cardsPlayedThisTurn = 0;
    p0.hand.unshift({
      uid: 'stk_exp',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♠10',
      description: 'atk',
      requiresTarget: true,
      isAttack: true,
    });
    expect(engine.handleAction(p0.id, { type: 'PLAY_CARD', cardUid: 'stk_exp', targetPlayerId: p2.id }).ok).toBe(true);
    expect(engine.handleAction(p2.id, { type: 'DEFEND_CHOICE', choice: 'TRUTH' }).ok).toBe(true);
    expect(p2.gold).toBe(2); // 0 gold granted!

    // 2. Optional TILE_CHOICE on rent & shop + dead landlord pays no rent
    const rentTile = BOARD_TILES.find((t) => t.type === 'rent')!;
    const shopTile = BOARD_TILES.find((t) => t.type === 'shop')!;
    p0.gold = 5;
    p0.position = rentTile.index - 2;
    p0.dayHasActedPrimary = false;
    (engine as unknown as { rng: () => number }).rng = () => 0.1; // D20=3 -> 2 steps onto rentTile!
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBe(rentTile.index);
    expect(p0.gold).toBe(5); // NOT auto-charged!
    expect(engine.state.tiles[rentTile.index].ownerPlayerId).toBeNull();
    expect(projectRoomForViewer(engine.state, p0.id, false).pendingTileChoice?.tileType).toBe('rent');
    // Skip buying rent tile
    expect(engine.handleAction(p0.id, { type: 'TILE_CHOICE', choice: 'skip' }).ok).toBe(true);
    expect(p0.gold).toBe(5);
    expect(engine.state.tiles[rentTile.index].ownerPlayerId).toBeNull();
    expect(engine.state.pendingTileChoice).toBeNull();

    // Shop tile: optional buy shield vs skip (draw 1 stratagem)
    p0.hasShield = false;
    p0.position = shopTile.index - 2;
    p0.dayHasActedPrimary = false;
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBe(shopTile.index);
    expect(engine.state.pendingTileChoice?.tileType).toBe('shop');
    expect(engine.handleAction(p0.id, { type: 'TILE_CHOICE', choice: 'buy' }).ok).toBe(true);
    expect(p0.hasShield).toBe(true);
    expect(p0.gold).toBe(3);

    // Dead landlord does NOT collect rent!
    engine.state.tiles[rentTile.index].ownerPlayerId = p3.id;
    p3.isAlive = false;
    p3.gold = 2;
    p0.position = rentTile.index - 2;
    p0.dayHasActedPrimary = false;
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.gold).toBe(3); // unchanged!
    expect(p3.gold).toBe(2); // dead landlord gained 0!
    p3.isAlive = true;

    // 3. Dares: validate availableDares, max 1/turn, shield halves impact, duel_showdown ties favor initiator & no +2 gold to target!
    engine.state.availableDares = ['heavy_burden', 'duel_showdown', 'open_hand'];
    p0.gold = 12;
    p0.daredThisTurn = false;
    // Unavailable dare rejected
    expect(
      engine.handleAction(p0.id, { type: 'TRIGGER_GOLD_DARE', targetPlayerId: p1.id, dareId: 'vow_of_silence' }).ok,
    ).toBe(false);
    // Shield breaks & halves heavy_burden (-1 tile instead of -2 + cursed dice)
    p1.hasShield = true;
    p1.position = 10;
    p1.isCursedDice = false;
    expect(
      engine.handleAction(p0.id, { type: 'TRIGGER_GOLD_DARE', targetPlayerId: p1.id, dareId: 'heavy_burden' }).ok,
    ).toBe(true);
    expect(p1.hasShield).toBe(false);
    expect(p1.position).toBe(9); // halved from 2 to 1!
    expect(p1.isCursedDice).toBe(false); // shielded from curse!
    // 2nd dare same turn rejected!
    expect(
      engine.handleAction(p0.id, { type: 'TRIGGER_GOLD_DARE', targetPlayerId: p1.id, dareId: 'open_hand' }).ok,
    ).toBe(false);

    // duel_showdown: target wins -> NO +2 gold payout; tie -> initiator wins!
    // Note: addLog consumes 1 rng() call before pScore & tScore rolls
    p0.daredThisTurn = false;
    p1.hasShield = false;
    p1.gold = 4;
    p1.position = 10;
    const duelSeq = [0.5, 0.05, 0.95]; // [addLog, pScore=1, tScore=13 (target wins)]
    let duelCall = 0;
    (engine as unknown as { rng: () => number }).rng = () => duelSeq[duelCall++] ?? 0.5;
    expect(
      engine.handleAction(p0.id, { type: 'TRIGGER_GOLD_DARE', targetPlayerId: p1.id, dareId: 'duel_showdown' }).ok,
    ).toBe(true);
    expect(p1.gold).toBe(4); // NO +2 gold!
    expect(p1.position).toBe(10); // dodged cleanly!

    p0.daredThisTurn = false;
    p0.gold = 10;
    (engine as unknown as { rng: () => number }).rng = () => 0.5; // tie: pScore=7, tScore=7 -> favors initiator!
    const hpBeforeTie = p1.hp;
    expect(
      engine.handleAction(p0.id, { type: 'TRIGGER_GOLD_DARE', targetPlayerId: p1.id, dareId: 'duel_showdown' }).ok,
    ).toBe(true);
    expect(p1.position).toBe(7);
    expect(p1.hp).toBe(hpBeforeTie - 1);

    // 4. Immortal pact revive locks HP at 1 + grants shield (instead of healing 1 -> 2 HP)
    p2.hp = 1;
    p2.hasPactRevive = true;
    p2.hasShield = false;
    p0.daredThisTurn = false;
    p0.gold = 10;
    expect(
      engine.handleAction(p0.id, { type: 'TRIGGER_GOLD_DARE', targetPlayerId: p2.id, dareId: 'open_hand' }).ok,
    ).toBe(true);
    expect(p2.isAlive).toBe(true);
    expect(p2.hp).toBe(1); // locked at 1, NOT healed to 2!
    expect(p2.hasShield).toBe(true); // shield granted!
    expect(p2.hasPactRevive).toBe(false);

    // 5. Decoupled Bribe & Pact window + Thief effectiveCost refund + random tie-breaking
    engine.state.phase = 'BRIBE_AND_PACT_WINDOW';
    p0.gold = 6;
    p0.hasPact = false;
    p0.hasVisitedAltar = true;
    p0.hasSubmittedBribe = false;
    p0.hasSubmittedPact = false;
    p0.hasSkippedWindow = false;
    p1.gold = 6;
    p1.roleId = 'thief';
    p1.hasSubmittedBribe = false;
    p1.hasSubmittedPact = false;
    p1.hasSkippedWindow = false;
    p2.hasSkippedWindow = true;
    p3.hasSkippedWindow = true;
    engine.state.bribeBids = {};

    // p1 (bot/first bidder, thief) bids 2 (effectiveCost=1); p0 (human, second bidder) ALSO bids 2!
    expect(engine.handleAction(p1.id, { type: 'BRIBE_BID', amount: 2, demand: 'RIG_DRAW' }).ok).toBe(true);
    expect(engine.handleAction(p0.id, { type: 'BRIBE_BID', amount: 2, demand: 'RIG_DRAW' }).ok).toBe(true);
    // p0 can ALSO open and sign Pact in the SAME window!
    expect(engine.handleAction(p0.id, { type: 'OPEN_PACT_ALTAR' }).ok).toBe(true);
    const choices = p0.pendingPactChoices!;
    expect(engine.handleAction(p0.id, { type: 'SIGN_PACT_PICK', chosenAttacks: [choices[0], choices[1]] }).ok).toBe(true);
    expect(p0.hasSubmittedBribe).toBe(true);
    expect(p0.hasSubmittedPact).toBe(true);
    expect(p0.hasSkippedWindow).toBe(false); // still waiting on explicit SKIP_WINDOW!

    // With rng() = 0.99, tie-breaker picks index 1 (p0, the second bidder!) over p1 (first bidder)!
    (engine as unknown as { rng: () => number }).rng = () => 0.99;
    expect(engine.handleAction(p1.id, { type: 'SKIP_WINDOW' }).ok).toBe(true);
    expect(engine.handleAction(p0.id, { type: 'SKIP_WINDOW' }).ok).toBe(true);
    expect(p0.hasRiggedDraw).toBe(true);
    expect(p0.gold).toBe(4); // won bid of 2
    // Thief p1 bid 2 -> effectiveCost 1 -> refund floor(1/2) = 0 -> netCost 1 (NOT 0!)
    expect(p1.gold).toBe(5);

    // 6. Hand overflow protection: temporary overflow mid-turn + DISCARD_HAND_CARD + oldest-first trim
    engine.state.phase = 'DAY_TURN_MAIN';
    engine.state.activePlayerIndex = 0;
    p0.hand = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
      uid: `card_${n}`,
      kind: 'chaos_treasure' as const,
      family: 'chaos' as const,
      name: `测试牌${n}`,
      description: 'desc',
      requiresTarget: false,
      isAttack: false,
    }));
    const overflowView = projectRoomForViewer(engine.state, p0.id, false);
    expect(overflowView.me?.maxHandSize).toBe(6);
    expect(overflowView.me?.excessHandCount).toBe(2);
    // Player explicitly discards card_2 (1 of 2 excess)
    expect(engine.handleAction(p0.id, { type: 'DISCARD_HAND_CARD', cardUids: ['card_2'] }).ok).toBe(true);
    expect(p0.hand).toHaveLength(7);
    expect(p0.hand.some((c) => c.uid === 'card_2')).toBe(false);
    // Ending turn auto-trims remaining 1 excess from FRONT (card_1), protecting newest reward card_8 at tail!
    p0.dayHasActedPrimary = true;
    expect(engine.handleAction(p0.id, { type: 'END_DAY_TURN' }).ok).toBe(true);
    expect(p0.hand).toHaveLength(6);
    expect(p0.hand.some((c) => c.uid === 'card_1')).toBe(false);
    expect(p0.hand.some((c) => c.uid === 'card_8')).toBe(true);
  });

  it('enforces pure light ghost wisp pranks, no-overwrite guard, finale human-ghost >=8s window, sandbox jump/role, and FINALE_ACTION pass-through (Phase 2 III.4 & IV.1)', () => {
    const engine = new GameRoomEngine('GHST01', '房主', 'sock_gh', createSeededRng(2005));
    const host = engine.state.players[0];
    engine.updateConfig(host.id, { maxPlayers: 4, enableSandbox: true, botSpeed: 'fast' });
    engine.fillBots(host.id);
    startMatch(engine, host.id);

    const [p0, p1, p2, p3] = engine.state.players;

    // 1. Ghost wisp forbids overwriting another ghost's wisp tile
    p2.isAlive = false;
    p2.isGhost = true;
    p3.isAlive = false;
    p3.isGhost = true;
    expect(engine.handleAction(p2.id, { type: 'GHOST_PLACE_PRANK', targetTileIndex: 5 }).ok).toBe(true);
    expect(engine.handleAction(p3.id, { type: 'GHOST_PLACE_PRANK', targetTileIndex: 5 }).ok).toBe(false);

    // Ghost wisp NEVER gifts a free card (check all 4 RNG outcomes: -1 tile, -1 gold, -2 dice, 1-round chat mute)
    const handBeforeWisp = p0.hand.length;
    p0.position = 4;
    p0.dayHasActedPrimary = false;
    p0.isTipsy = false;
    p0.isCursedDice = false;
    let calls = 0;
    // Call 0: D20 roll 0.1 -> roll 3 -> 2 steps; Call 1: prank roll 0.8 -> outcome 3 (1-round chat mute!)
    (engine as unknown as { rng: () => number }).rng = () => (calls++ === 0 ? 0.1 : 0.8);
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.hand.length).toBe(handBeforeWisp); // NO free draw!
    expect(p0.chatMutedUntilRound).toBeGreaterThanOrEqual(engine.state.round);
    expect(engine.handleChat(p0.id, '你好世界').ok).toBe(false); // muted!
    expect(engine.handleChat(p0.id, '👻😂').ok).toBe(true); // emoji allowed!

    // 2. Sandbox debug commands: SANDBOX_JUMP_TILE & SANDBOX_SWITCH_ROLE
    expect(engine.handleAction(p0.id, { type: 'SANDBOX_JUMP_TILE', tileIndex: 25 }).ok).toBe(true);
    expect(p0.position).toBe(25);
    expect(engine.handleAction(p0.id, { type: 'SANDBOX_SWITCH_ROLE', roleId: 'kunlun_slave' }).ok).toBe(true);
    expect(p0.roleId).toBe('kunlun_slave');
    expect(p0.kunlunEnergy).toBeGreaterThanOrEqual(1);
    // Reject out-of-range jump & non-sandbox jump
    engine.state.config.goalTileIndex = 29;
    expect(engine.handleAction(p0.id, { type: 'SANDBOX_JUMP_TILE', tileIndex: 30 }).ok).toBe(false);
    engine.state.config.enableSandbox = false;
    expect(engine.handleAction(p0.id, { type: 'SANDBOX_JUMP_TILE', tileIndex: 10 }).ok).toBe(false);
    expect(engine.handleAction(p0.id, { type: 'SANDBOX_SWITCH_ROLE', roleId: 'mage' }).ok).toBe(false);

    // 3. Human ghost entering FINALE_MINIGAME slows fast AI -> normal and enforces >=8s reaction window!
    p2.isAlive = true;
    p2.isGhost = false;
    p3.isAlive = true;
    p3.isGhost = false;
    p0.isAlive = false; // Human host is dead -> guaranteed ghost in finale!
    p0.isGhost = true;
    engine.state.config.botSpeed = 'fast';
    engine.state.config.preferredFinale = 'uno_bomb';
    expect(engine.triggerChuangjieFinale(p1.id, '测试真人幽灵终局窗口')).toBe(true);
    expect(engine.state.phase).toBe('FINALE_MINIGAME');
    expect(engine.state.config.botSpeed).toBe('normal'); // auto-slowed from fast!
    expect(engine.state.finaleGhostWindowUntilMs).not.toBeNull();
    const graceEnd = engine.state.finaleGhostWindowUntilMs!;
    expect(graceEnd - Date.now()).toBeGreaterThanOrEqual(7000);
    // During grace window (while human ghost holds cards), AI ticks hold back!
    expect(engine.tick(graceEnd - 3000)).toBe(false);
    // Once grace window elapses, AI ticks resume cleanly!
    expect(engine.tick(graceEnd + 2000)).toBe(true);

    // 4. Verify FINALE_ACTION passes through Wave 2 fields verbatim to finale.handleAction
    const received: unknown[] = [];
    const origHandle = engine.state.finale!.handleAction.bind(engine.state.finale!);
    engine.state.finale!.handleAction = (pid, input) => {
      received.push({ pid, input });
      return origHandle(pid, input);
    };
    engine.handleAction(p1.id, {
      type: 'FINALE_ACTION',
      action: 'UNO_GOLD_DEFUSE',
      chosenColor: 'blue',
      targetPlayerId: p2.id,
      bottleId: 3,
    });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      pid: p1.id,
      input: {
        action: 'UNO_GOLD_DEFUSE',
        chosenColor: 'blue',
        targetPlayerId: p2.id,
        bottleId: 3,
      },
    });
  });

  it('guards dead-player hand draws on Kunlun lethal Dark Rift sprint and mid-turn death with open shop TILE_CHOICE', () => {
    const engine = new GameRoomEngine('EDGE01', '昆仑', 'sock_ed', createSeededRng(2006));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    const [p0, p1] = engine.state.players;
    // 1. Kunlun BOOST_SELF hitting a lethal Dark Rift must NOT draw a card and MUST advance the day turn!
    p0.roleId = 'kunlun_slave';
    p0.kunlunEnergy = 3;
    p0.hp = 1;
    p0.hasPactRevive = false;
    p0.position = 4;
    const handBeforeKunlun = p0.hand.length;
    engine.state.tiles[6].hasDarkRift = true;
    engine.state.tiles[6].darkRiftOwnerId = p1.id;
    engine.state.activePlayerIndex = 0;

    expect(engine.handleAction(p0.id, { type: 'KUNLUN_CASH_POWER', mode: 'BOOST_SELF' }).ok).toBe(true);
    expect(p0.isAlive).toBe(false);
    expect(p0.position).toBe(6);
    expect(p0.hand.length).toBe(handBeforeKunlun); // dead player must NOT draw!
    expect(engine.state.activePlayerIndex).not.toBe(0); // turn advanced!

    // 2. Dead active player with an open shop TILE_CHOICE must clear prompt without drawing a card on advanceDayTurn!
    engine.state.phase = 'DAY_TURN_MAIN';
    engine.state.activePlayerIndex = 1;
    p1.isAlive = false;
    p1.isGhost = true;
    const p1HandBefore = p1.hand.length;
    engine.state.pendingTileChoice = {
      playerId: p1.id,
      playerName: p1.name,
      tileIndex: 9,
      stepNumber: 10,
      tileType: 'shop',
      cost: 2,
      buyLabel: 'buy',
      buyDescription: 'buy',
      skipLabel: 'skip',
      skipDescription: 'skip',
    };
    expect(engine.tick(Date.now() + 5000)).toBe(true);
    expect(engine.state.pendingTileChoice).toBeNull();
    expect(p1.hand.length).toBe(p1HandBefore); // dead player did NOT get shop skip draw!
  });

  // =========================================================================
  // Phase 3 (P2) Core Mechanics, Dead-Code Cleanup & Endgame Awards Tests
  // =========================================================================

  it('removes 4-race zombie fields and activates maze_slot landing rewards & durability-2 reinforced walls (Phase 3)', () => {
    const engine = new GameRoomEngine('P3MAZE', '建筑师', 'sock_p3m', createSeededRng(3001));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    const [p0, p1, p2] = engine.state.players;
    // 1. No raceId in server state or client view
    const initView = projectRoomForViewer(engine.state, hostId, false);
    expect('raceId' in p0).toBe(false);
    expect('usedDemonMazeImmunity' in p0).toBe(false);
    expect(initView.me && 'raceId' in initView.me).toBe(false);

    // 2. Landing on empty maze_slot grants free barricade card when hand < 6, or +1 gold when hand >= 6
    const mazeSlotTile = BOARD_TILES.find((t) => t.type === 'maze_slot' && t.index >= 4)!;
    engine.state.activePlayerIndex = 0;
    p0.position = mazeSlotTile.index - 2;
    p0.hand = p0.hand.slice(0, 2);
    p0.dayHasActedPrimary = false;
    (engine as unknown as { rng: () => number }).rng = () => 0.1; // D20=3 -> +2 steps onto mazeSlotTile
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBe(mazeSlotTile.index);
    expect(p0.hand).toHaveLength(3);
    expect(p0.hand[p0.hand.length - 1].kind).toBe('chaos_maze');

    // Hand full (>= 6) on empty maze_slot -> +1 gold fallback!
    p0.hand = Array.from({ length: 6 }, (_, i) => ({
      uid: `full_${i}`,
      kind: 'chaos_treasure' as const,
      family: 'chaos' as const,
      name: `满手牌${i}`,
      description: 'd',
      requiresTarget: false,
      isAttack: false,
    }));
    const goldBeforeFullSlot = p0.gold;
    p0.position = mazeSlotTile.index - 2;
    p0.dayHasActedPrimary = false;
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBe(mazeSlotTile.index);
    expect(p0.hand).toHaveLength(6);
    expect(p0.gold).toBe(goldBeforeFullSlot + 1);
    expect(p0.totalGoldEarned).toBeGreaterThanOrEqual(1);

    // 3. Placing chaos_maze onto a maze_slot reinforces it to durability 2 (+ projected in ClientView)
    p1.position = mazeSlotTile.index - 2; // leading opponent -> wall drops at p1.position + 2 === mazeSlotTile.index!
    p2.position = 0;
    p0.position = 0;
    p0.cardsPlayedThisTurn = 0;
    p0.hand[0] = {
      uid: 'p3_maze_card',
      kind: 'chaos_maze',
      family: 'chaos',
      name: '乐高迷宫卡',
      description: 'wall',
      requiresTarget: false,
      isAttack: false,
    };
    expect(engine.handleAction(p0.id, { type: 'PLAY_CARD', cardUid: 'p3_maze_card' }).ok).toBe(true);
    expect(engine.state.tiles[mazeSlotTile.index].hasMazeWall).toBe(true);
    expect(engine.state.tiles[mazeSlotTile.index].mazeWallDurability).toBe(2);
    expect(p0.mazeWallsPlaced).toBe(1);
    expect(projectRoomForViewer(engine.state, hostId, false).tiles[mazeSlotTile.index].mazeWallDurability).toBe(2);

    // First hit: stops at wall, deducts -1 gold toll, durability 2 -> 1, wall STILL stands!
    engine.state.activePlayerIndex = 1;
    p1.gold = 3;
    p1.position = mazeSlotTile.index - 2;
    p1.dayHasActedPrimary = false;
    (engine as unknown as { rng: () => number }).rng = () => 0.5; // D20=11 -> 4 steps
    expect(engine.handleAction(p1.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p1.position).toBe(mazeSlotTile.index);
    expect(p1.gold).toBe(2); // -1 gold toll!
    expect(engine.state.tiles[mazeSlotTile.index].hasMazeWall).toBe(true);
    expect(engine.state.tiles[mazeSlotTile.index].mazeWallDurability).toBe(1);

    // Second hit: stops at wall, deducts -1 gold toll, durability 1 -> 0, wall breaks!
    // Must NOT award empty maze_slot pickup (free chaos_maze card or +1 gold refund) to the wall-breaker!
    engine.state.activePlayerIndex = 2;
    p2.gold = 2;
    p2.hand = [
      { uid: 'p2_h1', kind: 'uno_skip', family: 'uno', name: 'UNO1', description: 'u', requiresTarget: true, isAttack: false },
      { uid: 'p2_h2', kind: 'uno_skip', family: 'uno', name: 'UNO2', description: 'u', requiresTarget: true, isAttack: false },
    ];
    p2.position = mazeSlotTile.index - 2;
    p2.dayHasActedPrimary = false;
    expect(engine.handleAction(p2.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p2.position).toBe(mazeSlotTile.index);
    expect(p2.gold).toBe(1); // -1 gold toll (NOT refunded!)
    expect(p2.hand).toHaveLength(1); // Lost 1 card to wall, did NOT receive a free barricade card!
    expect(p2.hand.some((c) => c.kind === 'chaos_maze')).toBe(false);
    expect(engine.state.tiles[mazeSlotTile.index].hasMazeWall).toBe(false);
    expect(engine.state.tiles[mazeSlotTile.index].mazeWallDurability).toBe(0);
  });

  it('reworks hazard tiles into 60% risk (-2 tiles or -1 HP) vs 40% reward (+2 tiles & +2 gold) (Phase 3)', () => {
    const engine = new GameRoomEngine('P3HAZ', '冒险家', 'sock_p3h', createSeededRng(3002));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    const p0 = engine.state.players[0];
    const hazardTile = BOARD_TILES.find((t) => t.type === 'hazard' && t.index >= 4 && t.index <= 45)!;
    engine.state.activePlayerIndex = 0;

    // Case A: hazardRoll = 0.1 (< 0.3) -> retreat 2 tiles, HP unchanged
    p0.position = hazardTile.index - 2;
    p0.hp = 5;
    p0.dayHasActedPrimary = false;
    const seqA = [0.1, 0.5, 0.1]; // [D20=3 (+2 steps), addLog rng, hazardRoll=0.1]
    let iA = 0;
    (engine as unknown as { rng: () => number }).rng = () => seqA[iA++] ?? 0.1;
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBe(hazardTile.index - 2);
    expect(p0.hp).toBe(5);

    // Case B: hazardRoll = 0.45 (0.3..0.6) -> lose 1 HP, stays on hazardTile
    // Also test lethal hazard log ordering: cause log (绝壁落石) precedes death log (💀)!
    p0.position = hazardTile.index - 2;
    p0.hp = 1;
    p0.hasPactRevive = false;
    p0.dayHasActedPrimary = false;
    const logLenBeforeLethalHaz = engine.state.logs.length;
    const seqB = [0.1, 0.5, 0.45]; // [D20=3 (+2 steps), addLog rng, hazardRoll=0.45]
    let iB = 0;
    (engine as unknown as { rng: () => number }).rng = () => seqB[iB++] ?? 0.45;
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.position).toBe(hazardTile.index);
    expect(p0.hp).toBe(0);
    expect(p0.isAlive).toBe(false);
    const hazLogs = engine.state.logs.slice(logLenBeforeLethalHaz);
    const causeIdx = hazLogs.findIndex((l) => l.text.includes('绝壁落石'));
    const deathIdx = hazLogs.findIndex((l) => l.text.includes('💀'));
    expect(causeIdx).toBeGreaterThanOrEqual(0);
    expect(deathIdx).toBeGreaterThan(causeIdx);
    // Revive p0 for Case C
    p0.isAlive = true;
    p0.isGhost = false;
    engine.state.activePlayerIndex = 0;

    // Case C: hazardRoll = 0.8 (>= 0.6) -> +2 gold AND +2 tiles!
    p0.position = hazardTile.index - 2;
    p0.hp = 5;
    p0.gold = 2;
    p0.dayHasActedPrimary = false;
    // Clear any walls/rifts on the next 2 tiles after hazardTile so movement is unobstructed
    engine.state.tiles[hazardTile.index + 1].hasMazeWall = false;
    engine.state.tiles[hazardTile.index + 2].hasMazeWall = false;
    const seqC = [0.1, 0.5, 0.8]; // [D20=3 (+2 steps), addLog rng, hazardRoll=0.8]
    let iC = 0;
    (engine as unknown as { rng: () => number }).rng = () => seqC[iC++] ?? 0.8;
    expect(engine.handleAction(p0.id, { type: 'DAY_ROLL_D20' }).ok).toBe(true);
    expect(p0.gold).toBe(4);
    expect(p0.position).toBe(hazardTile.index + 2);
    expect(p0.hp).toBe(5);
  });

  it('applies real HP damage on attack breakthrough (<2 cards + all 4 tiers exhausted) and differentiates 借刀杀人 proxy rewards (Phase 3)', () => {
    const engine = new GameRoomEngine('P3ATK', '谋士', 'sock_p3a', createSeededRng(3003));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    const [p0, p1, p2, p3] = engine.state.players;
    engine.state.activePlayerIndex = 0;
    p0.roleId = 'mage';
    p1.roleId = 'thief';
    p2.roleId = 'demon_ranger';

    // 1. Breakthrough real HP damage when defender has <2 cards AND all 4 truth tiers exhausted
    p1.hasShield = false;
    p1.hp = 5;
    p1.hand = p1.hand.slice(0, 1); // < 2 cards
    p1.truthDisclosures = [
      { id: 'd1', tier: 1, round: 1, summary: 't1' },
      { id: 'd2', tier: 2, round: 1, summary: 't2' },
      { id: 'd3', tier: 3, round: 2, summary: 't3' },
      { id: 'd4', tier: 4, round: 2, summary: 't4' },
    ];
    p0.cardsPlayedThisTurn = 0;
    p0.hand.unshift({
      uid: 'stk_break_1',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♠A',
      description: 'atk',
      requiresTarget: true,
      isAttack: true,
    });
    expect(engine.handleAction(p0.id, { type: 'PLAY_CARD', cardUid: 'stk_break_1', targetPlayerId: p1.id }).ok).toBe(true);
    const viewBeforeDef = projectRoomForViewer(engine.state, p1.id, false);
    expect(viewBeforeDef.activeInterrupt?.kind).toBe('DEFEND_CHOICE');
    if (viewBeforeDef.activeInterrupt?.kind === 'DEFEND_CHOICE') {
      expect(viewBeforeDef.activeInterrupt.canDiscardAll).toBe(false);
      expect(viewBeforeDef.activeInterrupt.willDealRealDamage).toBe(true);
    }
    expect(engine.handleAction(p1.id, { type: 'DEFEND_CHOICE', choice: 'TRUTH' }).ok).toBe(true);
    expect(p1.hp).toBe(4); // Real 1 HP damage dealt!
    expect(p0.damageDealt).toBe(1);
    expect(p1.truthDefensesCount).toBe(1);

    // 2. FAKE_TRUTH with 1 card (stratagem_deceive) + 4 tiers exhausted ALSO takes 1 real HP damage (no bluff leak)
    // Verify lethal breakthrough log ordering: cause log (破防实伤) precedes death log (💀)!
    p1.hp = 1;
    p1.hasPactRevive = false;
    p1.hand = [
      {
        uid: 'dec_break',
        kind: 'stratagem_deceive',
        family: 'stratagem',
        name: '瞒天过海',
        description: 'bluff',
        requiresTarget: false,
        isAttack: false,
      },
    ];
    p0.cardsPlayedThisTurn = 0;
    p0.hand.unshift({
      uid: 'stk_break_2',
      kind: 'poker_strike',
      family: 'poker',
      name: '扑克突袭 ♥A',
      description: 'atk',
      requiresTarget: true,
      isAttack: true,
    });
    const logLenBeforeBreak = engine.state.logs.length;
    expect(engine.handleAction(p0.id, { type: 'PLAY_CARD', cardUid: 'stk_break_2', targetPlayerId: p1.id }).ok).toBe(true);
    expect(engine.handleAction(p1.id, { type: 'DEFEND_CHOICE', choice: 'FAKE_TRUTH' }).ok).toBe(true);
    expect(p1.hp).toBe(0); // Still took 1 real HP damage!
    expect(p1.isAlive).toBe(false);
    expect(p0.damageDealt).toBe(2);
    const breakLogs = engine.state.logs.slice(logLenBeforeBreak);
    const breakCauseIdx = breakLogs.findIndex((l) => l.text.includes('破防实伤'));
    const breakDeathIdx = breakLogs.findIndex((l) => l.text.includes('💀'));
    expect(breakCauseIdx).toBeGreaterThanOrEqual(0);
    expect(breakDeathIdx).toBeGreaterThan(breakCauseIdx);
    // Revive p1 for 借刀杀人 tests below
    p1.isAlive = true;
    p1.isGhost = false;
    p1.hp = 3;

    // 3. stratagem_borrow_knife: reject invalid proxy (self or target), accept explicit proxyPlayerId, reward proxy on DISCARD_ALL
    p0.cardsPlayedThisTurn = 0;
    p0.hand.unshift({
      uid: 'borrow_explicit',
      kind: 'stratagem_borrow_knife',
      family: 'stratagem',
      name: '借刀杀人',
      description: 'proxy attack',
      requiresTarget: true,
      isAttack: true,
    });
    // Reject self or target as proxy
    expect(
      engine.handleAction(p0.id, {
        type: 'PLAY_CARD',
        cardUid: 'borrow_explicit',
        targetPlayerId: p1.id,
        proxyPlayerId: p0.id,
      }).ok,
    ).toBe(false);
    expect(
      engine.handleAction(p0.id, {
        type: 'PLAY_CARD',
        cardUid: 'borrow_explicit',
        targetPlayerId: p1.id,
        proxyPlayerId: p1.id,
      }).ok,
    ).toBe(false);

    // Valid explicit proxy p2 attacking target p1 (give p1 >= 2 cards so DISCARD_ALL is legal)
    p1.hasShield = false;
    p1.hand = [
      { uid: 'd_a', kind: 'uno_skip', family: 'uno', name: 'UNO1', description: 'u', requiresTarget: true, isAttack: false },
      { uid: 'd_b', kind: 'uno_skip', family: 'uno', name: 'UNO2', description: 'u', requiresTarget: true, isAttack: false },
    ];
    const proxyGoldBefore = p2.gold;
    const proxyHandBefore = p2.hand.length;
    expect(
      engine.handleAction(p0.id, {
        type: 'PLAY_CARD',
        cardUid: 'borrow_explicit',
        targetPlayerId: p1.id,
        proxyPlayerId: p2.id,
      }).ok,
    ).toBe(true);

    const borrowView = projectRoomForViewer(engine.state, p1.id, false);
    expect(borrowView.activeInterrupt?.kind).toBe('DEFEND_CHOICE');
    if (borrowView.activeInterrupt?.kind === 'DEFEND_CHOICE') {
      expect(borrowView.activeInterrupt.proxyPlayerId).toBe(p2.id);
      expect(borrowView.activeInterrupt.proxyPlayerName).toBe(p2.name);
      expect(borrowView.activeInterrupt.willDealRealDamage).toBeUndefined();
    }
    expect(engine.handleAction(p1.id, { type: 'DEFEND_CHOICE', choice: 'DISCARD_ALL' }).ok).toBe(true);
    expect(p1.hand).toHaveLength(0);
    expect(p2.gold).toBe(proxyGoldBefore + 1); // Proxy A rewarded +1 gold!
    expect(p2.hand.length).toBe(proxyHandBefore + 1); // Proxy A drew 1 card!

    // 4. Backward compatibility: omitting proxyPlayerId auto-picks leading rival (not self, not target)
    p3.position = 25;
    p2.position = 5;
    p1.hasShield = false;
    p1.hand = [
      { uid: 'd_c', kind: 'uno_skip', family: 'uno', name: 'UNO3', description: 'u', requiresTarget: true, isAttack: false },
      { uid: 'd_d', kind: 'uno_skip', family: 'uno', name: 'UNO4', description: 'u', requiresTarget: true, isAttack: false },
    ];
    p0.cardsPlayedThisTurn = 0;
    p0.hand.unshift({
      uid: 'borrow_auto',
      kind: 'stratagem_borrow_knife',
      family: 'stratagem',
      name: '借刀杀人',
      description: 'proxy auto',
      requiresTarget: true,
      isAttack: true,
    });
    const p3GoldBefore = p3.gold;
    const p3HandBefore = p3.hand.length;
    expect(
      engine.handleAction(p0.id, {
        type: 'PLAY_CARD',
        cardUid: 'borrow_auto',
        targetPlayerId: p1.id,
      }).ok,
    ).toBe(true);
    const autoBorrowView = projectRoomForViewer(engine.state, p1.id, false);
    if (autoBorrowView.activeInterrupt?.kind === 'DEFEND_CHOICE') {
      expect(autoBorrowView.activeInterrupt.proxyPlayerId).toBe(p3.id);
    }
    expect(engine.handleAction(p1.id, { type: 'DEFEND_CHOICE', choice: 'DISCARD_ALL' }).ok).toBe(true);
    expect(p3.gold).toBe(p3GoldBefore + 1);
    expect(p3.hand.length).toBe(p3HandBefore + 1);
  });

  it('projects ranked gameOverStandings, secret quest details, and dynamic matchAwards strictly at GAME_OVER (Phase 3)', () => {
    const engine = new GameRoomEngine('P3AWD', '长老一号', 'sock_p3aw', createSeededRng(3004));
    const hostId = engine.state.players[0].id;
    engine.updateConfig(hostId, { maxPlayers: 4 });
    engine.fillBots(hostId);
    startMatch(engine, hostId);

    const [p0, p1, p2, p3] = engine.state.players;
    p0.roleId = 'immortal_elder';
    p1.roleId = 'mage';
    p2.roleId = 'assassin';
    p3.roleId = 'demon_ranger';

    // Mid-game anti-cheat check: standings & awards MUST NOT be projected before GAME_OVER!
    const midView = projectRoomForViewer(engine.state, hostId, false);
    expect(midView.gameOverStandings).toBeUndefined();
    expect(midView.matchAwards).toBeUndefined();

    // Generate authentic match telemetry:
    // 1. Elder p0 misjudges righteous Mage p1 in night -> thunderMisjudgeCount === 1
    engine.state.timeOfDay = 'NIGHT';
    engine.state.phase = 'NIGHT_ACTION';
    for (const p of engine.state.players) p.nightSubmission = null;
    expect(
      engine.handleAction(p0.id, { type: 'NIGHT_SKILL', skillAction: 'SECONDARY', targetPlayerId: p1.id }).ok,
    ).toBe(true);
    for (const p of [p1, p2, p3]) {
      engine.handleAction(p.id, { type: 'NIGHT_SKILL', skillAction: 'SKIP' });
    }
    expect(p0.thunderMisjudgeCount).toBe(1);

    // 2. p1 triggers "why" alarm twice -> whyTrapsTriggered === 2
    engine.triggerWhyAlarm(p1, '测试脱口而出为什么');
    engine.triggerWhyAlarm(p1, '再次测试脱口而出为什么');
    expect(p1.whyTrapsTriggered).toBe(2);

    // 3. Set realistic progression & trigger Finale -> finish as GAME_OVER with p3 (seat 3) as champion!
    // Seat 0 (p0): eliminated early at round 2
    p0.isAlive = false;
    p0.isGhost = true;
    p0.hp = 0;
    p0.eliminatedRound = 2;
    p0.position = 12;

    // Seat 1 (p1): alive ghost (did not reach finale)
    p1.isAlive = true;
    p1.position = 20;
    p1.hp = 3;
    p1.totalGoldEarned = 9;
    p1.truthDefensesCount = 3;

    // Seat 2 (p2): finalist (runner-up) with high damageDealt & mazeWallsPlaced
    p2.isAlive = true;
    p2.position = 45;
    p2.hp = 4;
    p2.damageDealt = 6;
    p2.mazeWallsPlaced = 2;
    p2.questCompleted = true;
    p2.hasSummitMark = true;

    // Seat 3 (p3): summit leader & ultimate Champion (proves sorting is NOT seat order!)
    p3.isAlive = true;
    p3.position = 59;
    p3.hp = 5;
    p3.gold = 7;
    p3.totalGoldEarned = 14;
    p3.questCompleted = true;
    p3.hasSummitMark = true;

    expect(engine.triggerChuangjieFinale(p3.id, '冲顶开启决赛')).toBe(true);
    expect(p3.reachedFinale).toBe(true);
    expect(p2.reachedFinale).toBe(true);
    expect(p1.reachedFinale).toBe(false);

    // Finalize GAME_OVER with p3 as champion
    engine.state.phase = 'GAME_OVER';
    engine.state.winnerIds = [p3.id];
    engine.state.winReason = `${p3.name} 夺得创界山总冠军！`;

    const overView = projectRoomForViewer(engine.state, hostId, false);
    expect(overView.gameOverStandings).toBeDefined();
    expect(overView.gameOverStandings).toHaveLength(4);

    // Strict rank ordering: Champion (p3) -> Finalist (p2) -> Alive Ghost (p1) -> Eliminated (p0)
    const standings = overView.gameOverStandings!;
    expect(standings.map((s) => s.playerId)).toEqual([p3.id, p2.id, p1.id, p0.id]);
    expect(standings.map((s) => s.rank)).toEqual([1, 2, 3, 4]);
    expect(standings.map((s) => s.statusTag)).toEqual(['champion', 'finalist', 'ghost', 'eliminated']);
    expect(standings[0].secretQuestCompleted).toBe(true);
    expect(standings[0].secretQuestTitle).toContain('秘密任务');
    expect(standings[0].secretQuestDesc.length).toBeGreaterThan(4);
    expect(standings[3].isAlive).toBe(false);

    // Match awards: 3..6 dynamic party awards reflecting real telemetry!
    expect(overView.matchAwards).toBeDefined();
    const awards = overView.matchAwards!;
    expect(awards.length).toBeGreaterThanOrEqual(3);
    expect(awards.length).toBeLessThanOrEqual(6);
    const thunderAward = awards.find((a) => a.title === '天雷误伤王');
    expect(thunderAward?.playerId).toBe(p0.id);
    const alarmAward = awards.find((a) => a.title === '红警报常客');
    expect(alarmAward?.playerId).toBe(p1.id);
    const reaperAward = awards.find((a) => a.title === '暗夜收割机');
    expect(reaperAward?.playerId).toBe(p2.id);
    for (const a of awards) {
      expect(a.id.length).toBeGreaterThan(0);
      expect(a.icon.length).toBeGreaterThan(0);
      expect(a.statLabel.length).toBeGreaterThan(0);
      expect(a.roast.length).toBeGreaterThan(0);
    }
  });

  it('replaces fixed "为什么" with per-player >=3-char secret opening taboo keywords that globally trigger red alarm penalties in chat', () => {
    const engine = new GameRoomEngine('TABOO1', '房主甲', 'sock_1', createSeededRng(2026));
    const host = engine.state.players[0];
    engine.updateConfig(host.id, { maxPlayers: 4 });
    const p2Join = engine.joinPlayer('玩家乙', 'sock_2');
    expect(p2Join.ok).toBe(true);
    const p2 = p2Join.player!;
    engine.toggleReady(p2.id);
    engine.fillBots(host.id);

    // Start match -> enters SETUP_DEAL; 2 bots auto-lock keywords, 2 humans pending
    expect(engine.startGame(host.id).ok).toBe(true);
    expect(engine.state.phase).toBe('SETUP_DEAL');
    const [bot1, bot2] = engine.state.players.filter((p) => p.isBot);
    expect(bot1.tabooKeyword).toBeTruthy();
    expect(bot2.tabooKeyword).toBeTruthy();
    expect(host.tabooKeyword).toBeNull();
    expect(p2.tabooKeyword).toBeNull();

    // Gameplay actions blocked during SETUP_DEAL
    expect(engine.handleAction(host.id, { type: 'DAY_ROLL_D20' }).ok).toBe(false);

    // Keywords shorter than 3 meaningful characters MUST be rejected
    expect(engine.handleAction(host.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: '哈哈' }).ok).toBe(false);
    expect(engine.handleAction(host.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: 'a b' }).ok).toBe(false);
    expect(engine.handleAction(host.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: '天！！' }).ok).toBe(false);

    // Chat during SETUP_DEAL does not trigger premature alarms
    expect(engine.handleChat(host.id, `提前聊聊 ${bot1.tabooKeyword}`).ok).toBe(true);
    expect(engine.state.alarmFlashUntilMs).toBe(0);

    // Host submits >=3-char keyword; still waiting on p2
    expect(engine.handleAction(host.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: '芒果布丁' }).ok).toBe(true);
    expect(engine.state.phase).toBe('SETUP_DEAL');
    // Duplicate submission by same player rejected
    expect(engine.handleAction(host.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: '另一个词' }).ok).toBe(false);

    // Anti-cheat during SETUP_DEAL: p2 cannot see host's or bots' keywords (excluding the chat text sent above)
    const p2SetupView = projectRoomForViewer(engine.state, p2.id, false);
    const p2SetupWithoutChat = JSON.stringify({ ...p2SetupView, chat: [] });
    expect(p2SetupView.me?.canSubmitTabooKeyword).toBe(true);
    expect(p2SetupView.activeTabooKeywordCount).toBe(3);
    expect(p2SetupWithoutChat).not.toContain('芒果布丁');
    expect(p2SetupWithoutChat).not.toContain(bot1.tabooKeyword!);
    expect(p2SetupWithoutChat).not.toContain(bot2.tabooKeyword!);

    // Player 2 submits >=3-char keyword -> immediately enters Round 1 DAY_TURN_MAIN!
    expect(engine.handleAction(p2.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: '抹茶拿铁' }).ok).toBe(true);
    expect(engine.state.phase).toBe('DAY_TURN_MAIN');
    expect(engine.state.round).toBe(1);

    // Assign deterministic non-elder, non-kunlun roles to test exact HP/Tipsy/DemonLord penalty
    host.roleId = 'mage';
    p2.roleId = 'assassin';
    bot1.roleId = 'immortal_elder';
    bot2.roleId = 'demon_lord';
    bot2.hp = 3; // damaged so we can verify Demon Lord passive heals +1 HP & draws +1 card

    // 1. Legacy fixed "为什么" does NOT trigger alarm when nobody submitted it!
    expect(engine.handleChat(host.id, '为什么大家都不说话？why 为啥 凭什么？').ok).toBe(true);
    expect(host.hp).toBe(5);
    expect(host.isTipsy).toBe(false);
    expect(host.whyTrapsTriggered).toBe(0);

    // 2. Host triggers Player 2's keyword -> HP -1, isTipsy, alarmFlashUntilMs set, Demon Lord heals +1 & draws +1!
    const lordHandBefore = bot2.hand.length;
    expect(engine.handleChat(host.id, '今天想喝一杯抹茶拿铁').ok).toBe(true);
    expect(host.hp).toBe(4);
    expect(host.isTipsy).toBe(true);
    expect(host.whyTrapsTriggered).toBe(1);
    expect(engine.state.alarmFlashUntilMs).toBeGreaterThan(0);
    expect(bot2.hp).toBe(4);
    expect(bot2.hand.length).toBe(lordHandBefore + 1);
    expect(engine.state.chat[engine.state.chat.length - 1].triggeredAlarm).toBe(true);

    // 3. Player 2 triggers Host's keyword WITH SPACES -> triggers penalty!
    expect(engine.handleChat(p2.id, '谁偷吃了我的 芒 果 布 丁').ok).toBe(true);
    expect(p2.hp).toBe(4);
    expect(p2.isTipsy).toBe(true);
    expect(p2.whyTrapsTriggered).toBe(1);

    // 4. Player 2 triggers THEIR OWN keyword -> also triggers global penalty!
    expect(engine.handleChat(p2.id, '我自己说抹茶拿铁也算吗').ok).toBe(true);
    expect(p2.hp).toBe(3);
    expect(p2.whyTrapsTriggered).toBe(2);

    // 5. Host triggers an AI Bot's keyword -> also triggers global penalty!
    expect(engine.handleChat(host.id, `机器人说的${bot1.tabooKeyword}也会炸`).ok).toBe(true);
    expect(host.hp).toBe(3);
    expect(host.whyTrapsTriggered).toBe(2);

    // 6. Immortal Elder still keeps first-time alarm immunity!
    expect(engine.handleChat(bot1.id, '我也踩一下芒果布丁').ok).toBe(true);
    expect(bot1.hp).toBe(5);
    expect(bot1.usedElderAlarmImmunity).toBe(true);
    expect(bot1.isTipsy).toBe(false);
    expect(engine.handleChat(bot1.id, '再来一次芒果布丁').ok).toBe(true);
    expect(bot1.hp).toBe(4);
    expect(bot1.isTipsy).toBe(true);

    // 7. At GAME_OVER, all secret taboo keywords are revealed in standings, public view, and debrief!
    engine.state.phase = 'GAME_OVER';
    engine.state.winnerIds = [host.id];
    engine.state.winReason = '测试结束';
    const overView = projectRoomForViewer(engine.state, host.id, false);
    expect(overView.players.find((p) => p.id === p2.id)?.revealedTabooKeyword).toBe('抹茶拿铁');
    expect(overView.gameOverStandings?.find((s) => s.playerId === p2.id)?.tabooKeyword).toBe('抹茶拿铁');
    expect(overView.debrief.some((d) => d.category === 'taboo' && d.text.includes('抹茶拿铁'))).toBe(true);
    expect(overView.debrief.some((d) => d.category === 'taboo' && d.text.includes('芒果布丁'))).toBe(true);

    // 8. Restarting to lobby resets all taboo keywords cleanly
    expect(engine.restartToLobby(host.id).ok).toBe(true);
    expect(engine.state.players.every((p) => p.tabooKeyword === null)).toBe(true);
  });

  it('auto-assigns opening taboo keywords on disconnect or soft-timeout during SETUP_DEAL so rooms never deadlock', () => {
    const engine = new GameRoomEngine('TABOO2', '房主', 'sock_h', createSeededRng(303));
    const host = engine.state.players[0];
    engine.updateConfig(host.id, { maxPlayers: 4, turnTimeoutSec: 45 });
    const p2 = engine.joinPlayer('断线玩家', 'sock_p2').player!;
    engine.toggleReady(p2.id);
    engine.fillBots(host.id);

    expect(engine.startGame(host.id).ok).toBe(true);
    expect(engine.state.phase).toBe('SETUP_DEAL');
    expect(engine.state.phaseDeadlineMs).not.toBeNull();

    // Disconnected human gets auto-assigned on tick
    engine.handleDisconnect('sock_p2');
    expect(engine.tick(Date.now())).toBe(true);
    expect(p2.tabooKeyword).toBeTruthy();
    expect(engine.state.phase).toBe('SETUP_DEAL'); // still waiting on connected host

    // Soft-timeout auto-assigns host and transitions straight into Round 1!
    expect(engine.tick((engine.state.phaseDeadlineMs ?? Date.now()) + 1000)).toBe(true);
    expect(host.tabooKeyword).toBeTruthy();
    expect(engine.state.phase).toBe('DAY_TURN_MAIN');
  });
});
