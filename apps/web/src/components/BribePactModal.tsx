import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  FastForward,
  Flame,
  Lightbulb,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  HIDDEN_ATTACK_POOL,
  SUMMIT_TILE_INDEX,
  type BribeDemand,
  type ClientGameView,
  type HiddenAttackId,
} from '@cataclysm/shared';
import { useGameStore } from '../stores/gameStore';

const TIPS_KEY = 'cataclysm_seen_tips_v1';
const BID_OPTIONS = [1, 2, 3, 4, 5] as const;

function getEffectiveBidCost(amount: number, isThief: boolean): number {
  return isThief ? Math.max(1, Math.floor(amount * 0.7)) : amount;
}

function hasSeenChamberTip(): boolean {
  try {
    const raw = localStorage.getItem(TIPS_KEY);
    return raw ? (JSON.parse(raw) as string[]).includes('chamber') : false;
  } catch {
    return false;
  }
}

function dismissChamberTip(): void {
  try {
    const raw = localStorage.getItem(TIPS_KEY);
    const prev = raw ? (JSON.parse(raw) as string[]) : [];
    localStorage.setItem(TIPS_KEY, JSON.stringify([...new Set([...prev, 'chamber'])]));
  } catch {
    // ignore
  }
}

interface BribePactModalProps {
  view: ClientGameView;
}

const DEMAND_INFO: Array<{ id: BribeDemand; title: string; desc: string }> = [
  { id: 'PEEK_NEXT_PHASE', title: '🔮 偷窥天机', desc: '提前预知未来两轮（下轮与下下轮）真实昼夜天象，抢先备盾控节奏' },
  { id: 'CONTROL_MAZE', title: '🧱 操控迷宫', desc: '指定下一张迷宫卡精准砸在某位对手脸上' },
  { id: 'RIG_DRAW', title: '🃏 暗箱发牌', desc: '下回合开始时保底白嫖 1 张高品质锦囊/功能牌' },
];

export function BribePactModal({ view }: BribePactModalProps) {
  const { sendAction } = useGameStore();
  const [bidAmount, setBidAmount] = useState<number>(2);
  const [demand, setDemand] = useState<BribeDemand>('PEEK_NEXT_PHASE');
  const [mazeTargetId, setMazeTargetId] = useState('');
  const [pickedPacts, setPickedPacts] = useState<HiddenAttackId[]>([]);
  const [tipDismissed, setTipDismissed] = useState(() => hasSeenChamberTip());

  const isOpen = view.phase === 'BRIBE_AND_PACT_WINDOW';
  const me = view.me;
  const myPublic = view.players.find((p) => p.id === me?.playerId);
  const myGold = myPublic?.gold ?? 0;
  const isThief = me?.roleId === 'thief';
  const goalSteps = Math.max(1, (view.config.goalTileIndex ?? SUMMIT_TILE_INDEX) + 1);

  useEffect(() => {
    if (!isOpen) return;
    const legalBids = BID_OPTIONS.filter((amt) => getEffectiveBidCost(amt, isThief) <= myGold);
    if (legalBids.length === 0) return;
    setBidAmount((prev) => {
      if (legalBids.includes(prev as (typeof BID_OPTIONS)[number])) return prev;
      return legalBids.includes(2) ? 2 : legalBids[legalBids.length - 1];
    });
  }, [isOpen, myGold, isThief]);

  if (!isOpen) return null;

  const alivePlayers = view.players.filter((p) => p.isAlive);
  const aliveOthers = alivePlayers.filter((p) => p.id !== me?.playerId);
  const effectiveMazeTargetId = aliveOthers.some((p) => p.id === mazeTargetId)
    ? mazeTargetId
    : aliveOthers[0]?.id ?? '';

  const renderStatusRow = () => (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-400/25 bg-black/40 px-3 py-2 text-[11px]">
      <span className="font-bold text-amber-300">当前进度：</span>
      {alivePlayers.map((p) => {
        const pending = !p.hasSkippedWindow;
        const isSelf = p.id === me?.playerId;
        return (
          <span
            key={p.id}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
              pending
                ? isSelf
                  ? 'border-yellow-300 bg-amber-400/30 text-yellow-100'
                  : 'border-purple-300/80 bg-purple-600/35 text-purple-100'
                : 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300/80'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${pending ? 'operator-ping bg-amber-300' : 'bg-emerald-400'}`}
              aria-hidden="true"
            />
            {isSelf ? '你' : p.name} · {pending ? '⏳ 决策中' : '✓ 已就绪'}
          </span>
        );
      })}
    </div>
  );

  if (!me || !myPublic || !myPublic.isAlive) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center overflow-x-hidden bg-black/75 p-2 backdrop-blur-sm sm:p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bribe-pact-spectator-title"
          className="wood-panel max-h-[90dvh] w-full max-w-[calc(100vw-16px)] overflow-y-auto overflow-x-hidden rounded-2xl p-4 text-center sm:max-w-md sm:rounded-3xl sm:p-6"
        >
          <h2 id="bribe-pact-spectator-title" className="text-base font-black text-amber-200 sm:text-lg">
            ⛩️ 暗拍贿赂 & 神鬼契约窗口 · 不限时
          </h2>
          <p className="mt-2 text-xs text-stone-300">存活玩家正在背地里贿赂 AI 展博或签订神鬼契约，全员就绪后自动进入下轮……</p>
          <div className="text-left">{renderStatusRow()}</div>
        </div>
      </div>
    );
  }

  const hasSubmittedBribe = Boolean(me.hasSubmittedBribe || me.myCurrentBribe);
  const hasSubmittedPact = Boolean(me.hasSubmittedPact);
  const hasCompletedAnySection = hasSubmittedBribe || hasSubmittedPact;
  const windowLocked = myPublic.hasSkippedWindow;

  const hasEnoughGoldForAnyBid = myGold > 0;
  const effectiveBidCost = getEffectiveBidCost(bidAmount, isThief);
  const canAffordBid =
    hasEnoughGoldForAnyBid && myGold >= effectiveBidCost && !hasSubmittedBribe && !windowLocked;

  const togglePactChoice = (id: HiddenAttackId) => {
    setPickedPacts((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-x-hidden bg-black/80 p-2 backdrop-blur-sm sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bribe-pact-modal-title"
        className="wood-panel flex max-h-[90dvh] w-full max-w-[calc(100vw-16px)] flex-col overflow-hidden overflow-x-hidden rounded-2xl border-2 border-amber-400/50 sm:max-w-3xl sm:rounded-3xl"
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 px-3.5 py-3 sm:px-6 sm:pb-3 sm:pt-5">
          <div className="min-w-0">
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-black text-amber-300 sm:px-3 sm:text-xs">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">轮间密室 · 暗拍与契约可同时操作</span>
            </span>
            <h2 id="bribe-pact-modal-title" className="mt-1 text-base font-black text-amber-100 sm:text-xl">
              暗拍贿赂 AI 展博 & 神鬼契约祭坛
            </h2>
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <span className="rounded-xl bg-black/45 px-3 py-1.5 text-xs font-bold text-amber-300">
              💰 当前元宝：{myGold}
            </span>
            <button
              type="button"
              aria-label={
                windowLocked
                  ? '已就绪，等待其他玩家完成密室决策'
                  : hasCompletedAnySection
                    ? '完成密室操作并锁定就绪，进入下一轮'
                    : '跳过密室决策并进入下一轮'
              }
              onClick={() => sendAction({ type: 'SKIP_WINDOW' })}
              disabled={windowLocked}
              className={`flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-3.5 py-2 text-xs font-black transition disabled:opacity-45 sm:min-h-0 sm:py-1.5 ${
                !windowLocked && hasCompletedAnySection
                  ? 'btn-tactile btn-tactile-emerald ring-2 ring-emerald-300/70'
                  : 'border border-stone-500 bg-stone-800 text-stone-100 hover:bg-stone-700'
              }`}
            >
              <FastForward className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {windowLocked
                ? '已就绪，等待他人…'
                : hasCompletedAnySection
                  ? '完成密室，进入下轮'
                  : '跳过 / 完成进下轮'}
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden break-words px-3.5 pb-4 pt-1 sm:px-6 sm:pb-6 sm:pt-1">
        {renderStatusRow()}

        {/* Private Dual-Section Progress Strip */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-black/30 px-3 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-stone-300">你的密室操作（仅自己可见）：</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                hasSubmittedBribe
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-stone-700 bg-stone-900/70 text-stone-400'
              }`}
            >
              {hasSubmittedBribe ? '✓ 暗拍已提交' : '○ 暗拍未出价'}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                hasSubmittedPact
                  ? 'border-purple-300/70 bg-purple-500/25 text-purple-100'
                  : myPublic.hasPact
                    ? 'border-purple-500/40 bg-purple-950/50 text-purple-300'
                    : 'border-stone-700 bg-stone-900/70 text-stone-400'
              }`}
            >
              {hasSubmittedPact
                ? '✓ 本轮已签契约'
                : myPublic.hasPact
                  ? '✓ 契约生效中'
                  : '○ 未签契约'}
            </span>
          </div>
          {!windowLocked && hasCompletedAnySection && (
            <span className="font-bold text-emerald-300">
              可继续另一侧操作，全部完成后点右上角【完成密室】！
            </span>
          )}
        </div>

        {!tipDismissed && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/45 px-3 py-2 text-[11px] text-emerald-100">
            <span className="flex items-center gap-1.5">
              <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
              <strong>萌新锦囊：</strong>顺风领跑千万别签右边的【神鬼契约】（签了不能直登终点）；左右两项可同时完成，不想操作直接点右上角【跳过 / 完成】即可！
            </span>
            <button
              type="button"
              aria-label="关闭密室萌新锦囊提示"
              onClick={() => {
                dismissChamberTip();
                setTipDismissed(true);
              }}
              className="shrink-0 text-emerald-300 underline"
            >
              知道了
            </button>
          </div>
        )}

        <div className="mt-4 grid gap-3.5 md:grid-cols-2 md:gap-4">
          {/* LEFT: Secret Bribe Auction */}
          <div className="min-w-0 rounded-2xl border border-amber-500/25 bg-black/35 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-amber-200">
                <Coins className="h-4 w-4 text-amber-400" aria-hidden="true" /> 秘密贿赂 AI 展博上帝
              </h3>
              {hasSubmittedBribe ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-200">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> 已提交暗拍
                </span>
              ) : (
                <span className="rounded-full border border-stone-700 bg-stone-900/70 px-2 py-0.5 text-[10px] font-bold text-stone-400">
                  {windowLocked ? '已锁定' : '可出价'}
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-stone-400">
              全场出价最高者独享特权（同价随机决胜，流拍按实付金额返还一半元宝）；{isThief ? '✨ 盗贼享 7 折黑市价！' : '绝密竞拍，他人不可见。'}
            </p>

            {hasSubmittedBribe ? (
              <div className="mt-4 space-y-2 rounded-xl border border-emerald-400/40 bg-emerald-950/40 p-3 text-xs text-emerald-200">
                <div>
                  ✅ 你已秘密出价 <strong>{me.myCurrentBribe?.amount ?? bidAmount} 元宝</strong>
                  {me.myCurrentBribe
                    ? `（诉求：${DEMAND_INFO.find((d) => d.id === me.myCurrentBribe?.demand)?.title}）`
                    : ''}
                  ，将在全员就绪结算瞬间统一扣款，期间绝不暴露财富变化！
                </div>
                {!windowLocked && (
                  <p className="text-[11px] text-emerald-300/90">
                    {!myPublic.hasPact && !hasSubmittedPact
                      ? '👉 你仍可在右侧祭坛同时签订神鬼契约；若无其他操作，请点击右上角【完成密室，进入下轮】！'
                      : '👉 确认无误后，请点击右上角【完成密室，进入下轮】锁定就绪！'}
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="space-y-1.5" role="group" aria-label="选择暗拍贿赂诉求">
                  {DEMAND_INFO.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={windowLocked}
                      aria-pressed={demand === d.id}
                      onClick={() => setDemand(d.id)}
                      className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition disabled:opacity-45 ${
                        demand === d.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                          : 'border-stone-700 bg-stone-900/70 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      <div className="font-bold">{d.title}</div>
                      <div className="text-[10px] opacity-80">{d.desc}</div>
                    </button>
                  ))}
                </div>

                {demand === 'CONTROL_MAZE' && aliveOthers.length > 0 && (
                  <div>
                    <label htmlFor="bribe-maze-target" className="text-[11px] text-amber-200">
                      指定迷宫砸向：
                    </label>
                    <select
                      id="bribe-maze-target"
                      disabled={windowLocked}
                      value={effectiveMazeTargetId}
                      onChange={(e) => setMazeTargetId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-amber-500/30 bg-stone-900 px-2.5 py-1.5 text-xs text-amber-50 disabled:opacity-45"
                    >
                      {aliveOthers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}（第 {p.position + 1} 格）
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between text-xs text-amber-200">
                    <span>选择暗拍出价：</span>
                    {hasEnoughGoldForAnyBid ? (
                      <span className="font-bold text-amber-400">
                        出价 {bidAmount} · 实付 {effectiveBidCost} 元宝
                      </span>
                    ) : (
                      <span className="font-bold text-rose-300">元宝余额为 0</span>
                    )}
                  </div>

                  {!hasEnoughGoldForAnyBid && (
                    <div
                      role="status"
                      className="mt-2 flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-950/45 px-3 py-2 text-xs font-bold text-rose-200"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                      <span>当前元宝不足，无法参与暗拍</span>
                    </div>
                  )}

                  <div
                    role="group"
                    aria-label="暗拍出价档位（1 到 5 元宝）"
                    className="mt-2 grid grid-cols-5 gap-1 sm:gap-1.5"
                  >
                    {BID_OPTIONS.map((amt) => {
                      const cost = getEffectiveBidCost(amt, isThief);
                      const disabled = windowLocked || !hasEnoughGoldForAnyBid || myGold < cost;
                      const selected = !disabled && bidAmount === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          disabled={disabled}
                          aria-pressed={selected}
                          aria-label={`出价 ${amt} 元宝${isThief && cost < amt ? `（盗贼实付 ${cost} 元宝）` : ''}${disabled ? '，当前不可选' : ''}`}
                          onClick={() => setBidAmount(amt)}
                          className={`flex min-h-[54px] min-w-0 flex-col items-center justify-center rounded-xl border-2 px-0.5 py-2 text-center transition sm:px-1 ${
                            selected
                              ? 'border-yellow-200 bg-gradient-to-b from-amber-400/40 to-amber-600/35 text-yellow-50 shadow-[0_0_16px_rgba(251,191,36,0.4)]'
                              : disabled
                                ? 'cursor-not-allowed border-stone-800 bg-stone-950/60 text-stone-500 opacity-40'
                                : 'border-amber-500/35 bg-stone-900/80 text-amber-100 hover:border-amber-300 hover:bg-amber-500/15'
                          }`}
                        >
                          <span className="text-base font-black leading-none">{amt}</span>
                          <span className="mt-1 text-[9px] font-bold leading-none opacity-85 sm:text-[10px]">
                            {isThief && cost < amt ? `付${cost}元宝` : '元宝'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canAffordBid}
                  aria-label={
                    windowLocked
                      ? '你已锁定完成本轮密室操作'
                      : hasEnoughGoldForAnyBid
                        ? `提交秘密出价 ${bidAmount} 元宝，实付 ${effectiveBidCost} 元宝`
                        : '当前元宝不足，无法参与暗拍'
                  }
                  onClick={() =>
                    sendAction({
                      type: 'BRIBE_BID',
                      amount: bidAmount,
                      demand,
                      targetPlayerId:
                        demand === 'CONTROL_MAZE' ? effectiveMazeTargetId || undefined : undefined,
                    })
                  }
                  className="btn-tactile btn-tactile-amber min-h-[44px] w-full rounded-xl py-2.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {windowLocked
                    ? '已就绪，无法修改出价'
                    : hasEnoughGoldForAnyBid
                      ? `偷偷塞给 AI 展博（-${effectiveBidCost} 元宝）`
                      : '当前元宝不足，无法参与暗拍'}
                </button>
              </div>
            )}
          </div>

          {/* RIGHT: Demon-God Pact Altar */}
          <div className="min-w-0 rounded-2xl border border-purple-500/35 bg-gradient-to-b from-purple-950/45 to-black/50 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-purple-200">
                <Flame className="h-4 w-4 text-purple-400" aria-hidden="true" /> 神鬼契约祭坛（12 隐藏攻击）
              </h3>
              {hasSubmittedPact ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-200">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> 本轮已签约
                </span>
              ) : myPublic.hasPact ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-purple-400/50 bg-purple-600/30 px-2 py-0.5 text-[10px] font-black text-purple-100">
                  ✓ 已签约
                </span>
              ) : (
                <span className="rounded-full border border-stone-700 bg-stone-900/70 px-2 py-0.5 text-[10px] font-bold text-stone-400">
                  {windowLocked ? '已锁定' : '未签约'}
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-purple-200/75">
              代价：失去直登 {goalSteps} 格优先权；收益：获得 <strong>1 次致死免死庇护（锁 1 血 + 护盾）</strong> + 从 4 张神鬼隐藏攻击中任选 2 张暗牌！
            </p>

            {myPublic.hasPact || hasSubmittedPact ? (
              <div className="mt-4 space-y-2 rounded-xl border border-purple-400/40 bg-purple-900/30 p-3 text-xs text-purple-100">
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="h-4 w-4 text-purple-300" aria-hidden="true" />
                  {hasSubmittedPact ? '本轮已签下神鬼契约！' : '你已签下神鬼契约！'}
                </div>
                <p className="text-[11px] text-purple-200/80">
                  剩余隐藏暗牌：{me.hiddenAttacks.length} 张；免死庇护：
                  {myPublic.hasPactRevive ? '生效中（致命伤锁 1 血 + 护盾）' : '已消耗'}。
                </p>
                {hasSubmittedPact && !windowLocked && (
                  <p className="text-[11px] text-emerald-300/90">
                    {!hasSubmittedBribe
                      ? '👉 你仍可在左侧同时参与暗拍贿赂；若无其他操作，请点击右上角【完成密室，进入下轮】！'
                      : '👉 暗拍与契约均已完成，请点击右上角【完成密室，进入下轮】锁定就绪！'}
                  </p>
                )}
              </div>
            ) : me.pendingPactChoices ? (
              <div className="mt-3 space-y-2">
                <div className="text-[11px] font-bold text-amber-300">
                  请从以下 4 张传说隐藏攻击中挑选 2 张（已选 {pickedPacts.length}/2）：
                </div>
                <div className="grid gap-1.5" role="group" aria-label="选择 2 张隐藏攻击暗牌">
                  {me.pendingPactChoices.map((id) => {
                    const def = HIDDEN_ATTACK_POOL[id];
                    const selected = pickedPacts.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={windowLocked}
                        aria-pressed={selected}
                        onClick={() => togglePactChoice(id)}
                        className={`rounded-xl border px-3 py-2 text-left text-xs transition disabled:opacity-45 ${
                          selected
                            ? 'border-purple-300 bg-purple-600/40 text-white ring-1 ring-purple-300'
                            : 'border-purple-500/30 bg-black/40 text-purple-100 hover:border-purple-400'
                        }`}
                      >
                        <div className="font-black">
                          [{def.code}] {def.name} {def.requiresTarget ? '🎯' : '🌐'}
                        </div>
                        <div className="text-[10px] opacity-85">{def.description}</div>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={windowLocked || pickedPacts.length !== 2}
                  aria-label="确认签下神鬼契约并领取所选 2 张隐藏攻击"
                  onClick={() => sendAction({ type: 'SIGN_PACT_PICK', chosenAttacks: pickedPacts })}
                  className="btn-tactile btn-tactile-rose mt-2 min-h-[44px] w-full rounded-xl py-2.5 text-xs font-black disabled:opacity-40"
                >
                  🩸 滴血签下神鬼契约！
                </button>
              </div>
            ) : (
              <div className="mt-5">
                <button
                  type="button"
                  disabled={windowLocked || !me.canSignPact}
                  aria-label="开启神鬼祭坛并抽取 4 选 2 隐藏攻击"
                  onClick={() => sendAction({ type: 'OPEN_PACT_ALTAR' })}
                  className="min-h-[44px] w-full rounded-xl border border-purple-400/60 bg-purple-600/30 py-3 text-xs font-black text-purple-100 transition hover:bg-purple-600/45 disabled:opacity-40"
                >
                  {windowLocked
                    ? '已就绪，无法再开启祭坛'
                    : me.canSignPact
                      ? '⛩️ 开启神鬼祭坛（抽取 4 选 2 隐藏攻击）'
                      : '未解锁（踩过祭坛 / 血量 ≤3 / 第 3 轮起解锁）'}
                </button>
              </div>
            )}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
