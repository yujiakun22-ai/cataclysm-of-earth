import { shuffleArray } from '../../data/cards.js';
import { FINALE_META, type BottleQuality, type ClientFinaleView, type GhostCardInstance } from '../../types/minigame.js';
import type { ServerPlayerState } from '../types.js';
import {
  dealGhostCards,
  type FinaleActionInput,
  type FinaleActionResult,
  type FinaleSession,
  type GhostInterfereInput,
} from './types.js';

const BOTTLE_COLORS = [
  { colorName: '冰蓝海风', colorHex: '#38bdf8' },
  { colorName: '蜜桃粉恋', colorHex: '#f472b6' },
  { colorName: '青柠薄荷', colorHex: '#4ade80' },
  { colorName: '落日甜橙', colorHex: '#fb923c' },
  { colorName: '魅惑葡萄', colorHex: '#c084fc' },
];

const QUALITY_INFO: Record<BottleQuality, { label: string; points: number }> = {
  blueberry_king: { label: '👑 极品蓝莓真酿', points: 100 },
  peach_gold: { label: '💎 黄金蜜桃特调', points: 60 },
  lime_normal: { label: '🍋 普通果味冰锐', points: 30 },
  wasabi_poison: { label: '☠️ 特辣芥末毒酒', points: -50 },
};

interface BottleState {
  index: number;
  colorName: string;
  colorHex: string;
  quality: BottleQuality;
  claimedByPlayerId: string | null;
}

interface BacardiSlot {
  playerId: string;
  name: string;
  colorHex: string;
  peeksLeft: number;
  peekedBottles: Record<number, BottleQuality>;
  claimedBottleIndex: number | null;
  bluffNote: string | null;
  isSummitLeader: boolean;
}

export class BacardiGuessFinaleSession implements FinaleSession {
  public readonly id = 'bacardi_guess' as const;
  public readonly finalistIds: string[];
  public readonly ghostIds: string[];
  public readonly ghostHands: Record<string, GhostCardInstance[]>;

  private stage: 'PEEK_AND_BLUFF' | 'CLAIM_BOTTLE' | 'REVEAL' = 'PEEK_AND_BLUFF';
  private bottles: BottleState[];
  private slots: BacardiSlot[];
  private ghostPeeked: Record<string, Record<number, BottleQuality>> = {};
  private ghostHints: string[] = [];
  private ghostBanner: string | null = null;
  private deadlineMs: number;
  private revealEndMs: number | null = null;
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
    this.ghostHands = dealGhostCards('bacardi_guess', this.ghostIds);

    const qualities = shuffleArray<BottleQuality>(
      ['blueberry_king', 'peach_gold', 'lime_normal', 'lime_normal', 'wasabi_poison'],
      rng,
    );

    this.bottles = BOTTLE_COLORS.map((bc, idx) => ({
      index: idx,
      colorName: bc.colorName,
      colorHex: bc.colorHex,
      quality: qualities[idx],
      claimedByPlayerId: null,
    }));

    this.slots = finalists.map((f) => {
      const isLeader = f.id === summitLeaderId;
      return {
        playerId: f.id,
        name: f.name,
        colorHex: f.colorHex,
        peeksLeft: isLeader || f.hasSummitMark ? 2 : 1,
        peekedBottles: {},
        claimedBottleIndex: null,
        bluffNote: null,
        isSummitLeader: isLeader,
      };
    });

    this.deadlineMs = Date.now() + 14_000;
  }

  public handleAction(playerId: string, input: FinaleActionInput): FinaleActionResult {
    const slot = this.slots.find((s) => s.playerId === playerId);
    if (!slot) return { ok: false, error: '你不是决赛圈选手' };

    if (input.action === 'BACARDI_PEEK') {
      if (this.stage !== 'PEEK_AND_BLUFF') return { ok: false, error: '偷看阶段已结束' };
      if (slot.peeksLeft <= 0) return { ok: false, error: '你的偷看次数已用完' };
      const idx = input.bottleIndex;
      if (idx === undefined || !this.bottles[idx]) return { ok: false, error: '无效的酒瓶编号' };
      slot.peekedBottles[idx] = this.bottles[idx].quality;
      slot.peeksLeft -= 1;

      if (this.slots.every((s) => s.peeksLeft === 0)) {
        this.stage = 'CLAIM_BOTTLE';
        this.deadlineMs = Date.now() + 14_000;
      }
      return { ok: true, log: `👀 ${slot.name} 悄悄凑近偷看了一瓶百加得冰锐的标签……` };
    }

    if (input.action === 'BACARDI_BLUFF') {
      if (this.stage === 'REVEAL') return { ok: false, error: '已开盖揭晓' };
      slot.bluffNote = input.bluffText?.trim() || '我觉得中间那瓶稳了！';
      return { ok: true, log: `💬 ${slot.name} 放话：「${slot.bluffNote}」` };
    }

    if (input.action === 'BACARDI_CLAIM') {
      if (this.stage === 'REVEAL') return { ok: false, error: '已开盖揭晓' };
      const idx = input.bottleIndex;
      if (idx === undefined || !this.bottles[idx]) return { ok: false, error: '无效的酒瓶编号' };
      const bottle = this.bottles[idx];
      if (bottle.claimedByPlayerId && bottle.claimedByPlayerId !== playerId) {
        return { ok: false, error: '这瓶冰锐已经被对手抢走了，快抢别的！' };
      }

      // Release previous claim if switching
      if (slot.claimedBottleIndex !== null && this.bottles[slot.claimedBottleIndex]) {
        this.bottles[slot.claimedBottleIndex].claimedByPlayerId = null;
      }
      bottle.claimedByPlayerId = playerId;
      slot.claimedBottleIndex = idx;

      if (this.slots.every((s) => s.claimedBottleIndex !== null)) {
        this.enterReveal(Date.now());
      }
      return { ok: true, log: `🍾 ${slot.name} 抢先锁定了 ${idx + 1} 号瓶【${bottle.colorName}】！` };
    }

    return { ok: false, error: '冰锐盲猜局不支持该操作' };
  }

  public handleGhostInterfere(ghostId: string, input: GhostInterfereInput): FinaleActionResult {
    if (this.stage === 'REVEAL') return { ok: false, error: '已开盖，无法捣乱' };
    const hand = this.ghostHands[ghostId];
    if (!hand) return { ok: false, error: '你不是场外幽灵' };
    const cardIdx = hand.findIndex((c) => c.uid === input.ghostCardUid);
    if (cardIdx < 0) return { ok: false, error: '找不到该幽灵卡' };
    const [card] = hand.splice(cardIdx, 1);

    if (card.kind === 'GHOST_PEEK_BOTTLE') {
      const idx = input.bottleIndex ?? Math.floor(this.rng() * 5);
      const b = this.bottles[idx];
      if (!this.ghostPeeked[ghostId]) this.ghostPeeked[ghostId] = {};
      this.ghostPeeked[ghostId][idx] = b.quality;
      const hint =
        input.hintText?.trim() ||
        `匿名幽灵弹幕：${idx + 1}号瓶【${b.colorName}】绝对大有文章！`;
      this.ghostHints.push(hint);
      this.ghostBanner = `👻 ${hint}`;
      return { ok: true, log: this.ghostBanner };
    }

    if (card.kind === 'GHOST_SHUFFLE_TWO') {
      const a = input.bottleIndex ?? 0;
      const b = input.secondBottleIndex !== undefined && input.secondBottleIndex !== a ? input.secondBottleIndex : (a + 1) % 5;
      const tmpQuality = this.bottles[a].quality;
      this.bottles[a].quality = this.bottles[b].quality;
      this.bottles[b].quality = tmpQuality;
      this.ghostBanner = `👻 场外幽灵发动【鬼手调包】，趁乱把 ${a + 1} 号瓶和 ${b + 1} 号瓶的内芯互换了！！`;
      return { ok: true, log: this.ghostBanner };
    }

    return { ok: true };
  }

  private enterReveal(now: number): void {
    // Auto-assign unclaimed bottles to anyone who hasn't picked
    for (const s of this.slots) {
      if (s.claimedBottleIndex === null) {
        const free = this.bottles.find((b) => b.claimedByPlayerId === null);
        if (free) {
          free.claimedByPlayerId = s.playerId;
          s.claimedBottleIndex = free.index;
        }
      }
    }
    this.stage = 'REVEAL';
    this.revealEndMs = now + 3500;
  }

  public tick(now: number, playersById: Map<string, ServerPlayerState>): { changed: boolean; logs: string[] } {
    const logs: string[] = [];
    if (this.stage === 'REVEAL') {
      return { changed: this.revealEndMs !== null && now >= this.revealEndMs, logs };
    }

    let changed = false;

    if (this.stage === 'PEEK_AND_BLUFF') {
      for (const s of this.slots) {
        const p = playersById.get(s.playerId);
        if (p && (p.isBot || !p.isConnected) && s.peeksLeft > 0) {
          const unpeeked = [0, 1, 2, 3, 4].filter((i) => s.peekedBottles[i] === undefined);
          const pick = unpeeked[Math.floor(this.rng() * unpeeked.length)] ?? 0;
          const res = this.handleAction(s.playerId, { action: 'BACARDI_PEEK', bottleIndex: pick });
          if (res.log) logs.push(res.log);
          changed = true;
          break;
        }
      }
      if (this.stage === 'PEEK_AND_BLUFF' && now >= this.deadlineMs) {
        this.stage = 'CLAIM_BOTTLE';
        this.deadlineMs = now + 14_000;
        logs.push('🍾 偷看结束！现在进入【抢酒锁定阶段】，快抢下你最看好的那瓶百加得冰锐！');
        changed = true;
      }
    } else if (this.stage === 'CLAIM_BOTTLE') {
      for (const s of this.slots) {
        const p = playersById.get(s.playerId);
        if (p && (p.isBot || !p.isConnected) && s.claimedBottleIndex === null) {
          const free = this.bottles.filter((b) => b.claimedByPlayerId === null);
          // Bot prefers peeked high-value bottle and avoids known wasabi poison!
          const bestKnown = free.find(
            (b) => s.peekedBottles[b.index] === 'blueberry_king' || s.peekedBottles[b.index] === 'peach_gold',
          );
          const safe = free.filter((b) => s.peekedBottles[b.index] !== 'wasabi_poison');
          const chosen = bestKnown ?? safe[0] ?? free[0];
          if (chosen) {
            const res = this.handleAction(s.playerId, { action: 'BACARDI_CLAIM', bottleIndex: chosen.index });
            if (res.log) logs.push(res.log);
            changed = true;
            break;
          }
        }
      }
      if (this.stage === 'CLAIM_BOTTLE' && now >= this.deadlineMs) {
        this.enterReveal(now);
        logs.push('🥂 时间到！全员同时开盖干杯，看看谁喝到了极品蓝莓真酿、谁中了特辣芥末毒酒！');
        changed = true;
      }
    }

    // Bot ghost trolling
    for (const gid of this.ghostIds) {
      const gp = playersById.get(gid);
      const hand = this.ghostHands[gid];
      if (gp && (gp.isBot || !gp.isConnected) && hand.length > 0 && this.rng() < 0.2) {
        const res = this.handleGhostInterfere(gid, {
          ghostCardUid: hand[0].uid,
          bottleIndex: Math.floor(this.rng() * 5),
          secondBottleIndex: Math.floor(this.rng() * 5),
        });
        if (res.log) logs.push(res.log);
        changed = true;
        break;
      }
    }

    return { changed, logs };
  }

  public projectView(viewerPlayerId: string | null, isSpectator: boolean): ClientFinaleView {
    const isFinalist = !isSpectator && viewerPlayerId !== null && this.finalistIds.includes(viewerPlayerId);
    const isGhost = !isSpectator && viewerPlayerId !== null && this.ghostIds.includes(viewerPlayerId);
    const mySlot = isFinalist ? this.slots.find((s) => s.playerId === viewerPlayerId) : null;
    const myGhostPeeks = isGhost && viewerPlayerId ? this.ghostPeeked[viewerPlayerId] ?? {} : {};

    return {
      id: 'bacardi_guess',
      title: FINALE_META.bacardi_guess.name,
      subtitle: FINALE_META.bacardi_guess.tagline,
      stage: this.stage,
      deadlineMs: this.stage === 'REVEAL' ? (this.revealEndMs ?? Date.now()) : this.deadlineMs,
      peeksLeftForMe: mySlot?.peeksLeft ?? 0,
      bottles: this.bottles.map((b) => {
        const claimer = this.slots.find((s) => s.playerId === b.claimedByPlayerId);
        const peekedQuality =
          this.stage === 'REVEAL'
            ? b.quality
            : mySlot?.peekedBottles[b.index] ?? myGhostPeeks[b.index];
        return {
          index: b.index,
          colorName: b.colorName,
          colorHex: b.colorHex,
          claimedByPlayerId: b.claimedByPlayerId,
          claimedByName: claimer?.name ?? null,
          knownQuality: peekedQuality,
          knownLabel: peekedQuality ? QUALITY_INFO[peekedQuality].label : undefined,
          knownPoints: peekedQuality ? QUALITY_INFO[peekedQuality].points : undefined,
        };
      }),
      finalists: this.slots.map((s) => {
        const b = s.claimedBottleIndex !== null ? this.bottles[s.claimedBottleIndex] : null;
        return {
          playerId: s.playerId,
          name: s.name,
          colorHex: s.colorHex,
          claimedBottleIndex: s.claimedBottleIndex,
          bluffNote: s.bluffNote,
          score: this.stage === 'REVEAL' && b ? QUALITY_INFO[b.quality].points : undefined,
        };
      }),
      ghostHints: this.ghostHints.slice(-5),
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
      .map((s) => {
        const b = s.claimedBottleIndex !== null ? this.bottles[s.claimedBottleIndex] : null;
        const quality = b?.quality ?? 'lime_normal';
        return { slot: s, quality, points: QUALITY_INFO[quality].points };
      })
      .sort((a, b) => b.points - a.points || Number(b.slot.isSummitLeader) - Number(a.slot.isSummitLeader));
    const winner = ranked[0];
    return {
      done: true,
      winnerIds: [winner.slot.playerId],
      summary: `🥂 在【百加得冰锐盲猜局】中，${winner.slot.name} 慧眼选中「${QUALITY_INFO[winner.quality].label}」（${winner.points}分），逆袭飞跃创界山夺冠！`,
    };
  }
}
