import { useState } from 'react';
import { Coins, FastForward, Flame, Lightbulb, ShieldCheck, Sparkles } from 'lucide-react';
import {
  HIDDEN_ATTACK_POOL,
  type BribeDemand,
  type ClientGameView,
  type HiddenAttackId,
} from '@cataclysm/shared';
import { useGameStore } from '../stores/gameStore';

const TIPS_KEY = 'cataclysm_seen_tips_v1';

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
  const [bidAmount, setBidAmount] = useState(2);
  const [demand, setDemand] = useState<BribeDemand>('PEEK_NEXT_PHASE');
  const [mazeTargetId, setMazeTargetId] = useState('');
  const [pickedPacts, setPickedPacts] = useState<HiddenAttackId[]>([]);
  const [tipDismissed, setTipDismissed] = useState(() => hasSeenChamberTip());

  if (view.phase !== 'BRIBE_AND_PACT_WINDOW') return null;

  const me = view.me;
  const myPublic = view.players.find((p) => p.id === me?.playerId);
  const alivePlayers = view.players.filter((p) => p.isAlive);
  const aliveOthers = alivePlayers.filter((p) => p.id !== me?.playerId);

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
            />
            {isSelf ? '你' : p.name} · {pending ? '⏳ 决策中' : '✓ 已就绪'}
          </span>
        );
      })}
    </div>
  );

  if (!me || !myPublic || !myPublic.isAlive) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
        <div className="wood-panel w-full max-w-md rounded-3xl p-6 text-center">
          <div className="text-lg font-black text-amber-200">⛩️ 暗拍贿赂 & 神鬼契约窗口 · 不限时</div>
          <p className="mt-2 text-xs text-stone-300">存活玩家正在背地里贿赂 AI 展博或签订神鬼契约，全员就绪后自动进入下轮……</p>
          <div className="text-left">{renderStatusRow()}</div>
        </div>
      </div>
    );
  }

  const effectiveBidCost =
    me.roleId === 'thief' ? Math.max(1, Math.floor(bidAmount * 0.7)) : bidAmount;
  const canAffordBid = myPublic.gold >= effectiveBidCost && !me.myCurrentBribe;

  const togglePactChoice = (id: HiddenAttackId) => {
    setPickedPacts((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm">
      <div className="wood-panel my-auto w-full max-w-3xl rounded-3xl border-2 border-amber-400/50 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 pb-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-0.5 text-xs font-black text-amber-300">
              <Sparkles className="h-3.5 w-3.5" /> 轮间密室 · 不限时（全员就绪后推进）
            </span>
            <h2 className="mt-1 text-xl font-black text-amber-100">
              暗拍贿赂 AI 展博 & 神鬼契约祭坛
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-black/45 px-3 py-1.5 text-xs font-bold text-amber-300">
              💰 当前元宝：{myPublic.gold}
            </span>
            <button
              onClick={() => sendAction({ type: 'SKIP_WINDOW' })}
              disabled={myPublic.hasSkippedWindow}
              className="flex items-center gap-1 rounded-xl border border-stone-500 bg-stone-800 px-3 py-1.5 text-xs font-bold text-stone-100 hover:bg-stone-700 disabled:opacity-45"
            >
              <FastForward className="h-3.5 w-3.5" />
              {myPublic.hasSkippedWindow ? '已就绪，等待他人…' : '跳过 / 完成进下轮'}
            </button>
          </div>
        </div>

        {renderStatusRow()}

        {!tipDismissed && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/45 px-3 py-2 text-[11px] text-emerald-100">
            <span className="flex items-center gap-1.5">
              <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <strong>萌新锦囊：</strong>顺风领跑千万别签右边的【神鬼契约】（签了不能直登终点），不想花钱直接点右上角【跳过】即可！
            </span>
            <button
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

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* LEFT: Secret Bribe Auction */}
          <div className="rounded-2xl border border-amber-500/25 bg-black/35 p-4">
            <h3 className="flex items-center gap-1.5 text-sm font-black text-amber-200">
              <Coins className="h-4 w-4 text-amber-400" /> 秘密贿赂 AI 展博上帝
            </h3>
            <p className="mt-1 text-[11px] text-stone-400">
              全场出价最高者独享特权（流拍者返还一半元宝）；{me.roleId === 'thief' ? '✨ 盗贼享 7 折黑市价！' : '绝密竞拍，他人不可见。'}
            </p>

            {me.myCurrentBribe ? (
              <div className="mt-4 rounded-xl border border-emerald-400/40 bg-emerald-950/40 p-3 text-xs text-emerald-200">
                ✅ 你已秘密出价 <strong>{me.myCurrentBribe.amount} 元宝</strong>（诉求：
                {DEMAND_INFO.find((d) => d.id === me.myCurrentBribe?.demand)?.title}），将在全员就绪结算瞬间统一扣款，期间绝不暴露财富变化！
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="space-y-1.5">
                  {DEMAND_INFO.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setDemand(d.id)}
                      className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition ${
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
                    <label className="text-[11px] text-amber-200">指定迷宫砸向：</label>
                    <select
                      value={mazeTargetId || aliveOthers[0].id}
                      onChange={(e) => setMazeTargetId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-amber-500/30 bg-stone-900 px-2.5 py-1.5 text-xs text-amber-50"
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
                  <div className="flex justify-between text-xs text-amber-200">
                    <span>暗拍出价：{bidAmount} 元宝</span>
                    <span className="text-amber-400">实付 {effectiveBidCost} 元宝</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={bidAmount}
                    onChange={(e) => setBidAmount(Number(e.target.value))}
                    className="mt-1 w-full accent-amber-400"
                  />
                </div>

                <button
                  disabled={!canAffordBid}
                  onClick={() =>
                    sendAction({
                      type: 'BRIBE_BID',
                      amount: bidAmount,
                      demand,
                      targetPlayerId:
                        demand === 'CONTROL_MAZE' ? mazeTargetId || aliveOthers[0]?.id : undefined,
                    })
                  }
                  className="btn-tactile btn-tactile-amber w-full rounded-xl py-2.5 text-xs font-black disabled:opacity-40"
                >
                  偷偷塞给 AI 展博（-{effectiveBidCost} 元宝）
                </button>
              </div>
            )}
          </div>

          {/* RIGHT: Demon-God Pact Altar */}
          <div className="rounded-2xl border border-purple-500/35 bg-gradient-to-b from-purple-950/45 to-black/50 p-4">
            <h3 className="flex items-center gap-1.5 text-sm font-black text-purple-200">
              <Flame className="h-4 w-4 text-purple-400" /> 神鬼契约祭坛（12 隐藏攻击）
            </h3>
            <p className="mt-1 text-[11px] text-purple-200/75">
              代价：失去直登 60 格优先权；收益：获得 <strong>1 次致死免死庇护</strong> + 从 4 张神鬼隐藏攻击中任选 2 张暗牌！
            </p>

            {myPublic.hasPact ? (
              <div className="mt-4 rounded-xl border border-purple-400/40 bg-purple-900/30 p-3 text-xs text-purple-100">
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="h-4 w-4 text-purple-300" /> 你已签下神鬼契约！
                </div>
                <p className="mt-1 text-[11px] text-purple-200/80">
                  剩余隐藏暗牌：{me.hiddenAttacks.length} 张；免死庇护：
                  {myPublic.hasPactRevive ? '生效中' : '已消耗'}。
                </p>
              </div>
            ) : me.pendingPactChoices ? (
              <div className="mt-3 space-y-2">
                <div className="text-[11px] font-bold text-amber-300">
                  请从以下 4 张传说隐藏攻击中挑选 2 张（已选 {pickedPacts.length}/2）：
                </div>
                <div className="grid gap-1.5">
                  {me.pendingPactChoices.map((id) => {
                    const def = HIDDEN_ATTACK_POOL[id];
                    const selected = pickedPacts.includes(id);
                    return (
                      <button
                        key={id}
                        onClick={() => togglePactChoice(id)}
                        className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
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
                  disabled={pickedPacts.length !== 2}
                  onClick={() => sendAction({ type: 'SIGN_PACT_PICK', chosenAttacks: pickedPacts })}
                  className="btn-tactile btn-tactile-rose mt-2 w-full rounded-xl py-2.5 text-xs font-black disabled:opacity-40"
                >
                  🩸 滴血签下神鬼契约！
                </button>
              </div>
            ) : (
              <div className="mt-5">
                <button
                  disabled={!me.canSignPact}
                  onClick={() => sendAction({ type: 'OPEN_PACT_ALTAR' })}
                  className="w-full rounded-xl border border-purple-400/60 bg-purple-600/30 py-3 text-xs font-black text-purple-100 transition hover:bg-purple-600/45 disabled:opacity-40"
                >
                  {me.canSignPact
                    ? '⛩️ 开启神鬼祭坛（抽取 4 选 2 隐藏攻击）'
                    : '未解锁（踩过祭坛 / 血量 ≤3 / 第 3 轮起解锁）'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
