export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export type ClimateMode = 'auto' | SeasonId;

export interface SeasonClimateSpec {
  id: SeasonId;
  name: string;
  weatherLabel: string;
  badgeText: string;
  lore: string;
  accentHex: string;
  badgeBgClass: string;
  badgeBorderClass: string;
  badgeTextClass: string;
  /** 3D Sky & Lighting colors (hex strings) */
  skyZenith: string;
  skyMid: string;
  skyHorizon: string;
  skyBreak: string;
  fogHex: string;
  fogDensity: number;
  sunHex: string;
  sunIntensity: number;
  hemiSkyHex: string;
  hemiGroundHex: string;
  rimHex: string;
  cloudHex: string;
  pineLeafHex: string;
  pineTopHex: string;
  /** Weather VFX intensities (0..1) */
  rainIntensity: number;
  lightningIntensity: number;
  leafIntensity: number;
  snowIntensity: number;
  spindriftOpacity: number;
  summitSnowAlways: number;
  /** 2.5D Canvas atmospheric color grading */
  canvasFilter: string;
  overlayTint: string;
  overlayOpacity: number;
  hudGlowHex: string;
}

export const SEASON_ORDER: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

export const SEASON_SPECS: Record<SeasonId, SeasonClimateSpec> = {
  spring: {
    id: 'spring',
    name: '凛春',
    weatherLabel: '雾岚细雨',
    badgeText: '凛春 · 雾岚细雨',
    lore: '山麓寒雪初融，冷杉松谷笼罩青岚细雨，高巅仍覆千年积雪。',
    accentHex: '#6ee7b7',
    badgeBgClass: 'bg-[#102624]/85',
    badgeBorderClass: 'border-emerald-400/45',
    badgeTextClass: 'text-emerald-200',
    skyZenith: '#14262e',
    skyMid: '#30505b',
    skyHorizon: '#6f9399',
    skyBreak: '#d8f4ee',
    fogHex: '#2c464f',
    fogDensity: 0.0068,
    sunHex: '#e6faf4',
    sunIntensity: 2.15,
    hemiSkyHex: '#bce6dc',
    hemiGroundHex: '#243832',
    rimHex: '#7cc8c2',
    cloudHex: '#cfe6e4',
    pineLeafHex: '#1f4230',
    pineTopHex: '#356648',
    rainIntensity: 0.9,
    lightningIntensity: 0,
    leafIntensity: 0,
    snowIntensity: 0.32,
    spindriftOpacity: 0.45,
    summitSnowAlways: 1,
    canvasFilter: 'saturate(1.08) hue-rotate(-10deg) brightness(1.03)',
    overlayTint: 'linear-gradient(180deg, rgba(64, 158, 140, 0.14) 0%, rgba(16, 46, 48, 0.08) 55%, rgba(18, 52, 42, 0.18) 100%)',
    overlayOpacity: 0.9,
    hudGlowHex: 'rgba(110, 231, 183, 0.22)',
  },
  summer: {
    id: 'summer',
    name: '盛夏',
    weatherLabel: '炽阳雷云',
    badgeText: '盛夏 · 炽阳雷云',
    lore: '烈日破开翻涌雷云，山腰黑曜熔隙炙浪翻腾，偶有远峰雷电闪耀。',
    accentHex: '#fbbf24',
    badgeBgClass: 'bg-[#2a2010]/85',
    badgeBorderClass: 'border-amber-400/50',
    badgeTextClass: 'text-amber-200',
    skyZenith: '#1a273d',
    skyMid: '#3d5878',
    skyHorizon: '#948673',
    skyBreak: '#fff0c8',
    fogHex: '#354150',
    fogDensity: 0.0056,
    sunHex: '#fff1cc',
    sunIntensity: 2.55,
    hemiSkyHex: '#d8e4f5',
    hemiGroundHex: '#383228',
    rimHex: '#ffd18a',
    cloudHex: '#e8e2d6',
    pineLeafHex: '#1c4024',
    pineTopHex: '#2f6134',
    rainIntensity: 0.28,
    lightningIntensity: 0.85,
    leafIntensity: 0,
    snowIntensity: 0.24,
    spindriftOpacity: 0.36,
    summitSnowAlways: 1,
    canvasFilter: 'saturate(1.16) contrast(1.05) brightness(1.07) sepia(0.1)',
    overlayTint: 'linear-gradient(180deg, rgba(255, 198, 102, 0.16) 0%, rgba(196, 118, 42, 0.08) 50%, rgba(28, 44, 24, 0.12) 100%)',
    overlayOpacity: 0.9,
    hudGlowHex: 'rgba(251, 191, 36, 0.24)',
  },
  autumn: {
    id: 'autumn',
    name: '深秋',
    weatherLabel: '金风落叶',
    badgeText: '深秋 · 金风落叶',
    lore: '朔风卷起漫山金红枫叶，暮色沉郁肃杀，寒霜正悄然逼近古堡关隘。',
    accentHex: '#f97316',
    badgeBgClass: 'bg-[#2b1812]/85',
    badgeBorderClass: 'border-orange-400/50',
    badgeTextClass: 'text-orange-200',
    skyZenith: '#201c2b',
    skyMid: '#4f3e44',
    skyHorizon: '#996a52',
    skyBreak: '#ffd2a1',
    fogHex: '#3d3133',
    fogDensity: 0.0068,
    sunHex: '#ffd29e',
    sunIntensity: 2.25,
    hemiSkyHex: '#e0c0a8',
    hemiGroundHex: '#3d281c',
    rimHex: '#f29e63',
    cloudHex: '#dec8be',
    pineLeafHex: '#6b3b1e',
    pineTopHex: '#a85a24',
    rainIntensity: 0,
    lightningIntensity: 0,
    leafIntensity: 1.0,
    snowIntensity: 0.44,
    spindriftOpacity: 0.62,
    summitSnowAlways: 1,
    canvasFilter: 'saturate(1.22) sepia(0.28) hue-rotate(-14deg) brightness(0.98)',
    overlayTint: 'linear-gradient(180deg, rgba(218, 120, 58, 0.18) 0%, rgba(140, 62, 34, 0.12) 55%, rgba(62, 32, 18, 0.2) 100%)',
    overlayOpacity: 0.92,
    hudGlowHex: 'rgba(249, 115, 22, 0.24)',
  },
  winter: {
    id: 'winter',
    name: '凛冬',
    weatherLabel: '极寒暴雪',
    badgeText: '凛冬 · 极寒暴雪',
    lore: '凛冬将至！漫天鹅毛暴雪席卷全山，吹雪旗云呼啸，唯有勇者可登冰冠圣坛。',
    accentHex: '#7dd3fc',
    badgeBgClass: 'bg-[#102030]/88',
    badgeBorderClass: 'border-sky-300/55',
    badgeTextClass: 'text-sky-100',
    skyZenith: '#0e1726',
    skyMid: '#25394f',
    skyHorizon: '#587187',
    skyBreak: '#d9eeff',
    fogHex: '#243547',
    fogDensity: 0.0076,
    sunHex: '#e8f4ff',
    sunIntensity: 2.2,
    hemiSkyHex: '#c4def5',
    hemiGroundHex: '#233140',
    rimHex: '#84bcf0',
    cloudHex: '#d7e8f7',
    pineLeafHex: '#1f333b',
    pineTopHex: '#678494',
    rainIntensity: 0,
    lightningIntensity: 0,
    leafIntensity: 0,
    snowIntensity: 1.0,
    spindriftOpacity: 1.0,
    summitSnowAlways: 1,
    canvasFilter: 'saturate(0.95) brightness(1.0) contrast(1.04)',
    overlayTint: 'linear-gradient(180deg, rgba(168, 214, 255, 0.14) 0%, rgba(44, 84, 128, 0.06) 55%, rgba(12, 26, 46, 0.16) 100%)',
    overlayOpacity: 0.85,
    hudGlowHex: 'rgba(125, 211, 252, 0.26)',
  },
};

/**
 * Duration (in seconds) of each seasonal phase when auto-evolving by elapsed match time.
 * Every 45s of live gameplay OR every 3 rounds smoothly cycles Spring -> Summer -> Autumn -> Winter,
 * so players immediately experience living seasonal & climatic shifts even during relaxed rounds!
 */
export const AUTO_SEASON_SECONDS = 45;

export function resolveSeasonForGameTime(
  mode: ClimateMode,
  round: number,
  elapsedSec: number,
): { season: SeasonId; spec: SeasonClimateSpec; progressInSeason: number } {
  if (mode !== 'auto') {
    return { season: mode, spec: SEASON_SPECS[mode], progressInSeason: 0.5 };
  }
  // Combine round advancement (1 season per 3 rounds) + live elapsed match time (1 season per 45s)
  const roundOffset = Math.floor(Math.max(0, round - 1) / 3);
  const timePhase = Math.max(0, elapsedSec) / AUTO_SEASON_SECONDS;
  const totalPhase = roundOffset + timePhase;
  const idx = Math.floor(totalPhase) % SEASON_ORDER.length;
  const season = SEASON_ORDER[idx];
  return {
    season,
    spec: SEASON_SPECS[season],
    progressInSeason: totalPhase - Math.floor(totalPhase),
  };
}
