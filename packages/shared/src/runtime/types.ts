import type {
  ActionBeamView,
  BribeDemand,
  CardInstance,
  ChatMessage,
  GameLogEntry,
  GamePhase,
  LastDiceRoll,
  PeekedPhaseForecast,
  PersonalDeathSummary,
  PersonalHpEvent,
  RoleId,
  RoomConfig,
  TileChoicePromptView,
  TileDynamicState,
  TimeOfDay,
  TruthDisclosure,
} from '../types/game.js';
import type { DareContractId } from '../data/dares.js';
import type { HiddenAttackId } from '../data/hiddenAttacks.js';

import type { FinaleSession } from './minigames/types.js';

export interface NightSubmission {
  skillAction: 'PRIMARY' | 'SECONDARY' | 'SKIP';
  targetPlayerId?: string;
  targetTileIndex?: number;
}

export interface BribeBid {
  amount: number;
  effectiveCost: number;
  demand: BribeDemand;
  targetPlayerId?: string;
}

export interface FakeRevealedCardEntry {
  card: CardInstance;
  revealedUntilRound: number;
}

export interface ServerPlayerState {
  id: string;
  name: string;
  avatarSeed: string;
  avatarUrl: string | null;
  reconnectToken: string;
  socketId: string | null;
  isHost: boolean;
  isBot: boolean;
  isConnected: boolean;
  isReady: boolean;
  isAlive: boolean;
  isGhost: boolean;
  roleId: RoleId;
  hp: number;
  maxHp: number;
  gold: number;
  position: number;
  hand: CardInstance[];
  hiddenAttacks: HiddenAttackId[];
  pendingPactChoices: HiddenAttackId[] | null;
  kunlunEnergy: number;
  truthDisclosures: TruthDisclosure[];
  fakeRevealedCards: FakeRevealedCardEntry[];
  inspectedRoles: Record<string, RoleId>;
  peekedNextTimeOfDay: TimeOfDay | null;
  peekedForecast: PeekedPhaseForecast[];
  hasRiggedDraw: boolean;
  hasVisitedAltar: boolean;
  markFragments: number;
  accusedThisTurn: boolean;
  daredThisTurn: boolean;
  nightArmorReady: boolean;
  elderThunderCooldown: number;
  rangerNightSkillCooldown: number;
  questProgress: number;
  questCompleted: boolean;
  isTipsy: boolean;
  isCursedDice: boolean;
  dicePenalty: number;
  chatMutedUntilRound: number;
  isRooted: boolean;
  isSilencedCards: boolean;
  hasShield: boolean;
  hasPactReflect: boolean;
  hasPactRevive: boolean;
  hasSummitMark: boolean;
  hasPact: boolean;
  usedElderAlarmImmunity: boolean;
  /** Secret opening taboo keyword (>=3 chars) contributed by this player to the match's global pool */
  tabooKeyword: string | null;
  roleExposedPublicly: boolean;
  colorHex: string;
  nightSubmission: NightSubmission | null;
  hasSubmittedBribe: boolean;
  hasSubmittedPact: boolean;
  hasSkippedWindow: boolean;
  dayHasActedPrimary: boolean;
  cardsPlayedThisTurn: number;
  activePartyPrompt: string | null;
  hpHistory: PersonalHpEvent[];
  deathSummary: PersonalDeathSummary | null;
  lastGhostPrankRound: number;
  // Phase 3 match telemetry for GAME_OVER standings & funny party awards
  totalGoldEarned: number;
  whyTrapsTriggered: number;
  thunderMisjudgeCount: number;
  truthDefensesCount: number;
  cardsPlayedCount: number;
  damageDealt: number;
  mazeWallsPlaced: number;
  eliminatedRound: number | null;
  reachedFinale: boolean;
}

export interface ServerDefendInterrupt {
  kind: 'DEFEND_CHOICE';
  attackerId: string;
  proxyPlayerId?: string;
  defenderId: string;
  sourceLabel: string;
  damage: number;
  remainingHits: number;
  deadlineMs: number | null;
  resumePhase: GamePhase;
  retreatOnResolve?: number;
  partyTruthQuestion?: string;
  beamId?: string;
}

export interface ServerWhyQteInterrupt {
  kind: 'WHY_QTE';
  attackerId: string;
  targetId: string;
  prompt: string;
  options: Array<{ id: string; text: string }>;
  trapOptionId: string;
  deadlineMs: number | null;
  resumePhase: GamePhase;
  beamId?: string;
}

export type ServerInterrupt = ServerDefendInterrupt | ServerWhyQteInterrupt;

export interface ServerSpectator {
  id: string;
  name: string;
  socketId: string;
}

export interface ServerRoomState {
  roomCode: string;
  createdAt: number;
  phase: GamePhase;
  round: number;
  timeOfDay: TimeOfDay;
  consecutiveDays: number;
  consecutiveNights: number;
  turnDirection: 1 | -1;
  activePlayerIndex: number;
  nextDayStartIndex: number;
  dayFirstPlayerId: string | null;
  dayPlayersActedThisRound: Set<string>;
  phaseDeadlineMs: number | null;
  pausedTurnRemainingMs: number | null;
  config: RoomConfig;
  players: ServerPlayerState[];
  spectators: ServerSpectator[];
  tiles: Record<number, TileDynamicState>;
  darkRiftBonusClaimedTiles: Set<number>;
  deck: CardInstance[];
  discard: CardInstance[];
  activeInterrupt: ServerInterrupt | null;
  pendingTileChoice: TileChoicePromptView | null;
  finaleGhostWindowUntilMs: number | null;
  alarmFlashUntilMs: number;
  lastDiceRoll: LastDiceRoll | null;
  lastActionBeam: ActionBeamView | null;
  lastZhanboLine: string;
  bribeBids: Record<string, BribeBid>;
  bribeHistory: Array<{ round: number; playerName: string; demand: BribeDemand; amount: number }>;
  bribeMazeTargetId: string | null;
  forcedNextTimeOfDay: TimeOfDay | null;
  preRolledNextTimeOfDay: TimeOfDay | null;
  preRolledTimeQueue: TimeOfDay[];
  availableDares: DareContractId[];
  finale: FinaleSession | null;
  winnerIds: string[];
  winReason: string | null;
  logs: GameLogEntry[];
  chat: ChatMessage[];
}
