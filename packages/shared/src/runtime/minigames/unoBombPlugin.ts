import { shuffleArray } from '../../data/cards.js';
import { FINALE_META, type ClientFinaleView, type GhostCardInstance, type UnoBombCard, type UnoBombColor } from '../../types/minigame.js';
import type { ServerPlayerState } from '../types.js';
import {
  dealGhostCards,
  type FinaleActionInput,
  type FinaleActionResult,
  type FinaleSession,
  type GhostInterfereInput,
} from './types.js';

const COLORS: UnoBombColor[] = ['red', 'blue', 'green', 'yellow'];
const COLOR_ZH: Record<UnoBombColor, string> = {
  red: '红色',
  blue: '蓝色',
  green: '绿色',
  yellow: '黄色',
};

function buildUnoDeck(rng: () => number): UnoBombCard[] {
  const deck: UnoBombCard[] = [];
  let seq = 0;
  const nums: Array<UnoBombCard['value']> = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  for (const color of COLORS) {
    for (const v of nums) {
      deck.push({ uid: `ub_${++seq}`, color, value: v, label: `${v}` });
    }
    for (let i = 0; i < 2; i++) {
      deck.push({ uid: `ub_${++seq}`, color, value: '+2', label: '+2炸弹' });
      deck.push({ uid: `ub_${++seq}`, color, value: 'reverse', label: '反转' });
      deck.push({ uid: `ub_${++seq}`, color, value: 'skip', label: '跳过' });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ uid: `ub_${++seq}`, color: 'wild', value: '+4', label: '+4超级炸弹' });
  }
  return shuffleArray(deck, rng);
}

interface UnoSlot {
  playerId: string;
  name: string;
  colorHex: string;
  hand: UnoBombCard[];
  eliminated: boolean;
}

export class UnoBombFinaleSession implements FinaleSession {
  public readonly id = 'uno_bomb' as const;
  public readonly finalistIds: string[];
  public readonly ghostIds: string[];
  public readonly ghostHands: Record<string, GhostCardInstance[]>;

  private deck: UnoBombCard[];
  private slots: UnoSlot[];
  private activeColor: UnoBombColor;
  private topCard: UnoBombCard;
  private bombStack = 0;
  private direction: 1 | -1 = 1;
  private activeIndex = 0;
  private turnDeadlineMs: number;
  private ghostBanner: string | null = null;
  private winnerId: string | null = null;
  private winDetail: string | null = null;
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
    this.ghostHands = dealGhostCards('uno_bomb', this.ghostIds);
    this.deck = buildUnoDeck(rng);

    // Pick a non-wild top card
    const firstNonWildIdx = this.deck.findIndex((c) => c.color !== 'wild' && c.value !== '+2');
    this.topCard =
      firstNonWildIdx >= 0 ? this.deck.splice(firstNonWildIdx, 1)[0] : { uid: 'ub_0', color: 'red', value: '5', label: '5' };
    this.activeColor = this.topCard.color === 'wild' ? 'red' : this.topCard.color;

    this.slots = finalists.map((f) => {
      const startCards = f.id === summitLeaderId || f.hasSummitMark ? 4 : 5;
      const hand: UnoBombCard[] = [];
      for (let i = 0; i < startCards; i++) hand.push(this.drawOne());
      return {
        playerId: f.id,
        name: f.name,
        colorHex: f.colorHex,
        hand,
        eliminated: false,
      };
    });

    this.turnDeadlineMs = Date.now() + 8_000;
  }

  private drawOne(): UnoBombCard {
    if (this.deck.length === 0) {
      this.deck = buildUnoDeck(this.rng);
    }
    return this.deck.pop()!;
  }

  private canPlayCard(card: UnoBombCard): boolean {
    if (this.bombStack > 0) {
      return card.value === '+2' || card.value === '+4';
    }
    if (card.color === 'wild') return true;
    return card.color === this.activeColor || card.value === this.topCard.value;
  }

  private advanceTurn(skipSteps = 1): void {
    const alive = this.slots.filter((s) => !s.eliminated);
    if (alive.length <= 1) {
      const champ = alive[0] ?? this.slots[0];
      this.winnerId = champ.playerId;
      this.winDetail = `在【UNO 炸弹大逃杀】中，其余对手全部爆仓出局，${champ.name} 成为最后幸存者登顶创界山！`;
      return;
    }

    const n = this.slots.length;
    let moved = 0;
    let idx = this.activeIndex;
    for (let guard = 0; guard < n * 3 && moved < skipSteps; guard++) {
      idx = (idx + this.direction + n) % n;
      if (!this.slots[idx].eliminated) moved += 1;
    }
    this.activeIndex = idx;
    this.turnDeadlineMs = Date.now() + 8_000;
  }

  public handleAction(playerId: string, input: FinaleActionInput): FinaleActionResult {
    if (this.winnerId) return { ok: false, error: '决胜局已分出胜负' };
    const active = this.slots[this.activeIndex];
    if (active?.playerId !== playerId) return { ok: false, error: '还没轮到你出牌' };

    if (input.action === 'UNO_PLAY') {
      const idx = active.hand.findIndex((c) => c.uid === input.cardUid);
      if (idx < 0) return { ok: false, error: '手牌中找不到该 UNO 牌' };
      const card = active.hand[idx];
      if (!this.canPlayCard(card)) {
        return {
          ok: false,
          error:
            this.bombStack > 0
              ? `当前有 +${this.bombStack} 炸弹压顶，必须叠出 +2/+4 或点吃牌！`
              : `必须打出【${COLOR_ZH[this.activeColor]}】或同点数牌！`,
        };
      }

      active.hand.splice(idx, 1);
      this.topCard = card;
      if (card.color === 'wild') {
        this.activeColor = input.chosenColor ?? COLORS[Math.floor(this.rng() * 4)];
      } else {
        this.activeColor = card.color;
      }

      if (card.value === '+2') this.bombStack += 2;
      if (card.value === '+4') this.bombStack += 4;
      if (card.value === 'reverse') this.direction = this.direction === 1 ? -1 : 1;

      if (active.hand.length === 0) {
        this.winnerId = active.playerId;
        this.winDetail = `🎉 在【UNO 炸弹大逃杀】中，${active.name} 率先清空全部 UNO 手牌，惊险飞跃创界山夺冠！`;
        return { ok: true, log: this.winDetail };
      }

      const skipCount = card.value === 'skip' ? 2 : 1;
      this.advanceTurn(skipCount);
      return {
        ok: true,
        log: `🃏 ${active.name} 打出【${card.label}】（当前颜色：${COLOR_ZH[this.activeColor]}${
          this.bombStack > 0 ? `，💣炸弹 +${this.bombStack}` : ''
        }）`,
      };
    }

    if (input.action === 'UNO_DRAW') {
      const count = Math.max(1, this.bombStack);
      const wasBomb = this.bombStack > 0;
      this.bombStack = 0;
      for (let i = 0; i < count; i++) active.hand.push(this.drawOne());

      let log = wasBomb
        ? `💥 ${active.name} 接不住炸弹，硬吃 ${count} 张罚牌！（手牌 ${active.hand.length}/9）`
        : `${active.name} 摸了 1 张 UNO 牌（手牌 ${active.hand.length}/9）。`;

      if (active.hand.length >= 9) {
        active.eliminated = true;
        log += ` 💀 手牌达到 9 张爆仓出局！`;
      }
      this.advanceTurn(1);
      return { ok: true, log };
    }

    return { ok: false, error: 'UNO 炸弹大逃杀不支持该操作' };
  }

  public handleGhostInterfere(ghostId: string, input: GhostInterfereInput): FinaleActionResult {
    if (this.winnerId) return { ok: false, error: '决胜局已结束' };
    const hand = this.ghostHands[ghostId];
    if (!hand) return { ok: false, error: '你不是场外幽灵' };
    const idx = hand.findIndex((c) => c.uid === input.ghostCardUid);
    if (idx < 0) return { ok: false, error: '找不到该幽灵捣乱卡' };
    const [card] = hand.splice(idx, 1);

    if (card.kind === 'GHOST_FORCE_COLOR') {
      const nextColor =
        input.chosenColor ??
        COLORS.filter((c) => c !== this.activeColor)[Math.floor(this.rng() * 3)];
      this.activeColor = nextColor;
      this.ghostBanner = `👻 场外幽灵发动【强制变色】，瞬间把场上颜色篡改为「${COLOR_ZH[nextColor]}」！`;
      return { ok: true, log: this.ghostBanner };
    }

    if (card.kind === 'GHOST_ADD_BOMB') {
      this.bombStack += 1;
      this.ghostBanner = `👻 场外幽灵发动【火上浇油】，偷偷往炸弹里多塞了 +1 张罚牌（当前 +${this.bombStack}）！`;
      return { ok: true, log: this.ghostBanner };
    }

    return { ok: true };
  }

  public tick(now: number, playersById: Map<string, ServerPlayerState>): { changed: boolean; logs: string[] } {
    if (this.winnerId) return { changed: false, logs: [] };
    const logs: string[] = [];

    const active = this.slots[this.activeIndex];
    const activePlayer = playersById.get(active.playerId);

    if (activePlayer && (activePlayer.isBot || !activePlayer.isConnected)) {
      const playable = active.hand.find((c) => this.canPlayCard(c));
      if (playable) {
        const res = this.handleAction(active.playerId, {
          action: 'UNO_PLAY',
          cardUid: playable.uid,
          chosenColor: COLORS[Math.floor(this.rng() * 4)],
        });
        if (res.log) logs.push(res.log);
      } else {
        const res = this.handleAction(active.playerId, { action: 'UNO_DRAW' });
        if (res.log) logs.push(res.log);
      }
      return { changed: true, logs };
    }

    // Timeout auto-draw
    if (now >= this.turnDeadlineMs) {
      const res = this.handleAction(active.playerId, { action: 'UNO_DRAW' });
      if (res.log) logs.push(`⏱️ 超时！${res.log}`);
      return { changed: true, logs };
    }

    // Occasional bot ghost trolling
    for (const gid of this.ghostIds) {
      const gp = playersById.get(gid);
      const hand = this.ghostHands[gid];
      if (gp && (gp.isBot || !gp.isConnected) && hand.length > 0 && this.rng() < 0.2) {
        const res = this.handleGhostInterfere(gid, { ghostCardUid: hand[0].uid });
        if (res.log) logs.push(res.log);
        return { changed: true, logs };
      }
    }

    return { changed: false, logs };
  }

  public projectView(viewerPlayerId: string | null, isSpectator: boolean): ClientFinaleView {
    const isFinalist = !isSpectator && viewerPlayerId !== null && this.finalistIds.includes(viewerPlayerId);
    const isGhost = !isSpectator && viewerPlayerId !== null && this.ghostIds.includes(viewerPlayerId);

    return {
      id: 'uno_bomb',
      title: FINALE_META.uno_bomb.name,
      subtitle: FINALE_META.uno_bomb.tagline,
      activeColor: this.activeColor,
      topCard: this.topCard,
      bombStack: this.bombStack,
      direction: this.direction,
      activeFinalistId: this.slots[this.activeIndex]?.playerId ?? '',
      turnDeadlineMs: this.turnDeadlineMs,
      finalists: this.slots.map((s) => ({
        playerId: s.playerId,
        name: s.name,
        colorHex: s.colorHex,
        handCount: s.hand.length,
        eliminated: s.eliminated,
        myHand: !isSpectator && viewerPlayerId === s.playerId ? s.hand : undefined,
      })),
      ghostBanner: this.ghostBanner,
      finalistIds: this.finalistIds,
      ghostIds: this.ghostIds,
      myGhostCards: isGhost && viewerPlayerId ? [...(this.ghostHands[viewerPlayerId] ?? [])] : [],
      isFinalist,
      isGhost,
    };
  }

  public getCompletion(): { done: boolean; winnerIds: string[]; summary: string } | null {
    if (!this.winnerId) return null;
    return {
      done: true,
      winnerIds: [this.winnerId],
      summary: this.winDetail ?? 'UNO 炸弹大逃杀决出胜负！',
    };
  }
}
