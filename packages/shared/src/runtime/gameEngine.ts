import {
  ACCUSATION_COST,
  DEFAULT_ACTION_BEAM_DURATION_MS,
  ELDER_THUNDER_DAMAGE,
  FRAGMENTS_PER_MARK,
  type ActionBeamScope,
  type ActionBeamSourceType,
  type ActionBeamVfx,
  type ActionBeamView,
  type BribeDemand,
  type CardInstance,
  type GameLogEntry,
  type RoleId,
  type RoomConfig,
  type SoloLessonId,
} from '../types/game.js';
import type { GameActionPayload, RoomConfigUpdatePayload } from '../types/protocol.js';
import { ALL_DARE_IDS, DARE_CONTRACTS, PARTY_TRUTH_QUESTIONS, type DareContractId } from '../data/dares.js';
import { ALL_HIDDEN_ATTACK_IDS, HIDDEN_ATTACK_POOL, type HiddenAttackId } from '../data/hiddenAttacks.js';
import { BOARD_TILES, DEFAULT_MAX_ROUNDS, SUMMIT_TILE_INDEX } from '../data/boardMap.js';
import {
  createStarterDeck,
  SAFE_QTE_FALLBACK_OPTIONS,
  shuffleArray,
  WHY_QTE_PROMPTS,
  ZHANBO_LINES,
} from '../data/cards.js';
import {
  getMidwayQuestTileIndex,
  PLAYER_COLORS,
  ROLE_DEFINITIONS,
} from '../data/roles.js';
import {
  BOT_TABOO_KEYWORDS,
  buildFakeTruthWithCards,
  buildNextTruthDisclosure,
  canDiscardAllToDefend,
  computeTruthGoldReward,
  detectTabooKeywords,
  determineNextTimeOfDay,
  hasExhaustedAllTruthTiers,
  mapD20Result,
  normalizeTabooText,
  validateTabooKeyword,
} from '../rules/engineRules.js';
import type { ServerPlayerState, ServerRoomState } from './types.js';
import { createFinaleSession } from './minigames/index.js';
export interface EngineLogger {
  logOps?: (tag: string, fields: Record<string, string | number | boolean | undefined>) => void;
  logMatchAudit?: (roomCode: string, tag: string, fields: Record<string, string | number | boolean | undefined>) => void;
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteCount; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const BOT_NAMES = [
  'AI·诺澜学霸',
  'AI·吕小布',
  'AI·胡一菲',
  'AI·关谷神奇',
  'AI·陈美嘉',
  'AI·唐悠悠',
  'AI·曾小贤',
];

const UNO_ACCENT_HEX: Record<NonNullable<CardInstance['unoColor']>, string> = {
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22c55e',
  yellow: '#facc15',
};

const BASE_6_ROLES: RoleId[] = [
  'immortal_elder',
  'mage',
  'assassin',
  'demon_ranger',
  'thief',
  'demon_lord',
];

export interface EngineActionResult {
  ok: boolean;
  error?: string;
}

export class GameRoomEngine {
  public readonly state: ServerRoomState;
  private rng: () => number;
  private logger: EngineLogger;
  private lastBotStepMs = 0;

  constructor(
    roomCode: string,
    hostName: string,
    hostSocketId: string | null,
    rng: () => number = Math.random,
    logger: EngineLogger = {},
    hostAvatarUrl: string | null = null,
  ) {
    this.rng = rng;
    this.logger = logger;
    const defaultConfig: RoomConfig = {
      maxPlayers: 6,
      enableKunlunSlave: true,
      enablePartyTruthDare: false,
      enableSandbox: false,
      botSpeed: 'normal',
      preferredFinale: 'random',
      maxRounds: DEFAULT_MAX_ROUNDS,
      turnTimeoutSec: 0,
      nightTimeoutSec: 0,
      tutorialLesson: null,
      goalTileIndex: SUMMIT_TILE_INDEX,
      progressivePacing: true,
    };

    const host = this.createPlayer(hostName, hostSocketId, true, false, 0, hostAvatarUrl);

    const tiles: ServerRoomState['tiles'] = {};
    for (const t of BOARD_TILES) {
      tiles[t.index] = {
        hasMazeWall: false,
        mazeWallDurability: 0,
        ownerPlayerId: null,
        hasDarkRift: false,
        darkRiftOwnerId: null,
        ghostPrankBy: null,
      };
    }

    this.state = {
      roomCode,
      createdAt: Date.now(),
      phase: 'LOBBY',
      round: 0,
      timeOfDay: 'DAY',
      consecutiveDays: 0,
      consecutiveNights: 0,
      turnDirection: 1,
      activePlayerIndex: 0,
      nextDayStartIndex: 0,
      dayFirstPlayerId: null,
      dayPlayersActedThisRound: new Set(),
      phaseDeadlineMs: null,
      pausedTurnRemainingMs: null,
      config: defaultConfig,
      players: [host],
      spectators: [],
      tiles,
      darkRiftBonusClaimedTiles: new Set(),
      deck: [],
      discard: [],
      activeInterrupt: null,
      pendingTileChoice: null,
      finaleGhostWindowUntilMs: null,
      alarmFlashUntilMs: 0,
      lastDiceRoll: null,
      lastActionBeam: null,
      lastZhanboLine: '房间已开启！凑齐 4–8 人（或点“一键补满 AI 机器人”）即可体验《开天辟地之大地的裂变》！',
      bribeBids: {},
      bribeHistory: [],
      bribeMazeTargetId: null,
      forcedNextTimeOfDay: null,
      preRolledNextTimeOfDay: null,
      preRolledTimeQueue: [],
      availableDares: [...ALL_DARE_IDS],
      finale: null,
      winnerIds: [],
      winReason: null,
      logs: [],
      chat: [],
    };
  }

  private createPlayer(
    name: string,
    socketId: string | null,
    isHost: boolean,
    isBot: boolean,
    colorIndex: number,
    avatarUrl: string | null = null,
  ): ServerPlayerState {
    return {
      id: `p_${randomHex(4)}`,
      name,
      avatarSeed: `${name}_${colorIndex}`,
      avatarUrl,
      reconnectToken: randomHex(12),
      socketId,
      isHost,
      isBot,
      isConnected: isBot || socketId !== null,
      isReady: isHost || isBot,
      isAlive: true,
      isGhost: false,
      roleId: 'immortal_elder',
      hp: 5,
      maxHp: 5,
      gold: 1,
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
      colorHex: PLAYER_COLORS[colorIndex % PLAYER_COLORS.length],
      nightSubmission: null,
      hasSubmittedBribe: false,
      hasSubmittedPact: false,
      hasSkippedWindow: false,
      dayHasActedPrimary: false,
      cardsPlayedThisTurn: 0,
      activePartyPrompt: null,
      hpHistory: [],
      deathSummary: null,
      lastGhostPrankRound: 0,
      totalGoldEarned: 0,
      whyTrapsTriggered: 0,
      thunderMisjudgeCount: 0,
      truthDefensesCount: 0,
      cardsPlayedCount: 0,
      damageDealt: 0,
      mazeWallsPlaced: 0,
      eliminatedRound: null,
      reachedFinale: false,
    };
  }

  private addGold(player: ServerPlayerState, amount: number): void {
    if (amount <= 0) return;
    player.gold += amount;
    player.totalGoldEarned += amount;
  }

  private placeMazeWall(
    tileIndex: number,
    placer?: ServerPlayerState,
  ): { durability: number; reinforced: boolean } {
    const dyn = this.state.tiles[tileIndex];
    const isMazeSlot = BOARD_TILES[tileIndex]?.type === 'maze_slot';
    const durability = isMazeSlot ? 2 : 1;
    if (dyn) {
      dyn.hasMazeWall = true;
      dyn.mazeWallDurability = Math.max(dyn.mazeWallDurability ?? 0, durability);
    }
    if (placer) {
      placer.mazeWallsPlaced += 1;
    }
    return { durability: dyn?.mazeWallDurability ?? durability, reinforced: isMazeSlot };
  }

  private getGoalTileIndex(): number {
    return Math.max(10, Math.min(SUMMIT_TILE_INDEX, this.state.config.goalTileIndex ?? SUMMIT_TILE_INDEX));
  }

  private getPhaseTimeoutMs(): number | null {
    const sec = this.state.config.turnTimeoutSec;
    return sec > 0 ? sec * 1000 : null;
  }

  private computeDeadline(now: number = Date.now()): number | null {
    const ms = this.getPhaseTimeoutMs();
    return ms !== null ? now + ms : null;
  }

  private checkPositionQuests(player: ServerPlayerState): void {
    const midwayIdx = getMidwayQuestTileIndex(this.getGoalTileIndex());
    if (player.position >= midwayIdx && player.roleId === 'demon_ranger') {
      this.incrementQuest(player, 1);
    }
    if (player.position >= midwayIdx && player.roleId === 'kunlun_slave' && player.hp >= 3) {
      this.incrementQuest(player, 1);
    }
  }

  private rollTimeOfDayForRound(
    targetRound: number,
    simDays: number,
    simNights: number,
  ): 'DAY' | 'NIGHT' {
    const lesson = this.state.config.tutorialLesson;
    if (lesson === 1) return 'DAY';
    if ((lesson === 2 || lesson === 3) && targetRound === 2) return 'NIGHT';
    const warmupDays =
      lesson === 2 || lesson === 3 ? 1 : this.state.config.progressivePacing ? 2 : 1;
    return determineNextTimeOfDay(targetRound, simDays, simNights, this.rng, warmupDays);
  }

  private ensurePreRolledPhases(count: number): Array<'DAY' | 'NIGHT'> {
    const queue = [...this.state.preRolledTimeQueue];
    const explicitFirst = this.state.forcedNextTimeOfDay ?? this.state.preRolledNextTimeOfDay;
    if (explicitFirst) {
      if (queue.length === 0) queue.push(explicitFirst);
      else queue[0] = explicitFirst;
    }

    let simDays = this.state.consecutiveDays;
    let simNights = this.state.consecutiveNights;
    for (let i = 0; i < count; i++) {
      let t: 'DAY' | 'NIGHT';
      if (i < queue.length) {
        t = queue[i];
      } else {
        t = this.rollTimeOfDayForRound(this.state.round + i + 1, simDays, simNights);
        queue.push(t);
      }
      if (t === 'NIGHT') {
        simNights += 1;
        simDays = 0;
      } else {
        simDays += 1;
        simNights = 0;
      }
    }

    this.state.preRolledTimeQueue = queue;
    this.state.preRolledNextTimeOfDay = queue[0] ?? null;
    return queue;
  }

  private isPactSummitBlocked(player: ServerPlayerState): boolean {
    if (!player.hasPact) return false;
    // If every surviving player has signed a pact, shatter the gate so games without a round cap cannot deadlock.
    return this.state.players.some((p) => p.isAlive && !p.hasPact);
  }

  private recordActionBeam(opts: {
    from: ServerPlayerState;
    to?: ServerPlayerState;
    targetScope: ActionBeamScope;
    extraTargetIds?: string[];
    fromTileIndex?: number;
    toTileIndex?: number;
    label: string;
    sourceType: ActionBeamSourceType;
    card?: CardInstance;
    vfx: ActionBeamVfx;
    icon: string;
    accentHex: string;
    actionVerb: string;
    effectSummary: string;
    detailText?: string;
    blockedBy?: 'shield' | 'pact_reflect';
    durationMs?: number;
  }): string {
    const id = `beam_${Date.now()}_${Math.floor(this.rng() * 100000)}`;
    const toPlayer = opts.to ?? opts.from;
    this.state.lastActionBeam = {
      id,
      fromPlayerId: opts.from.id,
      fromPlayerName: opts.from.name,
      toPlayerId: toPlayer.id,
      ...(opts.to ? { toPlayerName: opts.to.name } : {}),
      targetScope: opts.targetScope,
      ...(opts.extraTargetIds && opts.extraTargetIds.length > 0
        ? { extraTargetIds: [...opts.extraTargetIds] }
        : {}),
      fromTileIndex: opts.fromTileIndex ?? opts.from.position,
      toTileIndex: opts.toTileIndex ?? toPlayer.position,
      label: opts.label,
      sourceType: opts.sourceType,
      ...(opts.card
        ? {
            cardFamily: opts.card.family,
            cardKind: opts.card.kind,
            ...(opts.card.suit ? { cardSuit: opts.card.suit } : {}),
            ...(opts.card.rank !== undefined ? { cardRank: opts.card.rank } : {}),
            ...(opts.card.unoColor ? { cardUnoColor: opts.card.unoColor } : {}),
          }
        : {}),
      vfx: opts.vfx,
      icon: opts.icon,
      accentHex: opts.accentHex,
      colorHex: opts.accentHex,
      actionVerb: opts.actionVerb,
      effectSummary: opts.effectSummary,
      ...(opts.detailText ? { detailText: opts.detailText } : {}),
      ...(opts.blockedBy ? { blockedBy: opts.blockedBy } : {}),
      durationMs: opts.durationMs ?? DEFAULT_ACTION_BEAM_DURATION_MS,
      timestamp: Date.now(),
    };
    return id;
  }

  private attachBeamOutcome(
    beamId: string | undefined,
    outcomeText: string,
    outcomeTone: NonNullable<ActionBeamView['outcomeTone']> = 'info',
  ): void {
    if (!beamId || !this.state.lastActionBeam || this.state.lastActionBeam.id !== beamId) return;
    this.state.lastActionBeam = {
      ...this.state.lastActionBeam,
      outcomeText,
      outcomeTone,
    };
  }

  private ensureConnectedHost(preferred?: ServerPlayerState): void {
    const hasConnectedHumanHost = this.state.players.some((p) => !p.isBot && p.isConnected && p.isHost);
    if (hasConnectedHumanHost) return;
    const candidate =
      preferred && !preferred.isBot && preferred.isConnected
        ? preferred
        : this.state.players.find((p) => !p.isBot && p.isConnected);
    if (!candidate) return;
    for (const p of this.state.players) {
      p.isHost = p.id === candidate.id;
    }
    candidate.isReady = true;
    this.addLog(`👑 房主权限已自动移交至 ${candidate.name}！`, 'info', 'SYSTEM');
  }

  public configureSoloLesson(lesson: SoloLessonId): void {
    this.state.config.tutorialLesson = lesson;
    this.state.config.progressivePacing = true;
    this.state.config.enableKunlunSlave = false;
    this.state.config.botSpeed = 'normal';
    this.state.config.turnTimeoutSec = 0;

    if (lesson === 1) {
      this.state.config.maxPlayers = 4;
      this.state.config.goalTileIndex = 19; // 第 20 格冲线
      this.state.config.maxRounds = 0;
      this.state.config.preferredFinale = 'bacardi_guess';
      this.state.config.enableSandbox = false;
    } else if (lesson === 2) {
      this.state.config.maxPlayers = 4;
      this.state.config.goalTileIndex = 25; // 第 26 格冲线
      this.state.config.maxRounds = 0;
      this.state.config.preferredFinale = 'uno_bomb';
      this.state.config.enableSandbox = false;
    } else {
      this.state.config.maxPlayers = 6;
      this.state.config.goalTileIndex = 29; // 第 30 格冲线
      this.state.config.maxRounds = 0;
      this.state.config.preferredFinale = 'showdown';
      this.state.config.enableSandbox = true;
    }
  }

  public addLog(text: string, tone: GameLogEntry['tone'] = 'info', speaker: 'ZHANBO' | 'SYSTEM' = 'ZHANBO'): void {
    this.state.logs.push({
      id: `log_${Date.now()}_${Math.floor(this.rng() * 100000)}`,
      round: this.state.round,
      timestamp: Date.now(),
      speaker,
      text,
      tone,
    });
    if (speaker === 'ZHANBO') {
      this.state.lastZhanboLine = text;
    }
  }

  public joinPlayer(
    name: string,
    socketId: string,
    reconnectToken?: string,
    asSpectator = false,
    avatarUrl?: string | null,
  ): { ok: boolean; error?: string; player?: ServerPlayerState; isSpectator?: boolean } {
    if (reconnectToken) {
      const existing = this.state.players.find((p) => p.reconnectToken === reconnectToken);
      if (existing) {
        existing.socketId = socketId;
        existing.isConnected = true;
        if (avatarUrl !== undefined) {
          existing.avatarUrl = avatarUrl;
        }
        this.ensureConnectedHost(existing);
        this.addLog(`${existing.name} 断线重连回到了茶几旁！`, 'info', 'SYSTEM');
        return { ok: true, player: existing, isSpectator: false };
      }
    }

    if (asSpectator || this.state.phase !== 'LOBBY') {
      const existingSpec = this.state.spectators.find((s) => s.socketId === socketId);
      if (!existingSpec) {
        this.state.spectators.push({
          id: `spec_${randomHex(3)}`,
          name,
          socketId,
        });
      }
      return { ok: true, isSpectator: true };
    }

    if (this.state.players.length >= this.state.config.maxPlayers) {
      return { ok: false, error: '房间已满，可以选择观战模式进入。' };
    }
    const cleanName = name.trim() || `玩家${this.state.players.length + 1}`;
    const player = this.createPlayer(cleanName, socketId, false, false, this.state.players.length, avatarUrl ?? null);
    this.state.players.push(player);
    this.addLog(`${player.name} 加入了客厅牌局！`, 'info', 'SYSTEM');
    return { ok: true, player, isSpectator: false };
  }

  public updatePlayerAvatar(playerId: string, avatarUrl: string | null): EngineActionResult {
    const p = this.state.players.find((x) => x.id === playerId);
    if (!p) return { ok: false, error: '玩家不存在' };
    if (p.isBot) return { ok: false, error: '无法修改 AI 机器人头像' };
    p.avatarUrl = avatarUrl;
    return { ok: true };
  }

  public handleDisconnect(socketId: string): void {
    const specIdx = this.state.spectators.findIndex((s) => s.socketId === socketId);
    if (specIdx >= 0) {
      this.state.spectators.splice(specIdx, 1);
      return;
    }

    const player = this.state.players.find((p) => p.socketId === socketId);
    if (!player) return;
    player.socketId = null;
    player.isConnected = false;
    this.addLog(`${player.name} 暂时断线，保留席位等待重连。`, 'info', 'SYSTEM');
    if (player.isHost) {
      const nextHost = this.state.players.find((p) => !p.isBot && p.isConnected && p.id !== player.id);
      if (nextHost) {
        player.isHost = false;
        nextHost.isHost = true;
        nextHost.isReady = true;
        this.addLog(`👑 原房主暂时离线，房主权限已自动移交至 ${nextHost.name}。`, 'info', 'SYSTEM');
      }
    }
  }

  public toggleReady(playerId: string): EngineActionResult {
    if (this.state.phase !== 'LOBBY') return { ok: false, error: '游戏已开始' };
    const p = this.state.players.find((x) => x.id === playerId);
    if (!p) return { ok: false, error: '玩家不存在' };
    p.isReady = !p.isReady;
    return { ok: true };
  }

  public updateConfig(requesterId: string, patch: RoomConfigUpdatePayload): EngineActionResult {
    if (this.state.phase !== 'LOBBY') return { ok: false, error: '开局后无法修改房间配置' };
    const host = this.state.players.find((p) => p.id === requesterId);
    if (!host?.isHost) return { ok: false, error: '仅房主可修改房间配置' };

    if (patch.maxPlayers !== undefined) {
      if (patch.maxPlayers < this.state.players.length) {
        return { ok: false, error: '人数上限不能小于当前房间人数' };
      }
      this.state.config.maxPlayers = patch.maxPlayers;
    }
    if (patch.enableKunlunSlave !== undefined) {
      this.state.config.enableKunlunSlave = patch.enableKunlunSlave;
    }
    if (patch.enablePartyTruthDare !== undefined) {
      this.state.config.enablePartyTruthDare = patch.enablePartyTruthDare;
    }
    if (patch.enableSandbox !== undefined) {
      this.state.config.enableSandbox = patch.enableSandbox;
    }
    if (patch.botSpeed !== undefined) {
      this.state.config.botSpeed = patch.botSpeed;
    }
    if (patch.preferredFinale !== undefined) {
      this.state.config.preferredFinale = patch.preferredFinale;
    }
    if (patch.maxRounds !== undefined) {
      this.state.config.maxRounds = patch.maxRounds;
    }
    if (patch.turnTimeoutSec !== undefined) {
      this.state.config.turnTimeoutSec = patch.turnTimeoutSec;
    }
    if (patch.progressivePacing !== undefined) {
      this.state.config.progressivePacing = patch.progressivePacing;
    }
    return { ok: true };
  }

  public addBot(requesterId: string): EngineActionResult {
    if (this.state.phase !== 'LOBBY') return { ok: false, error: '游戏已开始' };
    const host = this.state.players.find((p) => p.id === requesterId);
    if (!host?.isHost) return { ok: false, error: '仅房主可添加 AI 机器人' };
    if (this.state.players.length >= this.state.config.maxPlayers) {
      return { ok: false, error: '房间人数已满' };
    }
    const usedNames = new Set(this.state.players.map((p) => p.name));
    const botName =
      BOT_NAMES.find((n) => !usedNames.has(n)) ?? `AI·展博分身${this.state.players.length}`;
    const bot = this.createPlayer(botName, null, false, true, this.state.players.length);
    this.state.players.push(bot);
    return { ok: true };
  }

  public fillBots(requesterId: string): EngineActionResult {
    const host = this.state.players.find((p) => p.id === requesterId);
    if (!host?.isHost) return { ok: false, error: '仅房主可操作' };
    while (this.state.players.length < this.state.config.maxPlayers) {
      const res = this.addBot(requesterId);
      if (!res.ok) break;
    }
    return { ok: true };
  }

  public removeBot(requesterId: string): EngineActionResult {
    if (this.state.phase !== 'LOBBY') return { ok: false, error: '游戏已开始' };
    const host = this.state.players.find((p) => p.id === requesterId);
    if (!host?.isHost) return { ok: false, error: '仅房主可移除机器人' };
    for (let i = this.state.players.length - 1; i >= 0; i--) {
      if (this.state.players[i].isBot) {
        this.state.players.splice(i, 1);
        return { ok: true };
      }
    }
    return { ok: false, error: '当前没有 AI 机器人' };
  }

  public startGame(requesterId: string): EngineActionResult {
    if (this.state.phase !== 'LOBBY') return { ok: false, error: '游戏已在进行中' };
    const host = this.state.players.find((p) => p.id === requesterId);
    if (!host?.isHost) return { ok: false, error: '仅房主可开始游戏' };
    if (this.state.players.length < 4) {
      return { ok: false, error: '至少需要 4 名玩家（可点击“一键补满 AI”）才能开局！' };
    }
    const notReady = this.state.players.find((p) => !p.isReady && !p.isHost && !p.isBot);
    if (notReady) {
      return { ok: false, error: `玩家 ${notReady.name} 尚未准备` };
    }

    const count = this.state.players.length;
    let rolePool: RoleId[] = [];
    if (count === 4) {
      rolePool = ['immortal_elder', 'assassin', 'demon_ranger', 'demon_lord'];
    } else if (count === 5) {
      rolePool = ['immortal_elder', 'mage', 'assassin', 'demon_ranger', 'demon_lord'];
    } else if (count === 6) {
      rolePool = this.state.config.enableKunlunSlave
        ? ['immortal_elder', 'mage', 'assassin', 'demon_ranger', 'demon_lord', 'kunlun_slave']
        : [...BASE_6_ROLES];
    } else if (count === 7) {
      rolePool = [...BASE_6_ROLES, 'kunlun_slave'];
    } else {
      rolePool = [...BASE_6_ROLES, 'kunlun_slave', 'assassin'];
    }
    rolePool = shuffleArray(rolePool, this.rng);

    this.state.logs = [];
    this.state.chat = [];
    this.state.deck = createStarterDeck(this.rng);
    this.state.discard = [];
    this.state.lastDiceRoll = null;
    this.state.lastActionBeam = null;
    this.state.pausedTurnRemainingMs = null;
    this.state.round = 0;
    this.state.consecutiveDays = 0;
    this.state.consecutiveNights = 0;
    this.state.turnDirection = 1;
    this.state.nextDayStartIndex = 0;
    this.state.dayFirstPlayerId = null;
    this.state.winnerIds = [];
    this.state.winReason = null;
    this.state.activeInterrupt = null;
    this.state.pendingTileChoice = null;
    this.state.finaleGhostWindowUntilMs = null;
    this.state.darkRiftBonusClaimedTiles.clear();
    this.state.bribeBids = {};
    this.state.bribeHistory = [];
    this.state.bribeMazeTargetId = null;
    this.state.forcedNextTimeOfDay = null;
    this.state.preRolledNextTimeOfDay = null;
    this.state.preRolledTimeQueue = [];
    this.state.finale = null;
    this.state.availableDares = shuffleArray([...ALL_DARE_IDS], this.rng).slice(0, 3);

    for (const tileIdx of Object.keys(this.state.tiles)) {
      this.state.tiles[Number(tileIdx)] = {
        hasMazeWall: false,
        mazeWallDurability: 0,
        ownerPlayerId: null,
        hasDarkRift: false,
        darkRiftOwnerId: null,
        ghostPrankBy: null,
      };
    }

    const lesson = this.state.config.tutorialLesson;
    this.state.players.forEach((p, idx) => {
      const roleId = rolePool[idx];
      const roleDef = ROLE_DEFINITIONS[roleId];
      p.roleId = roleId;
      p.maxHp = roleDef.initialHp;
      p.hp = roleDef.initialHp;
      p.gold = !p.isBot && lesson === 3 ? 5 : !p.isBot && lesson === 2 ? 3 : 2;
      p.position = 0;
      p.isAlive = true;
      p.isGhost = false;
      p.hand = this.drawCards(4);
      p.hiddenAttacks = [];
      p.pendingPactChoices = null;
      p.kunlunEnergy = roleId === 'kunlun_slave' ? 1 : 0;
      p.truthDisclosures = [];
      p.fakeRevealedCards = [];
      p.inspectedRoles = {};
      p.peekedNextTimeOfDay = null;
      p.peekedForecast = [];
      p.hasRiggedDraw = false;
      p.hasVisitedAltar = false;
      p.markFragments = 0;
      p.accusedThisTurn = false;
      p.daredThisTurn = false;
      p.nightArmorReady = roleId === 'demon_lord';
      p.elderThunderCooldown = 0;
      p.rangerNightSkillCooldown = 0;
      p.questProgress = 0;
      p.questCompleted = false;
      p.isTipsy = false;
      p.isCursedDice = false;
      p.dicePenalty = 0;
      p.chatMutedUntilRound = 0;
      p.isRooted = false;
      p.isSilencedCards = false;
      p.hasShield = false;
      p.hasPactReflect = false;
      p.hasPactRevive = false;
      p.hasSummitMark = false;
      p.hasPact = false;
      p.usedElderAlarmImmunity = false;
      p.tabooKeyword = null;
      p.roleExposedPublicly = false;
      p.nightSubmission = null;
      p.hasSubmittedBribe = false;
      p.hasSubmittedPact = false;
      p.hasSkippedWindow = false;
      p.dayHasActedPrimary = false;
      p.cardsPlayedThisTurn = 0;
      p.activePartyPrompt = null;
      p.hpHistory = [];
      p.deathSummary = null;
      p.lastGhostPrankRound = 0;
      p.totalGoldEarned = 0;
      p.whyTrapsTriggered = 0;
      p.thunderMisjudgeCount = 0;
      p.truthDefensesCount = 0;
      p.cardsPlayedCount = 0;
      p.damageDealt = 0;
      p.mazeWallsPlaced = 0;
      p.eliminatedRound = null;
      p.reachedFinale = false;
    });

    // Ensure structured teaching hands in Solo Lessons 1 & 2
    const ensureCardInHand = (player: ServerPlayerState, kind: CardInstance['kind']) => {
      if (player.hand.some((c) => c.kind === kind)) return;
      const idx = this.state.deck.findIndex((c) => c.kind === kind);
      if (idx >= 0) {
        const [pulled] = this.state.deck.splice(idx, 1);
        const replaced = player.hand.pop();
        if (replaced) this.state.deck.push(replaced);
        player.hand.unshift(pulled);
      }
    };
    const humanPlayer = this.state.players.find((p) => !p.isBot);
    const botPlayers = this.state.players.filter((p) => p.isBot);
    if (lesson === 1 && humanPlayer) {
      ensureCardInHand(humanPlayer, 'poker_strike');
      ensureCardInHand(humanPlayer, 'chaos_treasure');
      if (botPlayers[0]) ensureCardInHand(botPlayers[0], 'poker_strike');
      if (botPlayers[1]) ensureCardInHand(botPlayers[1], 'chaos_why_trap');
    } else if (lesson === 2 && humanPlayer) {
      ensureCardInHand(humanPlayer, 'poker_strike');
    }

    const humans = this.state.players.filter((p) => !p.isBot).length;
    const bots = this.state.players.length - humans;
    this.logger.logOps?.('GAME:START', {
      room: this.state.roomCode,
      players: this.state.players.length,
      humans,
      bots,
      sandbox: this.state.config.enableSandbox,
      party: this.state.config.enablePartyTruthDare,
    });

    // AI bots secretly lock in their >=3-char taboo keywords immediately on match start
    for (const p of this.state.players) {
      if (p.isBot) {
        p.tabooKeyword = this.pickBotTabooKeyword();
      }
    }

    if (this.state.players.every((p) => p.tabooKeyword !== null)) {
      this.finalizeTabooSetupAndBeginMatch();
    } else {
      this.state.phase = 'SETUP_DEAL';
      this.state.phaseDeadlineMs = this.computeDeadline(Date.now());
      this.addLog(
        '🚨 开局禁词录入！请每位玩家暗中设定 1 个至少 3 个字的全局禁词，全员锁定后自动开启第 1 轮！',
        'gold',
        'ZHANBO',
      );
    }
    return { ok: true };
  }

  private pickBotTabooKeyword(): string {
    const used = new Set(
      this.state.players
        .map((p) => (p.tabooKeyword ? normalizeTabooText(p.tabooKeyword) : ''))
        .filter(Boolean),
    );
    const available = BOT_TABOO_KEYWORDS.filter((kw) => !used.has(normalizeTabooText(kw)));
    const pool = available.length > 0 ? available : BOT_TABOO_KEYWORDS;
    return pool[Math.floor(this.rng() * pool.length)];
  }

  public getActiveTabooKeywords(): string[] {
    return this.state.players
      .map((p) => p.tabooKeyword)
      .filter((kw): kw is string => typeof kw === 'string' && kw.trim().length > 0);
  }

  private finalizeTabooSetupAndBeginMatch(): void {
    const lesson = this.state.config.tutorialLesson;
    const introLine =
      lesson === 1
        ? '🎓【第一课·跑图与红警报】只需先掷 D20 跑图、再打混装手牌坑人，率先冲到第 20 格即开启【冰锐盲猜】终局！'
        : lesson === 2
          ? '🎓【第二课·黑夜与识人】第 2 轮将触发黑桃停电夜！记得用 2 元宝点击左侧头像指认身份合成【登顶印记】，冲向第 26 格！'
          : lesson === 3
            ? '🎓【第三课·契约与掀桌】6 人完全体混战！你已带满 5 元宝可体验大冒险，第 2 轮末将开启【贿赂与神鬼契约密室】，冲向第 30 格！'
            : ZHANBO_LINES.gameStart;
    this.addLog(introLine, 'gold', 'ZHANBO');
    const totalKeywords = this.getActiveTabooKeywords().length;
    this.addLog(
      `🔒 全员 ${totalKeywords} 个隐藏全局禁词已生效！聊天室触发任意玩家的禁词都将拉响红警报并罚喝冰锐！`,
      'alarm',
      'SYSTEM',
    );
    this.startNextRound();
  }

  private submitTabooKeyword(player: ServerPlayerState, rawKeyword: string): EngineActionResult {
    if (this.state.phase !== 'SETUP_DEAL') {
      return { ok: false, error: '当前不在开局禁词录入阶段' };
    }
    if (player.tabooKeyword !== null) {
      return { ok: false, error: '你已锁定本局禁词，正在等待其他玩家提交' };
    }
    const validated = validateTabooKeyword(rawKeyword);
    if (!validated.ok) {
      return { ok: false, error: validated.error };
    }
    player.tabooKeyword = validated.keyword;
    this.addLog(`🔒 ${player.name} 已暗中锁定本局全局禁词！`, 'info', 'SYSTEM');

    if (this.state.players.every((p) => p.tabooKeyword !== null)) {
      this.finalizeTabooSetupAndBeginMatch();
    }
    return { ok: true };
  }

  public restartToLobby(requesterId: string): EngineActionResult {
    const host = this.state.players.find((p) => p.id === requesterId);
    if (!host?.isHost) return { ok: false, error: '仅房主可重开房间' };
    this.state.logs = [];
    this.state.chat = [];
    this.state.phase = 'LOBBY';
    this.state.round = 0;
    this.state.activeInterrupt = null;
    this.state.pendingTileChoice = null;
    this.state.finaleGhostWindowUntilMs = null;
    this.state.darkRiftBonusClaimedTiles.clear();
    this.state.nextDayStartIndex = 0;
    this.state.dayFirstPlayerId = null;
    this.state.finale = null;
    this.state.winnerIds = [];
    this.state.winReason = null;
    this.state.lastActionBeam = null;
    this.state.bribeBids = {};
    this.state.bribeHistory = [];
    this.state.bribeMazeTargetId = null;
    this.state.forcedNextTimeOfDay = null;
    this.state.preRolledNextTimeOfDay = null;
    this.state.preRolledTimeQueue = [];
    this.state.phaseDeadlineMs = null;
    this.state.pausedTurnRemainingMs = null;
    this.state.config.tutorialLesson = null;
    this.state.config.goalTileIndex = SUMMIT_TILE_INDEX;
    for (const p of this.state.players) {
      p.isReady = p.isHost || p.isBot;
      p.hpHistory = [];
      p.deathSummary = null;
      p.lastGhostPrankRound = 0;
      p.peekedNextTimeOfDay = null;
      p.peekedForecast = [];
      p.fakeRevealedCards = [];
      p.elderThunderCooldown = 0;
      p.rangerNightSkillCooldown = 0;
      p.daredThisTurn = false;
      p.dicePenalty = 0;
      p.chatMutedUntilRound = 0;
      p.hasSubmittedBribe = false;
      p.hasSubmittedPact = false;
      p.tabooKeyword = null;
      p.totalGoldEarned = 0;
      p.whyTrapsTriggered = 0;
      p.thunderMisjudgeCount = 0;
      p.truthDefensesCount = 0;
      p.cardsPlayedCount = 0;
      p.damageDealt = 0;
      p.mazeWallsPlaced = 0;
      p.eliminatedRound = null;
      p.reachedFinale = false;
    }
    this.addLog('房主已重置牌桌，准备开启新一局！', 'info', 'SYSTEM');
    return { ok: true };
  }

  private drawCards(count: number, preferStratagem = false): CardInstance[] {
    const out: CardInstance[] = [];
    for (let i = 0; i < count; i++) {
      if (this.state.deck.length === 0) {
        if (this.state.discard.length > 0) {
          this.state.deck = shuffleArray(this.state.discard, this.rng);
          this.state.discard = [];
          this.addLog('公共牌堆摸空，AI 展博把弃牌堆重新洗成一摞！', 'info', 'ZHANBO');
        } else {
          this.state.deck = createStarterDeck(this.rng);
        }
      }
      let c: CardInstance | undefined;
      if (preferStratagem && i === 0) {
        const idx = this.state.deck.findIndex(
          (card) => card.family === 'stratagem' || card.kind === 'uno_wild' || card.kind === 'chaos_treasure',
        );
        if (idx >= 0) {
          [c] = this.state.deck.splice(idx, 1);
        }
      }
      if (!c) c = this.state.deck.pop();
      if (c) {
        delete c.revealedUntilRound;
        out.push(c);
      }
    }
    return out;
  }

  private getMaxHandSize(_player: ServerPlayerState): number {
    return 6;
  }

  private canPlayerOpenPact(player: ServerPlayerState): boolean {
    if (!player.isAlive || player.hasPact) return false;
    const minRound = this.state.config.tutorialLesson === 3 ? 2 : 3;
    return player.hasVisitedAltar || player.hp <= 3 || this.state.round >= minRound;
  }

  private shouldOpenChamberAtRoundEnd(): boolean {
    const lesson = this.state.config.tutorialLesson;
    if (lesson === 1 || lesson === 2) return false;
    if (lesson === 3) {
      return this.state.round >= 2 && this.state.round % 2 === 0;
    }
    if (!this.state.config.progressivePacing) {
      return this.state.round >= 2;
    }
    // Progressive pacing: first chamber at end of Round 4, then every 3 rounds (4, 7, 10, 13, 16)
    return this.state.round >= 4 && (this.state.round - 4) % 3 === 0;
  }

  private finishRoundTransition(now: number = Date.now()): void {
    if (this.checkVictory()) return;
    if (this.shouldOpenChamberAtRoundEnd()) {
      this.openBribeAndPactWindow(now);
    } else {
      this.startNextRound(now);
    }
  }

  private trimHandToMax(player: ServerPlayerState): void {
    const max = this.getMaxHandSize(player);
    while (player.hand.length > max) {
      // Discard oldest card from front so newly acquired reward cards at the tail are protected!
      const removed = player.hand.shift();
      if (removed) this.state.discard.push(removed);
    }
  }

  private openBribeAndPactWindow(now: number = Date.now()): void {
    if (this.checkVictory()) return;

    // Pre-roll the next 3 rounds so PEEK_NEXT_PHASE reveals genuinely secret future rounds (R+2 & R+3)
    // beyond the round (R+1) that starts immediately when the chamber resolves!
    this.ensurePreRolledPhases(3);

    this.state.phase = 'BRIBE_AND_PACT_WINDOW';
    this.state.pendingTileChoice = null;
    this.state.phaseDeadlineMs = this.computeDeadline(now);
    this.state.bribeBids = {};
    for (const p of this.state.players) {
      p.peekedForecast = p.peekedForecast.filter((f) => f.round > this.state.round);
      p.peekedNextTimeOfDay = p.peekedForecast[0]?.timeOfDay ?? null;
      p.hasSubmittedBribe = false;
      p.hasSubmittedPact = false;
      // Auto-skip broke players who can neither bribe nor sign pact so 8-player tables don't stall
      const hasActionableOption = p.isAlive && (p.gold >= 1 || this.canPlayerOpenPact(p));
      p.hasSkippedWindow = !hasActionableOption;
    }
    const anyoneCanAct = this.state.players.some((p) => p.isAlive && !p.hasSkippedWindow);
    if (!anyoneCanAct) {
      this.resolveBribeWindowAndStartNextRound(now);
      return;
    }
    if (this.state.round === 4 && this.state.config.progressivePacing && !this.state.config.tutorialLesson) {
      this.addLog(
        '⛩️ 【阶段解锁 · 轮间密室】暗拍贿赂 AI 展博与神鬼契约祭坛现已开启（后续每 3 轮开启 1 次）！',
        'gold',
        'ZHANBO',
      );
    } else {
      this.addLog(`【暗拍贿赂 & 神鬼契约窗口】${ZHANBO_LINES.bribeOpen}`, 'gold', 'ZHANBO');
    }
  }

  private resolveBribeWindowAndStartNextRound(now: number = Date.now()): void {
    // Resolve secret bribe auction atomically at window close (so mid-window wealth never leaks!)
    const entries = Object.entries(this.state.bribeBids);
    if (entries.length > 0) {
      const maxAmount = Math.max(...entries.map(([, bid]) => bid.amount));
      const topTied = entries.filter(([, bid]) => bid.amount === maxAmount);
      const chosenTopIdx = Math.floor(this.rng() * topTied.length);
      const [winnerId, winBid] = topTied[chosenTopIdx];
      const winner = this.state.players.find((p) => p.id === winnerId && p.isAlive);

      // Deduct net cost (half of actual effectiveCost refunded, rounded down) for losing bidders
      for (const [loserId, loseBid] of entries) {
        if (loserId === winnerId) continue;
        const loser = this.state.players.find((p) => p.id === loserId);
        if (loser) {
          const refund = Math.floor(loseBid.effectiveCost / 2);
          const netCost = Math.max(0, loseBid.effectiveCost - refund);
          loser.gold = Math.max(0, loser.gold - netCost);
        }
      }

      if (winner) {
        winner.gold = Math.max(0, winner.gold - winBid.effectiveCost);
        if (winBid.demand === 'CONTROL_MAZE') {
          this.state.bribeMazeTargetId =
            winBid.targetPlayerId ?? this.pickLeadingOpponent(winner.id)?.id ?? null;
        } else if (winBid.demand === 'PEEK_NEXT_PHASE') {
          const queue = this.ensurePreRolledPhases(3);
          // queue[0] is about to start publicly in startNextRound() (round + 1);
          // grant winner true secret intel for the TWO upcoming secret rounds (round + 2 and round + 3)!
          winner.peekedForecast = [
            { round: this.state.round + 2, timeOfDay: queue[1] },
            { round: this.state.round + 3, timeOfDay: queue[2] },
          ];
          winner.peekedNextTimeOfDay = queue[1];
        } else if (winBid.demand === 'RIG_DRAW') {
          winner.hasRiggedDraw = true;
        }
        this.state.bribeHistory.push({
          round: this.state.round,
          playerName: winner.name,
          demand: winBid.demand,
          amount: winBid.amount,
        });
        this.addLog(ZHANBO_LINES.bribeWin, 'gold', 'ZHANBO');
      }
    }

    this.state.bribeBids = {};
    for (const p of this.state.players) {
      p.pendingPactChoices = null;
      p.hasSubmittedBribe = false;
      p.hasSubmittedPact = false;
      p.hasSkippedWindow = false;
    }

    this.startNextRound(now);
  }

  private startNextRound(now: number = Date.now()): void {
    if (this.checkVictory()) return;

    this.state.round += 1;
    this.state.pendingTileChoice = null;
    if (this.state.config.maxRounds > 0 && this.state.round > this.state.config.maxRounds) {
      this.finishByMaxRounds();
      return;
    }

    // Refresh 3 dare contract choices for this round
    this.state.availableDares = shuffleArray([...ALL_DARE_IDS], this.rng).slice(0, 3);

    const lesson = this.state.config.tutorialLesson;
    const queuedNext =
      this.state.preRolledTimeQueue.length > 0 ? this.state.preRolledTimeQueue.shift()! : null;
    let nextTime: 'DAY' | 'NIGHT';
    if (lesson === 1) {
      nextTime = 'DAY';
    } else if ((lesson === 2 || lesson === 3) && this.state.round === 2 && !this.state.forcedNextTimeOfDay) {
      nextTime = 'NIGHT';
    } else {
      nextTime =
        this.state.forcedNextTimeOfDay ??
        this.state.preRolledNextTimeOfDay ??
        queuedNext ??
        this.rollTimeOfDayForRound(
          this.state.round,
          this.state.consecutiveDays,
          this.state.consecutiveNights,
        );
    }
    this.state.forcedNextTimeOfDay = null;
    this.state.preRolledNextTimeOfDay = this.state.preRolledTimeQueue[0] ?? null;
    this.state.timeOfDay = nextTime;

    // Prune already-started round forecasts and expired fake revealed cards
    for (const p of this.state.players) {
      p.peekedForecast = p.peekedForecast.filter((f) => f.round > this.state.round);
      p.peekedNextTimeOfDay = p.peekedForecast[0]?.timeOfDay ?? null;
      p.fakeRevealedCards = p.fakeRevealedCards.filter((f) => f.revealedUntilRound >= this.state.round);
    }

    if (nextTime === 'NIGHT') {
      this.state.consecutiveNights += 1;
      this.state.consecutiveDays = 0;
      this.state.phase = 'NIGHT_ACTION';
      this.state.dayFirstPlayerId = null;
      this.state.phaseDeadlineMs = this.computeDeadline(now);
      for (const p of this.state.players) {
        p.nightSubmission = null;
      }
      if (this.state.round === 3 && this.state.config.progressivePacing && !lesson) {
        this.addLog(
          '🌙 【阶段解锁 · 黑桃黑夜】热身结束！全楼停电，各隐藏职业的夜间专属技能正式觉醒！',
          'night',
          'ZHANBO',
        );
      } else {
        this.addLog(`【第 ${this.state.round} 轮 · 黑桃黑夜】${ZHANBO_LINES.nightFall}`, 'night', 'ZHANBO');
      }
    } else {
      this.state.consecutiveDays += 1;
      this.state.consecutiveNights = 0;
      this.state.dayPlayersActedThisRound.clear();
      const starterIdx = this.findNextClockwiseAliveIndex(this.state.nextDayStartIndex);
      this.state.activePlayerIndex = starterIdx;
      this.state.dayFirstPlayerId = this.state.players[starterIdx]?.id ?? null;
      this.state.nextDayStartIndex = (starterIdx + 1) % this.state.players.length;
      this.beginDayTurnForActivePlayer(now);
      const starterName = this.state.players[starterIdx]?.name;
      this.addLog(
        `【第 ${this.state.round} 轮 · 红桃白天】${starterName ? `本轮由 ${starterName} 先手！` : ''}${ZHANBO_LINES.dayBreak}`,
        'info',
        'ZHANBO',
      );
    }

    if (this.state.config.maxRounds > 0 && this.state.round === this.state.config.maxRounds) {
      this.addLog(
        `⏳ 本轮为房主设定的最后 1 轮（第 ${this.state.round}/${this.state.config.maxRounds} 轮），本轮结束后若无人登顶将直接开启【飞跃创界山】终局！`,
        'gold',
        'ZHANBO',
      );
    }
  }

  private findNextClockwiseAliveIndex(startIndex: number): number {
    const n = this.state.players.length;
    for (let offset = 0; offset < n; offset++) {
      const idx = (startIndex + offset) % n;
      if (this.state.players[idx].isAlive) return idx;
    }
    return 0;
  }

  private beginDayTurnForActivePlayer(now: number = Date.now()): void {
    if (this.checkVictory()) return;
    const p = this.state.players[this.state.activePlayerIndex];
    if (!p || !p.isAlive) {
      this.advanceDayTurn(now);
      return;
    }
    this.state.phase = 'DAY_TURN_MAIN';
    this.state.pendingTileChoice = null;
    this.state.pausedTurnRemainingMs = null;
    this.state.phaseDeadlineMs = this.computeDeadline(now);
    p.dayHasActedPrimary = false;
    p.accusedThisTurn = false;
    p.daredThisTurn = false;
    p.cardsPlayedThisTurn = 0;
    p.activePartyPrompt = null;

    // If player won RIG_DRAW bribe, silently reward 1 premium card at turn start!
    if (p.hasRiggedDraw) {
      p.hasRiggedDraw = false;
      p.hand.push(...this.drawCards(1, true));
    }
  }

  private advanceDayTurn(now: number = Date.now()): void {
    if (this.checkVictory()) return;
    const current = this.state.players[this.state.activePlayerIndex];
    if (current) {
      // Auto-skip any unanswered optional tile choice for alive players; just clear if dead so ghosts never draw cards!
      if (this.state.pendingTileChoice?.playerId === current.id) {
        if (current.isAlive) {
          this.handleTileChoice(current, 'skip');
        } else {
          this.state.pendingTileChoice = null;
        }
      }
      current.isRooted = false;
      current.isSilencedCards = false;
      this.trimHandToMax(current);
      this.state.dayPlayersActedThisRound.add(current.id);
    }

    const alivePlayers = this.state.players.filter((p) => p.isAlive);
    const allActed = alivePlayers.every((p) => this.state.dayPlayersActedThisRound.has(p.id));
    if (allActed) {
      this.finishRoundTransition(now);
      return;
    }

    const n = this.state.players.length;
    for (let step = 1; step <= n; step++) {
      const nextIdx = (this.state.activePlayerIndex + step * this.state.turnDirection + n * 10) % n;
      const cand = this.state.players[nextIdx];
      if (cand.isAlive && !this.state.dayPlayersActedThisRound.has(cand.id)) {
        this.state.activePlayerIndex = nextIdx;
        this.beginDayTurnForActivePlayer(now);
        return;
      }
    }
    this.finishRoundTransition(now);
  }

  public handleAction(playerId: string, action: GameActionPayload): EngineActionResult {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: '玩家不存在' };
    if (this.state.phase === 'GAME_OVER') return { ok: false, error: '本局已结束' };

    if (action.type === 'SET_BOT_SPEED') {
      if (!player.isHost) return { ok: false, error: '仅房主可调节 AI 节奏' };
      this.state.config.botSpeed = action.speed;
      this.lastBotStepMs = 0;
      return { ok: true };
    }

    if (this.state.phase === 'SETUP_DEAL') {
      if (action.type === 'SUBMIT_TABOO_KEYWORD') {
        return this.submitTabooKeyword(player, action.keyword);
      }
      return { ok: false, error: '当前正在开局禁词录入阶段，请先提交至少 3 个字的全局禁词' };
    }

    if (action.type === 'SANDBOX_CMD') {
      if (!this.state.config.enableSandbox || !player.isHost) {
        return { ok: false, error: '仅沙盒测试模式的房主可使用调试指令' };
      }
      return this.handleSandboxCommand(player, action.cmd, action.finaleId);
    }

    if (action.type === 'SANDBOX_JUMP_TILE') {
      if (!this.state.config.enableSandbox || !player.isHost) {
        return { ok: false, error: '仅沙盒测试模式的房主可使用跳格指令' };
      }
      return this.handleSandboxJumpTile(player, action.tileIndex);
    }

    if (action.type === 'SANDBOX_SWITCH_ROLE') {
      if (!this.state.config.enableSandbox || !player.isHost) {
        return { ok: false, error: '仅沙盒测试模式的房主可使用切换职业指令' };
      }
      return this.handleSandboxSwitchRole(player, action.roleId);
    }

    if (this.state.phase === 'FINALE_MINIGAME' && this.state.finale) {
      if (action.type === 'FINALE_ACTION') {
        // Pass through full validated FINALE_ACTION payload (incl. SHOWDOWN_PEEK, UNO_GOLD_DEFUSE, BACARDI_SEAL_BOTTLE, targetPlayerId, bottleId)
        const res = this.state.finale.handleAction(
          player.id,
          action as unknown as Parameters<typeof this.state.finale.handleAction>[1],
        );
        if (res.log) this.addLog(res.log, 'gold', 'ZHANBO');
        this.checkFinaleCompletion(Date.now());
        return { ok: res.ok, error: res.error };
      }
      if (action.type === 'GHOST_INTERFERE') {
        const res = this.state.finale.handleGhostInterfere(player.id, action);
        if (res.log) this.addLog(res.log, 'alarm', 'ZHANBO');
        this.checkFinaleCompletion(Date.now());
        return { ok: res.ok, error: res.error };
      }
      return { ok: false, error: '当前正在进行【飞跃创界山】跨界决胜小游戏！' };
    }

    if (this.state.phase === 'INTERRUPT_RESPONSE' && this.state.activeInterrupt) {
      if (action.type === 'DEFEND_CHOICE') {
        return this.resolveDefendChoice(player, action.choice);
      }
      if (action.type === 'WHY_QTE_ANSWER') {
        return this.resolveWhyQte(player, action.optionId);
      }
      return { ok: false, error: '当前正在等待中断响应' };
    }

    if (this.state.phase === 'BRIBE_AND_PACT_WINDOW') {
      if (action.type === 'BRIBE_BID') {
        return this.handleBribeBid(player, action.amount, action.demand, action.targetPlayerId);
      }
      if (action.type === 'OPEN_PACT_ALTAR') {
        return this.handleOpenPactAltar(player);
      }
      if (action.type === 'SIGN_PACT_PICK') {
        return this.handleSignPactPick(player, action.chosenAttacks);
      }
      if (action.type === 'SKIP_WINDOW') {
        return this.handleSkipWindow(player);
      }
      return { ok: false, error: '当前是暗拍贿赂与神鬼契约窗口' };
    }

    if (this.state.phase === 'NIGHT_ACTION') {
      if (action.type !== 'NIGHT_SKILL') {
        return { ok: false, error: '黑夜阶段仅能执行夜间身份行动' };
      }
      return this.submitNightSkill(player, action.skillAction, action.targetPlayerId, action.targetTileIndex);
    }

    if (this.state.phase === 'DAY_TURN_MAIN') {
      if (action.type === 'GHOST_PLACE_PRANK') {
        return this.handleGhostPlacePrank(player, action.targetTileIndex);
      }
      const active = this.state.players[this.state.activePlayerIndex];
      if (active?.id !== player.id) {
        return { ok: false, error: '当前不是你的白天回合' };
      }
      if (!player.isAlive) return { ok: false, error: '你已化作场外幽灵' };

      switch (action.type) {
        case 'ACCUSE_ROLE':
          return this.accuseRole(player, action.targetPlayerId, action.roleId);
        case 'DAY_ROLL_D20':
          return this.handleDayRollD20(player);
        case 'DAY_DRAW_AND_PASS':
          return this.handleDayDraw(player);
        case 'PLAY_CARD':
          return this.handlePlayCard(
            player,
            action.cardUid,
            action.targetPlayerId,
            action.proxyPlayerId ?? action.secondaryTargetId,
          );
        case 'PLAY_HIDDEN_ATTACK':
          return this.handlePlayHiddenAttack(player, action.attackId, action.targetPlayerId);
        case 'KUNLUN_CASH_POWER':
          return this.handleKunlunCashPower(player, action.mode);
        case 'TRIGGER_GOLD_DARE':
          return this.handleTriggerGoldDare(player, action.targetPlayerId, action.dareId);
        case 'TILE_CHOICE':
          return this.handleTileChoice(player, action.choice);
        case 'DISCARD_HAND_CARD':
          return this.handleDiscardHandCard(player, action.cardUids);
        case 'END_DAY_TURN':
          if (!player.dayHasActedPrimary) {
            player.hand.push(...this.drawCards(2));
            player.dayHasActedPrimary = true;
            this.addLog(`${player.name} 放弃掷骰，摸取了 2 张混装手牌并结束回合。`, 'info', 'SYSTEM');
          }
          this.advanceDayTurn();
          return { ok: true };
        default:
          return { ok: false, error: '当前阶段不允许此操作' };
      }
    }

    return { ok: false, error: '无效的游戏阶段操作' };
  }

  private handleBribeBid(
    player: ServerPlayerState,
    amount: number,
    demand: BribeDemand,
    targetPlayerId?: string,
  ): EngineActionResult {
    if (!player.isAlive) return { ok: false, error: '阵亡玩家无法贿赂' };
    if (player.hasSkippedWindow) return { ok: false, error: '你已完成本轮密室操作' };
    if (player.hasSubmittedBribe || this.state.bribeBids[player.id]) {
      return { ok: false, error: '本轮你已经暗中塞过元宝了' };
    }
    const effectiveCost = player.roleId === 'thief' ? Math.max(1, Math.floor(amount * 0.7)) : amount;
    if (player.gold < effectiveCost) {
      return { ok: false, error: `你的金元宝不足（需 ${effectiveCost} 元宝）` };
    }

    // Defer gold deduction until chamber resolution so public wealth never leaks mid-auction!
    // Decoupled from hasSkippedWindow so player can BOTH bribe AND sign a pact before clicking Done/Skip!
    this.state.bribeBids[player.id] = { amount, effectiveCost, demand, targetPlayerId };
    player.hasSubmittedBribe = true;
    return { ok: true };
  }

  private handleOpenPactAltar(player: ServerPlayerState): EngineActionResult {
    if (!player.isAlive) return { ok: false, error: '阵亡玩家无法签约' };
    if (player.hasSkippedWindow) return { ok: false, error: '你已完成本轮密室操作' };
    if (player.hasPact || player.hasSubmittedPact) return { ok: false, error: '你已经签署过神鬼契约了' };
    if (!this.canPlayerOpenPact(player)) {
      return { ok: false, error: '需踩过【神鬼祭坛】、血量 ≤ 3 或到达解锁轮次后才可开启契约祭坛' };
    }
    if (!player.pendingPactChoices) {
      player.pendingPactChoices = shuffleArray([...ALL_HIDDEN_ATTACK_IDS], this.rng).slice(0, 4);
    }
    return { ok: true };
  }

  private handleSignPactPick(
    player: ServerPlayerState,
    chosenAttacks: HiddenAttackId[],
  ): EngineActionResult {
    if (!player.isAlive) return { ok: false, error: '阵亡玩家无法签约' };
    if (player.hasSkippedWindow) return { ok: false, error: '你已完成本轮密室操作' };
    if (player.hasPact || player.hasSubmittedPact) return { ok: false, error: '你已经签署过神鬼契约' };
    if (!player.pendingPactChoices) {
      return { ok: false, error: '请先开启神鬼祭坛抽取候选隐藏攻击' };
    }
    const unique = new Set(chosenAttacks);
    if (unique.size !== 2) return { ok: false, error: '请选择 2 个不同的隐藏攻击技能' };
    for (const id of unique) {
      if (!player.pendingPactChoices.includes(id)) {
        return { ok: false, error: '所选隐藏攻击不在候选列表中' };
      }
    }

    player.hasPact = true;
    player.hasPactRevive = true;
    player.hasSubmittedPact = true;
    player.hiddenAttacks = [...unique];
    player.pendingPactChoices = null;
    this.addLog(`${player.name} 踏入暗影祭坛！${ZHANBO_LINES.pactSigned}`, 'night', 'ZHANBO');
    const aliveAfterPact = this.state.players.filter((p) => p.isAlive);
    if (aliveAfterPact.length >= 2 && aliveAfterPact.every((p) => p.hasPact)) {
      this.addLog(
        '⛩️ 场上存活玩家已全员缔结【神鬼契约】，创界山终局门禁自动解除，任何人登顶即可开启决赛！',
        'gold',
        'ZHANBO',
      );
    }
    return { ok: true };
  }

  private handleSkipWindow(player: ServerPlayerState, now: number = Date.now()): EngineActionResult {
    if (!player.isAlive) return { ok: true };
    player.hasSkippedWindow = true;
    this.checkAllSkippedWindow(now);
    return { ok: true };
  }

  private checkAllSkippedWindow(now: number = Date.now()): void {
    if (this.state.phase !== 'BRIBE_AND_PACT_WINDOW') return;
    const allDone = this.state.players
      .filter((p) => p.isAlive)
      .every((p) => p.hasSkippedWindow);
    if (allDone) {
      this.resolveBribeWindowAndStartNextRound(now);
    }
  }

  private submitNightSkill(
    player: ServerPlayerState,
    skillAction: 'PRIMARY' | 'SECONDARY' | 'SKIP',
    targetPlayerId?: string,
    targetTileIndex?: number,
    now: number = Date.now(),
  ): EngineActionResult {
    if (!player.isAlive) return { ok: false, error: '阵亡玩家无法执行夜间技能' };
    if (player.nightSubmission) return { ok: false, error: '你本夜已提交行动' };

    if (player.roleId === 'immortal_elder' && skillAction === 'SECONDARY' && player.elderThunderCooldown > 0) {
      return {
        ok: false,
        error: `【天雷诛杀】冷却中（还需等待 ${player.elderThunderCooldown} 个黑夜），本夜请改用【天眼查验】或蛰伏`,
      };
    }

    if (player.roleId === 'demon_ranger' && skillAction !== 'SKIP' && player.rangerNightSkillCooldown > 0) {
      return {
        ok: false,
        error: `妖侠夜间身法冷却中（还需蛰伏 ${player.rangerNightSkillCooldown} 个黑夜）`,
      };
    }

    if (player.roleId === 'demon_lord' && skillAction !== 'SKIP' && targetTileIndex !== undefined) {
      const goalIdx = this.getGoalTileIndex();
      if (targetTileIndex < 1 || targetTileIndex >= goalIdx) {
        return {
          ok: false,
          error: `暗黑裂隙只能埋设在第 2 格至第 ${goalIdx} 格之间（索引 1..${goalIdx - 1}）`,
        };
      }
    }

    player.nightSubmission = { skillAction, targetPlayerId, targetTileIndex };

    const allSubmitted = this.state.players
      .filter((p) => p.isAlive)
      .every((p) => p.nightSubmission !== null);

    if (allSubmitted) {
      this.resolveNightPhase(now);
    }
    return { ok: true };
  }

  private resolveNightPhase(now: number = Date.now()): void {
    this.state.phase = 'NIGHT_RESOLVE';
    const alive = this.state.players.filter((p) => p.isAlive);
    const ordered = [...alive].sort(
      (a, b) => ROLE_DEFINITIONS[a.roleId].nightOrder - ROLE_DEFINITIONS[b.roleId].nightOrder,
    );

    const dawnSummary: string[] = [];
    const usedElderThunder = new Set<string>();
    const usedRangerSkill = new Set<string>();

    // Pre-apply Mage shields first so shield protects against Assassin same night
    for (const actor of ordered) {
      if (actor.roleId === 'mage' && actor.nightSubmission?.skillAction === 'PRIMARY') {
        const target =
          this.state.players.find((p) => p.id === actor.nightSubmission?.targetPlayerId && p.isAlive) ?? actor;
        target.hasShield = true;
        actor.hand.push(...this.drawCards(1));
        this.incrementQuest(actor, 1);
        dawnSummary.push('黑夜中闪烁着奥术微光，有人获得了法力护盾。');
      }
    }

    for (const actor of ordered) {
      if (!actor.isAlive) continue;
      const sub = actor.nightSubmission;
      if (!sub || sub.skillAction === 'SKIP') continue;

      const others = this.state.players.filter((p) => p.isAlive && p.id !== actor.id);
      const target =
        others.find((p) => p.id === sub.targetPlayerId) ??
        others[Math.floor(this.rng() * others.length)];

      this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:NIGHT_STEP', {
        r: this.state.round,
        actor: actor.name,
        role: actor.roleId,
        action: sub.skillAction,
        target: target?.name ?? 'none',
      });

      let completedNightTask = true;

      switch (actor.roleId) {
        case 'assassin': {
          if (target) {
            if (target.hasShield) {
              target.hasShield = false;
              dawnSummary.push(`黑夜刀光一闪，${target.name} 的法力护盾挡下了致命暗杀！`);
            } else {
              const damage = target.nightArmorReady ? 1 : 2;
              target.nightArmorReady = false;
              this.applyDamage(target, damage, '黑夜杀手暗杀', actor);
              this.incrementQuest(actor, 1);
              dawnSummary.push(`昨夜寒光乍现，${target.name} 在睡梦中惨遭暗袭！`);
            }
          }
          break;
        }
        case 'demon_ranger': {
          if (actor.rangerNightSkillCooldown > 0) {
            completedNightTask = false;
            break;
          }
          if (sub.skillAction === 'SECONDARY' && target) {
            // Teleport/swap bypasses maze walls & updates secret mission thresholds for both players
            const goalIdx = this.getGoalTileIndex();
            const tmp = actor.position;
            actor.position = Math.min(goalIdx - 1, target.position);
            target.position = Math.min(goalIdx - 1, tmp);
            usedRangerSkill.add(actor.id);
            dawnSummary.push(`黑夜一阵疾风掠过，某位游侠悄悄与人互换了棋盘坐标！`);
            this.checkPositionQuests(actor);
            this.checkPositionQuests(target);
          } else {
            // 侠影潜行: +2 tiles walking/stealth (blocked by maze walls, triggers dark rift & quest checks)
            const moveRes = this.movePlayer(actor, 2, 'stealth', { capBeforeGoal: true, quiet: true });
            usedRangerSkill.add(actor.id);
            const movedDist = moveRes.endPos - moveRes.startPos;
            if (movedDist > 0) {
              dawnSummary.push(`黑夜传来轻盈脚步声，某位游侠悄悄向前潜行了 ${movedDist} 格。`);
            }
            for (const note of moveRes.dawnNotes) dawnSummary.push(note);
          }
          break;
        }
        case 'mage': {
          if (sub.skillAction === 'SECONDARY') {
            actor.hand.push(...this.drawCards(2, true));
            this.addGold(actor, 1);
            this.incrementQuest(actor, 1);
            dawnSummary.push('法师在黑夜施展奥术洞察，悄悄储备了精选锦囊。');
          }
          break;
        }
        case 'thief': {
          if (target) {
            if (target.roleId === 'kunlun_slave') {
              dawnSummary.push('某位盗贼试图摸黑顺手牵羊，却一脚踢到了铁板（目标免疫偷窃）！');
            } else {
              if (target.gold > 0) {
                target.gold -= 1;
                this.addGold(actor, 1);
              }
              if (target.hand.length > 0) {
                const stolenIdx = Math.floor(this.rng() * target.hand.length);
                const [stolen] = target.hand.splice(stolenIdx, 1);
                actor.hand.push(stolen);
              }
              if (actor.gold >= 6) this.incrementQuest(actor, 1);
              dawnSummary.push('昨夜有人发现钱包和手牌变轻了……');
            }
          }
          break;
        }
        case 'demon_lord': {
          const goalIdx = this.getGoalTileIndex();
          const leader = [...others].sort((a, b) => b.position - a.position)[0];
          const rawTarget = sub.targetTileIndex ?? (leader?.position ?? 5) + 2;
          const riftIdx = Math.min(goalIdx - 1, Math.max(1, rawTarget));
          if (this.state.tiles[riftIdx]) {
            this.state.tiles[riftIdx].hasDarkRift = true;
            this.state.tiles[riftIdx].darkRiftOwnerId = actor.id;
            this.state.darkRiftBonusClaimedTiles.delete(riftIdx);
            dawnSummary.push(`大地裂变！第 ${riftIdx + 1} 格被魔王埋下了不祥的【暗黑裂隙】！`);
          }
          break;
        }
        case 'immortal_elder': {
          if (target) {
            if (sub.skillAction === 'SECONDARY') {
              if (actor.elderThunderCooldown > 0) {
                completedNightTask = false;
                break;
              }
              usedElderThunder.add(actor.id);
              const alignment = ROLE_DEFINITIONS[target.roleId].alignment;
              if (alignment === 'evil') {
                actor.inspectedRoles[target.id] = target.roleId;
                target.hasShield = false;
                target.roleExposedPublicly = true;
                this.applyDamage(target, ELDER_THUNDER_DAMAGE, '神仙长老【天雷诛杀】', actor);
                this.incrementQuest(actor, 1);
                dawnSummary.push(
                  target.isAlive
                    ? `${ZHANBO_LINES.elderThunderHit} ${target.name} 被劈碎护盾、重创并曝光了邪道真身！`
                    : `${ZHANBO_LINES.elderThunderHit} ${target.name} 当场伏诛！`,
                );
              } else if (alignment === 'neutral') {
                // Thief is clearly neutral/gray: Elder inspects safely with NO miss punishment and NO lethal hit!
                actor.inspectedRoles[target.id] = target.roleId;
                dawnSummary.push('夜空雷光擦过中立灰道身侧，既未伤及无辜也未触发长老误劈反噬，长老记下了其身份。');
              } else {
                // Missed on righteous role! Lose all hand cards + tipsy!
                this.state.discard.push(...actor.hand);
                actor.hand = [];
                actor.isTipsy = true;
                actor.thunderMisjudgeCount += 1;
                completedNightTask = false;
                dawnSummary.push(`${ZHANBO_LINES.elderThunderMiss}（长老手牌清空且微醺！）`);
              }
            } else if (target.roleId === 'kunlun_slave') {
              dawnSummary.push('神仙长老施展了天眼，但目标周身迷雾笼罩无法看穿。');
            } else {
              actor.inspectedRoles[target.id] = target.roleId;
              if (ROLE_DEFINITIONS[target.roleId].alignment === 'evil') {
                this.incrementQuest(actor, 1);
                this.applyDamage(target, 1, '神仙长老天雷震慑', actor);
                dawnSummary.push('夜空劈下一道正义天雷，邪道势力受到震慑（HP -1）！');
              } else {
                dawnSummary.push('神仙长老在夜色中悄然记下了一条情报。');
              }
            }
          }
          break;
        }
        case 'kunlun_slave': {
          this.addGold(actor, 2);
          actor.kunlunEnergy = Math.min(3, actor.kunlunEnergy + 1);
          dawnSummary.push('某位沉默者静坐冥想，暗中积蓄点卡能量。');
          break;
        }
        default:
          completedNightTask = false;
      }

      // Allow temporary hand overflow across night rewards; trimming happens at end of daytime turn!
      if (completedNightTask && actor.isAlive) {
        actor.hand.push(...this.drawCards(2));
      }
    }

    const report =
      dawnSummary.length > 0
        ? `黎明战报：${dawnSummary.join(' ')}`
        : '昨夜平安无事，所有人安稳度过了停电之夜。';
    this.addLog(report, 'night', 'ZHANBO');

    for (const p of this.state.players) {
      p.nightSubmission = null;
      if (usedElderThunder.has(p.id)) {
        p.elderThunderCooldown = 1;
      } else if (p.elderThunderCooldown > 0) {
        p.elderThunderCooldown = Math.max(0, p.elderThunderCooldown - 1);
      }
      if (usedRangerSkill.has(p.id)) {
        p.rangerNightSkillCooldown = 1;
      } else if (p.rangerNightSkillCooldown > 0) {
        p.rangerNightSkillCooldown = Math.max(0, p.rangerNightSkillCooldown - 1);
      }
    }

    if (!this.checkVictory()) {
      this.finishRoundTransition(now);
    }
  }

  private applyGhostWispPrank(
    player: ServerPlayerState,
    ghostName: string,
    currentPos: number,
  ): { nextPos: number; summary: string } {
    const roll = Math.floor(this.rng() * 4);
    if (roll === 0) {
      const pushed = Math.max(0, currentPos - 1);
      const msg = `👻 ${player.name} 踩中幽灵 ${ghostName} 的鬼火，被吓退 1 格！`;
      this.addLog(msg, 'info', 'ZHANBO');
      return { nextPos: pushed, summary: msg };
    }
    if (roll === 1) {
      if (player.gold > 0) {
        player.gold -= 1;
        const msg = `👻 ${player.name} 踩中幽灵 ${ghostName} 的鬼火，吓得手抖掉落 1 个金元宝！`;
        this.addLog(msg, 'info', 'ZHANBO');
        return { nextPos: currentPos, summary: msg };
      }
      player.dicePenalty = Math.min(6, player.dicePenalty + 2);
      const msg = `👻 ${player.name} 踩中幽灵 ${ghostName} 的鬼火，身无分文被阴气附骰（下次掷骰点数 -2）！`;
      this.addLog(msg, 'info', 'ZHANBO');
      return { nextPos: currentPos, summary: msg };
    }
    if (roll === 2) {
      player.dicePenalty = Math.min(6, player.dicePenalty + 2);
      const msg = `👻 ${player.name} 踩中幽灵 ${ghostName} 的鬼火，骰子沾满阴气（下次掷骰点数 -2）！`;
      this.addLog(msg, 'info', 'ZHANBO');
      return { nextPos: currentPos, summary: msg };
    }
    player.chatMutedUntilRound = Math.max(player.chatMutedUntilRound, this.state.round + 1);
    const msg = `👻 ${player.name} 踩中幽灵 ${ghostName} 的鬼火，被施了封口咒（1 轮内聊天禁言，仅可发表情）！`;
    this.addLog(msg, 'info', 'ZHANBO');
    return { nextPos: currentPos, summary: msg };
  }

  private movePlayer(
    player: ServerPlayerState,
    steps: number,
    mode: 'walk' | 'stealth' | 'teleport',
    opts: { capBeforeGoal?: boolean; quiet?: boolean } = {},
  ): {
    startPos: number;
    endPos: number;
    stoppedBy: 'none' | 'maze' | 'dark_rift' | 'pact_gate';
    dawnNotes: string[];
  } {
    const goalIdx = this.getGoalTileIndex();
    const startPos = player.position;
    const dawnNotes: string[] = [];

    if (steps <= 0) {
      return { startPos, endPos: startPos, stoppedBy: 'none', dawnNotes };
    }

    if (mode === 'teleport') {
      const maxIdx = opts.capBeforeGoal || this.isPactSummitBlocked(player) ? goalIdx - 1 : goalIdx;
      player.position = Math.min(maxIdx, Math.max(0, startPos + steps));
      if (player.isAlive) this.checkPositionQuests(player);
      return { startPos, endPos: player.position, stoppedBy: 'none', dawnNotes };
    }

    let movedTo = startPos;
    let stoppedBy: 'none' | 'maze' | 'dark_rift' | 'pact_gate' = 'none';
    for (let s = 1; s <= steps; s++) {
      const nextPos = Math.min(goalIdx, movedTo + 1);
      if (opts.capBeforeGoal && nextPos >= goalIdx) {
        break;
      }
      const dyn = this.state.tiles[nextPos];
      movedTo = nextPos;

      if (dyn?.ghostPrankBy) {
        const ghostName = dyn.ghostPrankBy;
        dyn.ghostPrankBy = null;
        const prank = this.applyGhostWispPrank(player, ghostName, movedTo);
        movedTo = prank.nextPos;
        if (opts.quiet) dawnNotes.push(prank.summary);
      }

      if (movedTo === nextPos && dyn?.hasMazeWall) {
        const prevDurability =
          dyn.mazeWallDurability && dyn.mazeWallDurability > 0 ? dyn.mazeWallDurability : 1;
        const isReinforced = prevDurability >= 2 || BOARD_TILES[nextPos]?.type === 'maze_slot';
        const nextDurability = Math.max(0, prevDurability - 1);
        dyn.mazeWallDurability = nextDurability;
        dyn.hasMazeWall = nextDurability > 0;
        stoppedBy = 'maze';
        let tollNote = '';
        if (isReinforced && player.gold > 0) {
          player.gold -= 1;
          tollNote = '，并被强化迷宫槽位收缴 1 元宝过路费';
        }
        const remainNote = nextDurability > 0 ? `（高墙尚余 ${nextDurability} 层耐久未破！）` : '';
        const wallMsg =
          mode === 'stealth'
            ? `黑夜里某位潜行者一头撞上第 ${nextPos + 1} 格的乐高迷宫高墙，被迫停步${tollNote}！${remainNote}`
            : `${player.name} 一头撞上第 ${nextPos + 1} 格的乐高迷宫高墙，被迫停步${tollNote}！${remainNote}`;
        if (opts.quiet) dawnNotes.push(wallMsg);
        else this.addLog(wallMsg, 'danger', 'ZHANBO');
        if (player.hand.length > 0) {
          const lost = player.hand.pop()!;
          this.state.discard.push(lost);
        }
        break;
      }

      if (movedTo === nextPos && dyn?.hasDarkRift) {
        if (dyn.darkRiftOwnerId && dyn.darkRiftOwnerId === player.id) {
          // Demon Lord is immune to own dark rift: free passage + 1 gold (once per rift instance)
          if (!this.state.darkRiftBonusClaimedTiles.has(nextPos)) {
            this.state.darkRiftBonusClaimedTiles.add(nextPos);
            this.addGold(player, 1);
            const msg = `🌑 ${player.name} 安然穿行第 ${nextPos + 1} 格的暗黑裂隙，汲取能量获得 +1 金元宝！`;
            if (opts.quiet) dawnNotes.push('黑夜里有人安然穿行暗黑裂隙并汲取了能量。');
            else this.addLog(msg, 'night', 'ZHANBO');
          }
        } else {
          const riftOwnerId = dyn.darkRiftOwnerId ?? null;
          const riftOwner =
            riftOwnerId && riftOwnerId !== player.id
              ? this.state.players.find((p) => p.id === riftOwnerId && p.isAlive)
              : undefined;
          dyn.hasDarkRift = false;
          dyn.darkRiftOwnerId = null;
          this.state.darkRiftBonusClaimedTiles.delete(nextPos);
          stoppedBy = 'dark_rift';
          player.position = movedTo;
          const riftMsg =
            mode === 'stealth'
              ? `黑夜中第 ${nextPos + 1} 格的【暗黑裂隙】触发，潜行者被迫停步并遭到裂隙噬咬！`
              : `${player.name} 踩中第 ${nextPos + 1} 格的【暗黑裂隙】，被迫停步并遭到裂隙噬咬！`;
          // Log stepping onto Dark Rift FIRST so any subsequent lethal death log remains on top!
          if (opts.quiet) dawnNotes.push(riftMsg);
          else this.addLog(riftMsg, 'danger', 'ZHANBO');
          this.applyDamage(player, 1, '踩中魔王暗黑裂隙', riftOwner);
          // Count Demon Lord secret mission ONLY when another player actually triggers the rift!
          if (riftOwner && riftOwner.roleId === 'demon_lord') {
            this.incrementQuest(riftOwner, 1);
          }
          break;
        }
      }

      if (movedTo === goalIdx) {
        if (this.isPactSummitBlocked(player)) {
          movedTo = goalIdx - 1;
          stoppedBy = 'pact_gate';
          this.addLog(
            `${player.name} 冲至终点门前，但因签署了【神鬼契约】失去直登优先权，被挡在第 ${goalIdx} 格！`,
            'night',
            'ZHANBO',
          );
        }
        break;
      }
    }

    player.position = movedTo;
    if (player.isAlive) {
      this.checkPositionQuests(player);
    }
    return { startPos, endPos: movedTo, stoppedBy, dawnNotes };
  }

  private handleDayRollD20(player: ServerPlayerState): EngineActionResult {
    if (player.dayHasActedPrimary) {
      return { ok: false, error: '本回合已经掷过骰子或摸过牌了，可以继续出牌或结束回合' };
    }
    if (player.isRooted) {
      return { ok: false, error: '你被【欲擒故纵 / 点卡封印】定身，本回合无法移动，请改选摸牌或出牌！' };
    }
    player.dayHasActedPrimary = true;

    const rawRoll = Math.floor(this.rng() * 20) + 1;
    const wasCursed = player.isCursedDice;
    const wasTipsy = player.isTipsy;
    const appliedDicePenalty = player.dicePenalty;
    const outcome = mapD20Result(rawRoll, player.roleId, wasTipsy, wasCursed, appliedDicePenalty);
    player.isTipsy = false;
    player.isCursedDice = false;
    player.dicePenalty = 0;

    this.state.lastDiceRoll = {
      playerId: player.id,
      playerName: player.name,
      rawRoll: outcome.rawRoll,
      steps: outcome.steps,
      isCrit: outcome.isCrit,
      isFumble: outcome.isFumble,
      isCursedDice: outcome.isCursedDice,
      bonusGold: outcome.bonusGold,
      timestamp: Date.now(),
    };

    if (outcome.isFumble) {
      this.addLog(`${player.name} 掷出 1 点大失败！${ZHANBO_LINES.fumble1}`, 'danger', 'ZHANBO');
      if (player.hand.length > 0) {
        const lost = player.hand.pop()!;
        this.state.discard.push(lost);
      } else {
        this.applyDamage(player, 1, '掷出1点踩到乐高积木');
      }
      this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:MOVE', {
        r: this.state.round,
        player: player.name,
        roll: outcome.rawRoll,
        steps: 0,
        from: player.position + 1,
        to: player.position + 1,
        stoppedBy: 'fumble',
        alive: player.isAlive,
      });
      if (!this.checkVictory() && !player.isAlive) {
        this.advanceDayTurn();
      }
      return { ok: true };
    }

    if (outcome.bonusGold > 0) {
      this.addGold(player, outcome.bonusGold);
    }

    const modParts: string[] = [];
    if (wasCursed) modParts.push('被降维成 0/1/2 异种骰');
    else {
      if (wasTipsy) modParts.push('受冰锐微醺点数 -3');
      if (appliedDicePenalty > 0) modParts.push(`受幽灵鬼火点数 -${appliedDicePenalty}`);
    }
    const modNote = modParts.length > 0 ? `（${modParts.join('，')}！）` : '';
    this.addLog(
      `${player.name} 掷出 ${wasCursed ? '异种骰' : 'D20'}=${outcome.rawRoll}${modNote}，向前推进 ${outcome.steps} 格！${
        outcome.bonusGold ? '（幸运6点彩蛋 +1 元宝）' : ''
      }`,
      outcome.isCrit ? 'gold' : 'info',
      'SYSTEM',
    );

    const goalIdx = this.getGoalTileIndex();
    const { startPos, endPos: movedTo, stoppedBy } = this.movePlayer(player, outcome.steps, 'walk');

    this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:MOVE', {
      r: this.state.round,
      player: player.name,
      roll: outcome.rawRoll,
      steps: outcome.steps,
      from: startPos + 1,
      to: movedTo + 1,
      tile: BOARD_TILES[movedTo]?.type ?? 'unknown',
      stoppedBy,
      alive: player.isAlive,
    });

    // Critical state-machine guard: if player died mid-move (e.g. Dark Rift), never trigger landing tile or crit!
    if (!player.isAlive) {
      if (!this.checkVictory()) {
        this.advanceDayTurn();
      }
      return { ok: true };
    }

    // Reaching the goal tile immediately triggers summit victory & skips negative landing tiles (e.g. Lesson 3 tile 29 hazard!)
    if (player.position >= goalIdx) {
      if (this.checkVictory()) return { ok: true };
    }

    this.resolveLandingTile(player, stoppedBy);
    this.checkPositionQuests(player);
    if (!player.isAlive) {
      if (!this.checkVictory()) this.advanceDayTurn();
      return { ok: true };
    }
    if (this.checkVictory()) return { ok: true };

    if (outcome.isCrit) {
      this.addLog(ZHANBO_LINES.crit20, 'gold', 'ZHANBO');
      const target = this.pickLeadingOpponent(player.id);
      if (target) {
        const res = this.startDefendInterrupt(player, target, '20点暴击·连续攻击', 1, 2);
        const beamId = this.recordActionBeam({
          from: player,
          to: target,
          targetScope: 'player',
          label: '20点暴击·连击',
          sourceType: 'skill',
          vfx: 'gold_dare',
          icon: '🔥',
          accentHex: '#f59e0b',
          actionVerb: '暴击连打',
          effectSummary:
            res === 'pact_reflect'
              ? `遭 ${target.name} 契约反噬，反弹 2 点血量`
              : res === 'shield'
                ? `${target.name} 护盾碎裂并挡下攻击`
                : `逼迫 ${target.name} 连续应对 2 发防御抉择`,
          detailText:
            res === 'pact_reflect'
              ? `${target.name} 的契约反噬暗印触发，免疫暴击连击并反弹 ${player.name} 2 点血量！`
              : res === 'shield'
                ? `${target.name} 消耗护盾硬扛下了这次 20 点暴击连击！`
                : `20 面骰掷出天选 20！${target.name} 需连续 2 次在【弃光手牌】或【说真心话】之间抉择。`,
          ...(res !== 'pending' ? { blockedBy: res } : {}),
        });
        if (this.state.activeInterrupt) this.state.activeInterrupt.beamId = beamId;
      }
    }

    return { ok: true };
  }

  private resolveLandingTile(
    player: ServerPlayerState,
    stoppedBy: 'none' | 'maze' | 'dark_rift' | 'pact_gate' = 'none',
  ): void {
    if (!player.isAlive) {
      this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:ANOMALY', {
        reason: 'dead_player_landing_tile',
        r: this.state.round,
        player: player.name,
        pos: player.position + 1,
      });
      return;
    }
    if (player.position >= this.getGoalTileIndex()) return;
    const tile = BOARD_TILES[player.position];
    const dyn = this.state.tiles[player.position];
    if (!tile || !dyn) return;

    switch (tile.type) {
      case 'gold': {
        const minGold = Math.min(...this.state.players.filter((p) => p.isAlive).map((p) => p.gold));
        const bonus = player.gold <= minGold ? 3 : 2;
        this.addGold(player, bonus);
        if (player.roleId === 'thief' && player.gold >= 6) this.incrementQuest(player, 1);
        this.addLog(`${player.name} 踩中【元宝金库】，喜提 +${bonus} 金元宝！`, 'gold', 'SYSTEM');
        break;
      }
      case 'draw': {
        const drawn = this.drawCards(2);
        player.hand.push(...drawn);
        this.addLog(`${player.name} 踩中【杂烩抽牌】，摸取 2 张牌！`, 'info', 'SYSTEM');
        break;
      }
      case 'rent': {
        if (!dyn.ownerPlayerId) {
          if (player.gold >= 2) {
            this.state.pendingTileChoice = {
              playerId: player.id,
              playerName: player.name,
              tileIndex: tile.index,
              stepNumber: tile.stepNumber,
              tileType: 'rent',
              cost: 2,
              buyLabel: '花 2 元宝买下关隘',
              buyDescription: '成为该格房东，后续存活对手路过需向你交租 1 元宝',
              skipLabel: '跳过保留元宝',
              skipDescription: '不购买该地皮，保留当前元宝',
            };
            if (player.isBot || !player.isConnected) {
              this.autoResolveTileChoiceForBot(player);
            }
          }
        } else if (dyn.ownerPlayerId !== player.id) {
          const landlord = this.state.players.find((p) => p.id === dyn.ownerPlayerId);
          if (landlord && landlord.isAlive) {
            if (player.gold >= 1) {
              player.gold -= 1;
              this.addGold(landlord, 1);
              if (landlord.roleId === 'thief' && landlord.gold >= 6) this.incrementQuest(landlord, 1);
              this.addLog(`${player.name} 路过 ${landlord.name} 的地盘，含泪交租 1 元宝！`, 'info', 'SYSTEM');
            }
          } else {
            this.addLog(`${player.name} 路过已阵亡房东的荒废关隘，免租通过！`, 'info', 'SYSTEM');
          }
        }
        break;
      }
      case 'shop': {
        if (player.gold >= 2 && !player.hasShield) {
          this.state.pendingTileChoice = {
            playerId: player.id,
            playerName: player.name,
            tileIndex: tile.index,
            stepNumber: tile.stepNumber,
            tileType: 'shop',
            cost: 2,
            buyLabel: '花 2 元宝购买护盾',
            buyDescription: '购入 1 层圣衣护盾（格挡下次攻击，或大幅削弱 5 元宝大冒险）',
            skipLabel: '跳过（免费摸 1 锦囊）',
            skipDescription: '保留元宝，顺手摸取 1 张精选锦囊',
          };
          if (player.isBot || !player.isConnected) {
            this.autoResolveTileChoiceForBot(player);
          }
        } else {
          player.hand.push(...this.drawCards(1, true));
          this.addLog(`${player.name} 逛了逛【点卡杂货铺】，顺走 1 张精选锦囊。`, 'info', 'SYSTEM');
        }
        break;
      }
      case 'altar': {
        player.hasVisitedAltar = true;
        this.addGold(player, 1);
        if (!player.hasShield) {
          player.hasShield = true;
          this.addLog(`${player.name} 参拜【神鬼祭坛】，解锁契约资格并获得 +1 元宝与护盾！`, 'night', 'ZHANBO');
        } else {
          this.addLog(`${player.name} 参拜【神鬼祭坛】，解锁契约资格并获得 +1 元宝！`, 'gold', 'ZHANBO');
        }
        break;
      }
      case 'maze_slot': {
        if (!dyn.hasMazeWall && stoppedBy !== 'maze') {
          if (player.hand.length < this.getMaxHandSize(player)) {
            const deckIdx = this.state.deck.findIndex((c) => c.kind === 'chaos_maze');
            let barricade: CardInstance;
            if (deckIdx >= 0) {
              barricade = this.state.deck.splice(deckIdx, 1)[0];
              delete barricade.revealedUntilRound;
            } else {
              barricade = {
                uid: `mini_maze_${Date.now()}_${Math.floor(this.rng() * 10000)}`,
                family: 'chaos',
                kind: 'chaos_maze',
                name: '迷你路障卡',
                shortDesc: '召唤乐高路障墙（放迷宫槽位耐久 2）',
                description:
                  '从空闲乐高迷宫槽位拾取的迷你路障卡：在领先对手前方召唤高墙，落在迷宫槽位时自动强化为 2 层耐久！',
                isAttack: false,
                requiresTarget: false,
              };
            }
            player.hand.push(barricade);
            this.addLog(
              `🧱 ${player.name} 踏入空闲【乐高迷宫槽位】，顺手拾取 1 张【${barricade.name}】！`,
              'gold',
              'SYSTEM',
            );
          } else {
            this.addGold(player, 1);
            this.addLog(
              `🧱 ${player.name} 踏入空闲【乐高迷宫槽位】，手牌已满转而捡走 +1 金元宝！`,
              'gold',
              'SYSTEM',
            );
          }
        }
        break;
      }
      case 'event': {
        const roll = Math.floor(this.rng() * 3);
        if (roll === 0) {
          this.addGold(player, 2);
          this.addLog(`展博事件：曾小贤电台抽奖！${player.name} 意外获得 +2 金元宝！`, 'gold', 'ZHANBO');
        } else if (roll === 1) {
          this.movePlayer(player, 2, 'walk', { capBeforeGoal: true });
          this.addLog(`展博事件：胡一菲一脚弹一闪把 ${player.name} 踹飞向前 2 格！`, 'info', 'ZHANBO');
        } else {
          player.hand.push(...this.drawCards(1));
          this.addLog(`展博事件：吕子乔兜售神秘盲盒，${player.name} 摸到 1 张牌！`, 'info', 'ZHANBO');
        }
        break;
      }
      case 'hazard': {
        const hazardRoll = this.rng();
        if (hazardRoll < 0.3) {
          const beforePos = player.position;
          player.position = Math.max(0, player.position - 2);
          const retreated = beforePos - player.position;
          this.addLog(
            `⛰️ 绝壁塌方！${player.name} 在裂隙带脚滑连退 ${retreated} 格（退至第 ${player.position + 1} 格）！`,
            'danger',
            'ZHANBO',
          );
        } else if (hazardRoll < 0.6) {
          this.addLog(
            `🪨 绝壁落石！${player.name} 躲避不及被碎石砸中，承受 1 点伤害（HP -1）！`,
            'danger',
            'ZHANBO',
          );
          this.applyDamage(player, 1, '绝壁裂隙带落石砸伤');
        } else {
          this.addGold(player, 2);
          this.movePlayer(player, 2, 'walk');
          this.addLog(
            `⚡ 绝壁秘道！${player.name} 冒险抄近道大获丰收，获得 +2 金元宝并冲锋至第 ${player.position + 1} 格！`,
            'gold',
            'ZHANBO',
          );
        }
        break;
      }
      case 'summit': {
        this.addLog(`🎉 ${player.name} 率先踏上第 ${SUMMIT_TILE_INDEX + 1} 格【凛冬创界山巅】！！`, 'victory', 'ZHANBO');
        break;
      }
      default:
        break;
    }
  }

  private autoResolveTileChoiceForBot(bot: ServerPlayerState): void {
    const prompt = this.state.pendingTileChoice;
    if (!prompt || prompt.playerId !== bot.id) return;
    const goalIdx = this.getGoalTileIndex();
    if (prompt.tileType === 'rent') {
      const hasRivalsBehind = this.state.players.some(
        (p) => p.isAlive && p.id !== bot.id && p.position < prompt.tileIndex,
      );
      const shouldBuy =
        bot.gold >= 3 && prompt.tileIndex <= Math.floor(goalIdx * 0.72) && hasRivalsBehind;
      this.handleTileChoice(bot, shouldBuy ? 'buy' : 'skip');
      return;
    }
    const shouldBuyShield =
      !bot.hasShield && (bot.hp <= 3 || bot.gold >= 4 || bot.position >= Math.floor(goalIdx * 0.5));
    this.handleTileChoice(bot, shouldBuyShield ? 'buy' : 'skip');
  }

  private handleTileChoice(player: ServerPlayerState, choice: 'buy' | 'skip'): EngineActionResult {
    const prompt = this.state.pendingTileChoice;
    if (!prompt || prompt.playerId !== player.id) {
      return { ok: false, error: '当前没有待处理的落点购买选择' };
    }
    if (!player.isAlive) {
      this.state.pendingTileChoice = null;
      return { ok: false, error: '阵亡玩家无法执行落点选择' };
    }
    const dyn = this.state.tiles[prompt.tileIndex];
    if (choice === 'buy') {
      if (player.gold < prompt.cost) {
        return { ok: false, error: `元宝不足（需 ${prompt.cost} 元宝）` };
      }
      if (prompt.tileType === 'rent') {
        if (!dyn || dyn.ownerPlayerId) {
          this.state.pendingTileChoice = null;
          return { ok: false, error: '该地皮已被占领' };
        }
        player.gold -= prompt.cost;
        dyn.ownerPlayerId = player.id;
        this.state.pendingTileChoice = null;
        this.addLog(`${player.name} 花 ${prompt.cost} 元宝买下第 ${prompt.stepNumber} 格成为公寓房东！`, 'gold', 'SYSTEM');
        return { ok: true };
      }
      if (player.hasShield) {
        this.state.pendingTileChoice = null;
        return { ok: false, error: '你已拥有圣衣护盾' };
      }
      player.gold -= prompt.cost;
      player.hasShield = true;
      this.state.pendingTileChoice = null;
      this.addLog(`${player.name} 在【点卡杂货铺】花 ${prompt.cost} 元宝购入一件圣衣护盾！`, 'info', 'SYSTEM');
      return { ok: true };
    }

    this.state.pendingTileChoice = null;
    if (prompt.tileType === 'shop') {
      player.hand.push(...this.drawCards(1, true));
      this.addLog(`${player.name} 跳过购买护盾，顺手从【点卡杂货铺】摸走 1 张精选锦囊。`, 'info', 'SYSTEM');
    } else {
      this.addLog(`${player.name} 选择跳过购买第 ${prompt.stepNumber} 格关隘，保留元宝。`, 'info', 'SYSTEM');
    }
    return { ok: true };
  }

  private handleDiscardHandCard(player: ServerPlayerState, cardUids: string[]): EngineActionResult {
    const max = this.getMaxHandSize(player);
    const excess = player.hand.length - max;
    if (excess <= 0) {
      return { ok: false, error: `当前手牌未超过上限（${max} 张），无需弃牌` };
    }
    const uniqueUids = [...new Set(cardUids)];
    if (uniqueUids.length !== cardUids.length) {
      return { ok: false, error: '不能重复选择同一张手牌' };
    }
    if (uniqueUids.length > excess) {
      return { ok: false, error: `最多只需弃置 ${excess} 张多余手牌` };
    }
    for (const uid of uniqueUids) {
      if (!player.hand.some((c) => c.uid === uid)) {
        return { ok: false, error: '手牌中找不到指定卡牌' };
      }
    }
    for (const uid of uniqueUids) {
      const idx = player.hand.findIndex((c) => c.uid === uid);
      if (idx >= 0) {
        const [removed] = player.hand.splice(idx, 1);
        this.state.discard.push(removed);
      }
    }
    this.addLog(`${player.name} 主动整理手牌，弃置了 ${uniqueUids.length} 张多余手牌。`, 'info', 'SYSTEM');
    return { ok: true };
  }

  private handleDayDraw(player: ServerPlayerState): EngineActionResult {
    if (player.dayHasActedPrimary) {
      return { ok: false, error: '本回合已经执行过主要行动（掷骰或摸牌）' };
    }
    player.dayHasActedPrimary = true;
    const drawn = this.drawCards(2);
    player.hand.push(...drawn);
    this.addLog(`${player.name} 选择稳健摸牌，从混装牌堆摸取 2 张牌。`, 'info', 'SYSTEM');
    return { ok: true };
  }

  private handlePlayCard(
    player: ServerPlayerState,
    cardUid: string,
    targetPlayerId?: string,
    proxyPlayerId?: string,
  ): EngineActionResult {
    if (player.isSilencedCards) {
      return { ok: false, error: '你正受【沉默誓言】大冒险限制，本回合无法打出任何手牌！' };
    }
    if (player.cardsPlayedThisTurn >= 2) {
      return { ok: false, error: '每回合最多打出 2 张手牌' };
    }
    const cardIdx = player.hand.findIndex((c) => c.uid === cardUid);
    if (cardIdx < 0) return { ok: false, error: '手牌中找不到该卡牌' };

    const card = player.hand[cardIdx];
    let target: ServerPlayerState | undefined;
    if (card.requiresTarget) {
      target = this.state.players.find(
        (p) => p.id === targetPlayerId && p.isAlive && p.id !== player.id,
      );
      if (!target) return { ok: false, error: '请选择有效的存活目标玩家' };
    }

    let explicitProxy: ServerPlayerState | undefined;
    if (card.kind === 'stratagem_borrow_knife' && proxyPlayerId) {
      explicitProxy = this.state.players.find(
        (p) => p.id === proxyPlayerId && p.isAlive && p.id !== player.id && p.id !== target?.id,
      );
      if (!explicitProxy) {
        return { ok: false, error: '请选择有效的第三方“工具人”玩家（不能是自己或目标玩家）' };
      }
    }

    const fromTileBefore = player.position;
    const toTileBefore = target?.position ?? player.position;

    player.hand.splice(cardIdx, 1);
    this.state.discard.push(card);
    player.cardsPlayedThisTurn += 1;
    player.cardsPlayedCount += 1;

    if (player.roleId === 'mage' && card.family === 'stratagem') {
      this.addGold(player, 1);
      this.incrementQuest(player, 1);
    }

    switch (card.kind) {
      case 'poker_strike': {
        this.addLog(`${player.name} 打出【${card.name}】猛攻 ${target!.name}！`, 'danger', 'SYSTEM');
        const res = this.startDefendInterrupt(player, target!, card.name, 1, 1);
        const beamId = this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'poker_slash',
          icon: '⚔️',
          accentHex: '#f43f5e',
          actionVerb: '发动猛攻',
          effectSummary:
            res === 'pact_reflect'
              ? `触发契约反噬！${player.name} 反受 2 点伤害`
              : res === 'shield'
                ? `${target!.name} 护盾碎裂，成功格挡`
                : `逼迫【弃光手牌】或【说出真心话】`,
          detailText:
            res === 'pact_reflect'
              ? `${target!.name} 的【契约反噬】暗印炸裂，免疫本次突袭并反弹 ${player.name} 2 点血量！`
              : res === 'shield'
                ? `${target!.name} 的护盾挡下了【${card.name}】的突袭，护盾随之破碎。`
                : `等待 ${target!.name} 抉择：弃光全部手牌守秘，或说出真心话（+2 元宝并公开 1 条情报）。`,
          ...(res !== 'pending' ? { blockedBy: res } : {}),
        });
        if (this.state.activeInterrupt) this.state.activeInterrupt.beamId = beamId;
        break;
      }
      case 'uno_plus2': {
        this.addLog(`${player.name} 扔出【UNO +2 炸弹】轰向 ${target!.name}！`, 'danger', 'SYSTEM');
        const res = this.startDefendInterrupt(player, target!, 'UNO +2 炸弹', 1, 1, 1);
        const accent = card.unoColor ? UNO_ACCENT_HEX[card.unoColor] : '#ef4444';
        const beamId = this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'uno_bomb',
          icon: '💣',
          accentHex: accent,
          actionVerb: '扔出炸弹',
          effectSummary:
            res === 'pact_reflect'
              ? `触发契约反噬！${player.name} 反受 2 点伤害`
              : res === 'shield'
                ? `${target!.name} 护盾挡下炸弹`
                : `防御二选一 · 结算后额外后退 1 格`,
          detailText:
            res === 'pact_reflect'
              ? `${target!.name} 触发【契约反噬】，炸弹被弹回并令 ${player.name} 承受 2 点血量伤害！`
              : res === 'shield'
                ? `${target!.name} 消耗护盾抵消了整颗【UNO +2 炸弹】！`
                : `${target!.name} 必须先响应【防御二选一】，随后将被爆炸气浪额外击退 1 格！`,
          ...(res !== 'pending' ? { blockedBy: res } : {}),
        });
        if (this.state.activeInterrupt) this.state.activeInterrupt.beamId = beamId;
        break;
      }
      case 'uno_reverse': {
        this.state.turnDirection = this.state.turnDirection === 1 ? -1 : 1;
        player.hand.push(...this.drawCards(1));
        const dirLabel = this.state.turnDirection === 1 ? '↻ 顺时针' : '↺ 逆时针';
        const accent = card.unoColor ? UNO_ACCENT_HEX[card.unoColor] : '#38bdf8';
        this.recordActionBeam({
          from: player,
          targetScope: 'all',
          fromTileIndex: fromTileBefore,
          toTileIndex: fromTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'uno_reverse',
          icon: '🔄',
          accentHex: accent,
          actionVerb: '逆转全场',
          effectSummary: `行动方向变为【${dirLabel}】· 摸 1 张牌`,
          detailText: `${player.name} 强行调转了创界山白天轮转顺序（当前 ${dirLabel}），并顺手摸取 1 张牌！`,
        });
        this.addLog(`${player.name} 打出【UNO 反转方向】！行动顺序立刻反转，并摸 1 张牌！`, 'info', 'ZHANBO');
        break;
      }
      case 'uno_skip': {
        target!.isTipsy = true;
        player.hand.push(...this.drawCards(1));
        const accent = card.unoColor ? UNO_ACCENT_HEX[card.unoColor] : '#22c55e';
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'uno_skip',
          icon: '🚫',
          accentHex: accent,
          actionVerb: '贴上禁令',
          effectSummary: `施加【微醺减速】· ${player.name} 摸 1 牌`,
          detailText: `${target!.name} 陷入微醺减速（下次掷骰跑图点数 -3），${player.name} 额外摸取 1 张手牌。`,
        });
        this.addLog(`${player.name} 对 ${target!.name} 打出【UNO 跳过禁令】，使其陷入减速微醺！`, 'info', 'SYSTEM');
        break;
      }
      case 'uno_wild': {
        this.addGold(player, 2);
        player.isTipsy = false;
        player.isCursedDice = false;
        player.isRooted = false;
        player.hand.push(...this.drawCards(1));
        this.recordActionBeam({
          from: player,
          targetScope: 'self',
          fromTileIndex: fromTileBefore,
          toTileIndex: fromTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'uno_wild',
          icon: '🌈',
          accentHex: '#a855f7',
          actionVerb: '释放万能',
          effectSummary: '清除负面状态 · +2 元宝 · 摸 1 牌',
          detailText: `${player.name} 净化了自身的微醺/异种骰/定身状态，同时获得 +2 金元宝并摸 1 张牌！`,
        });
        this.addLog(`${player.name} 打出【UNO 变色万能牌】！净化负面状态、+2 元宝并摸 1 牌！`, 'gold', 'ZHANBO');
        break;
      }
      case 'stratagem_snatch': {
        const stoleCard = target!.hand.length > 0;
        if (stoleCard) {
          const i = Math.floor(this.rng() * target!.hand.length);
          const [stolen] = target!.hand.splice(i, 1);
          player.hand.push(stolen);
        }
        if (target!.gold > 0) {
          target!.gold -= 1;
          this.addGold(player, 1);
        }
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'snatch',
          icon: '🪢',
          accentHex: '#f59e0b',
          actionVerb: '施展锦囊',
          effectSummary: stoleCard ? '顺走 1 张随机手牌并搜刮元宝' : '目标空手 · 顺带搜刮元宝',
          detailText: stoleCard
            ? `${player.name} 从 ${target!.name} 手中随机顺走了 1 张暗牌，并顺手搜刮其金元宝（具体牌面保密）。`
            : `${target!.name} 当前没有手牌，${player.name} 转而顺手搜刮其金元宝。`,
        });
        this.addLog(`${player.name} 施展【顺手牵羊】，从 ${target!.name} 处摸走手牌和元宝！`, 'gold', 'SYSTEM');
        break;
      }
      case 'stratagem_divert': {
        target!.position = Math.max(0, target!.position - 3);
        this.movePlayer(player, 1, 'walk');
        const movedBack = toTileBefore - target!.position;
        const movedFwd = player.position - fromTileBefore;
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'divert',
          icon: '💨',
          accentHex: '#fb923c',
          actionVerb: '施展锦囊',
          effectSummary:
            movedBack > 0
              ? `${target!.name} 后退 ${movedBack} 格 · 自身前进 ${movedFwd} 格`
              : `${target!.name} 已在起点 · 自身前进 ${movedFwd} 格`,
          detailText: `${target!.name} 从第 ${toTileBefore + 1} 格退至第 ${target!.position + 1} 格，${player.name} 推进至第 ${player.position + 1} 格！`,
        });
        this.addLog(
          `${player.name} 施展【围魏救赵】！${target!.name} 被迫后退 3 格，自己前进 1 格！`,
          'info',
          'SYSTEM',
        );
        if (!player.isAlive) {
          if (!this.checkVictory()) this.advanceDayTurn();
        } else {
          this.checkVictory();
        }
        break;
      }
      case 'stratagem_deceive': {
        player.hand.push(...this.drawCards(2));
        player.hasShield = true;
        this.recordActionBeam({
          from: player,
          targetScope: 'self',
          fromTileIndex: fromTileBefore,
          toTileIndex: fromTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'deceive',
          icon: '🛡️',
          accentHex: '#38bdf8',
          actionVerb: '施展锦囊',
          effectSummary: '摸 2 张牌 · 获得法力护盾',
          detailText: `${player.name} 主动展开【瞒天过海】，补充 2 张手牌并在周身升起可抵挡 1 次攻击/大冒险的护盾。`,
        });
        this.addLog(`${player.name} 施展【瞒天过海】，摸 2 张牌并开启法力护盾！`, 'info', 'SYSTEM');
        break;
      }
      case 'stratagem_nullify': {
        const cleared: string[] = [];
        if (player.isTipsy) cleared.push('微醺');
        if (player.isCursedDice) cleared.push('异种骰');
        if (player.isRooted) cleared.push('定身');
        player.isTipsy = false;
        player.isCursedDice = false;
        player.isRooted = false;
        this.healPlayer(player, 1, '锦囊·无懈可击');
        this.addGold(player, 1);
        this.recordActionBeam({
          from: player,
          targetScope: 'self',
          fromTileIndex: fromTileBefore,
          toTileIndex: fromTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'nullify',
          icon: '☯️',
          accentHex: '#10b981',
          actionVerb: '施展锦囊',
          effectSummary: '清负面 · 恢复 1 点元气 · +1 元宝',
          detailText:
            cleared.length > 0
              ? `${player.name} 立刻解除了【${cleared.join(' / ')}】，并恢复 1 点血量上限内元气与 +1 金元宝！`
              : `${player.name} 运转【无懈可击】，恢复元气并获得 +1 金元宝！`,
        });
        this.addLog(`${player.name} 打出【无懈可击】，解除全部负面状态并恢复元气 +1 元宝！`, 'gold', 'SYSTEM');
        break;
      }
      case 'stratagem_borrow_knife': {
        const autoProxy = this.state.players
          .filter((p) => p.isAlive && p.id !== player.id && p.id !== target!.id)
          .sort((a, b) => b.position - a.position || b.gold - a.gold)[0];
        const proxyPlayer = explicitProxy ?? autoProxy;
        const bladeOwnerName = proxyPlayer ? proxyPlayer.name : player.name;
        this.addLog(
          proxyPlayer
            ? `${player.name} 施展【借刀杀人】，借 ${proxyPlayer.name} 之手强袭 ${target!.name}（若目标弃牌，${proxyPlayer.name} 得 +1 元宝并摸 1 牌）！`
            : `${player.name} 施展【借刀杀人】，强袭 ${target!.name}！`,
          'danger',
          'ZHANBO',
        );
        const res = this.startDefendInterrupt(player, target!, '借刀杀人', 1, 1, undefined, proxyPlayer);
        const beamId = this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          ...(proxyPlayer ? { extraTargetIds: [proxyPlayer.id] } : {}),
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'borrow_knife',
          icon: '🗡️',
          accentHex: '#e11d48',
          actionVerb: '借刀强袭',
          effectSummary:
            res === 'pact_reflect'
              ? `触发契约反噬！${player.name} 反受 2 点伤害`
              : res === 'shield'
                ? `${target!.name} 护盾挡下刀锋`
                : proxyPlayer
                  ? `借 ${proxyPlayer.name} 之刃逼迫防御 · 弃牌则肥了工具人`
                  : `借 ${bladeOwnerName} 之刃逼迫【防御二选一】`,
          detailText:
            res === 'pact_reflect'
              ? `${target!.name} 触发【契约反噬】，免疫借刀强袭并反弹 ${player.name} 2 点血量！`
              : res === 'shield'
                ? `${target!.name} 消耗护盾格挡了来自 ${bladeOwnerName} 方向的刀锋！`
                : proxyPlayer
                  ? `${player.name} 挑拨离间，借 ${proxyPlayer.name} 之手挥刃直指 ${target!.name}！若 ${target!.name} 弃牌守秘，${proxyPlayer.name} 将白赚 +1 元宝与 1 张牌！`
                  : `${player.name} 挥刃直指 ${target!.name}，等待对方抉择！`,
          ...(res !== 'pending' ? { blockedBy: res } : {}),
        });
        if (this.state.activeInterrupt) this.state.activeInterrupt.beamId = beamId;
        break;
      }
      case 'stratagem_lure': {
        target!.hand.push(...this.drawCards(1));
        target!.isRooted = true;
        this.addGold(player, 1);
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'lure',
          icon: '⛓️',
          accentHex: '#eab308',
          actionVerb: '施展锦囊',
          effectSummary: `塞 1 牌并【定身】1 回合 · 自身 +1 元宝`,
          detailText: `${player.name} 塞给 ${target!.name} 1 张牌作为诱饵，使其下回合无法掷骰前进，自己获得 +1 元宝！`,
        });
        this.addLog(
          `${player.name} 施展【欲擒故纵】！大方送 ${target!.name} 1 张牌，但将其定身 1 回合！`,
          'info',
          'ZHANBO',
        );
        break;
      }
      case 'chaos_maze': {
        const bribeTarget = this.state.bribeMazeTargetId
          ? this.state.players.find((p) => p.id === this.state.bribeMazeTargetId && p.isAlive)
          : null;
        this.state.bribeMazeTargetId = null;
        const victim = bribeTarget ?? this.pickLeadingOpponent(player.id) ?? player;
        const wallIdx = Math.min(this.getGoalTileIndex() - 1, Math.max(1, victim.position + 2));
        const { durability, reinforced } = this.placeMazeWall(wallIdx, player);
        this.recordActionBeam({
          from: player,
          to: victim,
          targetScope: 'tile',
          fromTileIndex: fromTileBefore,
          toTileIndex: wallIdx,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'maze_drop',
          icon: '🧱',
          accentHex: '#f97316',
          actionVerb: reinforced ? '召唤强化高墙' : '召唤高墙',
          effectSummary: reinforced
            ? `在第 ${wallIdx + 1} 格迷宫槽位建起【强化高墙（耐久 ${durability} · 撞墙 -1 元宝）】`
            : `在第 ${wallIdx + 1} 格砸下乐高迷宫高墙`,
          detailText: reinforced
            ? `展博上帝将高墙卡入第 ${wallIdx + 1} 格【迷宫槽位】，强化为 ${durability} 层耐久且撞墙额外扣 1 元宝！`
            : `展博上帝响应召唤，精准堵在 ${victim.name} 前方的第 ${wallIdx + 1} 格！撞墙将立刻止步！`,
        });
        this.addLog(
          reinforced
            ? `${player.name} 上交【${card.name}】！${ZHANBO_LINES.mazeDrop}（精准卡入第 ${wallIdx + 1} 格迷宫槽位，强化为 ${durability} 层耐久且撞墙 -1 元宝！）`
            : `${player.name} 上交【${card.name}】！${ZHANBO_LINES.mazeDrop}（精准堵在 ${victim.name} 前方的第 ${wallIdx + 1} 格）`,
          'danger',
          'ZHANBO',
        );
        break;
      }
      case 'chaos_why_trap': {
        this.startWhyQteInterrupt(player, target!);
        const beamId = this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: '灵魂拷问',
          sourceType: 'card',
          card,
          vfx: 'why_alarm',
          icon: '🚨',
          accentHex: '#d946ef',
          actionVerb: '发起拷问',
          effectSummary: '触发全局禁词 QTE 陷阱！',
          detailText: `若 ${target!.name} 手滑点中含本局禁词的选项，立刻拉响红警报并罚喝冰锐！`,
        });
        if (this.state.activeInterrupt) this.state.activeInterrupt.beamId = beamId;
        break;
      }
      case 'chaos_treasure': {
        this.addGold(player, 2);
        this.movePlayer(player, 2, 'walk');
        const moved = player.position - fromTileBefore;
        this.recordActionBeam({
          from: player,
          targetScope: 'self',
          fromTileIndex: fromTileBefore,
          toTileIndex: player.position,
          label: card.name,
          sourceType: 'card',
          card,
          vfx: 'treasure',
          icon: '🎁',
          accentHex: '#facc15',
          actionVerb: '开启宝箱',
          effectSummary: `+2 金元宝 · 直冲前进 ${moved} 格`,
          detailText: `${player.name} 打开展博藏起来的圣衣宝箱，获得 +2 金元宝并一路推进至第 ${player.position + 1} 格！`,
        });
        this.addLog(`${player.name} 开启【圣衣宝箱】！获得 +2 元宝并冲刺 ${moved} 格！`, 'gold', 'ZHANBO');
        if (!player.isAlive) {
          if (!this.checkVictory()) this.advanceDayTurn();
        } else {
          this.checkVictory();
        }
        break;
      }
    }

    return { ok: true };
  }

  private handlePlayHiddenAttack(
    player: ServerPlayerState,
    attackId: HiddenAttackId,
    targetPlayerId?: string,
  ): EngineActionResult {
    const idx = player.hiddenAttacks.indexOf(attackId);
    if (idx < 0) return { ok: false, error: '你未持有该神鬼契约隐藏攻击' };

    const def = HIDDEN_ATTACK_POOL[attackId];
    let target: ServerPlayerState | undefined;
    if (def.requiresTarget) {
      target = this.state.players.find(
        (p) => p.id === targetPlayerId && p.isAlive && p.id !== player.id,
      );
      if (!target) return { ok: false, error: '请选择有效的存活目标玩家' };
    }

    const fromTileBefore = player.position;
    const toTileBefore = target?.position ?? player.position;

    // Consume hidden attack
    player.hiddenAttacks.splice(idx, 1);
    player.cardsPlayedCount += 1;

    switch (attackId) {
      case 'dim_strike': {
        target!.isCursedDice = true;
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'hidden_dark',
          icon: '📉',
          accentHex: '#a855f7',
          actionVerb: '释放暗牌',
          effectSummary: '下回合改掷【0/1/2 异种骰】',
          detailText: `${target!.name} 遭降维打击，下回合 20 面骰退化为只能走 0/1/2 格的异种骰！`,
        });
        this.addLog(`🌑 ${player.name} 释放隐藏攻击【01·降维打击】！${target!.name} 下回合被迫改掷 0/1/2 异种骰！`, 'night', 'ZHANBO');
        break;
      }
      case 'swap_pos': {
        const tmp = player.position;
        player.position = Math.min(this.getGoalTileIndex() - 1, target!.position);
        target!.position = tmp;
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'swap',
          icon: '🌀',
          accentHex: '#c084fc',
          actionVerb: '互换位置',
          effectSummary: `第 ${fromTileBefore + 1} 格 ⇄ 第 ${toTileBefore + 1} 格`,
          detailText: `${player.name} 与 ${target!.name} 强行互换了棋盘位置！`,
        });
        this.addLog(`🌑 ${player.name} 释放隐藏攻击【02·偷梁换柱】，与 ${target!.name} 强行互换位置！`, 'night', 'ZHANBO');
        this.checkPositionQuests(player);
        this.checkPositionQuests(target!);
        break;
      }
      case 'sky_maze': {
        const wallIdx = Math.min(this.getGoalTileIndex() - 1, Math.max(1, target!.position + 1));
        const { durability, reinforced } = this.placeMazeWall(wallIdx, player);
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'tile',
          fromTileIndex: fromTileBefore,
          toTileIndex: wallIdx,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'maze_drop',
          icon: '🧱',
          accentHex: '#fb923c',
          actionVerb: reinforced ? '天降强化高墙' : '天降高墙',
          effectSummary: reinforced
            ? `在第 ${wallIdx + 1} 格迷宫槽位竖起强化高墙（耐久 ${durability}）`
            : `在第 ${wallIdx + 1} 格直接竖起高墙`,
          detailText: reinforced
            ? `强化高墙精准卡入 ${target!.name} 正前方的第 ${wallIdx + 1} 格迷宫槽位（耐久 ${durability} 且撞墙扣 1 元宝）！`
            : `高墙精准砸在 ${target!.name} 正前方的第 ${wallIdx + 1} 格！`,
        });
        this.addLog(
          reinforced
            ? `🌑 ${player.name} 释放隐藏攻击【03·天降迷宫】，在第 ${wallIdx + 1} 格迷宫槽位竖起强化高墙（耐久 ${durability}）！`
            : `🌑 ${player.name} 释放隐藏攻击【03·天降迷宫】，在第 ${wallIdx + 1} 格直接竖起高墙！`,
          'danger',
          'ZHANBO',
        );
        break;
      }
      case 'steal_copy': {
        const copied = target!.hand.length > 0;
        if (copied) {
          const picked = target!.hand[Math.floor(this.rng() * target!.hand.length)];
          player.hand.push({ ...picked, uid: `copy_${Date.now()}_${Math.floor(this.rng() * 9999)}` });
        }
        if (target!.gold > 0) {
          target!.gold -= 1;
          this.addGold(player, 1);
        }
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'snatch',
          icon: '🪞',
          accentHex: '#a855f7',
          actionVerb: '暗渡复制',
          effectSummary: copied ? '复制 1 张底牌并顺带搜刮元宝' : '目标空手 · 顺带搜刮元宝',
          detailText: copied
            ? `${player.name} 秘密复制了 ${target!.name} 的 1 张手牌（牌面保密），并顺带搜刮其元宝。`
            : `${target!.name} 当前空手，${player.name} 转而顺带搜刮其元宝。`,
        });
        this.addLog(`🌑 ${player.name} 释放隐藏攻击【04·暗渡陈仓】，复制了 ${target!.name} 的底牌并顺走 1 元宝！`, 'night', 'ZHANBO');
        break;
      }
      case 'double_why': {
        this.addLog(`🌑 ${player.name} 释放隐藏攻击【05·连环逼问】，对 ${target!.name} 发动高压灵魂拷问！`, 'alarm', 'ZHANBO');
        this.startWhyQteInterrupt(player, target!);
        const beamId = this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'why_alarm',
          icon: '🚨',
          accentHex: '#ec4899',
          actionVerb: '连环逼问',
          effectSummary: '发动高压禁词 QTE 陷阱！',
          detailText: `${target!.name} 必须谨慎作答，点中含本局禁词的选项将触发红警报并罚喝冰锐！`,
        });
        if (this.state.activeInterrupt) this.state.activeInterrupt.beamId = beamId;
        break;
      }
      case 'force_bacardi': {
        const victims = this.state.players
          .filter((p) => p.isAlive && p.id !== player.id)
          .sort((a, b) => b.position - a.position)
          .slice(0, 2);
        for (const v of victims) {
          v.isTipsy = true;
          this.applyDamage(v, 1, '隐藏攻击·强制冰锐', player);
        }
        const names = victims.map((v) => v.name).join('、') || '领跑对手';
        this.recordActionBeam({
          from: player,
          to: victims[0],
          targetScope: victims.length === 1 ? 'player' : 'all',
          extraTargetIds: victims.map((v) => v.id),
          fromTileIndex: fromTileBefore,
          toTileIndex: victims[0]?.position ?? fromTileBefore,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'why_alarm',
          icon: '🍾',
          accentHex: '#f43f5e',
          actionVerb: '强制灌酒',
          effectSummary: `${names} HP -1 且【微醺减速】`,
          detailText: `领跑的 ${names} 被迫干杯百加得冰锐，各自承受 1 点伤害并陷入微醺！`,
        });
        this.addLog(`🌑 ${player.name} 释放隐藏攻击【06·强制冰锐】，领跑对手被迫干杯（HP -1 且微醺）！`, 'alarm', 'ZHANBO');
        break;
      }
      case 'extend_night': {
        this.state.forcedNextTimeOfDay = 'NIGHT';
        if (this.state.preRolledTimeQueue.length > 0) {
          this.state.preRolledTimeQueue[0] = 'NIGHT';
          this.state.preRolledNextTimeOfDay = 'NIGHT';
        }
        for (const p of this.state.players) {
          for (const f of p.peekedForecast) {
            if (f.round === this.state.round + 1) f.timeOfDay = 'NIGHT';
          }
          p.peekedNextTimeOfDay = p.peekedForecast[0]?.timeOfDay ?? null;
        }
        this.recordActionBeam({
          from: player,
          targetScope: 'all',
          fromTileIndex: fromTileBefore,
          toTileIndex: fromTileBefore,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'hidden_dark',
          icon: '🌙',
          accentHex: '#6366f1',
          actionVerb: '操纵天象',
          effectSummary: '锁定下一轮必定为【黑桃黑夜】',
          detailText: `${player.name} 暗中改写昼夜判定牌，下一轮全楼将准时停电进入黑夜！`,
        });
        this.addLog(`🌑 ${player.name} 释放隐藏攻击【07·黑夜延长】，强行锁定下一轮为【黑桃黑夜】！`, 'night', 'ZHANBO');
        break;
      }
      case 'gold_siphon': {
        const richest = this.state.players
          .filter((p) => p.isAlive && p.id !== player.id)
          .sort((a, b) => b.gold - a.gold)[0];
        if (richest) {
          const stolen = Math.min(2, richest.gold);
          richest.gold -= stolen;
          this.addGold(player, stolen);
          this.recordActionBeam({
            from: player,
            to: richest,
            targetScope: 'player',
            fromTileIndex: fromTileBefore,
            toTileIndex: richest.position,
            label: `隐藏·${def.name}`,
            sourceType: 'hidden',
            vfx: 'snatch',
            icon: '💰',
            accentHex: '#facc15',
            actionVerb: '元宝虹吸',
            effectSummary: `从 ${richest.name} 吸走 ${stolen} 个金元宝`,
            detailText: `暗影虹吸锁定了最富有的 ${richest.name}，当场吸走 ${stolen} 颗金元宝！`,
          });
          this.addLog(`🌑 ${player.name} 释放隐藏攻击【08·元宝虹吸】，从 ${richest.name} 吸走 ${stolen} 个金元宝！`, 'gold', 'ZHANBO');
        }
        break;
      }
      case 'pact_reflect': {
        player.hasPactReflect = true;
        this.recordActionBeam({
          from: player,
          targetScope: 'self',
          fromTileIndex: fromTileBefore,
          toTileIndex: fromTileBefore,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'deceive',
          icon: '🔄',
          accentHex: '#c084fc',
          actionVerb: '展开暗印',
          effectSummary: '获得【契约反噬】反伤护印',
          detailText: `${player.name} 周身浮现诡异反伤暗印：下次受击时免伤并反弹攻击者 2 点血量！`,
        });
        this.addLog(`🌑 ${player.name} 释放隐藏攻击【09·契约反噬】，周身浮现诡异反伤暗印！`, 'night', 'ZHANBO');
        break;
      }
      case 'uno_storm': {
        this.state.turnDirection = this.state.turnDirection === 1 ? -1 : 1;
        for (const p of this.state.players) {
          if (p.isAlive && p.id !== player.id) {
            p.position = Math.max(0, p.position - 1);
            if (p.hand.length > 0) this.state.discard.push(p.hand.pop()!);
          }
        }
        this.recordActionBeam({
          from: player,
          targetScope: 'all',
          fromTileIndex: fromTileBefore,
          toTileIndex: fromTileBefore,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'uno_reverse',
          icon: '🌪️',
          accentHex: '#f43f5e',
          actionVerb: '席卷全场',
          effectSummary: '顺位反转 · 其余全员退 1 格并弃 1 牌',
          detailText: `逆转风暴席卷七重圣峰！行动方向翻转，除 ${player.name} 外所有存活玩家后退 1 格并弃 1 牌！`,
        });
        this.addLog(`🌑 ${player.name} 释放隐藏攻击【10·UNO 逆转风暴】！顺位反转，其余人全员退 1 格弃 1 牌！`, 'danger', 'ZHANBO');
        break;
      }
      case 'card_seal': {
        target!.hasShield = false;
        target!.isRooted = true;
        this.applyDamage(target!, 1, '隐藏攻击·点卡封印', player);
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: `隐藏·${def.name}`,
          sourceType: 'hidden',
          vfx: 'lure',
          icon: '🔒',
          accentHex: '#e11d48',
          actionVerb: '封印重击',
          effectSummary: '破盾 · HP -1 · 定身 1 回合',
          detailText: `点卡封印击碎 ${target!.name} 的护盾，造成 1 点伤害并令其下回合无法移动！`,
        });
        this.addLog(`🌑 ${player.name} 释放隐藏攻击【11·点卡封印】，破除 ${target!.name} 护盾并定身扣 1 血！`, 'danger', 'ZHANBO');
        break;
      }
      case 'earth_cataclysm': {
        const ringFloor = target!.position >= 30 ? 20 : target!.position >= 16 ? 6 : 0;
        const nextPos = Math.max(ringFloor, target!.position - 10);
        const drop = target!.position - nextPos;
        target!.position = nextPos;
        this.recordActionBeam({
          from: player,
          to: target!,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: toTileBefore,
          label: `终极·${def.name}`,
          sourceType: 'hidden',
          vfx: 'cataclysm',
          icon: '🌋',
          accentHex: '#ef4444',
          actionVerb: '撕裂大地',
          effectSummary: `暴退 ${drop} 格（跌至第 ${nextPos + 1} 格）！`,
          detailText: `${player.name} 撕裂了 ${target!.name} 脚下的乐高底板，将其从第 ${toTileBefore + 1} 格一路震退至第 ${nextPos + 1} 格！`,
          durationMs: 6000,
        });
        this.addLog(
          `🌋 ${player.name} 释放终极隐藏攻击【12·大地裂变】！！撕裂乐高底板，${target!.name} 暴退 ${drop} 格！`,
          'alarm',
          'ZHANBO',
        );
        break;
      }
    }

    this.checkVictory();
    return { ok: true };
  }

  private handleKunlunCashPower(
    player: ServerPlayerState,
    mode: 'BOOST_SELF' | 'KNOCK_LEADER',
  ): EngineActionResult {
    if (player.roleId !== 'kunlun_slave') return { ok: false, error: '仅【昆仑奴】可发动点卡钞能力' };
    if (player.kunlunEnergy < 3) return { ok: false, error: '需攒满 3 点点卡能量方可发动（当前 ' + player.kunlunEnergy + '/3）' };

    player.kunlunEnergy = 0;
    this.incrementQuest(player, 1);

    const fromTileBefore = player.position;
    if (mode === 'BOOST_SELF') {
      this.movePlayer(player, 4, 'walk');
      const moved = player.position - fromTileBefore;
      if (player.isAlive) {
        player.hand.push(...this.drawCards(1, true));
        this.recordActionBeam({
          from: player,
          targetScope: 'self',
          fromTileIndex: fromTileBefore,
          toTileIndex: player.position,
          label: '点卡钞能力·冲刺',
          sourceType: 'skill',
          vfx: 'cash_power',
          icon: '💳',
          accentHex: '#22d3ee',
          actionVerb: '爆发钞能力',
          effectSummary: `怒冲前进 ${moved} 格 · 摸 1 张精选神卡`,
          detailText: `${player.name} 消耗 3 点点卡能量，强行推进至第 ${player.position + 1} 格并摸取 1 张精选牌！`,
        });
        this.addLog(`${ZHANBO_LINES.kunlunCash} ${player.name} 怒冲 ${moved} 格并摸取 1 张神卡！`, 'gold', 'ZHANBO');
      } else {
        this.recordActionBeam({
          from: player,
          targetScope: 'self',
          fromTileIndex: fromTileBefore,
          toTileIndex: player.position,
          label: '点卡钞能力·冲刺',
          sourceType: 'skill',
          vfx: 'cash_power',
          icon: '💳',
          accentHex: '#22d3ee',
          actionVerb: '爆发钞能力',
          effectSummary: `冲刺途中遭遇致命暗黑裂隙倒下`,
          detailText: `${player.name} 发动钞能力冲刺至第 ${player.position + 1} 格时踩中致命裂隙阵亡！`,
        });
      }
    } else {
      const leader = this.pickLeadingOpponent(player.id);
      if (leader) {
        const leaderBefore = leader.position;
        leader.position = Math.max(0, leader.position - 4);
        leader.hasShield = false;
        this.recordActionBeam({
          from: player,
          to: leader,
          targetScope: 'player',
          fromTileIndex: fromTileBefore,
          toTileIndex: leaderBefore,
          label: '点卡钞能力·击退',
          sourceType: 'skill',
          vfx: 'cash_power',
          icon: '⚡',
          accentHex: '#22d3ee',
          actionVerb: '钞能力轰击',
          effectSummary: `击退 ${leaderBefore - leader.position} 格 · 击碎护盾`,
          detailText: `${leader.name} 被钞能力从第 ${leaderBefore + 1} 格打退至第 ${leader.position + 1} 格并碎盾！`,
        });
        this.addLog(`${ZHANBO_LINES.kunlunCash} ${leader.name} 被钞能力强行打退 4 格并碎盾！`, 'danger', 'ZHANBO');
      }
    }

    if (!player.isAlive) {
      if (!this.checkVictory()) {
        this.advanceDayTurn();
      }
    } else {
      this.checkVictory();
    }
    return { ok: true };
  }

  private handleTriggerGoldDare(
    player: ServerPlayerState,
    targetPlayerId: string,
    dareId?: DareContractId,
  ): EngineActionResult {
    if (player.daredThisTurn) {
      return { ok: false, error: '每回合最多只能发动 1 次强制大冒险' };
    }
    const cost = player.roleId === 'thief' ? 4 : 5;
    if (player.gold < cost) {
      return { ok: false, error: `发动强制大冒险需要 ${cost} 个金元宝` };
    }
    const target = this.state.players.find(
      (p) => p.id === targetPlayerId && p.isAlive && p.id !== player.id,
    );
    if (!target) return { ok: false, error: '请选择有效的目标玩家' };

    if (dareId !== undefined && !this.state.availableDares.includes(dareId)) {
      return { ok: false, error: '本轮未开放该大冒险合约，请从当前 3 选 1 合约中选择' };
    }
    const pickedId: DareContractId = dareId ?? this.state.availableDares[0] ?? 'heavy_burden';
    const dare = DARE_CONTRACTS[pickedId];

    const fromTileBefore = player.position;
    const toTileBefore = target.position;
    player.gold -= cost;
    player.daredThisTurn = true;
    if (player.roleId === 'thief') this.incrementQuest(player, 1);

    this.addLog(
      `${player.name} 豪掷金元宝对 ${target.name} 下达【大冒险合约·${dare.name}】！${ZHANBO_LINES.goldDare}`,
      'gold',
      'ZHANBO',
    );

    if (this.state.config.enablePartyTruthDare) {
      target.activePartyPrompt = `${dare.partyPrompt}`;
    }

    // 2-gold shield breaks and halves the 5-gold dare impact rather than nullifying it completely!
    const shielded = target.hasShield;
    if (shielded) {
      target.hasShield = false;
    }

    let dareSummary = dare.name;
    let dareDetail = dare.description;
    switch (pickedId) {
      case 'heavy_burden': {
        if (shielded) {
          target.position = Math.max(0, target.position - 1);
          dareSummary = `护盾碎裂减半：后退 ${toTileBefore - target.position} 格（免除异种骰）`;
          dareDetail = `${target.name} 的护盾在【负重前行】冲击下碎裂，减半承受效果：后退至第 ${target.position + 1} 格，免除异种骰！`;
          this.addLog(`${target.name} 的护盾碎裂并减半承受【负重前行】：后退 1 格（免除异种骰）！`, 'info', 'SYSTEM');
        } else {
          target.position = Math.max(0, target.position - 2);
          target.isCursedDice = true;
          dareSummary = `后退 ${toTileBefore - target.position} 格 · 改掷【0/1/2 异种骰】`;
          dareDetail = `${target.name} 接下【负重前行】，从第 ${toTileBefore + 1} 格退至第 ${target.position + 1} 格且下回合改掷异种骰！`;
          this.addLog(`${target.name} 接下【负重前行】：后退 2 格且下回合只能掷 0/1/2 异种骰！`, 'danger', 'SYSTEM');
        }
        break;
      }
      case 'open_hand': {
        if (shielded) {
          for (const c of target.hand) {
            c.revealedUntilRound = this.state.round + 1;
          }
          dareSummary = '护盾碎裂减半：全手牌公开 1 轮（免伤）';
          dareDetail = `${target.name} 的护盾碎裂抵消了精神伤害，但仍被迫公开全部手牌 1 轮！`;
          this.addLog(`${target.name} 的护盾碎裂减半承受【明牌裸奔】：手牌公开 1 轮（免除扣血）！`, 'info', 'SYSTEM');
        } else {
          for (const c of target.hand) {
            c.revealedUntilRound = this.state.round + 2;
          }
          this.applyDamage(target, 1, '大冒险·明牌裸奔', player);
          dareSummary = '全手牌公开 2 轮 · HP -1';
          dareDetail = `${target.name} 接下【明牌裸奔】，全部手牌向全场公开 2 轮并承受 1 点伤害！`;
          this.addLog(`${target.name} 接下【明牌裸奔】：全部手牌向全场公开 2 轮且 HP -1！`, 'danger', 'SYSTEM');
        }
        break;
      }
      case 'duel_showdown': {
        const pScore = Math.floor(this.rng() * 13) + 1;
        const tScore = Math.floor(this.rng() * 13) + 1;
        // Ties favor initiator (pScore >= tScore); if target wins (tScore > pScore), target simply dodges without draining +2 gold!
        if (tScore > pScore) {
          dareSummary = shielded
            ? `护盾碎裂 · ${target.name}(${tScore}点) 险胜 ${player.name}(${pScore}点) 避险免罚`
            : `${target.name}(${tScore}点) 胜过 ${player.name}(${pScore}点) · 成功避险免罚`;
          dareDetail = `背水单挑！${target.name}(${tScore}点) 高于 ${player.name}(${pScore}点)，惊险避开惩罚！`;
          this.addLog(
            `【背水单挑】${target.name}(${tScore}点) 险胜 ${player.name}(${pScore}点)${shielded ? '（护盾已碎）' : ''}，成功避险免受惩罚！`,
            'info',
            'ZHANBO',
          );
        } else if (shielded) {
          target.position = Math.max(0, target.position - 2);
          dareSummary = `护盾碎裂减半：${player.name}(${pScore}点) 胜出 · 退 ${toTileBefore - target.position} 格（免伤免弃牌）`;
          dareDetail = `背水单挑落败，但护盾碎裂替 ${target.name}(${tScore}点) 挡下扣血与弃牌，仅退至第 ${target.position + 1} 格！`;
          this.addLog(
            `【背水单挑】${player.name}(${pScore}点) 胜过 ${target.name}(${tScore}点)！护盾碎裂减半惩罚，仅后退 2 格！`,
            'info',
            'ZHANBO',
          );
        } else {
          target.position = Math.max(0, target.position - 3);
          if (target.hand.length > 0) this.state.discard.push(target.hand.pop()!);
          this.applyDamage(target, 1, '大冒险·背水单挑落败', player);
          dareSummary = `${player.name}(${pScore}点) 碾压 · 退 ${toTileBefore - target.position} 格弃 1 牌 HP -1`;
          dareDetail = `背水单挑落败！${target.name}(${tScore}点) 退至第 ${target.position + 1} 格、弃 1 牌并承受 1 点伤害！`;
          this.addLog(`【背水单挑】${player.name}(${pScore}点) 碾压 ${target.name}(${tScore}点)！目标退 3 格弃 1 牌 HP -1！`, 'danger', 'ZHANBO');
        }
        break;
      }
      case 'vow_of_silence': {
        if (shielded) {
          target.isTipsy = true;
          if (target.hand.length > 0) this.state.discard.push(target.hand.pop()!);
          dareSummary = '护盾碎裂减半：弃 1 牌 · 微醺（免除禁牌）';
          dareDetail = `${target.name} 的护盾碎裂减半承受【沉默誓言】，仅弃 1 牌并陷入微醺（下回合仍可出牌）！`;
          this.addLog(`${target.name} 的护盾碎裂减半承受【沉默誓言】：仅弃 1 牌并微醺（免除禁牌）！`, 'info', 'SYSTEM');
        } else {
          target.isTipsy = true;
          target.isSilencedCards = true;
          for (let i = 0; i < 2 && target.hand.length > 0; i++) {
            this.state.discard.push(target.hand.pop()!);
          }
          dareSummary = '弃 2 牌 · 微醺 · 下回合禁止出牌';
          dareDetail = `${target.name} 接下【沉默誓言】，丢弃最多 2 张手牌、陷入微醺且下回合禁牌！`;
          this.addLog(`${target.name} 接下【沉默誓言】：弃 2 牌、微醺且下回合禁止出牌！`, 'danger', 'SYSTEM');
        }
        break;
      }
    }

    this.recordActionBeam({
      from: player,
      to: target,
      targetScope: 'player',
      fromTileIndex: fromTileBefore,
      toTileIndex: toTileBefore,
      label: `大冒险·${dare.name}`,
      sourceType: 'dare',
      vfx: 'gold_dare',
      icon: '🔥',
      accentHex: '#f59e0b',
      actionVerb: '下达大冒险',
      effectSummary: dareSummary,
      detailText: dareDetail,
      ...(shielded ? { blockedBy: 'shield' as const } : {}),
      durationMs: 5600,
    });

    this.checkVictory();
    return { ok: true };
  }

  private discloseTruth(player: ServerPlayerState) {
    const { disclosure, revealedCardUids } = buildNextTruthDisclosure({
      roleId: player.roleId,
      gold: player.gold,
      hand: player.hand,
      round: this.state.round,
      existingDisclosures: player.truthDisclosures,
      allActiveRoleIds: this.state.players.map((p) => p.roleId),
      rng: this.rng,
    });
    player.truthDisclosures.push(disclosure);
    for (const card of player.hand) {
      if (revealedCardUids.includes(card.uid)) {
        card.revealedUntilRound = this.state.round + 2;
      }
    }
    return disclosure;
  }

  private handleGhostPlacePrank(
    player: ServerPlayerState,
    targetTileIndex?: number,
  ): EngineActionResult {
    if (player.isAlive) return { ok: false, error: '仅阵亡化作场外幽灵的玩家可投放幽灵恶作剧' };
    if (player.lastGhostPrankRound === this.state.round) {
      return { ok: false, error: '本轮你已经投放过一次幽灵恶作剧啦，下轮再来！' };
    }
    const goalIdx = this.getGoalTileIndex();
    let chosenIdx: number | null = null;
    if (targetTileIndex !== undefined) {
      if (targetTileIndex < 1 || targetTileIndex >= goalIdx || !this.state.tiles[targetTileIndex]) {
        return { ok: false, error: `幽灵鬼火只能投放在第 2 格至第 ${goalIdx} 格之间` };
      }
      const targetTile = this.state.tiles[targetTileIndex];
      if (targetTile.ghostPrankBy) {
        return { ok: false, error: '该格已有其他幽灵埋下的鬼火，禁止覆盖！' };
      }
      if (targetTile.hasMazeWall || targetTile.hasDarkRift) {
        return { ok: false, error: '该格已有高墙或暗黑裂隙，请选择其他空格投放鬼火' };
      }
      chosenIdx = targetTileIndex;
    } else {
      const leader = this.state.players
        .filter((p) => p.isAlive)
        .sort((a, b) => b.position - a.position)[0];
      const base = leader ? leader.position : 3;
      for (const offset of [2, 3, 4, 1, 5]) {
        const cand = Math.min(goalIdx - 1, Math.max(1, base + offset));
        const tile = this.state.tiles[cand];
        if (tile && !tile.hasMazeWall && !tile.hasDarkRift && !tile.ghostPrankBy) {
          chosenIdx = cand;
          break;
        }
      }
      if (chosenIdx === null) {
        for (let idx = 1; idx < goalIdx; idx++) {
          const tile = this.state.tiles[idx];
          if (tile && !tile.hasMazeWall && !tile.hasDarkRift && !tile.ghostPrankBy) {
            chosenIdx = idx;
            break;
          }
        }
      }
      if (chosenIdx === null) {
        return { ok: false, error: '当前棋盘没有可投放鬼火的空位' };
      }
    }

    this.state.tiles[chosenIdx].ghostPrankBy = player.name;
    player.lastGhostPrankRound = this.state.round;
    this.addLog(
      `👻 场外幽灵 ${player.name} 在第 ${chosenIdx + 1} 格偷偷埋下了一团【恶作剧鬼火】！`,
      'night',
      'ZHANBO',
    );
    return { ok: true };
  }

  private accuseRole(player: ServerPlayerState, targetId: string, role: RoleId): EngineActionResult {
    if (this.state.config.tutorialLesson === 1) {
      return { ok: false, error: '第一课专注跑图与出牌，第二课将正式解锁身份指认！' };
    }
    if (player.accusedThisTurn) return { ok: false, error: '本回合已经指认过了' };
    if (player.gold < ACCUSATION_COST) return { ok: false, error: '指认需要 2 元宝' };
    const target = this.state.players.find((p) => p.id === targetId && p.isAlive && p !== player);
    if (!target || target.roleExposedPublicly || player.inspectedRoles[targetId]) {
      return { ok: false, error: '只能指认尚未确认身份的存活对手' };
    }
    if (!this.state.players.some((p) => p.roleId === role)) {
      return { ok: false, error: '本局未启用该职业' };
    }

    player.gold -= ACCUSATION_COST;
    player.accusedThisTurn = true;
    if (target.roleId === role) {
      player.inspectedRoles[target.id] = role;
      if (player.hasSummitMark) {
        // Already holds Summit Mark: immediately reward +3 gold & draw 1 card instead of useless fragments!
        this.addGold(player, 3);
        player.hand.push(...this.drawCards(1));
        if (player.roleId === 'thief' && player.gold >= 6) this.incrementQuest(player, 1);
        this.addLog(
          `${player.name} 已持有【登顶印记】，再次精准指认了 ${target.name}，立刻获得 +3 元宝并摸取 1 张牌！`,
          'gold',
        );
        return { ok: true };
      }
      player.markFragments = Math.min(FRAGMENTS_PER_MARK, player.markFragments + 1);
      if (player.markFragments === FRAGMENTS_PER_MARK) {
        player.hasSummitMark = true;
        player.hasShield = true;
        // Allow temporary hand overflow mid-turn so newly rewarded stratagem card is never instantly discarded!
        player.hand.push(...this.drawCards(1, true));
        this.addLog(
          `${player.name} 成功指认了 ${target.name} 并合成【登顶印记】，立刻获得护盾与 1 张精选锦囊！`,
          'gold',
        );
        return { ok: true };
      }
      this.addLog(
        `${player.name} 成功指认了 ${target.name}（身份仅指认者可见，印记碎片 ${player.markFragments}/${FRAGMENTS_PER_MARK}）。`,
        'gold',
      );
    } else {
      const truth = this.discloseTruth(player);
      this.addLog(`${player.name} 指认失误，公开自己的情报！${truth.summary}`, 'danger');
    }
    return { ok: true };
  }

  private startDefendInterrupt(
    attacker: ServerPlayerState,
    defender: ServerPlayerState,
    sourceLabel: string,
    damage: number,
    hits: number,
    retreatOnResolve?: number,
    proxyPlayer?: ServerPlayerState,
  ): 'pact_reflect' | 'shield' | 'pending' {
    // Pact Reflect check! Pass isBacklash=true so passive reflect kill NEVER falsely exposes Assassin!
    if (defender.hasPactReflect) {
      defender.hasPactReflect = false;
      this.applyDamage(attacker, 2, '契约反噬反弹', defender, { isBacklash: true });
      this.addLog(
        `💥 ${defender.name} 触发【契约反噬】！免疫【${sourceLabel}】并反弹 ${attacker.name} 2 点血量！`,
        'alarm',
        'ZHANBO',
      );
      this.checkVictory();
      return 'pact_reflect';
    }

    if (defender.hasShield) {
      defender.hasShield = false;
      this.addLog(`${defender.name} 的护盾完美挡住了来自 ${attacker.name} 的【${sourceLabel}】！`, 'info', 'SYSTEM');
      return 'shield';
    }

    const partyQuestion = this.state.config.enablePartyTruthDare
      ? PARTY_TRUTH_QUESTIONS[Math.floor(this.rng() * PARTY_TRUTH_QUESTIONS.length)]
      : undefined;

    const now = Date.now();
    this.state.pausedTurnRemainingMs =
      this.state.phaseDeadlineMs !== null ? Math.max(5_000, this.state.phaseDeadlineMs - now) : null;
    if (this.state.config.botSpeed !== 'fast') {
      this.lastBotStepMs = Math.max(this.lastBotStepMs, now);
    }

    const intrDeadline = this.computeDeadline(now);
    const validProxy =
      proxyPlayer && proxyPlayer.id !== attacker.id && proxyPlayer.id !== defender.id
        ? proxyPlayer
        : undefined;
    this.state.phase = 'INTERRUPT_RESPONSE';
    this.state.activeInterrupt = {
      kind: 'DEFEND_CHOICE',
      attackerId: attacker.id,
      ...(validProxy ? { proxyPlayerId: validProxy.id } : {}),
      defenderId: defender.id,
      sourceLabel,
      damage,
      remainingHits: hits,
      deadlineMs: intrDeadline,
      resumePhase: 'DAY_TURN_MAIN',
      retreatOnResolve,
      partyTruthQuestion: partyQuestion,
    };
    this.state.phaseDeadlineMs = intrDeadline;
    return 'pending';
  }

  private resolveDefendChoice(
    player: ServerPlayerState,
    choice: 'DISCARD_ALL' | 'TRUTH' | 'FAKE_TRUTH',
    now: number = Date.now(),
  ): EngineActionResult {
    const intr = this.state.activeInterrupt;
    if (!intr || intr.kind !== 'DEFEND_CHOICE') {
      return { ok: false, error: '当前没有防御二选一请求' };
    }
    if (intr.defenderId !== player.id) {
      return { ok: false, error: '只有被攻击的玩家才能做出防御抉择' };
    }

    const attacker = this.state.players.find((p) => p.id === intr.attackerId);
    let outcomeText = '';
    let outcomeTone: NonNullable<ActionBeamView['outcomeTone']> = 'info';

    if (choice === 'DISCARD_ALL') {
      if (!canDiscardAllToDefend(player.hand.length)) {
        return { ok: false, error: '手牌少于 2 张时无法选择“弃光手牌”，必须说出真心话！' };
      }
      const discardedCount = player.hand.length;
      this.state.discard.push(...player.hand);
      player.hand = [];
      player.fakeRevealedCards = [];

      let proxyNote = '';
      if (intr.proxyPlayerId) {
        const proxy = this.state.players.find(
          (p) => p.id === intr.proxyPlayerId && p.isAlive && p.id !== player.id,
        );
        if (proxy) {
          this.addGold(proxy, 1);
          proxy.hand.push(...this.drawCards(1));
          proxyNote = `；工具人 ${proxy.name} 趁机白赚 +1 元宝并摸 1 张牌`;
        }
      }

      outcomeText = `${player.name} 弃光全部 ${discardedCount} 张手牌，死守秘密${proxyNote}`;
      outcomeTone = 'shield';
      this.addLog(
        `${player.name} 狠心弃光了全部 ${discardedCount} 张手牌，死守秘密并抵消了【${intr.sourceLabel}】${proxyNote}！`,
        'info',
        'ZHANBO',
      );
    } else if (choice === 'FAKE_TRUTH') {
      const deceiveIdx = player.hand.findIndex((c) => c.kind === 'stratagem_deceive');
      if (deceiveIdx < 0) {
        return { ok: false, error: '手牌中没有【瞒天过海】，无法伪造假真心话！' };
      }
      const handCountAtDefense = player.hand.length;
      const alreadyExhaustedIntel = hasExhaustedAllTruthTiers(player.truthDisclosures);
      const shouldDealRealDamage =
        !canDiscardAllToDefend(handCountAtDefense) && alreadyExhaustedIntel && intr.damage > 0;

      const [used] = player.hand.splice(deceiveIdx, 1);
      this.state.discard.push(used);
      // Draw 1 replacement card immediately so public handCount stays indistinguishable from real Truth!
      player.hand.push(...this.drawCards(1));
      player.truthDefensesCount += 1;
      const goldReward = computeTruthGoldReward(player.truthDisclosures, player.roleExposedPublicly);
      if (goldReward > 0) this.addGold(player, goldReward);
      if (player.roleId === 'mage') this.incrementQuest(player, 1);

      const { disclosure: fakeDisclosure, fakeRevealedCards } = buildFakeTruthWithCards({
        roleId: player.roleId,
        gold: player.gold,
        hand: player.hand,
        round: this.state.round,
        existingDisclosures: player.truthDisclosures,
        allActiveRoleIds: this.state.players.map((p) => p.roleId),
        rng: this.rng,
      });
      player.truthDisclosures.push(fakeDisclosure);
      for (const fakeCard of fakeRevealedCards) {
        player.fakeRevealedCards.push({
          card: fakeCard,
          revealedUntilRound: this.state.round + 2,
        });
      }

      // Notice: log & outcomeText look IDENTICAL to a real Truth disclosure so nobody knows they bluffed!
      if (shouldDealRealDamage) {
        outcomeText = `${player.name} 手牌不足且情报已尽，惨遭破防（HP -${intr.damage}）· ${fakeDisclosure.summary}`;
        outcomeTone = 'danger';
        this.addLog(
          `💥 ${player.name} 手牌少于 2 张且全部 4 层情报早已公开，遭到【${intr.sourceLabel}】破防实伤（HP -${intr.damage}）！${fakeDisclosure.summary}`,
          'danger',
          'ZHANBO',
        );
        this.applyDamage(player, intr.damage, `攻击破防·${intr.sourceLabel}`, attacker);
      } else {
        const rewardLabel = goldReward > 0 ? `+${goldReward} 元宝` : '情报已满/身份公开，+0 元宝';
        outcomeText = `${player.name} 说出真心话（${rewardLabel}）· ${fakeDisclosure.summary}`;
        outcomeTone = goldReward > 0 ? 'gold' : 'info';
        this.addLog(
          `${player.name} 选择说出真心话（免伤，${rewardLabel}）！${fakeDisclosure.summary}`,
          goldReward > 0 ? 'gold' : 'info',
          'ZHANBO',
        );
      }
    } else {
      const handCountAtDefense = player.hand.length;
      const alreadyExhaustedIntel = hasExhaustedAllTruthTiers(player.truthDisclosures);
      const shouldDealRealDamage =
        !canDiscardAllToDefend(handCountAtDefense) && alreadyExhaustedIntel && intr.damage > 0;

      player.truthDefensesCount += 1;
      const goldReward = computeTruthGoldReward(player.truthDisclosures, player.roleExposedPublicly);
      if (goldReward > 0) this.addGold(player, goldReward);
      const disclosure = this.discloseTruth(player);

      if (shouldDealRealDamage) {
        outcomeText = `${player.name} 手牌不足且情报已尽，惨遭破防（HP -${intr.damage}）· ${disclosure.summary}`;
        outcomeTone = 'danger';
        this.addLog(
          `💥 ${player.name} 手牌少于 2 张且全部 4 层情报早已公开，遭到【${intr.sourceLabel}】破防实伤（HP -${intr.damage}）！${disclosure.summary}`,
          'danger',
          'ZHANBO',
        );
        this.applyDamage(player, intr.damage, `攻击破防·${intr.sourceLabel}`, attacker);
      } else {
        const rewardLabel = goldReward > 0 ? `+${goldReward} 元宝` : '情报已满/身份公开，+0 元宝';
        outcomeText = `${player.name} 说出真心话（${rewardLabel}）· ${disclosure.summary}`;
        outcomeTone = goldReward > 0 ? 'gold' : 'info';
        this.addLog(
          `${player.name} 选择说出真心话（免伤，${rewardLabel}）！${disclosure.summary}`,
          goldReward > 0 ? 'gold' : 'info',
          'ZHANBO',
        );
      }
    }

    if (intr.retreatOnResolve && player.isAlive) {
      const beforePos = player.position;
      player.position = Math.max(0, player.position - intr.retreatOnResolve);
      const actualRetreat = beforePos - player.position;
      outcomeText +=
        actualRetreat > 0
          ? `（额外后退 ${actualRetreat} 格至第 ${player.position + 1} 格）`
          : '（已在起点，无法再退）';
    }
    this.attachBeamOutcome(intr.beamId, outcomeText, outcomeTone);

    if (intr.remainingHits > 1 && player.isAlive) {
      intr.remainingHits -= 1;
      intr.deadlineMs = this.computeDeadline(now);
      this.state.phaseDeadlineMs = intr.deadlineMs;
      this.addLog(`暴击连击尚未结束！${player.name} 必须继续应对第 2 发攻击！`, 'danger', 'ZHANBO');
      return { ok: true };
    }

    const resumePhase = intr.resumePhase;
    const restoredRemaining = this.state.pausedTurnRemainingMs;
    this.state.activeInterrupt = null;
    this.state.phase = resumePhase;
    this.state.pausedTurnRemainingMs = null;
    this.state.phaseDeadlineMs =
      restoredRemaining !== null ? now + restoredRemaining : this.computeDeadline(now);
    this.checkVictory();
    return { ok: true };
  }

  private startWhyQteInterrupt(attacker: ServerPlayerState, target: ServerPlayerState): void {
    const now = Date.now();
    this.state.pausedTurnRemainingMs =
      this.state.phaseDeadlineMs !== null ? Math.max(5_000, this.state.phaseDeadlineMs - now) : null;
    if (this.state.config.botSpeed !== 'fast') {
      this.lastBotStepMs = Math.max(this.lastBotStepMs, now);
    }
    const template = WHY_QTE_PROMPTS[Math.floor(this.rng() * WHY_QTE_PROMPTS.length)];
    const activeKeywords = this.getActiveTabooKeywords();
    // Use target's own locked taboo keyword so the QTE is fair for the target and NEVER leaks other players' secret words
    const trapKeyword = target.tabooKeyword ?? activeKeywords[0] ?? '禁忌词';
    const trapText = template.buildTrapText(trapKeyword);
    const safePool = [...template.safeOptions, ...SAFE_QTE_FALLBACK_OPTIONS].filter(
      (opt) => detectTabooKeywords(opt, [trapKeyword, ...activeKeywords]).length === 0,
    );
    const safe1 = safePool[0] ?? '……（保持沉默）';
    const safe2 = safePool[1] ?? '👍（只比个赞）';
    const rawOptions = shuffleArray(
      [
        { id: `qte_${randomHex(4)}`, text: trapText, isTrap: true },
        { id: `qte_${randomHex(4)}`, text: safe1, isTrap: false },
        { id: `qte_${randomHex(4)}`, text: safe2, isTrap: false },
      ],
      this.rng,
    );

    const trapOpt = rawOptions.find((o) => o.isTrap)!;
    const intrDeadline = this.computeDeadline(now);

    this.state.phase = 'INTERRUPT_RESPONSE';
    this.state.activeInterrupt = {
      kind: 'WHY_QTE',
      attackerId: attacker.id,
      targetId: target.id,
      prompt: template.prompt,
      options: rawOptions.map((o) => ({ id: o.id, text: o.text })),
      trapOptionId: trapOpt.id,
      deadlineMs: intrDeadline,
      resumePhase: 'DAY_TURN_MAIN',
    };
    this.state.phaseDeadlineMs = intrDeadline;
    this.addLog(
      `${attacker.name} 对 ${target.name} 打出【灵魂拷问】！千万别手滑点到含本局禁词的选项！`,
      'alarm',
      'ZHANBO',
    );
  }

  private resolveWhyQte(player: ServerPlayerState, optionId: string, now: number = Date.now()): EngineActionResult {
    const intr = this.state.activeInterrupt;
    if (!intr || intr.kind !== 'WHY_QTE') return { ok: false, error: '当前没有灵魂拷问' };
    if (intr.targetId !== player.id) return { ok: false, error: '不是你被拷问' };

    const hitTrap = optionId === intr.trapOptionId;
    const resumePhase = intr.resumePhase;
    const restoredRemaining = this.state.pausedTurnRemainingMs;
    this.state.activeInterrupt = null;
    this.state.phase = resumePhase;
    this.state.pausedTurnRemainingMs = null;
    this.state.phaseDeadlineMs =
      restoredRemaining !== null ? now + restoredRemaining : this.computeDeadline(now);

    if (hitTrap) {
      this.triggerWhyAlarm(player, '手滑点中灵魂拷问里的禁词选项');
      this.attachBeamOutcome(
        intr.beamId,
        `🚨 ${player.name} 中招触发全局禁词红警报，罚喝冰锐！`,
        'alarm',
      );
    } else {
      this.attachBeamOutcome(intr.beamId, `${player.name} 冷静躲过了灵魂拷问陷阱！`, 'shield');
      this.addLog(`${player.name} 冷静躲过了灵魂拷问陷阱，稳如老狗！`, 'info', 'SYSTEM');
    }
    this.checkVictory();
    return { ok: true };
  }

  public handleChat(playerId: string, text: string): EngineActionResult {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: '仅房间内玩家可发言' };

    const isActiveMatch =
      this.state.phase !== 'LOBBY' &&
      this.state.phase !== 'SETUP_DEAL' &&
      this.state.phase !== 'GAME_OVER';
    const isEmojiOnly = /^[\p{Emoji}\s]+$/u.test(text);
    if (
      isActiveMatch &&
      player.isAlive &&
      player.roleId === 'kunlun_slave' &&
      !isEmojiOnly
    ) {
      return { ok: false, error: '【昆仑奴哑巴铁律】对局中无法发送文字，只能发送表情符号！' };
    }

    if (
      isActiveMatch &&
      player.isAlive &&
      player.chatMutedUntilRound >= this.state.round &&
      !isEmojiOnly
    ) {
      return { ok: false, error: '👻 你踩中了幽灵鬼火的封口咒，1 轮内仅可发送表情符号！' };
    }

    const activeKeywords = isActiveMatch ? this.getActiveTabooKeywords() : [];
    const hitTaboo =
      isActiveMatch &&
      player.isAlive &&
      detectTabooKeywords(text, activeKeywords).length > 0;

    this.state.chat.push({
      id: `chat_${Date.now()}_${Math.floor(this.rng() * 10000)}`,
      senderId: player.id,
      senderName: player.name,
      text,
      timestamp: Date.now(),
      triggeredAlarm: hitTaboo,
    });

    if (hitTaboo) {
      this.triggerWhyAlarm(player, `在聊天室发言「${text}」触发了全局暗设禁词`);
      this.checkVictory();
    }

    return { ok: true };
  }

  public triggerWhyAlarm(offender: ServerPlayerState, reason: string): void {
    this.state.alarmFlashUntilMs = Date.now() + 3500;
    offender.whyTrapsTriggered += 1;
    this.logger.logOps?.('GAME:WHY_ALARM', {
      room: this.state.roomCode,
      round: this.state.round,
      offender: offender.name,
    });

    if (offender.roleId === 'immortal_elder' && !offender.usedElderAlarmImmunity) {
      offender.usedElderAlarmImmunity = true;
      this.addLog(
        `🚨 红警报响起！${offender.name} ${reason}，但凭借【神仙长老】道心免疫了首次冰锐扣血！`,
        'alarm',
        'ZHANBO',
      );
    } else {
      offender.isTipsy = true;
      this.applyDamage(offender, 1, '触发全局禁词红警报罚冰锐');
      this.addLog(
        `🚨 ${ZHANBO_LINES.alarmWhy} ${offender.name} ${reason}，被迫灌下一瓶百加得冰锐（HP -1，下轮微醺）！`,
        'alarm',
        'ZHANBO',
      );
    }

    for (const p of this.state.players) {
      if (p.isAlive && p.roleId === 'demon_lord' && p.id !== offender.id) {
        this.healPlayer(p, 1, '魔王被动·警报混乱汲取');
        p.hand.push(...this.drawCards(1));
        this.incrementQuest(p, 1);
      }
    }
  }

  private recordHpEvent(
    target: ServerPlayerState,
    prevHp: number,
    newHp: number,
    source: string,
    forceRecord = false,
  ): void {
    if (!forceRecord && prevHp === newHp) return;
    target.hpHistory.push({
      id: `hp_${Date.now()}_${target.hpHistory.length + 1}`,
      prevHp,
      newHp,
      delta: newHp - prevHp,
      source,
      round: this.state.round,
      timestamp: Date.now(),
    });
    if (target.hpHistory.length > 20) {
      target.hpHistory.splice(0, target.hpHistory.length - 20);
    }
  }

  private healPlayer(target: ServerPlayerState, amount: number, source: string): void {
    if (!target.isAlive || amount <= 0) return;
    const prevHp = target.hp;
    target.hp = Math.min(target.maxHp, prevHp + amount);
    if (target.hp !== prevHp) {
      this.recordHpEvent(target, prevHp, target.hp, source);
      this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:HP', {
        r: this.state.round,
        phase: this.state.phase,
        player: target.name,
        role: target.roleId,
        hp: `${prevHp}->${target.hp}`,
        delta: `+${target.hp - prevHp}`,
        pos: target.position + 1,
        src: source,
        alive: true,
      });
    }
  }

  private applyDamage(
    target: ServerPlayerState,
    amount: number,
    source: string,
    attacker?: ServerPlayerState,
    opts?: { isBacklash?: boolean },
  ): void {
    if (!target.isAlive) {
      this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:ANOMALY', {
        reason: 'damage_on_dead_player',
        r: this.state.round,
        phase: this.state.phase,
        player: target.name,
        amount,
        src: source,
      });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:ANOMALY', {
        reason: 'invalid_damage_amount',
        r: this.state.round,
        phase: this.state.phase,
        player: target.name,
        amount,
        src: source,
      });
      return;
    }
    if (amount >= 4) {
      this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:ANOMALY', {
        reason: 'high_single_hit_damage',
        r: this.state.round,
        phase: this.state.phase,
        player: target.name,
        beforeHp: target.hp,
        amount,
        src: source,
      });
    }

    const prevHp = target.hp;
    target.hp = Math.max(0, prevHp - amount);
    if (attacker && attacker.id !== target.id) {
      attacker.damageDealt += Math.min(prevHp, amount);
    }

    if (target.hp === 0 && target.isAlive) {
      // Demon-God Pact lethal immunity: lock HP at 1 + grant shield instead of healing 1 -> 2 HP!
      if (target.hasPactRevive) {
        target.hasPactRevive = false;
        target.hp = 1;
        target.hasShield = true;
        this.recordHpEvent(target, prevHp, 1, `${source}（触发神鬼契约免死庇护：锁血 1 HP + 护盾）`, true);
        this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:HP', {
          r: this.state.round,
          phase: this.state.phase,
          player: target.name,
          role: target.roleId,
          hp: `${prevHp}->1`,
          delta: 1 - prevHp,
          pos: target.position + 1,
          src: `${source}[契约免死]`,
          alive: true,
        });
        this.addLog(
          `⛩️ ${target.name} 濒死之际触发【神鬼契约·上帝庇护】！锁血至 1 HP 并展开一层免伤护盾！`,
          'night',
          'ZHANBO',
        );
        return;
      }

      target.isAlive = false;
      target.isGhost = true;
      target.eliminatedRound = this.state.round;
      target.roleExposedPublicly = true;
      target.deathSummary = {
        source,
        prevHp,
        round: this.state.round,
        timestamp: Date.now(),
      };
      this.recordHpEvent(target, prevHp, 0, source);
      this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:HP', {
        r: this.state.round,
        phase: this.state.phase,
        player: target.name,
        role: target.roleId,
        hp: `${prevHp}->0`,
        delta: -prevHp,
        pos: target.position + 1,
        src: source,
        alive: false,
      });

      // Assassin daytime kill rule: exposes assassin identity ONLY on proactive daytime kills (never passive backlash!)
      if (
        attacker &&
        attacker.id !== target.id &&
        attacker.roleId === 'assassin' &&
        this.state.timeOfDay === 'DAY' &&
        !opts?.isBacklash
      ) {
        attacker.roleExposedPublicly = true;
        this.addLog(
          `⚠️ ${attacker.name} 违反【白天禁杀铁律】，其【杀手】身份已向全场曝光！`,
          'alarm',
          'ZHANBO',
        );
      }

      this.addLog(
        `💀 ${target.name}（真实身份：${ROLE_DEFINITIONS[target.roleId].name}）因「${source}」血量归零，化作场外幽灵！`,
        'danger',
        'ZHANBO',
      );
      for (const p of this.state.players) {
        if (p.isAlive && p.roleId === 'demon_lord') {
          this.healPlayer(p, 1, '魔王被动·他人阵亡汲取');
          this.incrementQuest(p, 1);
        }
      }
      if (!target.hasPact) {
        const remainingAlive = this.state.players.filter((p) => p.isAlive);
        if (remainingAlive.length >= 2 && remainingAlive.every((p) => p.hasPact)) {
          this.addLog(
            '⛩️ 场上已无未签契约的存活者，创界山终局门禁碎裂！契约者现可直接登顶触发决赛！',
            'gold',
            'ZHANBO',
          );
        }
      }
      return;
    }

    this.recordHpEvent(target, prevHp, target.hp, source);
    this.logger.logMatchAudit?.(this.state.roomCode, 'GAME:HP', {
      r: this.state.round,
      phase: this.state.phase,
      player: target.name,
      role: target.roleId,
      hp: `${prevHp}->${target.hp}`,
      delta: target.hp - prevHp,
      pos: target.position + 1,
      src: source,
      alive: true,
    });
  }

  private incrementQuest(player: ServerPlayerState, delta: number): void {
    const target = ROLE_DEFINITIONS[player.roleId].questTarget;
    player.questProgress = Math.min(target, player.questProgress + delta);
    if (!player.questCompleted && player.questProgress >= target) {
      player.questCompleted = true;
      player.hasSummitMark = true;
      this.addGold(player, 2);
    }
  }

  private pickLeadingOpponent(excludePlayerId: string): ServerPlayerState | null {
    const candidates = this.state.players
      .filter((p) => p.isAlive && p.id !== excludePlayerId)
      .sort((a, b) => b.position - a.position || b.gold - a.gold);
    return candidates[0] ?? null;
  }

  private handleSandboxCommand(
    player: ServerPlayerState,
    cmd: 'ADD_GOLD' | 'FORCE_NIGHT' | 'OPEN_BRIBE_PACT' | 'TRIGGER_FINALE',
    finaleId?: 'random' | 'showdown' | 'uno_bomb' | 'bacardi_guess',
  ): EngineActionResult {
    if (cmd === 'ADD_GOLD') {
      this.addGold(player, 5);
      this.addLog(`🛠️ 沙盒测试：${player.name} 领取了 +5 颗测试金元宝！`, 'gold', 'SYSTEM');
      return { ok: true };
    }
    if (cmd === 'FORCE_NIGHT') {
      this.state.activeInterrupt = null;
      this.state.pendingTileChoice = null;
      this.state.finale = null;
      this.state.timeOfDay = 'NIGHT';
      this.state.phase = 'NIGHT_ACTION';
      this.state.dayFirstPlayerId = null;
      this.state.phaseDeadlineMs = this.computeDeadline();
      for (const p of this.state.players) p.nightSubmission = null;
      this.addLog('🛠️ 沙盒测试：立刻切入【黑桃黑夜】体验夜间身份技能！', 'night', 'ZHANBO');
      return { ok: true };
    }
    if (cmd === 'OPEN_BRIBE_PACT') {
      this.state.activeInterrupt = null;
      this.state.finale = null;
      player.hasVisitedAltar = true;
      this.openBribeAndPactWindow();
      return { ok: true };
    }
    if (cmd === 'TRIGGER_FINALE') {
      if (finaleId) this.state.config.preferredFinale = finaleId;
      const ok = this.triggerChuangjieFinale(player.id, '🛠️ 沙盒模式一键触发创界山决胜');
      return ok ? { ok: true } : { ok: false, error: '至少需要 2 名存活玩家才能开启终局' };
    }
    return { ok: false, error: '未知沙盒指令' };
  }

  private handleSandboxJumpTile(player: ServerPlayerState, tileIndex: number): EngineActionResult {
    if (!player.isAlive) return { ok: false, error: '阵亡玩家无法跳转格子' };
    const goalIdx = this.getGoalTileIndex();
    if (tileIndex < 0 || tileIndex > goalIdx) {
      return { ok: false, error: `沙盒跳格索引必须在 0..${goalIdx} 之间` };
    }
    player.position = tileIndex;
    this.state.pendingTileChoice = null;
    this.checkPositionQuests(player);
    this.addLog(`🛠️ 沙盒测试：${player.name} 瞬移至第 ${tileIndex + 1} 格！`, 'gold', 'SYSTEM');
    this.checkVictory();
    return { ok: true };
  }

  private handleSandboxSwitchRole(player: ServerPlayerState, roleId: RoleId): EngineActionResult {
    if (this.state.phase === 'LOBBY') {
      return { ok: false, error: '请先开始游戏后再使用沙盒职业切换' };
    }
    player.roleId = roleId;
    player.nightArmorReady = roleId === 'demon_lord';
    player.kunlunEnergy = roleId === 'kunlun_slave' ? Math.max(player.kunlunEnergy, 1) : 0;
    player.elderThunderCooldown = 0;
    player.rangerNightSkillCooldown = 0;
    if (!player.questCompleted) {
      player.questProgress = 0;
      this.checkPositionQuests(player);
    }
    this.addLog(
      `🛠️ 沙盒测试：${player.name} 切换当前测试职业为【${ROLE_DEFINITIONS[roleId].name}】！`,
      'gold',
      'SYSTEM',
    );
    return { ok: true };
  }

  public triggerChuangjieFinale(summitLeaderId: string | null, reason: string): boolean {
    const alive = this.state.players.filter((p) => p.isAlive);
    if (alive.length <= 1) return false;

    // Pick 2..4 finalists: summit leader first, then non-pact leaders, then pact players if needed
    const sorted = [...alive].sort((a, b) => {
      if (a.id === summitLeaderId) return -1;
      if (b.id === summitLeaderId) return 1;
      if (a.hasPact !== b.hasPact) return a.hasPact ? 1 : -1;
      return b.position - a.position || b.gold - a.gold;
    });

    const maxFinalists = Math.min(4, Math.max(2, Math.min(alive.length, Math.ceil(this.state.players.length / 2))));
    const finalists = sorted.slice(0, maxFinalists);
    const finalistSet = new Set(finalists.map((f) => f.id));
    const ghosts = this.state.players.filter((p) => !finalistSet.has(p.id));

    for (const f of finalists) {
      f.reachedFinale = true;
    }
    for (const g of ghosts) {
      g.isGhost = true;
    }

    const session = createFinaleSession(
      this.state.config.preferredFinale,
      finalists,
      ghosts,
      summitLeaderId,
      this.rng,
    );
    this.state.finale = session;
    this.state.phase = 'FINALE_MINIGAME';
    this.state.activeInterrupt = null;
    this.state.pendingTileChoice = null;
    this.state.phaseDeadlineMs = null;

    // Ensure human ghosts get a fair reaction window (auto-slow fast AI to normal + >=8s grace window)
    const hasHumanGhost = ghosts.some((g) => !g.isBot);
    if (hasHumanGhost) {
      if (this.state.config.botSpeed === 'fast') {
        this.state.config.botSpeed = 'normal';
      }
      this.state.finaleGhostWindowUntilMs = Date.now() + 8000;
    } else {
      this.state.finaleGhostWindowUntilMs = null;
    }

    const names = finalists.map((f) => f.name).join('、');
    this.logger.logOps?.('GAME:FINALE_START', {
      room: this.state.roomCode,
      round: this.state.round,
      minigame: session.id,
      finalists: finalists.length,
      ghosts: ghosts.length,
    });
    this.addLog(
      `🏔️ ${reason}！画风突变——【飞跃创界山】跨界终局开启！晋级决赛圈：${names}；其余 ${ghosts.length} 人化作场外捣乱幽灵！${
        hasHumanGhost ? '（检测到真人幽灵，已放缓 AI 至标准速度并开启 8 秒幽灵出卡窗口！）' : ''
      }`,
      'victory',
      'ZHANBO',
    );
    return true;
  }

  private checkFinaleCompletion(now: number): boolean {
    if (!this.state.finale) return false;
    const comp = this.state.finale.getCompletion(now);
    if (!comp?.done) return false;

    this.state.phase = 'GAME_OVER';
    this.state.winnerIds = comp.winnerIds;
    this.state.winReason = comp.summary;
    this.state.phaseDeadlineMs = null;
    this.state.activeInterrupt = null;
    const winnerNames = this.state.players
      .filter((p) => comp.winnerIds.includes(p.id))
      .map((p) => p.name)
      .join(',');
    this.logger.logOps?.('GAME:OVER', {
      room: this.state.roomCode,
      round: this.state.round,
      mode: this.state.finale.id,
      winners: winnerNames || 'none',
    });
    this.addLog(`🏆 ${comp.summary}`, 'victory', 'ZHANBO');
    return true;
  }

  private checkVictory(): boolean {
    if (
      this.state.phase === 'GAME_OVER' ||
      this.state.phase === 'LOBBY' ||
      this.state.phase === 'SETUP_DEAL' ||
      this.state.phase === 'FINALE_MINIGAME'
    ) {
      return false;
    }

    const alive = this.state.players.filter((p) => p.isAlive);
    if (alive.length <= 1) {
      this.state.phase = 'GAME_OVER';
      this.state.winnerIds = alive.map((p) => p.id);
      this.state.winReason =
        alive.length === 1
          ? `${alive[0].name}（${ROLE_DEFINITIONS[alive[0].roleId].name}）笑到最后，成为全场唯一存活者夺冠！`
          : '全员同归于尽，AI 展博上帝宣布本局大裂变无人生还！';
      this.state.phaseDeadlineMs = null;
      this.state.activeInterrupt = null;
      this.logger.logOps?.('GAME:OVER', {
        room: this.state.roomCode,
        round: this.state.round,
        mode: 'survivor',
        winners: alive.map((p) => p.name).join(',') || 'none',
      });
      this.addLog(`🏆 ${this.state.winReason}`, 'victory', 'ZHANBO');
      return true;
    }

    const goalIdx = this.getGoalTileIndex();
    const allAlivePacted = alive.every((p) => p.hasPact);
    const summitWinner = alive.find((p) => (!p.hasPact || allAlivePacted) && p.position >= goalIdx);
    if (summitWinner) {
      return this.triggerChuangjieFinale(
        summitWinner.id,
        allAlivePacted
          ? `全员皆已缔结【神鬼契约】，山巅封印碎裂！${summitWinner.name} 率先踏上第 ${goalIdx + 1} 格【${goalIdx === SUMMIT_TILE_INDEX ? '创界山巅' : '冲线终点'}】`
          : `${summitWinner.name} 率先踏上第 ${goalIdx + 1} 格【${goalIdx === SUMMIT_TILE_INDEX ? '创界山巅' : '冲线终点'}】`,
      );
    }

    return false;
  }

  private finishByMaxRounds(): void {
    const alive = this.state.players.filter((p) => p.isAlive);
    if (alive.length >= 2) {
      const top = [...alive].sort((a, b) => b.position - a.position)[0];
      this.triggerChuangjieFinale(
        top?.id ?? null,
        `达到第 ${this.state.config.maxRounds} 轮上限，直接触发创界山最终大乱斗`,
      );
      return;
    }

    const champ = alive[0];
    this.state.phase = 'GAME_OVER';
    this.state.winnerIds = champ ? [champ.id] : [];
    this.state.winReason = champ
      ? `达到 ${this.state.config.maxRounds} 轮上限，${champ.name} 加冕创界山冠军！`
      : '回合上限到达，本局平局。';
    this.state.phaseDeadlineMs = null;
    this.state.activeInterrupt = null;
    this.addLog(`🏆 ${this.state.winReason}`, 'victory', 'ZHANBO');
  }

  private canRunBotStep(now: number, allowWhenPaused = false): boolean {
    const mode = this.state.config.botSpeed;
    if (mode === 'paused' && !allowWhenPaused) return false;
    const interval = mode === 'slow' ? 2500 : mode === 'fast' ? 300 : 1200;
    if (now - this.lastBotStepMs < interval) return false;
    this.lastBotStepMs = now;
    return true;
  }

  public tick(now: number = Date.now()): boolean {
    if (this.state.phase === 'LOBBY' || this.state.phase === 'GAME_OVER') return false;

    // -1. Opening Taboo Keyword Setup (auto-fill bots, disconnected players, or soft-timeout)
    if (this.state.phase === 'SETUP_DEAL') {
      let changed = false;
      for (const p of this.state.players) {
        if (p.tabooKeyword !== null) continue;
        if (p.isBot || !p.isConnected) {
          p.tabooKeyword = this.pickBotTabooKeyword();
          this.addLog(
            p.isBot
              ? `🤖 ${p.name} 已暗中锁定本局全局禁词！`
              : `🔒 ${p.name} 暂时离线，展博已代为暗中随机分配 1 个开局禁词！`,
            'info',
            'SYSTEM',
          );
          changed = true;
        }
      }
      if (this.state.phaseDeadlineMs !== null && now >= this.state.phaseDeadlineMs) {
        for (const p of this.state.players) {
          if (p.tabooKeyword === null) {
            p.tabooKeyword = this.pickBotTabooKeyword();
            this.addLog(
              `⏰ ${p.name} 开局设词超时，展博已代为暗中随机分配 1 个开局禁词！`,
              'info',
              'SYSTEM',
            );
            changed = true;
          }
        }
      }
      if (this.state.players.every((p) => p.tabooKeyword !== null)) {
        this.finalizeTabooSetupAndBeginMatch();
        return true;
      }
      return changed;
    }

    // 0. Finale Minigame tick
    if (this.state.phase === 'FINALE_MINIGAME' && this.state.finale) {
      if (this.state.finaleGhostWindowUntilMs !== null) {
        const anyHumanGhostHasCard = this.state.players.some(
          (p) => !p.isBot && p.isGhost && (this.state.finale?.ghostHands[p.id]?.length ?? 0) > 0,
        );
        if (!anyHumanGhostHasCard || now >= this.state.finaleGhostWindowUntilMs) {
          this.state.finaleGhostWindowUntilMs = null;
        } else {
          return this.checkFinaleCompletion(now);
        }
      }
      if (this.state.config.botSpeed === 'paused' || !this.canRunBotStep(now)) {
        return this.checkFinaleCompletion(now);
      }
      const playersMap = new Map(this.state.players.map((p) => [p.id, p]));
      const { changed, logs } = this.state.finale.tick(now, playersMap);
      for (const l of logs) this.addLog(l, 'gold', 'ZHANBO');
      const done = this.checkFinaleCompletion(now);
      return changed || done;
    }

    // 1. Interrupts
    if (this.state.phase === 'INTERRUPT_RESPONSE' && this.state.activeInterrupt) {
      const intr = this.state.activeInterrupt;
      if (intr.kind === 'DEFEND_CHOICE') {
        const defender = this.state.players.find((p) => p.id === intr.defenderId);
        if (defender && (defender.isBot || !defender.isConnected)) {
          if (!this.canRunBotStep(now, !defender.isConnected)) return false;
          if (defender.hand.some((c) => c.kind === 'stratagem_deceive') && this.rng() < 0.7) {
            this.resolveDefendChoice(defender, 'FAKE_TRUTH', now);
          } else {
            const preferTruth =
              !canDiscardAllToDefend(defender.hand.length) ||
              defender.truthDisclosures.length < 2 ||
              defender.hand.length >= 4;
            this.resolveDefendChoice(defender, preferTruth ? 'TRUTH' : 'DISCARD_ALL', now);
          }
          return true;
        }
        if (defender && intr.deadlineMs !== null && now >= intr.deadlineMs) {
          this.addLog(`⏰ ${defender.name} 防御抉择超时，系统自动选择【说出真心话】！`, 'info', 'SYSTEM');
          this.resolveDefendChoice(defender, 'TRUTH', now);
          return true;
        }
      } else if (intr.kind === 'WHY_QTE') {
        const target = this.state.players.find((p) => p.id === intr.targetId);
        if (target && (target.isBot || !target.isConnected)) {
          if (!this.canRunBotStep(now, !target.isConnected)) return false;
          const hitTrap = this.rng() < 0.25;
          const picked = hitTrap
            ? intr.trapOptionId
            : intr.options.find((o) => o.id !== intr.trapOptionId)!.id;
          this.resolveWhyQte(target, picked, now);
          return true;
        }
        if (target && intr.deadlineMs !== null && now >= intr.deadlineMs) {
          this.addLog(`⏰ ${target.name} 灵魂拷问超时未作答，触发红警报！`, 'alarm', 'SYSTEM');
          this.resolveWhyQte(target, intr.trapOptionId, now);
          return true;
        }
      }
      return false;
    }

    // 2. Bribe & Pact Window (simultaneous hidden chamber — bots act & explicitly conclude via SKIP_WINDOW)
    if (this.state.phase === 'BRIBE_AND_PACT_WINDOW') {
      let changed = false;
      for (const p of this.state.players) {
        if (!p.isAlive || p.hasSkippedWindow) continue;
        if (p.isBot || !p.isConnected) {
          if (
            !p.hasPact &&
            !p.hasSubmittedPact &&
            this.canPlayerOpenPact(p) &&
            (p.hp <= 2 || (p.hasVisitedAltar && this.rng() < 0.35))
          ) {
            this.handleOpenPactAltar(p);
            if (p.pendingPactChoices && p.pendingPactChoices.length >= 2) {
              this.handleSignPactPick(p, [p.pendingPactChoices[0], p.pendingPactChoices[1]]);
              changed = true;
            }
          }
          if (!p.hasSubmittedBribe && p.gold >= 4 && this.rng() < 0.35) {
            const demands: BribeDemand[] = ['CONTROL_MAZE', 'PEEK_NEXT_PHASE', 'RIG_DRAW'];
            const d = demands[Math.floor(this.rng() * demands.length)];
            this.handleBribeBid(p, Math.min(3, Math.floor(p.gold / 2)), d, this.pickLeadingOpponent(p.id)?.id);
            changed = true;
          }
          this.handleSkipWindow(p, now);
          changed = true;
          if (this.state.phase !== 'BRIBE_AND_PACT_WINDOW') return true;
        }
      }
      if (
        this.state.phase === 'BRIBE_AND_PACT_WINDOW' &&
        this.state.phaseDeadlineMs !== null &&
        now >= this.state.phaseDeadlineMs
      ) {
        for (const p of this.state.players) {
          if (p.isAlive && !p.hasSkippedWindow) {
            this.addLog(`⏰ ${p.name} 密室决策超时，系统自动结束其密室操作。`, 'info', 'SYSTEM');
            this.handleSkipWindow(p, now);
            changed = true;
            if (this.state.phase !== 'BRIBE_AND_PACT_WINDOW') return true;
          }
        }
      }
      return changed;
    }

    // 3. Night phase
    if (this.state.phase === 'NIGHT_ACTION') {
      let changed = false;
      for (const p of this.state.players) {
        if (!p.isAlive || p.nightSubmission) continue;
        if (p.isBot || !p.isConnected) {
          const target = this.pickLeadingOpponent(p.id);
          let actionType: 'PRIMARY' | 'SECONDARY' | 'SKIP' = 'PRIMARY';
          let pickedTarget = target?.id;
          if (p.roleId === 'mage') {
            if (p.hasShield) {
              actionType = 'SECONDARY';
              pickedTarget = undefined;
            } else {
              actionType = 'PRIMARY';
              pickedTarget = p.id;
            }
          } else if (p.roleId === 'demon_ranger') {
            if (p.rangerNightSkillCooldown > 0) {
              actionType = 'SKIP';
              pickedTarget = undefined;
            }
          } else if (p.roleId === 'immortal_elder') {
            const knownVillain =
              p.elderThunderCooldown === 0
                ? Object.entries(p.inspectedRoles).find(([id, r]) => {
                    if (ROLE_DEFINITIONS[r].alignment !== 'evil') return false;
                    const pl = this.state.players.find((x) => x.id === id && x.isAlive);
                    return Boolean(pl && (pl.hp <= ELDER_THUNDER_DAMAGE || this.state.round >= 5));
                  })
                : undefined;
            if (knownVillain) {
              actionType = 'SECONDARY';
              pickedTarget = knownVillain[0];
            }
          }
          this.submitNightSkill(p, actionType, pickedTarget, undefined, now);
          changed = true;
          if (this.state.phase !== 'NIGHT_ACTION') return true;
        }
      }
      if (
        this.state.phase === 'NIGHT_ACTION' &&
        this.state.phaseDeadlineMs !== null &&
        now >= this.state.phaseDeadlineMs
      ) {
        for (const p of this.state.players) {
          if (p.isAlive && !p.nightSubmission) {
            this.addLog(`⏰ ${p.name} 夜间行动超时，系统自动选择蛰伏。`, 'info', 'SYSTEM');
            this.submitNightSkill(p, 'SKIP', undefined, undefined, now);
            changed = true;
            if (this.state.phase !== 'NIGHT_ACTION') return true;
          }
        }
      }
      return changed;
    }

    // 4. Day phase
    if (this.state.phase === 'DAY_TURN_MAIN') {
      const active = this.state.players[this.state.activePlayerIndex];
      if (!active || !active.isAlive) {
        this.advanceDayTurn(now);
        return true;
      }

      if (active.isBot || !active.isConnected) {
        if (!this.canRunBotStep(now, !active.isConnected)) return false;
        if (this.state.pendingTileChoice?.playerId === active.id) {
          this.autoResolveTileChoiceForBot(active);
          return true;
        }
        return this.executeBotDayStep(active);
      }

      // Soft turn timeout for connected human players (when host configures 45s/60s)
      if (this.state.phaseDeadlineMs !== null && now >= this.state.phaseDeadlineMs) {
        if (this.state.pendingTileChoice?.playerId === active.id) {
          this.handleTileChoice(active, 'skip');
        }
        if (!active.dayHasActedPrimary) {
          active.hand.push(...this.drawCards(2));
          active.dayHasActedPrimary = true;
          this.addLog(`⏰ ${active.name} 回合超时，系统自动摸取 2 张牌并结束回合。`, 'info', 'SYSTEM');
        } else {
          this.addLog(`⏰ ${active.name} 回合超时，系统自动结束回合。`, 'info', 'SYSTEM');
        }
        this.advanceDayTurn(now);
        return true;
      }
    }

    return false;
  }

  private executeBotDayStep(bot: ServerPlayerState): boolean {
    const rival = this.pickLeadingOpponent(bot.id);

    // 1. Fire Kunlun Cash Power if charged!
    if (bot.roleId === 'kunlun_slave' && bot.kunlunEnergy >= 3) {
      this.handleKunlunCashPower(bot, rival && rival.position > bot.position + 5 ? 'KNOCK_LEADER' : 'BOOST_SELF');
      return true;
    }

    // 2. Fire Pact Hidden Attack if holding one!
    if (bot.hiddenAttacks.length > 0 && this.rng() < 0.45) {
      const atk = bot.hiddenAttacks[0];
      const def = HIDDEN_ATTACK_POOL[atk];
      if (!def.requiresTarget || rival) {
        this.handlePlayHiddenAttack(bot, atk, rival?.id);
        return true;
      }
    }

    // 3. Trigger Gold Dare if affordable (max 1 per turn)
    const dareCost = bot.roleId === 'thief' ? 4 : 5;
    if (!bot.daredThisTurn && bot.gold >= dareCost && rival && this.rng() < 0.7) {
      const dareId = this.state.availableDares[Math.floor(this.rng() * this.state.availableDares.length)];
      this.handleTriggerGoldDare(bot, rival.id, dareId);
      return true;
    }

    // 4. Primary action
    if (!bot.dayHasActedPrimary) {
      if (bot.isRooted || (bot.hand.length <= 1 && this.rng() < 0.5)) {
        this.handleDayDraw(bot);
      } else {
        this.handleDayRollD20(bot);
      }
      return true;
    }

    // 5. Play 1 useful card (in Lesson 1 Round 1-2, prioritize scripted teaching cards against human)
    const humanTarget =
      this.state.config.tutorialLesson === 1 && this.state.round <= 2
        ? this.state.players.find((p) => !p.isBot && p.isAlive && p.id !== bot.id) ?? rival
        : rival;
    if (
      !bot.isSilencedCards &&
      bot.cardsPlayedThisTurn < 1 &&
      bot.hand.length > 0 &&
      (this.state.config.tutorialLesson === 1 || this.rng() < 0.65)
    ) {
      const scripted =
        this.state.config.tutorialLesson === 1
          ? bot.hand.find((c) => c.kind === 'chaos_why_trap' || c.kind === 'poker_strike')
          : undefined;
      const playable = scripted ?? bot.hand.find((c) => !c.requiresTarget || humanTarget !== null);
      if (playable) {
        this.handlePlayCard(bot, playable.uid, humanTarget?.id);
        return true;
      }
    }

    this.advanceDayTurn();
    return true;
  }
}
