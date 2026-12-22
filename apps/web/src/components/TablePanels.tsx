import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BookOpen, Camera, ChevronDown, ChevronUp, Crown, Eye, History, LogOut, Menu, MessageCircle, ScrollText, Send, Trash2, Volume2, VolumeX, X, Zap } from 'lucide-react';
import {
  ACCUSATION_COST, FRAGMENTS_PER_MARK, ROLE_DEFINITIONS, SUMMIT_TILE_INDEX,
  type ClientGameView, type GameLogEntry, type PlayerPublicView, type RoleId,
} from '@cataclysm/shared';
import { useGameStore } from '../stores/gameStore';
import { buildPawnStyleMap } from '../canvas/pawnStyles';
import { SPIRE_TIERS, tileWorldPose } from '../canvas/themes';
import { PawnPortraitSvg } from '../canvas/PawnAvatarSvg';
import type { ActiveActionFx } from './cardActionMeta';
import { getTurnHighlight } from './turnStatus';
import { GoldIngotIcon, HealthHearts, RankBadge, rankPlayersByProgress } from './playerIndicators';

type ViewProps = { view: ClientGameView };

function Drawer({ title, close, children, left }: {
  title: string; close: () => void; children: ReactNode; left?: boolean;
}) {
  const dismiss = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    dismiss.current?.focus();
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  }, []);
  return (
    <div className="fixed inset-0 z-[35] bg-black/40" onMouseDown={(e) => {
      if (e.target === e.currentTarget) close();
    }} onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
      <section role="dialog" aria-label={title} aria-modal="true"
        className={`wood-panel absolute inset-y-0 w-[380px] max-w-full overflow-y-auto p-5 text-sm text-stone-200 shadow-2xl ${left ? 'left-0' : 'right-0'}`}>
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-black text-amber-200">{title}</h2>
          <button ref={dismiss} aria-label="关闭" className="p-1" onClick={close}><X size={18}/></button>
        </div>
        {children}
      </section>
    </div>
  );
}

function status(p: PlayerPublicView) {
  return [
    !p.isConnected && '离线', !p.isAlive && '幽灵', p.hasShield && '护盾', p.hasPact && '契约',
    p.hasPactReflect && '反噬', p.isTipsy && '微醺', p.isRooted && '定身', p.isCursedDice && '异种骰',
    p.dicePenalty && p.dicePenalty > 0 && `骰-${p.dicePenalty}`,
    p.isChatMuted && '封口禁言',
    p.isSilencedCards && '禁牌', p.hasSummitMark && '印记',
  ].filter(Boolean).join(' · ');
}

function collectExcludedRoles(p: PlayerPublicView): Set<RoleId> {
  const excluded = new Set<RoleId>();
  for (const d of p.truthDisclosures) {
    if (d.claimedExcludedRoles) {
      for (const r of d.claimedExcludedRoles) excluded.add(r);
    }
  }
  return excluded;
}

function Dossier({ view, p, close }: ViewProps & { p: PlayerPublicView; close: () => void }) {
  const { playerNotes, setPlayerNote, sendAction, showToast } = useGameStore();
  const [guess, setGuess] = useState<RoleId | ''>('');
  const [pending, setPending] = useState(false);
  const me = view.me;
  const self = view.players.find((v) => v.id === me?.playerId);
  const isSelf = p.id === me?.playerId;
  const known = p.revealedRoleId ?? me?.inspectedRoles[p.id];
  const excludedRoles = collectExcludedRoles(p);
  const blocked = !me?.canPlayDayAction ? '仅限自己的白天回合' : me.accusedThisTurn
    ? '本回合已指认' : (self?.gold ?? 0) < ACCUSATION_COST ? '元宝不足' : '';
  const submit = async () => {
    if (!guess || pending || blocked) return;
    setPending(true);
    const ok = await sendAction({ type: 'ACCUSE_ROLE', targetPlayerId: p.id, roleId: guess });
    setPending(false);
    if (ok) {
      const afterView = useGameStore.getState().view;
      const after = afterView?.me;
      const hadMarkBefore = Boolean(self?.hasSummitMark);
      showToast(after?.inspectedRoles[p.id] === guess
        ? hadMarkBefore
          ? `指认正确 · ${p.name} 是${ROLE_DEFINITIONS[guess].name}！已持有印记，直接获得 +3 元宝并摸 1 牌`
          : `指认正确 · ${p.name} 是${ROLE_DEFINITIONS[guess].name}，印记碎片 ${after.markFragments}/${FRAGMENTS_PER_MARK}`
        : '指认失误，已公开你的一条真实情报');
      close();
    }
  };
  const rankedEntry = rankPlayersByProgress(view.players).byId.get(p.id);
  const dossierStyle = buildPawnStyleMap(view.players).get(p.id);
  const goalSteps = Math.max(1, (view.config.goalTileIndex ?? SUMMIT_TILE_INDEX) + 1);
  return (
    <Drawer left title={`${p.name} · 情报档案`} close={close}>
      <div className="space-y-4 text-xs leading-relaxed">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#b8925e]/30 bg-black/30 p-3">
          {dossierStyle && (
            <span
              className="avatar relative h-9 w-9 shrink-0"
              style={{ backgroundColor: p.colorHex }}
              aria-hidden="true"
            >
              <PawnPortraitSvg
                styleId={dossierStyle.id}
                colorHex={p.colorHex}
                avatarUrl={p.avatarUrl}
                className="h-[88%] w-[88%]"
              />
            </span>
          )}
          <RankBadge
            rank={rankedEntry?.rank ?? null}
            isAlive={p.isAlive}
            isLeader={rankedEntry?.isLeader ?? false}
            variant="pill"
          />
          <span className="font-mono font-black text-sky-200">第 {p.position + 1}/{goalSteps} 格</span>
          <HealthHearts hp={p.hp} maxHp={p.maxHp} health={p.health} size="sm" showNumeric />
          {isSelf || view.phase === 'GAME_OVER' ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/65 bg-amber-400/20 px-2 py-0.5 font-mono font-black text-yellow-200">
              <GoldIngotIcon className="h-3.5 w-3.5" />
              {p.gold} 元宝
            </span>
          ) : (
            <span className="text-amber-200/85">{p.wealth}</span>
          )}
          <span className="text-slate-300">🃏 {p.handCount} 手牌 · {p.hiddenAttackCount} 暗牌</span>
        </div>
        {status(p) && <p className="text-sky-200">{status(p)}</p>}
        {known && <strong className="block text-teal-300">{p.revealedRoleId ? '公开身份' : '仅你确认'} · {ROLE_DEFINITIONS[known].name}</strong>}
        <div>
          <h3 className="mb-2 text-amber-300">公开情报</h3>
          {!p.truthDisclosures.length && !p.revealedCards.length && '暂无公开线索'}
          {p.truthDisclosures.map((d) => <p className="mb-2" key={d.id}>第 {d.round} 轮 {d.summary}</p>)}
          {p.revealedCards.length > 0 && <p>明牌 · {p.revealedCards.map(c => c.name).join('、')}</p>}
        </div>
        {me && p.id === me.playerId && (
          <div>
            <h3 className="mb-2 text-rose-300">我的生命变动记录（仅自己可见）</h3>
            {!me.recentHpEvents.length ? (
              <p className="text-stone-400">本局暂无扣血或回血记录（当前 {p.hp}/{p.maxHp}）</p>
            ) : (
              <div className="space-y-1.5">
                {me.recentHpEvents.map((ev) => (
                  <p key={ev.id} className="flex items-center justify-between gap-2 rounded-lg bg-black/25 px-2.5 py-1.5">
                    <span>第 {ev.round} 轮 · {ev.source}</span>
                    <span className={`shrink-0 font-mono font-bold ${ev.delta < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                      HP {ev.prevHp} → {ev.newHp} ({ev.delta > 0 ? `+${ev.delta}` : ev.delta})
                    </span>
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
        <label className="block text-amber-300">私人推理笔记
          <textarea className="mt-2 block w-full rounded-lg border border-white/15 bg-black/30 p-3 text-stone-100"
            rows={3} maxLength={240} placeholder="记下可疑行为，仅本机可见" value={playerNotes[p.id] ?? ''}
            onChange={e => setPlayerNote(p.id, e.target.value)} />
        </label>
        {view.roleComposition.length > 0 && (
          <div className="rounded-xl border border-amber-400/25 bg-black/25 p-2.5">
            <div className="mb-1.5 text-[11px] font-bold text-amber-200">
              🎭 本局职业配置（共 {view.players.length} 人）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {view.roleComposition.map((entry) => {
                const rDef = ROLE_DEFINITIONS[entry.roleId];
                return (
                  <span
                    key={entry.roleId}
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-bold ${
                      entry.count > 1
                        ? 'border-rose-300/75 bg-rose-500/25 text-rose-100'
                        : 'border-white/15 bg-black/35 text-slate-200'
                    }`}
                  >
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: rDef.badgeColor }}
                    />
                    <span>{rDef.name}</span>
                    <span className="font-mono text-[10px] text-amber-200">×{entry.count}</span>
                  </span>
                );
              })}
            </div>
          </div>
        )}
        {me && self?.isAlive && !isSelf && p.isAlive && !known && view.config.tutorialLesson === 1 && (
          <div className="rounded-xl border border-cyan-400/25 bg-cyan-950/30 p-3 text-cyan-200">
            🎓 第一课专注跑图与混装牌互坑，<strong>身份指认</strong>将在第二课正式解锁！
          </div>
        )}
        {me && self?.isAlive && !isSelf && p.isAlive && !known && view.config.tutorialLesson !== 1 && (
          <div className="space-y-3 rounded-xl border border-amber-300/20 bg-black/20 p-4">
            <div className="flex justify-between font-bold text-amber-200">
              <span>身份指认</span><span>{self.hasSummitMark ? '已获登顶印记' : `碎片 ${me.markFragments}/${FRAGMENTS_PER_MARK}`}</span>
            </div>
            <p>
              {self.hasSummitMark
                ? '猜对后仅你确认身份，且因已拥有【登顶印记】，直接奖励 +3 元宝并摸 1 张牌！猜错会公开你的下一条真实情报。'
                : '猜对后仅你确认身份，集齐两枚碎片获得【登顶印记 + 护盾 + 精选牌】。猜错会公开你的下一条真实情报。'}
            </p>
            {excludedRoles.size > 0 && (
              <p className="rounded-lg border border-cyan-400/25 bg-cyan-950/35 px-2.5 py-1.5 text-[11px] text-cyan-200">
                🤖 自动排雷：已按公开真心话标灰 {excludedRoles.size} 个排除项（留意对方可能用【瞒天过海】撒谎！）
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              {me.availableRoles.map(id => {
                const isExcluded = excludedRoles.has(id);
                const roleCount = view.roleComposition.find((c) => c.roleId === id)?.count ?? 1;
                return (
                  <button key={id} aria-pressed={guess === id}
                    className={`rounded-lg border p-2 text-left transition hover:bg-white/10 aria-pressed:border-amber-200 aria-pressed:bg-amber-200 aria-pressed:text-stone-900 ${
                      isExcluded ? 'border-white/10 opacity-45' : 'border-amber-300/35'
                    }`}
                    onClick={() => setGuess(id)}>
                    <span className={isExcluded ? 'line-through' : 'font-bold'}>{ROLE_DEFINITIONS[id].name}</span>
                    {roleCount > 1 && <span className="ml-1 rounded bg-rose-500/30 px-1 text-[10px] font-black text-rose-200">×{roleCount}</span>}
                    {isExcluded && <span className="ml-1 text-[10px] opacity-80">已排除</span>}
                  </button>
                );
              })}
            </div>
            <button className="w-full rounded-lg bg-amber-300 p-2.5 font-bold text-stone-950 disabled:opacity-50"
              disabled={pending || !guess || !!blocked} onClick={submit}>
              {blocked || `花 ${ACCUSATION_COST} 元宝确认指认`}
            </button>
          </div>
        )}
      </div>
    </Drawer>
  );
}

export function Roster({
  view,
  pick,
  prompt,
  hoveredTargetId = null,
  isDraggingCard = false,
  activeFx = null,
  onHoverTarget,
}: ViewProps & {
  pick: (p: PlayerPublicView) => void;
  prompt: string | null;
  hoveredTargetId?: string | null;
  isDraggingCard?: boolean;
  activeFx?: ActiveActionFx | null;
  onHoverTarget?: (playerId: string | null) => void;
}) {
  const [opened, setOpened] = useState('');
  const detail = view.players.find(p => p.id === opened);
  const me = view.me;
  const styleMap = buildPawnStyleMap(view.players);
  const { rankedList } = useMemo(() => rankPlayersByProgress(view.players), [view.players]);
  const fxBeam = activeFx?.beam ?? null;
  const turn = getTurnHighlight(view);
  const isSingleActor = turn.operatingIds.length === 1;
  const isCompact = view.players.length >= 6;
  const goalSteps = Math.max(1, (view.config.goalTileIndex ?? SUMMIT_TILE_INDEX) + 1);
  const seatRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const prevPrimaryRef = useRef<string | null | undefined>(undefined);
  const primaryId = turn.primaryOperator?.id ?? null;

  useEffect(() => {
    if (prevPrimaryRef.current === undefined) {
      prevPrimaryRef.current = primaryId;
      return;
    }
    if (primaryId && prevPrimaryRef.current !== primaryId) {
      seatRefs.current.get(primaryId)?.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
    prevPrimaryRef.current = primaryId;
  }, [primaryId]);

  return (
    <>
      {/* Mobile (< lg): Lightweight 44px Horizontal-Scrolling Mini Ranking Strip */}
      <aside
        aria-label="移动端攀登排名条"
        className="wood-panel flex h-[44px] w-full min-w-0 shrink-0 items-center gap-1.5 overflow-x-auto rounded-xl px-1.5 py-1 lg:hidden"
      >
        {rankedList.map(({ player: p, rank, isLeader }) => {
          const mine = me?.playerId === p.id;
          const operating = turn.operatingSet.has(p.id);
          const eligible = !!prompt && !mine && p.isAlive;
          const isLocked = eligible && hoveredTargetId === p.id;
          const pawnStyle = styleMap.get(p.id)!;
          const hpShort =
            typeof p.hp === 'number'
              ? `❤️${p.hp}`
              : p.health === '健康'
                ? '❤️满'
                : p.health === '受伤'
                  ? '🩹伤'
                  : p.health === '重伤'
                    ? '⚠️重'
                    : p.health === '濒死'
                      ? '❗危'
                      : '💀';
          return (
            <button
              key={`mob_${p.id}`}
              type="button"
              data-drop-player-id={eligible ? p.id : undefined}
              disabled={!!prompt && !eligible}
              onClick={() => (eligible ? pick(p) : setOpened(p.id))}
              className={`flex h-[34px] shrink-0 items-center gap-1.5 rounded-full border px-2 text-left transition ${
                isLocked
                  ? 'border-amber-300 bg-rose-700/90 ring-2 ring-amber-300'
                  : eligible
                    ? 'border-rose-400 bg-rose-950/85 ring-1 ring-rose-300'
                    : operating && mine
                      ? 'border-yellow-300 bg-amber-500/35 ring-1 ring-yellow-200'
                      : operating
                        ? 'border-amber-300 bg-amber-600/30'
                        : mine
                          ? 'border-sky-300/65 bg-sky-950/65'
                          : 'border-[#b8925e]/30 bg-[#0d141f]/85'
              } ${!p.isAlive ? 'opacity-55' : ''}`}
            >
              <span
                className={`relative grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-full border ${
                  mine ? 'border-cyan-300' : 'border-white/35'
                }`}
                style={{ backgroundColor: p.colorHex }}
                aria-hidden="true"
              >
                <PawnPortraitSvg
                  styleId={pawnStyle.id}
                  colorHex={p.colorHex}
                  avatarUrl={p.avatarUrl}
                  className="h-[88%] w-[88%]"
                />
              </span>
              <span className="flex flex-col leading-none">
                <span className="flex items-center gap-0.5 text-[10px] font-black text-stone-100">
                  <span className={isLeader ? 'text-yellow-300' : 'text-amber-200/85'}>
                    {p.isAlive && rank !== null ? `${isLeader ? '👑' : ''}#${rank}` : '💀'}
                  </span>
                  <span className="max-w-[52px] truncate">{p.name}</span>
                  {operating && <span className="text-yellow-300">⚡</span>}
                </span>
                <span className="mt-0.5 flex items-center gap-1 font-mono text-[9.5px] font-bold text-sky-200">
                  <span>{p.position + 1}/{goalSteps}格</span>
                  <span className="text-rose-200">{hpShort}</span>
                </span>
              </span>
            </button>
          );
        })}
      </aside>

      {/* Desktop (>= lg): Full Vertical Climbing Leaderboard (preserved intact) */}
      <aside className={`roster wood-panel hidden min-w-0 flex-col rounded-2xl lg:flex ${isCompact ? 'p-1.5' : 'p-2'}`}>
      <div className={`hidden shrink-0 items-center justify-between border-b border-[#b8925e]/25 px-1.5 text-xs font-black text-[#e6cca0] lg:flex ${isCompact ? 'pb-1' : 'pb-1.5'}`}>
        <span className="inline-flex items-center gap-1.5">
          <span>攀登榜 · {view.players.filter(p => p.isAlive).length}/{view.players.length}</span>
          <span className="rounded bg-[#b8925e]/20 px-1.5 py-[1px] text-[10px] font-bold text-[#d8b47c]">
            终点 {goalSteps} 格
          </span>
        </span>
        <Eye size={14}/>
      </div>
      {/* Fixed-height selection hint / idle tip bar so starting a card drag NEVER shifts seat cards vertically */}
      <div
        className={`hidden shrink-0 items-center rounded-lg border px-2 transition-colors lg:flex ${
          isCompact ? 'mt-1 h-6 text-[10.5px]' : 'mt-1.5 h-7 text-[11px]'
        } ${
          prompt
            ? 'border-rose-300/65 bg-rose-950/95 font-black text-rose-100 shadow-inner'
            : 'border-[#b8925e]/20 bg-black/25 font-medium text-stone-400'
        }`}
        title={prompt ? `正在选择【${prompt}】的目标` : '点击任意玩家查看情报档案或花 2 元宝指认身份'}
      >
        <span className="truncate">
          {prompt
            ? `🎯 ${prompt} · ${isDraggingCard ? '拖到对手松手' : '选择对手'}`
            : '👁️ 点头像查情报 · 2元宝指认身份'}
        </span>
      </div>
      <div
        className={`flex min-h-0 flex-1 gap-2 overflow-x-auto pb-0.5 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:pr-0.5 ${
          isCompact ? 'lg:mt-1 lg:gap-1' : 'lg:mt-1.5 lg:gap-2'
        }`}
      >
      {rankedList.map(({ player: p, rank, isLeader }) => {
        const mine = me?.playerId === p.id;
        const operating = turn.operatingSet.has(p.id);
        const opBadge = turn.seatBadge(p.id);
        const eligible = !!prompt && !mine && p.isAlive;
        const isLocked = eligible && hoveredTargetId === p.id;
        const isFxCaster = Boolean(fxBeam && fxBeam.fromPlayerId === p.id);
        const isFxTarget = Boolean(
          fxBeam &&
            ((fxBeam.targetScope !== 'self' &&
              fxBeam.targetScope !== 'all' &&
              fxBeam.toPlayerId === p.id &&
              fxBeam.toPlayerId !== fxBeam.fromPlayerId) ||
              fxBeam.extraTargetIds?.includes(p.id) ||
              (fxBeam.targetScope === 'all' && fxBeam.fromPlayerId !== p.id && p.isAlive)),
        );
        const knownRole = p.revealedRoleId ?? me?.inspectedRoles[p.id];
        const excludedCount = !mine && !knownRole ? collectExcludedRoles(p).size : 0;
        const pawnStyle = styleMap.get(p.id)!;
        const soften = p.isAlive && isSingleActor && !operating && !eligible && !isFxCaster && !isFxTarget;
        const opIcon =
          opBadge === '防御中' ? '🛡️' : opBadge === '作答中' ? '🚨' : opBadge === '思考中' ? '🌙' : opBadge === '决策中' ? '⛩️' : null;
        const statusText = status(p);

        const inlinePill = isLocked ? (
          <span className="shrink-0 rounded-full bg-amber-300 px-1.5 py-[1px] text-[9px] font-black leading-tight text-stone-950 shadow">
            {isDraggingCard ? '松手释放' : '锁定'}
          </span>
        ) : (isFxCaster || isFxTarget) && fxBeam ? (
          <span
            className="shrink-0 rounded-full border border-black/40 px-1.5 py-[1px] text-[9px] font-black leading-tight text-stone-950 shadow"
            style={{ backgroundColor: isFxTarget ? fxBeam.accentHex : '#fde047' }}
          >
            {isFxCaster && fxBeam.targetScope === 'self'
              ? `${fxBeam.icon} 生效`
              : isFxCaster
                ? `${fxBeam.icon} 出牌`
                : `${fxBeam.icon} 目标`}
          </span>
        ) : operating && opBadge ? (
          <span
            className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border px-1.5 py-[1px] font-black leading-none shadow-sm ${
              isCompact ? 'text-[9px]' : 'text-[9.5px]'
            } ${
              mine
                ? 'border-stone-950/60 bg-gradient-to-r from-yellow-200 to-amber-400 text-stone-950'
                : opBadge === '防御中' || opBadge === '作答中'
                  ? 'border-rose-200/80 bg-rose-600 text-white'
                  : opBadge === '思考中'
                    ? 'border-indigo-200/80 bg-indigo-500 text-white'
                    : opBadge === '决策中'
                      ? 'border-purple-200/80 bg-purple-600 text-white'
                      : 'border-amber-100/80 bg-amber-400 text-stone-950'
            }`}
          >
            {opIcon ?? <Zap className="h-2.5 w-2.5 shrink-0 fill-current" />}
            <span>{opBadge}</span>
          </span>
        ) : null;

        return (
          <button key={p.id}
            ref={(el) => {
              if (el) seatRefs.current.set(p.id, el);
              else seatRefs.current.delete(p.id);
            }}
            data-drop-player-id={eligible ? p.id : undefined}
            data-operating={operating ? 'true' : undefined}
            data-rank={rank ?? 'ghost'}
            data-position={p.position + 1}
            aria-current={operating ? 'step' : undefined}
            title={eligible ? `第 ${rank ?? '-'} 名 · 第 ${p.position + 1}/${goalSteps} 格 · 选择目标（${pawnStyle.label}）` : `${rank ? `第 ${rank} 名 · ` : ''}第 ${p.position + 1}/${goalSteps} 格 · ${operating && opBadge ? `【${opBadge}】` : ''}查看情报、推理笔记与身份指认 · 棋子：${pawnStyle.label}`}
            disabled={!!prompt && !eligible}
            onMouseEnter={() => { if (eligible && !isDraggingCard) onHoverTarget?.(p.id); }}
            onMouseLeave={() => { if (!isDraggingCard && hoveredTargetId === p.id) onHoverTarget?.(null); }}
            className={`seat relative flex shrink-0 items-center rounded-xl border text-left text-xs transition ${
              isCompact ? 'seat-compact gap-1.5 px-1.5 py-1' : 'gap-2 p-2'
            } ${
              isLocked
                ? 'border-amber-300 bg-rose-700/80 ring-2 ring-amber-300 shadow-[0_0_16px_rgba(250,204,21,0.5)]'
                : eligible
                  ? 'border-rose-400 bg-rose-950/75 ring-1 ring-rose-300'
                  : isFxTarget
                    ? 'border-rose-400 bg-rose-950/65 ring-2 ring-rose-400/80'
                    : isFxCaster
                      ? 'border-amber-300 bg-amber-900/45 ring-2 ring-amber-300/75'
                      : operating && mine
                        ? 'seat-operating-me z-[2] border-2 border-yellow-200 bg-gradient-to-r from-amber-400/40 via-amber-500/25 to-cyan-900/35'
                        : operating
                          ? 'seat-operating-other z-[2] border-2 border-amber-300 bg-gradient-to-r from-amber-500/35 via-amber-700/20 to-amber-950/45'
                          : mine
                            ? 'border-sky-300/55 bg-gradient-to-r from-sky-500/18 to-[#0e1b2a]/70 ring-1 ring-sky-300/35'
                            : isLeader
                              ? 'border-amber-300/50 bg-gradient-to-r from-amber-500/12 to-[#0d141f]/80'
                              : 'border-[#b8925e]/22 bg-[#0d141f]/75'
            } ${!p.isAlive ? 'opacity-55' : soften ? 'opacity-75' : ''}`}
            onClick={() => eligible ? pick(p) : setOpened(p.id)}>
            {operating && !isLocked && (
              <span
                className="pointer-events-none absolute inset-y-1 left-0.5 w-1 rounded-full"
                style={{ backgroundColor: mine ? '#fef08a' : p.colorHex }}
                aria-hidden="true"
              />
            )}
            <span
              className={`avatar relative shrink-0 ${mine ? 'avatar-me' : ''}`}
              style={{ backgroundColor: p.colorHex }}
              aria-hidden="true"
            >
              <PawnPortraitSvg styleId={pawnStyle.id} colorHex={p.colorHex} avatarUrl={p.avatarUrl} className="h-[88%] w-[88%]" />
              {p.isHost && <Crown className="absolute -left-0.5 -top-0.5 fill-amber-400 text-amber-200 drop-shadow" size={11}/>}
            </span>
            <span className="min-w-0 flex-1">
              {/* Row 1: Rank + Name + Inline Operating/Turn Pill (kept strictly INSIDE card bounds!) */}
              <span className="flex min-w-0 items-center gap-1">
                <RankBadge rank={rank} isAlive={p.isAlive} isLeader={isLeader} />
                <span className={`min-w-0 flex-1 truncate font-bold text-stone-100 ${isCompact ? 'text-[11px] leading-none' : 'text-xs leading-tight'}`}>
                  {p.name}
                  {mine
                    ? operating
                      ? ''
                      : ' · 我'
                    : p.isBot && !p.name.startsWith('AI')
                      ? ' · AI'
                      : ''}
                </span>
                {inlinePill}
              </span>
              {/* Row 2: Hearts + Self Gold (compact) + Dynamic Step Progress (guaranteed non-overlapping on 4p & 6-8p) */}
              <span className={`flex min-w-0 items-center justify-between gap-1 ${isCompact ? 'mt-1' : 'mt-1.5'}`}>
                <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                  <HealthHearts hp={p.hp} maxHp={p.maxHp} health={p.health} size={isCompact ? '2xs' : 'xs'} />
                  {isCompact && mine && (
                    <span
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-300/65 bg-amber-400/20 px-1 py-[0.5px] font-mono text-[9.5px] font-black leading-none text-yellow-200"
                      title={`你当前拥有 ${p.gold} 颗金元宝`}
                    >
                      <GoldIngotIcon className="h-2.5 w-2.5" />
                      {p.gold}
                    </span>
                  )}
                </span>
                <span
                  title={`第 ${p.position + 1}/${goalSteps} 格`}
                  className={`shrink-0 whitespace-nowrap rounded-md border font-mono font-black leading-tight ${
                    isCompact ? 'px-1 py-[0.5px] text-[10px]' : 'px-1.5 py-[0.5px] text-[10px]'
                  } ${
                    isLeader
                      ? 'border-amber-300/75 bg-amber-400/20 text-yellow-200'
                      : 'border-sky-300/35 bg-sky-950/60 text-sky-200'
                  }`}
                >
                  第{p.position + 1}/{goalSteps}格
                </span>
              </span>
              {/* Row 3: Compact single-line intel/status or spacious non-compact footer */}
              {isCompact ? (
                (knownRole || excludedCount > 0 || statusText) && (
                  <span className="mt-0.5 flex items-center gap-1 truncate text-[9.5px] leading-none">
                    {!mine && knownRole && (
                      <span className="shrink-0 font-bold text-teal-300">✓{ROLE_DEFINITIONS[knownRole].name}</span>
                    )}
                    {!mine && !knownRole && excludedCount > 0 && (
                      <span className="shrink-0 text-cyan-300">🔍排{excludedCount}</span>
                    )}
                    {statusText && <span className="truncate text-sky-200/95">{statusText}</span>}
                  </span>
                )
              ) : (
                <>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                    {mine && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full border border-amber-300/75 bg-amber-400/20 px-2 py-[1px] font-mono text-[11px] font-black text-yellow-200 shadow-[0_0_8px_rgba(251,191,36,0.25)]"
                        title={`你当前拥有 ${p.gold} 颗金元宝`}
                      >
                        <GoldIngotIcon className="h-3.5 w-3.5" />
                        {p.gold} 元宝
                      </span>
                    )}
                    <span className="truncate">{SPIRE_TIERS[tileWorldPose(p.position).tierIndex].name}</span>
                  </span>
                  {!mine && knownRole && (
                    <span className="mt-0.5 block text-[10px] font-bold text-teal-300">✓ {ROLE_DEFINITIONS[knownRole].name}</span>
                  )}
                  {!mine && !knownRole && excludedCount > 0 && (
                    <span className="mt-0.5 block text-[10px] text-cyan-300">🔍 已排雷 {excludedCount} 项</span>
                  )}
                  {statusText && <span className="mt-0.5 block truncate text-[10px] text-sky-200">{statusText}</span>}
                </>
              )}
            </span>
          </button>
        );
      })}
      </div>
      </aside>
      {detail && <Dossier key={detail.id} view={view} p={detail} close={() => setOpened('')}/>}
    </>
  );
}

type HistoryData = Pick<ClientGameView, 'logs' | 'chat'>;

function Archive({ view, close, initial }: ViewProps & { close: () => void; initial: keyof HistoryData }) {
  const fetchHistory = useGameStore(s => s.fetchHistory);
  const [tab, setTab] = useState(initial);
  const [history, setHistory] = useState<HistoryData | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void fetchHistory().then((data) => {
      if (!active) return;
      if (!data) setError(true);
      else setHistory(data);
    });
    return () => { active = false; };
  }, [fetchHistory]);
  const entries = new Map([...(history?.[tab] ?? []), ...view[tab]].map(item => [item.id, item]));
  return (
    <Drawer title="本局历史" close={close}>
      <div className="mb-3 flex gap-3">
        {(['logs', 'chat'] as const).map(t => <button key={t} className="rounded-lg px-3 py-1 aria-pressed:bg-amber-300/20 aria-pressed:text-amber-200"
          aria-pressed={tab === t} onClick={() => setTab(t)}>{t === 'logs' ? '展博战报' : '客厅聊天'}</button>)}
      </div>
      {error && <p>历史加载失败，暂时仅显示最近记录。</p>}
      {[...entries.values()].reverse().map(item => <p key={item.id} className="border-b border-white/10 py-3 text-xs leading-relaxed wrap-anywhere">
        <b className="text-amber-200">{'round' in item ? `第 ${item.round} 轮` : item.senderName}　</b>{item.text}
      </p>)}
    </Drawer>
  );
}

const LOG_TOKEN_RE =
  /(【[^】]+】|「[^」]+」|红警报|全局暗设禁词|全局禁词|暗设禁词|禁忌词|为什么|扣\s*\d+\s*血|HP\s*-\d+|阵亡|暴击|重创|天雷诛杀|暗黑裂隙|微醺|定身|\+\d+\s*(?:颗)?(?:金)?元宝|登顶印记|法力护盾|护盾|摸\s*\d+\s*张?牌|前进\s*\d+\s*格|后退\s*\d+\s*格|第\s*\d+\s*格|互换|潜行)/g;

const LOG_DANGER_RE = /^(红警报|全局暗设禁词|全局禁词|暗设禁词|禁忌词|为什么|扣\s*\d+\s*血|HP\s*-\d+|阵亡|暴击|重创|天雷诛杀|暗黑裂隙|微醺|定身)$/;
const LOG_REWARD_RE = /^(\+\d+\s*(?:颗)?(?:金)?元宝|登顶印记|法力护盾|护盾|摸\s*\d+\s*张?牌)$/;
const LOG_MOVE_RE = /^(前进\s*\d+\s*格|后退\s*\d+\s*格|第\s*\d+\s*格|互换|潜行)$/;

function renderHighlightedLogText(text: string): ReactNode {
  const parts = text.split(LOG_TOKEN_RE);
  if (parts.length === 1) return text;
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('【') || part.startsWith('「')) {
      return (
        <span key={idx} className="font-bold text-amber-200">
          {part}
        </span>
      );
    }
    if (LOG_DANGER_RE.test(part)) {
      return (
        <span key={idx} className="font-bold text-rose-300">
          {part}
        </span>
      );
    }
    if (LOG_REWARD_RE.test(part)) {
      return (
        <span key={idx} className="font-bold text-emerald-300">
          {part}
        </span>
      );
    }
    if (LOG_MOVE_RE.test(part)) {
      return (
        <span key={idx} className="font-semibold text-sky-300">
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function logToneStyle(tone: GameLogEntry['tone']): string {
  switch (tone) {
    case 'alarm':
      return 'border-red-400 bg-red-950/35 text-red-100';
    case 'danger':
      return 'border-rose-400/80 bg-rose-950/25 text-rose-100/95';
    case 'gold':
      return 'border-amber-400/80 bg-amber-950/20 text-amber-50';
    case 'night':
      return 'border-indigo-400/80 bg-indigo-950/25 text-indigo-100';
    case 'victory':
      return 'border-yellow-300 bg-yellow-950/30 text-yellow-100';
    default:
      return 'border-[#b8925e]/55 bg-black/20 text-slate-200';
  }
}

export function Feed({ view }: ViewProps) {
  const [tab, setTab] = useState<keyof HistoryData | null>(null);
  const [text, setText] = useState('');
  const [chatOverride, setChatOverride] = useState<boolean | null>(null);
  const sendChat = useGameStore(s => s.sendChat);
  const chat = useRef<HTMLDivElement>(null);
  const seenChatCountRef = useRef(view.chat.length);

  const humanCount = useMemo(
    () => view.players.filter((p) => !p.isBot).length,
    [view.players],
  );
  const isSoloOrAiOnly = humanCount <= 1;
  const isChatCollapsed = chatOverride ?? isSoloOrAiOnly;

  useEffect(() => {
    setChatOverride(null);
    seenChatCountRef.current = view.chat.length;
  }, [view.roomCode]);

  useEffect(() => {
    if (!isChatCollapsed) {
      seenChatCountRef.current = view.chat.length;
      if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
    }
  }, [view.chat.at(-1)?.id, view.chat.length, isChatCollapsed]);

  const unreadChatCount = isChatCollapsed
    ? Math.max(0, view.chat.length - seenChatCountRef.current)
    : 0;
  const recentLogs = useMemo(() => view.logs.slice(-20).reverse(), [view.logs]);

  return (
    <aside className="wood-panel feed hidden min-w-0 flex-col overflow-hidden rounded-2xl text-xs text-slate-200 lg:flex">
      {/* Battle Log Panel: ~62% height (or full height when chat is collapsed in solo/AI games) */}
      <div className={`flex min-h-0 flex-col ${isChatCollapsed ? 'flex-1' : 'basis-[62%]'}`}>
        <div className="feed-heading shrink-0">
          <ScrollText size={15}/>
          <span>展博战报</span>
          <span className="rounded bg-white/10 px-1.5 py-[1px] font-mono text-[10px] font-bold text-amber-200/80">
            近{recentLogs.length}条
          </span>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-amber-200/90 transition hover:bg-white/10"
          >
            <History size={13}/> 全部
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2.5 pb-2">
          {recentLogs.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-stone-400">对局即将开始，战报将实时播报…</p>
          ) : (
            recentLogs.map((l) => (
              <div
                key={l.id}
                className={`rounded-r-lg border-l-2 px-2 py-1 text-[11.5px] leading-relaxed wrap-anywhere ${logToneStyle(l.tone)}`}
              >
                <span className="mr-1.5 inline-block rounded bg-black/35 px-1 py-[0.5px] font-mono text-[9.5px] font-bold text-amber-300/85">
                  R{l.round}
                </span>
                {renderHighlightedLogText(l.text)}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Chat Panel: ~38% height in multiplayer, collapsed by default into compact expandable bar in solo/AI matches */}
      {isChatCollapsed ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-500/25 bg-black/30 px-3 py-2">
          <button
            type="button"
            onClick={() => setChatOverride(false)}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-bold text-[#d8b47c] hover:text-amber-200"
          >
            <MessageCircle size={14} className="shrink-0" />
            <span className="truncate">客厅聊天</span>
            <span className="rounded bg-white/10 px-1.5 py-[1px] font-mono text-[10px] text-slate-300">
              {view.chat.length}
            </span>
            {unreadChatCount > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-[1px] text-[10px] font-black text-white">
                +{unreadChatCount}
              </span>
            )}
            <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-slate-400">
              展开 <ChevronUp size={13} />
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('chat')}
            className="shrink-0 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
          >
            历史
          </button>
        </div>
      ) : (
        <div className="flex min-h-0 basis-[38%] flex-col border-t border-slate-500/25">
          <div className="feed-heading shrink-0">
            <MessageCircle size={15}/>
            <span>客厅聊天</span>
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTab('chat')}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-amber-200/90 transition hover:bg-white/10"
              >
                <History size={13}/> 历史
              </button>
              <button
                type="button"
                aria-label="收起聊天"
                title="收起聊天栏，扩大战报视野"
                onClick={() => setChatOverride(true)}
                className="rounded-md p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <ChevronDown size={14}/>
              </button>
            </div>
          </div>
          <div ref={chat} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-2 leading-relaxed wrap-anywhere">
            {!view.chat.length && (
              <span className="text-[11px] text-stone-400">
                聊聊谁最可疑？（小心全员暗设的 {view.activeTabooKeywordCount} 个全局禁词！）
              </span>
            )}
            {view.chat.map(c => <p key={c.id} className={c.triggeredAlarm ? 'text-rose-300' : ''}>
              <b style={{ color: view.players.find(p => p.id === c.senderId)?.colorHex }}>{c.senderName}　</b>{c.text}
            </p>)}
          </div>
          {!view.isSpectator && (
            <div className="shrink-0 border-t border-white/10 px-2 pt-1.5 pb-2">
              {view.me?.isChatMuted ? (
                <div className="rounded-lg border border-purple-400/45 bg-purple-950/60 px-2.5 py-2 text-center text-[11px] font-bold text-purple-200">
                  🔇 你中了鬼火【封口咒】，本轮暂时禁言，无法发送聊天消息！
                </div>
              ) : (
                <>
                  <div className="mb-1.5 flex flex-wrap gap-1">
                    {(view.me?.isMutedByRole
                      ? ['👀', '🙏', '🔥', '👻']
                      : ['⚡ 快点出牌呀', '🏳️ 别打我', '🕳️ 前面有坑!', '🍿 吃瓜看戏']
                    ).map((quick) => (
                      <button
                        key={quick}
                        type="button"
                        onClick={() => void sendChat(quick)}
                        className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-amber-100/85 hover:bg-white/15"
                      >
                        {quick}
                      </button>
                    ))}
                  </div>
                  <form className="flex gap-1" onSubmit={async e => {
                    e.preventDefault();
                    if (text.trim() && await sendChat(text.trim())) setText('');
                  }}>
                    <input aria-label="聊天消息" maxLength={120} value={text} onChange={e => setText(e.target.value)}
                      placeholder={view.me?.isMutedByRole ? '只能发表情' : '说点什么…'}
                      className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/30 px-2 py-1"/>
                    <button aria-label="发送消息" className="btn-tactile btn-tactile-amber rounded-lg p-2"><Send size={14}/></button>
                  </form>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {tab && <Archive initial={tab} close={() => setTab(null)} view={view}/>}
    </aside>
  );
}

/**
 * Mobile (< lg) floating corner button + slide-up Battle Log / Chat drawer
 * so the 320px feed never gets wedged between the board and the hand dock.
 */
export function MobileFeedDrawer({ view, hidden = false }: ViewProps & { hidden?: boolean }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<keyof HistoryData>('logs');
  const [archiveTab, setArchiveTab] = useState<keyof HistoryData | null>(null);
  const [text, setText] = useState('');
  const sendChat = useGameStore((s) => s.sendChat);
  const chatBoxRef = useRef<HTMLDivElement>(null);
  const seenLogCountRef = useRef(view.logs.length);
  const seenChatCountRef = useRef(view.chat.length);

  useEffect(() => {
    seenLogCountRef.current = view.logs.length;
    seenChatCountRef.current = view.chat.length;
    setDrawerOpen(false);
  }, [view.roomCode]);

  useEffect(() => {
    if (!drawerOpen) return;
    if (activeTab === 'logs') {
      seenLogCountRef.current = view.logs.length;
    } else {
      seenChatCountRef.current = view.chat.length;
      if (chatBoxRef.current) {
        chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
      }
    }
  }, [drawerOpen, activeTab, view.logs.length, view.chat.length]);

  const unreadLogs = drawerOpen && activeTab === 'logs'
    ? 0
    : Math.max(0, view.logs.length - seenLogCountRef.current);
  const unreadChat = drawerOpen && activeTab === 'chat'
    ? 0
    : Math.max(0, view.chat.length - seenChatCountRef.current);
  const totalUnread = unreadLogs + unreadChat;
  const recentLogs = useMemo(() => view.logs.slice(-20).reverse(), [view.logs]);

  return (
    <>
      {!hidden && (
        <button
          type="button"
          onClick={() => {
            if (unreadChat > 0 && unreadLogs === 0) setActiveTab('chat');
            setDrawerOpen(true);
          }}
          aria-label="打开战报与聊天抽屉"
          className="ornate-panel absolute right-2.5 top-12 z-[22] inline-flex items-center gap-1 whitespace-nowrap rounded-full border-[#d8b47c]/65 bg-[#0e1724]/92 px-2.5 py-1.5 text-[11px] font-black text-[#f3dfb8] shadow-xl backdrop-blur-md transition active:scale-95 lg:hidden"
        >
          <ScrollText className="h-3.5 w-3.5 text-amber-300" />
          <span>战报/聊天</span>
          {totalUnread > 0 && (
            <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9.5px] font-black text-white shadow-[0_0_8px_rgba(244,63,94,0.85)]">
              {totalUnread > 9 ? '9+' : totalUnread}
            </span>
          )}
        </button>
      )}

      {drawerOpen && (
        <div
          className="fixed inset-0 z-[50] flex items-end bg-black/55 lg:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDrawerOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="展博战报与客厅聊天"
            className="wood-panel flex max-h-[76dvh] w-full max-w-full flex-col overflow-hidden rounded-t-3xl border-x-0 border-b-0 text-xs text-slate-200 shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={activeTab === 'logs'}
                  onClick={() => setActiveTab('logs')}
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                    activeTab === 'logs'
                      ? 'bg-amber-400/25 text-amber-200 ring-1 ring-amber-300/60'
                      : 'bg-white/5 text-slate-300'
                  }`}
                >
                  <ScrollText size={14} /> 展博战报
                  {unreadLogs > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 text-[9.5px] text-white">
                      {unreadLogs}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-pressed={activeTab === 'chat'}
                  onClick={() => setActiveTab('chat')}
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                    activeTab === 'chat'
                      ? 'bg-amber-400/25 text-amber-200 ring-1 ring-amber-300/60'
                      : 'bg-white/5 text-slate-300'
                  }`}
                >
                  <MessageCircle size={14} /> 客厅聊天
                  {unreadChat > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 text-[9.5px] text-white">
                      {unreadChat}
                    </span>
                  )}
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setArchiveTab(activeTab)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-bold text-amber-200"
                >
                  <History size={13} /> 全部
                </button>
                <button
                  type="button"
                  aria-label="关闭战报与聊天"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {activeTab === 'logs' ? (
              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-2.5">
                {recentLogs.length === 0 ? (
                  <p className="py-6 text-center text-stone-400">对局即将开始，战报将实时播报…</p>
                ) : (
                  recentLogs.map((l) => (
                    <div
                      key={l.id}
                      className={`rounded-r-lg border-l-2 px-2.5 py-1.5 text-xs leading-relaxed wrap-anywhere ${logToneStyle(l.tone)}`}
                    >
                      <span className="mr-1.5 inline-block rounded bg-black/35 px-1 py-[0.5px] font-mono text-[10px] font-bold text-amber-300/85">
                        R{l.round}
                      </span>
                      {renderHighlightedLogText(l.text)}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col">
                <div
                  ref={chatBoxRef}
                  className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2.5 leading-relaxed wrap-anywhere"
                >
                  {!view.chat.length && (
                    <p className="py-6 text-center text-stone-400">
                      聊聊谁最可疑？（小心全员暗设的 {view.activeTabooKeywordCount} 个全局禁词！）
                    </p>
                  )}
                  {view.chat.map((c) => (
                    <p key={c.id} className={c.triggeredAlarm ? 'text-rose-300' : ''}>
                      <b style={{ color: view.players.find((p) => p.id === c.senderId)?.colorHex }}>
                        {c.senderName}　
                      </b>
                      {c.text}
                    </p>
                  ))}
                </div>
                {!view.isSpectator && (
                  <div className="shrink-0 border-t border-white/10 px-3 pb-3 pt-2">
                    {view.me?.isChatMuted ? (
                      <div className="rounded-lg border border-purple-400/45 bg-purple-950/60 px-2.5 py-2 text-center text-xs font-bold text-purple-200">
                        🔇 你中了鬼火【封口咒】，本轮暂时禁言，无法发送聊天消息！
                      </div>
                    ) : (
                      <>
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {(view.me?.isMutedByRole
                            ? ['👀', '🙏', '🔥', '👻']
                            : ['⚡ 快点出牌呀', '🏳️ 别打我', '🕳️ 前面有坑!', '🍿 吃瓜看戏']
                          ).map((quick) => (
                            <button
                              key={quick}
                              type="button"
                              onClick={() => void sendChat(quick)}
                              className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-amber-100 active:bg-white/20"
                            >
                              {quick}
                            </button>
                          ))}
                        </div>
                        <form
                          className="flex gap-1.5"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (text.trim() && (await sendChat(text.trim()))) setText('');
                          }}
                        >
                          <input
                            aria-label="聊天消息"
                            maxLength={120}
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            placeholder={view.me?.isMutedByRole ? '只能发表情' : '说点什么…'}
                            className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-white/15 bg-black/35 px-3 text-xs"
                          />
                          <button
                            aria-label="发送消息"
                            className="btn-tactile btn-tactile-amber flex min-h-[40px] min-w-[44px] items-center justify-center rounded-xl px-3"
                          >
                            <Send size={15} />
                          </button>
                        </form>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
      {archiveTab && <Archive initial={archiveTab} close={() => setArchiveTab(null)} view={view} />}
    </>
  );
}

export function TableMenu({
  view,
  compact = false,
  muted,
  onToggleMute,
  onLeaveRoom,
}: ViewProps & {
  compact?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  onLeaveRoom?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const { sendAction, setShowGuideModal, avatarUrl, avatarUploading, uploadAvatar, clearAvatar } = useGameStore();
  const mePlayer = view.players.find(p => p.id === view.me?.playerId);
  const host = Boolean(mePlayer?.isHost);
  return (
    <>
      <button
        type="button"
        aria-label="打开牌桌菜单"
        className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#b8925e]/40 bg-[#121a24] font-bold text-[#efd8b0] hover:border-[#d8b47c] hover:bg-[#1c2735] ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
        }`}
        onClick={() => setOpen(true)}
      >
        <Menu size={compact ? 14 : 16}/> 菜单
      </button>
      {open && <Drawer title="牌桌菜单" close={() => setOpen(false)}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#b8925e]/30 bg-black/30 px-3 py-2 text-xs">
          <span className="font-mono font-black text-amber-200">房号 {view.roomCode}</span>
          <span className="text-slate-300">
            牌堆 {view.deckCount} · {view.turnDirection === 1 ? '↻ 顺时针' : '↺ 逆时针'}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setOpen(false); setShowGuideModal(true); }}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 py-2 font-bold text-amber-200 hover:bg-amber-500/25"
          >
            <BookOpen size={15}/> 玩法图鉴
          </button>
          {onToggleMute && (
            <button
              type="button"
              onClick={onToggleMute}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-500/45 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
            >
              {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              {muted ? '开启音效' : '静音'}
            </button>
          )}
          {onLeaveRoom && (
            <button
              type="button"
              onClick={() => { setOpen(false); onLeaveRoom(); }}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-950/40 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-900/50"
            >
              <LogOut size={14} /> 退出
            </button>
          )}
        </div>

        {view.roleComposition.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-400/25 bg-black/30 p-3">
            <div className="mb-1.5 text-xs font-bold text-amber-200">🎭 本局职业配置（{view.players.length}人）</div>
            <div className="flex flex-wrap gap-1.5">
              {view.roleComposition.map((entry) => {
                const def = ROLE_DEFINITIONS[entry.roleId];
                return (
                  <span
                    key={entry.roleId}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                      entry.count > 1
                        ? 'border-rose-300/75 bg-rose-500/25 text-rose-100'
                        : 'border-white/15 bg-black/35 text-slate-200'
                    }`}
                  >
                    <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: def.badgeColor }} />
                    {def.name} ×{entry.count}
                  </span>
                );
              })}
            </div>
          </div>
        )}
        {mePlayer && (
          <div className="mt-5 rounded-xl border border-amber-400/25 bg-black/30 p-3">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                await uploadAvatar(f, mePlayer.name);
              }}
            />
            <div className="mb-2 text-xs font-bold text-amber-200">我的头像（永久保存）</div>
            <div className="flex items-center gap-3">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-amber-300/60 text-sm font-black text-white"
                style={{ backgroundColor: mePlayer.colorHex }}
              >
                {mePlayer.avatarUrl || avatarUrl ? (
                  <img src={mePlayer.avatarUrl ?? avatarUrl ?? ''} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span>{mePlayer.name.slice(0, 1)}</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={avatarUploading}
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  <Camera size={14} /> {avatarUploading ? '上传中…' : '上传/更换头像'}
                </button>
                {(mePlayer.avatarUrl || avatarUrl) && (
                  <button
                    type="button"
                    disabled={avatarUploading}
                    onClick={() => void clearAvatar(mePlayer.name)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-stone-300 hover:bg-white/10 disabled:opacity-50"
                  >
                    <Trash2 size={13} /> 恢复默认
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        {host && view.players.some(p => p.isBot) && <>
          <h3 className="mt-6 mb-2">AI 调速</h3>
          <div className="grid grid-cols-4 gap-2">
            {(['paused','slow','normal','fast'] as const).map((speed, i) => <button key={speed}
              aria-pressed={speed === view.config.botSpeed}
              className="rounded-lg bg-white/10 py-2 aria-pressed:bg-amber-300 aria-pressed:text-stone-950"
              onClick={() => { sendAction({ type: 'SET_BOT_SPEED', speed }); setOpen(false); }}>
              {['暂停', '慢速', '标准', '极速'][i]}
            </button>)}
          </div>
        </>}
        {host && view.config.enableSandbox && <>
          <h3 className="mt-6 mb-2">沙盒工具</h3>
          <div className="grid grid-cols-2 gap-2">
            {(['ADD_GOLD','FORCE_NIGHT','OPEN_BRIBE_PACT','showdown','uno_bomb','bacardi_guess'] as const).map((cmd, i) =>
              <button key={cmd} className="rounded-lg border border-white/20 py-2 hover:bg-white/10" onClick={() => {
                sendAction(cmd === 'ADD_GOLD' || cmd === 'FORCE_NIGHT' || cmd === 'OPEN_BRIBE_PACT'
                  ? { type: 'SANDBOX_CMD', cmd } : { type: 'SANDBOX_CMD', cmd: 'TRIGGER_FINALE', finaleId: cmd });
                setOpen(false);
              }}>{['+5 元宝','进入黑夜','暗拍与契约','极速梭哈','UNO 炸弹','冰锐盲猜'][i]}</button>)}
          </div>
        </>}
      </Drawer>}
    </>
  );
}
