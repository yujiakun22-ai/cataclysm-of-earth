import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { ActionBeamView, ClientGameView } from '@cataclysm/shared';
import type { ActiveActionFx } from '../components/cardActionMeta';
import { SUMMIT_DAIS_Y, tileWorldPose } from './themes';

interface ParticleSpec {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  gravity: number;
  spin: THREE.Vector3;
  baseScale: number;
  delayMs: number;
  lifeMs: number;
}

interface RingPulseSpec {
  mesh: THREE.Mesh;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  delayMs: number;
  lifeMs: number;
  riseY?: number;
}

interface FadeMat {
  mat: THREE.Material & { opacity: number };
  baseOpacity: number;
}

interface ActiveFxInstance {
  id: string;
  beam: ActionBeamView;
  root: THREE.Group;
  startedAtPerf: number;
  durationMs: number;
  travelStartMs: number;
  travelEndMs: number;
  isBoomerang: boolean;
  isReduced: boolean;
  curve: THREE.Curve<THREE.Vector3> | null;
  secondaryCurves: THREE.Curve<THREE.Vector3>[];
  beamTubes: Array<{ mesh: THREE.Mesh; totalIndices: number }>;
  reflectTube: { mesh: THREE.Mesh; totalIndices: number } | null;
  projectile: THREE.Object3D | null;
  trailDots: THREE.Mesh[];
  flowBeads: Array<{ mesh: THREE.Mesh; curve: THREE.Curve<THREE.Vector3>; phase: number }>;
  casterRings: THREE.Object3D[];
  targetRings: THREE.Object3D[];
  impactGroup: THREE.Group | null;
  impactParticles: ParticleSpec[];
  ringPulses: RingPulseSpec[];
  globalRings: THREE.Object3D[];
  orbitOrnaments: Array<{ obj: THREE.Object3D; speed: number }>;
  fadeMats: FadeMat[];
  mainLabelEl: HTMLElement;
  outcomeEl: HTMLElement | null;
  impactLabelEl: HTMLElement | null;
  impactLabelInner: HTMLElement | null;
  lightningLine: THREE.Line | null;
  lightningBasePts: THREE.Vector3[];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function buildExteriorArc(
  fromTileIdx: number,
  toTileIdx: number,
  highSlam: boolean,
): THREE.CatmullRomCurve3 {
  const p1 = tileWorldPose(fromTileIdx);
  const p2 = tileWorldPose(toTileIdx);
  const start = new THREE.Vector3(p1.x, p1.y + 0.85, p1.z);
  const end = new THREE.Vector3(p2.x, p2.y + (highSlam ? 0.52 : 0.85), p2.z);

  if (fromTileIdx === toTileIdx && !highSlam) {
    // Separate start & end sideways when two pawns share the same tile (e.g. Turn 1 start)
    const tx = Math.cos(p1.angle) * 0.58;
    const tz = -Math.sin(p1.angle) * 0.58;
    start.x -= tx;
    start.z -= tz;
    end.x += tx;
    end.z += tz;
  }

  const dTheta = shortestAngleDelta(p1.angle, p2.angle);
  const absD = Math.abs(dTheta);
  const baseR1 = Math.max(p1.radius, 1.4);
  const baseR2 = Math.max(p2.radius, 1.4);
  const isSameTile = fromTileIdx === toTileIdx && !highSlam;
  const clearance = (highSlam ? 2.8 : isSameTile ? 3.2 : 2.65) + absD * 1.05;

  const pts: THREE.Vector3[] = [start];
  const steps = 4;
  for (let i = 1; i < steps; i++) {
    const u = i / steps;
    const a = p1.angle + dTheta * u + (isSameTile ? (u - 0.5) * 0.35 : 0);
    const arch = Math.sin(u * Math.PI);
    const r = baseR1 + (baseR2 - baseR1) * u + arch * clearance;
    const peakLift = highSlam
      ? Math.max(SUMMIT_DAIS_Y + 0.6, Math.max(start.y, end.y) + 4.8) - (start.y + (end.y - start.y) * u)
      : (isSameTile ? 3.4 : 2.6) + absD * 0.85 + Math.abs(start.y - end.y) * 0.2;
    const y = start.y + (end.y - start.y) * u + arch * Math.max(2.2, peakLift);
    pts.push(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r));
  }
  if (highSlam) {
    // Steeper dramatic drop right onto the maze tile
    pts[pts.length - 1].lerp(new THREE.Vector3(end.x, end.y + 3.2, end.z), 0.45);
  }
  pts.push(end);
  return new THREE.CatmullRomCurve3(pts);
}

function buildHelixArc(
  baseCurve: THREE.Curve<THREE.Vector3>,
  phaseOffset: number,
  radius = 0.34,
): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  const samples = 24;
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const p = baseCurve.getPoint(u);
    const tangent = baseCurve.getTangent(u).normalize();
    const side = new THREE.Vector3().crossVectors(tangent, up);
    if (side.lengthSq() < 0.001) side.set(1, 0, 0);
    else side.normalize();
    const binorm = new THREE.Vector3().crossVectors(side, tangent).normalize();
    const env = Math.sin(u * Math.PI);
    const ang = u * Math.PI * 5 + phaseOffset;
    p.addScaledVector(side, Math.cos(ang) * radius * env);
    p.addScaledVector(binorm, Math.sin(ang) * radius * env);
    pts.push(p);
  }
  return new THREE.CatmullRomCurve3(pts);
}

function makeGlowMat(
  color: THREE.ColorRepresentation,
  emissiveIntensity = 2.0,
  opacity = 0.96,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity,
    transparent: true,
    opacity,
    roughness: 0.18,
    metalness: 0.1,
    depthWrite: opacity >= 0.95,
  });
}

function buildProjectileMesh(beam: ActionBeamView, accent: THREE.Color): THREE.Group {
  const g = new THREE.Group();
  const brightWhite = makeGlowMat(0xffffff, 2.4, 0.98);
  const accentMat = makeGlowMat(accent, 2.5, 0.98);
  const goldMat = makeGlowMat(0xfde047, 2.4, 0.98);

  switch (beam.vfx) {
    case 'poker_slash': {
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 0.96), brightWhite);
      g.add(card);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.04, 1.02), accentMat);
      g.add(rim);
      const pip = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), accentMat);
      pip.scale.set(1, 0.35, 1.25);
      pip.position.y = 0.05;
      g.add(pip);
      break;
    }
    case 'uno_bomb': {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 16), makeGlowMat(0x18181b, 0.4, 1));
      g.add(body);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.075, 10, 22), accentMat);
      g.add(band);
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.22, 8), goldMat);
      fuse.position.y = 0.38;
      g.add(fuse);
      const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), brightWhite);
      spark.position.y = 0.54;
      g.add(spark);
      break;
    }
    case 'uno_skip': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.09, 10, 24), accentMat);
      g.add(ring);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 0.1), brightWhite);
      bar.rotation.z = Math.PI / 4;
      g.add(bar);
      break;
    }
    case 'borrow_knife': {
      const blade = new THREE.Mesh(
        new THREE.TorusGeometry(0.46, 0.08, 8, 18, Math.PI * 1.1),
        makeGlowMat(0xe2e8f0, 2.2, 0.98),
      );
      g.add(blade);
      const edge = new THREE.Mesh(
        new THREE.TorusGeometry(0.5, 0.04, 8, 18, Math.PI * 1.1),
        accentMat,
      );
      g.add(edge);
      break;
    }
    case 'snatch': {
      const bag = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), accentMat);
      g.add(bag);
      const coin = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 20), goldMat);
      coin.rotation.x = Math.PI / 2;
      g.add(coin);
      break;
    }
    case 'divert': {
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.62, 4), accentMat);
      cone1.rotation.x = Math.PI / 2;
      g.add(cone1);
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 4), goldMat);
      cone2.rotation.x = Math.PI / 2;
      cone2.position.z = -0.28;
      g.add(cone2);
      break;
    }
    case 'lure': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.44, 0.5), makeGlowMat(0xdc2626, 1.8, 0.98));
      g.add(box);
      const ribA = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.48, 0.12), goldMat);
      const ribB = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.54), goldMat);
      g.add(ribA, ribB);
      break;
    }
    case 'maze_drop': {
      const brick = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.54), accentMat);
      g.add(brick);
      for (const sx of [-0.2, 0.2]) {
        for (const sz of [-0.12, 0.12]) {
          const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.14, 10), goldMat);
          stud.position.set(sx, 0.26, sz);
          g.add(stud);
        }
      }
      break;
    }
    case 'why_alarm': {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.65),
        makeGlowMat(0xef4444, 2.8, 0.98),
      );
      g.add(dome);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.055, 8, 20), accentMat);
      halo.rotation.x = Math.PI / 2;
      g.add(halo);
      break;
    }
    case 'cataclysm': {
      const meteor = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), accentMat);
      g.add(meteor);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), goldMat);
      g.add(core);
      break;
    }
    case 'gold_dare': {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), goldMat);
      g.add(gem);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 8, 20), makeGlowMat(0xf43f5e, 2.3, 0.95));
      g.add(ring);
      break;
    }
    case 'cash_power': {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.48), accentMat);
      g.add(slab);
      const chip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.16), goldMat);
      chip.position.x = -0.18;
      g.add(chip);
      break;
    }
    default: {
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 1), accentMat);
      g.add(orb);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 20), brightWhite);
      g.add(halo);
      break;
    }
  }

  return g;
}

function getImpactBadgeText(beam: ActionBeamView): string {
  if (beam.blockedBy === 'shield') return '🛡️ 护盾格挡!';
  if (beam.blockedBy === 'pact_reflect') return '💥 契约反噬!';
  switch (beam.vfx) {
    case 'poker_slash':
      return '⚔️ 遭受突袭!';
    case 'uno_bomb':
      return '💥 +2 轰炸!';
    case 'uno_skip':
      return '🍺 微醺减速!';
    case 'borrow_knife':
      return '🗡️ 借刀强袭!';
    case 'snatch':
      return '🪢 被顺走!';
    case 'divert':
      return '💨 击退!';
    case 'lure':
      return '⛓️ 已定身!';
    case 'maze_drop':
      return '🧱 迷宫高墙!';
    case 'why_alarm':
      return '🚨 灵魂拷问!';
    case 'cataclysm':
      return '🌋 大地裂变!';
    case 'swap':
      return '🌀 位置互换!';
    case 'gold_dare':
      return '🔥 大冒险!';
    case 'cash_power':
      return '⚡ 钞能力击退!';
    default:
      return `${beam.icon} 命中!`;
  }
}

export interface CardActionFx3DController {
  sync: (activeFx: ActiveActionFx | null, view: ClientGameView, prefersReduced: boolean) => void;
  update: (perfMs: number, dt: number) => void;
  dispose: () => void;
}

export function createCardActionFx3D(
  fxGroup: THREE.Group,
  disposeObject3D: (root: THREE.Object3D) => void,
): CardActionFx3DController {
  let current: ActiveFxInstance | null = null;
  const tmpPos = new THREE.Vector3();
  const tmpNext = new THREE.Vector3();

  const clearCurrent = () => {
    if (!current) return;
    disposeObject3D(current.root);
    fxGroup.remove(current.root);
    current = null;
  };

  const trackMat = <T extends THREE.Material & { opacity: number }>(
    list: FadeMat[],
    mat: T,
    baseOpacity = mat.opacity,
  ): T => {
    list.push({ mat, baseOpacity });
    return mat;
  };

  const buildMainLabel = (beam: ActionBeamView): { el: HTMLElement; outcomeEl: HTMLElement } => {
    const el = document.createElement('div');
    el.className = 'beam-label-3d';
    el.style.borderColor = beam.blockedBy === 'shield' ? '#38bdf8' : beam.accentHex;
    el.style.boxShadow = `0 0 22px ${beam.accentHex}99, 0 8px 20px rgba(0,0,0,0.75)`;

    const title = document.createElement('div');
    title.className = 'beam-label-3d-title';
    const hasDistinctTarget =
      beam.targetScope !== 'self' &&
      beam.targetScope !== 'all' &&
      beam.toPlayerId !== beam.fromPlayerId;
    title.textContent = hasDistinctTarget
      ? `${beam.icon} ${beam.fromPlayerName} ➔ ${beam.toPlayerName ?? ''} · ${beam.label}`
      : beam.targetScope === 'all'
        ? `${beam.icon} ${beam.fromPlayerName} · ${beam.label}（全场）`
        : `${beam.icon} ${beam.fromPlayerName} · ${beam.label}`;
    el.appendChild(title);

    const sub = document.createElement('div');
    sub.className = 'beam-label-3d-sub';
    sub.textContent = beam.effectSummary;
    el.appendChild(sub);

    const outcomeEl = document.createElement('div');
    outcomeEl.className = 'beam-label-3d-outcome';
    if (beam.outcomeText) {
      outcomeEl.textContent = `▶ ${beam.outcomeText}`;
      outcomeEl.style.display = 'block';
    } else {
      outcomeEl.style.display = 'none';
    }
    el.appendChild(outcomeEl);

    return { el, outcomeEl };
  };

  const spawn = (activeFx: ActiveActionFx, view: ClientGameView, isReduced: boolean) => {
    clearCurrent();
    const { beam } = activeFx;
    const root = new THREE.Group();
    const fadeMats: FadeMat[] = [];
    const casterRings: THREE.Object3D[] = [];
    const targetRings: THREE.Object3D[] = [];
    const impactParticles: ParticleSpec[] = [];
    const ringPulses: RingPulseSpec[] = [];
    const globalRings: THREE.Object3D[] = [];
    const orbitOrnaments: Array<{ obj: THREE.Object3D; speed: number }> = [];
    const beamTubes: Array<{ mesh: THREE.Mesh; totalIndices: number }> = [];
    const flowBeads: Array<{ mesh: THREE.Mesh; curve: THREE.Curve<THREE.Vector3>; phase: number }> = [];
    const trailDots: THREE.Mesh[] = [];

    const accent = new THREE.Color(beam.accentHex);
    const fromPlayer = view.players.find((p) => p.id === beam.fromPlayerId);
    const toPlayer = view.players.find((p) => p.id === beam.toPlayerId);
    const casterColor = new THREE.Color(fromPlayer?.colorHex ?? beam.accentHex);
    const targetColor = new THREE.Color(toPlayer?.colorHex ?? '#fde047');

    const fromPose = tileWorldPose(beam.fromTileIndex);
    const toPose = tileWorldPose(beam.toTileIndex);
    const fromCenter = new THREE.Vector3(fromPose.x, fromPose.y + 0.16, fromPose.z);
    const toCenter = new THREE.Vector3(toPose.x, toPose.y + 0.16, toPose.z);

    // Caster ground ring beacon + subtle vertical pulse column
    const cRingMat = trackMat(fadeMats, makeGlowMat(casterColor, 2.3, 0.95));
    const cRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.06, 10, 32), cRingMat);
    cRing.rotation.x = Math.PI / 2;
    cRing.position.copy(fromCenter);
    root.add(cRing);
    casterRings.push(cRing);

    const cRingOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.032, 8, 32),
      trackMat(fadeMats, makeGlowMat(accent, 1.9, 0.72)),
    );
    cRingOuter.rotation.x = Math.PI / 2;
    cRingOuter.position.copy(fromCenter).add(new THREE.Vector3(0, 0.06, 0));
    root.add(cRingOuter);
    casterRings.push(cRingOuter);

    const isSelfOrAll = beam.targetScope === 'self' || beam.targetScope === 'all';
    const isHighSlam = beam.targetScope === 'tile' || beam.vfx === 'maze_drop';
    const isBoomerang = beam.vfx === 'snatch';
    const travelStartMs = isReduced ? 0 : 140;
    const travelEndMs = isReduced ? 1 : isBoomerang ? 760 : 860;

    let curve: THREE.Curve<THREE.Vector3> | null = null;
    const secondaryCurves: THREE.Curve<THREE.Vector3>[] = [];
    let reflectTube: { mesh: THREE.Mesh; totalIndices: number } | null = null;
    let projectile: THREE.Object3D | null = null;
    let impactGroup: THREE.Group | null = null;
    let impactLabelEl: HTMLElement | null = null;
    let impactLabelInner: HTMLElement | null = null;
    let lightningLine: THREE.Line | null = null;
    let lightningBasePts: THREE.Vector3[] = [];

    const addTube = (
      c: THREE.Curve<THREE.Vector3>,
      radius: number,
      color: THREE.ColorRepresentation,
      opacity: number,
      emissiveIntensity: number,
    ) => {
      const geo = new THREE.TubeGeometry(c, 44, radius, 10, false);
      const totalIndices = geo.index ? geo.index.count : geo.attributes.position.count;
      if (!isReduced) geo.setDrawRange(0, 0);
      const mat = trackMat(
        fadeMats,
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity,
          transparent: true,
          opacity,
          roughness: 0.15,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(geo, mat);
      root.add(mesh);
      beamTubes.push({ mesh, totalIndices });
      return { mesh, totalIndices };
    };

    const addExpandingRing = (
      center: THREE.Vector3,
      color: THREE.ColorRepresentation,
      startScale: number,
      endScale: number,
      delayMs: number,
      lifeMs: number,
      baseOpacity = 0.92,
      riseY = 0,
      thickness = 0.08,
    ) => {
      const mat = trackMat(
        fadeMats,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
        baseOpacity,
      );
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.42, thickness, 8, 32), mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.copy(center);
      root.add(mesh);
      ringPulses.push({ mesh, startScale, endScale, baseOpacity, delayMs, lifeMs, riseY });
    };

    // Initial cast ring pulse at A
    addExpandingRing(fromCenter, casterColor, 0.7, 2.8, 0, 720, 0.85, 0.15, 0.06);

    if (!isSelfOrAll) {
      curve = buildExteriorArc(beam.fromTileIndex, beam.toTileIndex, isHighSlam);
      if (beam.vfx === 'swap') {
        const h1 = buildHelixArc(curve, 0, 0.36);
        const h2 = buildHelixArc(curve, Math.PI, 0.36);
        addTube(h1, 0.08, casterColor, 0.88, 2.2);
        addTube(h2, 0.08, targetColor, 0.88, 2.2);
        secondaryCurves.push(h1, h2);
      } else {
        // Thick glowing outer aura + bright white-hot core spine
        addTube(curve, beam.vfx === 'cataclysm' ? 0.28 : 0.22, accent, 0.58, 2.3);
        addTube(curve, 0.088, 0xffffff, 0.98, 2.8);
      }

      if (beam.vfx === 'why_alarm') {
        lightningBasePts = curve.getPoints(28);
        const lGeo = new THREE.BufferGeometry().setFromPoints(lightningBasePts.map((p) => p.clone()));
        const lMat = trackMat(
          fadeMats,
          new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 }),
        );
        lightningLine = new THREE.Line(lGeo, lMat);
        root.add(lightningLine);
      }

      if (!isReduced) {
        projectile = buildProjectileMesh(beam, accent);
        projectile.position.copy(curve.getPoint(0));
        root.add(projectile);

        // Trailing glowing sparks behind projectile
        for (let i = 0; i < 12; i++) {
          const dot = new THREE.Mesh(
            new THREE.SphereGeometry(0.095 - i * 0.006, 8, 8),
            trackMat(fadeMats, makeGlowMat(i % 2 === 0 ? 0xffffff : accent, 2.4, 0.0), 0.9),
          );
          dot.visible = false;
          root.add(dot);
          trailDots.push(dot);
        }

        // Persistent directional beads gliding A -> B during linger phase
        const beadCurves = beam.vfx === 'swap' ? secondaryCurves : [curve];
        for (const bc of beadCurves) {
          for (let i = 0; i < 3; i++) {
            const bead = new THREE.Mesh(
              new THREE.SphereGeometry(0.14, 10, 10),
              trackMat(fadeMats, makeGlowMat(0xfef9c3, 2.8, 0.96)),
            );
            bead.visible = false;
            root.add(bead);
            flowBeads.push({ mesh: bead, curve: bc, phase: i / 3 });
          }
        }
      }

      // Target ground beacon rings
      const tColor = beam.blockedBy === 'shield' ? 0x38bdf8 : accent;
      const tRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.072, 10, 32),
        trackMat(fadeMats, makeGlowMat(tColor, 2.6, 0.96)),
      );
      tRing.rotation.x = Math.PI / 2;
      tRing.position.copy(toCenter).add(new THREE.Vector3(0, 0.05, 0));
      root.add(tRing);
      targetRings.push(tRing);

      // Subtle glowing column on target pawn for visibility from across the spire
      const pillarMat = trackMat(
        fadeMats,
        new THREE.MeshBasicMaterial({
          color: tColor,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.7, 3.8, 18, 1, true), pillarMat);
      pillar.position.copy(toCenter).add(new THREE.Vector3(0, 1.9, 0));
      root.add(pillar);
      targetRings.push(pillar);

      // Impact shockwaves at B
      addExpandingRing(toCenter, tColor, 0.6, beam.vfx === 'cataclysm' ? 6.2 : 3.8, travelEndMs, 950, 0.95, 0.1, 0.09);
      addExpandingRing(toCenter, 0xffffff, 0.5, beam.vfx === 'cataclysm' ? 4.4 : 2.6, travelEndMs + 110, 780, 0.8, 0.25, 0.06);
      if (beam.vfx === 'uno_bomb' || beam.vfx === 'cataclysm' || beam.vfx === 'maze_drop') {
        addExpandingRing(toCenter, 0xfde047, 0.8, 4.8, travelEndMs + 220, 1050, 0.72, 0.4, 0.07);
      }

      // Impact burst ornaments & particles
      impactGroup = new THREE.Group();
      impactGroup.position.copy(toCenter).add(new THREE.Vector3(0, 0.72, 0));
      impactGroup.visible = isReduced;
      root.add(impactGroup);

      if (beam.vfx === 'poker_slash' || beam.vfx === 'borrow_knife') {
        for (const rot of [-Math.PI / 4, Math.PI / 4]) {
          const slash = new THREE.Mesh(
            new THREE.BoxGeometry(1.9, 0.11, 0.11),
            trackMat(fadeMats, makeGlowMat(0xffffff, 2.8, 0.92)),
          );
          slash.rotation.z = rot;
          const slashGlow = new THREE.Mesh(
            new THREE.BoxGeometry(2.1, 0.24, 0.08),
            trackMat(fadeMats, makeGlowMat(accent, 2.4, 0.55)),
          );
          slashGlow.rotation.z = rot;
          impactGroup.add(slash, slashGlow);
        }
      } else if (beam.vfx === 'lure') {
        const c1 = new THREE.Mesh(
          new THREE.TorusGeometry(0.56, 0.055, 8, 22),
          trackMat(fadeMats, makeGlowMat(0xfacc15, 2.1, 0.9)),
        );
        const c2 = new THREE.Mesh(
          new THREE.TorusGeometry(0.56, 0.055, 8, 22),
          trackMat(fadeMats, makeGlowMat(0xf59e0b, 2.1, 0.9)),
        );
        c1.rotation.set(0.6, 0, 0);
        c2.rotation.set(-0.6, Math.PI / 3, 0);
        impactGroup.add(c1, c2);
        orbitOrnaments.push({ obj: impactGroup, speed: 1.8 });
      } else if (beam.blockedBy === 'shield') {
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.76, 18, 14),
          trackMat(fadeMats, makeGlowMat(0x38bdf8, 2.2, 0.42)),
        );
        impactGroup.add(dome);
      }

      if (beam.blockedBy === 'pact_reflect') {
        const backCurve = buildExteriorArc(beam.toTileIndex, beam.fromTileIndex, false);
        const geo = new THREE.TubeGeometry(backCurve, 36, 0.1, 8, false);
        const totalIndices = geo.index ? geo.index.count : geo.attributes.position.count;
        if (!isReduced) geo.setDrawRange(0, 0);
        const mat = trackMat(fadeMats, makeGlowMat(0xd946ef, 2.7, 0.92));
        const mesh = new THREE.Mesh(geo, mat);
        root.add(mesh);
        reflectTube = { mesh, totalIndices };
        addExpandingRing(fromCenter, 0xd946ef, 0.6, 3.6, travelEndMs + 420, 880, 0.95, 0.15, 0.08);
      }

      if (!isReduced) {
        const count = beam.vfx === 'cataclysm' || beam.vfx === 'uno_bomb' ? 20 : 14;
        for (let i = 0; i < count; i++) {
          const isBrick = beam.vfx === 'maze_drop';
          const pGeo = isBrick
            ? new THREE.BoxGeometry(0.18, 0.12, 0.14)
            : new THREE.OctahedronGeometry(0.11, 0);
          const pCol = i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xffffff : tColor;
          const pMat = trackMat(fadeMats, makeGlowMat(pCol, 2.4, 0.95));
          const mesh = new THREE.Mesh(pGeo, pMat);
          mesh.visible = false;
          const ang = (i / count) * Math.PI * 2 + (i % 2) * 0.25;
          const spd = 2.0 + (i % 4) * 0.75;
          impactGroup.add(mesh);
          impactParticles.push({
            mesh,
            vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + (i % 3) * 1.1, Math.sin(ang) * spd),
            gravity: 6.2,
            spin: new THREE.Vector3(5, 7, 4),
            baseScale: isBrick ? 1.0 : 0.85 + (i % 3) * 0.25,
            delayMs: travelEndMs,
            lifeMs: 1150,
          });
        }
      }

      // Floating impact badge directly above target (inner span avoids colliding with CSS2DRenderer transform)
      impactLabelEl = document.createElement('div');
      impactLabelEl.style.pointerEvents = 'none';
      impactLabelInner = document.createElement('div');
      impactLabelInner.className = 'beam-impact-3d';
      impactLabelInner.style.borderColor = beam.blockedBy === 'shield' ? '#38bdf8' : beam.accentHex;
      impactLabelInner.textContent = getImpactBadgeText(beam);
      impactLabelInner.style.opacity = isReduced ? '1' : '0';
      impactLabelEl.appendChild(impactLabelInner);
      const impObj = new CSS2DObject(impactLabelEl);
      impObj.position.copy(toCenter).add(new THREE.Vector3(0, 1.95, 0));
      impObj.renderOrder = 45;
      root.add(impObj);
    } else if (beam.targetScope === 'self') {
      // Self-cast dramatic aura pillar & rising rings
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.92, 5.2, 22, 1, true),
        trackMat(
          fadeMats,
          new THREE.MeshBasicMaterial({
            color: accent,
            transparent: true,
            opacity: 0.46,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        ),
      );
      pillar.position.copy(fromCenter).add(new THREE.Vector3(0, 2.6, 0));
      root.add(pillar);
      casterRings.push(pillar);

      if (beam.vfx === 'uno_wild') {
        const rainbow = [0xef4444, 0x3b82f6, 0x22c55e, 0xfacc15];
        rainbow.forEach((col, i) => {
          addExpandingRing(fromCenter, col, 0.6, 3.6, i * 160, 1400, 0.92, 2.2, 0.075);
        });
      } else {
        addExpandingRing(fromCenter, accent, 0.6, 3.5, 0, 1300, 0.92, 2.0, 0.08);
        addExpandingRing(fromCenter, 0xfef08a, 0.5, 2.8, 260, 1300, 0.85, 2.6, 0.06);
      }

      if (beam.vfx === 'deceive') {
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.88, 18, 14),
          trackMat(fadeMats, makeGlowMat(0x38bdf8, 1.8, 0.32)),
        );
        dome.position.copy(fromCenter).add(new THREE.Vector3(0, 0.85, 0));
        root.add(dome);
        orbitOrnaments.push({ obj: dome, speed: 0.9 });
      }

      if (!isReduced) {
        impactGroup = new THREE.Group();
        impactGroup.position.copy(fromCenter).add(new THREE.Vector3(0, 0.6, 0));
        root.add(impactGroup);
        const isTreasure = beam.vfx === 'treasure';
        const count = isTreasure ? 18 : 14;
        for (let i = 0; i < count; i++) {
          const pGeo = isTreasure
            ? new THREE.CylinderGeometry(0.14, 0.14, 0.045, 12)
            : new THREE.OctahedronGeometry(0.1, 0);
          const pCol = isTreasure ? 0xfacc15 : i % 2 === 0 ? accent : 0xffffff;
          const mesh = new THREE.Mesh(pGeo, trackMat(fadeMats, makeGlowMat(pCol, 2.4, 0.96)));
          const ang = (i / count) * Math.PI * 2;
          impactGroup.add(mesh);
          impactParticles.push({
            mesh,
            vel: new THREE.Vector3(
              Math.cos(ang) * (isTreasure ? 1.8 : 1.0),
              isTreasure ? 4.4 + (i % 3) * 0.9 : 2.8 + (i % 4) * 0.65,
              Math.sin(ang) * (isTreasure ? 1.8 : 1.0),
            ),
            gravity: isTreasure ? 6.8 : 1.1,
            spin: new THREE.Vector3(8, 5, 6),
            baseScale: 1,
            delayMs: 80 + i * 35,
            lifeMs: 1450,
          });
        }
      }
    } else {
      // Global ('all') spire-encircling shockwave & orbiting directional chevrons
      const waveCenter = new THREE.Vector3(0, clamp(fromPose.y + 1.8, 2.2, 6.2), 0);
      addExpandingRing(waveCenter, accent, 4.0, 22.0, 0, 1800, 0.82, 0.6, 0.055);
      addExpandingRing(waveCenter, 0xfef08a, 3.5, 18.0, 320, 1700, 0.68, -0.4, 0.045);

      const orbitGroup = new THREE.Group();
      orbitGroup.position.copy(waveCenter);
      const orbitRing = new THREE.Mesh(
        new THREE.TorusGeometry(6.1, 0.09, 10, 64),
        trackMat(fadeMats, makeGlowMat(accent, 2.2, 0.72)),
      );
      orbitRing.rotation.x = Math.PI / 2;
      orbitGroup.add(orbitRing);

      const dir = view.turnDirection;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.26, 0.68, 4),
          trackMat(fadeMats, makeGlowMat(i % 2 === 0 ? 0xfef08a : 0xffffff, 2.5, 0.94)),
        );
        cone.position.set(Math.sin(a) * 6.1, 0, Math.cos(a) * 6.1);
        cone.rotation.z = -Math.PI / 2 * dir;
        cone.rotation.y = a;
        orbitGroup.add(cone);
      }
      root.add(orbitGroup);
      globalRings.push(orbitGroup);
      orbitOrnaments.push({ obj: orbitGroup, speed: dir * 1.65 });

      // Optional multi-target secondary arcs (e.g. force_bacardi)
      if (beam.extraTargetIds) {
        for (const tid of beam.extraTargetIds) {
          if (tid === beam.fromPlayerId) continue;
          const tp = view.players.find((p) => p.id === tid);
          if (!tp) continue;
          const sc = buildExteriorArc(beam.fromTileIndex, tp.position, false);
          addTube(sc, 0.09, accent, 0.78, 2.3);
          const tPose = tileWorldPose(tp.position);
          addExpandingRing(
            new THREE.Vector3(tPose.x, tPose.y + 0.2, tPose.z),
            accent,
            0.6,
            3.2,
            travelEndMs,
            950,
            0.9,
          );
        }
      }
    }

    // Main floating CSS2D callout pill lifted well clear of the arc/pawn so the glowing 3D beam stays unobstructed
    const { el: mainLabelEl, outcomeEl } = buildMainLabel(beam);
    const labelObj = new CSS2DObject(mainLabelEl);
    if (curve) {
      labelObj.position.copy(curve.getPoint(0.5)).add(new THREE.Vector3(0, 1.55, 0));
    } else if (beam.targetScope === 'all') {
      labelObj.position.set(0, SUMMIT_DAIS_Y * 0.76, 0);
    } else {
      labelObj.position.copy(fromCenter).add(new THREE.Vector3(0, 3.35, 0));
    }
    labelObj.renderOrder = 48;
    root.add(labelObj);

    fxGroup.add(root);

    const remainingMs = Math.max(800, activeFx.expiresAtMs - Date.now());
    current = {
      id: beam.id,
      beam,
      root,
      startedAtPerf: performance.now() - Math.max(0, activeFx.durationMs - remainingMs),
      durationMs: Math.max(activeFx.durationMs, remainingMs),
      travelStartMs,
      travelEndMs,
      isBoomerang,
      isReduced,
      curve,
      secondaryCurves,
      beamTubes,
      reflectTube,
      projectile,
      trailDots,
      flowBeads,
      casterRings,
      targetRings,
      impactGroup,
      impactParticles,
      ringPulses,
      globalRings,
      orbitOrnaments,
      fadeMats,
      mainLabelEl,
      outcomeEl,
      impactLabelEl,
      impactLabelInner,
      lightningLine,
      lightningBasePts,
    };
  };

  const sync = (activeFx: ActiveActionFx | null, view: ClientGameView, prefersReduced: boolean) => {
    if (!activeFx) {
      clearCurrent();
      return;
    }
    if (current && current.id === activeFx.beam.id) {
      // Same cast: keep animation uninterrupted, update live outcome & extended duration if any
      current.beam = activeFx.beam;
      const nowRemaining = Math.max(0, activeFx.expiresAtMs - Date.now());
      const elapsed = performance.now() - current.startedAtPerf;
      current.durationMs = Math.max(current.durationMs, elapsed + nowRemaining);
      if (current.outcomeEl && activeFx.beam.outcomeText) {
        current.outcomeEl.textContent = `▶ ${activeFx.beam.outcomeText}`;
        current.outcomeEl.style.display = 'block';
      }
      return;
    }
    spawn(activeFx, view, prefersReduced);
  };

  const update = (perfMs: number, dt: number) => {
    if (!current) return;
    const fx = current;
    const elapsed = perfMs - fx.startedAtPerf;
    if (elapsed >= fx.durationMs) {
      clearCurrent();
      return;
    }

    const fadeWindow = 620;
    const masterFade =
      elapsed > fx.durationMs - fadeWindow
        ? clamp((fx.durationMs - elapsed) / fadeWindow, 0, 1)
        : 1;

    // 1. Progressive beam draw reveal
    const travelT = clamp(
      (elapsed - fx.travelStartMs) / Math.max(1, fx.travelEndMs - fx.travelStartMs),
      0,
      1,
    );
    const easedTravel = easeInOutQuad(travelT);
    for (const bt of fx.beamTubes) {
      const count = fx.isReduced
        ? bt.totalIndices
        : Math.floor(bt.totalIndices * easedTravel);
      bt.mesh.geometry.setDrawRange(0, count);
    }

    // 2. Counter-beam on pact reflect
    if (fx.reflectTube) {
      const rT = clamp((elapsed - fx.travelEndMs) / 420, 0, 1);
      fx.reflectTube.mesh.geometry.setDrawRange(
        0,
        fx.isReduced ? fx.reflectTube.totalIndices : Math.floor(fx.reflectTube.totalIndices * easeOutCubic(rT)),
      );
    }

    // 3. Flying projectile & trailing sparks
    if (fx.projectile && fx.curve) {
      let projU = -1;
      if (elapsed >= fx.travelStartMs && elapsed <= fx.travelEndMs) {
        projU = easedTravel;
      } else if (fx.isBoomerang && elapsed > fx.travelEndMs && elapsed <= fx.travelEndMs + 620) {
        const backT = (elapsed - fx.travelEndMs) / 620;
        projU = 1 - easeInOutQuad(backT);
      }

      if (projU >= 0) {
        fx.projectile.visible = true;
        fx.curve.getPoint(clamp(projU, 0, 1), tmpPos);
        fx.curve.getPoint(clamp(projU + 0.02, 0, 1), tmpNext);
        fx.projectile.position.copy(tmpPos);
        fx.projectile.lookAt(tmpNext);
        fx.projectile.rotateZ(elapsed * 0.012);
        fx.projectile.rotateX(elapsed * 0.008);

        fx.trailDots.forEach((dot, i) => {
          const du = projU - (i + 1) * 0.024;
          if (du <= 0 || du >= 1) {
            dot.visible = false;
            return;
          }
          dot.visible = true;
          fx.curve!.getPoint(du, dot.position);
          const mat = dot.material as THREE.MeshStandardMaterial;
          mat.opacity = (1 - i / fx.trailDots.length) * 0.9 * masterFade;
        });
      } else {
        fx.projectile.visible = false;
        for (const dot of fx.trailDots) dot.visible = false;
      }
    }

    // 4. Lingering directional energy beads along trajectory
    if (elapsed >= fx.travelEndMs && !fx.isReduced) {
      const cycle = ((elapsed - fx.travelEndMs) / 1150) % 1;
      for (const b of fx.flowBeads) {
        b.mesh.visible = true;
        const u = (cycle + b.phase) % 1;
        b.curve.getPoint(u, b.mesh.position);
        const s = Math.sin(u * Math.PI) * 1.15;
        b.mesh.scale.setScalar(Math.max(0.01, s));
      }
    }

    // 5. Crackling lightning jitter for why_alarm
    if (fx.lightningLine && !fx.isReduced) {
      const posAttr = fx.lightningLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < fx.lightningBasePts.length; i++) {
        const bp = fx.lightningBasePts[i];
        const env = Math.sin((i / (fx.lightningBasePts.length - 1)) * Math.PI) * 0.34;
        const jx = Math.sin(perfMs * 0.055 + i * 3.7) * env;
        const jy = Math.cos(perfMs * 0.068 + i * 5.1) * env;
        const jz = Math.sin(perfMs * 0.049 + i * 2.3) * env;
        posAttr.setXYZ(i, bp.x + jx, bp.y + jy, bp.z + jz);
      }
      posAttr.needsUpdate = true;
    }

    // 6. Impact group & particles
    if (fx.impactGroup && elapsed >= fx.travelEndMs) {
      fx.impactGroup.visible = true;
    }
    if (fx.impactLabelInner && !fx.isReduced) {
      const impT = clamp((elapsed - fx.travelEndMs) / 220, 0, 1);
      fx.impactLabelInner.style.opacity = String(impT * masterFade);
      fx.impactLabelInner.style.transform = `scale(${0.72 + easeOutCubic(impT) * 0.28})`;
    }
    for (const p of fx.impactParticles) {
      const pe = elapsed - p.delayMs;
      if (pe < 0 || pe > p.lifeMs) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.visible = true;
      const u = pe / p.lifeMs;
      const sec = pe * 0.001;
      p.mesh.position.set(
        p.vel.x * sec,
        p.vel.y * sec - 0.5 * p.gravity * sec * sec,
        p.vel.z * sec,
      );
      p.mesh.rotation.set(p.spin.x * sec, p.spin.y * sec, p.spin.z * sec);
      p.mesh.scale.setScalar(Math.max(0.01, p.baseScale * (1 - u * 0.75)));
      const mat = p.mesh.material as THREE.MeshStandardMaterial;
      mat.opacity = (1 - u) * 0.96 * masterFade;
    }

    // 7. Expanding shockwave rings
    for (const rp of fx.ringPulses) {
      const re = elapsed - rp.delayMs;
      const mat = rp.mesh.material as THREE.MeshBasicMaterial;
      if (re < 0 || re > rp.lifeMs) {
        rp.mesh.visible = false;
        continue;
      }
      rp.mesh.visible = true;
      const u = easeOutCubic(re / rp.lifeMs);
      const s = rp.startScale + (rp.endScale - rp.startScale) * u;
      rp.mesh.scale.set(s, s, 1);
      if (rp.riseY) {
        rp.mesh.position.y += (rp.riseY * dt) / (rp.lifeMs * 0.001);
      }
      mat.opacity = rp.baseOpacity * (1 - re / rp.lifeMs) * masterFade;
    }

    // 8. Gentle pulse on caster & target rings + orbit rotation
    const pulse = 1 + Math.sin(perfMs * 0.0085) * 0.14;
    for (const cr of fx.casterRings) {
      if (cr instanceof THREE.Mesh && cr.geometry instanceof THREE.TorusGeometry) {
        cr.scale.set(pulse, pulse, 1);
      }
    }
    for (const tr of fx.targetRings) {
      if (tr instanceof THREE.Mesh && tr.geometry instanceof THREE.TorusGeometry) {
        tr.scale.set(1.06 + Math.sin(perfMs * 0.011) * 0.18, 1.06 + Math.sin(perfMs * 0.011) * 0.18, 1);
      }
    }
    for (const o of fx.orbitOrnaments) {
      if (!fx.isReduced) o.obj.rotation.y += o.speed * dt;
    }

    // 9. Master fade-out for persistent materials & CSS2D label
    const ringMatSet = new Set<THREE.Material>(fx.ringPulses.map((r) => r.mesh.material as THREE.Material));
    const trailMatSet = new Set<THREE.Material>(fx.trailDots.map((d) => d.material as THREE.Material));
    const partMatSet = new Set<THREE.Material>(fx.impactParticles.map((p) => p.mesh.material as THREE.Material));
    for (const fm of fx.fadeMats) {
      if (ringMatSet.has(fm.mat) || trailMatSet.has(fm.mat) || partMatSet.has(fm.mat)) continue;
      fm.mat.opacity = fm.baseOpacity * masterFade;
    }

    const labelIn = fx.isReduced ? 1 : clamp(elapsed / 220, 0, 1);
    fx.mainLabelEl.style.opacity = String(labelIn * masterFade);
    if (fx.impactLabelInner && fx.isReduced) {
      fx.impactLabelInner.style.opacity = String(masterFade);
    }
  };

  return { sync, update, dispose: clearCurrent };
}
