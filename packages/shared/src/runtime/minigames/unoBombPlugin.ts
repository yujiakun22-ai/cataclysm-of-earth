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

function buildUnoDeck(rng: () => number, nextUid: () => string): UnoBombCard[] {
  const deck: UnoBombCard[] = [];
  const nums: Array<UnoBombCard['value']> = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  for (const color of COLORS) {
    for (const v of nums) {
      deck.push({ uid: nextUid(), color, value: v, label: `${v}` });
    }
    for (let i = 0; i < 2; i++) {
      deck.push({ uid: nextUid(), color, value: '+2', label: '+2炸弹' });
      deck.push({ uid: nextUid(), color, value: 'reverse', label: '反转' });
      deck.push({ uid: nextUid(), color, value: 'skip', label: '跳过' });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ uid: nextUid(), color: 'wild', value: '+4', label: '+4超级炸弹' });
  }
  return shuffleArray(deck, rng);
}

interface UnoSlot {
  playerId: string;
  name: string;
  colorHex: string;
  hand: UnoBombCard[];
  eliminated: boolean;
  isSummitLeader: boolean;
  hasSummitMark: boolean;
  defuseCharges: number;
  goldHandReduction: number;
}

export class UnoBombFinaleSession implements FinaleSession {
  public readonly id = 'uno_bomb' as const;
  public readonly finalistIds: string[];
  public readonly ghostIds: string[];
  public readonly ghostHands: Record<string, GhostCardInstance[]>;

  private deck: UnoBombCard[];
  private cardSeq = 0;
  private slots: UnoSlot[];
  private activeColor: UnoBombColor;
  private topCard: UnoBombCard;
  private bombStack = 0;
  private direction: 1 | -1 = 1;
  private activeIndex = 0;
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
    this.deck = buildUnoDeck(rng, () => this.nextCardUid());

    // Pick a non-wild top card
    const firstNonWildIdx = this.deck.findIndex((c) => c.color !== 'wild' && c.value !== '+2');
    this.topCard =
      firstNonWildIdx >= 0
        ? this.deck.splice(firstNonWildIdx, 1)[0]
        : { uid: this.nextCardUid(), color: 'red', value: '5', label: '5' };
    this.activeColor = this.topCard.color === 'wild' ? 'red' : this.topCard.color;

    this.slots = finalists.map((f) => {
      const isLeader = f.id === summitLeaderId;
      const hasSummitMark = Boolean(f.hasSummitMark);
      // Stack leader (-1) + summit mark (-1) + gold>=5 (-1), floored at 3 cards.
      // Any reduction beyond the 3-card floor converts into +1 bonus defuseCharge so no advantage is wasted.
      const baseAfterAdvantage = 5 - (isLeader ? 1 : 0) - (hasSummitMark ? 1 : 0);
      const wantsGoldHandReduction = f.gold >= 5 ? 1 : 0;
      const rawStartCards = baseAfterAdvantage - wantsGoldHandReduction;
      const startCards = Math.max(3, rawStartCards);
      const goldHandReduction = Math.max(0, baseAfterAdvantage - startCards);
      const overflowDefuse = Math.max(0, 3 - rawStartCards);
      const defuseCharges = Math.floor(Math.max(0, f.gold) / 5) + overflowDefuse;
      const hand: UnoBombCard[] = [];
      for (let i = 0; i < startCards; i++) hand.push(this.drawOne());
      return {
        playerId: f.id,
        name: f.name,
        colorHex: f.colorHex,
        hand,
        eliminated: false,
        isSummitLeader: isLeader,
        hasSummitMark,
        defuseCharges,
        goldHandReduction,
      };
    });

    const leaderIdx = this.slots.findIndex((s) => s.isSummitLeader);
    this.activeIndex = leaderIdx >= 0 ? leaderIdx : 0;
  }

  private nextCardUid(): string {
    this.cardSeq += 1;
    return `ub_${this.cardSeq}`;
  }

  private drawOne(): UnoBombCard {
    if (this.deck.length === 0) {
      this.deck = buildUnoDeck(this.rng, () => this.nextCardUid());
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

    if (input.action === 'UNO_GOLD_DEFUSE') {
      if (active.defuseCharges <= 0) {
        return { ok: false, error: '没有可用的元宝【拆弹免伤】次数' };
      }
      if (this.bombStack > 0) {
        const before = this.bombStack;
        const after = Math.floor(before / 2);
        const reduced = before - after;
        this.bombStack = after;
        active.defuseCharges -= 1;
        return {
          ok: true,
          log: `🛡️ ${active.name} 发动元宝【拆弹免伤】，将定时炸弹从 +${before} 削减 ${reduced} 张至 +${after}！（剩余 ${active.defuseCharges} 次）`,
        };
      }
      if (input.chosenColor && input.chosenColor === this.activeColor) {
        return {
          ok: false,
          error: `当前场上已经是【${COLOR_ZH[this.activeColor]}】，请选择其他颜色改色！`,
        };
      }
      const handColorCard = active.hand.find(
        (c) => c.color !== 'wild' && c.color !== this.activeColor,
      );
      const nextColor: UnoBombColor =
        input.chosenColor ??
        (handColorCard && handColorCard.color !== 'wild'
          ? handColorCard.color
          : COLORS.find((c) => c !== this.activeColor) ?? 'red');
      this.activeColor = nextColor;
      active.defuseCharges -= 1;
      return {
        ok: true,
        log: `🎨 ${active.name} 发动元宝【拆弹改色】，强行将场上颜色扭转为「${COLOR_ZH[nextColor]}」！（剩余 ${active.defuseCharges} 次）`,
      };
    }

    return { ok: false, error: 'UNO 炸弹大逃杀不支持该操作' };
  }

  public handleGhostInterfere(ghostId: string, input: GhostInterfereInput): FinaleActionResult {
    if (this.winnerId) return { ok: false, error: '决胜局已结束' };
    const hand = this.ghostHands[ghostId];
    if (!hand) return { ok: false, error: '你不是场外幽灵' };
    const idx = hand.findIndex((c) => c.uid === input.ghostCardUid);
    if (idx < 0) return { ok: false, error: '找不到该幽灵捣乱卡' };
    const card = hand[idx];

    if (card.kind === 'GHOST_FORCE_COLOR') {
      const nextColor =
        input.chosenColor ??
        COLORS.filter((c) => c !== this.activeColor)[Math.floor(this.rng() * 3)];
      hand.splice(idx, 1);
      this.activeColor = nextColor;
      this.ghostBanner = `👻 场外幽灵发动【强制变色】，瞬间把场上颜色篡改为「${COLOR_ZH[nextColor]}」！`;
      return { ok: true, log: this.ghostBanner };
    }

    if (card.kind === 'GHOST_ADD_BOMB') {
      if (this.bombStack <= 0) {
        return {
          ok: false,
          error: '当前场上没有激活中的定时炸弹，幽灵不能凭空叠加 +1 炸弹！请等选手打出 +2/+4 后再火上浇油。',
        };
      }
      hand.splice(idx, 1);
      this.bombStack += 1;
      this.ghostBanner = `👻 场外幽灵发动【火上浇油】，偷偷往炸弹里多塞了 +1 张罚牌（当前 +${this.bombStack}）！`;
      return { ok: true, log: this.ghostBanner };
    }

    hand.splice(idx, 1);
    return { ok: true };
  }

  public tick(_now: number, playersById: Map<string, ServerPlayerState>): { changed: boolean; logs: string[] } {
    if (this.winnerId) return { changed: false, logs: [] };
    const logs: string[] = [];

    const active = this.slots[this.activeIndex];
    const activePlayer = playersById.get(active.playerId);

    if (activePlayer && (activePlayer.isBot || !activePlayer.isConnected)) {
      const playable = active.hand.find((c) => this.canPlayCard(c));
      if (playable) {
        const preferredColor =
          active.hand.find((c) => c.uid !== playable.uid && c.color !== 'wild')?.color;
        const chosenColor: UnoBombColor =
          preferredColor && preferredColor !== 'wild'
            ? preferredColor
            : COLORS[Math.floor(this.rng() * 4)];
        const res = this.handleAction(active.playerId, {
          action: 'UNO_PLAY',
          cardUid: playable.uid,
          chosenColor,
        });
        if (res.log) logs.push(res.log);
      } else if (
        active.defuseCharges > 0 &&
        this.bombStack > 0 &&
        (active.hand.length + this.bombStack >= 9 || this.bombStack >= 4)
      ) {
        const res = this.handleAction(active.playerId, { action: 'UNO_GOLD_DEFUSE' });
        if (res.log) logs.push(res.log);
      } else if (
        active.defuseCharges > 0 &&
        this.bombStack === 0 &&
        active.hand.some((c) => c.color !== 'wild' && c.color !== this.activeColor)
      ) {
        const targetCard = active.hand.find(
          (c) => c.color !== 'wild' && c.color !== this.activeColor,
        );
        const res = this.handleAction(active.playerId, {
          action: 'UNO_GOLD_DEFUSE',
          chosenColor: targetCard && targetCard.color !== 'wild' ? targetCard.color : undefined,
        });
        if (res.log) logs.push(res.log);
      } else {
        const res = this.handleAction(active.playerId, { action: 'UNO_DRAW' });
        if (res.log) logs.push(res.log);
      }
      return { changed: true, logs };
    }

    // Occasional bot ghost trolling (respecting bombStack > 0 guard for GHOST_ADD_BOMB)
    for (const gid of this.ghostIds) {
      const gp = playersById.get(gid);
      const hand = this.ghostHands[gid];
      if (gp && (gp.isBot || !gp.isConnected) && hand.length > 0 && this.rng() < 0.2) {
        const card = hand[0];
        if (card.kind === 'GHOST_ADD_BOMB' && this.bombStack <= 0) continue;
        const res = this.handleGhostInterfere(gid, { ghostCardUid: card.uid });
        if (res.ok && res.log) logs.push(res.log);
        if (res.ok) return { changed: true, logs };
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
      turnDeadlineMs: null,
      finalists: this.slots.map((s) => ({
        playerId: s.playerId,
        name: s.name,
        colorHex: s.colorHex,
        handCount: s.hand.length,
        eliminated: s.eliminated,
        isSummitLeader: s.isSummitLeader,
        hasSummitMark: s.hasSummitMark,
        defuseCharges: s.defuseCharges,
        goldHandReduction: s.goldHandReduction,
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
