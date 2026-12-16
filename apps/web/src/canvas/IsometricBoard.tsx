import { useCallback, useEffect, useRef, useState } from 'react';
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import {
  BOARD_TILES,
  type BoardTile,
  type ClientGameView,
  type PlayerPublicView,
} from '@cataclysm/shared';

import { BoardArt } from './BoardArt';
import { sceneHeight, sceneWidth, tilePoint, TABLE_THEMES, type TableTheme } from './themes';

interface IsometricBoardProps {
  theme: TableTheme;
  view: ClientGameView;
  canPickPlayer?: boolean;
  onPickPlayer?: (p: PlayerPublicView) => void;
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

export function IsometricBoard({ view, theme, canPickPlayer = false, onPickPlayer }: IsometricBoardProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const dynamicLayerRef = useRef<Container | null>(null);
  const activeRing = useRef<Graphics | null>(null);
  const vfxLayerRef = useRef<Graphics | null>(null);
  const nightOverlayRef = useRef<Graphics | null>(null);
  const pawnAnimMapRef = useRef<Map<string, PawnAnimState>>(new Map());
  const particlesRef = useRef<SparkParticle[]>([]);
  const lastDiceTsRef = useRef<number>(0);

  const viewRef = useRef<ClientGameView>(view);
  viewRef.current = view;
  const pickRef = useRef<{ canPick: boolean; onPick?: (p: PlayerPublicView) => void }>({
    canPick: canPickPlayer,
    onPick: onPickPlayer,
  });
  pickRef.current = { canPick: canPickPlayer, onPick: onPickPlayer };

  const [hoveredTile, setHoveredTile] = useState<BoardTile | null>(null);

  const [pinnedTile, setPinnedTile] = useState<BoardTile | null>(null);
  const pin = useCallback((tile: BoardTile) => {
    setPinnedTile(prev => prev?.index === tile.index ? null : tile);
  }, []);
  const info = hoveredTile ?? pinnedTile;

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

    activeRing.current = null;
    for (const child of layer.removeChildren()) child.destroy({ children: true });

    const w = app.screen.width;
    const h = app.screen.height;
    const scale = Math.min(w / sceneWidth, h / sceneHeight);
    const project = (index: number) => {
      const at = tilePoint(index);
      return { x: w / 2 + (at.x - sceneWidth / 2) * scale, y: h / 2 + (at.y - sceneHeight / 2) * scale };
    };

    const currentView = viewRef.current;
    const goalIdx = currentView.config.goalTileIndex ?? 41;

    // 0. Reachable Landing Tile Preview before rolling D20
    const mePrivate = currentView.me;
    const myPub = mePrivate ? currentView.players.find((p) => p.id === mePrivate.playerId) : null;
    if (mePrivate?.canPlayDayAction && !mePrivate.dayHasActedPrimary && myPub?.isAlive && !myPub.isRooted) {
      const minStep = myPub.isCursedDice ? 1 : 2;
      const maxStep = myPub.isCursedDice ? 2 : 6;
      for (let s = minStep; s <= maxStep; s++) {
        const tIdx = Math.min(goalIdx, myPub.position + s);
        const pos = project(tIdx);
        const dyn = currentView.tiles[tIdx];
        const dangerous = Boolean(dyn?.hasDarkRift || dyn?.hasMazeWall);
        const ring = new Graphics();
        ring
          .ellipse(pos.x, pos.y - 10 * scale, 22 * scale, 11 * scale)
          .fill({ color: dangerous ? 0xf43f5e : 0x38bdf8, alpha: dangerous ? 0.28 : 0.2 })
          .stroke({ color: dangerous ? 0xfda4af : 0x7dd3fc, width: 2 });
        layer.addChild(ring);
      }
    }

    // 0.5 Short-course Solo Lesson Finish Flag Beacon when goalTileIndex < 41
    if (goalIdx < 41) {
      const gPos = project(goalIdx);
      const beacon = new Graphics();
      beacon
        .ellipse(gPos.x, gPos.y - 10 * scale, 26 * scale, 13 * scale)
        .fill({ color: 0xfacc15, alpha: 0.26 })
        .stroke({ color: 0xfef08a, width: 2.5 });
      layer.addChild(beacon);
      const goalTxt = new Text({
        text: '🏁终点',
        style: new TextStyle({
          fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif',
          fontSize: Math.max(10, Math.round(11 * scale)),
          fontWeight: 'bold',
          fill: 0xfef08a,
          stroke: { color: 0x111827, width: 3 },
        }),
      });
      goalTxt.anchor.set(0.5, 1);
      goalTxt.x = gPos.x;
      goalTxt.y = gPos.y - 22 * scale;
      layer.addChild(goalTxt);
    }

    // 1. Dynamic Tile Markers (Maze Walls, Dark Rifts, Ghost Pranks, Landlord Flags)
    for (const tile of BOARD_TILES) {
      const dyn = currentView.tiles[tile.index];
      if (!dyn) continue;
      const pos = project(tile.index);

      if (dyn.hasMazeWall) {
        const wall = new Graphics();
        const ww = 18 * scale;
        const wh = 21 * scale;
        wall.y = -9 * scale;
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
          .ellipse(pos.x, pos.y - 16 * scale, 13 * scale, 6 * scale)
          .fill({ color: 0x581c87, alpha: 0.85 })
          .stroke({ color: 0xf43f5e, width: 2 });
        layer.addChild(rift);
      }

      if (dyn.ghostPrankBy) {
        const wisp = new Graphics();
        wisp
          .circle(pos.x, pos.y - 18 * scale, 8 * scale)
          .fill({ color: 0xa855f7, alpha: 0.78 })
          .stroke({ color: 0x67e8f9, width: 2 });
        layer.addChild(wisp);
      }

      if (dyn.ownerPlayerId) {
        const owner = currentView.players.find((p) => p.id === dyn.ownerPlayerId);
        if (owner) {
          const flag = new Graphics();
          const fx = pos.x + 29 * scale;
          const fy = pos.y - 10 * scale;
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
      return tilePoint(ta.index).y - tilePoint(tb.index).y;
    });

    for (const [tileIdx, group] of sortedEntries) {
      const tile = BOARD_TILES[tileIdx];
      if (!tile) continue;
      const basePos = project(tile.index);

      group.forEach((player, idx) => {
        const spread = group.length === 1 ? 0 : (idx - (group.length - 1) / 2) * (16 * scale);
        const targetX = basePos.x + spread;
        const targetY = basePos.y - 15 * scale + (idx % 2) * (5 * scale);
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
        const canBePicked =
          pickRef.current.canPick && player.id !== currentView.me?.playerId && player.isAlive;
        const pawnContainer = new Container();
        if (canBePicked) {
          pawnContainer.eventMode = 'static';
          pawnContainer.cursor = 'pointer';
          pawnContainer.on('pointertap', () => pickRef.current.onPick?.(player));
        }
        const g = new Graphics();

        if (canBePicked) {
          g.ellipse(px, py + hopArc + 2 * scale, 18 * scale, 9 * scale)
            .fill({ color: 0xf43f5e, alpha: 0.35 })
            .stroke({ color: 0xfda4af, width: 2.5 });
        }

        if (isActive) {
          const ring = new Graphics();
          ring.position.set(px, py + hopArc + 2 * scale);
          ring.ellipse(0, 0, 16 * scale, 8 * scale)
            .fill({ color: 0xfacc15, alpha: 0.34 })
            .stroke({ color: 0xfef08a, width: 2.2 });
          activeRing.current = ring;
          pawnContainer.addChild(ring);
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

        g.circle(px - 2 * scale, py - 25 * scale, 2 * scale).fill({ color: 0xffffff, alpha: 0.6 });
        g.roundRect(px - 10 * scale, py - scale * 3, 20 * scale, 5 * scale, 2 * scale)
          .fill(shadeColor(colorNum, 0.87)).stroke({ color: 0xffffff, width: 1 });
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
          text: group.length > 1 ? player.name.replace(/^AI·/, '').slice(0, 1) : player.name.slice(0, 5),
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
        label.y = py - (32 + (group.length > 1 ? (idx % 2) * 17 : 0)) * scale;
        if (group.length === 1 && tileIdx >= 24 && tileIdx < 41) {
          label.x += 30 * scale;
          label.y += 12 * scale;
        }
        pawnContainer.addChild(label);

        layer.addChild(pawnContainer);
      });
    }

    // 2.5 Directed Action Beam between attacker and target
    if (currentView.lastActionBeam && nowMs - currentView.lastActionBeam.timestamp < 1800) {
      const beam = currentView.lastActionBeam;
      const fromP = currentView.players.find((p) => p.id === beam.fromPlayerId);
      const toP = currentView.players.find((p) => p.id === beam.toPlayerId);
      if (fromP && toP) {
        const p1 = project(fromP.position);
        const p2 = project(toP.position);
        const progress = Math.min(1, (nowMs - beam.timestamp) / 1800);
        const alpha = Math.max(0.15, 1 - progress * 0.85);
        const midX = (p1.x + p2.x) / 2;
        const midY = Math.min(p1.y, p2.y) - 68 * scale;
        const beamG = new Graphics();
        beamG
          .moveTo(p1.x, p1.y - 18 * scale)
          .quadraticCurveTo(midX, midY, p2.x, p2.y - 18 * scale)
          .stroke({ color: hexStringToNum(beam.colorHex), width: 4 * scale, alpha });
        beamG
          .circle(p2.x, p2.y - 18 * scale, (10 + progress * 12) * scale)
          .stroke({ color: 0xfef08a, width: 2.5, alpha });
        layer.addChild(beamG);

        const beamTxt = new Text({
          text: `⚡ ${beam.label}`,
          style: new TextStyle({
            fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif',
            fontSize: Math.max(11, Math.round(12 * scale)),
            fontWeight: 'bold',
            fill: 0xfef08a,
            stroke: { color: 0x0f172a, width: 3.5 },
          }),
        });
        beamTxt.anchor.set(0.5, 0.5);
        beamTxt.x = midX;
        beamTxt.y = midY + 12 * scale;
        beamTxt.alpha = alpha;
        layer.addChild(beamTxt);
      }
    }

    // 3. Update D20 table prop & trigger crit fireworks
    if (currentView.lastDiceRoll) {
      if (currentView.lastDiceRoll.timestamp !== lastDiceTsRef.current) {
        lastDiceTsRef.current = currentView.lastDiceRoll.timestamp;
        if (currentView.lastDiceRoll.isCrit) {
          spawnBurst(w * 0.5, h * 0.35, 0xfacc15, 28);
        } else {
          spawnBurst(w / 2 + 347 * scale, h / 2 + 168 * scale, 0x38bdf8, 12);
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
        for (const child of app.stage.removeChildren()) child.destroy({ children: true });
        const w = app.screen.width;
        const h = app.screen.height;
        // Static vector art and animated tokens share a centered, aspect-fit projection.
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

        renderDynamicEntities(Date.now());
      };

      buildStaticBoard();

      app.ticker.add(() => {
        const nowMs = Date.now();

        // 2. Smooth pawn hopping & active ring pulse
        let anyHopping = false;
        for (const a of pawnAnimMapRef.current.values()) {
          if (nowMs - a.startMs <= a.durationMs + 40) {
            anyHopping = true;
            break;
          }
        }
        const beamActive = Boolean(
          viewRef.current.lastActionBeam && nowMs - viewRef.current.lastActionBeam.timestamp < 1850,
        );
        if (anyHopping || beamActive) {
          renderDynamicEntities(nowMs);
        }

        activeRing.current?.scale.set(1 + 0.12 * Math.sin(nowMs * 0.008));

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
      if (appRef.current === app) {
        activeRing.current = null;
        app.destroy(true, { children: true });
        appRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    renderDynamicEntities(Date.now());
  }, [view, canPickPlayer]);

  return (
    <div className="board-shell relative h-full w-full overflow-hidden rounded-2xl border shadow-2xl">
      <BoardArt theme={theme} hover={setHoveredTile} inspect={pin}/>
      <div className="pointer-events-none absolute top-4 left-5">
        <div className="text-[10px] font-bold tracking-[.35em] opacity-65">创 界 山</div>
        <div className="text-lg font-black tracking-widest">{TABLE_THEMES[theme].name}</div>
      </div>
      <div ref={hostRef} className={`${canPickPlayer ? 'pointer-events-auto' : 'pointer-events-none'} absolute inset-0`} />
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 940 580" aria-hidden="true">
        <text x="817" y="466" textAnchor="middle" fill="#fff6cf" fontSize="21" fontWeight="900" transform="rotate(12 817 458)">
          {view.lastDiceRoll?.rawRoll ?? 20}
        </text>
      </svg>
      {info && (
        <div className="pointer-events-none absolute left-3 top-3 z-[21] max-w-xs rounded-xl border border-amber-400/40 bg-stone-950/90 px-3 py-2 text-xs shadow-lg backdrop-blur">
          <div className="flex items-center gap-2 font-bold text-amber-300">
            <span>第 {info.stepNumber} 格</span>
            <span>·</span>
            <span>{info.label}</span>
          </div>
          <p className="mt-1 text-stone-300">{info.description}</p>
          {view.tiles[info.index]?.hasMazeWall && (
            <p className="mt-1 font-semibold text-orange-400">🧱 当前存在乐高迷宫高墙！</p>
          )}
          {view.tiles[info.index]?.hasDarkRift && (
            <p className="mt-1 font-semibold text-fuchsia-400">🕳️ 当前潜伏魔王暗黑裂隙！</p>
          )}
          {view.tiles[info.index]?.ghostPrankBy && (
            <p className="mt-1 font-semibold text-purple-300">
              👻 幽灵 {view.tiles[info.index].ghostPrankBy} 埋下的恶作剧鬼火！
            </p>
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
        <span className="rounded-md bg-black/45 px-2 py-0.5">点击格子查看规则</span>
        <span className="rounded-md bg-black/45 px-2 py-0.5">
          第 {(view.config.goalTileIndex ?? 41) + 1} 格 · 开启决赛
        </span>
      </div>
    </div>
  );
}
