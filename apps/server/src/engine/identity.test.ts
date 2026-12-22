import { describe, expect, it } from 'vitest';
import { GameActionSchema, type RoleId } from '@cataclysm/shared';
import { GameRoomEngine } from './gameEngine.js';
import { projectRoomForViewer } from '../projector/viewProjector.js';

function setup() {
  const engine = new GameRoomEngine('DETECT', '玩家', 's', () => .45);
  const host = engine.state.players[0];
  engine.updateConfig(host.id, { maxPlayers: 7 });
  engine.fillBots(host.id);
  engine.startGame(host.id);
  engine.handleAction(host.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: '不要针对我' });
  host.gold = 10;
  const [, target, other] = engine.state.players;
  const guess = (p = target, roleId: RoleId = p.roleId) =>
    engine.handleAction(host.id, { type: 'ACCUSE_ROLE', targetPlayerId: p.id, roleId });
  const snapshot = (id: string | null) => projectRoomForViewer(engine.state, id, id === null);
  return { engine, host, target, other, guess, snapshot };
}

describe('隐藏职业与身份指认', () => {
  it('starts every role at five HP and masks exact health and private armor for other viewers', () => {
    const { engine, host, target, snapshot } = setup();
    for (const p of engine.state.players) {
      expect([p.hp, p.maxHp]).toEqual([5, 5]);
      expect(snapshot(p.id).me?.nightArmorReady).toBe(p.roleId === 'demon_lord');
    }
    for (const [hp, label] of [[5,'健康'],[4,'受伤'],[3,'受伤'],[2,'重伤'],[1,'濒死']] as const) {
      target.hp = hp;
      for (const id of [null, host.id]) {
        const pub = snapshot(id).players[1];
        expect(pub.health).toBe(label);
        for (const key of ['hp','maxHp','nightArmorReady','inspectedRoles','markFragments']) expect(pub).not.toHaveProperty(key);
      }
      expect(snapshot(target.id).players[1].hp).toBe(hp);
    }
    engine.state.phase = 'GAME_OVER';
    expect(snapshot(null).players[1].hp).toBe(1);
  });

  it('uses hidden armor on the first unshielded assassination only', () => {
    const { engine } = setup();
    const lord = engine.state.players.find(p => p.roleId === 'demon_lord')!;
    lord.hasShield = true;
    for (const hp of [5,4,2]) {
      engine.state.phase = 'NIGHT_ACTION';
      for (const p of engine.state.players) {
        engine.handleAction(p.id, { type: 'NIGHT_SKILL',
          skillAction: p.roleId === 'assassin' ? 'PRIMARY' : 'SKIP', targetPlayerId: lord.id });
      }
      expect(lord.hp).toBe(hp);
    }
  });

  it('confirms only to the accuser, awards a mark on two correct turns and clears it on restart', () => {
    const { engine, host, target, other, guess, snapshot } = setup();
    expect(guess().ok).toBe(true);
    expect(guess(other).ok).toBe(false);
    expect(host.gold).toBe(8);
    expect(host.markFragments).toBe(1);
    expect(host.dayHasActedPrimary).toBe(false);
    expect(host.cardsPlayedThisTurn).toBe(0);
    expect(snapshot(host.id).me?.inspectedRoles[target.id]).toBe(target.roleId);
    expect(snapshot(other.id).me?.inspectedRoles[target.id]).toBeUndefined();
    expect(snapshot(null).players[1].revealedRoleId).toBeUndefined();
    for (const p of engine.state.players) engine.handleAction(p.id, { type: 'END_DAY_TURN' });
    engine.state.preRolledNextTimeOfDay = 'DAY';
    for (const p of engine.state.players) engine.handleAction(p.id, { type: 'SKIP_WINDOW' });
    // Daytime first-player rotates to seat 1 on Round 2; advance turns until it's host's turn
    expect(engine.state.activePlayerIndex).toBe(1);
    while (engine.state.players[engine.state.activePlayerIndex].id !== host.id) {
      const cur = engine.state.players[engine.state.activePlayerIndex];
      engine.handleAction(cur.id, { type: 'END_DAY_TURN' });
    }
    expect(guess().ok).toBe(false);
    expect(guess(other).ok).toBe(true);
    expect(host.gold).toBe(6);
    expect(host.hasSummitMark).toBe(true);
    expect(host.questCompleted).toBe(false);
    engine.restartToLobby(host.id);
    engine.startGame(host.id);
    engine.handleAction(host.id, { type: 'SUBMIT_TABOO_KEYWORD', keyword: '二局新禁词' });
    expect(host.hasSummitMark).toBe(false);
    expect(host.markFragments).toBe(0);
    expect(host.inspectedRoles).toEqual({});
  });

  it('rewards +3 gold and +1 drawn card immediately on correct accusation when already holding Summit Mark (Phase 2)', () => {
    const { engine, host, target, guess } = setup();
    host.hasSummitMark = true;
    host.questCompleted = true;
    host.markFragments = 0;
    const goldBefore = host.gold;
    const handBefore = host.hand.length;

    expect(guess(target, target.roleId).ok).toBe(true);
    // Paid 2 gold to accuse, immediately rewarded +3 gold (net +1) and +1 card without adding fragments!
    expect(host.gold).toBe(goldBefore - 2 + 3);
    expect(host.hand.length).toBe(handBefore + 1);
    expect(host.markFragments).toBe(0);
    expect(engine.state.logs.at(-1)?.text).toContain('+3 元宝');
  });

  it('rejects invalid, self, public, dead, poor and out-of-turn guesses without spending', () => {
    const { engine, host, target, guess } = setup();
    expect(GameActionSchema.safeParse({ type:'ACCUSE_ROLE', targetPlayerId:target.id, roleId:'invalid' }).success).toBe(false);
    expect(guess(host).ok).toBe(false);
    target.isAlive = false;
    expect(guess().ok).toBe(false);
    target.isAlive = true;
    target.roleExposedPublicly = true;
    expect(guess().ok).toBe(false);
    target.roleExposedPublicly = false;
    engine.state.activePlayerIndex = 1;
    expect(guess().ok).toBe(false);
    expect(host.gold).toBe(10);
    engine.state.activePlayerIndex = 0;
    host.gold = 1;
    expect(guess().ok).toBe(false);
    expect(host.gold).toBe(1);
    expect(host.accusedThisTurn).toBe(false);
  });

  it('charges for a wrong guess and reveals real clues without granting truth defense gold', () => {
    const { host, other, target, guess, snapshot } = setup();
    expect(guess(target, other.roleId).ok).toBe(true);
    expect(host.gold).toBe(8);
    expect(host.markFragments).toBe(0);
    expect(snapshot(null).players[0].truthDisclosures[0].tier).toBe(1);
    expect(host.inspectedRoles).toEqual({});
    expect(guess().ok).toBe(false);
  });
});
