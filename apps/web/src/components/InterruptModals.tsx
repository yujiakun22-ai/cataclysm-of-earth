import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  Flag,
  Ghost,
  GraduationCap,
  Lightbulb,
  Moon,
  Play,
  Shield,
  Skull,
  Sparkles,
  Store,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  formatRoleQuestDesc,
  ROLE_DEFINITIONS,
  SUMMIT_TILE_INDEX,
  type ClientGameView,
  type MatchAwardEntry,
  type PlayerPublicView,
  type RoleId,
  type SoloLessonId,
} from '@cataclysm/shared';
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

type StandingStatusTag = 'champion' | 'finalist' | 'alive' | 'ghost' | 'eliminated';

interface ComputedStanding {
  rank: number;
  playerId: string;
  name: string;
  colorHex: string;
  avatarUrl?: string;
  isAlive: boolean;
  position: number;
  hp: number;
  maxHp: number;
  gold: number;
  hasPact: boolean;
  hasSummitMark: boolean;
  statusTag: StandingStatusTag;
  isGhostInMatch: boolean;
  roleId: RoleId | null;
  secretQuestTitle: string;
  secretQuestDesc: string;
  secretQuestCompleted: boolean;
  tabooKeyword?: string;
}

function buildGameOverStandings(view: ClientGameView): ComputedStanding[] {
  const playersById = new Map(view.players.map((p) => [p.id, p]));
  const ghostSet = new Set(view.finale?.ghostIds ?? []);

  // Prefer authoritative server-projected gameOverStandings when available
  if (view.gameOverStandings && view.gameOverStandings.length > 0) {
    return view.gameOverStandings.map((entry) => {
      const pub = playersById.get(entry.playerId);
      const isGhostInMatch =
        entry.statusTag === 'ghost' ||
        (entry.statusTag === 'eliminated' && Boolean(pub?.isGhost || ghostSet.has(entry.playerId)));
      return {
        rank: entry.rank,
        playerId: entry.playerId,
        name: entry.name,
        colorHex: pub?.colorHex ?? '#f59e0b',
        avatarUrl: pub?.avatarUrl,
        isAlive: entry.isAlive,
        position: entry.position,
        hp: entry.hp,
        maxHp: entry.maxHp,
        gold: entry.gold,
        hasPact: Boolean(pub?.hasPact),
        hasSummitMark: entry.hasSummitMark,
        statusTag: entry.statusTag,
        isGhostInMatch,
        roleId: entry.roleId,
        secretQuestTitle: entry.secretQuestTitle,
        secretQuestDesc: entry.secretQuestDesc,
        secretQuestCompleted: entry.secretQuestCompleted,
        tabooKeyword: entry.tabooKeyword ?? pub?.revealedTabooKeyword,
      };
    });
  }

  // Safe client fallback when gameOverStandings is omitted
  const winnerSet = new Set(view.winnerIds);
  const finalistSet = new Set(view.finale?.finalistIds ?? []);

  const tierOf = (p: PlayerPublicView): number => {
    if (winnerSet.has(p.id)) return 0;
    if (finalistSet.has(p.id)) return 1;
    if (p.isAlive) return 2;
    return 3;
  };

  const sorted = [...view.players].sort((a, b) => {
    const tierDiff = tierOf(a) - tierOf(b);
    if (tierDiff !== 0) return tierDiff;
    if (a.isAlive !== b.isAlive) return a.isAlive ? -1 : 1;
    if (b.position !== a.position) return b.position - a.position;
    if ((b.hp ?? 0) !== (a.hp ?? 0)) return (b.hp ?? 0) - (a.hp ?? 0);
    return b.gold - a.gold;
  });

  return sorted.map((p, idx) => {
    const isChampion = winnerSet.has(p.id);
    const isFinalist = finalistSet.has(p.id);
    const isGhostInMatch = !isChampion && !isFinalist && (p.isGhost || ghostSet.has(p.id));
    const statusTag: StandingStatusTag = isChampion
      ? 'champion'
      : isFinalist
        ? 'finalist'
        : !p.isAlive
          ? 'eliminated'
          : isGhostInMatch
            ? 'ghost'
            : 'alive';
    const roleId = p.revealedRoleId ?? (p.id === view.me?.playerId ? view.me.roleId : null);
    const roleDef = roleId ? ROLE_DEFINITIONS[roleId] : null;
    const secretQuestCompleted =
      (p.id === view.me?.playerId && Boolean(view.me?.questCompleted)) ||
      view.debrief.some((d) => d.category === 'quest' && d.text.includes(p.name));
    return {
      rank: idx + 1,
      playerId: p.id,
      name: p.name,
      colorHex: p.colorHex,
      avatarUrl: p.avatarUrl,
      isAlive: p.isAlive,
      position: p.position,
      hp: p.hp ?? 0,
      maxHp: p.maxHp ?? 5,
      gold: p.gold,
      hasPact: p.hasPact,
      hasSummitMark: p.hasSummitMark,
      statusTag,
      isGhostInMatch,
      roleId,
      secretQuestTitle: roleDef ? `${roleDef.name}·秘密任务` : '秘密任务',
      secretQuestDesc: roleId ? formatRoleQuestDesc(roleId, view.config.goalTileIndex) : '未知任务',
      secretQuestCompleted,
      tabooKeyword: p.revealedTabooKeyword,
    };
  });
}

function buildFallbackMatchAwards(
  view: ClientGameView,
  standings: ComputedStanding[],
  goalSteps: number,
): MatchAwardEntry[] {
  const awards: MatchAwardEntry[] = [];
  const usedIds = new Set<string>();

  const pushAward = (award: MatchAwardEntry) => {
    if (awards.length >= 4 || usedIds.has(award.id)) return;
    usedIds.add(award.id);
    awards.push(award);
  };

  // 1. Human Gold Vault
  const richest = [...view.players].sort((a, b) => b.gold - a.gold || b.position - a.position)[0];
  if (richest && richest.gold >= 3) {
    pushAward({
      id: 'gold_vault',
      icon: '💰',
      title: '人形元宝库',
      playerId: richest.id,
      playerName: richest.name,
      statLabel: `结余 ${richest.gold} 元宝`,
      roast: '别人拼命爬山，TA 顺手在创界山开了家钱庄！',
    });
  }

  // 2. Red Alarm Frequent Flyer (from match alarm logs)
  const alarmCounts = new Map<string, number>();
  for (const entry of view.logs) {
    if (entry.tone !== 'alarm') continue;
    for (const p of view.players) {
      if (
        entry.text.includes(p.name) &&
        (entry.text.includes('禁词') || entry.text.includes('红警报') || entry.text.includes('为什么'))
      ) {
        alarmCounts.set(p.id, (alarmCounts.get(p.id) ?? 0) + 1);
      }
    }
  }
  const topAlarm = [...alarmCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topAlarm && topAlarm[1] >= 1) {
    const p = view.players.find((x) => x.id === topAlarm[0]);
    if (p) {
      pushAward({
        id: 'alarm_king',
        icon: '🚨',
        title: '红警报常客',
        playerId: p.id,
        playerName: p.name,
        statLabel: `拉响警报 ${topAlarm[1]} 次`,
        roast: '百加得冰锐 VIP 终身会员，警报灯专为你而亮！',
      });
    }
  }

  // 3. Truth Chatterbox
  const mostTruth = [...view.players].sort(
    (a, b) => b.truthDisclosures.length - a.truthDisclosures.length,
  )[0];
  if (mostTruth && mostTruth.truthDisclosures.length >= 2) {
    pushAward({
      id: 'truth_talker',
      icon: '🗣️',
      title: '真心话话痨',
      playerId: mostTruth.id,
      playerName: mostTruth.name,
      statLabel: `公开 ${mostTruth.truthDisclosures.length} 层情报`,
      roast: '挨打就掏心窝子，底牌早就全桌公开透明！',
    });
  }

  // 4. Climbing Speedrunner
  const topClimber = [...view.players].sort((a, b) => b.position - a.position)[0];
  if (topClimber && topClimber.position >= 2) {
    pushAward({
      id: 'climb_rush',
      icon: '🏃',
      title: '创界山冲锋卷王',
      playerId: topClimber.id,
      playerName: topClimber.name,
      statLabel: `抵达第 ${topClimber.position + 1}/${goalSteps} 格`,
      roast: '脚步永不停歇，凭腿力卷死全桌的登山永动机！',
    });
  }

  // 5. Pact Daredevil fallback
  const pactHolder = standings.find((s) => s.hasPact);
  if (pactHolder) {
    pushAward({
      id: 'pact_daredevil',
      icon: '⛩️',
      title: '神鬼契约狂徒',
      playerId: pactHolder.playerId,
      playerName: pactHolder.name,
      statLabel: '滴血签约祭坛',
      roast: '放弃直登特权也要握紧神鬼暗牌，主打一个刺激！',
    });
  }

  // 6. Iron Survivor fallback
  const hasEliminated = view.players.some((p) => !p.isAlive);
  const ironSurvivor = view.players
    .filter((p) => p.isAlive)
    .sort((a, b) => (b.hp ?? 0) - (a.hp ?? 0))[0];
  if (hasEliminated && ironSurvivor) {
    pushAward({
      id: 'iron_survivor',
      icon: '🛡️',
      title: '铁血幸存者',
      playerId: ironSurvivor.id,
      playerName: ironSurvivor.name,
      statLabel: `终局剩余 ${ironSurvivor.hp ?? 0} 血`,
      roast: '全桌血雨腥风，唯独 TA 稳如老狗站到最后！',
    });
  }

  return awards;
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
        className={`fixed inset-0 z-50 flex items-center justify-center overflow-x-hidden p-2 backdrop-blur-sm sm:p-4 ${
          showcaseActive ? 'bg-black/52 pt-28 sm:pt-36' : 'bg-black/75'
        }`}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="defend-choice-title"
          className="wood-panel max-h-[90dvh] w-full max-w-[calc(100vw-16px)] overflow-y-auto overflow-x-hidden break-words rounded-2xl border-2 border-rose-500/60 p-4 shadow-2xl sm:max-w-xl sm:rounded-3xl sm:p-6"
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
            {intr.proxyPlayerName
              ? `${intr.attackerName} 借【${intr.proxyPlayerName}】之刀发动【${intr.sourceLabel}】袭击了 ${intr.defenderName}！`
              : `${intr.attackerName} 使用【${intr.sourceLabel}】攻击了 ${intr.defenderName}！`}
          </h2>
          <p className="mt-1.5 text-xs text-stone-300">
            {intr.willDealRealDamage ? (
              <>
                展博铁律：你的手牌不足 2 张且 4 层真实情报已全部曝光，本次无法免伤——将直接承受{' '}
                <strong className="text-rose-300">{intr.damage} 点真实血量伤害</strong>！
              </>
            ) : intr.truthGoldReward > 0 ? (
              <>
                展博铁律：遭攻击必须在<strong>弃光全部手牌</strong>或<strong>说出真心话（+{intr.truthGoldReward} 元宝，强制暴露 1 条新层级真实情报）</strong>之间二选一！
              </>
            ) : (
              <>
                展博铁律：遭攻击必须在<strong>弃光全部手牌</strong>或<strong>说出真心话（免伤，但你的情报已满层或身份已公开，不再额外给元宝）</strong>之间二选一！
              </>
            )}
          </p>

          {intr.proxyPlayerName && (
            <div className="mt-3 rounded-xl border border-cyan-400/50 bg-cyan-950/45 px-3 py-2 text-xs text-cyan-100">
              🗡️ <strong>借刀杀人挑拨效果：</strong>若 {intr.defenderName} 选择【弃光全部手牌】，工具人{' '}
              <strong className="text-amber-200">{intr.proxyPlayerName}</strong> 将白赚{' '}
              <strong className="text-emerald-300">+1 元宝并摸 1 张牌</strong>！
            </div>
          )}

          {intr.willDealRealDamage && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border-2 border-red-400/80 bg-red-950/65 px-3 py-2.5 text-xs font-bold text-red-100 shadow-[0_0_18px_rgba(239,68,68,0.3)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
              <span>
                🩸 <strong>破防实伤警报：</strong>当前手牌少于 2 张且 4 层真实情报均已耗尽！选择【说出真心话】或【瞒天过海】将直接扣除{' '}
                <strong className="text-yellow-200">{intr.damage} 点真实血量</strong>！
              </span>
            </div>
          )}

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
                {intr.willDealRealDamage
                  ? `你的手牌不足 2 张且 4 层情报已全公开，本击将造成 ${intr.damage} 点实伤，请留意血量与护盾！`
                  : intr.truthGoldReward > 0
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
                  className="flex min-h-[44px] flex-col items-start rounded-2xl border border-stone-500/50 bg-stone-900/90 p-4 text-left transition hover:border-amber-400 disabled:opacity-40"
                >
                  <span className="text-sm font-black text-amber-200">🃏 弃光全部手牌</span>
                  <span className="mt-1 text-xs text-stone-400">
                    {intr.canDiscardAll
                      ? `丢弃当前全部 ${me?.hand.length ?? 0} 张手牌，死守所有身份秘密！${
                          intr.proxyPlayerName
                            ? `（工具人 ${intr.proxyPlayerName} 将获 +1 元宝 +1 牌）`
                            : ''
                        }`
                      : '手牌少于 2 张时无法弃牌免伤，必须选择右侧！'}
                  </span>
                </button>

                <button
                  type="button"
                  aria-label={
                    intr.willDealRealDamage
                      ? `说出真心话并承受 ${intr.damage} 点真实血量伤害`
                      : intr.truthGoldReward > 0
                        ? `说出真心话免疫伤害并获得 ${intr.truthGoldReward} 元宝`
                        : '说出真心话免疫伤害（无额外元宝）'
                  }
                  onClick={() => sendAction({ type: 'DEFEND_CHOICE', choice: 'TRUTH' })}
                  className={`flex min-h-[44px] flex-col items-start rounded-2xl border p-4 text-left transition hover:brightness-115 ${
                    intr.willDealRealDamage
                      ? 'border-red-400/85 bg-gradient-to-br from-red-600/35 to-rose-800/30'
                      : 'border-amber-400/70 bg-gradient-to-br from-amber-500/25 to-orange-600/25'
                  }`}
                >
                  <span
                    className={`text-sm font-black ${
                      intr.willDealRealDamage ? 'text-red-200' : 'text-amber-200'
                    }`}
                  >
                    {intr.willDealRealDamage
                      ? `🩸 说出真心话（承受 -${intr.damage} 真实血量）`
                      : intr.truthGoldReward > 0
                        ? `💬 说出真心话（+${intr.truthGoldReward} 元宝）`
                        : '💬 说出真心话（仅免伤 · 无额外元宝）'}
                  </span>
                  <span
                    className={`mt-1 text-xs ${
                      intr.willDealRealDamage ? 'text-red-100/85' : 'text-amber-100/80'
                    }`}
                  >
                    {intr.willDealRealDamage
                      ? `手牌不足 2 张且 4 层真实情报已全部曝光，本次真心话无法免伤，将直接承受 ${intr.damage} 点实伤！`
                      : intr.truthGoldReward > 0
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
                    intr.willDealRealDamage
                      ? `发动瞒天过海伪造假真心话（仍将承受 ${intr.damage} 点真实伤害）`
                      : intr.truthGoldReward > 0
                        ? `发动瞒天过海伪造假真心话并获得 ${intr.truthGoldReward} 元宝`
                        : '发动瞒天过海伪造假真心话（无额外元宝）'
                  }
                  onClick={() => sendAction({ type: 'DEFEND_CHOICE', choice: 'FAKE_TRUTH' })}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-2xl border-2 p-3.5 text-left transition hover:brightness-115 ${
                    intr.willDealRealDamage
                      ? 'border-rose-400 bg-gradient-to-r from-rose-600/35 via-red-600/25 to-amber-600/25'
                      : 'border-yellow-400 bg-gradient-to-r from-yellow-500/30 via-amber-500/25 to-orange-500/30'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-black text-yellow-200">
                      <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />{' '}
                      {intr.willDealRealDamage
                        ? `🎭 发动【瞒天过海】：伪造假真心话（仍承受 -${intr.damage} 实伤）`
                        : intr.truthGoldReward > 0
                          ? `🎭 发动【瞒天过海】：伪造假真心话（+${intr.truthGoldReward} 元宝）`
                          : '🎭 发动【瞒天过海】：伪造假真心话（仅免伤 · 无额外元宝）'}
                    </div>
                    <div className="mt-0.5 text-xs text-yellow-100/85">
                      {intr.willDealRealDamage
                        ? `消耗手牌中的【瞒天过海】播报虚假情报；因手牌不足且 4 层情报耗尽，本次仍将承受 ${intr.damage} 点实伤！`
                        : '消耗手牌中的【瞒天过海】，向全场播报一条天衣无缝的虚假情报误导推理！'}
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
        className={`fixed inset-0 z-50 flex items-center justify-center overflow-x-hidden p-2 backdrop-blur-sm sm:p-4 ${
          showcaseActive ? 'bg-black/55 pt-28 sm:pt-36' : 'bg-black/80'
        }`}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="why-qte-title"
          className="wood-panel max-h-[90dvh] w-full max-w-[calc(100vw-16px)] overflow-y-auto overflow-x-hidden break-words rounded-2xl border-2 border-red-500 p-4 shadow-[0_0_50px_rgba(239,68,68,0.45)] sm:max-w-lg sm:rounded-3xl sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600/30 px-3 py-1 text-xs font-black text-red-200">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" /> 🚨 灵魂拷问 QTE · 不限时
            </span>
            <span className="text-xs text-red-300">
              {isTarget && me?.myTabooKeyword
                ? `千万别点含你本局禁词「${me.myTabooKeyword}」的选项！`
                : '千万别点含本局禁词的选项！'}
            </span>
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
                  className="min-h-[44px] w-full rounded-xl border border-amber-400/35 bg-stone-900/90 px-4 py-3 text-left text-sm font-bold text-amber-50 transition hover:border-amber-300 hover:bg-amber-500/20"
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
      <div className="fixed inset-0 z-50 flex items-center justify-center overflow-x-hidden bg-black/75 p-2 backdrop-blur-sm sm:p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tile-choice-title"
          className="wood-panel max-h-[90dvh] w-full max-w-[calc(100vw-16px)] overflow-y-auto overflow-x-hidden break-words rounded-2xl border-2 border-amber-400/70 p-4 shadow-2xl sm:max-w-lg sm:rounded-3xl sm:p-6"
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
      <div className="fixed inset-0 z-40 flex items-center justify-center overflow-x-hidden bg-slate-950/80 p-2 backdrop-blur-sm sm:p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="night-action-title"
          className="max-h-[90dvh] w-full max-w-[calc(100vw-16px)] overflow-y-auto overflow-x-hidden break-words rounded-2xl border border-indigo-400/50 bg-slate-950/95 p-4 shadow-[0_0_60px_rgba(79,70,229,0.35)] sm:max-w-lg sm:rounded-3xl sm:p-6"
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
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="选择夜间技能目标">
                {targetList.map((p) => {
                  const entry = rankedNight.byId.get(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={selected === p.id}
                      onClick={() => setNightTargetId(p.id)}
                      className={`flex min-h-[44px] min-w-0 flex-col gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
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
              className="min-h-[44px] flex-1 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 px-3 py-3 text-xs font-black text-white shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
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
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 px-3 py-3 text-xs font-black text-stone-950 shadow-lg hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                className="min-h-[44px] flex-1 rounded-xl border border-sky-400/60 bg-sky-500/20 px-3 py-3 text-xs font-black text-sky-200 hover:bg-sky-500/30"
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
                className="min-h-[44px] flex-1 rounded-xl border border-emerald-400/60 bg-emerald-500/20 px-3 py-3 text-xs font-black text-emerald-200 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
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
              className={`min-h-[44px] rounded-xl px-4 py-3 text-xs font-semibold transition ${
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

  // 4. Game Over Full Role Reveal Modal + Ranked Standings + Funny Awards + Black-Box Debrief
  if (view.phase === 'GAME_OVER') {
    const isHost = Boolean(myPublic?.isHost);
    const lesson = view.config.tutorialLesson;
    const nextLesson: SoloLessonId | null = lesson === 1 ? 2 : lesson === 2 ? 3 : null;
    const goalSteps = Math.max(1, (view.config.goalTileIndex ?? SUMMIT_TILE_INDEX) + 1);
    const standings = buildGameOverStandings(view);
    const awards =
      view.matchAwards && view.matchAwards.length > 0
        ? view.matchAwards
        : buildFallbackMatchAwards(view, standings, goalSteps);

    const didMeWin = Boolean(me && view.winnerIds.includes(me.playerId));
    const isTutorialDefeat = Boolean(lesson && me && !didMeWin);
    const isRegularDefeat = Boolean(!lesson && me && !didMeWin);
    const myStanding = me ? standings.find((s) => s.playerId === me.playerId) ?? null : null;

    const borderStyle = didMeWin || !me
      ? 'border-amber-400 shadow-[0_0_70px_rgba(251,191,36,0.3)]'
      : isTutorialDefeat
        ? 'border-cyan-400/75 shadow-[0_0_60px_rgba(34,211,238,0.22)]'
        : 'border-slate-400/65 shadow-[0_0_55px_rgba(148,163,184,0.22)]';

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center overflow-x-hidden bg-black/80 p-2 backdrop-blur-sm sm:p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="game-over-title"
          className={`wood-panel flex max-h-[90dvh] w-full max-w-[calc(100vw-16px)] flex-col overflow-hidden overflow-x-hidden rounded-2xl border-2 sm:max-w-3xl sm:rounded-3xl ${borderStyle}`}
        >
          {/* Scrollable Main Content */}
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden break-words p-4 sm:p-6">
            {/* Victory Celebration vs Tutorial Defeat Completion vs Regular Defeat Header */}
            <div
              className={`rounded-2xl border p-4 text-center ${
                didMeWin || !me
                  ? 'border-amber-400/45 bg-gradient-to-b from-amber-500/20 via-yellow-500/10 to-black/30'
                  : isTutorialDefeat
                    ? 'border-cyan-400/40 bg-gradient-to-b from-cyan-500/15 via-indigo-500/10 to-black/30'
                    : 'border-slate-500/40 bg-gradient-to-b from-slate-600/20 via-slate-800/15 to-black/30'
              }`}
            >
              {didMeWin || !me ? (
                <Trophy className="mx-auto h-11 w-11 text-amber-400 sm:h-12 sm:w-12" aria-hidden="true" />
              ) : isTutorialDefeat ? (
                <GraduationCap className="mx-auto h-11 w-11 text-cyan-300 sm:h-12 sm:w-12" aria-hidden="true" />
              ) : (
                <Flag className="mx-auto h-11 w-11 text-slate-300 sm:h-12 sm:w-12" aria-hidden="true" />
              )}

              <h2
                id="game-over-title"
                className={`mt-2 text-xl font-black sm:text-2xl ${
                  didMeWin || !me
                    ? 'text-amber-200'
                    : isTutorialDefeat
                      ? 'text-cyan-100'
                      : 'text-slate-100'
                }`}
              >
                {didMeWin
                  ? '🏆 荣耀登顶 · 飞跃创界山冠军！'
                  : isTutorialDefeat
                    ? `📘 《展博速成第 ${lesson} 课》实战打卡完成`
                    : isRegularDefeat
                      ? `⛰️ 终局揭秘 · 本局获得第 ${myStanding?.rank ?? '-'} 名`
                      : '🏆 飞跃创界山 · 终局大揭秘！'}
              </h2>

              <p className="mt-1.5 text-xs font-semibold text-amber-100/95 sm:text-sm">
                {view.winReason}
              </p>

              {lesson && didMeWin && (
                <div className="mt-2.5 inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-950/60 px-3.5 py-1 text-xs font-black text-emerald-200">
                  🎓 恭喜通关《展博速成第 {lesson} 课》！
                  {lesson === 3 ? '🏆 你已毕业，随时拉 8 位好友开黑！' : ''}
                </div>
              )}

              {isTutorialDefeat && (
                <div className="mt-2.5 inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-cyan-400/45 bg-cyan-950/55 px-3.5 py-1.5 text-xs font-bold text-cyan-100">
                  💡 虽遗憾落败，但已掌握本课机制！
                  {nextLesson
                    ? `可直接挑战第 ${nextLesson} 课，或重开本课一雪前耻。`
                    : '你已完整体验全部核心玩法，随时拉好友开黑或再来一局！'}
                </div>
              )}
            </div>

            {/* Ranked Match Standings (Champion -> Finalists -> Alive -> Eliminated) */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between text-xs font-black text-amber-200">
                <span>🏅 本局最终排名（按实绩名次排序）</span>
                <span className="text-[11px] font-semibold text-stone-400">
                  共 {standings.length} 人 · 目标第 {goalSteps} 格
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {standings.map((entry) => {
                  const role = entry.roleId ? ROLE_DEFINITIONS[entry.roleId] : null;
                  const isChampion = entry.statusTag === 'champion';
                  const isFinalist = entry.statusTag === 'finalist';
                  const isDead = !entry.isAlive || entry.statusTag === 'eliminated';
                  const pStyle = styleMap.get(entry.playerId);
                  const isSelf = entry.playerId === me?.playerId;

                  const rankBadgeClass =
                    entry.rank === 1
                      ? 'bg-gradient-to-b from-yellow-300 to-amber-500 text-stone-950'
                      : entry.rank === 2
                        ? 'bg-slate-300 text-stone-950'
                        : entry.rank === 3
                          ? 'bg-amber-700 text-amber-100'
                          : 'bg-stone-800 text-stone-300';

                  return (
                    <div
                      key={entry.playerId}
                      className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                        isChampion
                          ? 'border-amber-400 bg-amber-500/20 shadow-[0_0_20px_rgba(251,191,36,0.2)]'
                          : isDead
                            ? 'border-rose-500/25 bg-black/45 opacity-85'
                            : isSelf
                              ? 'border-cyan-400/45 bg-cyan-950/25'
                              : 'border-amber-500/20 bg-black/35'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-black shadow ${rankBadgeClass}`}
                        >
                          #{entry.rank}
                        </span>
                        {pStyle && (
                          <span
                            className={`avatar relative h-9 w-9 shrink-0 ${isDead ? 'grayscale' : ''}`}
                            style={{ backgroundColor: entry.colorHex }}
                            aria-hidden="true"
                          >
                            <PawnPortraitSvg
                              styleId={pStyle.id}
                              colorHex={entry.colorHex}
                              avatarUrl={entry.avatarUrl}
                              className="h-[88%] w-[88%]"
                            />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1 text-xs font-bold text-amber-50 sm:text-sm">
                            <span className="truncate">{entry.name}</span>
                            {isSelf && (
                              <span className="rounded bg-cyan-500/25 px-1 py-0.5 text-[9px] font-black text-cyan-200">
                                你
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] font-black">
                            {isChampion && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/25 px-1.5 py-0.5 text-amber-200 ring-1 ring-amber-300/60">
                                <Trophy className="h-2.5 w-2.5" aria-hidden="true" /> 冠军
                              </span>
                            )}
                            {isFinalist && !isChampion && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-cyan-500/20 px-1.5 py-0.5 text-cyan-200 ring-1 ring-cyan-400/50">
                                <Swords className="h-2.5 w-2.5" aria-hidden="true" /> 决赛圈
                              </span>
                            )}
                            {isDead && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-600/30 px-1.5 py-0.5 text-rose-200 ring-1 ring-rose-400/50">
                                <Skull className="h-2.5 w-2.5" aria-hidden="true" /> 阵亡
                              </span>
                            )}
                            {entry.isGhostInMatch && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-purple-500/25 px-1.5 py-0.5 text-purple-200 ring-1 ring-purple-400/50">
                                <Ghost className="h-2.5 w-2.5" aria-hidden="true" /> 幽灵
                              </span>
                            )}
                            {entry.hasSummitMark && (
                              <span className="text-[10px] font-bold text-emerald-300">🏅印记</span>
                            )}
                            {entry.hasPact && (
                              <span className="text-[10px] font-bold text-purple-300">⛩️契约</span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-stone-300">
                            身份：
                            <span className="font-bold" style={{ color: role?.badgeColor ?? '#fcd34d' }}>
                              {role?.name ?? '未知'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right text-[11px] text-stone-300">
                        <div className="font-mono font-bold text-amber-200">
                          第 {entry.position + 1}/{goalSteps} 格
                        </div>
                        <div className="mt-0.5 flex items-center justify-end gap-1.5">
                          {isDead || entry.hp <= 0 ? (
                            <span className="font-bold text-rose-300">💀 阵亡</span>
                          ) : (
                            <span>❤️ {entry.hp}/{entry.maxHp}</span>
                          )}
                          <span>· 💰 {entry.gold}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Funny Party Awards Podium */}
            {awards.length > 0 && (
              <div className="mt-4 rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-950/35 via-black/35 to-purple-950/30 p-3.5 text-left">
                <h3 className="flex items-center gap-1.5 text-xs font-black text-amber-200">
                  <Award className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  🏅 本局趣味颁奖台
                </h3>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {awards.map((award) => (
                    <div
                      key={award.id}
                      className="min-w-0 rounded-xl border border-amber-400/25 bg-black/40 p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-xs font-black text-amber-100">
                          {award.icon} {award.title}
                        </span>
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          {award.statLabel}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-bold text-cyan-200">
                        得主：{award.playerName}
                      </div>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-stone-300">
                        {award.roast}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Post-Game Black-Box Debrief: Full Role + Secret Quest Reveal & Bluffs/Bribes */}
            <div className="mt-4 rounded-2xl border border-purple-400/35 bg-purple-950/35 p-3.5 text-left">
              <h3 className="text-xs font-black text-purple-200">
                🕵️ 本局黑幕大揭秘（全员职业任务 / 暗设禁词 / 撒谎 / 暗拍）
              </h3>

              {/* Every player's exact role + secret quest title, description & status */}
              <div className="mt-2 space-y-1.5">
                {standings.map((entry) => {
                  const role = entry.roleId ? ROLE_DEFINITIONS[entry.roleId] : null;
                  return (
                    <div
                      key={`quest_${entry.playerId}`}
                      className="flex flex-wrap items-start justify-between gap-1.5 rounded-lg bg-black/35 px-2.5 py-2 text-[11px]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-amber-100">{entry.name}</strong>
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-black text-white"
                            style={{ backgroundColor: role?.badgeColor ?? '#78716c' }}
                          >
                            {role?.name ?? '未知'}
                          </span>
                          {entry.tabooKeyword && (
                            <span className="rounded border border-red-400/40 bg-red-950/55 px-1.5 py-0.5 text-[10px] font-bold text-red-200">
                              🔒 禁词：{entry.tabooKeyword}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-stone-300">
                          🎯 <strong className="text-purple-200">{entry.secretQuestTitle}：</strong>
                          {entry.secretQuestDesc}
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ${
                          entry.secretQuestCompleted
                            ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50'
                            : 'bg-stone-800 text-stone-400'
                        }`}
                      >
                        {entry.secretQuestCompleted ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> 已达成
                          </>
                        ) : (
                          '未完成'
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>

              {view.debrief.length > 0 && (
                <div className="mt-2.5 border-t border-purple-400/20 pt-2.5">
                  <div className="mb-1.5 text-[10px] font-bold text-purple-300">
                    📜 暗线大事件回放（撒谎 / 暗拍 / 秘密达成）
                  </div>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto text-[11px] leading-relaxed text-stone-200">
                    {view.debrief.map((item) => (
                      <p key={item.id} className="rounded-lg bg-black/30 px-2.5 py-1.5">
                        {item.text}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sticky Bottom Action Footer */}
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-2.5 border-t border-amber-500/20 bg-black/35 px-4 py-3 sm:px-6">
            {isTutorialDefeat && lesson && myPublic && (
              <button
                type="button"
                aria-label={`重新挑战展博速成第 ${lesson} 课`}
                onClick={() => void startSoloPractice(myPublic.name, lesson)}
                className="btn-tactile btn-tactile-cyan min-h-[44px] flex-1 rounded-xl px-4 py-2.5 text-xs font-black sm:flex-none sm:px-5 sm:text-sm"
              >
                🔄 重开第 {lesson} 课复仇
              </button>
            )}
            {nextLesson && myPublic && (
              <button
                type="button"
                aria-label={`直接进入展博速成第 ${nextLesson} 课`}
                onClick={() => void startSoloPractice(myPublic.name, nextLesson)}
                className="btn-tactile btn-tactile-emerald min-h-[44px] flex-1 rounded-xl px-4 py-2.5 text-xs font-black sm:flex-none sm:px-6 sm:text-sm"
              >
                ▶ 直接进入第 {nextLesson} 课！
              </button>
            )}
            {isHost ? (
              <button
                type="button"
                aria-label="返回房间大厅并准备下一局"
                onClick={restartToLobby}
                className="btn-tactile btn-tactile-amber min-h-[44px] flex-1 rounded-xl px-4 py-2.5 text-xs font-black sm:flex-none sm:px-6 sm:text-sm"
              >
                返回大厅，再来一局！
              </button>
            ) : (
              <div className="flex min-h-[44px] items-center gap-2 text-xs text-amber-200/80">
                <Eye className="h-4 w-4 shrink-0" aria-hidden="true" /> 等待房主开启下一局……
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
