import {
  canDiscardAllToDefend,
  computeTruthGoldReward,
  hasExhaustedAllTruthTiers,
} from '../rules/engineRules.js';
import { formatRoleQuestDesc, ROLE_DEFINITIONS } from '../data/roles.js';
import {
  ROLE_IDS,
  type ActiveInterruptView,
  type BribeDemand,
  type ClientGameView,
  type DebriefItem,
  type GameOverStandingEntry,
  type GameOverStatusTag,
  type MatchAwardEntry,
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
    room.phase !== 'SETUP_DEAL' &&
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
    hasSubmittedTabooKeyword: player.tabooKeyword !== null,
    ...(room.phase === 'GAME_OVER' && player.tabooKeyword
      ? { revealedTabooKeyword: player.tabooKeyword }
      : {}),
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
    const proxy = intr.proxyPlayerId
      ? room.players.find((p) => p.id === intr.proxyPlayerId)
      : undefined;
    const defender = room.players.find((p) => p.id === intr.defenderId);
    const isDefenderViewer = viewerPlayerId === intr.defenderId;
    const defenderHasDeceive =
      isDefenderViewer && Boolean(defender?.hand.some((c) => c.kind === 'stratagem_deceive'));
    const canDiscardAll = canDiscardAllToDefend(defender?.hand.length ?? 0);
    const willDealRealDamage = Boolean(
      defender &&
        !canDiscardAll &&
        hasExhaustedAllTruthTiers(defender.truthDisclosures) &&
        intr.damage > 0,
    );

    return {
      kind: 'DEFEND_CHOICE',
      attackerId: intr.attackerId,
      attackerName: attacker?.name ?? '神秘玩家',
      ...(proxy ? { proxyPlayerId: proxy.id, proxyPlayerName: proxy.name } : {}),
      defenderId: intr.defenderId,
      defenderName: defender?.name ?? '玩家',
      sourceLabel: intr.sourceLabel,
      damage: intr.damage,
      remainingHits: intr.remainingHits,
      canDiscardAll,
      canFakeTruth: defenderHasDeceive,
      truthGoldReward: defender
        ? computeTruthGoldReward(defender.truthDisclosures, defender.roleExposedPublicly)
        : 0,
      ...(willDealRealDamage ? { willDealRealDamage: true } : {}),
      partyTruthQuestion: intr.partyTruthQuestion,
      deadlineMs: intr.deadlineMs,
    };
  }

  // WHY_QTE: NEVER leak trapOptionId, and only project options to the target so secret keywords never leak!
  const attacker = room.players.find((p) => p.id === intr.attackerId);
  const target = room.players.find((p) => p.id === intr.targetId);
  const isTargetViewer = viewerPlayerId === intr.targetId;
  return {
    kind: 'WHY_QTE',
    attackerId: intr.attackerId,
    attackerName: attacker?.name ?? '神秘玩家',
    targetId: intr.targetId,
    targetName: target?.name ?? '玩家',
    prompt: intr.prompt,
    options: isTargetViewer ? intr.options.map((o) => ({ id: o.id, text: o.text })) : [],
    deadlineMs: intr.deadlineMs,
  };
}

function buildGameOverStandings(room: ServerRoomState): GameOverStandingEntry[] {
  const winnerSet = new Set(room.winnerIds);
  const goalIdx = room.config.goalTileIndex;

  const sorted = [...room.players].sort((a, b) => {
    const aWin = winnerSet.has(a.id) ? 0 : 1;
    const bWin = winnerSet.has(b.id) ? 0 : 1;
    if (aWin !== bWin) return aWin - bWin;

    const aFin = a.reachedFinale ? 0 : 1;
    const bFin = b.reachedFinale ? 0 : 1;
    if (aFin !== bFin) return aFin - bFin;

    const aAlive = a.isAlive ? 0 : 1;
    const bAlive = b.isAlive ? 0 : 1;
    if (aAlive !== bAlive) return aAlive - bAlive;

    if (!a.isAlive && !b.isAlive) {
      const aRound = a.eliminatedRound ?? 0;
      const bRound = b.eliminatedRound ?? 0;
      if (aRound !== bRound) return bRound - aRound;
    }

    if (a.position !== b.position) return b.position - a.position;
    if (a.hp !== b.hp) return b.hp - a.hp;
    if (a.gold !== b.gold) return b.gold - a.gold;
    return b.totalGoldEarned - a.totalGoldEarned;
  });

  return sorted.map((p, idx) => {
    const roleDef = ROLE_DEFINITIONS[p.roleId];
    const statusTag: GameOverStatusTag = winnerSet.has(p.id)
      ? 'champion'
      : p.reachedFinale
        ? 'finalist'
        : !p.isAlive
          ? 'eliminated'
          : 'ghost';
    return {
      rank: idx + 1,
      playerId: p.id,
      name: p.name,
      roleId: p.roleId,
      isAlive: p.isAlive,
      position: p.position,
      hp: p.hp,
      maxHp: p.maxHp,
      gold: p.gold,
      statusTag,
      hasSummitMark: p.hasSummitMark,
      secretQuestTitle: `${roleDef.name}·秘密任务`,
      secretQuestDesc: formatRoleQuestDesc(p.roleId, goalIdx),
      secretQuestCompleted: p.questCompleted,
      ...(p.tabooKeyword ? { tabooKeyword: p.tabooKeyword } : {}),
    };
  });
}

function buildMatchAwards(room: ServerRoomState): MatchAwardEntry[] {
  if (room.players.length === 0) return [];

  interface CandidateAward {
    id: string;
    icon: string;
    title: string;
    priority: number;
    player: ServerPlayerState;
    statValue: number;
    statLabel: string;
    roast: string;
  }

  const pickTop = (
    metric: (p: ServerPlayerState) => number,
    minVal = 1,
  ): { player: ServerPlayerState; value: number } | null => {
    const ranked = [...room.players]
      .map((p) => ({ player: p, value: metric(p) }))
      .filter((x) => x.value >= minVal)
      .sort((a, b) => b.value - a.value || b.player.position - a.player.position);
    return ranked[0] ?? null;
  };

  const candidates: CandidateAward[] = [];

  const misjudge = pickTop((p) => p.thunderMisjudgeCount, 1);
  if (misjudge) {
    candidates.push({
      id: 'award_thunder_misjudge',
      icon: '⚡',
      title: '天雷误伤王',
      priority: 10,
      player: misjudge.player,
      statValue: misjudge.value,
      statLabel: `误劈正道 ${misjudge.value} 次`,
      roast: '闭着眼睛劈正道，手牌清空还自罚冰锐！',
    });
  }

  const alarm = pickTop((p) => p.whyTrapsTriggered, 1);
  if (alarm) {
    candidates.push({
      id: 'award_why_alarm',
      icon: '🚨',
      title: '红警报常客',
      priority: 9,
      player: alarm.player,
      statValue: alarm.value,
      statLabel: `触发警报 ${alarm.value} 次`,
      roast: '满桌隐藏禁词雷区，偏偏他反复在聊天室精准踩雷！',
    });
  }

  const truth = pickTop((p) => p.truthDefensesCount, 1);
  if (truth) {
    candidates.push({
      id: 'award_truth_talker',
      icon: '🗣️',
      title: '真心话话痨',
      priority: 8,
      player: truth.player,
      statValue: truth.value,
      statLabel: `真心话防御 ${truth.value} 次`,
      roast: '情报都快抖成透明人了，依然坚决一张牌不弃！',
    });
  }

  const dmg = pickTop((p) => p.damageDealt, 1);
  if (dmg) {
    candidates.push({
      id: 'award_night_reaper',
      icon: '🗡️',
      title: '暗夜收割机',
      priority: 7,
      player: dmg.player,
      statValue: dmg.value,
      statLabel: `累计输出 ${dmg.value} 点伤害`,
      roast: '客厅灯一关，全场血条集体坐过山车！',
    });
  }

  const maze = pickTop((p) => p.mazeWallsPlaced, 1);
  if (maze) {
    candidates.push({
      id: 'award_maze_architect',
      icon: '🧱',
      title: '迷宫建筑师',
      priority: 6,
      player: maze.player,
      statValue: maze.value,
      statLabel: `修建高墙 ${maze.value} 座`,
      roast: '爬山不如搞基建，专在领跑者脸上盖违建！',
    });
  }

  const gold = pickTop((p) => p.totalGoldEarned || p.gold, 1);
  if (gold) {
    candidates.push({
      id: 'award_gold_vault',
      icon: '💰',
      title: '人形元宝库',
      priority: 5,
      player: gold.player,
      statValue: gold.value,
      statLabel:
        gold.player.totalGoldEarned > 0
          ? `累计入账 ${gold.player.totalGoldEarned} 元宝`
          : `终局坐拥 ${gold.player.gold} 元宝`,
      roast: '别人都在拼命登顶，只有他在专心致富！',
    });
  }

  const cards = pickTop((p) => p.cardsPlayedCount, 1);
  if (cards) {
    candidates.push({
      id: 'award_card_spammer',
      icon: '🃏',
      title: '出牌永动机',
      priority: 4,
      player: cards.player,
      statValue: cards.value,
      statLabel: `累计出牌 ${cards.value} 张`,
      roast: '手牌绝不在手里过夜，见谁都要甩两张！',
    });
  }

  const rush = pickTop((p) => p.position + 1, 1);
  if (rush) {
    candidates.push({
      id: 'award_rush_king',
      icon: '🏃',
      title: '冲锋卷王',
      priority: 3,
      player: rush.player,
      statValue: rush.value,
      statLabel: `冲至第 ${rush.player.position + 1} 格`,
      roast: '眼里只有创界山巅，谁挡路就从谁头顶迈过去！',
    });
  }

  const tank = pickTop((p) => (p.isAlive ? p.hp : 0), 1);
  if (tank) {
    candidates.push({
      id: 'award_iron_tank',
      icon: '🛡️',
      title: '铁血苟王',
      priority: 2,
      player: tank.player,
      statValue: tank.value,
      statLabel: `终局保留 ${tank.player.hp}/${tank.player.maxHp} 血`,
      roast: '任凭全场刀光剑影，我自血条巍然不动！',
    });
  }

  // Prefer distinct winners first so awards celebrate more players, then fill up to 3..6 awards
  candidates.sort((a, b) => b.priority - a.priority || b.statValue - a.statValue);
  const selected: CandidateAward[] = [];
  const usedIds = new Set<string>();
  const usedPlayers = new Set<string>();

  for (const c of candidates) {
    if (selected.length >= 6) break;
    if (!usedPlayers.has(c.player.id)) {
      selected.push(c);
      usedIds.add(c.id);
      usedPlayers.add(c.player.id);
    }
  }
  for (const c of candidates) {
    if (selected.length >= Math.min(6, Math.max(3, candidates.length))) break;
    if (!usedIds.has(c.id)) {
      selected.push(c);
      usedIds.add(c.id);
    }
  }

  return selected.map((c) => ({
    id: c.id,
    icon: c.icon,
    title: c.title,
    playerId: c.player.id,
    playerName: c.player.name,
    statLabel: c.statLabel,
    roast: c.roast,
  }));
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
        room.phase !== 'SETUP_DEAL' &&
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
        room.phase !== 'SETUP_DEAL' &&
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
      myTabooKeyword: selfPlayer.tabooKeyword,
      canSubmitTabooKeyword: room.phase === 'SETUP_DEAL' && selfPlayer.tabooKeyword === null,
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
          text: `🎯 ${p.name}（${ROLE_DEFINITIONS[p.roleId].name}）暗中完成了秘密任务：${formatRoleQuestDesc(p.roleId, room.config.goalTileIndex)}`,
        });
      }
      if (p.tabooKeyword) {
        debrief.push({
          id: `taboo_${p.id}`,
          category: 'taboo',
          text: `🚨 禁词揭秘：${p.name} 开局暗设了全局禁词「${p.tabooKeyword}」`,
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
      ...(tile.hasMazeWall
        ? {
            mazeWallDurability:
              tile.mazeWallDurability && tile.mazeWallDurability > 0 ? tile.mazeWallDurability : 1,
          }
        : {}),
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
    activeTabooKeywordCount: room.players.filter((p) => p.tabooKeyword !== null).length,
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
    ...(room.phase === 'GAME_OVER'
      ? {
          gameOverStandings: buildGameOverStandings(room),
          matchAwards: buildMatchAwards(room),
        }
      : {}),
    logs: room.logs.slice(-45),
    chat: room.chat.slice(-45),
  };
}
