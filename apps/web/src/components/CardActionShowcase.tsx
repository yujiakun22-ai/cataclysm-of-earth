import { useMemo } from 'react';
import { ArrowRight, Globe2, Shield, Sparkles, User, X } from 'lucide-react';
import type { ActionBeamView, ClientGameView } from '@cataclysm/shared';
import { buildPawnStyleMap } from '../canvas/pawnStyles';
import { PawnPortraitSvg } from '../canvas/PawnAvatarSvg';
import { CardFaceArt, getCardShellClass } from './HandCard';
import { beamToPreviewCard, type ActiveActionFx } from './cardActionMeta';

interface CardActionShowcaseProps {
  view: ClientGameView;
  activeFx: ActiveActionFx | null;
  previousFx: { beam: ActionBeamView; expiresAtMs: number } | null;
  now: number;
  hasTopSubBanner?: boolean;
  onDismiss: () => void;
}

function ShowcaseThumb({ beam }: { beam: ActionBeamView }) {
  const previewCard = beamToPreviewCard(beam);
  if (previewCard) {
    const shellCls = getCardShellClass(previewCard.family);
    return (
      <div
        className="showcase-card-pop relative h-[84px] w-[62px] shrink-0 overflow-visible"
        aria-hidden="true"
      >
        <div
          className={`h-[152px] w-[112px] origin-top-left rounded-[13px] ${shellCls}`}
          style={{
            transform: 'scale(0.55) rotate(-4deg)',
            boxShadow: `0 0 26px ${beam.accentHex}cc, 0 12px 24px rgba(0,0,0,0.72)`,
          }}
        >
          <CardFaceArt card={previewCard} />
        </div>
      </div>
    );
  }

  return (
    <div
      className="showcase-card-pop flex h-[78px] w-[60px] shrink-0 flex-col items-center justify-center rounded-xl border-2 text-center shadow-xl"
      style={{
        borderColor: beam.accentHex,
        background: `linear-gradient(155deg, ${beam.accentHex}44 0%, rgba(12, 10, 22, 0.96) 72%)`,
        boxShadow: `0 0 22px ${beam.accentHex}88`,
      }}
      aria-hidden="true"
    >
      <span className="text-2xl leading-none drop-shadow">{beam.icon}</span>
      <span className="mt-1 rounded bg-black/55 px-1 py-[1px] text-[8.5px] font-black text-amber-100">
        {beam.sourceType === 'hidden'
          ? '暗牌'
          : beam.sourceType === 'dare'
            ? '大冒险'
            : '特技'}
      </span>
    </div>
  );
}

export function CardActionShowcase({
  view,
  activeFx,
  previousFx,
  now,
  hasTopSubBanner = false,
  onDismiss,
}: CardActionShowcaseProps) {
  const styleMap = useMemo(() => buildPawnStyleMap(view.players), [view.players]);
  const myId = view.me?.playerId ?? null;

  const hiddenByModalPhase =
    view.phase === 'LOBBY' ||
    view.phase === 'SETUP_DEAL' ||
    view.phase === 'NIGHT_ACTION' ||
    view.phase === 'NIGHT_RESOLVE' ||
    view.phase === 'BRIBE_AND_PACT_WINDOW' ||
    view.phase === 'FINALE_MINIGAME' ||
    view.phase === 'GAME_OVER';
  const showPrev = Boolean(previousFx && previousFx.expiresAtMs > now);
  if (hiddenByModalPhase || (!activeFx && !showPrev)) return null;

  const isInterrupt = view.phase === 'INTERRUPT_RESPONSE';

  const renderMain = () => {
    if (!activeFx) return null;
    const { beam, startedAtMs, expiresAtMs } = activeFx;
    const remaining = Math.max(0, expiresAtMs - now);
    const total = Math.max(1000, expiresAtMs - startedAtMs);
    if (remaining <= 0) return null;

    const progressPct = Math.max(0, Math.min(100, (remaining / total) * 100));
    const isFadingOut = remaining < 520;
    const fromPlayer = view.players.find((p) => p.id === beam.fromPlayerId);
    const hasDistinctTarget =
      beam.targetScope !== 'self' &&
      beam.targetScope !== 'all' &&
      beam.toPlayerId !== beam.fromPlayerId;
    const toPlayer = hasDistinctTarget
      ? view.players.find((p) => p.id === beam.toPlayerId)
      : undefined;
    const fromStyle = styleMap.get(beam.fromPlayerId);
    const toStyle = toPlayer ? styleMap.get(toPlayer.id) : undefined;
    const isFromMe = beam.fromPlayerId === myId;
    const isToMe =
      (hasDistinctTarget && beam.toPlayerId === myId) ||
      Boolean(myId && beam.extraTargetIds?.includes(myId)) ||
      (beam.targetScope === 'all' && !isFromMe);
    const isDramaticHitOnMe =
      isToMe &&
      !beam.blockedBy &&
      (beam.vfx === 'poker_slash' ||
        beam.vfx === 'uno_bomb' ||
        beam.vfx === 'borrow_knife' ||
        beam.vfx === 'why_alarm' ||
        beam.vfx === 'cataclysm' ||
        beam.vfx === 'gold_dare') &&
      now - startedAtMs < 650;

    const outcomeCls =
      beam.outcomeTone === 'alarm'
        ? 'border-red-300/80 bg-red-600/35 text-red-50'
        : beam.outcomeTone === 'danger'
          ? 'border-rose-300/75 bg-rose-600/30 text-rose-50'
          : beam.outcomeTone === 'gold'
            ? 'border-amber-300/75 bg-amber-500/25 text-amber-100'
            : beam.outcomeTone === 'shield'
              ? 'border-emerald-300/75 bg-emerald-500/25 text-emerald-100'
              : 'border-cyan-300/70 bg-cyan-500/20 text-cyan-100';

    const scopeLabel =
      beam.targetScope === 'all'
        ? '全体玩家'
        : beam.targetScope === 'self'
          ? '自身'
          : `第 ${beam.toTileIndex + 1} 格`;

    return (
      <>
        {isDramaticHitOnMe && (
          <div
            className={`showcase-hit-vignette pointer-events-none fixed inset-0 ${
              isInterrupt ? 'z-[55]' : 'z-[31]'
            }`}
            style={{
              boxShadow: `inset 0 0 110px 26px ${beam.accentHex}88`,
            }}
            aria-hidden="true"
          />
        )}

        <div
          key={beam.id}
          role="status"
          aria-live="polite"
          className={`showcase-banner-in relative w-full overflow-hidden rounded-2xl border-2 px-3 py-2.5 shadow-2xl backdrop-blur-md transition-opacity duration-500 sm:px-4 sm:py-3 ${
            isFadingOut ? 'opacity-0' : 'opacity-100'
          }`}
          style={{
            borderColor: beam.blockedBy === 'shield' ? '#38bdf8' : beam.accentHex,
            background: `linear-gradient(115deg, rgba(16, 12, 24, 0.96) 0%, rgba(28, 18, 28, 0.95) 55%, rgba(12, 16, 30, 0.96) 100%)`,
            boxShadow: `0 0 40px ${beam.accentHex}70, 0 20px 48px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(255, 255, 255, 0.25)`,
          }}
        >
          {/* Decorative animated sheen bar */}
          <div
            className="pointer-events-none absolute inset-0 opacity-25"
            style={{
              background: `radial-gradient(circle at 12% 50%, ${beam.accentHex}99 0%, transparent 42%), radial-gradient(circle at 88% 50%, ${toPlayer?.colorHex ?? beam.accentHex}55 0%, transparent 45%)`,
            }}
          />

          <button
            type="button"
            onClick={onDismiss}
            aria-label="收起出牌播报"
            className="pointer-events-auto absolute right-2 top-2 z-20 rounded-md border border-white/15 bg-black/45 p-1 text-stone-300 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>

          <div className="relative z-10 flex items-center gap-3 pr-6 sm:gap-4">
            <ShowcaseThumb beam={beam} />

            <div className="min-w-0 flex-1">
              {/* Row 1: WHO -> ACTION -> WHOM */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {/* Caster */}
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/50 py-0.5 pl-1 pr-2.5 text-xs font-black text-white shadow-inner sm:text-sm">
                  <span
                    className="grid h-6 w-6 place-items-center overflow-hidden rounded-full border border-amber-200/80"
                    style={{ backgroundColor: fromPlayer?.colorHex ?? '#f59e0b' }}
                  >
                    {fromStyle ? (
                      <PawnPortraitSvg
                        styleId={fromStyle.id}
                        colorHex={fromPlayer?.colorHex ?? '#f59e0b'}
                        avatarUrl={fromPlayer?.avatarUrl}
                        className="h-[88%] w-[88%]"
                      />
                    ) : (
                      <User className="h-3.5 w-3.5 text-white" />
                    )}
                  </span>
                  <span className="max-w-[120px] truncate">{beam.fromPlayerName}</span>
                  {isFromMe && (
                    <span className="rounded bg-cyan-400 px-1 py-[1px] text-[9px] font-black text-slate-950">
                      你
                    </span>
                  )}
                </span>

                {/* Directional verb pill */}
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black text-stone-950 shadow-md sm:text-xs"
                  style={{ backgroundColor: beam.accentHex }}
                >
                  <span>{beam.icon}</span>
                  <span>{beam.actionVerb}</span>
                  <ArrowRight className="h-3.5 w-3.5 stroke-[2.8]" />
                </span>

                {/* Target */}
                {hasDistinctTarget ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2.5 text-xs font-black shadow-inner sm:text-sm ${
                      isToMe
                        ? 'border-amber-300 bg-rose-950/90 text-amber-100 ring-2 ring-amber-300/60'
                        : 'border-white/20 bg-black/50 text-white'
                    }`}
                  >
                    <span
                      className="grid h-6 w-6 place-items-center overflow-hidden rounded-full border border-white/80"
                      style={{ backgroundColor: toPlayer?.colorHex ?? '#f43f5e' }}
                    >
                      {toStyle ? (
                        <PawnPortraitSvg
                          styleId={toStyle.id}
                          colorHex={toPlayer?.colorHex ?? '#f43f5e'}
                          avatarUrl={toPlayer?.avatarUrl}
                          className="h-[88%] w-[88%]"
                        />
                      ) : (
                        <User className="h-3.5 w-3.5 text-white" />
                      )}
                    </span>
                    <span className="max-w-[120px] truncate">{beam.toPlayerName ?? toPlayer?.name}</span>
                    {isToMe && (
                      <span className="animate-pulse rounded bg-amber-300 px-1 py-[1px] text-[9px] font-black text-stone-950">
                        目标是你!
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/45 bg-amber-500/15 px-2.5 py-0.5 text-xs font-black text-amber-100">
                    {beam.targetScope === 'all' ? (
                      <Globe2 className="h-3.5 w-3.5 text-amber-300" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                    )}
                    <span>{scopeLabel}</span>
                  </span>
                )}

                {beam.targetScope === 'tile' && (
                  <span className="rounded-full border border-orange-300/60 bg-orange-500/20 px-2 py-0.5 text-[10px] font-black text-orange-100">
                    🧱 第 {beam.toTileIndex + 1} 格
                  </span>
                )}

                {beam.blockedBy === 'shield' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-500/30 px-2 py-0.5 text-[10.5px] font-black text-sky-100">
                    <Shield className="h-3 w-3" /> 护盾格挡
                  </span>
                )}
                {beam.blockedBy === 'pact_reflect' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-300 bg-fuchsia-600/40 px-2 py-0.5 text-[10.5px] font-black text-fuchsia-100">
                    💥 契约反噬
                  </span>
                )}
              </div>

              {/* Row 2: Card Name + Bold Effect Headline */}
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span
                  className="text-sm font-black tracking-tight drop-shadow sm:text-base"
                  style={{ color: '#fef08a' }}
                >
                  【{beam.label}】
                </span>
                <span className="text-xs font-black text-white sm:text-sm">
                  {beam.effectSummary}
                </span>
              </div>

              {/* Row 3: Clear explanation */}
              {beam.detailText && (
                <p className="mt-0.5 line-clamp-2 text-[11px] font-semibold leading-snug text-stone-200/92 sm:text-xs">
                  {beam.detailText}
                </p>
              )}

              {/* Row 4: Live resolution outcome (e.g. DEFEND_CHOICE / WHY_QTE) */}
              {beam.outcomeText && (
                <div
                  className={`showcase-outcome-pop mt-1.5 inline-flex max-w-full items-start gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-black leading-snug ${outcomeCls}`}
                >
                  <span className="shrink-0">▶ 结算：</span>
                  <span className="line-clamp-2 break-words">{beam.outcomeText}</span>
                </div>
              )}
            </div>
          </div>

          {/* Remaining duration progress bar */}
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10">
            <div
              className="h-full transition-[width] duration-300 ease-linear"
              style={{
                width: `${progressPct}%`,
                background: `linear-gradient(90deg, ${beam.accentHex}, #fef08a)`,
              }}
            />
          </div>
        </div>
      </>
    );
  };

  return (
    <div
      className={`pointer-events-none fixed left-1/2 flex w-[min(94vw,640px)] -translate-x-1/2 flex-col items-center gap-1.5 transition-[top] duration-200 ${
        isInterrupt
          ? 'top-[54px] z-[56]'
          : hasTopSubBanner
            ? 'top-[156px] z-[32]'
            : 'top-[110px] z-[32] sm:top-[108px]'
      }`}
    >
      {renderMain()}

      {showPrev && previousFx && (
        <div className="max-w-[92%] truncate rounded-full border border-amber-300/35 bg-slate-950/88 px-3 py-1 text-[10.5px] font-bold text-amber-100/90 shadow-lg backdrop-blur">
          <span className="text-stone-400">上一动：</span>
          <span>
            {previousFx.beam.icon} {previousFx.beam.fromPlayerName}
            {previousFx.beam.toPlayerName && previousFx.beam.toPlayerId !== previousFx.beam.fromPlayerId
              ? ` ➔ ${previousFx.beam.toPlayerName}`
              : ''}{' '}
            【{previousFx.beam.label}】· {previousFx.beam.effectSummary}
          </span>
        </div>
      )}
    </div>
  );
}
