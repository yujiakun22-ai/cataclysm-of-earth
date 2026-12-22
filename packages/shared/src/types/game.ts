import type { DareContractId } from '../data/dares.js';
import type { HiddenAttackId } from '../data/hiddenAttacks.js';
import type { ClientFinaleView, FinaleMinigameId } from './minigame.js';

export const ROLE_IDS = [
  'immortal_elder', 'mage', 'assassin', 'demon_ranger', 'thief', 'demon_lord', 'kunlun_slave',
] as const;
export type RoleId = typeof ROLE_IDS[number];
export const ACCUSATION_COST = 2;
export const FRAGMENTS_PER_MARK = 2;
export const ELDER_THUNDER_DAMAGE = 3;
export type HealthStatus = '健康' | '受伤' | '重伤' | '濒死' | '阵亡';
export type RoleArchetype = 'shadow_raid' | 'control_rush';
export type RoleAlignment = 'righteous' | 'evil' | 'neutral';
export type TurnTimeoutSec = 0 | 45 | 60;
export type WealthStatus = '囊中羞涩' | '小有积蓄' | '富甲一方';

export interface RoleCompositionEntry {
  roleId: RoleId;
  count: number;
}

export interface TileChoicePromptView {
  playerId: string;
  playerName: string;
  tileIndex: number;
  stepNumber: number;
  tileType: 'rent' | 'shop';
  cost: number;
  buyLabel: string;
  buyDescription: string;
  skipLabel: string;
  skipDescription: string;
}
export type CardActionTag = 'attack' | 'position' | 'utility';
export type SoloLessonId = 1 | 2 | 3;

export type ActionBeamScope = 'player' | 'self' | 'all' | 'tile';

export type ActionBeamSourceType = 'card' | 'hidden' | 'dare' | 'skill';

export type ActionBeamVfx =
  | 'poker_slash'
  | 'uno_bomb'
  | 'uno_reverse'
  | 'uno_skip'
  | 'uno_wild'
  | 'snatch'
  | 'divert'
  | 'deceive'
  | 'nullify'
  | 'borrow_knife'
  | 'lure'
  | 'maze_drop'
  | 'why_alarm'
  | 'treasure'
  | 'hidden_dark'
  | 'cataclysm'
  | 'swap'
  | 'gold_dare'
  | 'cash_power';

export const DEFAULT_ACTION_BEAM_DURATION_MS = 5200;

export interface ActionBeamView {
  id: string;
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName?: string;
  targetScope: ActionBeamScope;
  extraTargetIds?: string[];
  fromTileIndex: number;
  toTileIndex: number;
  label: string;
  sourceType: ActionBeamSourceType;
  cardFamily?: CardFamily;
  cardKind?: CardKind;
  cardSuit?: CardInstance['suit'];
  cardRank?: number;
  cardUnoColor?: CardInstance['unoColor'];
  vfx: ActionBeamVfx;
  icon: string;
  accentHex: string;
  colorHex: string;
  actionVerb: string;
  effectSummary: string;
  detailText?: string;
  outcomeText?: string;
  outcomeTone?: 'info' | 'danger' | 'alarm' | 'gold' | 'shield';
  blockedBy?: 'shield' | 'pact_reflect';
  durationMs: number;
  timestamp: number;
}

export interface DebriefItem {
  id: string;
  category: 'bluff' | 'bribe' | 'quest' | 'taboo';
  text: string;
}

export interface PersonalHpEvent {
  id: string;
  prevHp: number;
  newHp: number;
  delta: number;
  source: string;
  round: number;
  timestamp: number;
}

export interface PersonalDeathSummary {
  source: string;
  prevHp: number;
  round: number;
  timestamp: number;
}

export type GameOverStatusTag = 'champion' | 'finalist' | 'ghost' | 'eliminated';

export interface GameOverStandingEntry {
  rank: number;
  playerId: string;
  name: string;
  roleId: RoleId;
  isAlive: boolean;
  position: number;
  hp: number;
  maxHp: number;
  gold: number;
  statusTag: GameOverStatusTag;
  hasSummitMark: boolean;
  secretQuestTitle: string;
  secretQuestDesc: string;
  secretQuestCompleted: boolean;
  /** Revealed only at GAME_OVER */
  tabooKeyword?: string;
}

export interface MatchAwardEntry {
  id: string;
  icon: string;
  title: string;
  playerId: string;
  playerName: string;
  statLabel: string;
  roast: string;
}

export type GamePhase =
  | 'LOBBY'
  | 'SETUP_DEAL'
  | 'DAY_NIGHT_FLIP'
  | 'NIGHT_ACTION'
  | 'NIGHT_RESOLVE'
  | 'DAY_TURN_MAIN'
  | 'INTERRUPT_RESPONSE'
  | 'BRIBE_AND_PACT_WINDOW'
  | 'FINALE_MINIGAME'
  | 'GAME_OVER';

export type TimeOfDay = 'DAY' | 'NIGHT';

export interface PeekedPhaseForecast {
  round: number;
  timeOfDay: TimeOfDay;
}

export type BribeDemand = 'CONTROL_MAZE' | 'PEEK_NEXT_PHASE' | 'RIG_DRAW';

export type TileType =
  | 'start'
  | 'gold'
  | 'draw'
  | 'rent'
  | 'event'
  | 'maze_slot'
  | 'altar'
  | 'shop'
  | 'hazard'
  | 'summit';

export type CardFamily = 'stratagem' | 'uno' | 'poker' | 'chaos';

export type CardKind =
  | 'poker_strike'
  | 'stratagem_snatch'
  | 'stratagem_divert'
  | 'stratagem_deceive'
  | 'stratagem_nullify'
  | 'stratagem_borrow_knife'
  | 'stratagem_lure'
  | 'uno_plus2'
  | 'uno_reverse'
  | 'uno_skip'
  | 'uno_wild'
  | 'chaos_maze'
  | 'chaos_why_trap'
  | 'chaos_treasure';

export interface CardInstance {
  uid: string;
  kind: CardKind;
  family: CardFamily;
  name: string;
  description: string;
  suit?: 'spade' | 'heart' | 'club' | 'diamond';
  rank?: number;
  unoColor?: 'red' | 'blue' | 'green' | 'yellow';
  requiresTarget: boolean;
  isAttack: boolean;
  actionTag?: CardActionTag;
  shortDesc?: string;
  revealedUntilRound?: number;
}

export interface TruthDisclosure {
  id: string;
  tier: 1 | 2 | 3 | 4;
  round: number;
  summary: string;
  claimedExcludedRoles?: RoleId[];
  isFake?: boolean; // Never leaked in public view; kept only for post-game debrief!
}

export interface BoardTile {
  index: number; // 0..59
  stepNumber: number; // 1..60
  zoneIndex: number; // 0..4 (5 altitude biomes x 12 tiles)
  ring: 'outer' | 'middle' | 'mountain' | 'summit';
  type: TileType;
  label: string;
  description: string;
  gridX: number;
  gridY: number;
  elevation: number;
  legoColor: number;
}

export interface TileDynamicState {
  hasMazeWall: boolean;
  /** 迷宫墙耐久度：普通格为 1，咽喉迷宫位（maze_slot）加固为 2 */
  mazeWallDurability?: number;
  ownerPlayerId: string | null;
  hasDarkRift: boolean;
  /** Only projected to the owning Demon Lord (or at GAME_OVER) to preserve anti-cheat isolation */
  darkRiftOwnerId?: string | null;
  ghostPrankBy?: string | null;
}

export type BotSpeedMode = 'paused' | 'slow' | 'normal' | 'fast';

export interface RoomConfig {
  maxPlayers: number;
  enableKunlunSlave: boolean;
  enablePartyTruthDare: boolean;
  enableSandbox: boolean;
  botSpeed: BotSpeedMode;
  preferredFinale: FinaleMinigameId | 'random';
  /** 最大回合上限；0 表示不限制 */
  maxRounds: number;
  /** 可选软超时（秒）：0 表示不限时，45/60 表示多人房软超时自动托管 */
  turnTimeoutSec: TurnTimeoutSec;
  nightTimeoutSec: number;
  tutorialLesson: SoloLessonId | null;
  goalTileIndex: number;
  progressivePacing: boolean;
}

export interface PlayerPublicView {
  id: string;
  name: string;
  avatarSeed: string;
  avatarUrl?: string;
  isHost: boolean;
  isBot: boolean;
  isConnected: boolean;
  isReady: boolean;
  isAlive: boolean;
  isGhost: boolean;
  health: HealthStatus;
  wealth: WealthStatus;
  hp?: number;
  maxHp?: number;
  gold: number;
  position: number;
  handCount: number;
  revealedCards: CardInstance[];
  truthDisclosures: Array<{
    id: string;
    tier: 1 | 2 | 3 | 4;
    round: number;
    summary: string;
    claimedExcludedRoles?: RoleId[];
  }>;
  isTipsy: boolean;
  isCursedDice: boolean; // 0/1/2 异种骰
  dicePenalty?: number; // 鬼火骰子减益（下次掷骰 -2）
  isChatMuted?: boolean; // 鬼火封口咒 1 轮聊天禁言
  isRooted: boolean; // 下回合无法移动
  isSilencedCards: boolean; // 沉默誓言禁牌
  hasShield: boolean;
  hasPactReflect: boolean;
  hasPactRevive: boolean;
  hasSummitMark: boolean;
  hasPact: boolean;
  hiddenAttackCount: number;
  hasSubmittedNight: boolean;
  hasSkippedWindow: boolean;
  hasSubmittedTabooKeyword: boolean;
  /** Revealed only at GAME_OVER (never leaked during active match) */
  revealedTabooKeyword?: string;
  revealedRoleId?: RoleId;
  colorHex: string;
}

export interface PlayerPrivateView {
  playerId: string;
  roleId: RoleId;
  hand: CardInstance[];
  hiddenAttacks: HiddenAttackId[];
  pendingPactChoices: HiddenAttackId[] | null;
  kunlunEnergy: number; // 0..3
  markFragments: number;
  accusedThisTurn: boolean;
  daredThisTurn: boolean;
  availableRoles: RoleId[];
  cardsPlayedThisTurn: number;
  maxHandSize: number;
  excessHandCount: number;
  nightArmorReady: boolean;
  elderThunderCooldown: number;
  rangerNightSkillCooldown: number;
  hasSubmittedBribe: boolean;
  hasSubmittedPact: boolean;
  dicePenalty: number;
  isChatMuted: boolean;
  questProgress: number;
  questTarget: number;
  questCompleted: boolean;
  inspectedRoles: Record<string, RoleId>;
  peekedNextTimeOfDay: TimeOfDay | null;
  peekedForecast: PeekedPhaseForecast[];
  myCurrentBribe: { amount: number; demand: BribeDemand; targetPlayerId?: string } | null;
  isMutedByRole: boolean;
  canPlayDayAction: boolean;
  dayHasActedPrimary: boolean;
  canActNight: boolean;
  canSignPact: boolean;
  canPlaceGhostPrank: boolean;
  hasDeceiveCard: boolean;
  /** The player's own secretly submitted opening taboo keyword */
  myTabooKeyword: string | null;
  /** True during SETUP_DEAL while this player still needs to submit a >=3-char taboo keyword */
  canSubmitTabooKeyword: boolean;
  activePartyPrompt: string | null;
  recentHpEvents: PersonalHpEvent[];
  deathSummary: PersonalDeathSummary | null;
}

export interface DefendInterruptView {
  kind: 'DEFEND_CHOICE';
  attackerId: string;
  attackerName: string;
  /** 【借刀杀人】工具人 A（存在时，若防御方选弃牌则工具人 A 获 +1 元宝并摸 1 牌） */
  proxyPlayerId?: string;
  proxyPlayerName?: string;
  defenderId: string;
  defenderName: string;
  sourceLabel: string;
  damage: number;
  remainingHits: number;
  canDiscardAll: boolean;
  canFakeTruth: boolean;
  /** 元宝奖励：仅在揭露新层级情报且身份未公开时为 2，否则为 0 */
  truthGoldReward: number;
  /** 当防御方手牌 < 2 且 4 层情报已全曝光时为 true，说明选真心话也将承受真实血量伤害 */
  willDealRealDamage?: boolean;
  partyTruthQuestion?: string;
  deadlineMs: number | null;
}

export interface WhyQteInterruptView {
  kind: 'WHY_QTE';
  attackerId: string;
  attackerName: string;
  targetId: string;
  targetName: string;
  prompt: string;
  options: Array<{ id: string; text: string }>;
  deadlineMs: number | null;
}

export type ActiveInterruptView = DefendInterruptView | WhyQteInterruptView;

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
  triggeredAlarm?: boolean;
}

export interface GameLogEntry {
  id: string;
  round: number;
  timestamp: number;
  speaker: 'ZHANBO' | 'SYSTEM';
  text: string;
  tone: 'info' | 'danger' | 'alarm' | 'gold' | 'night' | 'victory';
}

export interface LastDiceRoll {
  playerId: string;
  playerName: string;
  rawRoll: number;
  steps: number;
  isCrit: boolean;
  isFumble: boolean;
  isCursedDice?: boolean;
  bonusGold: number;
  timestamp: number;
}

export interface ClientGameView {
  roomCode: string;
  phase: GamePhase;
  round: number;
  /** 最大回合上限；0 表示不限制 */
  maxRounds: number;
  timeOfDay: TimeOfDay;
  turnDirection: 1 | -1;
  activePlayerId: string | null;
  dayFirstPlayerId: string | null;
  phaseDeadlineMs: number | null;
  phaseTimeoutSec: number | null;
  config: RoomConfig;
  roleComposition: RoleCompositionEntry[];
  players: PlayerPublicView[];
  me: PlayerPrivateView | null;
  isSpectator: boolean;
  tiles: Record<number, TileDynamicState>;
  deckCount: number;
  discardCount: number;
  activeInterrupt: ActiveInterruptView | null;
  pendingTileChoice: TileChoicePromptView | null;
  finaleGhostWindowUntilMs: number | null;
  alarmFlashUntilMs: number;
  /** Number of active global taboo keywords locked in for this match (never leaks other players' words) */
  activeTabooKeywordCount: number;
  lastDiceRoll: LastDiceRoll | null;
  lastActionBeam: ActionBeamView | null;
  lastZhanboLine: string;
  availableDares: DareContractId[];
  finale: ClientFinaleView | null;
  winnerIds: string[];
  winReason: string | null;
  debrief: DebriefItem[];
  gameOverStandings?: GameOverStandingEntry[];
  matchAwards?: MatchAwardEntry[];
  logs: GameLogEntry[];
  chat: ChatMessage[];
}

export interface GameEvent {
  type:
    | 'DICE_ROLLED'
    | 'PLAYER_MOVED'
    | 'ALARM_FLASH'
    | 'CARD_PLAYED'
    | 'TRUTH_REVEALED'
    | 'NIGHT_FALL'
    | 'DAY_BREAK'
    | 'MAZE_DROPPED'
    | 'ZHANBO_SPEAK'
    | 'GAME_WON';
  payload: Record<string, unknown>;
  timestamp: number;
}
