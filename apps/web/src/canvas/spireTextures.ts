import * as THREE from 'three';
import type { TileType } from '@cataclysm/shared';

function adjustHex(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  hsl.l = Math.max(0.05, Math.min(0.95, hsl.l + amount));
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return `#${c.getHexString()}`;
}

function drawTileSymbol(ctx: CanvasRenderingContext2D, type: TileType, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(245, 240, 224, 0.96)';
  ctx.fillStyle = 'rgba(245, 240, 224, 0.94)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (type) {
    case 'start': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, r * 0.65);
      ctx.lineTo(-r * 0.45, -r * 0.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.62);
      ctx.lineTo(r * 0.62, -r * 0.25);
      ctx.lineTo(-r * 0.42, r * 0.14);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'gold': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.08);
      ctx.quadraticCurveTo(-r * 0.48, r * 0.52, 0, r * 0.52);
      ctx.quadraticCurveTo(r * 0.48, r * 0.52, r * 0.72, -r * 0.08);
      ctx.quadraticCurveTo(r * 0.3, r * 0.18, 0, r * 0.16);
      ctx.quadraticCurveTo(-r * 0.3, r * 0.18, -r * 0.72, -r * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.18, r * 0.32, r * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'draw': {
      ctx.save();
      ctx.rotate(-0.18);
      ctx.strokeRect(-r * 0.52, -r * 0.56, r * 0.74, r * 0.98);
      ctx.restore();
      ctx.save();
      ctx.rotate(0.14);
      ctx.fillStyle = 'rgba(14, 28, 36, 0.42)';
      ctx.fillRect(-r * 0.18, -r * 0.46, r * 0.74, r * 0.98);
      ctx.strokeRect(-r * 0.18, -r * 0.46, r * 0.74, r * 0.98);
      ctx.restore();
      break;
    }
    case 'rent': {
      // Medieval keep turret
      ctx.beginPath();
      ctx.moveTo(-r * 0.56, r * 0.56);
      ctx.lineTo(-r * 0.56, -r * 0.52);
      ctx.lineTo(-r * 0.28, -r * 0.52);
      ctx.lineTo(-r * 0.28, -r * 0.26);
      ctx.lineTo(0, -r * 0.26);
      ctx.lineTo(0, -r * 0.52);
      ctx.lineTo(r * 0.28, -r * 0.52);
      ctx.lineTo(r * 0.28, -r * 0.26);
      ctx.lineTo(r * 0.56, -r * 0.26);
      ctx.lineTo(r * 0.56, r * 0.56);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, r * 0.56, r * 0.24, Math.PI, 0);
      ctx.fill();
      break;
    }
    case 'event': {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        const rad = i % 2 === 0 ? r * 0.72 : r * 0.24;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'maze_slot': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.68, r * 0.56);
      ctx.lineTo(-r * 0.68, -r * 0.46);
      ctx.lineTo(-r * 0.36, -r * 0.46);
      ctx.lineTo(-r * 0.36, -r * 0.22);
      ctx.lineTo(-r * 0.14, -r * 0.22);
      ctx.lineTo(-r * 0.14, -r * 0.46);
      ctx.lineTo(r * 0.14, -r * 0.46);
      ctx.lineTo(r * 0.14, -r * 0.22);
      ctx.lineTo(r * 0.36, -r * 0.22);
      ctx.lineTo(r * 0.36, -r * 0.46);
      ctx.lineTo(r * 0.68, -r * 0.46);
      ctx.lineTo(r * 0.68, r * 0.56);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, r * 0.56, r * 0.24, Math.PI, 0);
      ctx.fill();
      break;
    }
    case 'altar': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.74, -r * 0.48);
      ctx.quadraticCurveTo(0, -r * 0.64, r * 0.74, -r * 0.48);
      ctx.moveTo(-r * 0.56, -r * 0.16);
      ctx.lineTo(r * 0.56, -r * 0.16);
      ctx.moveTo(-r * 0.38, -r * 0.46);
      ctx.lineTo(-r * 0.44, r * 0.6);
      ctx.moveTo(r * 0.38, -r * 0.46);
      ctx.lineTo(r * 0.44, r * 0.6);
      ctx.moveTo(0, -r * 0.48);
      ctx.lineTo(0, -r * 0.16);
      ctx.stroke();
      break;
    }
    case 'shop': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.66);
      ctx.lineTo(r * 0.58, -r * 0.38);
      ctx.quadraticCurveTo(r * 0.56, r * 0.3, 0, r * 0.68);
      ctx.quadraticCurveTo(-r * 0.56, r * 0.3, -r * 0.58, -r * 0.38);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.34);
      ctx.lineTo(0, r * 0.32);
      ctx.moveTo(-r * 0.28, -r * 0.02);
      ctx.lineTo(r * 0.28, -r * 0.02);
      ctx.stroke();
      break;
    }
    case 'hazard': {
      ctx.beginPath();
      ctx.moveTo(0, r * 0.64);
      ctx.quadraticCurveTo(r * 0.66, r * 0.48, r * 0.5, -r * 0.14);
      ctx.quadraticCurveTo(r * 0.32, r * 0.1, r * 0.2, -r * 0.68);
      ctx.quadraticCurveTo(-r * 0.22, -r * 0.34, -r * 0.26, -r * 0.04);
      ctx.quadraticCurveTo(-r * 0.44, -r * 0.2, -r * 0.5, r * 0.02);
      ctx.quadraticCurveTo(-r * 0.64, r * 0.48, 0, r * 0.64);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'summit': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.68, r * 0.46);
      ctx.lineTo(-r * 0.72, -r * 0.26);
      ctx.lineTo(-r * 0.26, r * 0.06);
      ctx.lineTo(0, -r * 0.54);
      ctx.lineTo(r * 0.26, r * 0.06);
      ctx.lineTo(r * 0.72, -r * 0.26);
      ctx.lineTo(r * 0.68, r * 0.46);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

const TIER_BEZEL_STONES = [
  { outer: '#3a4a44', frameA: '#b8945e', frameB: '#5a4428' }, // 0: 黑松苔谷
  { outer: '#4f5b69', frameA: '#c4a26c', frameB: '#5b4a33' }, // 1: 峭壁古堡
  { outer: '#352f33', frameA: '#cf7d42', frameB: '#592a17' }, // 2: 黑曜熔隙
  { outer: '#728ea8', frameA: '#bdd8ee', frameB: '#496682' }, // 3: 寒霜冰脊
  { outer: '#d6e5f2', frameA: '#f2f8ff', frameB: '#7a98b5' }, // 4: 凛冬雪巅
] as const;

function paintTileFaceCell(
  ctx: CanvasRenderingContext2D,
  size: number,
  stepNumber: number,
  type: TileType,
  faceHex: string,
  tierIndex: number,
): void {
  const stone = TIER_BEZEL_STONES[Math.max(0, Math.min(TIER_BEZEL_STONES.length - 1, tierIndex))];

  // Chiseled outer stone slab margin (matches altitude rock / frost / snow!)
  ctx.fillStyle = stone.outer;
  ctx.fillRect(0, 0, size, size);

  // Subtle stone grain on outer border
  for (let i = 0; i < 90; i++) {
    const gx = (i * 53 + stepNumber * 17) % size;
    const gy = (i * 97 + stepNumber * 29) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(gx, gy, 4, 4);
  }

  // Forged bronze / cold-steel inlaid frame
  const bezelGrad = ctx.createLinearGradient(0, 0, size, size);
  bezelGrad.addColorStop(0, stone.frameA);
  bezelGrad.addColorStop(0.5, adjustHex(stone.frameA, -0.14));
  bezelGrad.addColorStop(1, stone.frameB);
  ctx.fillStyle = bezelGrad;
  ctx.fillRect(10, 10, size - 20, size - 20);

  // Deep iron recessed groove
  ctx.fillStyle = '#11161e';
  ctx.fillRect(19, 19, size - 38, size - 38);

  // Moody jewel-toned dark medieval enamel body
  const enamel = ctx.createRadialGradient(96, 76, 14, 128, 128, 142);
  enamel.addColorStop(0, adjustHex(faceHex, 0.14));
  enamel.addColorStop(0.58, faceHex);
  enamel.addColorStop(1, adjustHex(faceHex, -0.26));
  ctx.fillStyle = enamel;
  ctx.fillRect(24, 24, size - 48, size - 48);

  // Cold alpine sheen along upper rim
  const sheen = ctx.createLinearGradient(0, 24, 0, 114);
  sheen.addColorStop(0, tierIndex >= 3 ? 'rgba(235, 248, 255, 0.36)' : 'rgba(255, 248, 232, 0.24)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(24, 24, size - 48, 90);

  // Inner hammered filigree border
  ctx.strokeStyle = tierIndex >= 3 ? 'rgba(220, 240, 255, 0.5)' : 'rgba(232, 200, 145, 0.44)';
  ctx.lineWidth = 3;
  ctx.strokeRect(33, 33, size - 66, size - 66);

  // Corner forged rivets
  ctx.fillStyle = stone.frameA;
  for (const [dx, dy] of [
    [42, 42],
    [size - 42, 42],
    [42, size - 42],
    [size - 42, size - 42],
  ]) {
    ctx.beginPath();
    ctx.arc(dx, dy, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vector emblem in upper-center zone
  ctx.save();
  ctx.shadowColor = 'rgba(6, 10, 18, 0.62)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  drawTileSymbol(ctx, type, 128, 100, 44);
  ctx.restore();

  // High-contrast dark iron step number plaque near outward edge (+Z)
  ctx.fillStyle = 'rgba(10, 15, 24, 0.78)';
  const pillW = stepNumber >= 10 ? 106 : 78;
  const pillH = 54;
  const px = (size - pillW) / 2;
  const py = 166;
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 14);
  ctx.fill();
  ctx.strokeStyle = tierIndex >= 3 ? 'rgba(196, 232, 255, 0.72)' : 'rgba(224, 188, 126, 0.68)';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.font = '900 40px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tierIndex >= 3 ? '#eef8ff' : '#f9ebd2';
  ctx.fillText(String(stepNumber), 128, py + pillH / 2 + 2);
}

/**
 * High-DPI forged-iron & chiseled stone stepping tile texture tuned to the tile's altitude biome.
 * Keeps crisp vector emblem + bold outward step number readable from climbing & bird's-eye views.
 */
export function createTileFaceTexture(
  stepNumber: number,
  type: TileType,
  faceHex: string,
  tierIndex = 0,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    paintTileFaceCell(ctx, size, stepNumber, type, faceHex, tierIndex);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface TileAtlasEntry {
  stepNumber: number;
  type: TileType;
  faceHex: string;
  tierIndex: number;
}

/**
 * Packs up to 64 stepping-tile faces into a single 8x8 (2048x2048) GPU atlas texture,
 * cutting 59 individual tile textures & draw calls down to 1 batched draw call!
 */
export function createTileFaceAtlasTexture(
  entries: ReadonlyArray<TileAtlasEntry>,
  gridCols = 8,
): THREE.CanvasTexture {
  const cellSize = 256;
  const canvas = document.createElement('canvas');
  canvas.width = cellSize * gridCols;
  canvas.height = cellSize * gridCols;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1b2430';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    entries.forEach((entry, idx) => {
      const col = idx % gridCols;
      const row = Math.floor(idx / gridCols);
      ctx.save();
      ctx.translate(col * cellSize, row * cellSize);
      paintTileFaceCell(ctx, cellSize, entry.stepNumber, entry.type, entry.faceHex, entry.tierIndex);
      ctx.restore();
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Frosted iron-and-ice northern compass crown seal painted onto Summit Tile 60. */
export function createSummitSealTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createRadialGradient(c, c, 24, c, c, c);
    bg.addColorStop(0, '#f4fbff');
    bg.addColorStop(0.36, '#cde6f9');
    bg.addColorStop(0.72, '#698eae');
    bg.addColorStop(1, '#263647');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Forged steel & frost-gold concentric rings
    ctx.strokeStyle = 'rgba(32, 48, 66, 0.82)';
    for (const [r, w] of [
      [234, 9],
      [212, 3],
      [176, 5],
      [126, 3],
      [68, 4],
    ]) {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 24 compass frost ticks
    ctx.strokeStyle = 'rgba(218, 240, 255, 0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI * 2) / 24;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 176, c + Math.sin(a) * 176);
      ctx.lineTo(c + Math.cos(a) * 212, c + Math.sin(a) * 212);
      ctx.stroke();
    }

    // 8-point Winter North Star compass
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8 - Math.PI / 2;
      const rad = i % 4 === 0 ? 174 : i % 2 === 0 ? 128 : 46;
      const x = c + Math.cos(a) * rad;
      const y = c + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const starGrad = ctx.createRadialGradient(c, c, 10, c, c, 174);
    starGrad.addColorStop(0, '#ffffff');
    starGrad.addColorStop(0.45, '#b8e8ff');
    starGrad.addColorStop(1, '#4f82ad');
    ctx.fillStyle = starGrad;
    ctx.fill();
    ctx.strokeStyle = '#1e2f42';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Luminous glacial ice core
    ctx.beginPath();
    ctx.arc(c, c, 44, 0, Math.PI * 2);
    ctx.fillStyle = '#e8f9ff';
    ctx.fill();
    ctx.strokeStyle = '#d4af6e';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Crisp "60" engraved plaques along all 4 cardinal points
    for (const rot of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(rot);
      ctx.fillStyle = 'rgba(16, 26, 38, 0.86)';
      ctx.beginPath();
      ctx.roundRect(-36, 176, 72, 38, 10);
      ctx.fill();
      ctx.strokeStyle = '#d9bc82';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.font = '900 26px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#edf7ff';
      ctx.fillText('60', 0, 196);
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Rugged chiseled mountain granite & crag fracture bump map. */
export function createStoneBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#7c7c7c';
    ctx.fillRect(0, 0, 256, 256);
    // Angular alpine rock strata & crag striations
    for (let row = 0; row < 10; row++) {
      const y = row * 26;
      const shade = 96 + ((row * 43) % 52);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 256, 24);
      ctx.fillStyle = '#2c2c2c';
      ctx.fillRect(0, y + 24, 256, 2);
      const offset = (row % 3) * 28;
      for (let col = 0; col < 6; col++) {
        const x = (col * 46 + offset) % 256;
        ctx.fillStyle = 'rgba(24,24,24,0.52)';
        ctx.fillRect(x, y, 2, 26);
      }
    }
    // Sharp diagonal cliff fractures
    ctx.strokeStyle = 'rgba(28,28,28,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const sx = (i * 59) % 256;
      const sy = (i * 83) % 256;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 22, sy + 36);
      ctx.stroke();
    }
    // Fine coarse stone grit
    for (let i = 0; i < 820; i++) {
      const x = (i * 73 + 19) % 256;
      const y = (i * 137 + 43) % 256;
      const s = 1 + (i % 3);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(x, y, s, s);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2.2);
  return tex;
}

/** Volumetric overcast mountain mist / cloud puff sprite. */
export function createCloudPuffTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const lobes: Array<[number, number, number, number]> = [
      [128, 138, 86, 0.52],
      [80, 146, 64, 0.48],
      [178, 148, 62, 0.48],
      [104, 112, 60, 0.58],
      [152, 114, 56, 0.56],
      [128, 96, 52, 0.62],
      [54, 158, 44, 0.34],
      [202, 158, 42, 0.34],
    ];
    for (const [x, y, r, alpha] of lobes) {
      const g = ctx.createRadialGradient(x, y - r * 0.2, r * 0.1, x, y, r);
      g.addColorStop(0, `rgba(244, 250, 255, ${alpha})`);
      g.addColorStop(0.56, `rgba(202, 218, 234, ${alpha * 0.62})`);
      g.addColorStop(1, 'rgba(130, 154, 180, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-atop';
    const shade = ctx.createLinearGradient(0, 60, 0, 212);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    shade.addColorStop(0.62, 'rgba(200, 216, 232, 0)');
    shade.addColorStop(1, 'rgba(54, 72, 96, 0.46)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Seamlessly tileable swirling alpine cloud belt texture wrapping the mid-upper mountain. */
export function createCloudRibbonTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const blobs: Array<[number, number, number, number, number]> = [
      [48, 66, 94, 28, 0.52],
      [122, 56, 80, 30, 0.58],
      [190, 72, 108, 25, 0.46],
      [272, 62, 74, 20, 0.28],
      [348, 58, 98, 30, 0.56],
      [428, 68, 88, 26, 0.52],
      [490, 62, 76, 22, 0.4],
    ];
    for (const [cx, cy, rx, ry, alpha] of blobs) {
      for (const ox of [-w, 0, w]) {
        ctx.save();
        ctx.translate(cx + ox, cy);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, -rx * 0.14, rx * 0.1, 0, 0, rx);
        g.addColorStop(0, `rgba(240, 248, 255, ${alpha})`);
        g.addColorStop(0.55, `rgba(196, 214, 232, ${alpha * 0.56})`);
        g.addColorStop(1, 'rgba(132, 156, 182, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createLinearGradient(0, 0, 0, h);
    mask.addColorStop(0, 'rgba(255,255,255,0)');
    mask.addColorStop(0.22, 'rgba(255,255,255,1)');
    mask.addColorStop(0.78, 'rgba(255,255,255,1)');
    mask.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Glistening frozen glacial waterfall / cascading cold alpine water sheet. */
export function createWaterfallTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const base = ctx.createLinearGradient(0, 0, w, 0);
    base.addColorStop(0, 'rgba(136, 206, 238, 0)');
    base.addColorStop(0.18, 'rgba(136, 204, 236, 0.78)');
    base.addColorStop(0.5, 'rgba(218, 244, 255, 0.94)');
    base.addColorStop(0.82, 'rgba(136, 204, 236, 0.78)');
    base.addColorStop(1, 'rgba(136, 206, 238, 0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // Glacial vertical crystalline striations & frost veins
    for (let i = 0; i < 32; i++) {
      const x = 16 + ((i * 29) % 96);
      const y = (i * 47) % h;
      const len = 42 + (i % 5) * 28;
      const rw = 2 + (i % 3) * 1.6;
      const alpha = 0.34 + (i % 4) * 0.16;
      for (const oy of [-h, 0, h]) {
        const g = ctx.createLinearGradient(0, y + oy, 0, y + oy + len);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.38, `rgba(255,255,255,${alpha})`);
        g.addColorStop(0.72, `rgba(216,245,255,${alpha * 0.85})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y + oy, rw, len);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.0);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Glowing molten magma fissure texture for Zone 2 (黑曜熔隙) volcanic cliffs. */
export function createMagmaCrackTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    // Jagged branching lava fissure
    const drawVein = (width: number, color: string, blur: number) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = color;
      ctx.shadowBlur = blur;
      ctx.beginPath();
      ctx.moveTo(64, 0);
      ctx.lineTo(52, 42);
      ctx.lineTo(74, 88);
      ctx.lineTo(56, 138);
      ctx.lineTo(72, 188);
      ctx.lineTo(58, 224);
      ctx.lineTo(64, 256);
      ctx.stroke();

      // Secondary side branches
      ctx.beginPath();
      ctx.moveTo(74, 88);
      ctx.lineTo(104, 118);
      ctx.moveTo(56, 138);
      ctx.lineTo(26, 170);
      ctx.moveTo(72, 188);
      ctx.lineTo(98, 214);
      ctx.stroke();
      ctx.restore();
    };
    drawVein(20, 'rgba(220, 48, 12, 0.55)', 18);
    drawVein(10, 'rgba(255, 112, 24, 0.88)', 8);
    drawVein(4, 'rgba(255, 234, 148, 0.98)', 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crisp crystalline alpine snowflake sprite for summit blizzard particles. */
export function createSnowflakeTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.32, 'rgba(232, 246, 255, 0.88)');
    g.addColorStop(0.68, 'rgba(196, 228, 255, 0.25)');
    g.addColorStop(1, 'rgba(196, 228, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Wind-whipped horizontal spindrift snow plume ribbon streaming off high alpine snow peaks. */
export function createSpindriftTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Streaky directional blowing snow wisps
    for (let i = 0; i < 36; i++) {
      const sx = (i * 47) % w;
      const sy = 22 + ((i * 29) % 84);
      const len = 110 + (i % 5) * 48;
      const rh = 4 + (i % 4) * 5;
      const alpha = 0.14 + (i % 5) * 0.08;
      for (const ox of [-w, 0, w]) {
        const g = ctx.createLinearGradient(sx + ox, sy, sx + ox + len, sy);
        g.addColorStop(0, 'rgba(240, 249, 255, 0)');
        g.addColorStop(0.28, `rgba(245, 252, 255, ${alpha})`);
        g.addColorStop(0.7, `rgba(220, 240, 255, ${alpha * 0.72})`);
        g.addColorStop(1, 'rgba(220, 240, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(sx + ox + len * 0.5, sy, len * 0.5, rh, -0.05, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createLinearGradient(0, 0, 0, h);
    mask.addColorStop(0, 'rgba(255,255,255,0)');
    mask.addColorStop(0.25, 'rgba(255,255,255,1)');
    mask.addColorStop(0.75, 'rgba(255,255,255,1)');
    mask.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft circular star & ice-diamond glint sprite. */
export function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(230,245,255,0.85)');
    g.addColorStop(0.55, 'rgba(180,220,255,0.22)');
    g.addColorStop(1, 'rgba(180,220,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crisp slanted raindrop streak sprite for Spring drizzle & Summer squalls. */
export function createRainStreakTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-0.18);
    const g = ctx.createLinearGradient(0, -28, 0, 28);
    g.addColorStop(0, 'rgba(200, 236, 255, 0)');
    g.addColorStop(0.35, 'rgba(214, 242, 255, 0.72)');
    g.addColorStop(0.8, 'rgba(235, 250, 255, 0.92)');
    g.addColorStop(1, 'rgba(235, 250, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(-2.2, -28, 4.4, 56);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crisp sculpted autumn leaf sprite (tinted per particle from amber-gold to crimson). */
export function createAutumnLeafTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(-0.35);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.quadraticCurveTo(18, -8, 12, 14);
    ctx.quadraticCurveTo(4, 22, 0, 24);
    ctx.quadraticCurveTo(-4, 22, -12, 14);
    ctx.quadraticCurveTo(-18, -8, 0, -22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 48, 12, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(0, 22);
    ctx.stroke();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Cold winter volumetric light curtain breaking diagonally through storm clouds onto the snow peak. */
export function createGodRayTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const streaks: Array<[number, number, number]> = [
      [18, 16, 0.28],
      [44, 24, 0.48],
      [76, 18, 0.38],
      [104, 22, 0.32],
    ];
    for (const [x, rw, alpha] of streaks) {
      const g = ctx.createLinearGradient(x - rw, 0, x + rw, 0);
      g.addColorStop(0, 'rgba(210, 236, 255, 0)');
      g.addColorStop(0.5, `rgba(232, 246, 255, ${alpha})`);
      g.addColorStop(1, 'rgba(210, 236, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rw, 0, rw * 2, h);
    }
    ctx.globalCompositeOperation = 'destination-in';
    const v = ctx.createLinearGradient(0, 0, 0, h);
    v.addColorStop(0, 'rgba(255,255,255,0)');
    v.addColorStop(0.25, 'rgba(255,255,255,0.68)');
    v.addColorStop(0.78, 'rgba(255,255,255,1)');
    v.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
