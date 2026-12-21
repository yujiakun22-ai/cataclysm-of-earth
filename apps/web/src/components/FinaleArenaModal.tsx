import { useEffect, useMemo, useState } from 'react';
import {
  Bomb,
  ChevronDown,
  ChevronUp,
  Coins,
  Eye,
  Ghost,
  HelpCircle,
  Lock,
  Play,
  RefreshCw,
  Shield,
  Sparkles,
  Trophy,
  Wine,
  X,
  Zap,
} from 'lucide-react';
import {
  evaluatePokerHand,
  type ClientGameView,
  type UnoBombCard,
  type UnoBombColor,
} from '@cataclysm/shared';
import { useGameStore } from '../stores/gameStore';

interface FinaleArenaModalProps {
  view: ClientGameView;
}

const UNO_COLOR_ORDER: UnoBombColor[] = ['red', 'yellow', 'green', 'blue'];

const UNO_COLOR_BG: Record<UnoBombColor | 'wild', string> = {
  red: 'bg-gradient-to-b from-red-500 to-rose-700 border-red-300 text-white',
  blue: 'bg-gradient-to-b from-blue-500 to-indigo-700 border-blue-300 text-white',
  green: 'bg-gradient-to-b from-emerald-500 to-green-700 border-emerald-300 text-white',
  yellow: 'bg-gradient-to-b from-amber-400 to-yellow-600 border-yellow-200 text-stone-950',
  wild: 'bg-gradient-to-b from-fuchsia-600 via-purple-700 to-indigo-900 border-amber-300 text-white',
};

const UNO_COLOR_ZH: Record<UnoBombColor, string> = {
  red: '红色',
  blue: '蓝色',
  green: '绿色',
  yellow: '黄色',
};

const UNO_COLOR_PILL: Record<UnoBombColor, { pill: string; swatch: string; button: string }> = {
  red: {
    pill: 'border-red-300/80 bg-red-600/35 text-red-100',
    swatch: 'bg-red-500 ring-1 ring-red-100',
    button: 'border-red-300 bg-gradient-to-b from-red-500 to-rose-700 text-white hover:brightness-110',
  },
  yellow: {
    pill: 'border-yellow-200/90 bg-yellow-400/25 text-yellow-100',
    swatch: 'bg-yellow-400 ring-1 ring-yellow-100',
    button: 'border-yellow-200 bg-gradient-to-b from-amber-300 to-yellow-500 text-stone-950 hover:brightness-105',
  },
  green: {
    pill: 'border-emerald-300/80 bg-emerald-600/35 text-emerald-100',
    swatch: 'bg-emerald-500 ring-1 ring-emerald-100',
    button: 'border-emerald-300 bg-gradient-to-b from-emerald-500 to-green-700 text-white hover:brightness-110',
  },
  blue: {
    pill: 'border-blue-300/80 bg-blue-600/35 text-blue-100',
    swatch: 'bg-blue-500 ring-1 ring-blue-100',
    button: 'border-blue-300 bg-gradient-to-b from-blue-500 to-indigo-700 text-white hover:brightness-110',
  },
};

const SHOWDOWN_HAND_RANKS: Array<{
  name: string;
  hint: string;
  match: (label: string) => boolean;
}> = [
  { name: '同花顺', hint: '同花色5张连续点数', match: (l) => l.includes('同花顺') },
  { name: '四条', hint: '4张同点数 + 1单张', match: (l) => l.includes('四条') },
  { name: '葫芦', hint: '3张同点数 + 1对', match: (l) => l.includes('葫芦') },
  { name: '同花', hint: '5张同花色', match: (l) => l.includes('同花') && !l.includes('同花顺') },
  { name: '顺子', hint: '5张连续点数', match: (l) => l.includes('顺子') && !l.includes('同花顺') },
  { name: '三条', hint: '3张同点数', match: (l) => l.includes('三条') },
  { name: '两对', hint: '2组不同对子', match: (l) => l.includes('两对') },
  { name: '一对', hint: '1组对子', match: (l) => l.includes('一对') },
  { name: '高牌', hint: '无牌型比最大单张', match: (l) => l.includes('高牌') },
];

const DEFAULT_SHOWDOWN_REVEAL_MS = 5500;
const DEFAULT_BACARDI_REVEAL_MS = 3500;
const GHOST_GRACE_WINDOW_MS = 8000;

/** Matches packages/shared/src/runtime/minigames/unoBombPlugin.ts `canPlayCard` exactly. */
function isUnoCardPlayable(
  card: UnoBombCard,
  activeColor: UnoBombColor,
  topCard: UnoBombCard,
  bombStack: number,
): boolean {
  if (bombStack > 0) {
    return card.value === '+2' || card.value === '+4';
  }
  if (card.color === 'wild') return true;
  return card.color === activeColor || card.value === topCard.value;
}

function renderUnoCardFace(card: UnoBombCard) {
  if (card.value === '+4') {
    return (
      <>
        <span className="text-xl font-black leading-none tracking-tight">+4</span>
        <span className="mt-1 whitespace-nowrap text-[10px] font-extrabold leading-none opacity-95">
          超级炸弹
        </span>
      </>
    );
  }
  if (card.value === '+2') {
    return (
      <>
        <span className="text-xl font-black leading-none">+2</span>
        <span className="mt-1 whitespace-nowrap text-[10px] font-extrabold leading-none opacity-95">
          炸弹
        </span>
      </>
    );
  }
  if (card.value === 'reverse') {
    return (
      <>
        <span className="text-lg font-black leading-none">⇄</span>
        <span className="mt-1 whitespace-nowrap text-[11px] font-black leading-none">反转</span>
      </>
    );
  }
  if (card.value === 'skip') {
    return (
      <>
        <span className="text-lg font-black leading-none">⊘</span>
        <span className="mt-1 whitespace-nowrap text-[11px] font-black leading-none">跳过</span>
      </>
    );
  }
  return <span className="text-2xl font-black leading-none">{card.label}</span>;
}

export function FinaleArenaModal({ view }: FinaleArenaModalProps) {
  const { sendAction } = useGameStore();
  const [pendingWildCardUid, setPendingWildCardUid] = useState<string | null>(null);
  const [pendingDefuseColorPicker, setPendingDefuseColorPicker] = useState(false);
  const [showShowdownPeekPicker, setShowShowdownPeekPicker] = useState(false);
  const [showRankGuide, setShowRankGuide] = useState(true);
  const [ghostUnoColor, setGhostUnoColor] = useState<UnoBombColor>('blue');
  const [ghostTargetId, setGhostTargetId] = useState('');
  const [ghostBottleA, setGhostBottleA] = useState(0);
  const [ghostBottleB, setGhostBottleB] = useState(2);
  const [bluffInput, setBluffInput] = useState('我刚偷看了，1 号瓶绝对是蓝莓真酿！');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isFinaleActive = view.phase === 'FINALE_MINIGAME' && Boolean(view.finale);
  const finale = isFinaleActive ? view.finale : null;
  const meId = view.me?.playerId ?? null;

  const showdownRevealEndsAt =
    finale?.id === 'showdown' && finale.stage === 'REVEAL'
      ? finale.revealEndsAt ?? finale.deadlineMs
      : null;
  const bacardiRevealEndsAt =
    finale?.id === 'bacardi_guess' && finale.stage === 'REVEAL'
      ? finale.revealEndsAt ?? finale.deadlineMs
      : null;
  const ghostGraceEndsAt = isFinaleActive ? view.finaleGhostWindowUntilMs : null;

  const needsTicker = Boolean(
    showdownRevealEndsAt || bacardiRevealEndsAt || ghostGraceEndsAt,
  );

  useEffect(() => {
    if (!needsTicker) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 80);
    return () => window.clearInterval(timer);
  }, [needsTicker, showdownRevealEndsAt, bacardiRevealEndsAt, ghostGraceEndsAt]);

  const unoMySlot =
    finale?.id === 'uno_bomb'
      ? finale.finalists.find((f) => f.playerId === meId) ?? null
      : null;
  const isMyUnoTurn = Boolean(
    finale?.id === 'uno_bomb' &&
      finale.isFinalist &&
      finale.activeFinalistId === meId &&
      !unoMySlot?.eliminated,
  );
  const unoBombStack = finale?.id === 'uno_bomb' ? finale.bombStack : 0;
  const unoDefuseCharges = unoMySlot?.defuseCharges ?? 0;

  useEffect(() => {
    if (!pendingWildCardUid) return;
    if (!isMyUnoTurn || !unoMySlot?.myHand?.some((c) => c.uid === pendingWildCardUid)) {
      setPendingWildCardUid(null);
    }
  }, [isMyUnoTurn, pendingWildCardUid, unoMySlot?.myHand]);

  useEffect(() => {
    if (!pendingDefuseColorPicker) return;
    if (!isMyUnoTurn || unoBombStack > 0 || unoDefuseCharges <= 0) {
      setPendingDefuseColorPicker(false);
    }
  }, [isMyUnoTurn, pendingDefuseColorPicker, unoBombStack, unoDefuseCharges]);

  useEffect(() => {
    if (!showShowdownPeekPicker) return;
    if (!finale || finale.id !== 'showdown' || finale.stage !== 'BET_AND_SWAP') {
      setShowShowdownPeekPicker(false);
    }
  }, [finale, showShowdownPeekPicker]);

  // Keep Bacardi ghost shuffle bottle selections pointed at valid unsealed/unclaimed bottles when possible
  const bacardiEligibleIndicesKey = useMemo(() => {
    if (!finale || finale.id !== 'bacardi_guess') return '';
    return finale.bottles
      .filter((b) => !b.claimedByPlayerId && !b.isSealed)
      .map((b) => b.index)
      .join(',');
  }, [finale]);

  useEffect(() => {
    if (!finale || finale.id !== 'bacardi_guess' || !finale.isGhost) return;
    const hasOnlyShuffle =
      finale.myGhostCards.length > 0 &&
      finale.myGhostCards.every((gc) => gc.kind === 'GHOST_SHUFFLE_TWO');
    if (!hasOnlyShuffle) return;
    const eligible = bacardiEligibleIndicesKey
      ? bacardiEligibleIndicesKey.split(',').map(Number)
      : [];
    if (eligible.length < 2) return;
    const aValid = eligible.includes(ghostBottleA);
    const bValid = eligible.includes(ghostBottleB) && ghostBottleB !== ghostBottleA;
    if (!aValid || !bValid) {
      const nextA = aValid ? ghostBottleA : eligible[0];
      const nextB =
        bValid && ghostBottleB !== nextA
          ? ghostBottleB
          : eligible.find((idx) => idx !== nextA) ?? eligible[1];
      setGhostBottleA(nextA);
      setGhostBottleB(nextB);
    }
  }, [finale, bacardiEligibleIndicesKey, ghostBottleA, ghostBottleB]);

  const showdownRevealWinners = useMemo(() => {
    if (!finale || finale.id !== 'showdown' || finale.stage !== 'REVEAL') {
      return {
        ids: new Set<string>(),
        topLabel: '',
        topNames: [] as string[],
        wonByAdvantageTieBreak: false,
      };
    }
    const scored = finale.finalists
      .filter((f) => f.visibleCards.length > 0)
      .map((f) => ({
        finalist: f,
        evalRes: evaluatePokerHand(f.visibleCards),
      }))
      .sort(
        (a, b) =>
          b.evalRes.score - a.evalRes.score ||
          b.finalist.bet - a.finalist.bet ||
          b.finalist.chips - a.finalist.chips ||
          Number(b.finalist.isSummitLeader) - Number(a.finalist.isSummitLeader) ||
          Number(b.finalist.hasSummitMark) - Number(a.finalist.hasSummitMark),
      );
    if (scored.length === 0) {
      return {
        ids: new Set<string>(),
        topLabel: '',
        topNames: [] as string[],
        wonByAdvantageTieBreak: false,
      };
    }
    const top = scored[0];
    const runnerUp = scored[1];
    const wonByAdvantageTieBreak = Boolean(
      runnerUp &&
        runnerUp.evalRes.score === top.evalRes.score &&
        runnerUp.finalist.bet === top.finalist.bet &&
        runnerUp.finalist.chips === top.finalist.chips &&
        (top.finalist.isSummitLeader !== runnerUp.finalist.isSummitLeader ||
          top.finalist.hasSummitMark !== runnerUp.finalist.hasSummitMark),
    );
    const winners = scored.filter(
      (item) =>
        item.evalRes.score === top.evalRes.score &&
        item.finalist.bet === top.finalist.bet &&
        item.finalist.chips === top.finalist.chips &&
        item.finalist.isSummitLeader === top.finalist.isSummitLeader &&
        item.finalist.hasSummitMark === top.finalist.hasSummitMark,
    );
    return {
      ids: new Set(winners.map((w) => w.finalist.playerId)),
      topLabel: top.finalist.handRankLabel ?? top.evalRes.label,
      topNames: winners.map((w) =>
        w.finalist.playerId === meId ? `${w.finalist.name}（你）` : w.finalist.name,
      ),
      wonByAdvantageTieBreak,
    };
  }, [finale, meId]);

  const bacardiRevealWinners = useMemo(() => {
    if (!finale || finale.id !== 'bacardi_guess' || finale.stage !== 'REVEAL') {
      return { ids: new Set<string>(), topNames: [] as string[], topScore: 0 };
    }
    const ranked = [...finale.finalists]
      .filter((f) => typeof f.score === 'number')
      .sort(
        (a, b) =>
          (b.score ?? -999) - (a.score ?? -999) ||
          Number(b.isSummitLeader) - Number(a.isSummitLeader) ||
          Number(b.hasSummitMark) - Number(a.hasSummitMark),
      );
    if (ranked.length === 0) {
      return { ids: new Set<string>(), topNames: [] as string[], topScore: 0 };
    }
    const top = ranked[0];
    const winners = ranked.filter(
      (f) =>
        f.score === top.score &&
        f.isSummitLeader === top.isSummitLeader &&
        f.hasSummitMark === top.hasSummitMark,
    );
    return {
      ids: new Set(winners.map((w) => w.playerId)),
      topNames: winners.map((w) => (w.playerId === meId ? `${w.name}（你）` : w.name)),
      topScore: top.score ?? 0,
    };
  }, [finale, meId]);

  if (!finale) return null;

  const isHost = Boolean(meId && view.players.find((p) => p.id === meId)?.isHost);
  const showResumeAi =
    isHost && view.config.botSpeed === 'paused' && view.players.some((p) => p.isBot && p.isAlive);

  const ghostGraceRemainingMs = ghostGraceEndsAt ? Math.max(0, ghostGraceEndsAt - nowMs) : 0;
  const showGhostGraceBanner = Boolean(ghostGraceEndsAt && ghostGraceRemainingMs > 0);
  const ghostGracePct = Math.max(
    0,
    Math.min(100, (ghostGraceRemainingMs / GHOST_GRACE_WINDOW_MS) * 100),
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-x-hidden bg-black/85 p-2 backdrop-blur-md sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="finale-arena-title"
        className="wood-panel flex max-h-[90dvh] w-full max-w-[calc(100vw-16px)] flex-col overflow-hidden overflow-x-hidden rounded-2xl border-2 border-amber-400 shadow-[0_0_80px_rgba(251,191,36,0.35)] sm:max-w-4xl sm:rounded-3xl"
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 px-3.5 py-3 sm:px-6 sm:pb-3 sm:pt-5">
          <div className="min-w-0">
            <div className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-black text-amber-300 sm:px-3 sm:text-xs">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">🏔️ 飞跃创界山 · 终局跨界大乱斗</span>
            </div>
            <h2 id="finale-arena-title" className="mt-1 text-lg font-black text-amber-100 sm:text-2xl">
              {finale.title}
            </h2>
            <p className="text-[11px] text-stone-300 sm:text-xs">{finale.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showResumeAi && (
              <button
                type="button"
                aria-label="恢复 AI 自动行动"
                onClick={() => sendAction({ type: 'SET_BOT_SPEED', speed: 'normal' })}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-amber-300 px-3 py-1.5 text-xs font-black text-stone-950 shadow hover:bg-amber-200 sm:min-h-0"
              >
                <Play className="h-3 w-3 fill-current" aria-hidden="true" /> 恢复 AI 行动
              </button>
            )}
            {finale.isFinalist && (
              <span className="rounded-xl bg-emerald-500/25 px-2.5 py-1 text-[11px] font-black text-emerald-300 ring-1 ring-emerald-400/50 sm:px-3 sm:py-1.5 sm:text-xs">
                ⚔️ 你是决赛圈选手
              </span>
            )}
            {finale.isGhost && (
              <span className="rounded-xl bg-purple-500/30 px-2.5 py-1 text-[11px] font-black text-purple-200 ring-1 ring-purple-400/50 sm:px-3 sm:py-1.5 sm:text-xs">
                👻 你是场外捣乱幽灵
              </span>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden break-words px-3.5 pb-4 pt-2 sm:px-6 sm:pb-6 sm:pt-2">

        {/* Subtle Human-Ghost Reaction Grace Window Banner */}
        {showGhostGraceBanner && (
          <div
            role="status"
            className="mt-3 rounded-xl border border-purple-400/50 bg-purple-950/50 px-3.5 py-2 text-xs text-purple-100"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold">
                <Ghost className="h-3.5 w-3.5 text-purple-300" aria-hidden="true" />
                {finale.isGhost
                  ? '幽灵反应保护窗开启中：AI 已自动降速等待，抓紧在下方打出你的场外捣乱卡！'
                  : '场外幽灵捣乱保护窗开启中：正在为人类幽灵预留出卡反应时间……'}
              </span>
              <span className="font-mono text-[11px] font-black text-purple-200">
                剩 {(ghostGraceRemainingMs / 1000).toFixed(1)}s
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
              <div
                className="h-full rounded-full bg-gradient-to-r from-purple-400 to-fuchsia-400 transition-[width] duration-75 ease-linear"
                style={{ width: `${ghostGracePct}%` }}
              />
            </div>
          </div>
        )}

        {/* Ghost Interference Broadcast Banner */}
        {finale.ghostBanner && (
          <div className="mt-3 rounded-xl border border-fuchsia-400/60 bg-fuchsia-950/60 px-3.5 py-2 text-xs font-bold text-fuchsia-200">
            {finale.ghostBanner}
          </div>
        )}

        {/* ==================== 1. SHOWDOWN (极速创界梭哈) ==================== */}
        {finale.id === 'showdown' && (() => {
          const waitingLockNames = finale.finalists
            .filter((f) => !f.locked)
            .map((f) => (f.playerId === meId ? '你' : f.name));
          const isThreeFinalists = finale.finalists.length === 3;
          const myShowdownSlot = finale.finalists.find((f) => f.playerId === meId) ?? null;
          const myRankLabel = myShowdownSlot?.handRankLabel ?? '';
          const peekableOpponents = finale.finalists.filter(
            (opp) => opp.playerId !== meId && opp.visibleCards.length < opp.handCount,
          );
          const myCanPeekAny = Boolean(
            myShowdownSlot &&
              finale.stage === 'BET_AND_SWAP' &&
              !myShowdownSlot.locked &&
              myShowdownSlot.chips >= myShowdownSlot.peekCost &&
              myShowdownSlot.peeksUsed < myShowdownSlot.maxPeeks &&
              peekableOpponents.length > 0,
          );

          const revealRemainingMs = showdownRevealEndsAt
            ? Math.max(0, showdownRevealEndsAt - nowMs)
            : 0;
          const revealTotalMs = Math.max(1000, finale.revealDurationMs || DEFAULT_SHOWDOWN_REVEAL_MS);
          const revealProgressPct = showdownRevealEndsAt
            ? Math.max(0, Math.min(100, (revealRemainingMs / revealTotalMs) * 100))
            : 0;

          return (
          <div className="mt-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/40 px-4 py-2.5 text-xs">
              <span className="font-bold text-amber-300">
                💰 当前底池：{finale.pot} 筹码
              </span>
              <span className="font-black text-cyan-300">
                {finale.stage === 'REVEAL'
                  ? '🔥 全员亮牌比大小！'
                  : waitingLockNames.length > 0
                    ? `不限时 · 等待锁牌：${waitingLockNames.join('、')}（全员锁牌后自动摊牌）`
                    : '全员已锁牌，即将摊牌！'}
              </span>
            </div>

            {/* Hand-Rank Cheat Sheet Bar (Toggleable, Expanded by Default) */}
            <div className="rounded-xl border border-amber-400/30 bg-black/45 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-amber-200">
                  <HelpCircle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  牌型大小速查（从大到小 · 同牌型依次比已押筹码 → 剩余筹码 → 登顶先手 → 登顶印记）
                </span>
                <button
                  type="button"
                  aria-expanded={showRankGuide}
                  aria-label={showRankGuide ? '收起梭哈牌型大小速查条' : '展开梭哈牌型大小速查条'}
                  onClick={() => setShowRankGuide((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/30 bg-stone-900/70 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-stone-800"
                >
                  {showRankGuide ? (
                    <>
                      收起 <ChevronUp className="h-3 w-3" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      展开 <ChevronDown className="h-3 w-3" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
              {showRankGuide && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px]">
                  {SHOWDOWN_HAND_RANKS.map((rank, idx) => {
                    const isMine = Boolean(myRankLabel && rank.match(myRankLabel));
                    return (
                      <span key={rank.name} className="inline-flex items-center gap-1">
                        <span
                          title={rank.hint}
                          className={`rounded-md border px-1.5 py-0.5 font-bold transition ${
                            isMine
                              ? 'border-emerald-300 bg-emerald-500/30 text-emerald-100 shadow-[0_0_10px_rgba(52,211,153,0.45)]'
                              : idx <= 2
                                ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                                : 'border-stone-700 bg-stone-900/75 text-stone-300'
                          }`}
                        >
                          {rank.name}
                        </span>
                        {idx < SHOWDOWN_HAND_RANKS.length - 1 && (
                          <span className="font-black text-stone-500" aria-hidden="true">
                            &gt;
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* REVEAL Stage Winner Banner & Real Countdown Progress Bar */}
            {finale.stage === 'REVEAL' && (
              <div className="rounded-2xl border-2 border-yellow-300/80 bg-gradient-to-r from-amber-500/25 via-yellow-400/20 to-emerald-500/25 p-3.5 shadow-[0_0_28px_rgba(250,204,21,0.3)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-black text-yellow-100">
                    <Trophy className="h-5 w-5 animate-bounce text-yellow-300" aria-hidden="true" />
                    <span>
                      {showdownRevealWinners.topNames.length > 0
                        ? `🏆 亮牌决胜：${showdownRevealWinners.topNames.join(' / ')} 凭借「${showdownRevealWinners.topLabel}」横扫底池 ${finale.pot} 筹码${showdownRevealWinners.wonByAdvantageTieBreak ? '（同牌型凭登顶先手/印记决胜！）' : '！'}`
                        : '🔥 全员亮牌比大小，正在揭晓最终冠军！'}
                    </span>
                  </div>
                  <span className="rounded-full bg-black/45 px-2.5 py-0.5 font-mono text-xs font-black text-amber-200">
                    {showdownRevealEndsAt
                      ? `终局结算倒计时 ${(revealRemainingMs / 1000).toFixed(1)}s`
                      : '即将进入终局结算…'}
                  </span>
                </div>
                {showdownRevealEndsAt && (
                  <div
                    role="progressbar"
                    aria-label="摊牌结算倒计时"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(revealProgressPct)}
                    className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-black/55 ring-1 ring-amber-300/35"
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 transition-[width] duration-75 ease-linear"
                      style={{ width: `${revealProgressPct}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            <div
              className={`grid gap-3 ${
                isThreeFinalists ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 md:grid-cols-2'
              }`}
            >
              {finale.finalists.map((f) => {
                const isMe = f.playerId === meId;
                const isOperating = finale.stage === 'BET_AND_SWAP' && !f.locked;
                const isDone = finale.stage === 'BET_AND_SWAP' && f.locked;
                const isRevealWinner =
                  finale.stage === 'REVEAL' && showdownRevealWinners.ids.has(f.playerId);
                const isRevealLoser =
                  finale.stage === 'REVEAL' &&
                  showdownRevealWinners.ids.size > 0 &&
                  !isRevealWinner;
                const hiddenCount = Math.max(0, f.handCount - f.visibleCards.length);
                const fAvatarUrl = view.players.find((p) => p.id === f.playerId)?.avatarUrl;
                const canPeekThisOpponent = !isMe && myCanPeekAny && hiddenCount > 0;
                return (
                  <div
                    key={f.playerId}
                    className={`relative min-w-0 rounded-2xl border-2 transition ${
                      isThreeFinalists ? 'p-3.5' : 'p-3.5 sm:p-4'
                    } ${
                      isRevealWinner
                        ? 'scale-[1.01] border-yellow-300 bg-gradient-to-b from-amber-500/30 via-yellow-500/15 to-amber-950/50 shadow-[0_0_32px_rgba(250,204,21,0.45)] ring-2 ring-yellow-300/80'
                        : isOperating
                          ? isMe
                            ? 'seat-operating-me border-yellow-200 bg-amber-900/45'
                            : 'seat-operating-other border-amber-300 bg-amber-950/40'
                          : isMe
                            ? 'border-amber-400/60 bg-amber-950/25'
                            : 'border-amber-500/20 bg-black/35'
                    } ${isDone ? 'opacity-75' : ''} ${isRevealLoser ? 'opacity-65' : ''}`}
                  >
                    {isRevealWinner && (
                      <div className="mb-2 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-yellow-300 to-amber-400 px-2.5 py-0.5 text-[11px] font-black text-stone-950 shadow">
                        <Trophy className="h-3 w-3" aria-hidden="true" /> 🏆 决胜胜者
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5 font-black text-amber-50">
                        {fAvatarUrl ? (
                          <img
                            src={fAvatarUrl}
                            alt=""
                            className="h-6 w-6 rounded-full border border-amber-300/70 object-cover"
                          />
                        ) : (
                          <span
                            className="inline-block h-3 w-3 rounded-full"
                            style={{ backgroundColor: f.colorHex }}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{f.name}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-amber-300">
                        <span>筹码 {f.chips}</span>
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                          已押 {f.bet}
                        </span>
                        {isOperating && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ${
                              isMe ? 'bg-yellow-300 text-stone-950' : 'bg-amber-400 text-stone-950'
                            }`}
                          >
                            <span className="operator-ping inline-block h-1.5 w-1.5 rounded-full bg-stone-950" aria-hidden="true" />
                            <Zap className="h-2.5 w-2.5 fill-current" aria-hidden="true" /> {isMe ? '待你操作' : '操作中'}
                          </span>
                        )}
                        {f.locked && finale.stage !== 'REVEAL' && (
                          <span className="text-emerald-400">🔒已锁牌</span>
                        )}
                      </div>
                    </div>

                    {/* Stacked Advantage & Gold-Conversion Badges */}
                    {(f.isSummitLeader || f.hasSummitMark || f.goldBonusChips > 0) && (
                      <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-black">
                        {f.isSummitLeader && (
                          <span className="rounded-full border border-amber-300/60 bg-amber-500/25 px-2 py-0.5 text-amber-200">
                            👑 登顶先手
                          </span>
                        )}
                        {f.hasSummitMark && (
                          <span className="rounded-full border border-emerald-300/60 bg-emerald-500/25 px-2 py-0.5 text-emerald-200">
                            🏅 登顶印记
                          </span>
                        )}
                        {f.goldBonusChips > 0 && (
                          <span className="rounded-full border border-yellow-300/60 bg-yellow-500/20 px-2 py-0.5 text-yellow-200">
                            💰 元宝+{f.goldBonusChips}筹码
                          </span>
                        )}
                      </div>
                    )}

                    <div className={`mt-3 flex flex-wrap ${isThreeFinalists ? 'gap-1' : 'gap-1.5'}`}>
                      {f.visibleCards.map((c) => {
                        const redSuit = c.suit === 'heart' || c.suit === 'diamond';
                        const canSwap =
                          isMe && finale.stage === 'BET_AND_SWAP' && !f.locked && f.swapsLeft > 0;
                        const isPrivatelyPeeked = !isMe && finale.stage !== 'REVEAL' && !c.revealed;
                        return (
                          <button
                            key={c.uid}
                            type="button"
                            disabled={!canSwap}
                            aria-label={canSwap ? `暗换底牌 ${c.label}` : `底牌 ${c.label}`}
                            onClick={() =>
                              sendAction({
                                type: 'FINALE_ACTION',
                                action: 'SHOWDOWN_SWAP',
                                cardUid: c.uid,
                              })
                            }
                            title={
                              canSwap
                                ? '点击暗换这张底牌'
                                : isPrivatelyPeeked
                                  ? '你通过【鹰眼窥牌】暗中看到的底牌（仅你可见）'
                                  : undefined
                            }
                            className={`flex flex-col items-center justify-center rounded-lg border-2 bg-slate-100 font-black shadow transition ${
                              isThreeFinalists ? 'h-15 w-11' : 'h-16 w-12'
                            } ${
                              redSuit ? 'text-red-600' : 'text-slate-900'
                            } ${
                              isRevealWinner
                                ? 'border-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.5)]'
                                : isPrivatelyPeeked
                                  ? 'border-cyan-400 ring-1 ring-cyan-300'
                                  : canSwap
                                    ? 'cursor-pointer border-amber-400 hover:-translate-y-1.5'
                                    : 'border-slate-300'
                            }`}
                          >
                            <span className="text-sm">{c.label}</span>
                            {canSwap && <span className="text-[8px] text-amber-600">可换</span>}
                            {isPrivatelyPeeked && <span className="text-[8px] text-cyan-700">已窥</span>}
                          </button>
                        );
                      })}
                      {Array.from({ length: hiddenCount }).map((_, idx) => (
                        <div
                          key={idx}
                          aria-label="未公开暗牌"
                          className={`flex items-center justify-center rounded-lg border border-indigo-400/50 bg-indigo-950 text-lg text-indigo-300 ${
                            isThreeFinalists ? 'h-15 w-11' : 'h-16 w-12'
                          }`}
                        >
                          🂠
                        </div>
                      ))}
                    </div>

                    {f.handRankLabel && (
                      <div
                        className={`mt-2 text-xs font-black ${
                          isRevealWinner ? 'text-yellow-200' : 'text-amber-300'
                        }`}
                      >
                        当前牌型：{f.handRankLabel}
                      </div>
                    )}

                    {/* Direct 1-click SHOWDOWN_PEEK button on opponent card */}
                    {canPeekThisOpponent && myShowdownSlot && (
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-[10px] text-stone-400">
                          尚有 {hiddenCount} 张暗牌未窥探
                        </span>
                        <button
                          type="button"
                          aria-label={`花费 ${myShowdownSlot.peekCost} 筹码偷看 ${f.name} 的 1 张暗牌`}
                          onClick={() => {
                            setShowShowdownPeekPicker(false);
                            sendAction({
                              type: 'FINALE_ACTION',
                              action: 'SHOWDOWN_PEEK',
                              targetPlayerId: f.playerId,
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/70 bg-cyan-500/20 px-2.5 py-1 text-[11px] font-black text-cyan-200 transition hover:bg-cyan-500/35"
                        >
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          鹰眼窥牌 (-{myShowdownSlot.peekCost}筹码)
                        </button>
                      </div>
                    )}

                    {isMe && finale.stage === 'BET_AND_SWAP' && !f.locked && (() => {
                      const canRaise = f.chips >= f.raiseCost && f.raisesUsed < f.maxRaises;
                      const canPeek =
                        f.chips >= f.peekCost &&
                        f.peeksUsed < f.maxPeeks &&
                        peekableOpponents.length > 0;
                      return (
                      <div className="mt-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] text-stone-300">
                            点扑克暗换（剩 {f.swapsLeft} 次）
                          </span>
                          <div className="flex w-full flex-wrap gap-1.5 sm:ml-auto sm:w-auto">
                            <button
                              type="button"
                              disabled={!canRaise}
                              aria-label={`加注 ${f.raiseCost} 筹码并获得额外 1 次换牌机会`}
                              onClick={() =>
                                sendAction({ type: 'FINALE_ACTION', action: 'SHOWDOWN_RAISE' })
                              }
                              title={`投入 ${f.raiseCost} 筹码进入底池，立刻额外获得 +1 次暗换底牌机会，且同牌型平手时下注更高者胜（已用 ${f.raisesUsed}/${f.maxRaises} 次）`}
                              className="btn-tactile btn-tactile-amber flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:flex-none"
                            >
                              <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              {f.raisesUsed >= f.maxRaises
                                ? '加注已满'
                                : f.chips < f.raiseCost
                                  ? `筹码不足(${f.raiseCost})`
                                  : `加注+${f.raiseCost}(+1换)`}
                            </button>

                            <button
                              type="button"
                              disabled={!canPeek}
                              aria-expanded={showShowdownPeekPicker}
                              aria-label={`花费 ${f.peekCost} 筹码发动鹰眼窥牌（已用 ${f.peeksUsed}/${f.maxPeeks} 次）`}
                              onClick={() => {
                                if (peekableOpponents.length === 1) {
                                  sendAction({
                                    type: 'FINALE_ACTION',
                                    action: 'SHOWDOWN_PEEK',
                                    targetPlayerId: peekableOpponents[0].playerId,
                                  });
                                } else {
                                  setShowShowdownPeekPicker((v) => !v);
                                }
                              }}
                              title={`花费 ${f.peekCost} 筹码暗中偷看任意对手 1 张暗牌（仅你可见，已用 ${f.peeksUsed}/${f.maxPeeks} 次）`}
                              className="btn-tactile btn-tactile-cyan flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:flex-none"
                            >
                              <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              {f.peeksUsed >= f.maxPeeks
                                ? `窥牌已满(${f.peeksUsed}/${f.maxPeeks})`
                                : peekableOpponents.length === 0
                                  ? '无可窥暗牌'
                                  : f.chips < f.peekCost
                                    ? `窥牌(${f.peekCost}筹)`
                                    : `窥牌-${f.peekCost}(${f.peeksUsed}/${f.maxPeeks})`}
                            </button>

                            <button
                              type="button"
                              aria-label="锁定当前底牌等待摊牌"
                              onClick={() => {
                                setShowShowdownPeekPicker(false);
                                sendAction({ type: 'FINALE_ACTION', action: 'SHOWDOWN_LOCK' });
                              }}
                              className="btn-tactile btn-tactile-emerald flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-black sm:min-h-0 sm:flex-none"
                            >
                              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> 锁定摊牌
                            </button>
                          </div>
                        </div>

                        {showShowdownPeekPicker && canPeek && peekableOpponents.length > 1 && (
                          <div
                            role="group"
                            aria-label="选择鹰眼窥牌的对手"
                            className="rounded-xl border border-cyan-400/50 bg-cyan-950/55 p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-cyan-200">
                              <span>🔍 选择要偷看 1 张暗牌的对手（-{f.peekCost} 筹码）：</span>
                              <button
                                type="button"
                                aria-label="关闭对手选择"
                                onClick={() => setShowShowdownPeekPicker(false)}
                                className="text-cyan-300 hover:text-white"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {peekableOpponents.map((opp) => (
                                <button
                                  key={opp.playerId}
                                  type="button"
                                  aria-label={`偷看 ${opp.name} 的 1 张暗牌`}
                                  onClick={() => {
                                    setShowShowdownPeekPicker(false);
                                    sendAction({
                                      type: 'FINALE_ACTION',
                                      action: 'SHOWDOWN_PEEK',
                                      targetPlayerId: opp.playerId,
                                    });
                                  }}
                                  className="rounded-lg border border-cyan-300/60 bg-cyan-600/30 px-2.5 py-1 text-[11px] font-black text-cyan-50 hover:bg-cyan-500/45"
                                >
                                  {opp.name}（暗牌 {opp.handCount - opp.visibleCards.length} 张）
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          </div>
          );
        })()}

        {/* ==================== 2. UNO BOMB (UNO 炸弹大逃杀) ==================== */}
        {finale.id === 'uno_bomb' && (() => {
          const activeUno = finale.finalists.find(
            (f) => f.playerId === finale.activeFinalistId && !f.eliminated,
          );
          const isMyTurn = isMyUnoTurn;
          const myHand = unoMySlot?.myHand ?? [];
          const hasAnyPlayableCard =
            isMyTurn &&
            myHand.some((card) =>
              isUnoCardPlayable(card, finale.activeColor, finale.topCard, finale.bombStack),
            );
          const mustDraw = isMyTurn && !hasAnyPlayableCard;
          const activeColorStyle = UNO_COLOR_PILL[finale.activeColor];
          const canGoldDefuse = Boolean(isMyTurn && unoMySlot && unoMySlot.defuseCharges > 0);

          return (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/30 bg-black/45 p-4">
              <div className="flex items-center gap-4">
                <div
                  aria-label={`当前顶牌 ${finale.topCard.label}`}
                  className={`flex h-24 w-[70px] flex-col items-center justify-center rounded-xl border-2 px-1 font-black shadow-xl ${UNO_COLOR_BG[finale.topCard.color]}`}
                >
                  {renderUnoCardFace(finale.topCard)}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-300">
                    <span>当前要求颜色：</span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-black ${activeColorStyle.pill}`}
                    >
                      <span
                        className={`inline-block h-2.5 w-2.5 rounded-full ${activeColorStyle.swatch}`}
                        aria-hidden="true"
                      />
                      {UNO_COLOR_ZH[finale.activeColor]}
                    </span>
                    <span className="text-stone-500" aria-hidden="true">·</span>
                    <span>{finale.direction === 1 ? '↻ 顺时针' : '↺ 逆时针'}</span>
                  </div>
                  <div
                    className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-xs font-black ${
                      isMyTurn
                        ? 'turn-pill-me border-yellow-200 text-stone-950'
                        : 'border-amber-300 bg-amber-500/20 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.4)]'
                    }`}
                  >
                    <span
                      className={`operator-ping inline-block h-2 w-2 rounded-full ${
                        isMyTurn ? 'bg-red-600' : 'bg-yellow-300'
                      }`}
                      aria-hidden="true"
                    />
                    {isMyTurn
                      ? '🔥 轮到你出牌 · 不限时'
                      : `⚡ 当前操作：${activeUno?.name ?? '结算中'} · 不限时`}
                  </div>
                  {finale.bombStack > 0 && (
                    <div className="mt-1.5 inline-flex animate-bounce items-center gap-1 rounded-full bg-red-600 px-3 py-0.5 text-xs font-black text-white">
                      <Bomb className="h-3.5 w-3.5" aria-hidden="true" /> 定时炸弹 +{finale.bombStack} 张！
                    </div>
                  )}
                </div>
              </div>

              {/* Finalist counts + stacked advantages */}
              <div className="flex flex-wrap gap-2">
                {finale.finalists.map((f) => {
                  const isTurn = finale.activeFinalistId === f.playerId && !f.eliminated;
                  const isSelf = f.playerId === meId;
                  return (
                    <div
                      key={f.playerId}
                      className={`relative rounded-xl border-2 px-3 py-2 text-xs transition ${
                        f.eliminated
                          ? 'border-stone-700 bg-stone-900/50 text-stone-500 line-through opacity-60'
                          : isTurn
                            ? isSelf
                              ? 'seat-operating-me scale-[1.04] border-yellow-200 bg-amber-400/35 font-black text-yellow-100'
                              : 'seat-operating-other scale-[1.04] border-amber-300 bg-amber-500/25 font-black text-amber-100'
                            : 'border-stone-700 bg-black/40 text-stone-200 opacity-75'
                      }`}
                    >
                      {isTurn && (
                        <span className="absolute -top-2.5 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-yellow-300 px-1.5 py-[1px] text-[9px] font-black text-stone-950 shadow">
                          <Zap className="h-2.5 w-2.5 fill-current" aria-hidden="true" /> {isSelf ? '你的回合' : '出牌中'}
                        </span>
                      )}
                      <div className="flex items-center gap-1.5">
                        {(() => {
                          const unoAvatar = view.players.find((p) => p.id === f.playerId)?.avatarUrl;
                          return unoAvatar ? (
                            <img src={unoAvatar} alt="" className="h-4 w-4 rounded-full object-cover" />
                          ) : (
                            <span
                              className="inline-block h-2 w-2 rounded-full"
                              style={{ backgroundColor: f.colorHex }}
                              aria-hidden="true"
                            />
                          );
                        })()}
                        <span>{f.name}</span>
                      </div>
                      <div className="text-[11px] text-amber-300">
                        {f.eliminated ? '💀爆仓出局' : `🃏 ${f.handCount}/9 张`}
                      </div>
                      {(f.isSummitLeader || f.hasSummitMark || f.goldHandReduction > 0 || f.defuseCharges > 0) && (
                        <div className="mt-1 flex flex-wrap gap-1 text-[9px] font-black">
                          {f.isSummitLeader && (
                            <span className="rounded bg-amber-500/25 px-1 py-0.5 text-amber-200">
                              👑先手
                            </span>
                          )}
                          {f.hasSummitMark && (
                            <span className="rounded bg-emerald-500/25 px-1 py-0.5 text-emerald-200">
                              🏅印记
                            </span>
                          )}
                          {f.goldHandReduction > 0 && (
                            <span className="rounded bg-yellow-500/25 px-1 py-0.5 text-yellow-200">
                              💰-{f.goldHandReduction}牌
                            </span>
                          )}
                          {f.defuseCharges > 0 && (
                            <span className="rounded bg-cyan-500/25 px-1 py-0.5 text-cyan-200">
                              🛡️拆弹×{f.defuseCharges}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* My UNO Hand if I'm a finalist */}
            {finale.isFinalist && (
              <div className="rounded-2xl border border-amber-400/40 bg-black/35 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="space-y-1">
                    <div className="font-bold text-amber-200">
                      {isMyTurn
                        ? mustDraw
                          ? finale.bombStack > 0
                            ? '💥 手中无 +2/+4 可叠，可点【元宝拆弹】减半或认栽吃炸弹！'
                            : '🃏 当前无合法可出牌，可点【元宝改色】扭转颜色或摸 1 张牌！'
                          : '🔥 轮到你出牌！高亮牌可直接打出（不限时思考）'
                        : `等待 ${activeUno?.name ?? '对手'} 出牌……`}
                    </div>
                    {unoMySlot && (unoMySlot.goldHandReduction > 0 || unoMySlot.defuseCharges > 0 || unoMySlot.isSummitLeader || unoMySlot.hasSummitMark) && (
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-black">
                        {unoMySlot.isSummitLeader && (
                          <span className="rounded-full border border-amber-300/50 bg-amber-500/20 px-2 py-0.5 text-amber-200">
                            👑 登顶先手（起手 -1 牌 + 先手出牌）
                          </span>
                        )}
                        {unoMySlot.hasSummitMark && (
                          <span className="rounded-full border border-emerald-300/50 bg-emerald-500/20 px-2 py-0.5 text-emerald-200">
                            🏅 登顶印记（起手 -1 牌叠加）
                          </span>
                        )}
                        {unoMySlot.goldHandReduction > 0 && (
                          <span className="rounded-full border border-yellow-300/50 bg-yellow-500/20 px-2 py-0.5 text-yellow-200">
                            💰 元宝减牌 -{unoMySlot.goldHandReduction}
                          </span>
                        )}
                        {unoMySlot.defuseCharges > 0 && (
                          <span className="rounded-full border border-cyan-300/50 bg-cyan-500/20 px-2 py-0.5 text-cyan-200">
                            🛡️ 元宝拆弹/改色：剩 {unoMySlot.defuseCharges} 次（不消耗回合）
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    {unoMySlot && unoMySlot.defuseCharges > 0 && (
                      <button
                        type="button"
                        disabled={!canGoldDefuse}
                        aria-label={
                          finale.bombStack > 0
                            ? `发动元宝拆弹，将炸弹从 +${finale.bombStack} 削减至 +${Math.floor(finale.bombStack / 2)}`
                            : '发动元宝改色，选择新的场上颜色'
                        }
                        onClick={() => {
                          setPendingWildCardUid(null);
                          if (finale.bombStack > 0) {
                            setPendingDefuseColorPicker(false);
                            sendAction({ type: 'FINALE_ACTION', action: 'UNO_GOLD_DEFUSE' });
                          } else {
                            setPendingDefuseColorPicker((v) => !v);
                          }
                        }}
                        className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-black transition disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:flex-none ${
                          canGoldDefuse && mustDraw
                            ? 'border-cyan-200 bg-cyan-500 text-stone-950 shadow-[0_0_20px_rgba(34,211,238,0.65)] hover:bg-cyan-400'
                            : 'border-cyan-400/70 bg-cyan-600/30 text-cyan-100 hover:bg-cyan-500/45'
                        }`}
                      >
                        <Shield className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {finale.bombStack > 0
                          ? `元宝拆弹(+${finale.bombStack}→+${Math.floor(finale.bombStack / 2)} · 剩${unoMySlot.defuseCharges})`
                          : `元宝改色(剩${unoMySlot.defuseCharges}次)`}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!isMyTurn}
                      aria-label={
                        finale.bombStack > 0
                          ? `认栽吃 +${finale.bombStack} 张炸弹罚牌`
                          : '摸 1 张 UNO 牌'
                      }
                      onClick={() => {
                        setPendingWildCardUid(null);
                        setPendingDefuseColorPicker(false);
                        sendAction({ type: 'FINALE_ACTION', action: 'UNO_DRAW' });
                      }}
                      className={`min-h-[44px] flex-1 rounded-xl px-3.5 py-1.5 text-xs font-black text-white transition disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:flex-none ${
                        mustDraw
                          ? 'animate-pulse bg-rose-500 ring-2 ring-yellow-200 shadow-[0_0_24px_rgba(244,63,94,0.85)] hover:bg-rose-400'
                          : 'bg-rose-600 hover:bg-rose-500'
                      }`}
                    >
                      {finale.bombStack > 0 ? `认栽吃 +${finale.bombStack} 炸弹` : '摸 1 张牌'}
                    </button>
                  </div>
                </div>

                {/* Inline Gold-Defuse 4-Color Picker (when bombStack === 0) */}
                {isMyTurn && pendingDefuseColorPicker && finale.bombStack === 0 && unoDefuseCharges > 0 && (
                  <div
                    role="group"
                    aria-label="选择元宝改色的目标颜色"
                    className="mb-3 rounded-2xl border-2 border-cyan-300/80 bg-gradient-to-r from-cyan-950/90 via-sky-950/90 to-indigo-950/90 p-3 shadow-[0_0_24px_rgba(34,211,238,0.3)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-cyan-100">
                        🎨 发动【元宝改色】（不消耗回合）：请选择要切换到的新颜色：
                      </span>
                      <button
                        type="button"
                        aria-label="取消元宝改色"
                        onClick={() => setPendingDefuseColorPicker(false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-300/40 bg-black/40 px-2 py-0.5 text-[11px] font-bold text-cyan-200 hover:bg-black/60"
                      >
                        <X className="h-3 w-3" aria-hidden="true" /> 取消
                      </button>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {UNO_COLOR_ORDER.map((c) => {
                        const isSameColor = c === finale.activeColor;
                        return (
                          <button
                            key={c}
                            type="button"
                            disabled={isSameColor}
                            aria-label={
                              isSameColor
                                ? `${UNO_COLOR_ZH[c]}（当前已是该颜色）`
                                : `使用元宝改色将当前颜色切换为${UNO_COLOR_ZH[c]}`
                            }
                            onClick={() => {
                              setPendingDefuseColorPicker(false);
                              sendAction({
                                type: 'FINALE_ACTION',
                                action: 'UNO_GOLD_DEFUSE',
                                chosenColor: c,
                              });
                            }}
                            className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-black shadow-md transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 ${UNO_COLOR_PILL[c].button}`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 rounded-full border border-white/80 ${UNO_COLOR_PILL[c].swatch}`}
                              aria-hidden="true"
                            />
                            <span>
                              {UNO_COLOR_ZH[c]}
                              {isSameColor ? '（当前）' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Inline +4 Wild 4-Color Big Button Selector (triggered on clicking a +4 card) */}
                {isMyTurn && pendingWildCardUid && (
                  <div
                    role="group"
                    aria-label="选择 +4 超级炸弹指定的新颜色"
                    className="mb-3 rounded-2xl border-2 border-fuchsia-300/80 bg-gradient-to-r from-fuchsia-950/90 via-purple-950/90 to-indigo-950/90 p-3 shadow-[0_0_24px_rgba(217,70,239,0.35)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-fuchsia-100">
                        🎨 请为【+4 超级炸弹】指定新的要求颜色：
                      </span>
                      <button
                        type="button"
                        aria-label="取消打出 +4 超级炸弹"
                        onClick={() => setPendingWildCardUid(null)}
                        className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-300/40 bg-black/40 px-2 py-0.5 text-[11px] font-bold text-fuchsia-200 hover:bg-black/60"
                      >
                        <X className="h-3 w-3" aria-hidden="true" /> 取消
                      </button>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {UNO_COLOR_ORDER.map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-label={`选择${UNO_COLOR_ZH[c]}并打出 +4 超级炸弹`}
                          onClick={() => {
                            const cardUid = pendingWildCardUid;
                            setPendingWildCardUid(null);
                            sendAction({
                              type: 'FINALE_ACTION',
                              action: 'UNO_PLAY',
                              cardUid,
                              chosenColor: c,
                            });
                          }}
                          className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-black shadow-md transition active:scale-95 ${UNO_COLOR_PILL[c].button}`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 rounded-full border border-white/80 ${UNO_COLOR_PILL[c].swatch}`}
                            aria-hidden="true"
                          />
                          <span>{UNO_COLOR_ZH[c]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2.5 pt-1">
                  {myHand.map((card: UnoBombCard) => {
                    const playable = isUnoCardPlayable(
                      card,
                      finale.activeColor,
                      finale.topCard,
                      finale.bombStack,
                    );
                    const canClick = isMyTurn && playable;
                    const isSelectedWild = pendingWildCardUid === card.uid;
                    const disabledReason = !isMyTurn
                      ? '尚未轮到你的回合'
                      : finale.bombStack > 0
                        ? `炸弹 +${finale.bombStack} 压顶，仅可叠 +2 或 +4`
                        : `需匹配${UNO_COLOR_ZH[finale.activeColor]}或同点数 ${finale.topCard.label}`;
                    return (
                      <button
                        key={card.uid}
                        type="button"
                        disabled={!canClick}
                        title={
                          canClick
                            ? card.color === 'wild'
                              ? '点击后选择变色并打出 +4 超级炸弹'
                              : `打出 ${card.label}`
                            : disabledReason
                        }
                        aria-label={
                          canClick
                            ? card.color === 'wild'
                              ? '打出 +4 超级炸弹（点击选择变色）'
                              : `打出 ${card.color === 'red' ? '红' : card.color === 'blue' ? '蓝' : card.color === 'green' ? '绿' : '黄'}色 ${card.label}`
                            : `${card.label}（不可出：${disabledReason}）`
                        }
                        aria-pressed={card.color === 'wild' ? isSelectedWild : undefined}
                        onClick={() => {
                          if (!canClick) return;
                          setPendingDefuseColorPicker(false);
                          if (card.color === 'wild') {
                            setPendingWildCardUid((prev) => (prev === card.uid ? null : card.uid));
                            return;
                          }
                          setPendingWildCardUid(null);
                          sendAction({
                            type: 'FINALE_ACTION',
                            action: 'UNO_PLAY',
                            cardUid: card.uid,
                          });
                        }}
                        className={`flex h-24 w-[70px] flex-col items-center justify-center rounded-xl border-2 px-1 font-black shadow-md transition ${UNO_COLOR_BG[card.color]} ${
                          isSelectedWild
                            ? '-translate-y-2.5 scale-105 cursor-pointer ring-2 ring-white shadow-[0_0_24px_rgba(255,255,255,0.75)]'
                            : canClick
                              ? '-translate-y-1 cursor-pointer ring-2 ring-yellow-200/85 shadow-[0_0_18px_rgba(253,224,71,0.5)] hover:-translate-y-2.5 hover:brightness-110'
                              : isMyTurn
                                ? 'cursor-not-allowed opacity-40 saturate-50'
                                : 'cursor-not-allowed opacity-55'
                        }`}
                      >
                        {renderUnoCardFace(card)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          );
        })()}

        {/* ==================== 3. BACARDI GUESS (百加得冰锐盲猜局) ==================== */}
        {finale.id === 'bacardi_guess' && (() => {
          const revealRemainingMs = bacardiRevealEndsAt
            ? Math.max(0, bacardiRevealEndsAt - nowMs)
            : 0;
          const revealTotalMs = Math.max(1000, finale.revealDurationMs || DEFAULT_BACARDI_REVEAL_MS);
          const revealProgressPct = bacardiRevealEndsAt
            ? Math.max(0, Math.min(100, (revealRemainingMs / revealTotalMs) * 100))
            : 0;

          return (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/45 px-4 py-2.5 text-xs">
              <span className="font-black text-cyan-300">
                {finale.stage === 'PEEK_AND_BLUFF'
                  ? `👀 第 1 阶段：秘密偷看酒瓶标签 & 吹牛误导（剩 ${finale.peeksLeftForMe} 次偷看）`
                  : finale.stage === 'CLAIM_BOTTLE'
                    ? '🍾 第 2 阶段：抢下你最看好的百加得冰锐！'
                    : '🥂 开盖干杯！揭晓真酿与特辣芥末毒酒！'}
              </span>
              <span className="font-bold text-amber-300">
                {finale.stage === 'REVEAL'
                  ? bacardiRevealEndsAt
                    ? `🥂 开盖结算 ${(revealRemainingMs / 1000).toFixed(1)}s`
                    : '🥂 开盖中…'
                  : '不限时 · 全员完成后进入下一阶段'}
              </span>
            </div>

            {/* Bacardi REVEAL Winner Banner & Real Countdown Bar */}
            {finale.stage === 'REVEAL' && (
              <div className="rounded-2xl border-2 border-yellow-300/80 bg-gradient-to-r from-amber-500/25 via-yellow-400/20 to-emerald-500/25 p-3.5 shadow-[0_0_24px_rgba(250,204,21,0.3)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-black text-yellow-100">
                    <Trophy className="h-5 w-5 animate-bounce text-yellow-300" aria-hidden="true" />
                    <span>
                      {bacardiRevealWinners.topNames.length > 0
                        ? `🥂 开盖决胜：${bacardiRevealWinners.topNames.join(' / ')} 以 ${bacardiRevealWinners.topScore} 分斩获冠军！`
                        : '🥂 正在开盖揭晓全部百加得冰锐真伪！'}
                    </span>
                  </div>
                  {bacardiRevealEndsAt && (
                    <span className="rounded-full bg-black/45 px-2.5 py-0.5 font-mono text-xs font-black text-amber-200">
                      终局结算倒计时 {(revealRemainingMs / 1000).toFixed(1)}s
                    </span>
                  )}
                </div>
                {bacardiRevealEndsAt && (
                  <div
                    role="progressbar"
                    aria-label="冰锐盲猜开盖倒计时"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(revealProgressPct)}
                    className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-black/55 ring-1 ring-amber-300/35"
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-amber-300 to-emerald-400 transition-[width] duration-75 ease-linear"
                      style={{ width: `${revealProgressPct}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Finalist Progress + Stacked Advantages & Gold Conversion */}
            <div className="space-y-2 rounded-xl border border-cyan-400/25 bg-black/35 px-3 py-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-cyan-200">
                  {finale.stage === 'REVEAL' ? '选手得分：' : '选手进度：'}
                </span>
                {finale.finalists.map((f) => {
                  const isPeek = finale.stage === 'PEEK_AND_BLUFF';
                  const pending = isPeek ? !f.hasFinishedPeek : f.claimedBottleIndex === null;
                  const isSelf = f.playerId === meId;
                  const isRevealWinner =
                    finale.stage === 'REVEAL' && bacardiRevealWinners.ids.has(f.playerId);
                  return (
                    <span
                      key={f.playerId}
                      className={`inline-flex flex-wrap items-center gap-1 rounded-full border px-2.5 py-0.5 font-bold ${
                        isRevealWinner
                          ? 'border-yellow-300 bg-amber-400/30 text-yellow-100 shadow'
                          : finale.stage !== 'REVEAL' && pending
                            ? isSelf
                              ? 'border-yellow-300 bg-amber-400/30 text-yellow-100'
                              : 'border-cyan-300/80 bg-cyan-500/30 text-cyan-100'
                            : 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300/85'
                      }`}
                    >
                      {finale.stage !== 'REVEAL' && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${pending ? 'operator-ping bg-amber-300' : 'bg-emerald-400'}`}
                          aria-hidden="true"
                        />
                      )}
                      <span>{isSelf ? '你' : f.name}</span>
                      {f.isSummitLeader && <span className="text-amber-200">👑先手</span>}
                      {f.hasSummitMark && <span className="text-emerald-200">🏅印记</span>}
                      {f.goldBonusPeeks > 0 && (
                        <span className="text-yellow-200">💰+{f.goldBonusPeeks}偷看</span>
                      )}
                      {f.sealCharges > 0 && finale.stage !== 'REVEAL' && (
                        <span className="text-cyan-200">🛡️封条×{f.sealCharges}</span>
                      )}
                      <span>
                        ·{' '}
                        {finale.stage === 'REVEAL'
                          ? `${f.score ?? 0}分${isRevealWinner ? ' 🏆' : ''}`
                          : isPeek
                            ? pending
                              ? '⏳ 偷看中'
                              : '✓ 已偷看'
                            : pending
                              ? '⏳ 抢瓶中'
                              : '✓ 已抢瓶'}
                      </span>
                    </span>
                  );
                })}
              </div>

              {finale.isFinalist && finale.stage !== 'REVEAL' && (finale.goldBonusPeeksForMe > 0 || finale.sealChargesForMe > 0) && (
                <div className="flex flex-wrap items-center gap-2 border-t border-cyan-500/20 pt-1.5 text-[11px]">
                  <span className="font-bold text-amber-200">💰 你的元宝加成：</span>
                  {finale.goldBonusPeeksForMe > 0 && (
                    <span className="rounded-full border border-yellow-300/50 bg-yellow-500/20 px-2 py-0.5 font-black text-yellow-200">
                      额外偷看 +{finale.goldBonusPeeksForMe} 次
                    </span>
                  )}
                  {finale.sealChargesForMe > 0 && (
                    <span className="rounded-full border border-emerald-300/60 bg-emerald-500/20 px-2 py-0.5 font-black text-emerald-200">
                      🛡️ 防鬼手锁定封条：剩 {finale.sealChargesForMe} 张（点酒瓶下方按钮贴封，免疫幽灵调包！）
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* 5 Bottles Row */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {finale.bottles.map((b) => {
                const alreadyPeeked = Boolean(b.knownLabel);
                const canPeek =
                  finale.isFinalist &&
                  finale.stage === 'PEEK_AND_BLUFF' &&
                  finale.peeksLeftForMe > 0 &&
                  !alreadyPeeked;
                const canClaim =
                  finale.isFinalist &&
                  finale.stage === 'CLAIM_BOTTLE' &&
                  (!b.claimedByPlayerId || b.claimedByPlayerId === meId);
                const canSeal =
                  finale.isFinalist &&
                  finale.stage !== 'REVEAL' &&
                  finale.sealChargesForMe > 0 &&
                  !b.isSealed;
                const isWinningBottle =
                  finale.stage === 'REVEAL' &&
                  Boolean(b.claimedByPlayerId && bacardiRevealWinners.ids.has(b.claimedByPlayerId));
                return (
                  <div
                    key={b.index}
                    className={`flex flex-col justify-between rounded-2xl border-2 p-2.5 text-center transition ${
                      isWinningBottle
                        ? 'border-yellow-300 bg-amber-500/25 shadow-[0_0_24px_rgba(250,204,21,0.45)] ring-2 ring-yellow-300/75'
                        : b.claimedByPlayerId === meId
                          ? 'border-emerald-400 bg-emerald-950/40'
                          : b.isSealed
                            ? 'border-amber-300/80 bg-amber-950/35'
                            : b.intelInvalidated
                              ? 'border-fuchsia-400/75 bg-fuchsia-950/35'
                              : canPeek || canClaim
                                ? 'border-amber-400/60 bg-black/40 hover:-translate-y-1 hover:border-amber-300'
                                : 'border-stone-700 bg-black/35'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!canPeek && !canClaim}
                      aria-label={`${b.index + 1}号瓶 ${b.colorName}${b.isSealed ? '，已贴防鬼手封条' : ''}${canPeek ? '，点击偷看标签' : canClaim ? '，点击抢下这瓶酒' : ''}`}
                      onClick={() => {
                        if (canPeek) {
                          sendAction({ type: 'FINALE_ACTION', action: 'BACARDI_PEEK', bottleIndex: b.index });
                        } else if (canClaim) {
                          sendAction({ type: 'FINALE_ACTION', action: 'BACARDI_CLAIM', bottleIndex: b.index });
                        }
                      }}
                      className={`flex flex-1 flex-col items-center p-1 text-center ${
                        canPeek || canClaim ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <Wine className="h-10 w-10" style={{ color: b.colorHex }} aria-hidden="true" />
                      <div className="mt-1.5 text-xs font-black text-amber-50">
                        {b.index + 1}号 · {b.colorName}
                      </div>
                      {b.isSealed && (
                        <div className="mt-1 inline-flex items-center gap-0.5 rounded-full border border-amber-300/70 bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-black text-amber-100">
                          <Shield className="h-2.5 w-2.5" aria-hidden="true" />
                          防鬼封条{b.sealedByName ? `·${b.sealedByName}` : ''}
                        </div>
                      )}
                      {b.knownLabel ? (
                        <div className="mt-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black text-amber-200">
                          {b.knownLabel} ({b.knownPoints}分)
                        </div>
                      ) : b.intelInvalidated ? (
                        <div className="mt-1 rounded bg-fuchsia-500/25 px-1.5 py-0.5 text-[10px] font-black text-fuchsia-200">
                          ❓ 已被幽灵调包（情报失效）
                        </div>
                      ) : (
                        <div className="mt-1 text-[10px] text-stone-400">❓ 未偷看</div>
                      )}
                      {b.claimedByName && (
                        <div className="mt-1.5 rounded-full bg-cyan-500/25 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                          {isWinningBottle ? '🏆 ' : ''}已锁定：{b.claimedByName}
                        </div>
                      )}
                      {canPeek && <span className="mt-1 text-[10px] font-bold text-amber-300">点击偷看</span>}
                      {finale.isFinalist && finale.stage === 'PEEK_AND_BLUFF' && alreadyPeeked && (
                        <span className="mt-1 text-[10px] text-emerald-300">✓ 已偷看</span>
                      )}
                      {canClaim && <span className="mt-1 text-[10px] font-bold text-emerald-300">点击抢瓶!</span>}
                    </button>

                    {canSeal && (
                      <button
                        type="button"
                        aria-label={`为 ${b.index + 1} 号瓶 ${b.colorName} 贴上防鬼手锁定封条`}
                        onClick={() =>
                          sendAction({
                            type: 'FINALE_ACTION',
                            action: 'BACARDI_SEAL_BOTTLE',
                            bottleIndex: b.index,
                          })
                        }
                        className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-emerald-400/70 bg-emerald-600/30 px-2 py-1 text-[10px] font-black text-emerald-100 transition hover:bg-emerald-500/45"
                      >
                        <Shield className="h-3 w-3" aria-hidden="true" /> 贴防鬼手封条
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Finalist Bluff Bubbles */}
            {finale.finalists.some((f) => f.bluffNote) && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-950/30 p-2.5">
                <div className="mb-1.5 text-[11px] font-black text-amber-200">💬 心理战放话区（真假难辨！）</div>
                <div className="flex flex-wrap gap-2">
                  {finale.finalists
                    .filter((f) => f.bluffNote)
                    .map((f) => (
                      <div
                        key={f.playerId}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/35 bg-black/45 px-2.5 py-1 text-[11px] text-amber-50"
                      >
                        <span
                          className="inline-block h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: f.colorHex }}
                          aria-hidden="true"
                        />
                        <strong className="text-amber-300">{f.playerId === meId ? '你' : f.name}：</strong>
                        <span>「{f.bluffNote}」</span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Bluff controls + Finalist notes */}
            {finale.isFinalist && finale.stage !== 'REVEAL' && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  aria-label="输入吹牛放话内容"
                  value={bluffInput}
                  onChange={(e) => setBluffInput(e.target.value)}
                  maxLength={40}
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-amber-500/30 bg-black/45 px-3 py-2 text-xs text-amber-50 sm:min-h-0"
                />
                <button
                  type="button"
                  aria-label="发送心理战放话"
                  onClick={() =>
                    sendAction({
                      type: 'FINALE_ACTION',
                      action: 'BACARDI_BLUFF',
                      bluffText: bluffInput,
                    })
                  }
                  className="min-h-[44px] shrink-0 rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-stone-950 hover:bg-amber-400 sm:min-h-0"
                >
                  放话忽悠全场
                </button>
              </div>
            )}

            {finale.ghostHints.length > 0 && (
              <div className="rounded-xl border border-purple-500/30 bg-purple-950/35 p-2.5 text-[11px] text-purple-200">
                {finale.ghostHints.map((h, i) => (
                  <div key={i}>👻 {h}</div>
                ))}
              </div>
            )}
          </div>
          );
        })()}

        {/* ==================== GHOST INTERFERENCE PANEL ==================== */}
        {finale.isGhost && (() => {
          const showdownUnlocked =
            finale.id === 'showdown' ? finale.finalists.filter((f) => !f.locked) : [];
          const effectiveShowdownGhostTarget =
            finale.id === 'showdown'
              ? showdownUnlocked.find((f) => f.playerId === ghostTargetId) ?? showdownUnlocked[0] ?? null
              : null;

          const bacardiShuffleEligible =
            finale.id === 'bacardi_guess'
              ? finale.bottles.filter((b) => !b.claimedByPlayerId && !b.isSealed)
              : [];
          const bacardiHasOnlyShuffle =
            finale.id === 'bacardi_guess' &&
            finale.myGhostCards.length > 0 &&
            finale.myGhostCards.every((gc) => gc.kind === 'GHOST_SHUFFLE_TWO');

          return (
          <div className="mt-5 rounded-2xl border-2 border-purple-400/60 bg-purple-950/45 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-purple-200">
                <Ghost className="h-4 w-4 text-purple-300" aria-hidden="true" /> 场外捣乱幽灵席位（拒绝挂机，搞乱决赛！）
              </h3>
              <span className="text-xs text-purple-300">剩余高光捣乱卡：{finale.myGhostCards.length} 张</span>
            </div>

            {finale.myGhostCards.length === 0 ? (
              <p className="mt-2 text-xs text-purple-200/70">你的捣乱卡已全部打出，坐等好戏收场！</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {finale.id === 'showdown' && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-purple-100">
                    <label htmlFor="ghost-showdown-target">选择要坑害的未锁牌选手：</label>
                    <select
                      id="ghost-showdown-target"
                      value={effectiveShowdownGhostTarget?.playerId ?? ''}
                      disabled={showdownUnlocked.length === 0}
                      onChange={(e) => setGhostTargetId(e.target.value)}
                      className="min-h-[44px] max-w-full min-w-0 rounded-lg border border-purple-400/40 bg-black/50 px-2.5 py-1 text-xs disabled:opacity-50 sm:min-h-0"
                    >
                      {finale.finalists.map((f) => (
                        <option key={f.playerId} value={f.playerId} disabled={f.locked}>
                          {f.name}
                          {f.locked ? '（🔒已锁牌，免疫幽灵）' : ''}
                        </option>
                      ))}
                    </select>
                    {showdownUnlocked.length === 0 && (
                      <span className="text-[11px] font-bold text-amber-300">
                        全部决赛选手均已锁牌，幽灵无法再掀牌或调包！
                      </span>
                    )}
                  </div>
                )}

                {finale.id === 'uno_bomb' && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-purple-100">
                    <span>选择【强制变色】目标颜色：</span>
                    {UNO_COLOR_ORDER.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`强制变色为${UNO_COLOR_ZH[c]}`}
                        aria-pressed={ghostUnoColor === c}
                        onClick={() => setGhostUnoColor(c)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border-2 px-2.5 py-1 text-xs font-black transition ${
                          ghostUnoColor === c
                            ? 'scale-105 border-white shadow-md'
                            : 'border-white/20 opacity-70 hover:opacity-100'
                        } ${UNO_COLOR_BG[c]}`}
                      >
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-full ${UNO_COLOR_PILL[c].swatch}`}
                          aria-hidden="true"
                        />
                        <span>{UNO_COLOR_ZH[c]}</span>
                      </button>
                    ))}
                  </div>
                )}

                {finale.id === 'bacardi_guess' && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-purple-100">
                    <label htmlFor="ghost-bottle-a">操作酒瓶 A：</label>
                    <select
                      id="ghost-bottle-a"
                      value={ghostBottleA}
                      onChange={(e) => setGhostBottleA(Number(e.target.value))}
                      className="min-h-[44px] max-w-full min-w-0 rounded-lg border border-purple-400/40 bg-black/50 px-2 py-1 text-xs sm:min-h-0"
                    >
                      {finale.bottles.map((b) => {
                        const blocked = Boolean(b.claimedByPlayerId || b.isSealed);
                        return (
                          <option key={b.index} value={b.index} disabled={bacardiHasOnlyShuffle && blocked}>
                            {b.index + 1} 号瓶·{b.colorName}
                            {b.claimedByName ? '（已锁定）' : ''}
                            {b.isSealed ? '（🛡️已贴封条）' : ''}
                          </option>
                        );
                      })}
                    </select>
                    <label htmlFor="ghost-bottle-b">调包酒瓶 B：</label>
                    <select
                      id="ghost-bottle-b"
                      value={ghostBottleB}
                      onChange={(e) => setGhostBottleB(Number(e.target.value))}
                      className="min-h-[44px] max-w-full min-w-0 rounded-lg border border-purple-400/40 bg-black/50 px-2 py-1 text-xs sm:min-h-0"
                    >
                      {finale.bottles.map((b) => {
                        const blocked = Boolean(b.claimedByPlayerId || b.isSealed);
                        return (
                          <option key={b.index} value={b.index} disabled={bacardiHasOnlyShuffle && blocked}>
                            {b.index + 1} 号瓶·{b.colorName}
                            {b.claimedByName ? '（已锁定）' : ''}
                            {b.isSealed ? '（🛡️已贴封条）' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  {finale.myGhostCards.map((gc) => {
                    let disabledReason: string | null = null;

                    if (finale.id === 'showdown') {
                      if (finale.stage === 'REVEAL') {
                        disabledReason = '已进入摊牌阶段，无法再干扰';
                      } else if (!effectiveShowdownGhostTarget) {
                        disabledReason = '所有决赛选手均已锁牌，免疫幽灵掀牌/调包';
                      } else if (
                        gc.kind === 'GHOST_REVEAL' &&
                        effectiveShowdownGhostTarget.visibleCards.length >=
                          effectiveShowdownGhostTarget.handCount
                      ) {
                        disabledReason = `${effectiveShowdownGhostTarget.name} 的底牌已全部亮出，请换一名未锁牌目标`;
                      }
                    } else if (finale.id === 'uno_bomb') {
                      if (gc.kind === 'GHOST_ADD_BOMB' && finale.bombStack <= 0) {
                        disabledReason = '当前场上无激活中的定时炸弹（需选手打出 +2/+4 后才可火上浇油）';
                      }
                    } else if (finale.id === 'bacardi_guess') {
                      if (finale.stage === 'REVEAL') {
                        disabledReason = '已开盖揭晓，无法再干扰';
                      } else if (gc.kind === 'GHOST_SHUFFLE_TWO') {
                        const bottleA = finale.bottles[ghostBottleA];
                        const bottleB = finale.bottles[ghostBottleB];
                        if (bacardiShuffleEligible.length < 2) {
                          disabledReason = '未锁定且未贴封条的酒瓶不足 2 瓶，无法发动鬼手调包';
                        } else if (ghostBottleA === ghostBottleB) {
                          disabledReason = '请为酒瓶 A 与 B 选择两瓶不同的酒瓶';
                        } else if (
                          bottleA?.claimedByPlayerId ||
                          bottleA?.isSealed ||
                          bottleB?.claimedByPlayerId ||
                          bottleB?.isSealed
                        ) {
                          disabledReason = '已锁定或贴有【防鬼手锁定封条】的酒瓶不可调包，请改选其他酒瓶';
                        }
                      }
                    }

                    const isDisabled = Boolean(disabledReason);

                    return (
                      <button
                        key={gc.uid}
                        type="button"
                        disabled={isDisabled}
                        title={disabledReason ?? gc.description}
                        aria-label={`发动幽灵捣乱卡 ${gc.name}${disabledReason ? `（不可用：${disabledReason}）` : ''}`}
                        onClick={() =>
                          sendAction({
                            type: 'GHOST_INTERFERE',
                            ghostCardUid: gc.uid,
                            targetPlayerId:
                              finale.id === 'showdown'
                                ? effectiveShowdownGhostTarget?.playerId
                                : ghostTargetId || finale.finalistIds[0],
                            chosenColor: finale.id === 'uno_bomb' ? ghostUnoColor : undefined,
                            bottleIndex: ghostBottleA,
                            secondBottleIndex: ghostBottleB,
                          })
                        }
                        className="flex min-h-[44px] flex-col items-start rounded-xl border border-fuchsia-400/60 bg-fuchsia-900/40 p-3 text-left transition hover:bg-fuchsia-800/55 disabled:cursor-not-allowed disabled:border-stone-700 disabled:bg-stone-900/50 disabled:opacity-50"
                      >
                        <span className="flex items-center gap-1 text-xs font-black text-fuchsia-100">
                          <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {gc.name}
                        </span>
                        <span className="mt-1 text-[11px] text-purple-200/85">{gc.description}</span>
                        {disabledReason && (
                          <span className="mt-1.5 rounded-lg bg-black/45 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                            ⏳ {disabledReason}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          );
        })()}
        </div>
      </div>
    </div>
  );
}
