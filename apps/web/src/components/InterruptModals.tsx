import { useEffect, useState } from 'react';
import { AlertTriangle, Eye, Lightbulb, Moon, Shield, Sparkles, Trophy, Zap } from 'lucide-react';
import { ROLE_DEFINITIONS, type ClientGameView, type SoloLessonId } from '@cataclysm/shared';
import { useGameStore } from '../stores/gameStore';
import type { ActiveActionFx } from './cardActionMeta';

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
    const t = setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (view.phase === 'GAME_OVER' && view.config.tutorialLesson) {
      recordLessonCompleted(view.config.tutorialLesson);
    }
  }, [view.phase, view.config.tutorialLesson]);

  const dismissTip = (key: string) => setSeenTips(markTipSeen(key));

  const me = view.me;
  const myPublic = view.players.find((p) => p.id === me?.playerId);
  const aliveOthers = view.players.filter((p) => p.isAlive && p.id !== me?.playerId);

  // 1. Defend 二选一 Modal (Discard All vs Truth Disclosure vs 瞒天过海 Fake Truth!)
  if (view.phase === 'INTERRUPT_RESPONSE' && view.activeInterrupt?.kind === 'DEFEND_CHOICE') {
    const intr = view.activeInterrupt;
    const isDefender = me?.playerId === intr.defenderId;
    const remainSec = Math.max(0, Math.ceil((intr.deadlineMs - now) / 1000));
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
        <div className="wood-panel w-full max-w-xl rounded-3xl border-2 border-rose-500/60 p-6 shadow-2xl">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-300">
              <Shield className="h-3.5 w-3.5" /> 防御二选一（剩余 {remainSec}s）
            </span>
            {intr.remainingHits > 1 && (
              <span className="rounded-full bg-amber-500/25 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                🔥 暴击连击：还剩 {intr.remainingHits} 发
              </span>
            )}
          </div>

          <h2 className="mt-4 text-xl font-black text-amber-100">
            {intr.attackerName} 使用【{intr.sourceLabel}】攻击了 {intr.defenderName}！
          </h2>
          <p className="mt-1.5 text-xs text-stone-300">
            展博铁律：遭攻击必须在<strong>弃光全部手牌</strong>或<strong>说出真心话（+2元宝，强制暴露 1 条真实情报）</strong>之间二选一！
          </p>

          {intr.partyTruthQuestion && (
            <div className="mt-3 rounded-xl border border-pink-400/40 bg-pink-950/40 px-3 py-2 text-xs text-pink-200">
              🎉 <strong>聚会整活真心话题：</strong>{intr.partyTruthQuestion}
            </div>
          )}

          {isDefender && !seenTips.includes('defend') && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/40 bg-emerald-950/50 px-3 py-2 text-[11px] text-emerald-100">
              <span className="flex items-center gap-1.5">
                <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <strong>萌新锦囊：</strong>前期手牌比秘密值钱，优先选右边【说出真心话】免伤还能白拿 +2 元宝！
              </span>
              <button onClick={() => dismissTip('defend')} className="shrink-0 text-emerald-300 underline">
                知道了
              </button>
            </div>
          )}

          {isDefender ? (
            <div className="mt-5 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  disabled={!intr.canDiscardAll}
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
                  onClick={() => sendAction({ type: 'DEFEND_CHOICE', choice: 'TRUTH' })}
                  className="flex flex-col items-start rounded-2xl border border-amber-400/70 bg-gradient-to-br from-amber-500/25 to-orange-600/25 p-4 text-left transition hover:brightness-115"
                >
                  <span className="text-sm font-black text-amber-200">💬 说出真心话（+2 元宝）</span>
                  <span className="mt-1 text-xs text-amber-100/80">
                    免疫伤害并获 +2 金元宝，但系统会向全场公开你的下一层真实秘密情报！
                  </span>
                </button>
              </div>

              {/* Secret 3rd bluff option when holding【瞒天过海】! */}
              {intr.canFakeTruth && (
                <button
                  onClick={() => sendAction({ type: 'DEFEND_CHOICE', choice: 'FAKE_TRUTH' })}
                  className="flex w-full items-center justify-between rounded-2xl border-2 border-yellow-400 bg-gradient-to-r from-yellow-500/30 via-amber-500/25 to-orange-500/30 p-3.5 text-left transition hover:brightness-115"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-black text-yellow-200">
                      <Sparkles className="h-4 w-4" /> 🎭 发动【瞒天过海】：伪造假真心话（+2 元宝）
                    </div>
                    <div className="mt-0.5 text-xs text-yellow-100/85">
                      消耗手牌中的【瞒天过海】，向全场播报一条天衣无缝的虚假情报误导推理！
                    </div>
                  </div>
                </button>
              )}
            </div>
          ) : (
            <div className="mt-5 rounded-xl bg-black/40 p-4 text-center text-sm text-amber-200">
              正在等待 <strong>{intr.defenderName}</strong> 做出灵魂抉择……（{remainSec}s）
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
    const remainSec = Math.max(0, Math.ceil((intr.deadlineMs - now) / 1000));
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
        <div className="wood-panel w-full max-w-lg rounded-3xl border-2 border-red-500 p-6 shadow-[0_0_50px_rgba(239,68,68,0.45)]">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600/30 px-3 py-1 text-xs font-black text-red-200">
              <AlertTriangle className="h-4 w-4" /> 🚨 灵魂拷问 QTE（{remainSec}s）
            </span>
            <span className="text-xs text-red-300">千万别点含“为什么”的选项！</span>
          </div>

          <h2 className="mt-4 text-lg font-bold text-amber-100">{intr.prompt}</h2>

          {isTarget ? (
            <div className="mt-5 space-y-2.5">
              {intr.options.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => sendAction({ type: 'WHY_QTE_ANSWER', optionId: opt.id })}
                  className="w-full rounded-xl border border-amber-400/35 bg-stone-900/90 px-4 py-3 text-left text-sm font-bold text-amber-50 transition hover:border-amber-300 hover:bg-amber-500/20"
                >
                  {opt.text}
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-5 rounded-xl bg-black/40 p-4 text-center text-sm text-rose-200">
              {intr.attackerName} 正在逼问 <strong>{intr.targetName}</strong>，坐等红警报响起……
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3. Night Action Modal (Enhanced with Elder Thunder Kill / Mage Insight / Ranger Swap!)
  if (view.phase === 'NIGHT_ACTION' && me && me.canActNight) {
    const role = ROLE_DEFINITIONS[me.roleId];
    const needsTarget = ['assassin', 'thief', 'immortal_elder', 'mage', 'demon_ranger'].includes(me.roleId);
    const targetList = me.roleId === 'mage' ? view.players.filter((p) => p.isAlive) : aliveOthers;
    const selected = nightTargetId || targetList[0]?.id || '';
    const remainSec = view.phaseDeadlineMs ? Math.max(0, Math.ceil((view.phaseDeadlineMs - now) / 1000)) : 30;

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
        <div className="w-full max-w-lg rounded-3xl border border-indigo-400/50 bg-slate-950/95 p-6 shadow-[0_0_60px_rgba(79,70,229,0.35)]">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/25 px-3 py-1 text-xs font-bold text-indigo-200">
              <Moon className="h-3.5 w-3.5" /> 黑桃黑夜 · 暗箱行动（{remainSec}s）
            </span>
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-black text-white"
              style={{ backgroundColor: role.badgeColor }}
            >
              你的身份：{role.name}
            </span>
          </div>

          <h2 className="mt-4 text-xl font-black text-indigo-100">
            夜间专属技能：【{role.nightSkillName}】
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-indigo-200/80">{role.nightSkillDesc}</p>
          <p className="mt-1 text-[11px] text-emerald-300">✨ 完成夜间身份行动，天亮后额外奖励 +2 张混装手牌！</p>

          {!seenTips.includes('night') && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-100">
              <span className="flex items-center gap-1.5">
                <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <strong>萌新锦囊：</strong>不知道选谁时，选格数最靠前的领跑者放技能准没错！
              </span>
              <button onClick={() => dismissTip('night')} className="shrink-0 text-amber-300 underline">
                知道了
              </button>
            </div>
          )}

          {needsTarget && targetList.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 text-xs font-semibold text-indigo-200">选择技能目标：</div>
              <div className="grid grid-cols-2 gap-2">
                {targetList.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setNightTargetId(p.id)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      selected === p.id
                        ? 'border-indigo-400 bg-indigo-500/30 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span>
                      {p.name} {p.id === me.playerId ? '(自己)' : ''}
                    </span>
                    <span className="text-[10px] text-amber-300">格{p.position + 1} · ♥ {p.hp ?? p.health}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              onClick={() =>
                sendAction({
                  type: 'NIGHT_SKILL',
                  skillAction: 'PRIMARY',
                  targetPlayerId: needsTarget ? selected : undefined,
                })
              }
              className="flex-1 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 px-3 py-3 text-xs font-black text-white shadow-lg transition hover:brightness-110"
            >
              发动【{role.nightSkillName}】
            </button>

            {/* Secondary specialized night skills */}
            {me.roleId === 'immortal_elder' && (
              <button
                onClick={() =>
                  sendAction({
                    type: 'NIGHT_SKILL',
                    skillAction: 'SECONDARY',
                    targetPlayerId: selected,
                  })
                }
                title="高风险剧版铁律：指中杀手/魔王造成 3 点破盾重创并公开曝光其真身；若误劈法师或好人将失去全部手牌且微醺！"
                className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 px-3 py-3 text-xs font-black text-stone-950 shadow-lg hover:brightness-110"
              >
                <Zap className="h-3.5 w-3.5" /> 天雷诛杀(3伤破盾)
              </button>
            )}

            {me.roleId === 'mage' && (
              <button
                onClick={() => sendAction({ type: 'NIGHT_SKILL', skillAction: 'SECONDARY' })}
                className="flex-1 rounded-xl border border-sky-400/60 bg-sky-500/20 px-3 py-3 text-xs font-black text-sky-200 hover:bg-sky-500/30"
              >
                奥术洞察(+2锦囊+1元宝)
              </button>
            )}

            {me.roleId === 'demon_ranger' && (
              <button
                onClick={() =>
                  sendAction({
                    type: 'NIGHT_SKILL',
                    skillAction: 'SECONDARY',
                    targetPlayerId: selected,
                  })
                }
                className="flex-1 rounded-xl border border-emerald-400/60 bg-emerald-500/20 px-3 py-3 text-xs font-black text-emerald-200 hover:bg-emerald-500/30"
              >
                疾风换位(与目标互换格)
              </button>
            )}

            <button
              onClick={() => sendAction({ type: 'NIGHT_SKILL', skillAction: 'SKIP' })}
              className="rounded-xl border border-slate-600 px-4 py-3 text-xs font-semibold text-slate-300 hover:bg-slate-800"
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
        <div className="wood-panel max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border-2 border-amber-400 p-6 shadow-[0_0_70px_rgba(251,191,36,0.3)]">
          <div className="text-center">
            <Trophy className="mx-auto h-12 w-12 text-amber-400" />
            <h2 className="mt-2 text-2xl font-black text-amber-200">飞跃创界山 · 终局大揭秘！</h2>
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
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                    isWinner
                      ? 'border-amber-400 bg-amber-500/20'
                      : 'border-amber-500/20 bg-black/35'
                  }`}
                >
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
                onClick={() => void startSoloPractice(myPublic.name, nextLesson)}
                className="btn-tactile btn-tactile-emerald rounded-xl px-6 py-3 text-sm font-black"
              >
                ▶ 直接进入第 {nextLesson} 课！
              </button>
            )}
            {isHost ? (
              <button
                onClick={restartToLobby}
                className="btn-tactile btn-tactile-amber rounded-xl px-6 py-3 text-sm font-black"
              >
                返回大厅，再来一局！
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs text-amber-200/80">
                <Eye className="h-4 w-4" /> 等待房主开启下一局……
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
