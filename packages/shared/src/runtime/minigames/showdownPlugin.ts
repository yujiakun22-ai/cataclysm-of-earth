import { shuffleArray } from '../../data/cards.js';
import { FINALE_META, type ClientFinaleView, type GhostCardInstance, type PokerCard } from '../../types/minigame.js';
import type { ServerPlayerState } from '../types.js';
import {
  dealGhostCards,
  type FinaleActionInput,
  type FinaleActionResult,
  type FinaleSession,
  type GhostInterfereInput,
} from './types.js';

const SUITS: Array<'spade' | 'heart' | 'club' | 'diamond'> = ['spade', 'heart', 'club', 'diamond'];
const SUIT_SYM = { spade: '♠', heart: '♥', club: '♣', diamond: '♦' };
const RANK_SYM: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

function buildPokerDeck(rng: () => number): PokerCard[] {
  const deck: PokerCard[] = [];
  let seq = 0;
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push({
        uid: `sd_${++seq}`,
        suit,
        rank,
        label: `${SUIT_SYM[suit]}${RANK_SYM[rank]}`,
        revealed: false,
      });
    }
  }
  return shuffleArray(deck, rng);
}

export function evaluatePokerHand(cards: PokerCard[]): { score: number; label: string } {
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  const isFlush = cards.length === 5 && cards.every((c) => c.suit === cards[0].suit);
  const uniqueRanks = [...new Set(ranks)];
  const isNormalStraight =
    uniqueRanks.length === 5 && uniqueRanks[0] - uniqueRanks[4] === 4;
  const isWheelStraight =
    uniqueRanks.length === 5 &&
    uniqueRanks[0] === 14 &&
    uniqueRanks[1] === 5 &&
    uniqueRanks[4] === 2;
  const isStraight = isNormalStraight || isWheelStraight;
  const highCard = isWheelStraight ? 5 : ranks[0];

  const tieBreaker = groups.reduce((acc, [rank]) => acc * 15 + rank, 0);

  if (isFlush && isStraight) return { score: 8_000_000 + highCard, label: '🔥 同花顺' };
  if (groups[0]?.[1] === 4) return { score: 7_000_000 + tieBreaker, label: '💎 四条' };
  if (groups[0]?.[1] === 3 && groups[1]?.[1] === 2) return { score: 6_000_000 + tieBreaker, label: '👑 葫芦' };
  if (isFlush) return { score: 5_000_000 + tieBreaker, label: '✨ 同花' };
  if (isStraight) return { score: 4_000_000 + highCard, label: '⚡ 顺子' };
  if (groups[0]?.[1] === 3) return { score: 3_000_000 + tieBreaker, label: '🎯 三条' };
  if (groups[0]?.[1] === 2 && groups[1]?.[1] === 2) return { score: 2_000_000 + tieBreaker, label: '🃏 两对' };
  if (groups[0]?.[1] === 2) return { score: 1_000_000 + tieBreaker, label: '一对' };
  return { score: tieBreaker, label: `高牌 ${RANK_SYM[highCard]}` };
}

const SHOWDOWN_RAISE_COST = 15;
const SHOWDOWN_MAX_RAISES = 3;

interface ShowdownSlot {
  playerId: string;
  name: string;
  colorHex: string;
  chips: number;
  bet: number;
  raisesUsed: number;
  hand: PokerCard[];
  swapsLeft: number;
  locked: boolean;
  isSummitLeader: boolean;
}

export class ShowdownFinaleSession implements FinaleSession {
  public readonly id = 'showdown' as const;
  public readonly finalistIds: string[];
  public readonly ghostIds: string[];
  public readonly ghostHands: Record<string, GhostCardInstance[]>;

  private deck: PokerCard[];
  private slots: ShowdownSlot[];
  private stage: 'BET_AND_SWAP' | 'REVEAL' = 'BET_AND_SWAP';
  private pot = 0;
  private revealEndMs: number | null = null;
  private ghostBanner: string | null = null;
  private rng: () => number;

  constructor(
    finalists: ServerPlayerState[],
    ghosts: ServerPlayerState[],
    summitLeaderId: string | null,
    rng: () => number,
  ) {
    this.rng = rng;
    this.finalistIds = finalists.map((f) => f.id);
    this.ghostIds = ghosts.map((g) => g.id);
    this.ghostHands = dealGhostCards('showdown', this.ghostIds);
    this.deck = buildPokerDeck(rng);

    this.slots = finalists.map((f) => {
      const isLeader = f.id === summitLeaderId;
      // Bring up to 2 existing poker cards from player's main hand for continuity!
      const hand: PokerCard[] = [];
      for (const c of f.hand) {
        if (c.family === 'poker' && c.suit && c.rank && hand.length < 2) {
          const rankVal = c.rank === 1 ? 14 : c.rank;
          const idx = this.deck.findIndex((d) => d.suit === c.suit && d.rank === rankVal);
          if (idx >= 0) {
            hand.push(this.deck.splice(idx, 1)[0]);
          }
        }
      }
      while (hand.length < 5 && this.deck.length > 0) {
        hand.push(this.deck.pop()!);
      }
      // First card face-up like real 5-card stud!
      if (hand[0]) hand[0].revealed = true;

      const ante = 10;
      this.pot += ante;
      return {
        playerId: f.id,
        name: f.name,
        colorHex: f.colorHex,
        chips: 30 + f.gold * 5 + (isLeader ? 15 : 0) + (f.hasSummitMark ? 10 : 0),
        bet: ante,
        raisesUsed: 0,
        hand,
        swapsLeft: isLeader || f.hasSummitMark ? 2 : 1,
        locked: false,
        isSummitLeader: isLeader,
      };
    });
  }

  public handleAction(playerId: string, input: FinaleActionInput): FinaleActionResult {
    if (this.stage !== 'BET_AND_SWAP') return { ok: false, error: '已经进入摊牌阶段' };
    const slot = this.slots.find((s) => s.playerId === playerId);
    if (!slot) return { ok: false, error: '你不是决赛圈选手' };
    if (slot.locked) return { ok: false, error: '你已锁定底牌等待摊牌' };

    if (input.action === 'SHOWDOWN_SWAP') {
      if (slot.swapsLeft <= 0) return { ok: false, error: '你的换牌次数已用完' };
      const idx = slot.hand.findIndex((c) => c.uid === input.cardUid);
      if (idx < 0) return { ok: false, error: '找不到要换的扑克牌' };
      const nextCard = this.deck.pop();
      if (!nextCard) return { ok: false, error: '扑克牌堆已空' };
      slot.hand[idx] = nextCard;
      slot.swapsLeft -= 1;
      return { ok: true, log: `🃏 ${slot.name} 在极速梭哈中暗换了 1 张底牌！` };
    }

    if (input.action === 'SHOWDOWN_RAISE') {
      if (slot.raisesUsed >= SHOWDOWN_MAX_RAISES) {
        return { ok: false, error: `本局最多可加注买换牌 ${SHOWDOWN_MAX_RAISES} 次` };
      }
      if (slot.chips < SHOWDOWN_RAISE_COST) {
        return { ok: false, error: `筹码不足 ${SHOWDOWN_RAISE_COST} 点` };
      }
      if (this.deck.length === 0) {
        return { ok: false, error: '扑克牌堆已空，无法购买额外换牌机会' };
      }
      slot.chips -= SHOWDOWN_RAISE_COST;
      slot.bet += SHOWDOWN_RAISE_COST;
      slot.raisesUsed += 1;
      slot.swapsLeft += 1;
      this.pot += SHOWDOWN_RAISE_COST;
      return {
        ok: true,
        log: `💰 ${slot.name} 霸气加注 +${SHOWDOWN_RAISE_COST} 筹码（已押 ${slot.bet} · 底池 ${this.pot}），赢得 +1 次额外换牌机会！`,
      };
    }

    if (input.action === 'SHOWDOWN_LOCK') {
      slot.locked = true;
      if (this.slots.every((s) => s.locked)) {
        this.enterReveal(Date.now());
      }
      return { ok: true, log: `🔒 ${slot.name} 自信锁牌，准备摊牌！` };
    }

    return { ok: false, error: '极速梭哈不支持该操作' };
  }

  public handleGhostInterfere(ghostId: string, input: GhostInterfereInput): FinaleActionResult {
    if (this.stage !== 'BET_AND_SWAP') return { ok: false, error: '已进入摊牌，幽灵无法再捣乱' };
    const hand = this.ghostHands[ghostId];
    if (!hand) return { ok: false, error: '你不是场外幽灵' };
    const cardIdx = hand.findIndex((c) => c.uid === input.ghostCardUid);
    if (cardIdx < 0) return { ok: false, error: '找不到该幽灵捣乱卡' };

    const target =
      this.slots.find((s) => s.playerId === input.targetPlayerId) ?? this.slots[0];
    if (!target) return { ok: false, error: '无有效决赛目标' };

    const [card] = hand.splice(cardIdx, 1);

    if (card.kind === 'GHOST_REVEAL') {
      const hidden = target.hand.find((c) => !c.revealed);
      if (hidden) {
        hidden.revealed = true;
        this.ghostBanner = `👻 场外幽灵发动【幽灵掀牌】，当众扒开了 ${target.name} 的暗牌「${hidden.label}」！`;
        return { ok: true, log: this.ghostBanner };
      }
      return { ok: true, log: `👻 幽灵试图掀牌，但 ${target.name} 的牌全亮了！` };
    }

    if (card.kind === 'GHOST_SWAP_CARD') {
      const fresh = this.deck.pop();
      if (fresh && target.hand.length > 0) {
        const idx = Math.floor(this.rng() * target.hand.length);
        target.hand[idx] = fresh;
        this.ghostBanner = `👻 场外幽灵发动【偷天换牌】，暗中调包了 ${target.name} 的 1 张底牌！`;
        return { ok: true, log: this.ghostBanner };
      }
    }

    return { ok: true };
  }

  private enterReveal(now: number): void {
    this.stage = 'REVEAL';
    for (const s of this.slots) {
      for (const c of s.hand) c.revealed = true;
    }
    this.revealEndMs = now + 5500;
  }

  public tick(now: number, playersById: Map<string, ServerPlayerState>): { changed: boolean; logs: string[] } {
    const logs: string[] = [];
    if (this.stage === 'REVEAL') {
      return { changed: this.revealEndMs !== null && now >= this.revealEndMs, logs };
    }

    let changed = false;
    // Bot finalists swap weak card once & lock
    for (const slot of this.slots) {
      if (slot.locked) continue;
      const p = playersById.get(slot.playerId);
      if (p && (p.isBot || !p.isConnected)) {
        const evalRes = evaluatePokerHand(slot.hand);
        if (slot.swapsLeft > 0 && evalRes.score < 4_000_000) {
          const rankCounts = new Map<number, number>();
          for (const c of slot.hand) rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
          // Protect pairs/trips: only swap unpaired singleton cards!
          const singletons = slot.hand.filter((c) => (rankCounts.get(c.rank) ?? 0) === 1);
          const lowestSingleton = [...singletons].sort((a, b) => a.rank - b.rank)[0];
          if (lowestSingleton) {
            const res = this.handleAction(slot.playerId, { action: 'SHOWDOWN_SWAP', cardUid: lowestSingleton.uid });
            if (res.log) logs.push(res.log);
          } else {
            const res = this.handleAction(slot.playerId, { action: 'SHOWDOWN_LOCK' });
            if (res.log) logs.push(res.log);
          }
        } else {
          const res = this.handleAction(slot.playerId, { action: 'SHOWDOWN_LOCK' });
          if (res.log) logs.push(res.log);
        }
        changed = true;
        break;
      }
    }

    // Bot ghosts occasionally interfere!
    for (const gid of this.ghostIds) {
      const gp = playersById.get(gid);
      const hand = this.ghostHands[gid];
      if (gp && (gp.isBot || !gp.isConnected) && hand.length > 0 && this.rng() < 0.25) {
        const target = this.slots[Math.floor(this.rng() * this.slots.length)];
        const res = this.handleGhostInterfere(gid, {
          ghostCardUid: hand[0].uid,
          targetPlayerId: target.playerId,
        });
        if (res.log) logs.push(res.log);
        changed = true;
        break;
      }
    }

    if (this.stage === 'BET_AND_SWAP' && this.slots.every((s) => s.locked)) {
      this.enterReveal(now);
      logs.push('🃏 极速创界梭哈全员锁牌！立刻摊牌比大小！');
      changed = true;
    }

    return { changed, logs };
  }

  public projectView(viewerPlayerId: string | null, isSpectator: boolean): ClientFinaleView {
    const isFinalist = !isSpectator && viewerPlayerId !== null && this.finalistIds.includes(viewerPlayerId);
    const isGhost = !isSpectator && viewerPlayerId !== null && this.ghostIds.includes(viewerPlayerId);

    return {
      id: 'showdown',
      title: FINALE_META.showdown.name,
      subtitle: FINALE_META.showdown.tagline,
      stage: this.stage,
      pot: this.pot,
      deadlineMs: this.stage === 'REVEAL' ? this.revealEndMs : null,
      finalists: this.slots.map((s) => {
        const showAll = this.stage === 'REVEAL' || (!isSpectator && viewerPlayerId === s.playerId);
        const evalRes = showAll ? evaluatePokerHand(s.hand) : undefined;
        return {
          playerId: s.playerId,
          name: s.name,
          colorHex: s.colorHex,
          chips: s.chips,
          bet: s.bet,
          raisesUsed: s.raisesUsed,
          maxRaises: SHOWDOWN_MAX_RAISES,
          raiseCost: SHOWDOWN_RAISE_COST,
          handCount: s.hand.length,
          visibleCards: showAll ? s.hand : s.hand.filter((c) => c.revealed),
          handRankLabel: evalRes?.label,
          swapsLeft: s.swapsLeft,
          locked: s.locked,
          isSummitLeader: s.isSummitLeader,
        };
      }),
      ghostBanner: this.ghostBanner,
      finalistIds: this.finalistIds,
      ghostIds: this.ghostIds,
      myGhostCards: isGhost && viewerPlayerId ? [...(this.ghostHands[viewerPlayerId] ?? [])] : [],
      isFinalist,
      isGhost,
    };
  }

  public getCompletion(now: number = Date.now()): { done: boolean; winnerIds: string[]; summary: string } | null {
    if (this.stage !== 'REVEAL' || !this.revealEndMs || now < this.revealEndMs) {
      return null;
    }
    const ranked = this.slots
      .map((s) => ({ slot: s, eval: evaluatePokerHand(s.hand) }))
      .sort(
        (a, b) =>
          b.eval.score - a.eval.score ||
          b.slot.bet - a.slot.bet ||
          b.slot.chips - a.slot.chips,
      );
    const winner = ranked[0];
    return {
      done: true,
      winnerIds: [winner.slot.playerId],
      summary: `在【极速创界梭哈】决胜局中，${winner.slot.name} 凭借「${winner.eval.label}」横扫底池 ${this.pot} 筹码，成功飞跃创界山夺冠！`,
    };
  }
}
