import { useId, type PointerEvent as ReactPointerEvent } from 'react';
import type { CardActionTag, CardInstance } from '@cataclysm/shared';

interface HandCardProps {
  card: CardInstance;
  disabled: boolean;
  isSelected: boolean;
  isDragging?: boolean;
  isMarkedForDiscard?: boolean;
  fanDeg: number;
  archY: number;
  onClick: (card: CardInstance) => void;
  onPointerDown?: (card: CardInstance, e: ReactPointerEvent<HTMLButtonElement>) => void;
}

const FAMILY_LABELS: Record<CardInstance['family'], string> = {
  uno: 'UNO 功能牌',
  poker: '标准扑克',
  stratagem: '三国锦囊',
  chaos: '乐高整活',
};

const RANK_LABELS: Record<number, string> = {
  1: 'A',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

type UnoPaletteKey = 'red' | 'blue' | 'green' | 'yellow' | 'wild';

const UNO_PALETTE: Record<UnoPaletteKey, { bg: string; ink: string }> = {
  red: {
    bg: 'linear-gradient(155deg, #ff3b4b 0%, #e11022 54%, #9f0715 100%)',
    ink: '#dc1022',
  },
  blue: {
    bg: 'linear-gradient(155deg, #32a1ff 0%, #0066d6 54%, #003a87 100%)',
    ink: '#005cc5',
  },
  green: {
    bg: 'linear-gradient(155deg, #42db58 0%, #1ea835 54%, #0d6a1d 100%)',
    ink: '#178e2b',
  },
  yellow: {
    bg: 'linear-gradient(155deg, #ffe43d 0%, #f5b700 56%, #c27e00 100%)',
    ink: '#d99100',
  },
  wild: {
    bg: 'linear-gradient(155deg, #30323c 0%, #15161b 55%, #070709 100%)',
    ink: '#ffffff',
  },
};

function getActionTag(card: CardInstance) {
  const tag: CardActionTag =
    card.actionTag ?? (card.isAttack ? 'attack' : card.requiresTarget ? 'position' : 'utility');
  if (tag === 'attack') {
    return {
      short: '攻击',
      full: '攻击逼话',
      icon: '⚔️',
      cls: 'border-rose-200/80 bg-rose-600 text-white',
    };
  }
  if (tag === 'position') {
    return {
      short: '控场',
      full: '抢位控场',
      icon: '🏃',
      cls: 'border-sky-100/90 bg-sky-400 text-slate-950',
    };
  }
  return {
    short: '发育',
    full: '发育解控',
    icon: '🛡️',
    cls: 'border-emerald-100/90 bg-emerald-400 text-slate-950',
  };
}

function ActionBadge({ card }: { card: CardInstance }) {
  const tag = getActionTag(card);
  return (
    <span className="inline-flex shrink-0 items-center gap-[2px]">
      <span
        className={`inline-flex items-center gap-[1.5px] whitespace-nowrap rounded-full border px-[5px] py-[2px] text-[7.5px] font-black leading-none tracking-tight shadow-sm xl:px-1.5 xl:text-[8px] ${tag.cls}`}
      >
        <span className="text-[7.5px] leading-none xl:text-[8px]">{tag.icon}</span>
        <span>{tag.short}</span>
      </span>
      {card.requiresTarget && (
        <span className="text-[9.5px] leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]" aria-hidden="true">
          🎯
        </span>
      )}
    </span>
  );
}

/* ==================== 1. UNO CARD ==================== */

function UnoReverseGlyph({ color, className }: { color: string; className?: string }) {
  const arrow =
    'M14 29 C17 20.5 23.5 18 32 18 L36 18 L36 12 L50 22 L36 31.5 L36 26 L31.5 26 C26.5 26 23 28 21 31.5 Z';
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <g transform="rotate(-32 32 32)">
        <g transform="translate(2.4 2.4)" fill="#111111" opacity="0.92">
          <path d={arrow} />
          <path d={arrow} transform="rotate(180 32 32)" />
        </g>
        <g fill={color} stroke="#111111" strokeWidth="1.6" strokeLinejoin="round">
          <path d={arrow} />
          <path d={arrow} transform="rotate(180 32 32)" />
        </g>
      </g>
    </svg>
  );
}

function UnoSkipGlyph({ color, className }: { color: string; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <g transform="translate(2.4 2.4)" stroke="#111111" strokeWidth="9" fill="none" opacity="0.92">
        <circle cx="32" cy="32" r="19" />
        <line x1="18.5" y1="45.5" x2="45.5" y2="18.5" />
      </g>
      <g stroke={color} strokeWidth="8.2" fill="none">
        <circle cx="32" cy="32" r="19" />
        <line x1="18.5" y1="45.5" x2="45.5" y2="18.5" />
      </g>
    </svg>
  );
}

function UnoPlusTwoGlyph({ color, className }: { color: string; className?: string }) {
  return (
    <svg viewBox="0 0 80 64" className={className} aria-hidden="true">
      <g transform="rotate(-11 29 36)">
        <rect x="19" y="21" width="23" height="33" rx="4" fill="#111111" opacity="0.88" />
        <rect
          x="16.5"
          y="18.5"
          width="23"
          height="33"
          rx="4"
          fill={color}
          stroke="#ffffff"
          strokeWidth="3.2"
        />
        <rect x="15.2" y="17.2" width="25.6" height="35.6" rx="5" fill="none" stroke="#111111" strokeWidth="1.3" />
      </g>
      <g transform="rotate(9 49 27)">
        <rect x="39.5" y="12.5" width="23" height="33" rx="4" fill="#111111" opacity="0.88" />
        <rect
          x="37"
          y="10"
          width="23"
          height="33"
          rx="4"
          fill={color}
          stroke="#ffffff"
          strokeWidth="3.2"
        />
        <rect x="35.7" y="8.7" width="25.6" height="35.6" rx="5" fill="none" stroke="#111111" strokeWidth="1.3" />
      </g>
    </svg>
  );
}

function UnoWildMiniPip({ className }: { className?: string }) {
  const clipId = useId();
  return (
    <svg viewBox="0 0 28 22" className={className} aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <ellipse cx="14" cy="11" rx="10.5" ry="7.2" />
        </clipPath>
      </defs>
      <g transform="rotate(-24 14 11)">
        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="14" height="11" fill="#e5192b" />
          <rect x="14" y="0" width="14" height="11" fill="#0068d8" />
          <rect x="0" y="11" width="14" height="11" fill="#f7be00" />
          <rect x="14" y="11" width="14" height="11" fill="#21b13a" />
        </g>
        <ellipse cx="14" cy="11" rx="10.5" ry="7.2" fill="none" stroke="#ffffff" strokeWidth="1.8" />
      </g>
    </svg>
  );
}

function UnoCardFace({ card }: { card: CardInstance }) {
  const wildClipId = useId();
  const isWild = card.kind === 'uno_wild';
  const paletteKey: UnoPaletteKey = isWild ? 'wild' : (card.unoColor ?? 'red');
  const palette = UNO_PALETTE[paletteKey];

  const shortTitle =
    card.kind === 'uno_plus2'
      ? '+2 炸弹'
      : card.kind === 'uno_reverse'
        ? '反转方向'
        : card.kind === 'uno_skip'
          ? '跳过禁令'
          : '变色万能';

  return (
    <div
      className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[9px] px-1 pb-1 pt-1.5"
      style={{ background: palette.bg }}
    >
      {/* Subtle glossy corner sheen */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 12%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.06) 36%, transparent 62%)',
        }}
      />

      {/* Iconic UNO tilted center oval */}
      <div className="pointer-events-none absolute left-1/2 top-[42%] flex w-[92%] -translate-x-1/2 -translate-y-1/2 items-center justify-center">
        <svg viewBox="0 0 120 96" className="w-full overflow-visible" aria-hidden="true">
          {isWild ? (
            <>
              <defs>
                <clipPath id={wildClipId}>
                  <ellipse cx="60" cy="48" rx="51" ry="31" />
                </clipPath>
              </defs>
              <g transform="rotate(-24 60 48)">
                <g clipPath={`url(#${wildClipId})`}>
                  <rect x="0" y="0" width="60" height="48" fill="#e5192b" />
                  <rect x="60" y="0" width="60" height="48" fill="#0068d8" />
                  <rect x="0" y="48" width="60" height="48" fill="#f7be00" />
                  <rect x="60" y="48" width="60" height="48" fill="#21b13a" />
                  <ellipse cx="44" cy="30" rx="28" ry="10" fill="rgba(255,255,255,0.22)" />
                </g>
                <ellipse
                  cx="60"
                  cy="48"
                  rx="51"
                  ry="31"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="4.2"
                />
              </g>
            </>
          ) : (
            <>
              <ellipse
                cx="62.5"
                cy="51"
                rx="51"
                ry="31"
                transform="rotate(-24 62.5 51)"
                fill="rgba(0,0,0,0.3)"
              />
              <ellipse
                cx="60"
                cy="48"
                rx="51"
                ry="31"
                transform="rotate(-24 60 48)"
                fill="#ffffff"
              />
            </>
          )}
        </svg>

        {!isWild && (
          <div className="absolute inset-0 flex items-center justify-center">
            {card.kind === 'uno_plus2' && <UnoPlusTwoGlyph color={palette.ink} className="w-[62%]" />}
            {card.kind === 'uno_reverse' && <UnoReverseGlyph color={palette.ink} className="w-[52%]" />}
            {card.kind === 'uno_skip' && <UnoSkipGlyph color={palette.ink} className="w-[48%]" />}
          </div>
        )}
      </div>

      {/* Top corner UNO pip + action badge */}
      <div className="relative z-10 flex items-start justify-between gap-1">
        <div className="flex items-center justify-center">
          {card.kind === 'uno_plus2' && (
            <span className="uno-ink-shadow pl-[1px] text-[16px] font-black italic leading-none tracking-tighter text-white">
              +2
            </span>
          )}
          {card.kind === 'uno_reverse' && <UnoReverseGlyph color="#ffffff" className="h-[20px] w-[20px]" />}
          {card.kind === 'uno_skip' && <UnoSkipGlyph color="#ffffff" className="h-[19px] w-[19px]" />}
          {card.kind === 'uno_wild' && <UnoWildMiniPip className="h-[17px] w-[22px]" />}
        </div>
        <ActionBadge card={card} />
      </div>

      {/* Subtle inverted bottom-right corner pip */}
      {!isWild && (
        <div className="pointer-events-none absolute bottom-[40px] right-1.5 z-10 rotate-180 opacity-90">
          {card.kind === 'uno_plus2' && (
            <span className="uno-ink-shadow text-[11px] font-black italic leading-none tracking-tighter text-white">
              +2
            </span>
          )}
          {card.kind === 'uno_reverse' && <UnoReverseGlyph color="#ffffff" className="h-3.5 w-3.5" />}
          {card.kind === 'uno_skip' && <UnoSkipGlyph color="#ffffff" className="h-3 w-3" />}
        </div>
      )}

      {/* Compact bottom readable nameplate */}
      <div className="relative z-10 mt-auto rounded-[6px] border border-white/35 bg-black/82 px-1 py-[3.5px] text-center shadow-sm backdrop-blur-[1px]">
        <div className="flex items-center justify-center gap-1 leading-none">
          <span className="uno-wordmark shrink-0 rounded-[3px] bg-red-600 px-1 py-[1px] text-[7px] font-black italic tracking-tight text-yellow-300">
            UNO
          </span>
          <span className="truncate text-[10px] font-black text-white">{shortTitle}</span>
        </div>
        <div className="mt-[2px] truncate text-[7.5px] font-bold leading-tight tracking-[-0.03em] text-white/92 xl:text-[8.5px] xl:tracking-tight">
          {card.shortDesc ?? card.description}
        </div>
      </div>
    </div>
  );
}

/* ==================== 2. POKER CARD ==================== */

function SuitSvg({
  suit,
  color,
  className,
}: {
  suit: 'spade' | 'heart' | 'club' | 'diamond';
  color: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill={color} aria-hidden="true">
      {suit === 'heart' && (
        <path d="M12 21.2 C11.4 20.6 3 15.1 3 8.8 C3 5.7 5.3 3.5 8 3.5 C9.8 3.5 11.3 4.4 12 5.9 C12.7 4.4 14.2 3.5 16 3.5 C18.7 3.5 21 5.7 21 8.8 C21 15.1 12.6 20.6 12 21.2 Z" />
      )}
      {suit === 'diamond' && (
        <path d="M12 2 C14.2 6.2 16.8 9.4 20 12 C16.8 14.6 14.2 17.8 12 22 C9.8 17.8 7.2 14.6 4 12 C7.2 9.4 9.8 6.2 12 2 Z" />
      )}
      {suit === 'spade' && (
        <path d="M12 2.2 C11.4 2.8 3.5 9.2 3.5 14 C3.5 16.9 5.6 18.8 8.1 18.8 C9.6 18.8 10.7 18.1 11.3 17.1 C11.1 19 10.3 20.4 8.7 21.5 L15.3 21.5 C13.7 20.4 12.9 19 12.7 17.1 C13.3 18.1 14.4 18.8 15.9 18.8 C18.4 18.8 20.5 16.9 20.5 14 C20.5 9.2 12.6 2.8 12 2.2 Z" />
      )}
      {suit === 'club' && (
        <>
          <circle cx="12" cy="7.5" r="4.3" />
          <circle cx="7.3" cy="13.8" r="4.1" />
          <circle cx="16.7" cy="13.8" r="4.1" />
          <path d="M10.3 13.4 L13.7 13.4 C13.2 17.1 13.9 19.6 15.7 21.5 L8.3 21.5 C10.1 19.6 10.8 17.1 10.3 13.4 Z" />
        </>
      )}
    </svg>
  );
}

function PokerCardFace({ card }: { card: CardInstance }) {
  const suit = card.suit ?? 'spade';
  const rank = card.rank ?? 13;
  const rankLabel = RANK_LABELS[rank] ?? String(rank);
  const isRed = suit === 'heart' || suit === 'diamond';
  const isCourt = rank === 11 || rank === 12 || rank === 13;
  const ink = isRed ? '#c81020' : '#141720';

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[11px] p-[6px]">
      {/* Classic playing-card hairline inner frame */}
      <div
        className={`pointer-events-none absolute inset-[4px] rounded-[8px] border ${
          isCourt
            ? 'border-amber-600/45'
            : isRed
              ? 'border-red-600/20'
              : 'border-slate-900/15'
        }`}
      />

      {/* Court card delicate gold corner accents */}
      {isCourt && (
        <div className="pointer-events-none absolute inset-x-[20px] bottom-[44px] top-[20px] rounded-[4px] border border-amber-500/35 bg-amber-50/45" />
      )}

      {/* Top row: classic stacked rank+suit index & action badge */}
      <div className="relative z-10 flex items-start justify-between gap-1">
        <div className="flex flex-col items-center leading-none" style={{ color: ink }}>
          <span
            className={`font-serif font-black leading-[0.88] ${
              rankLabel === '10' ? 'text-[15px] tracking-[-0.1em]' : 'text-[18px] tracking-tighter'
            }`}
          >
            {rankLabel}
          </span>
          <SuitSvg suit={suit} color={ink} className="mt-[2px] h-3 w-3" />
        </div>
        <ActionBadge card={card} />
      </div>

      {/* Centerpiece suit emblem */}
      <div className="pointer-events-none absolute left-1/2 top-[41%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center">
        {isCourt && (
          <svg
            viewBox="0 0 36 18"
            className="-mb-1 h-4 w-7 drop-shadow-[0_1px_1px_rgba(0,0,0,0.2)]"
            aria-hidden="true"
          >
            <path
              d="M4 15 L2 5 L11 10 L18 2 L25 10 L34 5 L32 15 Z"
              fill="#eab308"
              stroke="#92400e"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <circle cx="18" cy="11.5" r="1.5" fill={ink} />
          </svg>
        )}
        <SuitSvg
          suit={suit}
          color={ink}
          className={`drop-shadow-[0_2px_2px_rgba(0,0,0,0.12)] ${isCourt ? 'h-11 w-11' : 'h-12 w-12'}`}
        />
      </div>

      {/* Subtle inverted bottom-right corner index */}
      <div
        className="pointer-events-none absolute bottom-[43px] right-[7px] z-10 flex rotate-180 flex-col items-center leading-none opacity-80"
        style={{ color: ink }}
      >
        <span
          className={`font-serif font-black leading-[0.88] ${
            rankLabel === '10' ? 'text-[11px] tracking-[-0.08em]' : 'text-[13px]'
          }`}
        >
          {rankLabel}
        </span>
        <SuitSvg suit={suit} color={ink} className="mt-[1px] h-2.5 w-2.5" />
      </div>

      {/* Bottom crisp ivory nameplate */}
      <div
        className={`relative z-10 mt-auto rounded-[6px] border bg-white/92 px-1.5 py-1 text-center shadow-sm ${
          isRed ? 'border-red-600/35' : 'border-slate-800/30'
        }`}
      >
        <div className="truncate text-[10px] font-black leading-none" style={{ color: ink }}>
          扑克突袭
        </div>
        <div className="mt-[2px] truncate text-[8.5px] font-bold leading-tight text-stone-600">
          {card.shortDesc ?? card.description}
        </div>
      </div>
    </div>
  );
}

/* ==================== 3. STRATAGEM CARD (三国锦囊) ==================== */

function StratagemEmblem({ kind }: { kind: CardInstance['kind'] }) {
  return (
    <svg viewBox="0 0 64 64" className="h-12 w-12 drop-shadow-[0_1px_1px_rgba(255,248,225,0.55)]" aria-hidden="true">
      {kind === 'stratagem_snatch' && (
        <g fill="none" stroke="#2c170b" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 18 L27 25 H37 L42 18 C39 14 25 14 22 18 Z" fill="#8b261d" />
          <path d="M26 25 C17 31 15 44 21 50 C25 54 39 54 43 50 C49 44 47 31 38 25 Z" fill="#a83226" />
          <path d="M24 26 H40" stroke="#f5d07a" strokeWidth="2.8" />
          <circle cx="32" cy="40" r="7" fill="#f0c35e" stroke="#4a2810" strokeWidth="2" />
          <rect x="29.6" y="37.6" width="4.8" height="4.8" fill="#a83226" stroke="#4a2810" strokeWidth="1.4" />
        </g>
      )}
      {kind === 'stratagem_divert' && (
        <g fill="none" stroke="#2c170b" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="32,21 43,32 32,43 21,32" fill="#b45309" opacity="0.28" />
          <polygon points="32,24 40,32 32,40 24,32" fill="#8c5823" />
          <path d="M13 38 C11 24 19 14 34 13 L45 13" stroke="#7c2d12" strokeWidth="3.2" />
          <path d="M40 8 L47 13 L40 18" stroke="#7c2d12" strokeWidth="3.2" />
          <path d="M51 26 C53 40 45 50 30 51 L19 51" stroke="#2c170b" strokeWidth="3.2" />
          <path d="M24 46 L17 51 L24 56" stroke="#2c170b" strokeWidth="3.2" />
        </g>
      )}
      {kind === 'stratagem_deceive' && (
        <g stroke="#2c170b" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 17 C24 13 40 13 48 17 C49 31 43 40 32 43 C21 40 15 31 16 17 Z" fill="#faf0d7" />
          <path d="M22 25 C25 22.5 28 22.5 30 25" fill="none" stroke="#8b1e1e" strokeWidth="2.6" />
          <path d="M34 25 C36 22.5 39 22.5 42 25" fill="none" stroke="#8b1e1e" strokeWidth="2.6" />
          <path d="M26 33 C29.5 36.5 34.5 36.5 38 33" fill="none" stroke="#2c170b" strokeWidth="2.3" />
          <path d="M9 47 C15 42 21 52 27 47 C33 42 39 52 45 47 C49 44 52 46 55 48" fill="none" stroke="#1e4e5f" strokeWidth="3" />
          <path d="M12 54 C18 49 24 58 30 53 C36 49 42 58 48 53 C51 51 53 52 55 54" fill="none" stroke="#1e4e5f" strokeWidth="2.4" opacity="0.8" />
        </g>
      )}
      {kind === 'stratagem_nullify' && (
        <g stroke="#2c170b" strokeWidth="2.4" strokeLinejoin="round">
          <path d="M32 9 L50 16 V32 C50 43.5 42.2 51.5 32 56 C21.8 51.5 14 43.5 14 32 V16 Z" fill="#235c55" />
          <path d="M32 14.5 L45 19.8 V31.8 C45 40.5 39.2 46.8 32 50.4 C24.8 46.8 19 40.5 19 31.8 V19.8 Z" fill="#f3dfa8" stroke="#c89232" strokeWidth="1.8" />
          <circle cx="32" cy="31.5" r="8.5" fill="none" stroke="#235c55" strokeWidth="2.4" />
          <path d="M32 23 A4.25 4.25 0 0 1 32 31.5 A4.25 4.25 0 0 0 32 40 A8.5 8.5 0 0 1 32 23 Z" fill="#235c55" stroke="none" />
          <circle cx="32" cy="27.2" r="1.4" fill="#f3dfa8" stroke="none" />
          <circle cx="32" cy="35.8" r="1.4" fill="#235c55" stroke="none" />
        </g>
      )}
      {kind === 'stratagem_borrow_knife' && (
        <g stroke="#2c170b" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 47 C29 37 40 24 49 10 C53 16 51 24 44 33 C37 41 29 46 21 50 Z" fill="#d8dee9" />
          <path d="M23 44 C33 36 42 26 48 16" fill="none" stroke="#ffffff" strokeWidth="1.5" opacity="0.85" />
          <rect x="13" y="42" width="11" height="4.2" rx="1.2" transform="rotate(42 18.5 44)" fill="#d49b35" />
          <path d="M16 48 L10 54" stroke="#5b2c12" strokeWidth="4.2" />
          <path d="M10 54 C14 55 15 58 18 57" fill="none" stroke="#b91c1c" strokeWidth="2.5" />
          <circle cx="9.5" cy="54.5" r="2.2" fill="#d49b35" />
        </g>
      )}
      {kind === 'stratagem_lure' && (
        <g stroke="#2c170b" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <rect x="18" y="29" width="28" height="22" rx="3" fill="#9c2b23" />
          <rect x="16" y="23" width="32" height="7" rx="2" fill="#b9382e" />
          <line x1="32" y1="23" x2="32" y2="51" stroke="#f0c35e" strokeWidth="4" />
          <path d="M32 23 C25 14 19 16 22 22 C23.5 23.5 28 23.2 32 23 Z" fill="#f0c35e" />
          <path d="M32 23 C39 14 45 16 42 22 C40.5 23.5 36 23.2 32 23 Z" fill="#f0c35e" />
          <ellipse cx="32" cy="14" rx="11" ry="4" fill="none" stroke="#4a2810" strokeWidth="2.2" strokeDasharray="3.5 2.5" />
        </g>
      )}
    </svg>
  );
}

function StratagemCardFace({ card }: { card: CardInstance }) {
  return (
    <div className="card-stratagem-paper relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[8px] border border-[#6e451e]/85">
      {/* Classical corner ornament brackets */}
      <span className="pointer-events-none absolute left-1 top-1 h-2.5 w-2.5 border-l-2 border-t-2 border-[#7c2d12]/70" />
      <span className="pointer-events-none absolute right-1 top-1 h-2.5 w-2.5 border-r-2 border-t-2 border-[#7c2d12]/70" />
      <span className="pointer-events-none absolute bottom-[27px] left-1 h-2.5 w-2.5 border-b-2 border-l-2 border-[#7c2d12]/70" />
      <span className="pointer-events-none absolute bottom-[27px] right-1 h-2.5 w-2.5 border-b-2 border-r-2 border-[#7c2d12]/70" />

      {/* Main scroll interior */}
      <div className="relative flex flex-1 p-1.5 pb-1">
        {/* Iconic vertical calligraphy title cartouche (三国杀 style) */}
        <div className="relative z-10 flex h-fit flex-col items-center gap-1">
          <div className="rounded-[3px] border border-[#6d3f18] bg-[#fcf2d9]/94 px-[3px] py-1 shadow-[0_1px_3px_rgba(40,18,6,0.28)]">
            <span className="stratagem-vertical-title block text-[12.5px] font-black text-[#231107]">
              {card.name}
            </span>
          </div>
          {/* Traditional vermilion seal stamp */}
          <span className="rounded-[2px] border border-[#fca5a5]/55 bg-[#b21c1c] px-[3px] py-[1px] text-[7.5px] font-black leading-none text-[#fef3c7] shadow-sm">
            锦囊
          </span>
        </div>

        {/* Right column: action badge + antique emblem medallion */}
        <div className="relative flex min-w-0 flex-1 flex-col items-end justify-between pl-1">
          <ActionBadge card={card} />
          <div className="my-auto flex h-[54px] w-[54px] items-center justify-center self-center rounded-full border border-[#7c4d21]/50 bg-[#fff8e4]/45 shadow-[inset_0_0_12px_rgba(92,50,16,0.22)] xl:h-[60px] xl:w-[60px]">
            <StratagemEmblem kind={card.kind} />
          </div>
        </div>
      </div>

      {/* Bottom dark-lacquer scroll effect bar */}
      <div className="relative z-10 border-t border-[#d4a24c]/80 bg-[#2a1509]/92 px-1 py-[5px] text-center">
        <div className="truncate text-[8px] font-bold leading-tight tracking-tight text-[#fcecc9] xl:text-[8.5px]">
          {card.shortDesc ?? card.description}
        </div>
      </div>
    </div>
  );
}

/* ==================== 4. LEGO & CHAOS CARD (乐高整活) ==================== */

const CHAOS_THEMES = {
  chaos_maze: {
    barBg: 'linear-gradient(180deg, #fb923c 0%, #ea580c 100%)',
    studBg: 'radial-gradient(circle at 32% 28%, #fed7aa 0%, #f97316 48%, #9a3412 100%)',
    plateBg: 'linear-gradient(160deg, #33190d 0%, #170b06 100%)',
    border: '#fb923c',
    chipCls: 'bg-orange-500 text-stone-950',
    chip: '乐高',
    title: '乐高迷宫卡',
    subColor: 'text-orange-200',
  },
  chaos_why_trap: {
    barBg: 'linear-gradient(180deg, #c084fc 0%, #7e22ce 100%)',
    studBg: 'radial-gradient(circle at 32% 28%, #f3e8ff 0%, #a855f7 48%, #581c87 100%)',
    plateBg: 'linear-gradient(160deg, #27103b 0%, #11061c 100%)',
    border: '#c084fc',
    chipCls: 'bg-fuchsia-400 text-stone-950',
    chip: '警报',
    title: '灵魂拷问',
    subColor: 'text-fuchsia-200',
  },
  chaos_treasure: {
    barBg: 'linear-gradient(180deg, #2dd4bf 0%, #0f766e 100%)',
    studBg: 'radial-gradient(circle at 32% 28%, #ccfbf1 0%, #14b8a6 48%, #115e59 100%)',
    plateBg: 'linear-gradient(160deg, #0d2b2e 0%, #061417 100%)',
    border: '#facc15',
    chipCls: 'bg-amber-400 text-stone-950',
    chip: '宝箱',
    title: '圣衣宝箱',
    subColor: 'text-amber-200',
  },
} as const;

function ChaosIllustration({ kind }: { kind: CardInstance['kind'] }) {
  return (
    <svg viewBox="0 0 64 56" className="h-[52px] w-[60px] drop-shadow-[0_3px_5px_rgba(0,0,0,0.55)]" aria-hidden="true">
      {kind === 'chaos_maze' && (
        <g stroke="#1c1917" strokeWidth="1.8" strokeLinejoin="round">
          {/* Bottom brick row */}
          <rect x="6" y="34" width="24" height="14" rx="2" fill="#f97316" />
          <rect x="34" y="34" width="24" height="14" rx="2" fill="#ef4444" />
          {/* Middle brick row */}
          <rect x="14" y="20" width="36" height="14" rx="2" fill="#facc15" />
          {/* Top studs */}
          <rect x="18" y="15" width="7" height="5" rx="1.2" fill="#fde047" />
          <rect x="28.5" y="15" width="7" height="5" rx="1.2" fill="#fde047" />
          <rect x="39" y="15" width="7" height="5" rx="1.2" fill="#fde047" />
          <rect x="8.5" y="29" width="5" height="5" rx="1" fill="#fb923c" />
          <rect x="50.5" y="29" width="5" height="5" rx="1" fill="#f87171" />
          {/* Gloss lines */}
          <line x1="17" y1="23.5" x2="46" y2="23.5" stroke="#fef9c3" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="9" y1="37.5" x2="27" y2="37.5" stroke="#fed7aa" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="37" y1="37.5" x2="55" y2="37.5" stroke="#fecaca" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}
      {kind === 'chaos_why_trap' && (
        <g>
          {/* Flashing alarm rays */}
          <g stroke="#fde047" strokeWidth="2.8" strokeLinecap="round">
            <line x1="32" y1="4" x2="32" y2="10" />
            <line x1="13" y1="11" x2="18" y2="16" />
            <line x1="51" y1="11" x2="46" y2="16" />
            <line x1="7" y1="26" x2="13" y2="26" />
            <line x1="57" y1="26" x2="51" y2="26" />
          </g>
          {/* Red dome siren */}
          <path d="M18 39 V28 C18 19.7 24.3 14 32 14 C39.7 14 46 19.7 46 28 V39 Z" fill="#ef4444" stroke="#1c1917" strokeWidth="2" />
          <path d="M23 36 V28 C23 22.8 26.5 19.2 31 18.6" fill="none" stroke="#fecaca" strokeWidth="3" strokeLinecap="round" />
          {/* Bold ? badge */}
          <text x="32" y="34" textAnchor="middle" fill="#fef08a" stroke="#7f1d1d" strokeWidth="1" fontSize="16" fontWeight="900">
            ?
          </text>
          {/* Siren metal base */}
          <rect x="13" y="38.5" width="38" height="9" rx="2.5" fill="#475569" stroke="#1c1917" strokeWidth="2" />
          <line x1="17" y1="42" x2="47" y2="42" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}
      {kind === 'chaos_treasure' && (
        <g stroke="#451a03" strokeWidth="1.9" strokeLinejoin="round">
          {/* Radiant starburst */}
          <g stroke="#fef08a" strokeWidth="2.4" strokeLinecap="round">
            <line x1="32" y1="4" x2="32" y2="10" />
            <line x1="15" y1="9" x2="20" y2="14" />
            <line x1="49" y1="9" x2="44" y2="14" />
          </g>
          {/* Golden Pandora / Saint Cloth chest */}
          <rect x="13" y="15" width="38" height="33" rx="3.5" fill="#f59e0b" />
          <rect x="17" y="19" width="30" height="25" rx="2" fill="#fde047" />
          <rect x="13" y="15" width="38" height="9" rx="2.5" fill="#fbbf24" />
          {/* Relief cross & gem */}
          <line x1="32" y1="15" x2="32" y2="48" stroke="#92400e" strokeWidth="3.2" />
          <line x1="13" y1="24" x2="51" y2="24" stroke="#92400e" strokeWidth="2.6" />
          <polygon points="32,27 38,34 32,41 26,34" fill="#38bdf8" stroke="#0c4a6e" strokeWidth="1.6" />
          <rect x="28.5" y="21" width="7" height="6" rx="1.2" fill="#fef3c7" stroke="#78350f" strokeWidth="1.6" />
        </g>
      )}
    </svg>
  );
}

function ChaosCardFace({ card }: { card: CardInstance }) {
  const theme =
    card.kind === 'chaos_maze'
      ? CHAOS_THEMES.chaos_maze
      : card.kind === 'chaos_why_trap'
        ? CHAOS_THEMES.chaos_why_trap
        : CHAOS_THEMES.chaos_treasure;

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-[10px]"
      style={{
        border: `2.5px solid ${theme.border}`,
        background: theme.plateBg,
      }}
    >
      {/* Top molded LEGO 4-stud bar */}
      <div
        className="relative flex h-[17px] shrink-0 items-center justify-around px-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.5),inset_0_-2px_0_rgba(0,0,0,0.3)]"
        style={{ background: theme.barBg }}
      >
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="h-[10px] w-[10px] rounded-full shadow-[0_1.5px_1.5px_rgba(0,0,0,0.55),inset_0_1px_1px_rgba(255,255,255,0.65)]"
            style={{ background: theme.studBg }}
          />
        ))}
      </div>

      {/* Black-and-yellow hazard caution stripe */}
      <div className="lego-hazard-stripe h-[5px] w-full shrink-0" />

      {/* Recessed stud-plate body */}
      <div className="lego-plate-bg relative flex flex-1 flex-col justify-between px-1 py-1.5">
        <div className="relative z-10 flex items-center justify-between gap-0.5">
          <span
            className={`shrink-0 whitespace-nowrap rounded-[4px] px-1 py-[2px] text-[7.5px] font-black leading-none shadow-sm xl:px-1.5 xl:text-[8px] ${theme.chipCls}`}
          >
            {theme.chip}
          </span>
          <ActionBadge card={card} />
        </div>

        <div className="pointer-events-none my-auto flex items-center justify-center">
          <ChaosIllustration kind={card.kind} />
        </div>

        <div
          className="relative z-10 mt-auto rounded-[6px] bg-black/75 px-1.5 py-1 text-center shadow-sm"
          style={{ borderTop: `2px solid ${theme.border}` }}
        >
          <div className="truncate text-[10px] font-black leading-none text-white">{theme.title}</div>
          <div className={`mt-[2px] truncate text-[8.5px] font-bold leading-tight ${theme.subColor}`}>
            {card.shortDesc ?? card.description}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== MAIN EXPORT ==================== */

export function getCardShellClass(family: CardInstance['family']): string {
  return family === 'uno'
    ? 'card-shell-uno'
    : family === 'poker'
      ? 'card-shell-poker'
      : family === 'stratagem'
        ? 'card-shell-stratagem'
        : 'card-shell-chaos';
}

export function CardFaceArt({ card }: { card: CardInstance }) {
  return (
    <>
      {card.family === 'uno' && <UnoCardFace card={card} />}
      {card.family === 'poker' && <PokerCardFace card={card} />}
      {card.family === 'stratagem' && <StratagemCardFace card={card} />}
      {card.family === 'chaos' && <ChaosCardFace card={card} />}
    </>
  );
}

export function HandCard({
  card,
  disabled,
  isSelected,
  isDragging = false,
  isMarkedForDiscard = false,
  fanDeg,
  archY,
  onClick,
  onPointerDown,
}: HandCardProps) {
  const familyLabel = FAMILY_LABELS[card.family];
  const tag = getActionTag(card);
  const shellCls = getCardShellClass(card.family);

  return (
    <button
      type="button"
      draggable={false}
      data-card-uid={card.uid}
      data-card-family={card.family}
      data-card-kind={card.kind}
      disabled={disabled}
      aria-pressed={isSelected || isDragging || isMarkedForDiscard}
      aria-label={`${card.name}，${familyLabel}，${card.shortDesc ?? card.description}${isMarkedForDiscard ? '，已标记待弃置' : card.requiresTarget ? '，拖拽或点击选择目标使用' : '，向上拖拽或点击使用'}`}
      title={`${card.name}（${familyLabel} · ${tag.full}）\n${card.description}\n${disabled ? '' : card.requiresTarget ? '提示：点击展开目标托盘，或拖拽至目标对象/棋盘棋子释放' : '提示：点击直接打出，或向上拖拽至棋盘释放'}`}
      onClick={() => onClick(card)}
      onPointerDown={disabled ? undefined : (e) => onPointerDown?.(card, e)}
      onDragStart={(e) => e.preventDefault()}
      style={{
        transform: isDragging ? `translateY(6px) scale(0.95)` : `rotate(${fanDeg}deg) translateY(${archY}px)`,
      }}
      className={`tactile-card group relative h-[152px] w-[112px] shrink-0 select-none rounded-[13px] text-left disabled:cursor-not-allowed disabled:opacity-70 disabled:saturate-[0.76] ${shellCls} ${
        disabled ? 'touch-pan-x' : isDragging ? 'touch-none cursor-grabbing' : 'touch-none cursor-grab'
      } ${isDragging ? 'tactile-card-dragging opacity-25 ring-2 ring-dashed ring-amber-300/80' : ''} ${
        isMarkedForDiscard
          ? 'tactile-card-selected ring-2 ring-rose-400 ring-offset-2 ring-offset-stone-950'
          : isSelected && !isDragging
            ? 'tactile-card-selected ring-2 ring-amber-300 ring-offset-2 ring-offset-stone-950'
            : ''
      }`}
    >
      <CardFaceArt card={card} />
      {isMarkedForDiscard && (
        <span className="pointer-events-none absolute inset-x-1.5 top-1.5 z-30 rounded-md border border-rose-200/80 bg-rose-600/95 px-1.5 py-0.5 text-center text-[10px] font-black text-white shadow-lg">
          🗑️ 待弃置
        </span>
      )}
    </button>
  );
}
