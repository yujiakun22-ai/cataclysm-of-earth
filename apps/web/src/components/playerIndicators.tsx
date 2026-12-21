import { useId } from 'react';
import type { HealthStatus, PlayerPublicView } from '@cataclysm/shared';

export interface RankedPlayerEntry {
  player: PlayerPublicView;
  /** 1-based competition rank among alive players (ties share rank); null if eliminated. */
  rank: number | null;
  /** 0-based stable display order in the sorted list. */
  orderIndex: number;
  /** True when alive, ranked #1, and has advanced past the starting tile (position > 0). */
  isLeader: boolean;
  /** True when alive, ranked #1, and strictly ahead of every other alive player. */
  isSoleLeader: boolean;
}

export interface RankedRosterResult {
  rankedList: RankedPlayerEntry[];
  byId: Map<string, RankedPlayerEntry>;
  maxAlivePosition: number;
}

/**
 * Sorts players by live climbing progress:
 * 1. Alive players above eliminated ghosts
 * 2. Higher tile position first (leading climber on top)
 * 3. Summit mark holders ahead on ties
 * 4. Original seat order as deterministic tie-breaker
 */
export function rankPlayersByProgress(players: PlayerPublicView[]): RankedRosterResult {
  const indexed = players.map((player, seatIndex) => ({ player, seatIndex }));
  indexed.sort((a, b) => {
    if (a.player.isAlive !== b.player.isAlive) return a.player.isAlive ? -1 : 1;
    if (b.player.position !== a.player.position) return b.player.position - a.player.position;
    if (a.player.hasSummitMark !== b.player.hasSummitMark) {
      return a.player.hasSummitMark ? -1 : 1;
    }
    return a.seatIndex - b.seatIndex;
  });

  const alivePlayers = players.filter((p) => p.isAlive);
  const maxAlivePosition = alivePlayers.reduce((acc, p) => Math.max(acc, p.position), 0);

  const rankedList: RankedPlayerEntry[] = [];
  const byId = new Map<string, RankedPlayerEntry>();

  indexed.forEach(({ player }, orderIndex) => {
    if (!player.isAlive) {
      const entry: RankedPlayerEntry = {
        player,
        rank: null,
        orderIndex,
        isLeader: false,
        isSoleLeader: false,
      };
      rankedList.push(entry);
      byId.set(player.id, entry);
      return;
    }

    const strictlyAhead = alivePlayers.filter((other) => other.position > player.position).length;
    const samePosCount = alivePlayers.filter((other) => other.position === player.position).length;
    const rank = strictlyAhead + 1;
    const isLeader = rank === 1 && player.position > 0;
    const isSoleLeader = isLeader && samePosCount === 1;

    const entry: RankedPlayerEntry = {
      player,
      rank,
      orderIndex,
      isLeader,
      isSoleLeader,
    };
    rankedList.push(entry);
    byId.set(player.id, entry);
  });

  return { rankedList, byId, maxAlivePosition };
}

export interface StepDeltaInfo {
  diff: number;
  text: string;
  tone: 'ahead' | 'behind' | 'tied';
}

export function getStepDeltaVsSelf(targetPos: number, selfPos: number | null): StepDeltaInfo | null {
  if (selfPos === null) return null;
  const diff = targetPos - selfPos;
  if (diff > 0) return { diff, text: `领先你 +${diff} 格`, tone: 'ahead' };
  if (diff < 0) return { diff, text: `落后 ${Math.abs(diff)} 格`, tone: 'behind' };
  return { diff: 0, text: '与你同格', tone: 'tied' };
}

/**
 * Crisp traditional gold sycee / ingot icon (金元宝) so gold is immediately recognizable.
 */
export function GoldIngotIcon({ className = 'h-4 w-4' }: { className?: string }) {
  const gradId = useId();
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="52%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>
      {/* Center raised crown of the sycee */}
      <ellipse cx="12" cy="9.2" rx="4.4" ry="3.1" fill="#fde047" stroke="#92400e" strokeWidth="1.2" />
      <ellipse cx="11.2" cy="8.2" rx="1.7" ry="0.9" fill="#fffbeb" opacity="0.85" />
      {/* Boat-shaped curved gold body */}
      <path
        d="M2.6 10.6C3.6 15.9 7.2 19 12 19C16.8 19 20.4 15.9 21.4 10.6C19.2 12.2 16.2 13 12 13C7.8 13 4.8 12.2 2.6 10.6Z"
        fill={`url(#${gradId})`}
        stroke="#78350f"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      {/* Top specular rim */}
      <path
        d="M4.6 11.9C6.8 13.1 9.2 13.6 12 13.6C14.8 13.6 17.2 13.1 19.4 11.9"
        stroke="#fef9c3"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.75"
      />
    </svg>
  );
}

interface RankBadgeProps {
  rank: number | null;
  isAlive: boolean;
  isLeader?: boolean;
  variant?: 'compact' | 'pill';
}

export function RankBadge({ rank, isAlive, isLeader = false, variant = 'compact' }: RankBadgeProps) {
  if (!isAlive || rank === null) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-md border border-purple-400/35 bg-purple-950/75 font-black text-purple-200 ${
          variant === 'pill' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-[1px] text-[10px]'
        }`}
        title="已阵亡（场外幽灵）"
      >
        💀幽灵
      </span>
    );
  }

  if (rank === 1) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center gap-0.5 rounded-md border font-black shadow-sm ${
          isLeader
            ? 'border-yellow-200/90 bg-gradient-to-r from-yellow-300 via-amber-300 to-amber-400 text-stone-950 shadow-[0_0_10px_rgba(251,191,36,0.45)]'
            : 'border-amber-300/65 bg-amber-500/25 text-amber-200'
        } ${variant === 'pill' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-[1px] text-[10px]'}`}
        title={isLeader ? '当前第 1 名 · 领跑创界山' : '当前并列第 1 名'}
      >
        <span>{isLeader ? '👑' : ''}#1</span>
      </span>
    );
  }

  if (rank === 2) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-md border border-slate-300/60 bg-gradient-to-b from-slate-200/30 to-slate-400/20 font-black text-slate-100 ${
          variant === 'pill' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-[1px] text-[10px]'
        }`}
        title="当前第 2 名"
      >
        #2
      </span>
    );
  }

  if (rank === 3) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-md border border-amber-600/75 bg-gradient-to-b from-amber-700/45 to-amber-950/60 font-black text-amber-200 ${
          variant === 'pill' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-[1px] text-[10px]'
        }`}
        title="当前第 3 名"
      >
        #3
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-md border border-slate-600/60 bg-slate-900/80 font-bold text-slate-300 ${
        variant === 'pill' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-[1px] text-[10px]'
      }`}
      title={`当前第 ${rank} 名`}
    >
      #{rank}
    </span>
  );
}

const HEART_PATH =
  'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';

function resolveHeartsState(hp: number | undefined, maxHp: number | undefined, health: HealthStatus) {
  const total = maxHp && maxHp > 0 ? maxHp : 5;
  if (typeof hp === 'number') {
    const filled = Math.max(0, Math.min(total, hp));
    return {
      total,
      filled,
      hasHalf: false,
      isCritical: filled === 1,
      label: `生命值 ${hp}/${total}（${health}）`,
    };
  }

  // Opponent HP is intentionally masked by server anti-cheat into 5 visual tiers:
  // 健康(5) / 受伤(3-4 -> 3.5 hearts) / 重伤(2) / 濒死(1) / 阵亡(0)
  switch (health) {
    case '健康':
      return { total, filled: total, hasHalf: false, isCritical: false, label: '生命状态：健康（满血 5 颗心）' };
    case '受伤':
      return { total, filled: 3, hasHalf: true, isCritical: false, label: '生命状态：受伤（约 3~4 颗心）' };
    case '重伤':
      return { total, filled: 2, hasHalf: false, isCritical: false, label: '生命状态：重伤（2 颗心）' };
    case '濒死':
      return { total, filled: 1, hasHalf: false, isCritical: true, label: '生命状态：濒死（仅剩 1 颗心）' };
    case '阵亡':
    default:
      return { total, filled: 0, hasHalf: false, isCritical: false, label: '生命状态：阵亡（0 颗心）' };
  }
}

interface HealthHeartsProps {
  hp?: number;
  maxHp?: number;
  health: HealthStatus;
  size?: '2xs' | 'xs' | 'sm' | 'md';
  showNumeric?: boolean;
  className?: string;
}

/**
 * Graphical 5-heart HP display. Uses exact hp/maxHp when visible (self or GAME_OVER)
 * and renders anti-cheat-compliant tier hearts (with a crisp half-heart for '受伤') for opponents.
 */
export function HealthHearts({
  hp,
  maxHp,
  health,
  size = 'sm',
  showNumeric = false,
  className = '',
}: HealthHeartsProps) {
  const clipBaseId = useId();
  const state = resolveHeartsState(hp, maxHp, health);
  const pxClass =
    size === '2xs'
      ? 'h-2.5 w-2.5'
      : size === 'xs'
        ? 'h-3 w-3'
        : size === 'md'
          ? 'h-4 w-4'
          : 'h-3.5 w-3.5';
  const gapClass = size === '2xs' ? 'gap-[1px]' : size === 'xs' ? 'gap-[2px]' : 'gap-[2.5px]';

  return (
    <span
      className={`inline-flex shrink-0 items-center ${gapClass} ${className}`}
      title={state.label}
      aria-label={state.label}
    >
      {Array.from({ length: state.total }).map((_, idx) => {
        const isFull = idx < state.filled;
        const isHalf = !isFull && state.hasHalf && idx === state.filled;
        const pulse = state.isCritical && idx === 0;
        const clipId = `${clipBaseId}-half-${idx}`;

        if (isFull) {
          return (
            <svg
              key={idx}
              viewBox="0 0 24 24"
              className={`${pxClass} shrink-0 drop-shadow-[0_0_4px_rgba(244,63,94,0.6)] ${pulse ? 'animate-pulse' : ''}`}
              aria-hidden="true"
            >
              <path
                d={HEART_PATH}
                fill="#f43f5e"
                stroke="#fecdd3"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              {/* Tiny specular glint for vivid jewel-like readability */}
              <ellipse cx="8.2" cy="8.2" rx="1.6" ry="1.05" fill="#ffe4e6" opacity="0.7" />
            </svg>
          );
        }

        if (isHalf) {
          return (
            <svg
              key={idx}
              viewBox="0 0 24 24"
              className={`${pxClass} shrink-0 drop-shadow-[0_0_3px_rgba(244,63,94,0.45)]`}
              aria-hidden="true"
            >
              <defs>
                <clipPath id={clipId}>
                  <rect x="0" y="0" width="12" height="24" />
                </clipPath>
              </defs>
              {/* Empty right half */}
              <path
                d={HEART_PATH}
                fill="rgba(15, 23, 42, 0.72)"
                stroke="#64748b"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              {/* Filled crimson left half */}
              <path
                d={HEART_PATH}
                clipPath={`url(#${clipId})`}
                fill="#f43f5e"
                stroke="#fecdd3"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          );
        }

        return (
          <svg
            key={idx}
            viewBox="0 0 24 24"
            className={`${pxClass} shrink-0 opacity-60`}
            aria-hidden="true"
          >
            <path
              d={HEART_PATH}
              fill="rgba(15, 23, 42, 0.78)"
              stroke="#64748b"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        );
      })}
      {showNumeric && typeof hp === 'number' && (
        <span className="ml-1 font-mono text-[11px] font-black text-rose-200">
          {hp}/{state.total}
        </span>
      )}
    </span>
  );
}
