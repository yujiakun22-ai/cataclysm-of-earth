export type FinaleMinigameId = 'showdown' | 'uno_bomb' | 'bacardi_guess';

export type GhostCardKind =
  | 'GHOST_REVEAL'
  | 'GHOST_SWAP_CARD'
  | 'GHOST_FORCE_COLOR'
  | 'GHOST_ADD_BOMB'
  | 'GHOST_PEEK_BOTTLE'
  | 'GHOST_SHUFFLE_TWO';

export interface GhostCardInstance {
  uid: string;
  kind: GhostCardKind;
  name: string;
  description: string;
}

// --- 1. 极速创界梭哈 (Showdown) ---
export interface PokerCard {
  uid: string;
  suit: 'spade' | 'heart' | 'club' | 'diamond';
  rank: number; // 2..14 (14 = A)
  label: string;
  revealed?: boolean;
}

export interface ShowdownPlayerView {
  playerId: string;
  name: string;
  colorHex: string;
  chips: number;
  bet: number;
  raisesUsed: number;
  maxRaises: number;
  raiseCost: number;
  handCount: number;
  visibleCards: PokerCard[]; // Full hand for self / showdown reveal; only revealed cards for others
  handRankLabel?: string;
  swapsLeft: number;
  locked: boolean;
  isSummitLeader: boolean;
}

export interface ShowdownView {
  id: 'showdown';
  title: string;
  subtitle: string;
  stage: 'BET_AND_SWAP' | 'REVEAL';
  pot: number;
  deadlineMs: number | null;
  finalists: ShowdownPlayerView[];
  ghostBanner: string | null;
}

// --- 2. UNO 炸弹大逃杀 (UNO Bomb) ---
export type UnoBombColor = 'red' | 'blue' | 'green' | 'yellow';

export interface UnoBombCard {
  uid: string;
  color: UnoBombColor | 'wild';
  value: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '+2' | 'reverse' | 'skip' | '+4';
  label: string;
}

export interface UnoBombPlayerView {
  playerId: string;
  name: string;
  colorHex: string;
  handCount: number;
  eliminated: boolean;
  myHand?: UnoBombCard[]; // Only populated for self!
}

export interface UnoBombView {
  id: 'uno_bomb';
  title: string;
  subtitle: string;
  activeColor: UnoBombColor;
  topCard: UnoBombCard;
  bombStack: number;
  direction: 1 | -1;
  activeFinalistId: string;
  turnDeadlineMs: number | null;
  finalists: UnoBombPlayerView[];
  ghostBanner: string | null;
}

// --- 3. 百加得冰锐盲猜博弈 (Bacardi Guess) ---
export type BottleQuality = 'blueberry_king' | 'peach_gold' | 'lime_normal' | 'wasabi_poison';

export interface BacardiBottleView {
  index: number; // 0..4
  colorName: string;
  colorHex: string;
  claimedByPlayerId: string | null;
  claimedByName: string | null;
  /** Only populated if this viewer peeked this bottle or stage === 'REVEAL' */
  knownQuality?: BottleQuality;
  knownLabel?: string;
  knownPoints?: number;
  /** True when viewer had peeked this bottle, then a ghost swapped it and invalidated their intel */
  intelInvalidated?: boolean;
}

export interface BacardiGuessView {
  id: 'bacardi_guess';
  title: string;
  subtitle: string;
  stage: 'PEEK_AND_BLUFF' | 'CLAIM_BOTTLE' | 'REVEAL';
  deadlineMs: number | null;
  peeksLeftForMe: number;
  bottles: BacardiBottleView[];
  finalists: Array<{
    playerId: string;
    name: string;
    colorHex: string;
    hasFinishedPeek: boolean;
    claimedBottleIndex: number | null;
    bluffNote: string | null;
    score?: number;
  }>;
  ghostHints: string[];
  ghostBanner: string | null;
}

export type ClientFinaleView = (ShowdownView | UnoBombView | BacardiGuessView) & {
  finalistIds: string[];
  ghostIds: string[];
  myGhostCards: GhostCardInstance[];
  isFinalist: boolean;
  isGhost: boolean;
};

export const FINALE_META: Record<FinaleMinigameId, { name: string; tagline: string }> = {
  showdown: {
    name: '极速创界梭哈',
    tagline: '扑克心理终极对决！暗换底牌、加注买换牌赢平局，小心场外幽灵扒开你的暗牌！',
  },
  uno_bomb: {
    name: 'UNO 炸弹大逃杀',
    tagline: '轮流叠加 +2/+4 定时炸弹，不限时思考，清手牌夺冠、满 9 张爆仓出局！',
  },
  bacardi_guess: {
    name: '百加得冰锐盲猜局',
    tagline: '5 瓶冰锐暗藏极品蓝莓真酿与特辣芥末毒酒！偷看、忽悠、抢酒定胜负！',
  },
};
