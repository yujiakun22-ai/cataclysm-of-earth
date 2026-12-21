import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Coins,
  Eye,
  Lightbulb,
  Moon,
  Play,
  Shield,
  Sparkles,
  Store,
  Trophy,
  Zap,
} from 'lucide-react';
import { ROLE_DEFINITIONS, type ClientGameView, type SoloLessonId } from '@cataclysm/shared';
import { useGameStore } from '../stores/gameStore';
import { buildPawnStyleMap } from '../canvas/pawnStyles';
import { PawnPortraitSvg } from '../canvas/PawnAvatarSvg';
import type { ActiveActionFx } from './cardActionMeta';
import { HealthHearts, RankBadge, rankPlayersByProgress } from './playerIndicators';

const TIPS_KEY = 'cataclysm_seen_tips_v1';
const LESSONS_KEY = 'cataclysm_lessons_done_v1';

function loadSeenTips(): string[] {
  try {
    const raw = localStorage.getItem(TIPS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function markTipSeen(key: string): string[] {
  const next = [...new Set([...loadSeenTips(), key])];
  try {
    localStorage.setItem(TIPS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

function recordLessonCompleted(lesson: SoloLessonId): void {
  try {
    const raw = localStorage.getItem(LESSONS_KEY);
    const prev = raw ? (JSON.parse(raw) as number[]) : [];
    const next = [...new Set([...prev, lesson])];
    localStorage.setItem(LESSONS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

interface InterruptModalsProps {
  view: ClientGameView;
  activeFx?: ActiveActionFx | null;
}

export function InterruptModals({ view, activeFx = null }: InterruptModalsProps) {
  const { sendAction, restartToLobby, startSoloPractice } = useGameStore();
  const [nightTargetId, setNightTargetId] = useState<string>('');
  const [now, setNow] = useState(() => Date.now());
  const [seenTips, setSeenTips] = useState<string[]>(() => loadSeenTips());
  const showcaseActive = Boolean(activeFx && activeFx.expiresAtMs > now);

  useEffect(() => {
    if (!activeFx) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(t);
  }, [activeFx?.beam.id, activeFx?.expiresAtMs]);

  useEffect(() => {
    if (view.phase === 'GAME_OVER' && view.config.tutorialLesson) {
      recordLessonCompleted(view.config.tutorialLesson);
    }
  }, [view.phase, view.config.tutorialLesson]);

  const dismissTip = (key: string) => setSeenTips(markTipSeen(key));

  const me = view.me;
  const myPublic = view.players.find((p) => p.id === me?.playerId);
  const alivePlayers = view.players.filter((p) => p.isAlive);
  const aliveOthers = alivePlayers.filter((p) => p.id !== me?.playerId);
  const styleMap = buildPawnStyleMap(view.players);

  // 1. Defend 二选一 Modal (Discard All vs Truth Disclosure vs 瞒天过海 Fake Truth!)
  if (view.phase === 'INTERRUPT_RESPONSE' && view.activeInterrupt?.kind === 'DEFEND_CHOICE') {
    const intr = view.activeInterrupt;
    const isDefender = me?.playerId === intr.defenderId;
    const defenderPub = view.players.find((p) => p.id === intr.defenderId) ?? null;
    const defenderStyle = defenderPub ? styleMap.get(defenderPub.id) ?? null : null;
    const waitingForImpact = Boolean(
      activeFx &&
        activeFx.beam.fromPlayerId === intr.attackerId &&
        activeFx.beam.toPlayerId === intr.defenderId &&
        now - activeFx.startedAtMs < 820,
    );
    if (waitingForImpact) return null;

    return (
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 backdrop-blur-sm ${
          showcaseActive ? 'bg-black/52 pt-40 sm:pt-36' : 'bg-black/75'
        }`}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="defend-choice-title"
          className="wood-panel w-full max-w-xl rounded-3xl border-2 border-rose-500/60 p-6 shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-300">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" /> 防御二选一 · 不限时
            </span>
            {intr.remainingHits > 1 && (
              <span className="rounded-full bg-amber-500/25 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                🔥 暴击连击：还剩 {intr.remainingHits} 发
              </span>
            )}
          </div>

          <div
            className={`mt-3.5 flex items-center gap-3 rounded-2xl border-2 px-3.5 py-2 ${
              isDefender
                ? 'turn-pill-me border-yellow-200 text-stone-950'
                : 'border-rose-400/75 bg-rose-950/65 text-rose-50 shadow-[0_0_20px_rgba(251,113,133,0.4)]'
            }`}
          >
            {defenderPub && defenderStyle && (
              <span
                className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-amber-100 shadow"
                style={{ backgroundColor: defenderPub.colorHex }}
                aria-hidden="true"
              >
                <PawnPortraitSvg
                  styleId={defenderStyle.id}
                  colorHex={defenderPub.colorHex}
                  avatarUrl={defenderPub.avatarUrl}
                  className="h-[88%] w-[88%]"
                />
                <span className="operator-ping absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-yellow-300" />
              </span>
            )}
            <div className="min-w-0 text-xs font-black sm:text-sm">
              {isDefender
                ? '⚡ 轮到你做出防御抉择！（不限时思考）'
                : `⏳ 当前操作：正在等待【${intr.defenderName}】做出防御抉择（不限时）`}
            </div>
          </div>

          <h2 id="defend-choice-title" className="mt-4 text-xl font-black text-amber-100">
            {intr.attackerName} 使用【{intr.sourceLabel}】攻击了 {intr.defenderName}！
          </h2>
          <p className="mt-1.5 text-xs text-stone-300">
            {intr.truthGoldReward > 0 ? (
              <>
                展博铁律：遭攻击必须在<strong>弃光全部手牌</strong>或<strong>说出真心话（+{intr.truthGoldReward} 元宝，强制暴露 1 条新层级真实情报）</strong>之间二选一！
              </>
            ) : (
              <>
                展博铁律：遭攻击必须在<strong>弃光全部手牌</strong>或<strong>说出真心话（免伤，但你的情报已满层或身份已公开，不再额外给元宝）</strong>之间二选一！
              </>
            )}
          </p>

          {intr.partyTruthQuestion && (
            <div className="mt-3 rounded-xl border border-pink-400/40 bg-pink-950/40 px-3 py-2 text-xs text-pink-200">
              🎉 <strong>聚会整活真心话题：</strong>{intr.partyTruthQuestion}
            </div>
          )}

          {isDefender && !seenTips.includes('defend') && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/40 bg-emerald-950/50 px-3 py-2 text-[11px] text-emerald-100">
              <span className="flex items-center gap-1.5">
                <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <strong>萌新锦囊：</strong>
                {intr.truthGoldReward > 0
                  ? `前期手牌比秘密值钱，优先选右边【说出真心话】免伤还能白拿 +${intr.truthGoldReward} 元宝！`
                  : '当前情报已满层或身份已公开，选右边【说出真心话】仍可无损保牌免伤（但不再额外获得元宝）！'}
              </span>
              <button
                type="button"
                aria-label="关闭防御萌新锦囊提示"
                onClick={() => dismissTip('defend')}
                className="shrink-0 text-emerald-300 underline"
              >
                知道了
              </button>
            </div>
          )}

          {isDefender ? (
            <div className="mt-5 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={!intr.canDiscardAll}
                  aria-label="弃光全部手牌以免疫本次攻击"
                  onClick={() => sendAction({ type: 'DEFEND_CHOICE', choice: 'DISCARD_ALL' })}
                  className="flex flex-col items-start rounded-2xl border border-stone-500/50 bg-stone-900/90 p-4 text-left transition hover:border-amber-400 disabled:opacity-40"
                >
                  <span className="text-sm font-black text-amber-200">🃏 弃光全部手牌</span>
                  <span className="mt-1 text-xs text-stone-400">
                    {intr.canDiscardAll
                      ? `丢弃当前全部 ${me?.hand.length ?? 0} 张手牌，死守所有身份秘密！`
                      : '手牌少于 2 张时无法弃牌免伤，必须说真心话！'}
                  </span>
                </button>

                <button
                  type="button"
                  aria-label={
                    intr.truthGoldReward > 0
                      ? `说出真心话免疫伤害并获得 ${intr.truthGoldReward} 元宝`
                      : '说出真心话免疫伤害（无额外元宝）'
                  }
                  onClick={() => sendAction({ type: 'DEFEND_CHOICE', choice: 'TRUTH' })}
                  className="flex flex-col items-start rounded-2xl border border-amber-400/70 bg-gradient-to-br from-amber-500/25 to-orange-600/25 p-4 text-left transition hover:brightness-115"
                >
                  <span className="text-sm font-black text-amber-200">
                    {intr.truthGoldReward > 0
                      ? `💬 说出真心话（+${intr.truthGoldReward} 元宝）`
                      : '💬 说出真心话（仅免伤 · 无额外元宝）'}
                  </span>
                  <span className="mt-1 text-xs text-amber-100/80">
                    {intr.truthGoldReward > 0
                      ? `免疫伤害并获 +${intr.truthGoldReward} 金元宝，系统会向全场公开你的下一层真实秘密情报！`
                      : '免疫本次伤害并保住手牌；因你的真实情报已满层或身份已公开，本次不再额外奖励元宝。'}
                  </span>
                </button>
              </div>

              {/* Secret 3rd bluff option when holding【瞒天过海】! */}
              {intr.canFakeTruth && (
                <button
                  type="button"
                  aria-label={
                    intr.truthGoldReward > 0
                      ? `发动瞒天过海伪造假真心话并获得 ${intr.truthGoldReward} 元宝`
                      : '发动瞒天过海伪造假真心话（无额外元宝）'
                  }
                  onClick={() => sendAction({ type: 'DEFEND_CHOICE', choice: 'FAKE_TRUTH' })}
                  className="flex w-full items-center justify-between rounded-2xl border-2 border-yellow-400 bg-gradient-to-r from-yellow-500/30 via-amber-500/25 to-orange-500/30 p-3.5 text-left transition hover:brightness-115"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-black text-yellow-200">
                      <Sparkles className="h-4 w-4" aria-hidden="true" />{' '}
                      {intr.truthGoldReward > 0
                        ? `🎭 发动【瞒天过海】：伪造假真心话（+${intr.truthGoldReward} 元宝）`
                        : '🎭 发动【瞒天过海】：伪造假真心话（仅免伤 · 无额外元宝）'}
                    </div>
                    <div className="mt-0.5 text-xs text-yellow-100/85">
                      消耗手牌中的【瞒天过海】，向全场播报一条天衣无缝的虚假情报误导推理！
                    </div>
                  </div>
                </button>
              )}
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3 rounded-xl border border-amber-300/25 bg-black/40 p-4 text-center text-sm text-amber-200">
              <span>
                正在等待 <strong className="text-yellow-200">{intr.defenderName}</strong> 做出灵魂抉择……（
                {view.config.botSpeed === 'paused' && defenderPub?.isBot ? 'AI 已暂停' : '不限时'}）
              </span>
              {myPublic?.isHost && view.config.botSpeed === 'paused' && defenderPub?.isBot && (
                <button
                  type="button"
                  aria-label="恢复 AI 自动行动"
                  onClick={() => sendAction({ type: 'SET_BOT_SPEED', speed: 'normal' })}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-300 px-3 py-1 text-xs font-black text-stone-950 hover:bg-amber-200"
                >
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" /> 恢复 AI 行动
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. WHY QTE Trap Modal (灵魂拷问)
  if (view.phase === 'INTERRUPT_RESPONSE' && view.activeInterrupt?.kind === 'WHY_QTE') {
    const intr = view.activeInterrupt;
    const isTarget = me?.playerId === intr.targetId;
    const targetPub = view.players.find((p) => p.id === intr.targetId) ?? null;
    const targetStyle = targetPub ? styleMap.get(targetPub.id) ?? null : null;
    const waitingForImpact = Boolean(
      activeFx &&
        activeFx.beam.fromPlayerId === intr.attackerId &&
        activeFx.beam.toPlayerId === intr.targetId &&
        now - activeFx.startedAtMs < 560,
    );
    if (waitingForImpact) return null;

    return (
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 backdrop-blur-sm ${
          showcaseActive ? 'bg-black/55 pt-40 sm:pt-36' : 'bg-black/80'
        }`}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="why-qte-title"
          className="wood-panel w-full max-w-lg rounded-3xl border-2 border-red-500 p-6 shadow-[0_0_50px_rgba(239,68,68,0.45)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600/30 px-3 py-1 text-xs font-black text-red-200">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" /> 🚨 灵魂拷问 QTE · 不限时
            </span>
            <span className="text-xs text-red-300">千万别点含“为什么”的选项！</span>
          </div>

          <div
            className={`mt-3.5 flex items-center gap-3 rounded-2xl border-2 px-3.5 py-2 ${
              isTarget
                ? 'turn-pill-me border-yellow-200 text-stone-950'
                : 'border-red-400/75 bg-red-950/65 text-red-50 shadow-[0_0_20px_rgba(248,113,113,0.4)]'
            }`}
          >
            {targetPub && targetStyle && (
              <span
                className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-amber-100 shadow"
                style={{ backgroundColor: targetPub.colorHex }}
                aria-hidden="true"
              >
                <PawnPortraitSvg
                  styleId={targetStyle.id}
                  colorHex={targetPub.colorHex}
                  avatarUrl={targetPub.avatarUrl}
                  className="h-[88%] w-[88%]"
                />
                <span className="operator-ping absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-yellow-300" />
              </span>
            )}
            <div className="min-w-0 text-xs font-black sm:text-sm">
              {isTarget
                ? '⚡ 轮到你作答！（看清选项再点 · 不限时）'
                : `⏳ 当前操作：正在等待【${intr.targetName}】作答（不限时）`}
            </div>
          </div>

          <h2 id="why-qte-title" className="mt-4 text-lg font-bold text-amber-100">{intr.prompt}</h2>

          {isTarget ? (
            <div className="mt-5 space-y-2.5">
              {intr.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => sendAction({ type: 'WHY_QTE_ANSWER', optionId: opt.id })}
                  className="w-full rounded-xl border border-amber-400/35 bg-stone-900/90 px-4 py-3 text-left text-sm font-bold text-amber-50 transition hover:border-amber-300 hover:bg-amber-500/20"
                >
                  {opt.text}
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3 rounded-xl border border-red-400/25 bg-black/40 p-4 text-center text-sm text-rose-200">
              <span>
                {intr.attackerName} 正在逼问 <strong className="text-yellow-200">{intr.targetName}</strong>，坐等红警报响起……（
                {view.config.botSpeed === 'paused' && targetPub?.isBot ? 'AI 已暂停' : '不限时'}）
              </span>
              {myPublic?.isHost && view.config.botSpeed === 'paused' && targetPub?.isBot && (
                <button
                  type="button"
                  aria-label="恢复 AI 自动行动"
                  onClick={() => sendAction({ type: 'SET_BOT_SPEED', speed: 'normal' })}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-300 px-3 py-1 text-xs font-black text-stone-950 hover:bg-amber-200"
                >
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" /> 恢复 AI 行动
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2.5 Optional Rent / Shop Tile Choice Modal (Phase 2 Economy)
  if (
    view.phase === 'DAY_TURN_MAIN' &&
    view.pendingTileChoice &&
    me &&
    view.pendingTileChoice.playerId === me.playerId
  ) {
    const choice = view.pendingTileChoice;
    const myGold = myPublic?.gold ?? 0;
    const canAfford = myGold >= choice.cost;
    const isShop = choice.tileType === 'shop';

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tile-choice-title"
          className="wood-panel w-full max-w-lg rounded-3xl border-2 border-amber-400/70 p-6 shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-black text-amber-200">
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              {isShop ? '营地补给铺 · 可选消费' : '无主关隘地皮 · 可选占领'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-3 py-1 text-xs font-bold text-amber-300">
              <Coins className="h-3.5 w-3.5" aria-hidden="true" /> 当前元宝：{myGold}
            </span>
          </div>

          <h2 id="tile-choice-title" className="mt-4 text-xl font-black text-amber-100">
            第 {choice.stepNumber} 格 · {isShop ? '是否消耗元宝补给？' : '是否买下关隘当房东？'}
          </h2>
          <p className="mt-1.5 text-xs text-stone-300">
            你可以自由决定是否花 <strong>{choice.cost} 元宝</strong>触发落点格效果，或选择跳过保留元宝用于大冒险、指认或终局兑换。
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={!canAfford}
              aria-label={`${choice.buyLabel}，消耗 ${choice.cost} 元宝`}
              onClick={() => sendAction({ type: 'TILE_CHOICE', choice: 'buy' })}
              className="flex flex-col items-start rounded-2xl border-2 border-amber-400/75 bg-gradient-to-br from-amber-500/25 to-orange-600/25 p-4 text-left transition hover:brightness-115 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="flex w-full items-center justify-between gap-2 text-sm font-black text-amber-100">
                <span>{choice.buyLabel}</span>
                <span className="rounded-full bg-amber-400/25 px-2 py-0.5 text-[11px] text-amber-200">
                  -{choice.cost} 元宝
                </span>
              </span>
              <span className="mt-1.5 text-xs leading-relaxed text-amber-100/85">
                {canAfford ? choice.buyDescription : `当前元宝不足 ${choice.cost} 个，无法购买。`}
              </span>
            </button>

            <button
              type="button"
              aria-label={choice.skipLabel}
              onClick={() => sendAction({ type: 'TILE_CHOICE', choice: 'skip' })}
              className="flex flex-col items-start rounded-2xl border border-stone-500/60 bg-stone-900/90 p-4 text-left transition hover:border-amber-300/70 hover:bg-stone-800/90"
            >
              <span className="flex w-full items-center justify-between gap-2 text-sm font-black text-stone-100">
                <span>{choice.skipLabel}</span>
                <span className="rounded-full bg-stone-700/70 px-2 py-0.5 text-[11px] text-stone-300">
                  不花钱
                </span>
              </span>
              <span className="mt-1.5 text-xs leading-relaxed text-stone-400">
                {choice.skipDescription}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Night Action Modal (Enhanced with Elder Thunder Kill / Mage Insight / Ranger Swap!)
  if (view.phase === 'NIGHT_ACTION' && me && me.canActNight) {
    const role = ROLE_DEFINITIONS[me.roleId];
    const needsTarget = ['assassin', 'thief', 'immortal_elder', 'mage', 'demon_ranger'].includes(me.roleId);
    const elderThunderOnCooldown = me.roleId === 'immortal_elder' && me.elderThunderCooldown > 0;
    const rangerSkillOnCooldown = me.roleId === 'demon_ranger' && me.rangerNightSkillCooldown > 0;
    const rankedNight = rankPlayersByProgress(view.players);
    const rawTargetList = me.roleId === 'mage' ? alivePlayers : aliveOthers;
    const targetList = [...rawTargetList].sort(
      (a, b) => (rankedNight.byId.get(a.id)?.orderIndex ?? 0) - (rankedNight.byId.get(b.id)?.orderIndex ?? 0),
    );
    const selected = targetList.some((p) => p.id === nightTargetId)
      ? nightTargetId
      : targetList[0]?.id || '';

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="night-action-title"
          className="w-full max-w-lg rounded-3xl border border-indigo-400/50 bg-slate-950/95 p-6 shadow-[0_0_60px_rgba(79,70,229,0.35)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/25 px-3 py-1 text-xs font-bold text-indigo-200">
              <Moon className="h-3.5 w-3.5" aria-hidden="true" /> 黑桃黑夜 · 暗箱行动（不限时）
            </span>
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-black text-white"
              style={{ backgroundColor: role.badgeColor }}
            >
              你的身份：{role.name}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-indigo-400/25 bg-slate-900/80 px-3 py-2 text-[11px]">
            <span className="font-bold text-indigo-300">行动进度：</span>
            {alivePlayers.map((p) => {
              const pending = !p.hasSubmittedNight;
              const isSelf = p.id === me.playerId;
              return (
                <span
                  key={p.id}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                    pending
                      ? isSelf
                        ? 'border-yellow-300 bg-amber-400/25 text-yellow-200'
                        : 'border-indigo-300/75 bg-indigo-500/30 text-indigo-100'
                      : 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300/80'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${pending ? 'operator-ping bg-amber-300' : 'bg-emerald-400'}`}
                  />
                  {isSelf ? '你' : p.name} · {pending ? '思考中' : '✓已提交'}
                </span>
              );
            })}
          </div>

          <h2 id="night-action-title" className="mt-4 text-xl font-black text-indigo-100">
            夜间专属技能：【{role.nightSkillName}】
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-indigo-200/80">{role.nightSkillDesc}</p>
          <p className="mt-1 text-[11px] text-emerald-300">✨ 完成夜间身份行动，天亮后额外奖励 +2 张混装手牌！</p>

          {elderThunderOnCooldown && (
            <div
              role="status"
              className="mt-3 flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-950/45 px-3 py-2 text-xs font-bold text-amber-200"
            >
              <Clock className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span>
                【天雷诛杀】冷却中（剩余 {me.elderThunderCooldown} 个黑夜），本夜请使用【天眼查验】或选择【蛰伏】。
              </span>
            </div>
          )}

          {rangerSkillOnCooldown && (
            <div
              role="status"
              className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-950/45 px-3 py-2 text-xs font-bold text-emerald-200"
            >
              <Clock className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              <span>
                【侠影潜行】与【疾风换位】共享冷却中（剩余 {me.rangerNightSkillCooldown} 个黑夜），本夜请选择【蛰伏】蓄力！
              </span>
            </div>
          )}

          {!seenTips.includes('night') && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-100">
              <span className="flex items-center gap-1.5">
                <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <strong>萌新锦囊：</strong>不知道选谁时，选格数最靠前的领跑者放技能准没错！
              </span>
              <button
                type="button"
                aria-label="关闭黑夜萌新锦囊提示"
                onClick={() => dismissTip('night')}
                className="shrink-0 text-amber-300 underline"
              >
                知道了
              </button>
            </div>
          )}

          {needsTarget && targetList.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 text-xs font-semibold text-indigo-200">选择技能目标：</div>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="选择夜间技能目标">
                {targetList.map((p) => {
                  const entry = rankedNight.byId.get(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={selected === p.id}
                      onClick={() => setNightTargetId(p.id)}
                      className={`flex flex-col gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                        selected === p.id
                          ? 'border-indigo-400 bg-indigo-500/30 text-white'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <RankBadge
                            rank={entry?.rank ?? null}
                            isAlive={p.isAlive}
                            isLeader={entry?.isLeader ?? false}
                          />
                          <span className="truncate">
                            {p.name} {p.id === me.playerId ? '(自己)' : ''}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] font-black text-amber-300">
                          第 {p.position + 1} 格
                        </span>
                      </div>
                      <HealthHearts hp={p.hp} maxHp={p.maxHp} health={p.health} size="xs" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={rangerSkillOnCooldown}
              aria-label={
                rangerSkillOnCooldown
                  ? `${role.nightSkillName} 冷却中，剩余 ${me.rangerNightSkillCooldown} 个黑夜`
                  : `发动夜间主技能 ${role.nightSkillName}`
              }
              onClick={() =>
                sendAction({
                  type: 'NIGHT_SKILL',
                  skillAction: 'PRIMARY',
                  targetPlayerId: needsTarget ? selected : undefined,
                })
              }
              className="flex-1 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 px-3 py-3 text-xs font-black text-white shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {rangerSkillOnCooldown
                ? `【${role.nightSkillName}】(冷却 ${me.rangerNightSkillCooldown} 夜)`
                : `发动【${role.nightSkillName}】`}
            </button>

            {/* Secondary specialized night skills */}
            {me.roleId === 'immortal_elder' && (
              <button
                type="button"
                disabled={elderThunderOnCooldown || !selected}
                aria-label={
                  elderThunderOnCooldown
                    ? `天雷诛杀冷却中，剩余 ${me.elderThunderCooldown} 个黑夜`
                    : '发动天雷诛杀（3 点破盾重创）'
                }
                onClick={() =>
                  sendAction({
                    type: 'NIGHT_SKILL',
                    skillAction: 'SECONDARY',
                    targetPlayerId: selected,
                  })
                }
                title="高风险剧版铁律（1 个黑夜冷却）：劈中杀手/魔王造成 3 点破盾重创并公开曝光其真身；劈中中立灰道盗贼仅查验不触发误劈惩罚；误劈正道好人将失去全部手牌且微醺！"
                className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 px-3 py-3 text-xs font-black text-stone-950 shadow-lg hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                {elderThunderOnCooldown
                  ? `天雷诛杀(冷却 ${me.elderThunderCooldown} 夜)`
                  : '天雷诛杀(3伤破盾)'}
              </button>
            )}

            {me.roleId === 'mage' && (
              <button
                type="button"
                aria-label="发动奥术洞察（摸 2 张精选锦囊并获 1 元宝）"
                onClick={() => sendAction({ type: 'NIGHT_SKILL', skillAction: 'SECONDARY' })}
                className="flex-1 rounded-xl border border-sky-400/60 bg-sky-500/20 px-3 py-3 text-xs font-black text-sky-200 hover:bg-sky-500/30"
              >
                奥术洞察(+2锦囊+1元宝)
              </button>
            )}

            {me.roleId === 'demon_ranger' && (
              <button
                type="button"
                disabled={rangerSkillOnCooldown || !selected}
                aria-label={
                  rangerSkillOnCooldown
                    ? `疾风换位冷却中，剩余 ${me.rangerNightSkillCooldown} 个黑夜`
                    : '发动疾风换位（与目标互换棋盘位置）'
                }
                onClick={() =>
                  sendAction({
                    type: 'NIGHT_SKILL',
                    skillAction: 'SECONDARY',
                    targetPlayerId: selected,
                  })
                }
                className="flex-1 rounded-xl border border-emerald-400/60 bg-emerald-500/20 px-3 py-3 text-xs font-black text-emerald-200 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {rangerSkillOnCooldown
                  ? `疾风换位(冷却 ${me.rangerNightSkillCooldown} 夜)`
                  : '疾风换位(与目标互换格)'}
              </button>
            )}

            <button
              type="button"
              aria-label="跳过本轮夜间行动选择蛰伏"
              onClick={() => sendAction({ type: 'NIGHT_SKILL', skillAction: 'SKIP' })}
              className={`rounded-xl px-4 py-3 text-xs font-semibold transition ${
                rangerSkillOnCooldown
                  ? 'border-2 border-emerald-300 bg-emerald-600/35 font-black text-emerald-100 hover:bg-emerald-600/50'
                  : 'border border-slate-600 text-slate-300 hover:bg-slate-800'
              }`}
            >
              蛰伏
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Game Over Full Role Reveal Modal + Post-Game Black-Box Debrief + Solo Lesson Progression
  if (view.phase === 'GAME_OVER') {
    const isHost = Boolean(myPublic?.isHost);
    const lesson = view.config.tutorialLesson;
    const nextLesson: SoloLessonId | null = lesson === 1 ? 2 : lesson === 2 ? 3 : null;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="game-over-title"
          className="wood-panel max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border-2 border-amber-400 p-6 shadow-[0_0_70px_rgba(251,191,36,0.3)]"
        >
          <div className="text-center">
            <Trophy className="mx-auto h-12 w-12 text-amber-400" aria-hidden="true" />
            <h2 id="game-over-title" className="mt-2 text-2xl font-black text-amber-200">
              飞跃创界山 · 终局大揭秘！
            </h2>
            <p className="mt-2 text-sm font-semibold text-amber-100">{view.winReason}</p>
            {lesson && (
              <div className="mt-2.5 inline-flex items-center gap-2 rounded-full border border-emerald-400/50 bg-emerald-950/60 px-4 py-1 text-xs font-black text-emerald-200">
                🎓 恭喜通关《展博速成第 {lesson} 课》！{lesson === 3 ? '🏆 你已毕业，随时拉 8 位好友开黑！' : ''}
              </div>
            )}
          </div>

          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {view.players.map((p) => {
              const role = p.revealedRoleId ? ROLE_DEFINITIONS[p.revealedRoleId] : null;
              const isWinner = view.winnerIds.includes(p.id);
              const pStyle = styleMap.get(p.id);
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                    isWinner
                      ? 'border-amber-400 bg-amber-500/20'
                      : 'border-amber-500/20 bg-black/35'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {pStyle && (
                      <span
                        className="avatar relative h-9 w-9 shrink-0"
                        style={{ backgroundColor: p.colorHex }}
                        aria-hidden="true"
                      >
                        <PawnPortraitSvg
                          styleId={pStyle.id}
                          colorHex={p.colorHex}
                          avatarUrl={p.avatarUrl}
                          className="h-[88%] w-[88%]"
                        />
                      </span>
                    )}
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-amber-50">
                        {isWinner && <span>👑</span>}
                        <span>{p.name}</span>
                        {p.hasPact && <span className="text-[10px] text-purple-300">⛩️契约者</span>}
                      </div>
                      <div className="text-xs text-stone-300">
                        真实身份：
                        <span className="font-bold" style={{ color: role?.badgeColor ?? '#fcd34d' }}>
                          {role?.name ?? '未知'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right text-xs text-stone-300">
                    <div>第 {p.position + 1} 格</div>
                    <div>❤️ {p.hp} · 💰 {p.gold}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Post-Game Black-Box Debrief (Bluffs, Secret Bribes, Completed Quests) */}
          {view.debrief.length > 0 && (
            <div className="mt-4 rounded-2xl border border-purple-400/35 bg-purple-950/35 p-3.5 text-left">
              <h3 className="text-xs font-black text-purple-200">🕵️ 本局黑幕大揭秘（撒谎 / 暗拍 / 秘密任务）</h3>
              <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto text-[11px] leading-relaxed text-stone-200">
                {view.debrief.map((item) => (
                  <p key={item.id} className="rounded-lg bg-black/30 px-2.5 py-1.5">
                    {item.text}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {nextLesson && myPublic && (
              <button
                type="button"
                aria-label={`直接进入展博速成第 ${nextLesson} 课`}
                onClick={() => void startSoloPractice(myPublic.name, nextLesson)}
                className="btn-tactile btn-tactile-emerald rounded-xl px-6 py-3 text-sm font-black"
              >
                ▶ 直接进入第 {nextLesson} 课！
              </button>
            )}
            {isHost ? (
              <button
                type="button"
                aria-label="返回房间大厅并准备下一局"
                onClick={restartToLobby}
                className="btn-tactile btn-tactile-amber rounded-xl px-6 py-3 text-sm font-black"
              >
                返回大厅，再来一局！
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs text-amber-200/80">
                <Eye className="h-4 w-4" aria-hidden="true" /> 等待房主开启下一局……
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
