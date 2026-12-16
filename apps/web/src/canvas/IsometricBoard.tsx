import { useEffect, useRef, useState } from 'react';
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import {
  BOARD_TILES,
  type BoardTile,
  type ClientGameView,
  type PlayerPublicView,
} from '@cataclysm/shared';

interface IsometricBoardProps {
  view: ClientGameView;
}

interface PawnAnimState {
  tileIndex: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startMs: number;
  durationMs: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: number;
  life: number;
  maxLife: number;
  radius: number;
}

function shadeColor(hex: number, factor: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 0xff) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 0xff) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((hex & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

function hexStringToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16) || 0xf59e0b;
}

function projectIso(
  gridX: number,
  gridY: number,
  elevation: number,
  originX: number,
  originY: number,
  tileW: number,
  tileH: number,
  zStep: number,
): { x: number; y: number } {
  return {
    x: originX + (gridX - gridY) * (tileW * 0.52),
    y: originY + (gridX + gridY) * (tileH * 0.52) - elevation * zStep,
  };
}

export function IsometricBoard({ view }: IsometricBoardProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const dynamicLayerRef = useRef<Container | null>(null);
  const vfxLayerRef = useRef<Graphics | null>(null);
  const lavaGlowRef = useRef<Graphics | null>(null);
  const nightOverlayRef = useRef<Graphics | null>(null);
  const alarmGlowRef = useRef<Graphics | null>(null);
  const d20TextRef = useRef<Text | null>(null);
  const pawnAnimMapRef = useRef<Map<string, PawnAnimState>>(new Map());
  const particlesRef = useRef<SparkParticle[]>([]);
  const lastDiceTsRef = useRef<number>(0);

  const viewRef = useRef<ClientGameView>(view);
  viewRef.current = view;

  const [hoveredTile, setHoveredTile] = useState<BoardTile | null>(null);

  const spawnBurst = (x: number, y: number, color: number, count = 14) => {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 1.1 + Math.random() * 2.4;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        color,
        life: 0,
        maxLife: 24 + Math.random() * 18,
        radius: 2 + Math.random() * 2.2,
      });
    }
  };

  const renderDynamicEntities = (nowMs: number = Date.now()) => {
    const app = appRef.current;
    const layer = dynamicLayerRef.current;
    if (!app || !layer) return;

    layer.removeChildren();

    const w = app.screen.width;
    const h = app.screen.height;
    const scale = Math.min(w / 920, h / 580);
    const tileW = 68 * scale;
    const tileH = 36 * scale;
    const zStep = 24 * scale;
    const originX = w * 0.5;
    const originY = h * 0.34;

    const currentView = viewRef.current;

    // 1. Dynamic Tile Markers (Maze Walls, Dark Rifts, Landlord Flags)
    for (const tile of BOARD_TILES) {
      const dyn = currentView.tiles[tile.index];
      if (!dyn) continue;
      const pos = projectIso(
        tile.gridX,
        tile.gridY,
        tile.elevation,
        originX,
        originY,
        tileW,
        tileH,
        zStep,
      );

      if (dyn.hasMazeWall) {
        const wall = new Graphics();
        const ww = 18 * scale;
        const wh = 26 * scale;
        wall
          .poly([
            pos.x - ww, pos.y - 4 * scale,
            pos.x, pos.y - 10 * scale,
            pos.x + ww, pos.y - 4 * scale,
            pos.x + ww, pos.y - 4 * scale - wh,
            pos.x, pos.y - 10 * scale - wh,
            pos.x - ww, pos.y - 4 * scale - wh,
          ])
          .fill({ color: 0xea580c })
          .stroke({ color: 0xffedd5, width: 1.5 });
        wall.circle(pos.x - 6 * scale, pos.y - wh - 6 * scale, 3 * scale).fill(0xfdba74);
        wall.circle(pos.x + 6 * scale, pos.y - wh - 6 * scale, 3 * scale).fill(0xfdba74);
        layer.addChild(wall);
      }

      if (dyn.hasDarkRift) {
        const rift = new Graphics();
        rift
          .ellipse(pos.x, pos.y, 16 * scale, 8 * scale)
          .fill({ color: 0x581c87, alpha: 0.85 })
          .stroke({ color: 0xf43f5e, width: 2 });
        layer.addChild(rift);
      }

      if (dyn.ownerPlayerId) {
        const owner = currentView.players.find((p) => p.id === dyn.ownerPlayerId);
        if (owner) {
          const flag = new Graphics();
          const fx = pos.x + 14 * scale;
          const fy = pos.y - 4 * scale;
          flag
            .moveTo(fx, fy)
            .lineTo(fx, fy - 20 * scale)
            .stroke({ color: 0xfef3c7, width: 2 });
          flag
            .poly([fx, fy - 20 * scale, fx + 12 * scale, fy - 16 * scale, fx, fy - 12 * scale])
            .fill(hexStringToNum(owner.colorHex));
          layer.addChild(flag);
        }
      }
    }

    // 2. Group alive players by tile & interpolate smooth parabolic hops!
    const byTile = new Map<number, PlayerPublicView[]>();
    for (const p of currentView.players) {
      if (!p.isAlive) continue;
      const list = byTile.get(p.position) ?? [];
      list.push(p);
      byTile.set(p.position, list);
    }

    const sortedEntries = [...byTile.entries()].sort((a, b) => {
      const ta = BOARD_TILES[a[0]];
      const tb = BOARD_TILES[b[0]];
      return (ta.gridX + ta.gridY) - (tb.gridX + tb.gridY);
    });

    for (const [tileIdx, group] of sortedEntries) {
      const tile = BOARD_TILES[tileIdx];
      if (!tile) continue;
      const basePos = projectIso(
        tile.gridX,
        tile.gridY,
        tile.elevation,
        originX,
        originY,
        tileW,
        tileH,
        zStep,
      );

      group.forEach((player, idx) => {
        const spread = group.length === 1 ? 0 : (idx - (group.length - 1) / 2) * (16 * scale);
        const targetX = basePos.x + spread;
        const targetY = basePos.y - 4 * scale + (idx % 2) * (4 * scale);
        const colorNum = hexStringToNum(player.colorHex);

        // Track smooth parabolic hop animation on tile change
        let anim = pawnAnimMapRef.current.get(player.id);
        if (!anim) {
          anim = {
            tileIndex: player.position,
            fromX: targetX,
            fromY: targetY,
            toX: targetX,
            toY: targetY,
            startMs: nowMs - 1000,
            durationMs: 420,
          };
          pawnAnimMapRef.current.set(player.id, anim);
        } else if (anim.tileIndex !== player.position) {
          anim = {
            tileIndex: player.position,
            fromX: anim.toX,
            fromY: anim.toY,
            toX: targetX,
            toY: targetY,
            startMs: nowMs,
            durationMs: 440,
          };
          pawnAnimMapRef.current.set(player.id, anim);
          spawnBurst(targetX, targetY - 12 * scale, colorNum, 12);
        } else {
          anim.toX = targetX;
          anim.toY = targetY;
        }

        const rawT = Math.min(1, Math.max(0, (nowMs - anim.startMs) / anim.durationMs));
        const easeT = 1 - Math.pow(1 - rawT, 3);
        const hopArc = Math.sin(rawT * Math.PI) * 32 * scale;
        const px = anim.fromX + (anim.toX - anim.fromX) * easeT;
        const py = anim.fromY + (anim.toY - anim.fromY) * easeT - hopArc;

        const isActive = currentView.activePlayerId === player.id;
        const pawnContainer = new Container();
        const g = new Graphics();

        if (isActive) {
          const pulse = 1 + 0.12 * Math.sin(nowMs * 0.008);
          g.ellipse(px, py + hopArc + 2 * scale, 16 * scale * pulse, 8 * scale * pulse)
            .fill({ color: 0xfacc15, alpha: 0.34 })
            .stroke({ color: 0xfef08a, width: 2.2 });
        }

        g.ellipse(px, py + hopArc + 2 * scale, 10 * scale, 5 * scale).fill({
          color: 0x000000,
          alpha: 0.45,
        });

        g.poly([
          px - 8 * scale, py,
          px + 8 * scale, py,
          px + 5 * scale, py - 18 * scale,
          px - 5 * scale, py - 18 * scale,
        ])
          .fill(colorNum)
          .stroke({ color: 0xffffff, width: 1.5 });

        g.circle(px, py - 23 * scale, 6.5 * scale)
          .fill(shadeColor(colorNum, 1.15))
          .stroke({ color: 0xffffff, width: 1.5 });

        if (player.hasShield) {
          g.circle(px, py - 14 * scale, 15 * scale).stroke({
            color: 0x38bdf8,
            width: 2,
            alpha: 0.85,
          });
        }

        if (player.hasPact) {
          g.circle(px - 9 * scale, py - 28 * scale, 4 * scale).fill(0xc084fc);
        }

        if (player.isTipsy) {
          g.circle(px + 9 * scale, py - 28 * scale, 4 * scale).fill(0x22d3ee);
        }

        pawnContainer.addChild(g);

        const label = new Text({
          text: player.name.slice(0, 5),
          style: new TextStyle({
            fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif',
            fontSize: Math.max(10, Math.round(11 * scale)),
            fontWeight: 'bold',
            fill: isActive ? 0xfef08a : 0xffffff,
            stroke: { color: 0x111827, width: 3 },
          }),
        });
        label.anchor.set(0.5, 1);
        label.x = px;
        label.y = py - 32 * scale;
        pawnContainer.addChild(label);

        layer.addChild(pawnContainer);
      });
    }

    // 3. Update D20 table prop & trigger crit fireworks
    if (currentView.lastDiceRoll) {
      if (d20TextRef.current) {
        d20TextRef.current.text = `${currentView.lastDiceRoll.rawRoll}`;
      }
      if (currentView.lastDiceRoll.timestamp !== lastDiceTsRef.current) {
        lastDiceTsRef.current = currentView.lastDiceRoll.timestamp;
        if (currentView.lastDiceRoll.isCrit) {
          spawnBurst(w * 0.5, h * 0.35, 0xfacc15, 28);
        } else {
          spawnBurst(w * 0.72, h * 0.78, 0x38bdf8, 12);
        }
      }
    }

    // 4. Night power-outage dimness
    if (nightOverlayRef.current) {
      nightOverlayRef.current.alpha = currentView.timeOfDay === 'NIGHT' ? 0.42 : 0;
    }
  };

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let destroyed = false;
    const app = new Application();

    const boot = async () => {
      await app.init({
        resizeTo: container,
        backgroundAlpha: 0,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      });

      if (destroyed) {
        app.destroy(true);
        return;
      }

      container.innerHTML = '';
      container.appendChild(app.canvas);
      appRef.current = app;

      const buildStaticBoard = () => {
        app.stage.removeChildren();

        const w = app.screen.width;
        const h = app.screen.height;
        const scale = Math.min(w / 920, h / 580);
        const tileW = 68 * scale;
        const tileH = 36 * scale;
        const zStep = 24 * scale;
        const originX = w * 0.5;
        const originY = h * 0.34;

        const baseLayer = new Container();
        const tableG = new Graphics();

        const topPt = projectIso(-0.8, -0.8, -0.35, originX, originY, tileW, tileH, zStep);
        const rightPt = projectIso(6.8, -0.8, -0.35, originX, originY, tileW, tileH, zStep);
        const bottomPt = projectIso(6.8, 6.8, -0.35, originX, originY, tileW, tileH, zStep);
        const leftPt = projectIso(-0.8, 6.8, -0.35, originX, originY, tileW, tileH, zStep);
        const baseThickness = 18 * scale;

        tableG
          .poly([
            topPt.x, topPt.y + baseThickness + 10 * scale,
            rightPt.x + 10 * scale, rightPt.y + baseThickness + 10 * scale,
            bottomPt.x, bottomPt.y + baseThickness + 16 * scale,
            leftPt.x - 10 * scale, leftPt.y + baseThickness + 10 * scale,
          ])
          .fill({ color: 0x090604, alpha: 0.55 });

        tableG
          .poly([
            leftPt.x, leftPt.y,
            bottomPt.x, bottomPt.y,
            bottomPt.x, bottomPt.y + baseThickness,
            leftPt.x, leftPt.y + baseThickness,
          ])
          .fill(0x1d4ed8);
        tableG
          .poly([
            bottomPt.x, bottomPt.y,
            rightPt.x, rightPt.y,
            rightPt.x, rightPt.y + baseThickness,
            bottomPt.x, bottomPt.y + baseThickness,
          ])
          .fill(0x1e3a8a);

        tableG
          .poly([topPt.x, topPt.y, rightPt.x, rightPt.y, bottomPt.x, bottomPt.y, leftPt.x, leftPt.y])
          .fill(0x15803d)
          .stroke({ color: 0x2563eb, width: 4 * scale });

        baseLayer.addChild(tableG);

        // Decorative Geek Props around the tea table
        const propsG = new Graphics();

        // Left: Bacardi Breezer glass bottle
        const bx = w * 0.12;
        const by = h * 0.56;
        propsG.ellipse(bx, by + 4 * scale, 18 * scale, 8 * scale).fill({ color: 0x000000, alpha: 0.35 });
        propsG.roundRect(bx - 12 * scale, by - 46 * scale, 24 * scale, 48 * scale, 6 * scale).fill(0x06b6d4).stroke({ color: 0xa5f3fc, width: 1.5 });
        propsG.roundRect(bx - 6 * scale, by - 70 * scale, 12 * scale, 26 * scale, 3 * scale).fill(0x22d3ee);
        propsG.rect(bx - 11 * scale, by - 32 * scale, 22 * scale, 18 * scale).fill(0xfef08a);

        // Shiny Gold Ingots
        const drawIngot = (ix: number, iy: number) => {
          propsG.ellipse(ix, iy + 3 * scale, 18 * scale, 7 * scale).fill({ color: 0x000000, alpha: 0.35 });
          propsG
            .poly([ix - 18 * scale, iy - 6 * scale, ix + 18 * scale, iy - 6 * scale, ix + 11 * scale, iy + 4 * scale, ix - 11 * scale, iy + 4 * scale])
            .fill(0xd97706)
            .stroke({ color: 0xfde047, width: 1.5 });
          propsG.ellipse(ix, iy - 7 * scale, 10 * scale, 6 * scale).fill(0xfacc15);
        };
        drawIngot(w * 0.2, h * 0.33);
        drawIngot(w * 0.8, h * 0.29);

        // Lower-right: Glowing Cyan 20-Sided Die (D20)
        const dx = w * 0.74;
        const dy = h * 0.79;
        propsG.ellipse(dx, dy + 16 * scale, 20 * scale, 8 * scale).fill({ color: 0x000000, alpha: 0.4 });
        propsG
          .poly([
            dx, dy - 20 * scale,
            dx + 19 * scale, dy - 6 * scale,
            dx + 12 * scale, dy + 15 * scale,
            dx - 12 * scale, dy + 15 * scale,
            dx - 19 * scale, dy - 6 * scale,
          ])
          .fill(0x0ea5e9)
          .stroke({ color: 0xbae6fd, width: 2 });

        // Right-middle: Iconic RED "WHY?" Alarm Dome Button
        const ax = w * 0.87;
        const ay = h * 0.54;
        propsG.ellipse(ax, ay + 6 * scale, 28 * scale, 14 * scale).fill({ color: 0x000000, alpha: 0.4 });
        propsG.roundRect(ax - 26 * scale, ay - 8 * scale, 52 * scale, 20 * scale, 6 * scale).fill(0x78350f).stroke({ color: 0xfde68a, width: 1.5 });
        propsG.circle(ax, ay - 10 * scale, 18 * scale).fill(0xdc2626).stroke({ color: 0xfca5a5, width: 2 });
        propsG.circle(ax - 5 * scale, ay - 16 * scale, 5 * scale).fill({ color: 0xffffff, alpha: 0.55 });

        baseLayer.addChild(propsG);

        const d20Txt = new Text({
          text: `${viewRef.current.lastDiceRoll?.rawRoll ?? 20}`,
          style: new TextStyle({
            fontFamily: 'system-ui, sans-serif',
            fontSize: Math.max(11, Math.round(13 * scale)),
            fontWeight: '900',
            fill: 0xf0f9ff,
            stroke: { color: 0x0c4a6e, width: 2.5 },
          }),
        });
        d20Txt.anchor.set(0.5, 0.5);
        d20Txt.x = dx;
        d20Txt.y = dy;
        d20TextRef.current = d20Txt;
        baseLayer.addChild(d20Txt);

        const alarmTxt = new Text({
          text: '禁“为什么”',
          style: new TextStyle({
            fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif',
            fontSize: Math.max(9, Math.round(10 * scale)),
            fontWeight: 'bold',
            fill: 0xfecaca,
          }),
        });
        alarmTxt.anchor.set(0.5, 0);
        alarmTxt.x = ax;
        alarmTxt.y = ay + 14 * scale;
        baseLayer.addChild(alarmTxt);

        app.stage.addChild(baseLayer);

        // Central Volcanic Chuangjie Mountain Core + Breathing Molten Cracks
        const mtnPos = projectIso(2.5, 2.5, 0, originX, originY, tileW, tileH, zStep);
        const mtnG = new Graphics();
        mtnG
          .poly([
            mtnPos.x - 110 * scale, mtnPos.y + 42 * scale,
            mtnPos.x - 52 * scale, mtnPos.y - 84 * scale,
            mtnPos.x, mtnPos.y - 142 * scale,
            mtnPos.x + 56 * scale, mtnPos.y - 82 * scale,
            mtnPos.x + 112 * scale, mtnPos.y + 38 * scale,
            mtnPos.x, mtnPos.y + 84 * scale,
          ])
          .fill(0x44403c)
          .stroke({ color: 0x292524, width: 2 });
        app.stage.addChild(mtnG);

        const lavaG = new Graphics();
        lavaG
          .moveTo(mtnPos.x, mtnPos.y - 134 * scale)
          .lineTo(mtnPos.x - 14 * scale, mtnPos.y - 78 * scale)
          .lineTo(mtnPos.x + 10 * scale, mtnPos.y - 42 * scale)
          .lineTo(mtnPos.x - 20 * scale, mtnPos.y + 10 * scale)
          .stroke({ color: 0xf97316, width: 4.5 * scale });
        lavaG
          .moveTo(mtnPos.x + 6 * scale, mtnPos.y - 122 * scale)
          .lineTo(mtnPos.x + 28 * scale, mtnPos.y - 60 * scale)
          .lineTo(mtnPos.x + 12 * scale, mtnPos.y - 8 * scale)
          .stroke({ color: 0xfacc15, width: 2.8 * scale });
        lavaGlowRef.current = lavaG;
        app.stage.addChild(lavaG);

        // 42 Lego Spiral Tiles
        const tilesLayer = new Container();
        const sortedTiles = [...BOARD_TILES].sort(
          (a, b) => a.gridX + a.gridY + a.elevation * 0.4 - (b.gridX + b.gridY + b.elevation * 0.4),
        );

        for (const tile of sortedTiles) {
          const pos = projectIso(
            tile.gridX,
            tile.gridY,
            tile.elevation,
            originX,
            originY,
            tileW,
            tileH,
            zStep,
          );
          const hw = tileW * 0.46;
          const hh = tileH * 0.46;
          const depth = (14 + tile.elevation * 4) * scale;

          const tileG = new Graphics();
          const topColor = tile.legoColor;
          const leftColor = shadeColor(topColor, 0.78);
          const rightColor = shadeColor(topColor, 0.58);

          tileG
            .poly([pos.x - hw, pos.y, pos.x, pos.y + hh, pos.x, pos.y + hh + depth, pos.x - hw, pos.y + depth])
            .fill(leftColor);
          tileG
            .poly([pos.x, pos.y + hh, pos.x + hw, pos.y, pos.x + hw, pos.y + depth, pos.x, pos.y + hh + depth])
            .fill(rightColor);
          tileG
            .poly([pos.x, pos.y - hh, pos.x + hw, pos.y, pos.x, pos.y + hh, pos.x - hw, pos.y])
            .fill(topColor)
            .stroke({
              color: tile.type === 'summit' ? 0xfef08a : 0xffffff,
              width: tile.type === 'summit' ? 2.5 : 1,
              alpha: 0.65,
            });

          const studColor = shadeColor(topColor, 1.18);
          for (const [ox, oy] of [
            [-hw * 0.3, 0],
            [hw * 0.3, 0],
            [0, -hh * 0.35],
            [0, hh * 0.35],
          ]) {
            tileG.ellipse(pos.x + ox, pos.y + oy, 3.2 * scale, 1.8 * scale).fill(studColor);
          }

          tileG.eventMode = 'static';
          tileG.cursor = 'pointer';
          tileG.on('pointerover', () => setHoveredTile(tile));
          tileG.on('pointerout', () => setHoveredTile((prev) => (prev?.index === tile.index ? null : prev)));

          tilesLayer.addChild(tileG);

          const stepTxt = new Text({
            text: tile.type === 'summit' ? '🏔️42' : `${tile.stepNumber}`,
            style: new TextStyle({
              fontFamily: 'system-ui, sans-serif',
              fontSize: Math.max(8, Math.round((tile.type === 'summit' ? 12 : 9.5) * scale)),
              fontWeight: 'bold',
              fill: tile.type === 'summit' ? 0x1c1917 : 0xffffff,
              stroke: tile.type === 'summit' ? { color: 0xfef08a, width: 2 } : { color: 0x000000, width: 2.5 },
            }),
          });
          stepTxt.anchor.set(0.5, 0.5);
          stepTxt.x = pos.x;
          stepTxt.y = pos.y;
          tilesLayer.addChild(stepTxt);
        }

        app.stage.addChild(tilesLayer);

        // Dynamic Entity Layer
        const dynLayer = new Container();
        dynamicLayerRef.current = dynLayer;
        app.stage.addChild(dynLayer);

        // VFX Particles Layer
        const vfxG = new Graphics();
        vfxG.eventMode = 'none';
        vfxLayerRef.current = vfxG;
        app.stage.addChild(vfxG);

        // Night Blackout Layer
        const nightOverlay = new Graphics();
        nightOverlay.rect(0, 0, w, h).fill(0x0b1026);
        nightOverlay.alpha = 0;
        nightOverlay.eventMode = 'none';
        nightOverlayRef.current = nightOverlay;
        app.stage.addChild(nightOverlay);

        // Red Alarm Glow
        const alarmGlow = new Graphics();
        alarmGlow.circle(ax, ay - 10 * scale, 56 * scale).fill({ color: 0xef4444, alpha: 0.45 });
        alarmGlow.alpha = 0;
        alarmGlow.eventMode = 'none';
        alarmGlowRef.current = alarmGlow;
        app.stage.addChild(alarmGlow);

        renderDynamicEntities(Date.now());
      };

      buildStaticBoard();

      app.ticker.add(() => {
        const nowMs = Date.now();

        // 1. Breathing molten lava cracks
        if (lavaGlowRef.current) {
          lavaGlowRef.current.alpha = 0.65 + 0.35 * Math.sin(nowMs * 0.004);
        }

        // 2. Smooth pawn hopping & active ring pulse
        let anyHopping = false;
        for (const a of pawnAnimMapRef.current.values()) {
          if (nowMs - a.startMs <= a.durationMs + 40) {
            anyHopping = true;
            break;
          }
        }
        if (anyHopping || viewRef.current.activePlayerId) {
          renderDynamicEntities(nowMs);
        }

        // 3. Spark Particles VFX
        if (vfxLayerRef.current) {
          const vg = vfxLayerRef.current;
          vg.clear();
          const nextParticles: SparkParticle[] = [];
          for (const pt of particlesRef.current) {
            pt.x += pt.vx;
            pt.y += pt.vy;
            pt.vy += 0.09; // gentle gravity
            pt.life += 1;
            if (pt.life < pt.maxLife) {
              const alpha = 1 - pt.life / pt.maxLife;
              vg.circle(pt.x, pt.y, pt.radius * alpha).fill({ color: pt.color, alpha });
              nextParticles.push(pt);
            }
          }
          particlesRef.current = nextParticles;
        }

        // 4. Red Alarm pulse
        if (alarmGlowRef.current) {
          const isFlashing = viewRef.current.alarmFlashUntilMs > nowMs;
          alarmGlowRef.current.alpha = isFlashing
            ? 0.4 + 0.55 * Math.abs(Math.sin(nowMs * 0.015))
            : 0;
        }
      });

      const ro = new ResizeObserver(() => {
        if (!destroyed && appRef.current) {
          appRef.current.resize();
          pawnAnimMapRef.current.clear();
          buildStaticBoard();
        }
      });
      ro.observe(container);

      return () => ro.disconnect();
    };

    let disconnectObserver: (() => void) | undefined;
    boot().then((fn) => {
      disconnectObserver = fn;
    });

    return () => {
      destroyed = true;
      disconnectObserver?.();
      if (appRef.current) {
        appRef.current.destroy(true);
        appRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    renderDynamicEntities(Date.now());
  }, [view]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-amber-500/25 bg-[radial-gradient(circle_at_50%_40%,rgba(120,74,40,0.38),rgba(20,13,9,0.92))] shadow-2xl">
      <div ref={hostRef} className="h-full w-full min-h-[340px]" />

      {hoveredTile && (
        <div className="pointer-events-none absolute left-3 top-3 z-20 max-w-xs rounded-xl border border-amber-400/40 bg-stone-950/90 px-3 py-2 text-xs shadow-lg backdrop-blur">
          <div className="flex items-center gap-2 font-bold text-amber-300">
            <span>第 {hoveredTile.stepNumber} 格</span>
            <span>·</span>
            <span>{hoveredTile.label}</span>
          </div>
          <p className="mt-1 text-stone-300">{hoveredTile.description}</p>
          {view.tiles[hoveredTile.index]?.hasMazeWall && (
            <p className="mt-1 font-semibold text-orange-400">🧱 当前存在乐高迷宫高墙！</p>
          )}
          {view.tiles[hoveredTile.index]?.hasDarkRift && (
            <p className="mt-1 font-semibold text-fuchsia-400">🕳️ 当前潜伏魔王暗黑裂隙！</p>
          )}
        </div>
      )}

      {view.lastDiceRoll && Date.now() - view.lastDiceRoll.timestamp < 9000 && (
        <div className="pointer-events-none absolute right-3 top-3 z-20 rounded-xl border border-cyan-400/50 bg-slate-950/90 px-3.5 py-2 text-right shadow-lg backdrop-blur">
          <div className="text-[11px] text-cyan-300">
            🎲 {view.lastDiceRoll.playerName} 掷出{view.lastDiceRoll.isCursedDice ? '异种骰' : ' 20 面骰'}
          </div>
          <div className="flex items-baseline justify-end gap-2">
            <span className="text-2xl font-black text-cyan-200">{view.lastDiceRoll.rawRoll}</span>
            <span className="text-xs font-semibold text-amber-300">
              {view.lastDiceRoll.isCrit
                ? '🔥 暴击连击 +6格'
                : view.lastDiceRoll.isFumble
                  ? '💥 大失败'
                  : `前进 ${view.lastDiceRoll.steps} 格`}
            </span>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute bottom-2 left-3 flex flex-wrap gap-2 text-[11px] text-amber-100/75">
        <span className="rounded-md bg-black/45 px-2 py-0.5">悬停积木查看格子规则</span>
        <span className="rounded-md bg-black/45 px-2 py-0.5">🏔️ 第 42 格：触发飞跃创界山跨界终局</span>
      </div>
    </div>
  );
}
