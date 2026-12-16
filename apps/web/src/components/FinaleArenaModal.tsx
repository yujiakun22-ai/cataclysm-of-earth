import { useEffect, useState } from 'react';
import { Bomb, Coins, Ghost, Lock, RefreshCw, Sparkles, Wine } from 'lucide-react';
import type {
  ClientGameView,
  UnoBombCard,
  UnoBombColor,
} from '@cataclysm/shared';
import { useGameStore } from '../stores/gameStore';

interface FinaleArenaModalProps {
  view: ClientGameView;
}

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

export function FinaleArenaModal({ view }: FinaleArenaModalProps) {
  const { sendAction } = useGameStore();
  const [now, setNow] = useState(() => Date.now());
  const [wildColor, setWildColor] = useState<UnoBombColor>('red');
  const [ghostTargetId, setGhostTargetId] = useState('');
  const [ghostBottleA, setGhostBottleA] = useState(0);
  const [ghostBottleB, setGhostBottleB] = useState(2);
  const [bluffInput, setBluffInput] = useState('我刚偷看了，1 号瓶绝对是蓝莓真酿！');

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  if (view.phase !== 'FINALE_MINIGAME' || !view.finale) return null;

  const finale = view.finale;
  const meId = view.me?.playerId ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-3 backdrop-blur-md sm:p-6">
      <div className="wood-panel w-full max-w-4xl rounded-3xl border-2 border-amber-400 p-5 shadow-[0_0_80px_rgba(251,191,36,0.35)] sm:p-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 pb-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-0.5 text-xs font-black text-amber-300">
              <Sparkles className="h-3.5 w-3.5" /> 🏔️ 飞跃创界山 · 终局跨界大乱斗
            </div>
            <h2 className="mt-1 text-2xl font-black text-amber-100">{finale.title}</h2>
            <p className="text-xs text-stone-300">{finale.subtitle}</p>
          </div>

          <div className="flex items-center gap-2">
            {finale.isFinalist && (
              <span className="rounded-xl bg-emerald-500/25 px-3 py-1.5 text-xs font-black text-emerald-300 ring-1 ring-emerald-400/50">
                ⚔️ 你是决赛圈选手
              </span>
            )}
            {finale.isGhost && (
              <span className="rounded-xl bg-purple-500/30 px-3 py-1.5 text-xs font-black text-purple-200 ring-1 ring-purple-400/50">
                👻 你是场外捣乱幽灵
              </span>
            )}
          </div>
        </div>

        {/* Ghost Interference Broadcast Banner */}
        {finale.ghostBanner && (
          <div className="mt-3 rounded-xl border border-fuchsia-400/60 bg-fuchsia-950/60 px-3.5 py-2 text-xs font-bold text-fuchsia-200">
            {finale.ghostBanner}
          </div>
        )}

        {/* ==================== 1. SHOWDOWN (极速创界梭哈) ==================== */}
        {finale.id === 'showdown' && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between rounded-2xl bg-black/40 px-4 py-2.5 text-xs">
              <span className="font-bold text-amber-300">
                💰 当前底池：{finale.pot} 筹码
              </span>
              <span className="font-black text-cyan-300">
                {finale.stage === 'REVEAL'
                  ? '🔥 全员亮牌比大小！'
                  : `⏳ 换牌与加注倒计时：${Math.max(0, Math.ceil((finale.deadlineMs - now) / 1000))}s`}
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {finale.finalists.map((f) => {
                const isMe = f.playerId === meId;
                const hiddenCount = Math.max(0, f.handCount - f.visibleCards.length);
                return (
                  <div
                    key={f.playerId}
                    className={`rounded-2xl border p-4 ${
                      isMe
                        ? 'border-amber-400 bg-amber-950/35'
                        : 'border-amber-500/20 bg-black/35'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 font-black text-amber-50">
                        <span
                          className="inline-block h-3 w-3 rounded-full"
                          style={{ backgroundColor: f.colorHex }}
                        />
                        {f.name} {f.isSummitLeader && '👑登顶先手'}
                      </div>
                      <div className="flex items-center gap-2 text-amber-300">
                        <span>筹码 {f.chips}</span>
                        {f.locked && <span className="text-emerald-400">🔒已锁牌</span>}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {f.visibleCards.map((c) => {
                        const redSuit = c.suit === 'heart' || c.suit === 'diamond';
                        const canSwap =
                          isMe && finale.stage === 'BET_AND_SWAP' && !f.locked && f.swapsLeft > 0;
                        return (
                          <button
                            key={c.uid}
                            disabled={!canSwap}
                            onClick={() =>
                              sendAction({
                                type: 'FINALE_ACTION',
                                action: 'SHOWDOWN_SWAP',
                                cardUid: c.uid,
                              })
                            }
                            title={canSwap ? '点击暗换这张底牌' : undefined}
                            className={`flex h-16 w-12 flex-col items-center justify-center rounded-lg border-2 bg-slate-100 font-black shadow transition ${
                              redSuit ? 'text-red-600' : 'text-slate-900'
                            } ${canSwap ? 'cursor-pointer border-amber-400 hover:-translate-y-1.5' : 'border-slate-300'}`}
                          >
                            <span className="text-sm">{c.label}</span>
                            {canSwap && <span className="text-[8px] text-amber-600">可换</span>}
                          </button>
                        );
                      })}
                      {Array.from({ length: hiddenCount }).map((_, idx) => (
                        <div
                          key={idx}
                          className="flex h-16 w-12 items-center justify-center rounded-lg border border-indigo-400/50 bg-indigo-950 text-lg text-indigo-300"
                        >
                          🂠
                        </div>
                      ))}
                    </div>

                    {f.handRankLabel && (
                      <div className="mt-2 text-xs font-black text-amber-300">
                        当前牌型：{f.handRankLabel}
                      </div>
                    )}

                    {isMe && finale.stage === 'BET_AND_SWAP' && !f.locked && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <span className="self-center text-[11px] text-stone-300">
                          点击上方扑克可暗换（剩 {f.swapsLeft} 次）
                        </span>
                        <button
                          onClick={() =>
                            sendAction({ type: 'FINALE_ACTION', action: 'SHOWDOWN_RAISE' })
                          }
                          className="ml-auto flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black text-stone-950 hover:bg-amber-400"
                        >
                          <Coins className="h-3.5 w-3.5" /> 加注 +10
                        </button>
                        <button
                          onClick={() =>
                            sendAction({ type: 'FINALE_ACTION', action: 'SHOWDOWN_LOCK' })
                          }
                          className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-stone-950 hover:bg-emerald-400"
                        >
                          <Lock className="h-3.5 w-3.5" /> 锁定摊牌
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== 2. UNO BOMB (UNO 炸弹大逃杀) ==================== */}
        {finale.id === 'uno_bomb' && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/30 bg-black/45 p-4">
              <div className="flex items-center gap-4">
                <div
                  className={`flex h-24 w-16 flex-col items-center justify-center rounded-xl border-2 font-black shadow-xl ${UNO_COLOR_BG[finale.topCard.color]}`}
                >
                  <span className="text-lg">{finale.topCard.label}</span>
                </div>
                <div>
                  <div className="text-xs text-stone-300">
                    当前要求颜色：
                    <strong className="text-amber-300">{UNO_COLOR_ZH[finale.activeColor]}</strong>
                    {' · '}
                    {finale.direction === 1 ? '↻ 顺时针' : '↺ 逆时针'}
                  </div>
                  <div className="mt-1 text-xs text-cyan-300">
                    ⏱️ 出牌限时：{Math.max(0, Math.ceil((finale.turnDeadlineMs - now) / 1000))}s
                  </div>
                  {finale.bombStack > 0 && (
                    <div className="mt-1.5 inline-flex animate-bounce items-center gap-1 rounded-full bg-red-600 px-3 py-0.5 text-xs font-black text-white">
                      <Bomb className="h-3.5 w-3.5" /> 定时炸弹 +{finale.bombStack} 张！
                    </div>
                  )}
                </div>
              </div>

              {/* Finalist counts */}
              <div className="flex flex-wrap gap-2">
                {finale.finalists.map((f) => {
                  const isTurn = finale.activeFinalistId === f.playerId;
                  return (
                    <div
                      key={f.playerId}
                      className={`rounded-xl border px-3 py-2 text-xs ${
                        f.eliminated
                          ? 'border-stone-700 bg-stone-900/50 text-stone-500 line-through'
                          : isTurn
                            ? 'border-amber-400 bg-amber-500/20 font-black text-amber-100 ring-2 ring-amber-400'
                            : 'border-stone-700 bg-black/40 text-stone-200'
                      }`}
                    >
                      <div>{f.name}</div>
                      <div className="text-[11px] text-amber-300">
                        {f.eliminated ? '💀爆仓出局' : `🃏 ${f.handCount}/9 张`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* My UNO Hand if I'm a finalist */}
            {finale.isFinalist && (() => {
              const mySlot = finale.finalists.find((f) => f.playerId === meId);
              const isMyTurn = finale.activeFinalistId === meId && !mySlot?.eliminated;
              return (
                <div className="rounded-2xl border border-amber-400/40 bg-black/35 p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-amber-200">
                      {isMyTurn ? '🔥 轮到你极速出牌！' : '等待对手出牌……'}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-stone-400">+4 变色预设：</span>
                      {(['red', 'blue', 'green', 'yellow'] as UnoBombColor[]).map((c) => (
                        <button
                          key={c}
                          onClick={() => setWildColor(c)}
                          className={`h-5 w-5 rounded-full border-2 ${
                            wildColor === c ? 'scale-125 border-white' : 'border-transparent opacity-65'
                          }`}
                          style={{
                            backgroundColor:
                              c === 'red' ? '#ef4444' : c === 'blue' ? '#3b82f6' : c === 'green' ? '#10b981' : '#facc15',
                          }}
                        />
                      ))}
                      <button
                        disabled={!isMyTurn}
                        onClick={() => sendAction({ type: 'FINALE_ACTION', action: 'UNO_DRAW' })}
                        className="ml-2 rounded-lg bg-rose-600 px-3 py-1 text-xs font-black text-white hover:bg-rose-500 disabled:opacity-40"
                      >
                        {finale.bombStack > 0 ? `认栽吃 +${finale.bombStack} 炸弹` : '摸 1 张牌'}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(mySlot?.myHand ?? []).map((card: UnoBombCard) => (
                      <button
                        key={card.uid}
                        disabled={!isMyTurn}
                        onClick={() =>
                          sendAction({
                            type: 'FINALE_ACTION',
                            action: 'UNO_PLAY',
                            cardUid: card.uid,
                            chosenColor: card.color === 'wild' ? wildColor : undefined,
                          })
                        }
                        className={`flex h-24 w-16 flex-col items-center justify-center rounded-xl border-2 font-black shadow-md transition ${UNO_COLOR_BG[card.color]} ${
                          isMyTurn ? 'cursor-pointer hover:-translate-y-2' : 'opacity-65'
                        }`}
                      >
                        <span className="text-base">{card.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ==================== 3. BACARDI GUESS (百加得冰锐盲猜局) ==================== */}
        {finale.id === 'bacardi_guess' && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between rounded-2xl bg-black/45 px-4 py-2.5 text-xs">
              <span className="font-black text-cyan-300">
                {finale.stage === 'PEEK_AND_BLUFF'
                  ? `👀 第 1 阶段：秘密偷看酒瓶标签 & 吹牛误导（剩 ${finale.peeksLeftForMe} 次偷看）`
                  : finale.stage === 'CLAIM_BOTTLE'
                    ? '🍾 第 2 阶段：快抢下你最看好的百加得冰锐！'
                    : '🥂 开盖干杯！揭晓真酿与特辣芥末毒酒！'}
              </span>
              <span className="font-bold text-amber-300">
                ⏳ {Math.max(0, Math.ceil((finale.deadlineMs - now) / 1000))}s
              </span>
            </div>

            {/* 5 Bottles Row */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {finale.bottles.map((b) => {
                const canPeek =
                  finale.isFinalist && finale.stage === 'PEEK_AND_BLUFF' && finale.peeksLeftForMe > 0;
                const canClaim =
                  finale.isFinalist &&
                  finale.stage === 'CLAIM_BOTTLE' &&
                  (!b.claimedByPlayerId || b.claimedByPlayerId === meId);
                return (
                  <button
                    key={b.index}
                    disabled={!canPeek && !canClaim}
                    onClick={() => {
                      if (canPeek) {
                        sendAction({ type: 'FINALE_ACTION', action: 'BACARDI_PEEK', bottleIndex: b.index });
                      } else if (canClaim) {
                        sendAction({ type: 'FINALE_ACTION', action: 'BACARDI_CLAIM', bottleIndex: b.index });
                      }
                    }}
                    className={`flex flex-col items-center rounded-2xl border-2 p-3 text-center transition ${
                      b.claimedByPlayerId === meId
                        ? 'border-emerald-400 bg-emerald-950/40'
                        : canPeek || canClaim
                          ? 'cursor-pointer border-amber-400/60 bg-black/40 hover:-translate-y-1 hover:border-amber-300'
                          : 'border-stone-700 bg-black/35'
                    }`}
                  >
                    <Wine className="h-10 w-10" style={{ color: b.colorHex }} />
                    <div className="mt-1.5 text-xs font-black text-amber-50">
                      {b.index + 1}号 · {b.colorName}
                    </div>
                    {b.knownLabel ? (
                      <div className="mt-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black text-amber-200">
                        {b.knownLabel} ({b.knownPoints}分)
                      </div>
                    ) : (
                      <div className="mt-1 text-[10px] text-stone-400">❓ 未偷看</div>
                    )}
                    {b.claimedByName && (
                      <div className="mt-1.5 rounded-full bg-cyan-500/25 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                        已锁定：{b.claimedByName}
                      </div>
                    )}
                    {canPeek && <span className="mt-1 text-[10px] text-amber-300">点击偷看</span>}
                    {canClaim && <span className="mt-1 text-[10px] text-emerald-300">点击抢瓶!</span>}
                  </button>
                );
              })}
            </div>

            {/* Bluff controls + Finalist notes */}
            {finale.isFinalist && finale.stage !== 'REVEAL' && (
              <div className="flex gap-2">
                <input
                  value={bluffInput}
                  onChange={(e) => setBluffInput(e.target.value)}
                  maxLength={40}
                  className="flex-1 rounded-xl border border-amber-500/30 bg-black/45 px-3 py-2 text-xs text-amber-50"
                />
                <button
                  onClick={() =>
                    sendAction({
                      type: 'FINALE_ACTION',
                      action: 'BACARDI_BLUFF',
                      bluffText: bluffInput,
                    })
                  }
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-stone-950 hover:bg-amber-400"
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
        )}

        {/* ==================== GHOST INTERFERENCE PANEL ==================== */}
        {finale.isGhost && (
          <div className="mt-5 rounded-2xl border-2 border-purple-400/60 bg-purple-950/45 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-purple-200">
                <Ghost className="h-4 w-4 text-purple-300" /> 场外捣乱幽灵席位（拒绝挂机，搞乱决赛！）
              </h3>
              <span className="text-xs text-purple-300">剩余捣乱卡：{finale.myGhostCards.length} 张</span>
            </div>

            {finale.myGhostCards.length === 0 ? (
              <p className="mt-2 text-xs text-purple-200/70">你的捣乱卡已全部打出，坐等好戏收场！</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {finale.id === 'showdown' && (
                  <div className="flex items-center gap-2 text-xs text-purple-100">
                    <span>选择要坑害的决赛选手：</span>
                    <select
                      value={ghostTargetId || finale.finalistIds[0] || ''}
                      onChange={(e) => setGhostTargetId(e.target.value)}
                      className="rounded-lg border border-purple-400/40 bg-black/50 px-2.5 py-1 text-xs"
                    >
                      {finale.finalists.map((f) => (
                        <option key={f.playerId} value={f.playerId}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {finale.id === 'bacardi_guess' && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-purple-100">
                    <span>操作酒瓶 A：</span>
                    <select
                      value={ghostBottleA}
                      onChange={(e) => setGhostBottleA(Number(e.target.value))}
                      className="rounded-lg border border-purple-400/40 bg-black/50 px-2 py-1 text-xs"
                    >
                      {[0, 1, 2, 3, 4].map((i) => (
                        <option key={i} value={i}>{i + 1} 号瓶</option>
                      ))}
                    </select>
                    <span>调包酒瓶 B：</span>
                    <select
                      value={ghostBottleB}
                      onChange={(e) => setGhostBottleB(Number(e.target.value))}
                      className="rounded-lg border border-purple-400/40 bg-black/50 px-2 py-1 text-xs"
                    >
                      {[0, 1, 2, 3, 4].map((i) => (
                        <option key={i} value={i}>{i + 1} 号瓶</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  {finale.myGhostCards.map((gc) => (
                    <button
                      key={gc.uid}
                      onClick={() =>
                        sendAction({
                          type: 'GHOST_INTERFERE',
                          ghostCardUid: gc.uid,
                          targetPlayerId: ghostTargetId || finale.finalistIds[0],
                          chosenColor: wildColor,
                          bottleIndex: ghostBottleA,
                          secondBottleIndex: ghostBottleB,
                        })
                      }
                      className="flex flex-col items-start rounded-xl border border-fuchsia-400/60 bg-fuchsia-900/40 p-3 text-left transition hover:bg-fuchsia-800/55"
                    >
                      <span className="flex items-center gap-1 text-xs font-black text-fuchsia-100">
                        <RefreshCw className="h-3.5 w-3.5" /> {gc.name}
                      </span>
                      <span className="mt-1 text-[11px] text-purple-200/85">{gc.description}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
