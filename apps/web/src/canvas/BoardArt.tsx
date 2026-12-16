import { memo } from 'react';
import { BOARD_TILES, type BoardTile, type TileType } from '@cataclysm/shared';
import { ArrowUpRight, Castle, Coins, Copy, Flame, Gem, House, ShoppingBag, Sparkles, Trophy } from 'lucide-react';
import { TABLE_THEMES, tilePoint, type Palette, type TableTheme } from './themes';

const symbols: Record<TileType, typeof House> = {
  start: ArrowUpRight, gold: Coins, draw: Copy, rent: House, event: Sparkles,
  maze_slot: Castle, altar: Gem, shop: ShoppingBag, hazard: Flame, summit: Trophy,
};

function Peak({ palette: p }: { palette: Palette }) {
  return (
    <g transform="translate(470 286)" pointerEvents="none">
      <ellipse rx="114" ry="58" fill="url(#aura)" />
      <path d="M-103 8L0 -48L103 8V26L0 84L-103 26Z" fill={p.shadow} stroke={p.rim} strokeWidth="2"/>
      <path d="M-103 8L0 -48L103 8L0 66Z" fill={p.base} stroke={p.accent} strokeWidth="2"/>
      <path d="M-89 8L0 -40L89 8L0 58Z" fill="none" stroke={p.accent} strokeDasharray="3 5"/>
      {p.id === 'ember' && <>
        <ellipse rx="85" ry="40" fill="#fd500c"/>
        <path d="M-86 6L-49 -30L-24 -81L18 -87L51 -33L86 3L46 30L-22 36Z" fill="#522132"/>
        <path d="M-86 6L-49 -30L-24 -81L-12 -79L-25 -25L-58 12Z" fill="#af4a37"/>
        <path d="M-22 34L-25 -25L-12 -79L15 -77L8 -38L37 25Z" fill="#813039"/>
        <path d="M51 -33L18 -87L29 -43L62 10L86 3Z" fill="#a14036"/>
        <g fill="none" stroke="#ff5f16" strokeWidth="8">
          <path d="M-18 -79L-29 -42L-49 -32L-58 -10L-81 6M-3 -75L6 -52L-5 -29L7 -4M19 -82L30 -49L47 -30L59 -8L76 3"/>
          <path stroke="#ffdc57" strokeWidth="3" d="M-18 -79L-29 -42L-49 -32L-58 -10L-81 6M-3 -75L6 -52L-5 -29L7 -4M19 -82L30 -49L47 -30L59 -8L76 3"/>
        </g>
        <ellipse cy="-81" rx="25" ry="10" fill="#fff0a1" stroke="#ff6613" strokeWidth="6"/>
        <ellipse className="peak-light" cy="-85" rx="58" ry="43" fill="url(#aura)"/>
        <path fill="#ff7415" d="M-16 -82Q-23 -97 -10 -111L-7 -95Q5 -106 3 -127Q24 -100 15 -82Z"/>
        <path fill="#fff192" d="M-9 -82Q-12 -94 -2 -103L0 -90L9 -106Q15 -89 8 -82Z"/>
      </>}
      {p.id === 'aurora' && <>
        <ellipse rx="76" ry="34" fill="#62c8fe" opacity=".4"/>
        {[[-45,-4,0.65,-29],[43,-4,0.72,31],[0,-5,1,0]].map(([x,y,k,r]) =>
          <g key={x} transform={`translate(${x} ${y}) rotate(${r}) scale(${k})`}>
            <path d="M0 -119L32 -70L22 0L0 15L-25 0L-31 -70Z" fill="#456aed" stroke="#9ff9ff" strokeWidth="2"/>
            <path d="M0 -119L-31 -70L-5 -49L32 -70Z" fill="#abfaff"/>
            <path d="M0 -119L-5 -49L32 -70Z" fill="#50c0ff"/>
            <path d="M-5 -49L0 15L-25 0L-31 -70Z" fill="#7cfcff"/>
            <path d="M-5 -49L22 0L32 -70Z" fill="#8e95ff"/>
            <path d="M0 -119L-5 -49L0 15M-31 -70L-5 -49L32 -70" fill="none" stroke="white" strokeWidth="2"/>
          </g>)}
        <ellipse className="peak-light" cy="-62" rx="95" ry="62" fill="url(#aura)"/>
        <ellipse cy="-39" rx="88" ry="24" fill="none" stroke="#acffff" strokeWidth="2" transform="rotate(-16)"/>
      </>}
      {p.id === 'jade' && <>
        <circle cy="-58" r="53" fill="#ffd789"/>
        <path d="M-88 5L-50 -54L-24 -25L8 -84L36 -28L51 -45L84 4L0 42Z" fill="#277069"/>
        <path d="M-85 5L-50 -54L-64 2L-24 -25L-29 27ZM34 6L51 -45L81 4Z" fill="#72b78a"/>
        <g stroke="#eabd70" strokeWidth="2">
          {[0,1,2].map(i => <g key={i} transform={`translate(0 ${6-i*32}) scale(${1-i*.13})`}>
            <rect x="-29" y="-31" width="58" height="32" fill="#b43b32"/>
            <path d="M-19 0V-27M-9 0V-27M9 0V-27M19 0V-27" stroke="#ffe39a" strokeWidth="5"/>
            <path d="M-52 -38Q-32 -27 0 -58Q32 -27 52 -38L33 -25H-33Z" fill="#102f35"/>
          </g>)}
          <path d="M0 -100V-125"/><circle cy="-123" r="3" fill="#ffe48b"/>
        </g>
        <path d="M-97 -6H-46M-71 -13H-32M36 -8H98M62 -16H83" stroke="#fff4d5" strokeWidth="5" strokeLinecap="round"/>
      </>}
    </g>
  );
}

function Scenery({ p }: { p: Palette }) {
  return (
    <g pointerEvents="none">
      {p.id === 'ember' && Array.from({length: 18}, (_,i) =>
        <g transform={`translate(0 ${i*36-20})`} key={i} fill="none">
          <path d="M0 0H940" stroke="#110818" strokeWidth="3" opacity=".2"/>
          <path d={`M0 9 Q${180+i*39} ${i%2 ? -4 : 28} 940 9M0 23Q500 8 940 26`} stroke="#ffd491" opacity=".06"/>
        </g>)}
      {p.id === 'aurora' && [0,1,2,3].map(i =>
        <ellipse key={i} cx="470" cy="293" rx={370+i*36} ry={197+i*32} transform={`rotate(${i*12-18} 470 293)`}
          fill="none" stroke={p.accent} opacity=".35" strokeDasharray={i%2 ? '4 7' : 'none'}/>)}
      {p.id === 'jade' && [0,1].map(i => <g key={i} transform={i ? 'translate(940 0) scale(-1 1)' : ''}>
        <path d="M0 200L80 85L116 133L210 44L344 213Z" fill="#baf4cc" opacity=".17"/>
        <path d="M0 220L90 123L126 169L193 104L258 229Z" fill="#62b599" opacity=".4"/>
        <path d="M0 181Q54 124 120 180Q136 144 217 175V210H0Z" fill="#d3fff0" opacity=".27"/>
        {[0,1,2,3].map(j => <path key={j} d={`M0 ${424+j*24} Q80 ${403+j*29} 200 ${465+j*27}T390 ${537+j*24}`}
          fill="none" stroke="#f4ebad" opacity=".32" strokeWidth="2"/>)}
      </g>)}
      {Array.from({length: 104}, (_,i) => <circle key={i} cx={(73*i+17)%933} cy={(19*i*i+35*i)%577}
        r={i%6===0 ? 2.3 : 1} fill={p.accent} opacity={i%3===0 ? .85 : .38}/>)}
      <ellipse cx="470" cy="338" rx="420" ry="212" fill="url(#shade)"/>
      <path d="M29 289L470 42L911 289V319L470 566L29 319Z" fill={p.shadow} stroke={p.rim} strokeWidth="3"/>
      <path d="M29 305L470 552L911 305" fill="none" stroke={p.accent} strokeWidth="2" opacity=".8"/>
      <path d="M29 289L470 42L911 289L470 536Z" fill={p.base} stroke={p.accent} strokeWidth="3"/>
      <path d="M39 289L470 48L901 289L470 530Z" fill={p.shadow} stroke={p.rim} strokeWidth="4"/>
      <path d="M190 279L470 123L750 279L470 435Z" fill={p.base}/>
      <g transform="translate(790 80) rotate(-16)">
        <ellipse cy="45" rx="27" ry="8" fill="#070514" opacity=".45"/>
        <path d="M-9 -39H9V-12Q9 -7 18 2V38Q0 48 -18 38V2Q-9 -7 -9 -12Z"
          fill="#39b6b1" stroke="#90eee2" strokeWidth="2"/>
        <path d="M-5 -37V-12L-12 4V37" stroke="#f4ffff" strokeWidth="4" fill="none" opacity=".65"/>
        <path d="M-17 6Q0 11 17 6V30Q0 35 -17 30Z" fill="#ffedb7"/>
        <path d="M0 10L7 18L0 27L-7 18Z" fill="#cd462d"/>
        <rect x="-12" y="-44" width="24" height="9" rx="3" fill="#ffbd51" stroke="#ffdea7"/>
      </g>
      <g transform="translate(858 100)">
        <ellipse cy="24" rx="38" ry="12" fill="#070514" opacity=".42"/>
        <rect x="-32" y="8" width="64" height="18" rx="7" fill={p.rim}/>
        <ellipse cy="10" rx="32" ry="9" fill={p.shadow} stroke={p.accent} strokeWidth="2"/>
        <path d="M-23 11V-3A23 23 0 0 1 23 -3V11Q0 19 -23 11" fill="#a31f39" stroke="#ff8769" strokeWidth="2"/>
        <path d="M-16 2Q-17 -14 -7 -18" fill="none" stroke="#ffd0ab" strokeWidth="5" strokeLinecap="round"/>
        <circle className="alarm-lamp" r="51" fill="url(#aura)" opacity="0"/>
      </g>
      <g transform="translate(817 458) rotate(12)">
        <ellipse cy="44" rx="54" ry="14" fill="#060412" opacity=".5"/>
        <path d="M0 -48L43 -19L39 25L1 49L-40 25L-43 -19Z" fill={p.rim} stroke={p.accent} strokeWidth="3"/>
        <path d="M0 -48L-28 18H28Z" fill={p.base}/>
        <path d="M-28 18L-40 25L1 49L39 25L28 18Z" fill={p.shadow}/>
        <path d="M0 -48L-28 18L-43 -19L0 -13L43 -19L28 18L0 -48M-28 18H28L39 25M-28 18L-40 25M0 49L28 18M0 49L-28 18" fill="none" stroke={p.accent} strokeWidth="1.6"/>
      </g>
      {[0,1,2].map((i) => <g key={i} transform={`translate(${100+i*31} ${448+[0,20,6][i]})`}>
        {Array.from({length: [5,2,3][i]},(_,j) => <g key={j} transform={`translate(0 ${-j*7})`}>
          <ellipse cy="6" rx="23" ry="12" fill="#9e4e1c" stroke="#4b280d"/>
          <ellipse rx="23" ry="12" fill="#ffbf41" stroke="#ffe19d" strokeWidth="2"/>
          <ellipse rx="16" ry="8" fill="none" stroke="#ba6518"/>
          <path d="M-6 0L0 -4L6 0L0 4Z" fill="#9f591c"/>
        </g>)}
      </g>)}
    </g>
  );
}

export const BoardArt = memo(function BoardArt({ theme, hover, inspect }: {
  theme: TableTheme; hover: (t: BoardTile | null) => void; inspect: (t: BoardTile) => void;
}) {
  const p = TABLE_THEMES[theme];
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 940 580" aria-label="创界山棋盘">
      <defs>
        <linearGradient id="facet" x2="0" y2="1">
          <stop stopColor="white" stopOpacity=".5"/><stop offset=".48" stopColor="white" stopOpacity=".04"/>
          <stop offset="1" stopColor="#321643" stopOpacity=".22"/>
        </linearGradient>
        <radialGradient id="aura"><stop stopColor={p.accent}/><stop offset="1" stopColor={p.accent} stopOpacity="0"/></radialGradient>
        <radialGradient id="shade"><stop stopColor="#000"/><stop offset="1" stopColor="#000" stopOpacity="0"/></radialGradient>
      </defs>
      <Scenery p={p}/>
      {BOARD_TILES.map(t => {
        const {x,y} = tilePoint(t.index);
        const face = p.faces[t.type];
        const Icon = symbols[t.type];
        const summit = t.type === 'summit';
        return (
          <g key={t.index}>
            {summit && <Peak palette={p}/>}
            <g className="tile-art" transform={`translate(${x} ${y})`} tabIndex={0} onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inspect(t); }
              }} role="button" aria-label={`第${t.stepNumber}格 ${t.label}`}
              onPointerEnter={e => { if (e.pointerType === 'mouse') hover(t); }} onPointerLeave={() => hover(null)}
              onClick={() => inspect(t)}>
              <path d="M-58 0V12L0 45L58 12V0Z" fill={face}/>
              <path d="M-58 0V12L0 45V32Z" fill="#220c2c" opacity=".36"/>
              <path d="M58 0V12L0 45V32Z" fill="#140723" opacity=".65"/>
              <path d="M-58 0L0 -32L58 0L0 32Z" fill={face} stroke="#ffffff80" strokeWidth="1.5"/>
              <path d="M-58 0L0 -32L58 0L0 32Z" fill="url(#facet)"/>
              <path d="M-48 0L0 -26L48 0L0 26Z" fill="none" stroke="#fffaea" opacity=".5"/>
              <g color="#221932">
                <Icon x="-26" y="-8" width="16" height="16" strokeWidth="2.4"/>
                <text x="9" y="6" fill="currentColor" textAnchor="middle" fontWeight="900" fontSize="18" fontFamily="Arial">{t.stepNumber}</text>
              </g>
            </g>
          </g>
        );
      })}
    </svg>
  );
});
