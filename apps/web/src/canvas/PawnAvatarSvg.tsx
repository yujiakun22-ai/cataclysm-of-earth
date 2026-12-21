import { useEffect, useState } from 'react';
import type { PawnStyleId } from './pawnStyles';

interface PawnPortraitProps {
  styleId: PawnStyleId;
  colorHex: string;
  avatarUrl?: string | null;
  className?: string;
}

/**
 * Compact head-and-shoulders SVG portrait matching the 8 3D pawn silhouettes.
 * Used inside the left Roster sidebar avatars so players can immediately link
 * each player row to their 3D/2.5D board figure.
 */
function PawnHeadMarkup({ styleId, colorHex }: { styleId: PawnStyleId; colorHex: string }) {
  return (
    <>
      {styleId === 'astronaut' && (
        <g stroke="#0f172a" strokeWidth="1.4" strokeLinejoin="round">
          <line x1="7" y1="14" x2="5.5" y2="6.5" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="5.5" cy="6" r="2.2" fill="#38bdf8" />
          <circle cx="18" cy="20" r="11" fill="#f8fafc" />
          <rect x="10.5" y="14.5" width="15" height="9.5" rx="4.6" fill="#f59e0b" />
          <path d="M13 17.2 Q16 15.8 19.5 16.5" fill="none" stroke="#fef3c7" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}
      {styleId === 'robot' && (
        <g stroke="#0f172a" strokeWidth="1.4" strokeLinejoin="round">
          <line x1="18" y1="12" x2="18" y2="6.5" stroke="#e2e8f0" strokeWidth="2" />
          <circle cx="18" cy="5.5" r="2.6" fill="#facc15" />
          <rect x="4.5" y="18" width="3.5" height="6.5" rx="1" fill="#cbd5e1" />
          <rect x="28" y="18" width="3.5" height="6.5" rx="1" fill="#cbd5e1" />
          <rect x="7.5" y="12.5" width="21" height="17" rx="3.2" fill="#e2e8f0" />
          <rect x="10.5" y="16.5" width="15" height="8.5" rx="2" fill="#0f172a" />
          <rect x="12.6" y="19" width="3.8" height="3.2" rx="0.8" fill="#22d3ee" stroke="none" />
          <rect x="19.6" y="19" width="3.8" height="3.2" rx="0.8" fill="#22d3ee" stroke="none" />
        </g>
      )}
      {styleId === 'bunny' && (
        <g stroke="#0f172a" strokeWidth="1.35" strokeLinejoin="round">
          <ellipse cx="13" cy="10.5" rx="3.3" ry="8" transform="rotate(-10 13 10.5)" fill="#ffffff" />
          <ellipse cx="13.2" cy="11" rx="1.6" ry="5.2" transform="rotate(-10 13.2 11)" fill="#f472b6" stroke="none" />
          <ellipse cx="24" cy="11" rx="3.3" ry="8" transform="rotate(24 24 11)" fill="#ffffff" />
          <ellipse cx="23.8" cy="11.5" rx="1.6" ry="5.2" transform="rotate(24 23.8 11.5)" fill="#f472b6" stroke="none" />
          <circle cx="18" cy="23.5" r="8.8" fill="#ffffff" />
          <circle cx="14.8" cy="22.8" r="1.4" fill="#111827" stroke="none" />
          <circle cx="21.2" cy="22.8" r="1.4" fill="#111827" stroke="none" />
          <circle cx="18" cy="25.3" r="1.3" fill="#f472b6" stroke="none" />
        </g>
      )}
      {styleId === 'chef' && (
        <g stroke="#0f172a" strokeWidth="1.35" strokeLinejoin="round">
          <circle cx="12" cy="11.5" r="5" fill="#ffffff" />
          <circle cx="18" cy="9" r="5.6" fill="#ffffff" />
          <circle cx="24" cy="11.5" r="5" fill="#ffffff" />
          <rect x="10.5" y="13.5" width="15" height="6.5" rx="1.5" fill="#ffffff" />
          <circle cx="18" cy="24.5" r="7.4" fill="#ffd7b5" />
          <circle cx="15.3" cy="23.4" r="1.3" fill="#111827" stroke="none" />
          <circle cx="20.7" cy="23.4" r="1.3" fill="#111827" stroke="none" />
          <rect x="13.2" y="25.8" width="9.6" height="2.6" rx="1.3" fill="#18181b" stroke="none" />
        </g>
      )}
      {styleId === 'cowboy' && (
        <g stroke="#0f172a" strokeWidth="1.35" strokeLinejoin="round">
          <circle cx="18" cy="24.2" r="7.4" fill="#ffd7b5" />
          <polygon points="12,30.2 24,30.2 18,34" fill="#facc15" />
          <circle cx="15.3" cy="23.5" r="1.3" fill="#111827" stroke="none" />
          <circle cx="20.7" cy="23.5" r="1.3" fill="#111827" stroke="none" />
          <path d="M11 18 L12.8 9.2 L23.2 9.2 L25 18 Z" fill="#854d0e" />
          <rect x="11.2" y="14.8" width="13.6" height="3" fill="#facc15" stroke="none" />
          <ellipse cx="18" cy="18.2" rx="14.5" ry="3.2" fill="#92400e" />
        </g>
      )}
      {styleId === 'propeller' && (
        <g stroke="#0f172a" strokeWidth="1.35" strokeLinejoin="round">
          <rect x="6" y="7" width="24" height="3.2" rx="1.6" fill="#facc15" />
          <line x1="18" y1="8.6" x2="18" y2="12.5" stroke="#ffffff" strokeWidth="1.8" />
          <circle cx="18" cy="8.6" r="2" fill="#ef4444" />
          <circle cx="18" cy="23.2" r="7.8" fill="#ffd7b5" />
          <circle cx="15.3" cy="23" r="1.3" fill="#111827" stroke="none" />
          <circle cx="20.7" cy="23" r="1.3" fill="#111827" stroke="none" />
          <path d="M10 19.5 C10 13.5 26 13.5 26 19.5 Z" fill="#ef4444" />
          <ellipse cx="20" cy="19.5" rx="10" ry="2.6" fill="#facc15" />
        </g>
      )}
      {styleId === 'afro' && (
        <g stroke="#fce7f3" strokeWidth="1.05" strokeLinejoin="round">
          <circle cx="10.5" cy="14" r="6.8" fill="#5e311c" />
          <circle cx="18" cy="11.5" r="7.6" fill="#5e311c" />
          <circle cx="25.5" cy="14" r="6.8" fill="#5e311c" />
          <circle cx="10" cy="21" r="6" fill="#5e311c" />
          <circle cx="26" cy="21" r="6" fill="#5e311c" />
          <path d="M9.5 16.2 Q18 12.2 26.5 16.2" fill="none" stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="18" cy="22.8" r="7.5" fill="#ffd7b5" stroke="#0f172a" strokeWidth="1.3" />
          <rect x="10.8" y="19.6" width="14.4" height="5.2" rx="1.6" fill="#fde047" stroke="#0f172a" strokeWidth="1.2" />
          <rect x="12.2" y="20.8" width="4.8" height="2.8" rx="0.6" fill="#111827" stroke="none" />
          <rect x="19" y="20.8" width="4.8" height="2.8" rx="0.6" fill="#111827" stroke="none" />
        </g>
      )}
      {styleId === 'dino' && (
        <g stroke="#0f172a" strokeWidth="1.35" strokeLinejoin="round">
          <polygon points="12,13 15,5.5 18,12" fill="#f97316" />
          <polygon points="17.5,12 21.5,5.2 24,13" fill="#f97316" />
          <polygon points="23.5,14 29.5,10 28,18" fill="#f97316" />
          <circle cx="17.5" cy="21.5" r="10.2" fill={colorHex} />
          <circle cx="17.5" cy="22.5" r="6.8" fill="#ffd7b5" />
          <circle cx="15" cy="21.8" r="1.3" fill="#111827" stroke="none" />
          <circle cx="20" cy="21.8" r="1.3" fill="#111827" stroke="none" />
        </g>
      )}
    </>
  );
}

/**
 * Compact head-and-shoulders SVG portrait matching the 8 3D pawn silhouettes.
 * Used inside the left Roster sidebar avatars so players can immediately link
 * each player row to their 3D/2.5D board figure.
 */
export function PawnPortraitSvg({ styleId, colorHex, avatarUrl, className }: PawnPortraitProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
        className="h-full w-full rounded-full object-cover"
      />
    );
  }

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <PawnHeadMarkup styleId={styleId} colorHex={colorHex} />
    </svg>
  );
}

/**
 * Full-body SVG figure anchored at its base (0, 0) for LiteBoard25D.
 */
export function PawnFigureSvg25D({ styleId, colorHex }: { styleId: PawnStyleId; colorHex: string }) {
  return (
    <g>
      {/* Torso */}
      {styleId === 'robot' ? (
        <rect x="-8.5" y="-17" width="17" height="17" rx="2" fill={colorHex} stroke="#0f172a" strokeWidth="1.4" />
      ) : styleId === 'chef' || styleId === 'dino' ? (
        <>
          <ellipse cx="0" cy="-9" rx="10" ry="10" fill={colorHex} stroke="#0f172a" strokeWidth="1.4" />
          {styleId === 'chef' && <rect x="-5.5" y="-15" width="11" height="14" rx="2" fill="#ffffff" />}
          {styleId === 'dino' && (
            <>
              <polygon points="8,-4 17,-10 10,-12" fill={colorHex} stroke="#0f172a" strokeWidth="1.2" />
              <ellipse cx="-1" cy="-8.5" rx="4.5" ry="6.5" fill="#fef9c3" />
            </>
          )}
        </>
      ) : (
        <polygon points="-9,1 9,1 6,-17 -6,-17" fill={colorHex} stroke="#0f172a" strokeWidth="1.4" strokeLinejoin="round" />
      )}
      {styleId === 'propeller' && <rect x="-7" y="-10" width="14" height="4" fill="#ffffff" />}
      {styleId === 'afro' && <polygon points="-6,-17 6,-17 0,-11" fill="#ffffff" />}
      {styleId === 'bunny' && <circle cx="9" cy="-4" r="3.4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.1" />}
      {styleId === 'astronaut' && <rect x="-11.5" y="-16" width="5" height="11" rx="1.5" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.1" />}

      {/* Matching head silhouette perched above torso */}
      <g transform="translate(-14 -40) scale(0.78)">
        <PawnHeadMarkup styleId={styleId} colorHex={colorHex} />
      </g>
    </g>
  );
}
