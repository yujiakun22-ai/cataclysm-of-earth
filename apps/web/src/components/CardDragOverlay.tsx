import { useMemo, type CSSProperties } from 'react';
import { Crosshair, Crown, Sparkles, X } from 'lucide-react';
import {
  DARE_CONTRACTS,
  HIDDEN_ATTACK_POOL,
  type CardInstance,
  type ClientGameView,
  type DareContractId,
  type HiddenAttackId,
  type PlayerPublicView,
} from '@cataclysm/shared';
import { buildPawnStyleMap } from '../canvas/pawnStyles';
import { PawnPortraitSvg } from '../canvas/PawnAvatarSvg';
import { CardFaceArt, getCardShellClass } from './HandCard';
import { getCardAccentHex, getCardIcon, getSelfDropInfo, getTargetPreviewHint } from './cardActionMeta';
import { getStepDeltaVsSelf, HealthHearts, rankPlayersByProgress } from './playerIndicators';

export interface ActiveCardDrag {
  card: CardInstance;
  pointerId: number;
  originX: number;
  originY: number;
  pointerX: number;
  pointerY: number;
  snapX: number | null;
  snapY: number | null;
  hoveredTargetId: string | null;
  isOverSelfZone: boolean;
  movedDistance: number;
}

interface CardTargetTrayProps {
  view: ClientGameView;
  activeCard: CardInstance | null;
  selectedHiddenAttack: HiddenAttackId | null;
  selectedDareId: DareContractId | null;
  selectedProxyPlayerId?: string | null;
  isDragging: boolean;
  isOverSelfZone: boolean;
  hoveredTargetId: string | null;
  mobileAnchorTop?: number | null;
  onSelectProxy?: (playerId: string | null) => void;
  onHoverTarget: (playerId: string | null) => void;
  onPickPlayer: (player: PlayerPublicView) => void;
  onCancel: () => void;
}

function renderStatusChips(p: PlayerPublicView) {
  const chips: Array<{ key: string; label: string; cls: string }> = [];
  if (p.hasPactReflect) chips.push({ key: 'ref', label: '🔄反噬', cls: 'bg-fuchsia-500/30 text-fuchsia-100 border-fuchsia-300/60' });
  if (p.hasShield) chips.push({ key: 'shd', label: '🛡️护盾', cls: 'bg-sky-500/30 text-sky-100 border-sky-300/60' });
  if (p.isRooted) chips.push({ key: 'root', label: '⛓️定身', cls: 'bg-amber-500/30 text-amber-100 border-amber-300/60' });
  if (p.isTipsy) chips.push({ key: 'tip', label: '🍺微醺', cls: 'bg-rose-500/25 text-rose-100 border-rose-300/50' });
  if (p.isCursedDice) chips.push({ key: 'cur', label: '🎲异骰', cls: 'bg-purple-500/30 text-purple-100 border-purple-300/50' });
  if (p.dicePenalty && p.dicePenalty > 0) chips.push({ key: 'dpen', label: `👻骰-${p.dicePenalty}`, cls: 'bg-violet-500/30 text-violet-100 border-violet-300/50' });
  if (p.isChatMuted) chips.push({ key: 'mute', label: '🔇封口', cls: 'bg-fuchsia-500/30 text-fuchsia-100 border-fuchsia-300/50' });
  if (p.isSilencedCards) chips.push({ key: 'sil', label: '🤐禁牌', cls: 'bg-stone-500/35 text-stone-100 border-stone-300/50' });
  return chips;
}

export function CardTargetTray({
  view,
  activeCard,
  selectedHiddenAttack,
  selectedDareId,
  selectedProxyPlayerId = null,
  isDragging,
  isOverSelfZone,
  hoveredTargetId,
  mobileAnchorTop = null,
  onSelectProxy,
  onHoverTarget,
  onPickPlayer,
  onCancel,
}: CardTargetTrayProps) {
  const meId = view.me?.playerId ?? null;
  const ranked = useMemo(() => rankPlayersByProgress(view.players), [view.players]);
  const myEntry = meId ? ranked.byId.get(meId) ?? null : null;
  const selfPos = myEntry?.player.position ?? null;
  const goalSteps = Math.max(1, (view.config.goalTileIndex ?? 59) + 1);
  const aliveOpponents = useMemo(
    () =>
      ranked.rankedList
        .filter((entry) => entry.player.isAlive && entry.player.id !== meId),
    [ranked.rankedList, meId],
  );
  const styleMap = useMemo(() => buildPawnStyleMap(view.players), [view.players]);
  const mobileTrayStyle = useMemo<CSSProperties>(() => {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    if (typeof mobileAnchorTop === 'number' && mobileAnchorTop >= 210 && mobileAnchorTop <= vh + 40) {
      const bottomPx = Math.max(12, Math.round(vh - mobileAnchorTop + 10));
      const maxHeightPx = Math.max(196, Math.round(mobileAnchorTop - 20));
      return {
        '--mobile-tray-top': 'auto',
        '--mobile-tray-bottom': `${bottomPx}px`,
        '--mobile-tray-max-h': `${maxHeightPx}px`,
      } as CSSProperties;
    }
    return {
      '--mobile-tray-top': '10px',
      '--mobile-tray-bottom': 'auto',
      '--mobile-tray-max-h': '56dvh',
    } as CSSProperties;
  }, [mobileAnchorTop]);

  // Non-targeted card dragged upward -> show unmistakable self/global drop zone
  if (activeCard && !activeCard.requiresTarget && isDragging) {
    const info = getSelfDropInfo(activeCard, view);
    return (
      <div
        className="mobile-target-tray-shell pointer-events-none absolute inset-x-4 bottom-4 z-30 flex justify-center"
        style={mobileTrayStyle}
      >
        <div
          data-drop-zone="self"
          className={`target-tray-pop pointer-events-auto flex w-full max-w-lg flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-3.5 text-center backdrop-blur-md transition-all duration-150 sm:px-5 sm:py-4 ${
            isOverSelfZone ? 'scale-[1.03]' : 'opacity-95'
          }`}
          style={{
            borderColor: isOverSelfZone ? '#fde047' : info.accentHex,
            background: isOverSelfZone
              ? `linear-gradient(155deg, rgba(16, 48, 38, 0.94), rgba(14, 22, 34, 0.96))`
              : `linear-gradient(155deg, rgba(30, 22, 24, 0.92), rgba(13, 16, 30, 0.94))`,
            boxShadow: isOverSelfZone
              ? `0 0 36px ${info.accentHex}88, 0 18px 36px rgba(0,0,0,0.65)`
              : `0 0 22px ${info.accentHex}44, 0 14px 30px rgba(0,0,0,0.58)`,
          }}
        >
          <div className="flex items-center gap-2">
            <span className="text-xl leading-none">{info.icon}</span>
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-black text-stone-950"
              style={{ backgroundColor: isOverSelfZone ? '#fde047' : info.accentHex }}
            >
              {info.targetBadge}
            </span>
            <span className="text-sm font-black text-amber-50">【{activeCard.name}】</span>
          </div>
          <p className="text-xs font-bold text-amber-100/95">{info.effectHint}</p>
          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black transition ${
              isOverSelfZone
                ? 'bg-emerald-400 text-stone-950 shadow-[0_0_16px_rgba(52,211,153,0.75)]'
                : 'border border-amber-300/35 bg-black/45 text-amber-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isOverSelfZone ? '松手立即释放！' : `${info.scopeLabel}（拖回手牌区取消）`}
          </div>
        </div>
      </div>
    );
  }

  const pickSource = selectedDareId
    ? {
        type: 'dare' as const,
        id: selectedDareId,
        label: `大冒险·${DARE_CONTRACTS[selectedDareId].name}`,
        desc: DARE_CONTRACTS[selectedDareId].description,
        icon: '🔥',
        accentHex: '#f59e0b',
      }
    : selectedHiddenAttack && HIDDEN_ATTACK_POOL[selectedHiddenAttack].requiresTarget
      ? {
          type: 'hidden' as const,
          id: selectedHiddenAttack,
          label: `隐藏·${HIDDEN_ATTACK_POOL[selectedHiddenAttack].name}`,
          desc: HIDDEN_ATTACK_POOL[selectedHiddenAttack].description,
          icon: '🌑',
          accentHex: '#c084fc',
        }
      : activeCard && activeCard.requiresTarget
        ? {
            type: 'card' as const,
            card: activeCard,
            label: activeCard.name,
            desc: activeCard.shortDesc ?? activeCard.description,
            icon: getCardIcon(activeCard),
            accentHex: getCardAccentHex(activeCard),
          }
        : null;

  if (!pickSource) return null;

  const isBorrowKnife =
    pickSource.type === 'card' && pickSource.card.kind === 'stratagem_borrow_knife';
  const borrowProxyCandidates = isBorrowKnife ? aliveOpponents : [];
  const validSelectedProxy =
    isBorrowKnife && selectedProxyPlayerId
      ? aliveOpponents.find((entry) => entry.player.id === selectedProxyPlayerId)?.player ?? null
      : null;

  const hoveredEntry = hoveredTargetId
    ? aliveOpponents.find((entry) => entry.player.id === hoveredTargetId) ?? null
    : null;
  const hoveredPlayer = hoveredEntry?.player ?? null;

  return (
    <div
      className="mobile-target-tray-shell pointer-events-none absolute inset-x-2.5 bottom-3 z-30 flex justify-center sm:inset-x-4"
      style={mobileTrayStyle}
    >
      <div
        role="region"
        aria-label={`选择${pickSource.label}的使用对象`}
        className="mobile-target-tray-panel target-tray-pop pointer-events-auto w-full max-w-[960px] rounded-2xl border-2 px-2.5 py-2.5 shadow-2xl backdrop-blur-md sm:px-4 sm:py-3"
        style={{
          borderColor: hoveredPlayer ? '#fde047' : `${pickSource.accentHex}cc`,
          background:
            'linear-gradient(165deg, rgba(19, 28, 40, 0.96) 0%, rgba(10, 15, 23, 0.98) 100%)',
          boxShadow: hoveredPlayer
            ? `0 0 34px ${pickSource.accentHex}75, 0 18px 40px rgba(0,0,0,0.75)`
            : `0 0 24px ${pickSource.accentHex}42, 0 16px 36px rgba(0,0,0,0.7)`,
        }}
      >
        {/* Header bar */}
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black text-stone-950 shadow-sm"
              style={{ backgroundColor: pickSource.accentHex }}
            >
              <span>{pickSource.icon}</span>
              <span>{pickSource.label}</span>
            </span>
            <span className="text-xs font-black text-amber-100">
              {hoveredPlayer ? (
                <span className="inline-flex flex-wrap items-center gap-1 text-amber-300">
                  <Crosshair className="h-3.5 w-3.5 shrink-0" />
                  已锁定【{hoveredPlayer.name}】
                  {hoveredEntry?.rank ? `（第 ${hoveredEntry.rank} 名 · 第 ${hoveredPlayer.position + 1} 格）` : ''}
                  — {isDragging ? '松手立即释放！' : '点击立即释放！'}
                </span>
              ) : isDragging ? (
                <>
                  <span className="hidden lg:inline">按当前攀登排名排序 · 拖到目标卡片、左侧榜单或棋子上松手</span>
                  <span className="lg:hidden">拖到下方目标卡片或棋盘棋子上松手</span>
                </>
              ) : (
                <>
                  <span className="hidden lg:inline">按当前攀登排名排序 · 点击下方目标、棋子或左侧榜单（也可拖拽卡牌）</span>
                  <span className="lg:hidden">点击下方目标卡片或棋盘棋子释放</span>
                </>
              )}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {myEntry?.rank && (
              <span className="inline-flex rounded-full border border-sky-300/40 bg-sky-950/75 px-2 py-0.5 text-[10px] font-black text-sky-200 sm:px-2.5 sm:text-[11px]">
                你当前：第 {myEntry.rank} 名 · 第 {myEntry.player.position + 1} 格
              </span>
            )}
            {!isDragging ? (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-400/45 bg-black/45 px-2.5 py-1 text-[11px] font-bold text-stone-200 transition hover:border-amber-300 hover:bg-stone-800 hover:text-white"
              >
                <X className="h-3 w-3" /> 取消
              </button>
            ) : (
              <span className="hidden shrink-0 rounded-full border border-white/15 bg-black/40 px-2 py-0.5 text-[10px] font-bold text-stone-300 lg:inline-block">
                空白处松手保留选牌 · 右键或 Esc 取消
              </span>
            )}
          </div>
        </div>

        {/* Optional Borrow-a-Knife Tool-Player Picker Strip (1-tap default auto-proxy, zero mobile overflow) */}
        {isBorrowKnife && borrowProxyCandidates.length >= 2 && (
          <div className="mb-2.5 flex min-w-0 items-center gap-1.5 overflow-x-auto rounded-xl border border-rose-400/35 bg-rose-950/35 px-2 py-1.5 text-[11px]">
            <span className="shrink-0 whitespace-nowrap font-black text-rose-200">
              🗡️ 借谁的刀？
            </span>
            <button
              type="button"
              aria-pressed={!validSelectedProxy}
              onClick={() => onSelectProxy?.(null)}
              className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-1 text-[10.5px] font-black transition ${
                !validSelectedProxy
                  ? 'border-amber-200 bg-amber-400 text-stone-950 shadow-sm'
                  : 'border-white/15 bg-black/45 text-slate-300 hover:border-amber-300/60 hover:text-white'
              }`}
            >
              自动（领跑者）
            </button>
            {borrowProxyCandidates.map(({ player: p }) => {
              const picked = validSelectedProxy?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={picked}
                  onClick={() => onSelectProxy?.(picked ? null : p.id)}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1 text-[10.5px] font-bold transition ${
                    picked
                      ? 'border-rose-200 bg-rose-500 text-white shadow-[0_0_10px_rgba(244,63,94,0.65)]'
                      : 'border-white/15 bg-black/45 text-slate-200 hover:border-rose-300/60 hover:text-white'
                  }`}
                >
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-full border border-white/60"
                    style={{ backgroundColor: p.colorHex }}
                  />
                  <span className="max-w-[74px] truncate">{p.name}</span>
                </button>
              );
            })}
            <span className="ml-auto hidden shrink-0 whitespace-nowrap text-[10px] font-semibold text-rose-200/80 md:inline">
              目标弃牌时借刀方 +1元宝 +1牌
            </span>
          </div>
        )}

        {/* Eligible opponent target drop cards (sorted by live climbing rank) */}
        {aliveOpponents.length === 0 ? (
          <div className="rounded-xl bg-black/35 py-3 text-center text-xs font-bold text-stone-300">
            当前没有可指定的存活对手
          </div>
        ) : (
          <div className="grid grid-cols-2 items-stretch gap-1.5 sm:flex sm:flex-wrap sm:justify-center sm:gap-2">
            {aliveOpponents.map(({ player: opp, rank, isLeader }) => {
              const isHovered = hoveredTargetId === opp.id;
              const isSelectedProxy = Boolean(validSelectedProxy && validSelectedProxy.id === opp.id);
              const autoProxyForOpp = isBorrowKnife
                ? aliveOpponents
                    .map((entry) => entry.player)
                    .filter((p) => p.id !== opp.id)
                    .sort((a, b) => b.position - a.position || b.gold - a.gold)[0] ?? null
                : null;
              const effectiveProxy = isBorrowKnife
                ? validSelectedProxy && validSelectedProxy.id !== opp.id
                  ? validSelectedProxy
                  : autoProxyForOpp
                : null;
              const pawnStyle = styleMap.get(opp.id)!;
              const chips = renderStatusChips(opp);
              const delta = getStepDeltaVsSelf(opp.position, selfPos);
              const progressPct = Math.max(4, Math.min(100, Math.round(((opp.position + 1) / goalSteps) * 100)));
              const preview = getTargetPreviewHint(
                pickSource.type === 'card'
                  ? { type: 'card', card: pickSource.card }
                  : pickSource.type === 'hidden'
                    ? { type: 'hidden', id: pickSource.id }
                    : { type: 'dare', id: pickSource.id },
                opp,
                goalSteps,
                isBorrowKnife
                  ? {
                      proxyPlayerName: effectiveProxy?.name ?? null,
                      isSelectedProxy,
                    }
                  : undefined,
              );
              const previewCls =
                preview.tone === 'warn'
                  ? 'text-amber-200 bg-amber-500/20 border-amber-300/45'
                  : preview.tone === 'danger'
                    ? 'text-rose-100 bg-rose-500/25 border-rose-300/45'
                    : preview.tone === 'gold'
                      ? 'text-yellow-100 bg-yellow-500/20 border-yellow-300/45'
                      : 'text-sky-100 bg-sky-500/20 border-sky-300/45';

              const rankBannerCls =
                rank === 1 && isLeader
                  ? 'bg-gradient-to-r from-yellow-300 via-amber-300 to-amber-400 text-stone-950 border-b border-yellow-100/80'
                  : rank === 1
                    ? 'bg-amber-500/25 text-amber-100 border-b border-amber-300/40'
                    : rank === 2
                      ? 'bg-gradient-to-r from-slate-200/25 to-slate-400/15 text-slate-100 border-b border-slate-300/35'
                      : rank === 3
                        ? 'bg-gradient-to-r from-amber-700/45 to-amber-900/35 text-amber-100 border-b border-amber-500/40'
                        : 'bg-slate-800/80 text-slate-200 border-b border-slate-600/40';

              const rankLabel =
                rank === 1 && isLeader
                  ? '👑 第 1 名 · 领跑'
                  : rank === 1
                    ? '👑 第 1 名'
                    : rank === 2
                      ? '🥈 第 2 名'
                      : rank === 3
                        ? '🥉 第 3 名'
                        : `第 ${rank ?? '-'} 名`;

              return (
                <button
                  key={opp.id}
                  type="button"
                  data-drop-player-id={opp.id}
                  data-rank={rank ?? 'ghost'}
                  data-position={opp.position + 1}
                  onMouseEnter={() => {
                    if (!isDragging) onHoverTarget(opp.id);
                  }}
                  onMouseLeave={() => {
                    if (!isDragging && hoveredTargetId === opp.id) onHoverTarget(null);
                  }}
                  onClick={() => onPickPlayer(opp)}
                  className={`group relative flex min-w-0 w-full flex-col justify-between rounded-xl border-2 text-left transition-all duration-150 sm:w-auto sm:min-w-[164px] sm:max-w-[228px] sm:flex-1 ${
                    isHovered ? '-translate-y-1 scale-[1.03]' : 'hover:-translate-y-0.5'
                  }`}
                  style={{
                    borderColor: isHovered
                      ? '#fde047'
                      : isLeader
                        ? 'rgba(251, 191, 36, 0.85)'
                        : `${pickSource.accentHex}70`,
                    background: isHovered
                      ? `linear-gradient(155deg, ${pickSource.accentHex}38, rgba(18, 25, 36, 0.97))`
                      : isLeader
                        ? 'linear-gradient(160deg, rgba(42, 33, 18, 0.92), rgba(12, 16, 25, 0.96))'
                        : 'linear-gradient(155deg, rgba(16, 23, 34, 0.92), rgba(10, 14, 22, 0.96))',
                    boxShadow: isHovered
                      ? `0 0 22px ${pickSource.accentHex}90, inset 0 1px 0 rgba(255,255,255,0.45)`
                      : isLeader
                        ? '0 0 14px rgba(251, 191, 36, 0.25), 0 4px 12px rgba(0,0,0,0.45)'
                        : '0 4px 12px rgba(0,0,0,0.42)',
                  }}
                >
                  {isHovered && (
                    <span
                      className="absolute -top-3.5 right-2 z-20 rounded-full border border-stone-950 px-2 py-[1px] text-[9.5px] font-black leading-tight text-stone-950 shadow-md"
                      style={{ backgroundColor: '#fde047' }}
                    >
                      {isDragging ? '🎯 松手释放' : '🎯 点击释放'}
                    </span>
                  )}

                  {/* Prominent Live Climbing Rank Banner */}
                  <div className={`flex min-w-0 items-center justify-between gap-1 rounded-t-[10px] px-2 py-1 text-[10.5px] font-black sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${rankBannerCls}`}>
                    <span className="min-w-0 truncate">
                      {rankLabel}
                      {isSelectedProxy ? ' · 🗡️借刀方' : ''}
                    </span>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded px-1 py-[1px] font-mono text-[10px] font-black sm:px-1.5 sm:text-[11px] ${
                        rank === 1 && isLeader
                          ? 'bg-stone-950/85 text-yellow-200'
                          : 'bg-black/40 text-sky-200'
                      }`}
                    >
                      第{opp.position + 1}格
                    </span>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5 px-2 py-1.5 sm:px-2.5 sm:py-2">
                    {/* Avatar + Name + Hearts + Hand count */}
                    <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                      <span
                        className="avatar relative h-8 w-8 shrink-0 sm:h-9 sm:w-9"
                        style={{ backgroundColor: opp.colorHex }}
                        aria-hidden="true"
                      >
                        <PawnPortraitSvg styleId={pawnStyle.id} colorHex={opp.colorHex} avatarUrl={opp.avatarUrl} className="h-[88%] w-[88%]" />
                        {isLeader && (
                          <Crown
                            className="absolute -right-1.5 -top-2 fill-amber-400 text-amber-100 drop-shadow"
                            size={13}
                          />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center justify-between gap-1">
                          <span className="min-w-0 truncate text-[11.5px] font-black text-white sm:text-xs">{opp.name}</span>
                          <span className="shrink-0 font-mono text-[10px] font-bold text-slate-300">
                            🃏{opp.handCount}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1">
                          <HealthHearts hp={opp.hp} maxHp={opp.maxHp} health={opp.health} size="2xs" />
                        </div>
                      </div>
                    </div>

                    {/* Climbing progress bar + delta vs local player */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                        <span className="font-mono text-slate-400">
                          进度 {opp.position + 1}/{goalSteps}
                        </span>
                        {delta && (
                          <span
                            className={`rounded px-1.5 py-[0.5px] font-black ${
                              delta.tone === 'ahead'
                                ? 'bg-rose-500/25 text-rose-200'
                                : delta.tone === 'behind'
                                  ? 'bg-slate-700/70 text-slate-300'
                                  : 'bg-sky-500/20 text-sky-200'
                            }`}
                          >
                            {delta.tone === 'ahead' ? `▲ ${delta.text}` : delta.tone === 'behind' ? `▼ ${delta.text}` : `═ ${delta.text}`}
                          </span>
                        )}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90 ring-1 ring-white/10">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isLeader
                              ? 'bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-200'
                              : 'bg-gradient-to-r from-sky-600 to-cyan-300'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    {chips.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {chips.slice(0, 3).map((c) => (
                          <span
                            key={c.key}
                            className={`rounded border px-1 py-[1px] text-[9px] font-black leading-none ${c.cls}`}
                          >
                            {c.label}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className={`truncate rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${previewCls}`}>
                      {preview.text}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface CardDragGhostProps {
  drag: ActiveCardDrag;
  hoveredTarget: PlayerPublicView | null;
  hoveredRank?: number | null;
}

export function CardDragGhost({ drag, hoveredTarget, hoveredRank = null }: CardDragGhostProps) {
  const { card, originX, originY, pointerX, pointerY, snapX, snapY, isOverSelfZone } = drag;
  const accent = getCardAccentHex(card);
  const icon = getCardIcon(card);
  const shellCls = getCardShellClass(card.family);

  // Non-targeted card: float lifted card directly under pointer with tactile tilt
  if (!card.requiresTarget) {
    const tilt = Math.max(-14, Math.min(14, (pointerX - originX) * 0.045));
    const scale = isOverSelfZone ? 0.88 : 0.96;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const ghostX = Math.max(8, Math.min(vw - 124, pointerX - 58));
    const ghostY = Math.max(12, Math.min(vh - 168, pointerY - 122));
    return (
      <div className="pointer-events-none fixed inset-0 z-[58] overflow-hidden" aria-hidden="true">
        <div
          className="absolute left-0 top-0 opacity-95"
          style={{
            transform: `translate3d(${ghostX}px, ${ghostY}px, 0) rotate(${tilt}deg) scale(${scale})`,
            transformOrigin: 'center center',
            transition: 'filter 0.12s ease',
          }}
        >
          {isOverSelfZone && (
            <div className="mb-1.5 flex justify-center">
              <span className="whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-500 px-2.5 py-0.5 text-[11px] font-black text-stone-950 shadow-[0_0_16px_rgba(16,185,129,0.85)]">
                ✨ 松手释放
              </span>
            </div>
          )}
          <div
            className={`relative h-[156px] w-[116px] rounded-[13px] ${shellCls}`}
            style={{
              boxShadow: isOverSelfZone
                ? `0 0 32px ${accent}, 0 20px 38px rgba(0,0,0,0.75)`
                : `0 0 18px ${accent}99, 0 18px 34px rgba(0,0,0,0.72)`,
            }}
          >
            <CardFaceArt card={card} />
          </div>
        </div>
      </div>
    );
  }

  // Targeted card: lifted card anchored near slot + curved glowing SVG aiming arrow to pointer/snapped target
  const aimX = snapX ?? pointerX;
  const aimY = snapY ?? pointerY;
  const locked = Boolean(hoveredTarget);
  const strokeColor = locked ? '#fde047' : accent;

  const anchorX = originX;
  const anchorY = Math.max(120, originY - 26);
  const startX = anchorX;
  const startY = anchorY - 48;

  const dx = aimX - startX;
  const dy = aimY - startY;
  const dist = Math.hypot(dx, dy);
  const arcLift = Math.min(180, Math.max(48, dist * 0.28));
  const cx = (startX + aimX) * 0.5 + Math.max(-42, Math.min(42, -dx * 0.12));
  const cy = Math.min(startY, aimY) - arcLift;

  // Tangent angle at end of quadratic Bezier (t = 1) is direction (aim - control)
  const angleRad = Math.atan2(aimY - cy, aimX - cx);
  const angleDeg = (angleRad * 180) / Math.PI;
  const cardTilt = Math.max(-16, Math.min(16, (aimX - anchorX) * 0.04));

  const pathD = `M ${startX} ${startY} Q ${cx} ${cy} ${aimX} ${aimY}`;
  const badgeLeft =
    typeof window !== 'undefined' ? Math.max(96, Math.min(window.innerWidth - 96, aimX)) : aimX;
  const badgeTop = Math.max(28, aimY - (locked ? 76 : 44));

  return (
    <div className="pointer-events-none fixed inset-0 z-[58] overflow-hidden" aria-hidden="true">
      {/* Lifted card preview glowing at hand anchor */}
      <div
        className="absolute left-0 top-0"
        style={{
          transform: `translate3d(${anchorX - 58}px, ${anchorY - 78}px, 0) rotate(${cardTilt}deg) scale(1.06)`,
          transformOrigin: 'center bottom',
        }}
      >
        <div
          className={`relative h-[156px] w-[116px] rounded-[13px] ring-2 ${shellCls}`}
          style={{
            boxShadow: `0 0 32px ${strokeColor}cc, 0 22px 42px rgba(0,0,0,0.8)`,
            borderColor: strokeColor,
          }}
        >
          <CardFaceArt card={card} />
        </div>
      </div>

      {/* Curved glowing targeting arrow & crosshair reticle */}
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        {/* Soft outer bloom stroke */}
        <path
          d={pathD}
          fill="none"
          stroke={strokeColor}
          strokeWidth={locked ? 16 : 12}
          strokeOpacity={locked ? 0.34 : 0.24}
          strokeLinecap="round"
        />
        {/* Solid crisp core spine */}
        <path
          d={pathD}
          fill="none"
          stroke={strokeColor}
          strokeWidth={locked ? 5.5 : 4}
          strokeOpacity="0.88"
          strokeLinecap="round"
        />
        {/* Animated flowing energy chevrons/dashes */}
        <path
          d={pathD}
          fill="none"
          stroke="#ffffff"
          strokeWidth={locked ? 3.5 : 2.6}
          strokeDasharray="10 14"
          strokeLinecap="round"
          className="drag-aim-flow"
        />

        {/* Origin socket glow */}
        <circle cx={startX} cy={startY} r="7" fill={strokeColor} fillOpacity="0.9" stroke="#ffffff" strokeWidth="2" />

        {/* Arrowhead at aim point */}
        {dist > 14 && (
          <g transform={`translate(${aimX} ${aimY}) rotate(${angleDeg})`}>
            <polygon
              points="12,0 -13,-11 -7,0 -13,11"
              fill={strokeColor}
              stroke="#0f172a"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* Targeting reticle ring */}
        <g transform={`translate(${aimX} ${aimY})`}>
          <circle
            r={locked ? 26 : 17}
            fill={locked ? `${strokeColor}26` : 'none'}
            stroke={strokeColor}
            strokeWidth={locked ? 3 : 2}
            strokeDasharray={locked ? '8 5' : '5 5'}
            className="drag-reticle-spin"
          />
          {locked && (
            <circle r="34" fill="none" stroke={accent} strokeWidth="2" strokeOpacity="0.65" className="drag-reticle-pulse" />
          )}
        </g>
      </svg>

      {/* Compact live callout tag floating cleanly above reticle */}
      <div
        className="absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full border-2 px-2.5 py-0.5 text-[11px] font-black shadow-2xl backdrop-blur-md"
        style={{
          left: `${badgeLeft}px`,
          top: `${badgeTop}px`,
          borderColor: locked ? '#fde047' : accent,
          backgroundColor: locked ? 'rgba(15, 22, 34, 0.96)' : 'rgba(15, 20, 34, 0.92)',
          color: locked ? '#fef08a' : '#f8fafc',
          boxShadow: locked ? `0 0 20px ${accent}99` : '0 8px 20px rgba(0,0,0,0.65)',
        }}
      >
        {locked && hoveredTarget
          ? `${icon} ${hoveredTarget.name}${hoveredRank ? ` · 第${hoveredRank}名` : ''} · 松手释放`
          : `${icon} ${card.name} · 拖向目标`}
      </div>
    </div>
  );
}
