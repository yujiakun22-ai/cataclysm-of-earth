import { canDiscardAllToDefend, computeTruthGoldReward } from '../rules/engineRules.js';
import { ROLE_DEFINITIONS } from '../data/roles.js';
import {
  ROLE_IDS,
  type ActiveInterruptView,
  type BribeDemand,
  type ClientGameView,
  type DebriefItem,
  type PlayerPrivateView,
  type PlayerPublicView,
  type RoleCompositionEntry,
  type TileDynamicState,
} from '../types/game.js';
import type { ServerPlayerState, ServerRoomState } from './types.js';

const BRIBE_DEMAND_LABELS: Record<BribeDemand, string> = {
  PEEK_NEXT_PHASE: '偷窥未来两轮昼夜',
  CONTROL_MAZE: '操控迷宫砸人',
  RIG_DRAW: '暗箱保底发锦囊',
};

function projectPlayerPublic(
  player: ServerPlayerState,
  room: ServerRoomState,
  viewer: ServerPlayerState | null,
): PlayerPublicView {
  const realRevealedCards = player.hand.filter(
    (c) => c.revealedUntilRound !== undefined && c.revealedUntilRound >= room.round,
  );
  const fakeRevealedCards = player.fakeRevealedCards
    .filter((entry) => entry.revealedUntilRound >= room.round)
    .map((entry) => ({
      ...entry.card,
      revealedUntilRound: entry.revealedUntilRound,
    }));
  const revealedCards = [...realRevealedCards, ...fakeRevealedCards].slice(0, player.hand.length);
  const showRole = room.phase === 'GAME_OVER' || player.roleExposedPublicly;

  return {
    id: player.id,
    name: player.name,
    avatarSeed: player.avatarSeed,
    ...(player.avatarUrl ? { avatarUrl: player.avatarUrl } : {}),
    isHost: player.isHost,
    isBot: player.isBot,
    isConnected: player.isConnected,
    isReady: player.isReady,
    isAlive: player.isAlive,
    isGhost: player.isGhost,
    health: !player.isAlive ? '阵亡' : player.hp === 1 ? '濒死' : player.hp === 2 ? '重伤' : player.hp < 5 ? '受伤' : '健康',
    wealth: player.gold >= 5 ? '富甲一方' : player.gold >= 2 ? '小有积蓄' : '囊中羞涩',
    ...(player === viewer || room.phase === 'GAME_OVER' ? { hp: player.hp, maxHp: player.maxHp } : {}),
    gold: player === viewer || room.phase === 'GAME_OVER' ? player.gold : 0,
    position: player.position,
    handCount: player.hand.length,
    revealedCards,
    // Strip `isFake` from public truth disclosures so【瞒天过海】cannot be spotted via DevTools!
    truthDisclosures: player.truthDisclosures.map((d) => ({
      id: d.id,
      tier: d.tier,
      round: d.round,
      summary: d.summary,
      ...(d.claimedExcludedRoles ? { claimedExcludedRoles: [...d.claimedExcludedRoles] } : {}),
    })),
    isTipsy: player.isTipsy,
    isCursedDice: player.isCursedDice,
    ...(player.dicePenalty > 0 ? { dicePenalty: player.dicePenalty } : {}),
    ...(room.phase !== 'LOBBY' &&
    room.phase !== 'GAME_OVER' &&
    player.isAlive &&
    player.chatMutedUntilRound >= room.round
      ? { isChatMuted: true }
      : {}),
    isRooted: player.isRooted,
    isSilencedCards: player.isSilencedCards,
    hasShield: player.hasShield,
    hasPactReflect: player.hasPactReflect,
    hasPactRevive: player.hasPactRevive,
    hasSummitMark: player.hasSummitMark,
    hasPact: player.hasPact,
    hiddenAttackCount: player.hiddenAttacks.length,
    hasSubmittedNight: player.nightSubmission !== null,
    hasSkippedWindow: player.hasSkippedWindow,
    revealedRoleId: showRole ? player.roleId : undefined,
    colorHex: player.colorHex,
  };
}

function projectInterrupt(
  room: ServerRoomState,
  viewerPlayerId: string | null,
): ActiveInterruptView | null {
  const intr = room.activeInterrupt;
  if (!intr) return null;

  if (intr.kind === 'DEFEND_CHOICE') {
    const attacker = room.players.find((p) => p.id === intr.attackerId);
    const defender = room.players.find((p) => p.id === intr.defenderId);
    const isDefenderViewer = viewerPlayerId === intr.defenderId;
    const defenderHasDeceive =
      isDefenderViewer && Boolean(defender?.hand.some((c) => c.kind === 'stratagem_deceive'));

    return {
      kind: 'DEFEND_CHOICE',
      attackerId: intr.attackerId,
      attackerName: attacker?.name ?? '神秘玩家',
      defenderId: intr.defenderId,
      defenderName: defender?.name ?? '玩家',
      sourceLabel: intr.sourceLabel,
      damage: intr.damage,
      remainingHits: intr.remainingHits,
      canDiscardAll: canDiscardAllToDefend(defender?.hand.length ?? 0),
      canFakeTruth: defenderHasDeceive,
      truthGoldReward: defender
        ? computeTruthGoldReward(defender.truthDisclosures, defender.roleExposedPublicly)
        : 0,
      partyTruthQuestion: intr.partyTruthQuestion,
      deadlineMs: intr.deadlineMs,
    };
  }

  // WHY_QTE: NEVER leak trapOptionId to the client!
  const attacker = room.players.find((p) => p.id === intr.attackerId);
  const target = room.players.find((p) => p.id === intr.targetId);
  return {
    kind: 'WHY_QTE',
    attackerId: intr.attackerId,
    attackerName: attacker?.name ?? '神秘玩家',
    targetId: intr.targetId,
    targetName: target?.name ?? '玩家',
    prompt: intr.prompt,
    options: intr.options.map((o) => ({ id: o.id, text: o.text })),
    deadlineMs: intr.deadlineMs,
  };
}

/**
 * Anti-cheat View Projector: generates a sanitized, per-connection ClientGameView.
 * Guarantees no hidden role, deck order, other player's hand, hidden attacks,
 * secret bribe bids, peeked next phase, fake truth flag, or QTE answer leaks over the wire.
 */
export function projectRoomForViewer(
  room: ServerRoomState,
  viewerPlayerId: string | null,
  isSpectator: boolean,
): ClientGameView {
  const activePlayer =
    room.phase === 'DAY_TURN_MAIN' && room.players[room.activePlayerIndex]
      ? room.players[room.activePlayerIndex]
      : null;

  const selfPlayer =
    !isSpectator && viewerPlayerId
      ? room.players.find((p) => p.id === viewerPlayerId) ?? null
      : null;

  let me: PlayerPrivateView | null = null;
  if (selfPlayer) {
    const roleDef = ROLE_DEFINITIONS[selfPlayer.roleId];
    const myBribe = room.bribeBids[selfPlayer.id] ?? null;
    const canSignPact =
      room.phase === 'BRIBE_AND_PACT_WINDOW' &&
      selfPlayer.isAlive &&
      !selfPlayer.hasPact &&
      !selfPlayer.hasSubmittedPact &&
      !selfPlayer.hasSkippedWindow &&
      (selfPlayer.hasVisitedAltar ||
        selfPlayer.hp <= 3 ||
        room.round >= (room.config.tutorialLesson === 3 ? 2 : 3));

    const maxHandSize = 6;
    me = {
      playerId: selfPlayer.id,
      roleId: selfPlayer.roleId,
      raceId: selfPlayer.raceId,
      hand: selfPlayer.hand,
      hiddenAttacks: [...selfPlayer.hiddenAttacks],
      pendingPactChoices: selfPlayer.pendingPactChoices ? [...selfPlayer.pendingPactChoices] : null,
      kunlunEnergy: selfPlayer.kunlunEnergy,
      markFragments: selfPlayer.markFragments,
      accusedThisTurn: selfPlayer.accusedThisTurn,
      daredThisTurn: selfPlayer.daredThisTurn,
      availableRoles: ROLE_IDS.filter((role) => room.players.some((p) => p.roleId === role)),
      cardsPlayedThisTurn: selfPlayer.cardsPlayedThisTurn,
      maxHandSize,
      excessHandCount: Math.max(0, selfPlayer.hand.length - maxHandSize),
      nightArmorReady: selfPlayer.nightArmorReady,
      elderThunderCooldown: selfPlayer.elderThunderCooldown,
      rangerNightSkillCooldown: selfPlayer.rangerNightSkillCooldown,
      hasSubmittedBribe: selfPlayer.hasSubmittedBribe,
      hasSubmittedPact: selfPlayer.hasSubmittedPact,
      dicePenalty: selfPlayer.dicePenalty,
      isChatMuted:
        room.phase !== 'LOBBY' &&
        room.phase !== 'GAME_OVER' &&
        selfPlayer.isAlive &&
        selfPlayer.chatMutedUntilRound >= room.round,
      questProgress: selfPlayer.questProgress,
      questTarget: roleDef.questTarget,
      questCompleted: selfPlayer.questCompleted,
      inspectedRoles: { ...selfPlayer.inspectedRoles },
      peekedNextTimeOfDay: selfPlayer.peekedNextTimeOfDay,
      peekedForecast: selfPlayer.peekedForecast.map((f) => ({ ...f })),
      myCurrentBribe: myBribe
        ? {
            amount: myBribe.amount,
            demand: myBribe.demand,
            ...(myBribe.targetPlayerId ? { targetPlayerId: myBribe.targetPlayerId } : {}),
          }
        : null,
      isMutedByRole:
        room.phase !== 'LOBBY' &&
        room.phase !== 'GAME_OVER' &&
        selfPlayer.isAlive &&
        selfPlayer.roleId === 'kunlun_slave',
      canPlayDayAction:
        room.phase === 'DAY_TURN_MAIN' &&
        activePlayer?.id === selfPlayer.id &&
        selfPlayer.isAlive,
      dayHasActedPrimary: selfPlayer.dayHasActedPrimary,
      canActNight:
        room.phase === 'NIGHT_ACTION' &&
        selfPlayer.isAlive &&
        selfPlayer.nightSubmission === null,
      canSignPact,
      canPlaceGhostPrank:
        room.phase === 'DAY_TURN_MAIN' &&
        !selfPlayer.isAlive &&
        selfPlayer.lastGhostPrankRound !== room.round,
      hasDeceiveCard: selfPlayer.hand.some((c) => c.kind === 'stratagem_deceive'),
      activePartyPrompt: selfPlayer.activePartyPrompt,
      recentHpEvents: selfPlayer.hpHistory.slice(-6),
      deathSummary: selfPlayer.deathSummary ? { ...selfPlayer.deathSummary } : null,
    };
  }

  const debrief: DebriefItem[] = [];
  if (room.phase === 'GAME_OVER') {
    for (const p of room.players) {
      for (const d of p.truthDisclosures) {
        if (d.isFake) {
          debrief.push({
            id: `bluff_${p.id}_${d.id}`,
            category: 'bluff',
            text: `🎭 ${p.name} 在第 ${d.round} 轮发动【瞒天过海】骗过全场，伪造了假情报：${d.summary}`,
          });
        }
      }
      if (p.questCompleted) {
        debrief.push({
          id: `quest_${p.id}`,
          category: 'quest',
          text: `🎯 ${p.name}（${ROLE_DEFINITIONS[p.roleId].name}）暗中完成了职业秘密任务！`,
        });
      }
    }
    for (let i = 0; i < room.bribeHistory.length; i++) {
      const b = room.bribeHistory[i];
      debrief.push({
        id: `bribe_${i}_${b.round}`,
        category: 'bribe',
        text: `💰 第 ${b.round} 轮暗拍黑幕：${b.playerName} 偷偷塞给展博 ${b.amount} 元宝，换取了【${BRIBE_DEMAND_LABELS[b.demand]}】！`,
      });
    }
  }

  const roleComposition: RoleCompositionEntry[] =
    room.phase === 'LOBBY'
      ? []
      : ROLE_IDS.map((roleId) => ({
          roleId,
          count: room.players.filter((p) => p.roleId === roleId).length,
        })).filter((entry) => entry.count > 0);

  const sanitizedTiles: Record<number, TileDynamicState> = {};
  for (const [key, tile] of Object.entries(room.tiles)) {
    const showRiftOwner =
      room.phase === 'GAME_OVER' ||
      (!isSpectator && Boolean(viewerPlayerId) && tile.darkRiftOwnerId === viewerPlayerId);
    sanitizedTiles[Number(key)] = {
      hasMazeWall: tile.hasMazeWall,
      ownerPlayerId: tile.ownerPlayerId,
      hasDarkRift: tile.hasDarkRift,
      ...(showRiftOwner && tile.darkRiftOwnerId ? { darkRiftOwnerId: tile.darkRiftOwnerId } : {}),
      ...(tile.ghostPrankBy ? { ghostPrankBy: tile.ghostPrankBy } : {}),
    };
  }

  return {
    roomCode: room.roomCode,
    phase: room.phase,
    round: room.round,
    maxRounds: room.config.maxRounds,
    timeOfDay: room.timeOfDay,
    turnDirection: room.turnDirection,
    activePlayerId: activePlayer?.id ?? null,
    dayFirstPlayerId: room.dayFirstPlayerId,
    phaseDeadlineMs: room.phaseDeadlineMs,
    phaseTimeoutSec:
      room.phaseDeadlineMs !== null && room.config.turnTimeoutSec > 0
        ? room.config.turnTimeoutSec
        : null,
    config: { ...room.config },
    roleComposition,
    players: room.players.map((p) => projectPlayerPublic(p, room, selfPlayer)),
    me,
    isSpectator,
    tiles: sanitizedTiles,
    deckCount: room.deck.length,
    discardCount: room.discard.length,
    activeInterrupt: projectInterrupt(room, isSpectator ? null : viewerPlayerId),
    pendingTileChoice: room.pendingTileChoice ? { ...room.pendingTileChoice } : null,
    finaleGhostWindowUntilMs: room.finaleGhostWindowUntilMs,
    alarmFlashUntilMs: room.alarmFlashUntilMs,
    lastDiceRoll: room.lastDiceRoll,
    lastActionBeam: room.lastActionBeam
      ? {
          ...room.lastActionBeam,
          ...(room.lastActionBeam.extraTargetIds
            ? { extraTargetIds: [...room.lastActionBeam.extraTargetIds] }
            : {}),
        }
      : null,
    lastZhanboLine: room.lastZhanboLine,
    availableDares: [...room.availableDares],
    finale: room.finale ? room.finale.projectView(viewerPlayerId, isSpectator) : null,
    winnerIds: [...room.winnerIds],
    winReason: room.winReason,
    debrief,
    logs: room.logs.slice(-45),
    chat: room.chat.slice(-45),
  };
}
