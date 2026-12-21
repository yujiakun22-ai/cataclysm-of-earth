import { useState } from 'react';
import { Bomb, Coins, Ghost, Lock, Play, RefreshCw, Sparkles, Wine, Zap } from 'lucide-react';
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
  const [wildColor, setWildColor] = useState<UnoBombColor>('red');
  const [ghostUnoColor, setGhostUnoColor] = useState<UnoBombColor>('blue');
  const [ghostTargetId, setGhostTargetId] = useState('');
  const [ghostBottleA, setGhostBottleA] = useState(0);
  const [ghostBottleB, setGhostBottleB] = useState(2);
  const [bluffInput, setBluffInput] = useState('我刚偷看了，1 号瓶绝对是蓝莓真酿！');

  if (view.phase !== 'FINALE_MINIGAME' || !view.finale) return null;

  const finale = view.finale;
  const meId = view.me?.playerId ?? null;
  const isHost = Boolean(meId && view.players.find((p) => p.id === meId)?.isHost);
  const showResumeAi = isHost && view.config.botSpeed === 'paused' && view.players.some((p) => p.isBot && p.isAlive);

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

          <div className="flex flex-wrap items-center gap-2">
            {showResumeAi && (
              <button
                onClick={() => sendAction({ type: 'SET_BOT_SPEED', speed: 'normal' })}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-300 px-3 py-1.5 text-xs font-black text-stone-950 shadow hover:bg-amber-200"
              >
                <Play className="h-3 w-3 fill-current" /> 恢复 AI 行动
              </button>
            )}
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
        {finale.id === 'showdown' && (() => {
          const waitingLockNames = finale.finalists
            .filter((f) => !f.locked)
            .map((f) => (f.playerId === meId ? '你' : f.name));
          return (
          <div className="mt-4 space-y-4">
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

            <div className="grid gap-3 md:grid-cols-2">
              {finale.finalists.map((f) => {
                const isMe = f.playerId === meId;
                const isOperating = finale.stage === 'BET_AND_SWAP' && !f.locked;
                const isDone = finale.stage === 'BET_AND_SWAP' && f.locked;
                const hiddenCount = Math.max(0, f.handCount - f.visibleCards.length);
                const fAvatarUrl = view.players.find((p) => p.id === f.playerId)?.avatarUrl;
                return (
                  <div
                    key={f.playerId}
                    className={`rounded-2xl border-2 p-4 transition ${
                      isOperating
                        ? isMe
                          ? 'seat-operating-me border-yellow-200 bg-amber-900/45'
                          : 'seat-operating-other border-amber-300 bg-amber-950/40'
                        : isMe
                          ? 'border-amber-400/60 bg-amber-950/25'
                          : 'border-amber-500/20 bg-black/35'
                    } ${isDone ? 'opacity-75' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 font-black text-amber-50">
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
                          />
                        )}
                        {f.name} {f.isSummitLeader && '👑登顶先手'}
                      </div>
                      <div className="flex items-center gap-2 text-amber-300">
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
                            <span className="operator-ping inline-block h-1.5 w-1.5 rounded-full bg-stone-950" />
                            <Zap className="h-2.5 w-2.5 fill-current" /> {isMe ? '待你操作' : '操作中'}
                          </span>
                        )}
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

                    {isMe && finale.stage === 'BET_AND_SWAP' && !f.locked && (() => {
                      const canRaise = f.chips >= f.raiseCost && f.raisesUsed < f.maxRaises;
                      return (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <span className="self-center text-[11px] text-stone-300">
                          点击上方扑克可暗换（剩 {f.swapsLeft} 次）
                        </span>
                        <button
                          disabled={!canRaise}
                          onClick={() =>
                            sendAction({ type: 'FINALE_ACTION', action: 'SHOWDOWN_RAISE' })
                          }
                          title={`投入 ${f.raiseCost} 筹码进入底池，立刻额外获得 +1 次暗换底牌机会，且同牌型平手时下注更高者胜（已用 ${f.raisesUsed}/${f.maxRaises} 次）`}
                          className="btn-tactile btn-tactile-amber ml-auto flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Coins className="h-3.5 w-3.5" />
                          {f.raisesUsed >= f.maxRaises
                            ? '加注已满'
                            : f.chips < f.raiseCost
                              ? `筹码不足(${f.raiseCost})`
                              : `加注 +${f.raiseCost}（+1换牌）`}
                        </button>
                        <button
                          onClick={() =>
                            sendAction({ type: 'FINALE_ACTION', action: 'SHOWDOWN_LOCK' })
                          }
                          className="btn-tactile btn-tactile-emerald flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-black"
                        >
                          <Lock className="h-3.5 w-3.5" /> 锁定摊牌
                        </button>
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
          const isMyUnoTurn = Boolean(activeUno && activeUno.playerId === meId);
          return (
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
                  <div
                    className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-xs font-black ${
                      isMyUnoTurn
                        ? 'turn-pill-me border-yellow-200 text-stone-950'
                        : 'border-amber-300 bg-amber-500/20 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.4)]'
                    }`}
                  >
                    <span
                      className={`operator-ping inline-block h-2 w-2 rounded-full ${
                        isMyUnoTurn ? 'bg-red-600' : 'bg-yellow-300'
                      }`}
                    />
                    {isMyUnoTurn
                      ? '🔥 轮到你出牌 · 不限时'
                      : `⚡ 当前操作：${activeUno?.name ?? '结算中'} · 不限时`}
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
                          <Zap className="h-2.5 w-2.5 fill-current" /> {isSelf ? '你的回合' : '出牌中'}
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
                            />
                          );
                        })()}
                        {f.name}
                      </div>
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
                      {isMyTurn ? '🔥 轮到你出牌！（不限时思考）' : `等待 ${activeUno?.name ?? '对手'} 出牌……`}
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
          );
        })()}

        {/* ==================== 3. BACARDI GUESS (百加得冰锐盲猜局) ==================== */}
        {finale.id === 'bacardi_guess' && (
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
                {finale.stage === 'REVEAL' ? '🥂 开盖中…' : '不限时 · 全员完成后进入下一阶段'}
              </span>
            </div>

            {finale.stage !== 'REVEAL' && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-cyan-400/25 bg-black/35 px-3 py-2 text-[11px]">
                <span className="font-bold text-cyan-200">选手进度：</span>
                {finale.finalists.map((f) => {
                  const isPeek = finale.stage === 'PEEK_AND_BLUFF';
                  const pending = isPeek ? !f.hasFinishedPeek : f.claimedBottleIndex === null;
                  const isSelf = f.playerId === meId;
                  return (
                    <span
                      key={f.playerId}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                        pending
                          ? isSelf
                            ? 'border-yellow-300 bg-amber-400/30 text-yellow-100'
                            : 'border-cyan-300/80 bg-cyan-500/30 text-cyan-100'
                          : 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300/80'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${pending ? 'operator-ping bg-amber-300' : 'bg-emerald-400'}`}
                      />
                      {isSelf ? '你' : f.name} ·{' '}
                      {isPeek
                        ? pending
                          ? '⏳ 偷看中'
                          : '✓ 已偷看'
                        : pending
                          ? '⏳ 抢瓶中'
                          : '✓ 已抢瓶'}
                    </span>
                  );
                })}
              </div>
            )}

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
                        : b.intelInvalidated
                          ? 'border-fuchsia-400/75 bg-fuchsia-950/35'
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
                    ) : b.intelInvalidated ? (
                      <div className="mt-1 rounded bg-fuchsia-500/25 px-1.5 py-0.5 text-[10px] font-black text-fuchsia-200">
                        ❓ 已被幽灵调包（情报失效）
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
                    {finale.isFinalist && finale.stage === 'PEEK_AND_BLUFF' && alreadyPeeked && (
                      <span className="mt-1 text-[10px] text-emerald-300">✓ 已偷看</span>
                    )}
                    {canClaim && <span className="mt-1 text-[10px] text-emerald-300">点击抢瓶!</span>}
                  </button>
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

                {finale.id === 'uno_bomb' && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-purple-100">
                    <span>选择【强制变色】目标颜色：</span>
                    {(['red', 'blue', 'green', 'yellow'] as UnoBombColor[]).map((c) => (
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
                        <span>{UNO_COLOR_ZH[c]}</span>
                      </button>
                    ))}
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
                      {finale.bottles.map((b) => (
                        <option key={b.index} value={b.index}>
                          {b.index + 1} 号瓶·{b.colorName}{b.claimedByName ? '（已锁定）' : ''}
                        </option>
                      ))}
                    </select>
                    <span>调包酒瓶 B：</span>
                    <select
                      value={ghostBottleB}
                      onChange={(e) => setGhostBottleB(Number(e.target.value))}
                      className="rounded-lg border border-purple-400/40 bg-black/50 px-2 py-1 text-xs"
                    >
                      {finale.bottles.map((b) => (
                        <option key={b.index} value={b.index}>
                          {b.index + 1} 号瓶·{b.colorName}{b.claimedByName ? '（已锁定）' : ''}
                        </option>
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
                          chosenColor: finale.id === 'uno_bomb' ? ghostUnoColor : wildColor,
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
