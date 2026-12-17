import * as THREE from 'three';
import type { TileType } from '@cataclysm/shared';

function adjustHex(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  hsl.l = Math.max(0.06, Math.min(0.95, hsl.l + amount));
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return `#${c.getHexString()}`;
}

function drawTileSymbol(ctx: CanvasRenderingContext2D, type: TileType, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(255, 250, 232, 0.95)';
  ctx.fillStyle = 'rgba(255, 250, 232, 0.92)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (type) {
    case 'start': {
      // Pennant flag on staff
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
      // Classic boat-shaped sycee ingot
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
      // Twin overlapping cards
      ctx.save();
      ctx.rotate(-0.18);
      ctx.strokeRect(-r * 0.52, -r * 0.56, r * 0.74, r * 0.98);
      ctx.restore();
      ctx.save();
      ctx.rotate(0.14);
      ctx.fillStyle = 'rgba(20, 48, 46, 0.35)';
      ctx.fillRect(-r * 0.18, -r * 0.46, r * 0.74, r * 0.98);
      ctx.strokeRect(-r * 0.18, -r * 0.46, r * 0.74, r * 0.98);
      ctx.restore();
      break;
    }
    case 'rent': {
      // Pavilion / house silhouette
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, 0);
      ctx.lineTo(0, -r * 0.64);
      ctx.lineTo(r * 0.72, 0);
      ctx.stroke();
      ctx.strokeRect(-r * 0.44, 0, r * 0.88, r * 0.56);
      ctx.fillRect(-r * 0.14, r * 0.2, r * 0.28, r * 0.36);
      break;
    }
    case 'event': {
      // 4-point celestial sparkle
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
      // Crenellated fortress gate wall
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
      // Torii / sanctuary shrine gate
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
      // Kite shield crest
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
      // Rising twin flame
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
      // Imperial crown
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

/**
 * High-DPI glazed cloisonné / enamel tile face printed directly onto the 3D stepping slab.
 * The step number sits near the outer edge (bottom of canvas, +Z outward) so it remains readable
 * even when a player pawn stands centered on the tile, and respects true 3D depth occlusion.
 */
export function createTileFaceTexture(
  stepNumber: number,
  type: TileType,
  faceHex: string,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Warm carved ivory-stone outer margin
    ctx.fillStyle = '#ddd0b6';
    ctx.fillRect(0, 0, size, size);

    // Subtle antique-brass inlaid bezel
    const bezelGrad = ctx.createLinearGradient(0, 0, size, size);
    bezelGrad.addColorStop(0, '#f7dc96');
    bezelGrad.addColorStop(0.5, '#b9853b');
    bezelGrad.addColorStop(1, '#7a521f');
    ctx.fillStyle = bezelGrad;
    ctx.fillRect(10, 10, size - 20, size - 20);

    // Deep recessed groove
    ctx.fillStyle = '#231a15';
    ctx.fillRect(19, 19, size - 38, size - 38);

    // Glazed jewel enamel body
    const enamel = ctx.createRadialGradient(94, 78, 12, 128, 128, 136);
    enamel.addColorStop(0, adjustHex(faceHex, 0.16));
    enamel.addColorStop(0.62, faceHex);
    enamel.addColorStop(1, adjustHex(faceHex, -0.22));
    ctx.fillStyle = enamel;
    ctx.fillRect(24, 24, size - 48, size - 48);

    // Subtle specular sheen along upper edge
    const sheen = ctx.createLinearGradient(0, 24, 0, 118);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(24, 24, size - 48, 94);

    // Inner delicate filigree line
    ctx.strokeStyle = 'rgba(255, 242, 200, 0.42)';
    ctx.lineWidth = 3;
    ctx.strokeRect(33, 33, size - 66, size - 66);

    // Corner decorative brass dots
    ctx.fillStyle = 'rgba(255, 232, 168, 0.78)';
    for (const [dx, dy] of [
      [42, 42],
      [size - 42, 42],
      [42, size - 42],
      [size - 42, size - 42],
    ]) {
      ctx.beginPath();
      ctx.arc(dx, dy, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vector emblem in upper-center zone (with subtle dark backing shadow)
    ctx.save();
    ctx.shadowColor = 'rgba(12, 10, 20, 0.48)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    drawTileSymbol(ctx, type, 128, 102, 46);
    ctx.restore();

    // Crisp step number plaque along the outward-facing edge (+Z)
    ctx.fillStyle = 'rgba(18, 14, 26, 0.56)';
    const pillW = stepNumber >= 10 ? 104 : 76;
    const pillH = 54;
    const px = (size - pillW) / 2;
    const py = 166;
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 230, 160, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.font = '900 40px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff6d6';
    ctx.fillText(String(stepNumber), 128, py + pillH / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Radiant celestial compass-rose seal painted onto the Summit Crown Dais (Tile 42). */
export function createSummitSealTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createRadialGradient(c, c, 24, c, c, c);
    bg.addColorStop(0, '#fffce8');
    bg.addColorStop(0.38, '#f7e5b4');
    bg.addColorStop(0.76, '#e0c078');
    bg.addColorStop(1, '#a97b32');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Concentric engraved brass rings
    ctx.strokeStyle = 'rgba(122, 78, 22, 0.72)';
    for (const [r, w] of [
      [234, 8],
      [212, 3],
      [176, 5],
      [126, 3],
      [66, 4],
    ]) {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 24 subtle degree rays
    ctx.strokeStyle = 'rgba(148, 96, 26, 0.35)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI * 2) / 24;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 176, c + Math.sin(a) * 176);
      ctx.lineTo(c + Math.cos(a) * 212, c + Math.sin(a) * 212);
      ctx.stroke();
    }

    // 8-point celestial star compass
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8 - Math.PI / 2;
      const rad = i % 4 === 0 ? 172 : i % 2 === 0 ? 128 : 48;
      const x = c + Math.cos(a) * rad;
      const y = c + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const starGrad = ctx.createRadialGradient(c, c, 10, c, c, 172);
    starGrad.addColorStop(0, '#ffffff');
    starGrad.addColorStop(0.5, '#ffe182');
    starGrad.addColorStop(1, '#c88c28');
    ctx.fillStyle = starGrad;
    ctx.fill();
    ctx.strokeStyle = '#7c4d12';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Inner bright sun core
    ctx.beginPath();
    ctx.arc(c, c, 44, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf2';
    ctx.fill();
    ctx.stroke();

    // Crisp "42" & crown indicator along cardinal +Z rim (bottom of canvas)
    for (const rot of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(rot);
      ctx.fillStyle = 'rgba(54, 30, 8, 0.72)';
      ctx.beginPath();
      ctx.roundRect(-34, 176, 68, 36, 10);
      ctx.fill();
      ctx.font = '900 24px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff4c2';
      ctx.fillText('42', 0, 195);
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Warm dark-walnut woodgrain for the recessed astrolabe compass ring. */
export function createWoodRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#332016';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 84; i++) {
      ctx.strokeStyle = i % 3 === 0 ? '#1f120b' : '#5e3c27';
      ctx.globalAlpha = 0.09 + (i % 5) * 0.03;
      ctx.lineWidth = 1.2 + (i % 4) * 0.8;
      ctx.beginPath();
      const y = (i / 84) * 512;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        170,
        y + (i % 2 === 0 ? 10 : -10),
        340,
        y + ((i % 3) - 1) * 9,
        512,
        y,
      );
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Subtle chiseled stone & sedimentary strata bump texture for cliff tiers. */
export function createStoneBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    // Horizontal rock strata / masonry courses
    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      const shade = 110 + ((row * 37) % 36);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 256, 30);
      ctx.fillStyle = '#383838';
      ctx.fillRect(0, y + 30, 256, 2);
      const offset = (row % 2) * 32;
      for (let col = 0; col < 5; col++) {
        const x = (col * 64 + offset) % 256;
        ctx.fillStyle = 'rgba(40,40,40,0.45)';
        ctx.fillRect(x, y, 2, 32);
      }
    }
    // Fine deterministic mineral grain
    for (let i = 0; i < 650; i++) {
      const x = (i * 73 + 19) % 256;
      const y = (i * 137 + 43) % 256;
      const s = 1 + (i % 3);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.1)';
      ctx.fillRect(x, y, s, s);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1.2);
  return tex;
}

/** Painterly multi-lobe volumetric cloud puff (bright sunlit top, softly shaded base). */
export function createCloudPuffTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const lobes: Array<[number, number, number, number]> = [
      [128, 138, 86, 0.55],
      [82, 146, 62, 0.52],
      [176, 148, 60, 0.5],
      [104, 112, 60, 0.62],
      [152, 114, 56, 0.58],
      [128, 96, 52, 0.66],
      [56, 158, 42, 0.34],
      [200, 158, 40, 0.34],
    ];
    for (const [x, y, r, alpha] of lobes) {
      const g = ctx.createRadialGradient(x, y - r * 0.22, r * 0.1, x, y, r);
      g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      g.addColorStop(0.55, `rgba(235, 232, 245, ${alpha * 0.62})`);
      g.addColorStop(1, 'rgba(180, 178, 206, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Soft underside shadow tint
    ctx.globalCompositeOperation = 'source-atop';
    const shade = ctx.createLinearGradient(0, 60, 0, 210);
    shade.addColorStop(0, 'rgba(255, 252, 246, 0.18)');
    shade.addColorStop(0.62, 'rgba(235, 228, 242, 0)');
    shade.addColorStop(1, 'rgba(92, 86, 128, 0.42)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Seamlessly tileable horizontal wispy cloud stream for the drifting mid-spire cloud rings. */
export function createCloudRibbonTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const blobs: Array<[number, number, number, number, number]> = [
      [48, 66, 92, 28, 0.48],
      [118, 56, 78, 30, 0.56],
      [186, 72, 104, 24, 0.42],
      [268, 62, 68, 18, 0.22],
      [346, 58, 96, 30, 0.54],
      [424, 68, 86, 26, 0.5],
      [488, 62, 74, 22, 0.36],
    ];
    for (const [cx, cy, rx, ry, alpha] of blobs) {
      // Draw wrapped copies so horizontal UVs tile seamlessly
      for (const ox of [-w, 0, w]) {
        ctx.save();
        ctx.translate(cx + ox, cy);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, -rx * 0.14, rx * 0.1, 0, 0, rx);
        g.addColorStop(0, `rgba(255, 253, 248, ${alpha})`);
        g.addColorStop(0.55, `rgba(244, 238, 248, ${alpha * 0.55})`);
        g.addColorStop(1, 'rgba(220, 214, 238, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    // Crisp top/bottom edge fade mask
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

/** Seamlessly vertically scrolling shimmering aqua waterfall cascade with white foam streaks. */
export function createWaterfallTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Translucent cyan-aqua core fading cleanly at left/right edges
    const base = ctx.createLinearGradient(0, 0, w, 0);
    base.addColorStop(0, 'rgba(130, 224, 248, 0)');
    base.addColorStop(0.18, 'rgba(118, 212, 240, 0.72)');
    base.addColorStop(0.5, 'rgba(176, 242, 255, 0.9)');
    base.addColorStop(0.82, 'rgba(118, 212, 240, 0.72)');
    base.addColorStop(1, 'rgba(130, 224, 248, 0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // Repeating vertical foam ribbons
    for (let i = 0; i < 28; i++) {
      const x = 18 + ((i * 29) % 92);
      const y = (i * 53) % h;
      const len = 36 + (i % 5) * 26;
      const rw = 2 + (i % 3) * 1.8;
      const alpha = 0.28 + (i % 4) * 0.16;
      for (const oy of [-h, 0, h]) {
        const g = ctx.createLinearGradient(0, y + oy, 0, y + oy + len);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.35, `rgba(255,255,255,${alpha})`);
        g.addColorStop(0.7, `rgba(235,252,255,${alpha * 0.85})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y + oy, rw, len);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft exponential circular glow sprite for twinkling stars and rising golden dust motes. */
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
    g.addColorStop(0.22, 'rgba(255,250,232,0.82)');
    g.addColorStop(0.55, 'rgba(255,236,190,0.22)');
    g.addColorStop(1, 'rgba(255,236,190,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft streaked golden volumetric light curtain for summit god-rays. */
export function createGodRayTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const streaks: Array<[number, number, number]> = [
      [18, 16, 0.32],
      [44, 24, 0.52],
      [76, 18, 0.42],
      [104, 22, 0.36],
    ];
    for (const [x, rw, alpha] of streaks) {
      const g = ctx.createLinearGradient(x - rw, 0, x + rw, 0);
      g.addColorStop(0, 'rgba(255,232,168,0)');
      g.addColorStop(0.5, `rgba(255,236,176,${alpha})`);
      g.addColorStop(1, 'rgba(255,232,168,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rw, 0, rw * 2, h);
    }
    ctx.globalCompositeOperation = 'destination-in';
    const v = ctx.createLinearGradient(0, 0, 0, h);
    v.addColorStop(0, 'rgba(255,255,255,0)');
    v.addColorStop(0.28, 'rgba(255,255,255,0.65)');
    v.addColorStop(0.8, 'rgba(255,255,255,1)');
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
