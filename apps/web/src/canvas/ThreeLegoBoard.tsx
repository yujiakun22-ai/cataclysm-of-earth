import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  BOARD_TILES,
  SUMMIT_TILE_INDEX,
  type BoardTile,
  type ClientGameView,
  type PlayerPublicView,
} from '@cataclysm/shared';
import type { ActiveActionFx } from '../components/cardActionMeta';
import { SUMMIT_DAIS_Y, spireCoreRadius, tileWorldPose } from './themes';
import { buildPawnStyleMap, computeTileSlots3D, shortPawnName } from './pawnStyles';
import { buildPawnModel3D, createLightBeamTexture } from './pawnModel3D';
import { buildSokaizanSpire } from './spireSceneBuilder';
import { createCardActionFx3D, type CardActionFx3DController } from './cardActionFx3D';
import type { SeasonClimateSpec } from './climateSystem';

export type CameraPreset = 'hero' | 'top';

export interface BoardPickHit {
  player: PlayerPublicView;
  clientX: number;
  clientY: number;
}

export interface BoardPickerHandle {
  pickPlayerAtClientPoint: (clientX: number, clientY: number) => BoardPickHit | null;
}

interface ThreeLegoBoardProps {
  view: ClientGameView;
  seasonSpec: SeasonClimateSpec;
  operatingPlayerId?: string | null;
  canPickPlayer: boolean;
  isDraggingCard?: boolean;
  hoveredTargetId?: string | null;
  activeFx?: ActiveActionFx | null;
  onPickPlayer?: (p: PlayerPublicView) => void;
  onHoverTile: (t: BoardTile | null) => void;
  onPinTile: (t: BoardTile) => void;
  onFallback25D: () => void;
  autoFollow: boolean;
  cameraPreset: CameraPreset;
  presetSignal: number;
  rotateSignal: number;
  resetSignal: number;
  focusMeSignal: number;
}

interface PawnAnim3D {
  fromTileIdx: number;
  toTileIdx: number;
  fromSlot: THREE.Vector3;
  toSlot: THREE.Vector3;
  startMs: number;
  durationMs: number;
}

interface CameraTween {
  fromTheta: number;
  toTheta: number;
  fromPhi: number;
  toPhi: number;
  fromRadius: number;
  toRadius: number;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  startMs: number;
  durationMs: number;
}

interface PawnLabelEntry {
  el: HTMLElement;
  isMe: boolean;
  isActive: boolean;
  pawnGroup: THREE.Group;
}

const DEFAULT_HERO_THETA = -0.28;
const DEFAULT_HERO_PHI = 1.24; // Heroic upward climbing pitch balancing vertical awe & large readable pawns
const DEFAULT_HERO_TARGET_Y = 4.6; // Anchored low near active climbers at start so pawns stay large & never crop
const DEFAULT_OVERVIEW_TARGET_Y = 8.4; // Full-mountain overview target when zoomed out / reset
const DEFAULT_TOP_PHI = 0.24; // ~76 deg bird's-eye overview showing all 60 tiles cleanly
const DEFAULT_TOP_TARGET_Y = 5.0;
const PAWN_SURFACE_OFFSET = 0.125;

function heroDistanceForAspect(aspect: number): number {
  const base = 24.5;
  return aspect < 1.18 ? base * Math.min(1.42, 1.2 / Math.max(0.55, aspect)) : base;
}

function overviewDistanceForAspect(aspect: number): number {
  const base = 36.2;
  return aspect < 1.18 ? base * Math.min(1.48, 1.22 / Math.max(0.55, aspect)) : base;
}

function topDistanceForAspect(aspect: number): number {
  const base = 42.0;
  return aspect < 1.08 ? base * Math.min(1.48, 1.12 / Math.max(0.55, aspect)) : base;
}

function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function disposeObject3D(root: THREE.Object3D, skipTextures?: Set<THREE.Texture>): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof CSS2DObject && obj.element.parentNode) {
      obj.element.parentNode.removeChild(obj.element);
    }
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.Points ||
      obj instanceof THREE.Sprite
    ) {
      if ('geometry' in obj && obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || disposedMats.has(m)) continue;
        disposedMats.add(m);
        for (const key of ['map', 'bumpMap', 'normalMap', 'roughnessMap', 'emissiveMap', 'alphaMap'] as const) {
          if (key in m) {
            const tex = (m as unknown as Record<string, unknown>)[key];
            if (tex instanceof THREE.Texture && !skipTextures?.has(tex)) {
              tex.dispose();
            }
          }
        }
        m.dispose();
      }
    }
  });
}

/** Sample a pawn's position stepping tile-by-tile along the curved spiral so multi-step hops never clip the cliff. */
function sampleSpiralHop(anim: PawnAnim3D, rawT: number, out: THREE.Vector3): void {
  const delta = anim.toTileIdx - anim.fromTileIdx;
  const steps = Math.abs(delta);
  if (steps === 0) {
    const e = 1 - Math.pow(1 - rawT, 3);
    out.lerpVectors(anim.fromSlot, anim.toSlot, e);
    return;
  }
  const dir = delta > 0 ? 1 : -1;
  const scaled = rawT * steps;
  const seg = Math.min(steps - 1, Math.floor(scaled));
  const localT = clamp(scaled - seg, 0, 1);
  const ease = 1 - Math.pow(1 - localT, 2.2);

  const idxA = anim.fromTileIdx + seg * dir;
  const idxB = idxA + dir;
  const pA = tileWorldPose(idxA);
  const pB = tileWorldPose(idxB);

  const ax = seg === 0 ? anim.fromSlot.x : pA.x;
  const ay = seg === 0 ? anim.fromSlot.y : pA.y + PAWN_SURFACE_OFFSET;
  const az = seg === 0 ? anim.fromSlot.z : pA.z;
  const bx = seg === steps - 1 ? anim.toSlot.x : pB.x;
  const by = seg === steps - 1 ? anim.toSlot.y : pB.y + PAWN_SURFACE_OFFSET;
  const bz = seg === steps - 1 ? anim.toSlot.z : pB.z;

  out.set(ax + (bx - ax) * ease, ay + (by - ay) * ease, az + (bz - az) * ease);
  const hopH = steps === 1 ? 0.68 : 0.48;
  out.y += Math.sin(localT * Math.PI) * hopH;
}

interface PickablePawnMeta {
  player: PlayerPublicView;
  pawnGroup: THREE.Group;
  ring: THREE.Mesh;
  labelEl: HTMLElement;
  activeTagEl: HTMLElement | null;
  hitMeshes: THREE.Object3D[];
  midY: number;
}

export const ThreeLegoBoard = forwardRef<BoardPickerHandle, ThreeLegoBoardProps>(function ThreeLegoBoard(
  {
    view,
    seasonSpec,
    operatingPlayerId = null,
    canPickPlayer,
    isDraggingCard = false,
    hoveredTargetId = null,
    activeFx = null,
    onPickPlayer,
    onHoverTile,
    onPinTile,
    onFallback25D,
    autoFollow,
    cameraPreset,
    presetSignal,
    rotateSignal,
    resetSignal,
    focusMeSignal,
  },
  ref,
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<ClientGameView>(view);
  viewRef.current = view;
  const seasonSpecRef = useRef<SeasonClimateSpec>(seasonSpec);
  seasonSpecRef.current = seasonSpec;
  const operatingPlayerIdRef = useRef<string | null>(operatingPlayerId);
  operatingPlayerIdRef.current = operatingPlayerId;

  const autoFollowRef = useRef(autoFollow);
  autoFollowRef.current = autoFollow;
  const presetRef = useRef<CameraPreset>(cameraPreset);
  presetRef.current = cameraPreset;
  const isDraggingCardRef = useRef(isDraggingCard);
  isDraggingCardRef.current = isDraggingCard;
  const hoveredTargetIdRef = useRef<string | null>(hoveredTargetId);
  hoveredTargetIdRef.current = hoveredTargetId;
  const activeFxRef = useRef<ActiveActionFx | null>(activeFx);
  activeFxRef.current = activeFx;

  const callbacksRef = useRef({
    canPickPlayer,
    onPickPlayer,
    onHoverTile,
    onPinTile,
    onFallback25D,
  });
  callbacksRef.current = {
    canPickPlayer,
    onPickPlayer,
    onHoverTile,
    onPinTile,
    onFallback25D,
  };

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const camTweenRef = useRef<CameraTween | null>(null);
  const manualPauseUntilRef = useRef(0);
  const fxFollowPauseUntilRef = useRef(0);
  const lastFramedFxIdRef = useRef<string | null>(null);
  const lastFollowedRef = useRef<{ playerId: string | null; tileIdx: number | null }>({
    playerId: null,
    tileIdx: null,
  });
  const wasPickingRef = useRef(false);
  const suppressPickCameraRef = useRef(false);
  const deferredRebuildRef = useRef(false);

  const pawnMeshesRef = useRef<Map<string, THREE.Group>>(new Map());
  const pawnAnimMapRef = useRef<Map<string, PawnAnim3D>>(new Map());
  const pawnLabelsRef = useRef<PawnLabelEntry[]>([]);
  const allOpponentMetaRef = useRef<Map<string, PickablePawnMeta>>(new Map());
  const pickableMetaRef = useRef<Map<string, PickablePawnMeta>>(new Map());
  const activeHaloRef = useRef<THREE.Mesh | null>(null);
  const activeOuterHaloRef = useRef<THREE.Mesh | null>(null);
  const activeBeaconRef = useRef<{ obj: THREE.Object3D; baseY: number } | null>(null);
  const meRingRef = useRef<THREE.Mesh | null>(null);
  const meBeaconRef = useRef<{ obj: THREE.Object3D; baseY: number } | null>(null);
  const shortGoalCrownRef = useRef<{ obj: THREE.Object3D; baseY: number } | null>(null);
  const propellerRefs = useRef<THREE.Object3D[]>([]);
  const pickableObjectsRef = useRef<THREE.Object3D[]>([]);
  const diceStateRef = useRef<{ lastTs: number; spinUntil: number }>({ lastTs: 0, spinUntil: 0 });
  const syncDynamicRef = useRef<(() => void) | null>(null);
  const syncPickableRef = useRef<(() => void) | null>(null);
  const syncGoalVisualsRef = useRef<((goalIdx: number) => void) | null>(null);
  const fxControllerRef = useRef<CardActionFx3DController | null>(null);
  const pickAtClientPointRef = useRef<((clientX: number, clientY: number) => BoardPickHit | null) | null>(null);

  useImperativeHandle(ref, () => ({
    pickPlayerAtClientPoint: (clientX: number, clientY: number) =>
      pickAtClientPointRef.current?.(clientX, clientY) ?? null,
  }));

  const flyToRef = useRef<
    | ((opts: {
        theta?: number;
        thetaDelta?: number;
        phi?: number;
        radius?: number;
        target?: THREE.Vector3;
        durationMs?: number;
        force?: boolean;
      }) => void)
    | null
  >(null);

  const computeFollowGoal = (tileIdx: number, tight = false) => {
    const cam = cameraRef.current;
    const aspect = cam ? cam.aspect : 1.55;
    const pose = tileWorldPose(tileIdx);
    const isSummit = tileIdx >= SUMMIT_TILE_INDEX;
    const currentTheta = (() => {
      const ctrl = controlsRef.current;
      if (!cam || !ctrl) return DEFAULT_HERO_THETA;
      const off = cam.position.clone().sub(ctrl.target);
      return Math.atan2(off.x, off.z);
    })();
    // Slight +0.22 lead angle lets the viewer see the next 2-5 ascending steps ahead
    const targetTheta = isSummit ? currentTheta : pose.angle + (tight ? 0.1 : 0.22);
    const isTop = presetRef.current === 'top' && !tight;
    if (isTop) {
      return {
        theta: targetTheta,
        phi: DEFAULT_TOP_PHI,
        radius: topDistanceForAspect(aspect),
        target: new THREE.Vector3(0, DEFAULT_TOP_TARGET_Y, 0),
      };
    }
    if (tight) {
      return {
        theta: targetTheta,
        phi: isSummit ? 1.08 : 1.22,
        radius: isSummit ? 13.5 : 12.6,
        target: new THREE.Vector3(
          pose.x * 0.65,
          clamp(pose.y + 0.85, 1.4, SUMMIT_DAIS_Y + 0.8),
          pose.z * 0.65,
        ),
      };
    }
    // Dynamic altitude-tracking climb camera: keeps active/starting pawns prominent in lower foreground while looking UP the towering mountain!
    const targetY = isSummit
      ? 13.4
      : clamp(pose.y + 3.4, 4.1, 13.4);
    const targetXZScale = isSummit ? 0 : 0.3;
    return {
      theta: targetTheta,
      phi: isSummit ? 1.16 : DEFAULT_HERO_PHI,
      radius: isSummit ? Math.min(22.0, heroDistanceForAspect(aspect)) : heroDistanceForAspect(aspect),
      target: new THREE.Vector3(pose.x * targetXZScale, targetY, pose.z * targetXZScale),
    };
  };

  // Preset switch: hero spire view <-> top-down bird's-eye overview
  useEffect(() => {
    if (presetSignal <= 0) return;
    const cam = cameraRef.current;
    const aspect = cam ? cam.aspect : 1.55;
    if (cameraPreset === 'top') {
      flyToRef.current?.({
        phi: DEFAULT_TOP_PHI,
        radius: topDistanceForAspect(aspect),
        target: new THREE.Vector3(0, DEFAULT_TOP_TARGET_Y, 0),
        durationMs: 780,
        force: true,
      });
    } else {
      const curView = viewRef.current;
      const focusP =
        (autoFollowRef.current
          ? curView.players.find((p) => p.id === curView.activePlayerId && p.isAlive)
          : null) ?? curView.players.find((p) => p.id === curView.me?.playerId && p.isAlive);
      if (focusP) {
        const g = computeFollowGoal(focusP.position, false);
        flyToRef.current?.({ ...g, durationMs: 820, force: true });
      } else {
        flyToRef.current?.({
          phi: DEFAULT_HERO_PHI,
          radius: heroDistanceForAspect(aspect),
          target: new THREE.Vector3(0, DEFAULT_HERO_TARGET_Y, 0),
          durationMs: 820,
          force: true,
        });
      }
    }
  }, [presetSignal]);

  // Quick turntable +90 deg orbit button
  useEffect(() => {
    if (rotateSignal <= 0) return;
    flyToRef.current?.({
      thetaDelta: Math.PI / 2,
      durationMs: 640,
      force: true,
    });
  }, [rotateSignal]);

  // Smooth reset to full-mountain establishing vista showing base-to-summit grandeur
  useEffect(() => {
    if (resetSignal <= 0) return;
    const cam = cameraRef.current;
    const aspect = cam ? cam.aspect : 1.55;
    flyToRef.current?.({
      theta: 0,
      phi: DEFAULT_HERO_PHI,
      radius: overviewDistanceForAspect(aspect),
      target: new THREE.Vector3(0, DEFAULT_OVERVIEW_TARGET_Y, 0),
      durationMs: 880,
      force: true,
    });
  }, [resetSignal]);

  // Smooth focus onto the local player's pawn
  useEffect(() => {
    if (focusMeSignal <= 0) return;
    const curView = viewRef.current;
    const myId = curView.me?.playerId;
    const myPub = myId ? curView.players.find((p) => p.id === myId && p.isAlive) : null;
    if (!myPub) return;
    const g = computeFollowGoal(myPub.position, true);
    flyToRef.current?.({ ...g, durationMs: 820, force: true });
  }, [focusMeSignal]);

  // Auto-follow active player on turn change or movement, and lift view gently when picking a target
  // IMPORTANT: Suppress 680ms auto flyTo completely while dragging a card so pawns stay motionless under the cursor!
  useEffect(() => {
    if (isDraggingCard) {
      camTweenRef.current = null;
      if (canPickPlayer) {
        wasPickingRef.current = true;
        suppressPickCameraRef.current = true;
      }
      return;
    }

    const flyTo = flyToRef.current;
    if (!flyTo) return;
    const aspect = cameraRef.current?.aspect ?? 1.55;

    if (canPickPlayer && !wasPickingRef.current) {
      wasPickingRef.current = true;
      suppressPickCameraRef.current = false;
      if (autoFollow) {
        flyTo({
          phi: 0.44,
          radius: topDistanceForAspect(aspect),
          target: new THREE.Vector3(0, DEFAULT_TOP_TARGET_Y, 0),
          durationMs: 680,
          force: true,
        });
      }
      return;
    }
    if (!canPickPlayer && wasPickingRef.current) {
      wasPickingRef.current = false;
      const wasSuppressedByDrag = suppressPickCameraRef.current;
      suppressPickCameraRef.current = false;
      if (!wasSuppressedByDrag && autoFollow && presetRef.current === 'hero') {
        const focusP =
          view.players.find((p) => p.id === view.activePlayerId && p.isAlive) ??
          view.players.find((p) => p.id === view.me?.playerId && p.isAlive);
        if (focusP) {
          const g = computeFollowGoal(focusP.position, false);
          flyTo({ ...g, durationMs: 740, force: true });
        }
      }
    }

    if (!autoFollow || canPickPlayer || view.phase !== 'DAY_TURN_MAIN') return;
    if (Date.now() < fxFollowPauseUntilRef.current) return;
    const active = view.players.find((p) => p.id === view.activePlayerId && p.isAlive);
    if (!active) return;

    const prev = lastFollowedRef.current;
    const turnChanged = prev.playerId !== active.id;
    const moved = prev.tileIdx !== active.position;
    if (!turnChanged && !moved) return;

    lastFollowedRef.current = { playerId: active.id, tileIdx: active.position };
    // Never interrupt a player who just dragged the camera within the last 7.5s
    if (!turnChanged && Date.now() < manualPauseUntilRef.current) return;
    if (turnChanged && Date.now() < manualPauseUntilRef.current - 3500) return;

    const g = computeFollowGoal(active.position, false);
    flyTo({
      ...g,
      durationMs: turnChanged ? 920 : 680,
      force: false,
    });
  }, [view.activePlayerId, view.players, view.phase, autoFollow, canPickPlayer, isDraggingCard]);

  // Main WebGL scene setup (single unified Scheme B: Sōkaizan Seven-Tier Celestial Spire)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      callbacksRef.current.onFallback25D();
      return;
    }

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(260, container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    renderer.setClearColor(0x0d1420, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(width, height);
    labelRenderer.domElement.style.position = 'absolute';
    labelRenderer.domElement.style.inset = '0';
    labelRenderer.domElement.style.pointerEvents = 'none';
    labelRenderer.domElement.style.overflow = 'hidden';
    labelRenderer.domElement.style.zIndex = '0';
    labelRenderer.domElement.style.isolation = 'isolate';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    container.appendChild(labelRenderer.domElement);

    const scene = new THREE.Scene();
    const dayFogColor = new THREE.Color(0x28384a);
    const nightFogColor = new THREE.Color(0x070d18);
    const fog = new THREE.FogExp2(dayFogColor.getHex(), 0.0072);
    scene.fog = fog;

    const aspect = width / height;
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.2, 260);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.panSpeed = 0.88;
    controls.minDistance = 8.5;
    controls.maxDistance = 48.0;
    controls.minPolarAngle = 0.16;
    controls.maxPolarAngle = 1.54;
    controlsRef.current = controls;

    // Cancel any active camera glide immediately when the user grabs or zooms
    const onControlStart = () => {
      camTweenRef.current = null;
      manualPauseUntilRef.current = Date.now() + 7500;
    };
    controls.addEventListener('start', onControlStart);

    // Helper for smooth spherical orbit glides
    const flyTo: NonNullable<typeof flyToRef.current> = ({
      theta,
      thetaDelta,
      phi,
      radius,
      target,
      durationMs = 800,
      force = false,
    }) => {
      if (force) manualPauseUntilRef.current = 0;
      const offset = camera.position.clone().sub(controls.target);
      const sph = new THREE.Spherical().setFromVector3(offset);
      const baseTheta = camTweenRef.current ? camTweenRef.current.toTheta : sph.theta;
      const desiredTheta =
        thetaDelta !== undefined ? baseTheta + thetaDelta : theta !== undefined ? theta : sph.theta;
      const unwrappedTheta = sph.theta + shortestAngleDelta(sph.theta, desiredTheta);
      const goalPhi = clamp(phi ?? (camTweenRef.current?.toPhi ?? sph.phi), controls.minPolarAngle, controls.maxPolarAngle);
      const goalRadius = clamp(
        radius ?? (camTweenRef.current?.toRadius ?? sph.radius),
        controls.minDistance,
        controls.maxDistance,
      );
      const goalTarget = (target ?? (camTweenRef.current?.toTarget ?? controls.target)).clone();

      if (durationMs <= 0 || prefersReducedMotion()) {
        camTweenRef.current = null;
        controls.target.copy(goalTarget);
        camera.position.setFromSphericalCoords(goalRadius, goalPhi, unwrappedTheta).add(goalTarget);
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = true;
        return;
      }

      camTweenRef.current = {
        fromTheta: sph.theta,
        toTheta: unwrappedTheta,
        fromPhi: sph.phi,
        toPhi: goalPhi,
        fromRadius: sph.radius,
        toRadius: goalRadius,
        fromTarget: controls.target.clone(),
        toTarget: goalTarget,
        startMs: performance.now(),
        durationMs,
      };
    };
    flyToRef.current = flyTo;

    // Initial establishing shot framed on the active/starting climbers so pawns are large & immediately legible
    const initView = viewRef.current;
    const initFocusP =
      initView.players.find((p) => p.id === initView.activePlayerId && p.isAlive) ??
      initView.players.find((p) => p.id === initView.me?.playerId && p.isAlive);
    const initGoal = initFocusP
      ? computeFollowGoal(initFocusP.position, false)
      : {
          theta: DEFAULT_HERO_THETA,
          phi: DEFAULT_HERO_PHI,
          radius: heroDistanceForAspect(aspect),
          target: new THREE.Vector3(0, DEFAULT_HERO_TARGET_Y, 0),
        };
    if (prefersReducedMotion()) {
      controls.target.copy(initGoal.target);
      camera.position
        .setFromSphericalCoords(initGoal.radius, initGoal.phi, initGoal.theta)
        .add(controls.target);
      controls.update();
    } else {
      controls.target.set(0, DEFAULT_OVERVIEW_TARGET_Y, 0);
      camera.position
        .setFromSphericalCoords(overviewDistanceForAspect(aspect), 1.28, initGoal.theta - 0.34)
        .add(controls.target);
      controls.update();
      flyTo({
        theta: initGoal.theta,
        phi: initGoal.phi,
        radius: initGoal.radius,
        target: initGoal.target,
        durationMs: 1150,
        force: true,
      });
    }

    // Optional MSAA EffectComposer with subtle selective UnrealBloomPass for halo, god-rays & lanterns
    let composer: EffectComposer | null = null;
    let renderTarget: THREE.WebGLRenderTarget | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    try {
      renderTarget = new THREE.WebGLRenderTarget(width * dpr, height * dpr, {
        type: THREE.HalfFloatType,
        samples: renderer.capabilities.isWebGL2 ? 4 : 0,
      });
      composer = new EffectComposer(renderer, renderTarget);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
        0.2,
        0.46,
        1.1,
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    } catch {
      composer = null;
      renderTarget?.dispose();
      renderTarget = null;
    }

    // 1. Cold Overcast Winter Alpine Lighting (Game of Thrones Chiaroscuro)
    const hemiDaySky = new THREE.Color(0xc8dcf0);
    const hemiNightSky = new THREE.Color(0x23385c);
    const hemiDayGround = new THREE.Color(0x2a3642);
    const hemiNightGround = new THREE.Color(0x090f1a);
    const hemiLight = new THREE.HemisphereLight(hemiDaySky.getHex(), hemiDayGround.getHex(), 0.85);
    scene.add(hemiLight);

    const sunDayCol = new THREE.Color(0xeaf4ff);
    const sunNightCol = new THREE.Color(0x6b92cc);
    const sunLight = new THREE.DirectionalLight(sunDayCol.getHex(), 2.25);
    sunLight.position.set(-18, 28, 16);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 4;
    sunLight.shadow.camera.far = 78;
    const shadowBound = 16.5;
    sunLight.shadow.camera.left = -shadowBound;
    sunLight.shadow.camera.right = shadowBound;
    sunLight.shadow.camera.top = shadowBound + 5;
    sunLight.shadow.camera.bottom = -shadowBound;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.03;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x88bae8, 1.05);
    rimLight.position.set(18, 18, -16);
    scene.add(rimLight);

    const upBounce = new THREE.DirectionalLight(0x4b637a, 0.52);
    upBounce.position.set(4, -10, 10);
    scene.add(upBounce);

    const summitLight = new THREE.PointLight(0x8ad8ff, 5.4, 24, 1.3);
    summitLight.position.set(0, SUMMIT_DAIS_Y + 2.2, -0.6);
    scene.add(summitLight);

    const focusSpot = new THREE.SpotLight(0xd9f0ff, 0, 34, Math.PI / 6.2, 0.52, 1.2);
    focusSpot.position.set(0, 22, 0);
    scene.add(focusSpot);
    scene.add(focusSpot.target);

    // 2. Build the monumental Seven-Tier Celestial Spire scene
    const spire = buildSokaizanSpire(scene, viewRef.current.lastDiceRoll?.rawRoll ?? 20);
    const trackedTexSet = new Set(spire.textures);

    // Capture baseline per-tile material states so short maps can cleanly dim/fog tiles beyond goalIdx
    // and restore them without mutating shared spire materials.
    interface SavedTileMatState {
      mat: THREE.MeshStandardMaterial;
      color: THREE.Color;
      emissive: THREE.Color;
      emissiveIntensity: number;
      opacity: number;
      transparent: boolean;
    }
    const tileMatBaselines = new Map<number, SavedTileMatState[]>();
    let summitCoreMesh: THREE.Mesh | null = null;
    for (const hitObj of spire.tileHitMeshes) {
      if (!(hitObj instanceof THREE.Mesh)) continue;
      const tile = hitObj.userData.tile as BoardTile | undefined;
      if (!tile) continue;
      const rawMats = Array.isArray(hitObj.material) ? hitObj.material : [hitObj.material];
      const uniqueMats = new Set<THREE.MeshStandardMaterial>();
      if (tile.index === SUMMIT_TILE_INDEX) {
        // Only index 1 (summit seal top) is unique to daisTop; indices 0 & 2 are shared brass/iron materials
        if (rawMats[1] instanceof THREE.MeshStandardMaterial) uniqueMats.add(rawMats[1]);
        if (hitObj.parent) {
          for (const sibling of hitObj.parent.children) {
            if (sibling instanceof THREE.Mesh && sibling.geometry instanceof THREE.OctahedronGeometry) {
              summitCoreMesh = sibling;
              break;
            }
          }
        }
      } else {
        for (const m of rawMats) {
          if (m instanceof THREE.MeshStandardMaterial) uniqueMats.add(m);
        }
      }
      tileMatBaselines.set(
        tile.index,
        [...uniqueMats].map((mat) => ({
          mat,
          color: mat.color.clone(),
          emissive: mat.emissive.clone(),
          emissiveIntensity: mat.emissiveIntensity,
          opacity: mat.opacity,
          transparent: mat.transparent,
        })),
      );
    }

    // Dedicated goal overlay layer (short-map fogged tiles + movable summit crown/golden beacon)
    const goalVisualGroup = new THREE.Group();
    scene.add(goalVisualGroup);
    let appliedGoalIdx: number | null = null;

    const syncGoalVisuals = (goalIdx: number) => {
      if (appliedGoalIdx === goalIdx) return;
      appliedGoalIdx = goalIdx;
      const isShort = goalIdx < SUMMIT_TILE_INDEX;

      for (const [tileIdx, savedList] of tileMatBaselines.entries()) {
        const locked = tileIdx > goalIdx;
        for (const s of savedList) {
          if (locked) {
            s.mat.transparent = true;
            s.mat.opacity = 0.34;
            s.mat.color.setHex(0x3a4a5e);
            s.mat.emissive.setHex(0x09111e);
            s.mat.emissiveIntensity = 0.04;
          } else {
            s.mat.transparent = s.transparent;
            s.mat.opacity = s.opacity;
            s.mat.color.copy(s.color);
            s.mat.emissive.copy(s.emissive);
            s.mat.emissiveIntensity = s.emissiveIntensity;
          }
          s.mat.needsUpdate = true;
        }
      }

      if (summitCoreMesh) {
        summitCoreMesh.visible = !isShort;
      }

      disposeObject3D(goalVisualGroup, trackedTexSet);
      goalVisualGroup.clear();
      shortGoalCrownRef.current = null;

      if (!isShort) {
        summitLight.color.setHex(0x8ad8ff);
        summitLight.position.set(0, SUMMIT_DAIS_Y + 2.2, -0.6);
        return;
      }

      const gPose = tileWorldPose(goalIdx);
      const gs = gPose.scale;
      summitLight.color.setHex(0xffd66b);
      summitLight.position.set(gPose.x, gPose.y + 2.2, gPose.z);

      // 1. Semi-transparent fog shroud over locked tiles (index > goalIdx) + unused summit dais
      const fogCapMat = new THREE.MeshBasicMaterial({
        color: 0x0f1a2b,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const fogPuffGeo = new THREE.SphereGeometry(0.68, 10, 8);
      for (let idx = goalIdx + 1; idx < SUMMIT_TILE_INDEX; idx += 2) {
        const p = tileWorldPose(idx);
        const puff = new THREE.Mesh(fogPuffGeo, fogCapMat);
        puff.scale.set(1.25 * p.scale, 0.38 * p.scale, 1.25 * p.scale);
        puff.position.set(p.x, p.y + 0.32, p.z);
        goalVisualGroup.add(puff);
      }
      const summitFogDome = new THREE.Mesh(
        new THREE.CylinderGeometry(2.15, 2.35, 0.55, 20),
        new THREE.MeshBasicMaterial({
          color: 0x0b1322,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
        }),
      );
      summitFogDome.position.set(0, SUMMIT_DAIS_Y + 0.36, 0);
      goalVisualGroup.add(summitFogDome);

      // 2. Golden Summit Crown, Halo & Vertical Beacon placed squarely on actual goalIdx
      const crownGroup = new THREE.Group();
      crownGroup.position.set(gPose.x, gPose.y + 0.14, gPose.z);
      crownGroup.rotation.y = gPose.angle;

      const goldRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.46 * gs, 0.045, 10, 28),
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.9,
          roughness: 0.2,
          metalness: 0.65,
        }),
      );
      goldRing.rotation.x = Math.PI / 2;
      goldRing.position.y = 0.04;
      crownGroup.add(goldRing);

      const beaconTex = createLightBeamTexture('#fde047');
      const beaconBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18 * gs, 0.42 * gs, 3.6, 20, 1, true),
        new THREE.MeshBasicMaterial({
          map: beaconTex,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      beaconBeam.position.y = 1.8;
      crownGroup.add(beaconBeam);

      const crownFloat = new THREE.Group();
      const crownBaseY = 1.48;
      crownFloat.position.y = crownBaseY;
      const crownMat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.45,
        roughness: 0.18,
        metalness: 0.85,
      });
      const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.24 * gs, 0.045 * gs, 8, 20), crownMat);
      crownBand.rotation.x = Math.PI / 2;
      crownFloat.add(crownBand);
      for (let pIdx = 0; pIdx < 5; pIdx++) {
        const ang = (pIdx / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055 * gs, 0.24 * gs, 5), crownMat);
        spike.position.set(Math.sin(ang) * 0.22 * gs, 0.13 * gs, Math.cos(ang) * 0.22 * gs);
        crownFloat.add(spike);
      }
      crownGroup.add(crownFloat);
      shortGoalCrownRef.current = { obj: crownFloat, baseY: crownBaseY };

      const crownEl = document.createElement('div');
      crownEl.className = 'goal-3d-badge';
      crownEl.textContent = `👑 终点 第${goalIdx + 1}格`;
      const crownLabel = new CSS2DObject(crownEl);
      crownLabel.position.set(0, 2.08, 0);
      crownLabel.renderOrder = 22;
      crownGroup.add(crownLabel);

      goalVisualGroup.add(crownGroup);
    };
    syncGoalVisualsRef.current = syncGoalVisuals;
    syncGoalVisuals(viewRef.current.config.goalTileIndex ?? SUMMIT_TILE_INDEX);

    // 3. Dynamic Entity Layer (Pawns, Maze Walls, Dark Rifts, Ghost Wisps, Reachable Rings)
    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    // Zero-rebuild lightweight target-pick state sync (prevents pawns flickering/disappearing when starting card drag!)
    const syncPickableState = () => {
      const canPick = callbacksRef.current.canPickPlayer;
      pickableMetaRef.current.clear();
      pickableObjectsRef.current = [];
      for (const [pid, meta] of allOpponentMetaRef.current.entries()) {
        meta.ring.visible = canPick;
        meta.labelEl.classList.toggle('pawn-label-pickable', canPick);
        if (!canPick) {
          meta.labelEl.classList.remove('pawn-label-locked');
        }
        if (meta.activeTagEl) {
          meta.activeTagEl.style.display = canPick ? 'none' : '';
        }
        if (canPick) {
          pickableMetaRef.current.set(pid, meta);
          for (const m of meta.hitMeshes) {
            pickableObjectsRef.current.push(m);
          }
        }
      }
    };
    syncPickableRef.current = syncPickableState;

    // 3f. Dedicated persistent Card Action VFX layer (survives snapshot rebuilds at silky 60fps!)
    const fxGroup = new THREE.Group();
    scene.add(fxGroup);
    const fxController = createCardActionFx3D(fxGroup, (root) => disposeObject3D(root, trackedTexSet));
    fxControllerRef.current = fxController;
    if (activeFxRef.current) {
      fxController.sync(activeFxRef.current, viewRef.current, prefersReducedMotion());
    }

    const rebuildDynamicEntities = () => {
      const curView = viewRef.current;
      const nowMs = Date.now();
      disposeObject3D(dynamicGroup, trackedTexSet);
      dynamicGroup.clear();
      pawnMeshesRef.current.clear();
      pawnLabelsRef.current = [];
      allOpponentMetaRef.current.clear();
      pickableMetaRef.current.clear();
      pickableObjectsRef.current = [];
      activeHaloRef.current = null;
      activeOuterHaloRef.current = null;
      activeBeaconRef.current = null;
      meRingRef.current = null;
      meBeaconRef.current = null;
      propellerRefs.current = [];

      spire.diceNumEl.textContent = String(curView.lastDiceRoll?.rawRoll ?? 20);
      if (curView.lastDiceRoll && curView.lastDiceRoll.timestamp !== diceStateRef.current.lastTs) {
        diceStateRef.current.lastTs = curView.lastDiceRoll.timestamp;
        diceStateRef.current.spinUntil = nowMs + 850;
      }

      const goalIdx = curView.config.goalTileIndex ?? SUMMIT_TILE_INDEX;
      syncGoalVisuals(goalIdx);

      // 3a. Reachable landing tile highlight before rolling D20
      const mePriv = curView.me;
      const myPub = mePriv ? curView.players.find((p) => p.id === mePriv.playerId) : null;
      if (mePriv?.canPlayDayAction && !mePriv.dayHasActedPrimary && myPub?.isAlive && !myPub.isRooted) {
        const minS = myPub.isCursedDice ? 1 : 2;
        const maxS = myPub.isCursedDice ? 2 : 6;
        const reachableSet = new Set<number>();
        for (let s = minS; s <= maxS; s++) {
          const targetIdx = Math.min(goalIdx, myPub.position + s);
          if (targetIdx !== myPub.position) reachableSet.add(targetIdx);
        }
        for (const tIdx of reachableSet) {
          const pose = tileWorldPose(tIdx);
          const dyn = curView.tiles[tIdx];
          const danger = Boolean(dyn?.hasDarkRift || dyn?.hasMazeWall);
          const ringR = tIdx === SUMMIT_TILE_INDEX ? 0.92 : 0.42 * pose.scale;
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(ringR, 0.044, 10, 28),
            new THREE.MeshStandardMaterial({
              color: danger ? 0xf43f5e : 0x38bdf8,
              emissive: danger ? 0xf43f5e : 0x38bdf8,
              emissiveIntensity: 1.45,
            }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.set(pose.x, pose.y + 0.165, pose.z);
          dynamicGroup.add(ring);
        }
      }

      // 3c. Dynamic Tile Obstacles (Maze Wall aligned radially across path, Dark Rift, Ghost Wisp, Landlord Pennant)
      for (const tile of BOARD_TILES) {
        if (tile.index > goalIdx) continue;
        const dyn = curView.tiles[tile.index];
        if (!dyn) continue;
        const pose = tileWorldPose(tile.index);
        const s = pose.scale;

        if (dyn.hasMazeWall) {
          const wall = new THREE.Mesh(
            new THREE.BoxGeometry(0.24 * s, 0.56 * s, 0.86 * s),
            new THREE.MeshPhysicalMaterial({
              color: 0xea7a26,
              emissive: 0xd95a11,
              emissiveIntensity: 0.45,
              roughness: 0.3,
              metalness: 0.25,
              clearcoat: 0.55,
            }),
          );
          wall.position.set(pose.x, pose.y + 0.12 + 0.28 * s, pose.z);
          wall.rotation.y = pose.angle;
          wall.castShadow = true;
          dynamicGroup.add(wall);
        }

        if (dyn.hasDarkRift) {
          const rift = new THREE.Mesh(
            new THREE.TorusGeometry(0.33 * s, 0.062, 10, 24),
            new THREE.MeshStandardMaterial({
              color: 0xa855f7,
              emissive: 0xf43f5e,
              emissiveIntensity: 1.8,
            }),
          );
          rift.rotation.x = Math.PI / 2;
          rift.position.set(pose.x, pose.y + 0.165, pose.z);
          dynamicGroup.add(rift);

          const voidCore = new THREE.Mesh(
            new THREE.CircleGeometry(0.29 * s, 20),
            new THREE.MeshBasicMaterial({ color: 0x160529 }),
          );
          voidCore.rotation.x = -Math.PI / 2;
          voidCore.position.set(pose.x, pose.y + 0.145, pose.z);
          dynamicGroup.add(voidCore);
        }

        if (dyn.ghostPrankBy) {
          const wisp = new THREE.Mesh(
            new THREE.SphereGeometry(0.18 * s, 14, 12),
            new THREE.MeshStandardMaterial({
              color: 0xc084fc,
              emissive: 0x22d3ee,
              emissiveIntensity: 1.6,
              transparent: true,
              opacity: 0.86,
            }),
          );
          wisp.position.set(pose.x, pose.y + 0.44 * s, pose.z);
          dynamicGroup.add(wisp);
        }

        if (dyn.ownerPlayerId) {
          const owner = curView.players.find((p) => p.id === dyn.ownerPlayerId);
          if (owner) {
            const flagG = new THREE.Group();
            flagG.position.set(pose.x, pose.y + 0.12, pose.z);
            flagG.rotation.y = pose.angle;
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.54, 8), spire.brassMat);
            pole.position.set(0.38 * s, 0.27, -0.34 * s);
            flagG.add(pole);
            const pennant = new THREE.Mesh(
              new THREE.BoxGeometry(0.24, 0.14, 0.03),
              new THREE.MeshStandardMaterial({ color: new THREE.Color(owner.colorHex) }),
            );
            pennant.position.set(0.5 * s, 0.46, -0.34 * s);
            flagG.add(pennant);
            dynamicGroup.add(flagG);
          }
        }
      }

      // 3d. 3D Distinct Sculpted Player Pawns facing radially outward + multi-step spiral hop
      const styleMap = buildPawnStyleMap(curView.players);
      const myPlayerId = curView.me?.playerId ?? null;
      const activeId = operatingPlayerIdRef.current ?? curView.activePlayerId;
      const byTile = new Map<number, PlayerPublicView[]>();
      for (const p of curView.players) {
        if (!p.isAlive) continue;
        const list = byTile.get(p.position) ?? [];
        list.push(p);
        byTile.set(p.position, list);
      }

      for (const [tileIdx, rawGroup] of byTile.entries()) {
        const pose = tileWorldPose(tileIdx);
        const isSummit = tileIdx >= SUMMIT_TILE_INDEX;
        // Outward facing direction in computeTileSlots3D convention (cos(a)=dx, sin(a)=dz)
        const outwardSlotAngle = isSummit ? Math.PI / 2 : Math.PI / 2 - pose.angle;
        const group = [...rawGroup].sort((a, b) => {
          const aRank = a.id === myPlayerId ? 2 : a.id === activeId ? 1 : 0;
          const bRank = b.id === myPlayerId ? 2 : b.id === activeId ? 1 : 0;
          return bRank - aRank;
        });
        const slots = computeTileSlots3D(group.length, outwardSlotAngle);
        const slotScale = isSummit ? 1.55 : pose.scale * 0.96;

        group.forEach((player, idx) => {
          const slot = slots[idx];
          const targetVec = new THREE.Vector3(
            pose.x + slot.dx * slotScale,
            pose.y + PAWN_SURFACE_OFFSET,
            pose.z + slot.dz * slotScale,
          );

          let anim = pawnAnimMapRef.current.get(player.id);
          if (!anim) {
            anim = {
              fromTileIdx: player.position,
              toTileIdx: player.position,
              fromSlot: targetVec.clone(),
              toSlot: targetVec.clone(),
              startMs: nowMs - 1200,
              durationMs: 420,
            };
            pawnAnimMapRef.current.set(player.id, anim);
          } else if (anim.toTileIdx !== player.position) {
            const steps = Math.abs(player.position - anim.toTileIdx);
            const dur = clamp(steps * 145 + 220, 420, 1080);
            anim = {
              fromTileIdx: anim.toTileIdx,
              toTileIdx: player.position,
              fromSlot: anim.toSlot.clone(),
              toSlot: targetVec.clone(),
              startMs: nowMs,
              durationMs: dur,
            };
            pawnAnimMapRef.current.set(player.id, anim);
          } else {
            anim.toSlot.copy(targetVec);
          }

          const pawnGroup = new THREE.Group();
          pawnGroup.position.copy(targetVec);

          const isMe = player.id === myPlayerId;
          const isActive = activeId === player.id;
          const canBePicked =
            callbacksRef.current.canPickPlayer && player.id !== myPlayerId && player.isAlive;

          const styleDef = styleMap.get(player.id)!;
          const baseScale = isSummit ? 1.52 : clamp(pose.scale * 1.48, 1.28, 1.5);
          const pawnScale = slot.crowdScale * baseScale * (isMe ? 1.16 : isActive ? 1.08 : 1.0);
          const built = buildPawnModel3D(styleDef.id, player.colorHex, isMe);
          built.group.scale.setScalar(pawnScale);
          // Face radially outward so pawns always greet the orbiting viewer
          built.group.rotation.y = isSummit ? 0 : pose.angle;
          pawnGroup.add(built.group);
          if (built.propeller) propellerRefs.current.push(built.propeller);

          const scaledTopY = built.topY * pawnScale;

          if (player.hasShield) {
            const shieldMesh = new THREE.Mesh(
              new THREE.SphereGeometry(0.4 * pawnScale, 18, 14),
              new THREE.MeshPhysicalMaterial({
                color: 0x38bdf8,
                emissive: 0x0ea5e9,
                emissiveIntensity: 0.65,
                transparent: true,
                opacity: 0.28,
                roughness: 0.05,
                depthWrite: false,
              }),
            );
            shieldMesh.position.y = 0.46 * pawnScale;
            pawnGroup.add(shieldMesh);
          }

          if (isMe) {
            const beaconHex = isActive ? '#fde047' : '#22d3ee';
            const beaconNum = isActive ? 0xfde047 : 0x22d3ee;

            const meDisc = new THREE.Mesh(
              new THREE.CircleGeometry(0.28 * pawnScale, 24),
              new THREE.MeshBasicMaterial({
                color: beaconNum,
                transparent: true,
                opacity: 0.22,
                depthWrite: false,
              }),
            );
            meDisc.rotation.x = -Math.PI / 2;
            meDisc.position.y = 0.02;
            pawnGroup.add(meDisc);

            const meRing = new THREE.Mesh(
              new THREE.TorusGeometry(0.29 * pawnScale, 0.03, 10, 28),
              new THREE.MeshStandardMaterial({
                color: isActive ? 0xfef9c3 : 0xe0f2fe,
                emissive: beaconNum,
                emissiveIntensity: 1.55,
              }),
            );
            meRing.rotation.x = Math.PI / 2;
            meRing.position.y = 0.055;
            pawnGroup.add(meRing);
            meRingRef.current = meRing;

            const beamTex = createLightBeamTexture(beaconHex);
            const beamMesh = new THREE.Mesh(
              new THREE.CylinderGeometry(0.14 * pawnScale, 0.28 * pawnScale, 2.35, 20, 1, true),
              new THREE.MeshBasicMaterial({
                map: beamTex,
                transparent: true,
                opacity: isActive ? 0.3 : 0.22,
                side: THREE.DoubleSide,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
              }),
            );
            beamMesh.position.y = 1.18;
            pawnGroup.add(beamMesh);

            const beaconBaseY = scaledTopY + 0.34;
            const beaconGroup = new THREE.Group();
            beaconGroup.position.y = beaconBaseY;
            const pointer = new THREE.Mesh(
              new THREE.ConeGeometry(0.115, 0.23, 4),
              new THREE.MeshStandardMaterial({
                color: isActive ? 0xfef08a : 0xa5f3fc,
                emissive: beaconNum,
                emissiveIntensity: 1.8,
                roughness: 0.15,
              }),
            );
            pointer.rotation.x = Math.PI;
            beaconGroup.add(pointer);
            pawnGroup.add(beaconGroup);
            meBeaconRef.current = { obj: beaconGroup, baseY: beaconBaseY };
          }

          if (isActive) {
            const innerR = (isMe ? 0.37 : 0.32) * pawnScale;
            const halo = new THREE.Mesh(
              new THREE.TorusGeometry(innerR, 0.034, 10, 28),
              new THREE.MeshStandardMaterial({
                color: 0xfef08a,
                emissive: 0xfacc15,
                emissiveIntensity: 1.9,
              }),
            );
            halo.rotation.x = Math.PI / 2;
            halo.position.y = 0.075;
            pawnGroup.add(halo);
            activeHaloRef.current = halo;

            const outerHalo = new THREE.Mesh(
              new THREE.TorusGeometry(innerR * 1.32, 0.02, 10, 32),
              new THREE.MeshBasicMaterial({
                color: 0xfde047,
                transparent: true,
                opacity: 0.65,
                depthWrite: false,
              }),
            );
            outerHalo.rotation.x = Math.PI / 2;
            outerHalo.position.y = 0.055;
            pawnGroup.add(outerHalo);
            activeOuterHaloRef.current = outerHalo;

            if (!isMe) {
              const activeDisc = new THREE.Mesh(
                new THREE.CircleGeometry(0.31 * pawnScale, 24),
                new THREE.MeshBasicMaterial({
                  color: 0xfde047,
                  transparent: true,
                  opacity: 0.24,
                  depthWrite: false,
                }),
              );
              activeDisc.rotation.x = -Math.PI / 2;
              activeDisc.position.y = 0.02;
              pawnGroup.add(activeDisc);

              const activeBeamTex = createLightBeamTexture('#fde047');
              const activeBeamMesh = new THREE.Mesh(
                new THREE.CylinderGeometry(0.15 * pawnScale, 0.3 * pawnScale, 2.45, 20, 1, true),
                new THREE.MeshBasicMaterial({
                  map: activeBeamTex,
                  transparent: true,
                  opacity: 0.24,
                  side: THREE.DoubleSide,
                  depthWrite: false,
                  blending: THREE.AdditiveBlending,
                }),
              );
              activeBeamMesh.position.y = 1.22;
              pawnGroup.add(activeBeamMesh);

              const beaconBaseY = scaledTopY + 0.34;
              const beaconGroup = new THREE.Group();
              beaconGroup.position.y = beaconBaseY;
              const pointer = new THREE.Mesh(
                new THREE.ConeGeometry(0.12, 0.24, 4),
                new THREE.MeshStandardMaterial({
                  color: 0xfef08a,
                  emissive: 0xfacc15,
                  emissiveIntensity: 1.95,
                  roughness: 0.15,
                }),
              );
              pointer.rotation.x = Math.PI;
              beaconGroup.add(pointer);
              pawnGroup.add(beaconGroup);
              activeBeaconRef.current = { obj: beaconGroup, baseY: beaconBaseY };
            }
          }

          const isOpponentTarget = player.id !== myPlayerId && player.isAlive;
          let lockRingMesh: THREE.Mesh | null = null;
          const opponentHitMeshes: THREE.Object3D[] = [];
          if (isOpponentTarget) {
            const lockRing = new THREE.Mesh(
              new THREE.TorusGeometry(0.38 * pawnScale, 0.048, 10, 28),
              new THREE.MeshStandardMaterial({
                color: 0xf43f5e,
                emissive: 0xf43f5e,
                emissiveIntensity: 2.1,
              }),
            );
            lockRing.rotation.x = Math.PI / 2;
            lockRing.position.y = 0.1;
            lockRing.visible = canBePicked;
            pawnGroup.add(lockRing);
            lockRingMesh = lockRing;

            built.group.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                child.userData = { pickPlayer: player };
                opponentHitMeshes.push(child);
              }
            });
          }

          const isCrowded = group.length >= 2;
          const nameEl = document.createElement('div');
          const classes = ['pawn-label-3d'];
          if (isMe) {
            classes.push('pawn-label-me');
            if (isActive) classes.push('pawn-label-me-active');
          } else if (isActive) {
            classes.push('pawn-label-active');
          } else if (isCrowded) {
            classes.push('pawn-label-compact');
          }
          if (canBePicked) {
            classes.push('pawn-label-pickable');
          }
          nameEl.className = classes.join(' ');

          const dot = document.createElement('span');
          dot.className = 'pawn-dot';
          dot.style.backgroundColor = player.colorHex;
          nameEl.appendChild(dot);

          if (isMe) {
            const meTag = document.createElement('span');
            meTag.className = 'pawn-me-tag';
            meTag.textContent = '我';
            nameEl.appendChild(meTag);
            const labelTxt = document.createElement('span');
            labelTxt.textContent = shortPawnName(player.name, isCrowded ? 4 : 5);
            nameEl.appendChild(labelTxt);
          } else {
            const labelTxt = document.createElement('span');
            labelTxt.textContent = shortPawnName(
              player.name,
              isCrowded ? (canBePicked || isActive ? 4 : 3) : 5,
            );
            nameEl.appendChild(labelTxt);
          }

          let activeTagEl: HTMLElement | null = null;
          if (isActive) {
            const activeTag = document.createElement('span');
            activeTag.className = 'pawn-active-tag';
            activeTag.textContent = isMe ? '你的回合' : '操作中';
            if (canBePicked) activeTag.style.display = 'none';
            nameEl.appendChild(activeTag);
            activeTagEl = activeTag;
          }

          const nameObj = new CSS2DObject(nameEl);
          const labelY = isMe
            ? scaledTopY + 0.68
            : isActive
              ? Math.max(scaledTopY + 0.68, scaledTopY + (isCrowded ? 0.14 + slot.labelLift * 0.7 : 0.22))
              : scaledTopY + (isCrowded ? 0.14 + slot.labelLift * 0.7 : 0.22);
          nameObj.position.set(0, labelY, 0);
          nameObj.renderOrder = isMe ? 30 : isActive ? 24 : canBePicked ? 18 : 5;
          pawnGroup.add(nameObj);
          pawnLabelsRef.current.push({ el: nameEl, isMe, isActive, pawnGroup });
          if (isOpponentTarget && lockRingMesh) {
            allOpponentMetaRef.current.set(player.id, {
              player,
              pawnGroup,
              ring: lockRingMesh,
              labelEl: nameEl,
              activeTagEl,
              hitMeshes: opponentHitMeshes,
              midY: scaledTopY * 0.62,
            });
          }

          dynamicGroup.add(pawnGroup);
          pawnMeshesRef.current.set(player.id, pawnGroup);
        });
      }
      syncPickableState();
    };

    syncDynamicRef.current = rebuildDynamicEntities;
    rebuildDynamicEntities();

    // 4. Depth-Occluded Pointer Raycasting (prevents clicking tiles/pawns hidden behind the spire)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    const tileAndOccluderTargets: THREE.Object3D[] = [...spire.tileHitMeshes, ...spire.occluderMeshes];

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const pickFrontPawn = (): PlayerPublicView | null => {
      if (!callbacksRef.current.canPickPlayer) return null;
      if (pickableObjectsRef.current.length === 0 && allOpponentMetaRef.current.size > 0) {
        syncPickableState();
      }
      if (pickableObjectsRef.current.length === 0) return null;
      const pawnHits = raycaster.intersectObjects(pickableObjectsRef.current, false);
      if (pawnHits.length === 0) return null;
      const cliffHits = raycaster.intersectObjects(spire.occluderMeshes, false);
      if (cliffHits.length > 0 && cliffHits[0].distance < pawnHits[0].distance - 0.15) return null;
      return (pawnHits[0].object.userData.pickPlayer as PlayerPublicView | undefined) ?? null;
    };

    const pickFrontTile = (): BoardTile | null => {
      const hits = raycaster.intersectObjects(tileAndOccluderTargets, false);
      if (hits.length === 0) return null;
      return (hits[0].object.userData.tile as BoardTile | undefined) ?? null;
    };

    const projectPawnToClient = (meta: PickablePawnMeta, rect: DOMRect) => {
      const world = meta.pawnGroup.position.clone();
      world.y += meta.midY;
      world.project(camera);
      return {
        clientX: rect.left + (world.x * 0.5 + 0.5) * rect.width,
        clientY: rect.top + (-world.y * 0.5 + 0.5) * rect.height,
        ndcZ: world.z,
      };
    };

    pickAtClientPointRef.current = (clientX: number, clientY: number): BoardPickHit | null => {
      if (!callbacksRef.current.canPickPlayer) return null;
      if (pickableMetaRef.current.size === 0 && allOpponentMetaRef.current.size > 0) {
        syncPickableState();
      }
      if (pickableMetaRef.current.size === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const direct = pickFrontPawn();
      if (direct) {
        const meta = pickableMetaRef.current.get(direct.id);
        if (meta) {
          const proj = projectPawnToClient(meta, rect);
          return { player: direct, clientX: proj.clientX, clientY: proj.clientY };
        }
        return { player: direct, clientX, clientY };
      }

      // Generous screen-space magnetic radius so dropping onto a 3D pawn feels effortless
      const maxDistPx = 42;
      let best: { meta: PickablePawnMeta; dist: number; cx: number; cy: number } | null = null;
      for (const meta of pickableMetaRef.current.values()) {
        if (meta.labelEl.classList.contains('pawn-label-occluded')) continue;
        const proj = projectPawnToClient(meta, rect);
        if (proj.ndcZ < -1 || proj.ndcZ > 1) continue;
        const d = Math.hypot(clientX - proj.clientX, clientY - proj.clientY);
        if (d <= maxDistPx && (!best || d < best.dist)) {
          best = { meta, dist: d, cx: proj.clientX, cy: proj.clientY };
        }
      }
      return best ? { player: best.meta.player, clientX: best.cx, clientY: best.cy } : null;
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (ev.pointerType !== 'mouse' || isDraggingCardRef.current) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);

      if (pickFrontPawn()) {
        renderer.domElement.style.cursor = 'pointer';
        callbacksRef.current.onHoverTile(null);
        return;
      }

      const tile = pickFrontTile();
      if (tile) {
        renderer.domElement.style.cursor = 'pointer';
        callbacksRef.current.onHoverTile(tile);
      } else {
        renderer.domElement.style.cursor = 'grab';
        callbacksRef.current.onHoverTile(null);
      }
    };

    const handlePointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 6) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);

      const picked = pickFrontPawn();
      if (picked) {
        callbacksRef.current.onPickPlayer?.(picked);
        return;
      }

      const tile = pickFrontTile();
      if (tile) {
        callbacksRef.current.onPinTile(tile);
      }
    };

    // Smart wheel zoom: zooming IN gently pulls target toward the cursor/active-climber altitude so bottom pawns NEVER drop off-screen!
    const handleWheel = (ev: WheelEvent) => {
      if (isDraggingCardRef.current) return;
      const curDist = camera.position.distanceTo(controls.target);
      if (ev.deltaY < 0) {
        updatePointer(ev as unknown as PointerEvent);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(tileAndOccluderTargets, false);
        let aimTarget: THREE.Vector3 | null = null;
        if (hits.length > 0) {
          const pt = hits[0].point;
          aimTarget = new THREE.Vector3(pt.x * 0.52, clamp(pt.y + 0.65, 1.1, SUMMIT_DAIS_Y + 0.8), pt.z * 0.52);
        } else {
          const cv = viewRef.current;
          const fp =
            cv.players.find((p) => p.id === cv.me?.playerId && p.isAlive) ??
            cv.players.find((p) => p.id === cv.activePlayerId && p.isAlive);
          if (fp) {
            const pose = tileWorldPose(fp.position);
            aimTarget = new THREE.Vector3(pose.x * 0.5, clamp(pose.y + 0.9, 1.2, SUMMIT_DAIS_Y), pose.z * 0.5);
          }
        }
        if (aimTarget) {
          controls.target.lerp(aimTarget, 0.22);
        }
      } else if (ev.deltaY > 0 && curDist > 26) {
        // Zooming all the way out smoothly recenters to the full-mountain establishing center
        controls.target.lerp(new THREE.Vector3(0, DEFAULT_OVERVIEW_TARGET_Y, 0), 0.14);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('wheel', handleWheel, { passive: true });

    // 5. Responsive ResizeObserver
    const ro = new ResizeObserver(() => {
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      const nextDpr = Math.min(window.devicePixelRatio || 1, 1.75);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(w, h);
      labelRenderer.setSize(w, h);
      if (composer) {
        composer.setPixelRatio(nextDpr);
        composer.setSize(w, h);
      }
      if (bloomPass) {
        bloomPass.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
      }
    });
    ro.observe(container);

    // 6. Main Animation Loop
    let rafId = 0;
    let lastPerfMs = performance.now();
    let nightFactor = viewRef.current.timeOfDay === 'NIGHT' ? 1 : 0;
    const tmpVec = new THREE.Vector3();
    const targetSeasonFog = new THREE.Color(dayFogColor.getHex());
    const targetSeasonHemiSky = new THREE.Color(hemiDaySky.getHex());
    const targetSeasonHemiGround = new THREE.Color(hemiDayGround.getHex());
    const targetSeasonSun = new THREE.Color(sunDayCol.getHex());
    const targetSeasonRim = new THREE.Color(0x88bae8);
    let curSeasonFogDensity = 0.0072;
    let curSeasonSunInt = 2.25;

    const animate = (perfMs: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (perfMs - lastPerfMs) * 0.001));
      lastPerfMs = perfMs;
      const nowMs = Date.now();
      const t = perfMs * 0.001;
      const curView = viewRef.current;

      // Smooth spherical camera glide (without OrbitControls damping overshoot)
      const tween = camTweenRef.current;
      if (tween) {
        const u = clamp((perfMs - tween.startMs) / tween.durationMs, 0, 1);
        const e = 1 - Math.pow(1 - u, 3);
        const theta = tween.fromTheta + (tween.toTheta - tween.fromTheta) * e;
        const phi = tween.fromPhi + (tween.toPhi - tween.fromPhi) * e;
        const radius = tween.fromRadius + (tween.toRadius - tween.fromRadius) * e;
        controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e);
        camera.position.setFromSphericalCoords(radius, phi, theta).add(controls.target);
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = true;
        if (u >= 1) camTweenRef.current = null;
      } else {
        controls.update();
        // Keep manual right-drag panning safely inside the mountain climbing envelope
        controls.target.y = clamp(controls.target.y, 0.7, SUMMIT_DAIS_Y + 1.8);
        const targetHoriz = Math.hypot(controls.target.x, controls.target.z);
        if (targetHoriz > 8.5) {
          const s = 8.5 / targetHoriz;
          controls.target.x *= s;
          controls.target.z *= s;
        }
      }

      // Smooth Season + Day / Night lighting & atmosphere interpolation
      const activeSeason = seasonSpecRef.current;
      const seasonLerp = Math.min(1, dt * 1.8);
      targetSeasonFog.set(activeSeason.fogHex);
      targetSeasonHemiSky.set(activeSeason.hemiSkyHex);
      targetSeasonHemiGround.set(activeSeason.hemiGroundHex);
      targetSeasonSun.set(activeSeason.sunHex);
      targetSeasonRim.set(activeSeason.rimHex);

      dayFogColor.lerp(targetSeasonFog, seasonLerp);
      hemiDaySky.lerp(targetSeasonHemiSky, seasonLerp);
      hemiDayGround.lerp(targetSeasonHemiGround, seasonLerp);
      sunDayCol.lerp(targetSeasonSun, seasonLerp);
      rimLight.color.lerp(targetSeasonRim, seasonLerp);
      curSeasonFogDensity += (activeSeason.fogDensity - curSeasonFogDensity) * seasonLerp;
      curSeasonSunInt += (activeSeason.sunIntensity - curSeasonSunInt) * seasonLerp;

      const targetNight = curView.timeOfDay === 'NIGHT' ? 1 : 0;
      nightFactor += (targetNight - nightFactor) * Math.min(1, dt * 3.2);
      fog.color.lerpColors(dayFogColor, nightFogColor, nightFactor);
      fog.density = curSeasonFogDensity + nightFactor * 0.0042;
      hemiLight.color.lerpColors(hemiDaySky, hemiNightSky, nightFactor);
      hemiLight.groundColor.lerpColors(hemiDayGround, hemiNightGround, nightFactor);
      hemiLight.intensity = 0.85 - nightFactor * 0.48;
      sunLight.color.lerpColors(sunDayCol, sunNightCol, nightFactor);
      sunLight.intensity = curSeasonSunInt - nightFactor * (curSeasonSunInt * 0.72);
      rimLight.intensity = 1.05 - nightFactor * 0.25;
      upBounce.intensity = 0.52 - nightFactor * 0.18;
      summitLight.intensity = 5.4 + nightFactor * 2.4 + Math.sin(t * 2.8) * 0.55;

      const isNight = curView.timeOfDay === 'NIGHT';
      focusSpot.intensity += ((isNight ? 6.5 : 0) - focusSpot.intensity) * Math.min(1, dt * 4);
      if (isNight) {
        const focusId = operatingPlayerIdRef.current ?? curView.activePlayerId ?? curView.me?.playerId;
        const focusPawn = focusId ? pawnMeshesRef.current.get(focusId) : null;
        if (focusPawn) {
          const p = focusPawn.position;
          const r = Math.hypot(p.x, p.z);
          const outX = r > 0.1 ? (p.x / r) * (r + 3.2) : 2.5;
          const outZ = r > 0.1 ? (p.z / r) * (r + 3.2) : 2.5;
          focusSpot.position.lerp(tmpVec.set(outX, p.y + 5.8, outZ), 0.1);
          focusSpot.target.position.lerp(p, 0.12);
          focusSpot.target.updateMatrixWorld();
        }
      }

      // Camera polar angle (shared by top-down dome fade and CSS2D back-side occlusion)
      const camX = camera.position.x;
      const camZ = camera.position.z;
      const camRad = Math.hypot(camX, camZ);
      const camOffY = camera.position.y - controls.target.y;
      const camPhi = Math.atan2(camRad, camOffY);

      // Update spire weather, clouds, waterfalls, spindrift, snow/rain/leaves, lanterns, siren & D20
      const isAlarm = curView.alarmFlashUntilMs > nowMs;
      const isSpinningDice = nowMs < diceStateRef.current.spinUntil;
      const spinRemain = isSpinningDice ? (diceStateRef.current.spinUntil - nowMs) / 850 : 0;
      spire.updateAmbient(t, dt, nightFactor, camPhi, isAlarm, isSpinningDice, spinRemain, activeSeason);

      // Step-by-step spiral pawn hops
      for (const [pid, pawnGroup] of pawnMeshesRef.current.entries()) {
        const anim = pawnAnimMapRef.current.get(pid);
        if (!anim) continue;
        const rawT = clamp((nowMs - anim.startMs) / anim.durationMs, 0, 1);
        sampleSpiralHop(anim, rawT, tmpVec);
        pawnGroup.position.copy(tmpVec);
      }

      // Lightweight back-side occlusion dimming for CSS2D pawn nameplates & D20 badge
      const checkOcclusion = camPhi > 0.56 && camRad > 0.5;
      const isPointBehindSpire = (px: number, py: number, pz: number, yPad: number): boolean => {
        if (!checkOcclusion || py >= SUMMIT_DAIS_Y - 0.15) return false;
        const pRad = Math.hypot(px, pz);
        if (pRad <= 0.25) return false;
        const dot = (px * camX + pz * camZ) / (pRad * camRad);
        if (dot >= -0.1) return false;
        const segLen = Math.hypot(camX - px, camZ - pz);
        const perpDist = Math.abs(px * camZ - pz * camX) / Math.max(0.001, segLen);
        return perpDist < spireCoreRadius(Math.max(0.35, py + yPad)) - 0.12;
      };
      for (const entry of pawnLabelsRef.current) {
        const p = entry.pawnGroup.position;
        const occluded = isPointBehindSpire(p.x, p.y, p.z, 0.42);
        if (entry.isMe || entry.isActive) {
          entry.el.classList.toggle('pawn-label-me-occluded', occluded);
        } else {
          entry.el.classList.toggle('pawn-label-occluded', occluded);
        }
      }
      const dp = spire.diceMesh.position;
      spire.diceNumEl.classList.toggle(
        'pawn-label-occluded',
        isPointBehindSpire(dp.x, dp.y, dp.z, 0.35),
      );

      if (activeHaloRef.current) {
        const s = 1 + Math.sin(t * 5) * 0.13;
        activeHaloRef.current.scale.set(s, s, 1);
      }
      if (activeOuterHaloRef.current) {
        const wave = (t * 0.9) % 1;
        const os = 0.92 + wave * 0.42;
        activeOuterHaloRef.current.scale.set(os, os, 1);
        (activeOuterHaloRef.current.material as THREE.MeshBasicMaterial).opacity = (1 - wave) * 0.72;
      }
      if (activeBeaconRef.current) {
        activeBeaconRef.current.obj.position.y =
          activeBeaconRef.current.baseY + Math.sin(t * 5.0) * 0.095;
        activeBeaconRef.current.obj.rotation.y = t * 2.5;
      }
      if (meRingRef.current) {
        const s = 1 + Math.sin(t * 3.4) * 0.1;
        meRingRef.current.scale.set(s, s, 1);
      }
      if (meBeaconRef.current) {
        meBeaconRef.current.obj.position.y = meBeaconRef.current.baseY + Math.sin(t * 4.4) * 0.08;
        meBeaconRef.current.obj.rotation.y = t * 2.1;
      }
      if (shortGoalCrownRef.current) {
        shortGoalCrownRef.current.obj.position.y =
          shortGoalCrownRef.current.baseY + Math.sin(t * 2.4) * 0.11;
        shortGoalCrownRef.current.obj.rotation.y = t * 0.9;
      }
      for (const rotor of propellerRefs.current) {
        rotor.rotation.y = t * 8.5;
      }

      // Pulse pickable lock rings & dramatically highlight the drag-hovered target pawn
      const hoveredId = hoveredTargetIdRef.current;
      for (const [pid, meta] of pickableMetaRef.current.entries()) {
        const isHovered = pid === hoveredId;
        const mat = meta.ring.material as THREE.MeshStandardMaterial;
        if (isHovered) {
          const hs = 1.48 + Math.sin(t * 11) * 0.16;
          meta.ring.scale.set(hs, hs, 1);
          mat.color.setHex(0xfde047);
          mat.emissive.setHex(0xfacc15);
          mat.emissiveIntensity = 3.0;
        } else {
          const ps = 1.04 + Math.sin(t * 6.2) * 0.12;
          meta.ring.scale.set(ps, ps, 1);
          mat.color.setHex(0xf43f5e);
          mat.emissive.setHex(0xf43f5e);
          mat.emissiveIntensity = 2.0;
        }
        meta.labelEl.classList.toggle('pawn-label-locked', isHovered);
      }

      fxController.update(perfMs, dt);

      if (composer) composer.render();
      else renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('wheel', handleWheel);
      controls.dispose();
      fxController.dispose();
      disposeObject3D(scene, trackedTexSet);
      for (const tex of spire.textures) tex.dispose();
      composer?.dispose();
      renderTarget?.dispose();
      renderer.dispose();
      activeHaloRef.current = null;
      activeOuterHaloRef.current = null;
      activeBeaconRef.current = null;
      meRingRef.current = null;
      meBeaconRef.current = null;
      shortGoalCrownRef.current = null;
      propellerRefs.current = [];
      pawnLabelsRef.current = [];
      allOpponentMetaRef.current.clear();
      pickableMetaRef.current.clear();
      fxControllerRef.current = null;
      pickAtClientPointRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
      camTweenRef.current = null;
      flyToRef.current = null;
      syncDynamicRef.current = null;
      syncPickableRef.current = null;
      syncGoalVisualsRef.current = null;
    };
  }, []);

  // Disable OrbitControls & freeze any camera tween while dragging a card; flush any deferred snapshot rebuild once drag finishes
  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = !isDraggingCard;
    }
    if (isDraggingCard) {
      camTweenRef.current = null;
    } else if (deferredRebuildRef.current) {
      deferredRebuildRef.current = false;
      syncDynamicRef.current?.();
    }
  }, [isDraggingCard]);

  // Toggle target lock rings & pickability with ZERO mesh disposal/rebuild so pawns never flicker during drag!
  useEffect(() => {
    syncPickableRef.current?.();
  }, [canPickPlayer]);

  // Sync short-map goal fog & golden crown beacon when goalTileIndex changes
  useEffect(() => {
    syncGoalVisualsRef.current?.(view.config.goalTileIndex ?? SUMMIT_TILE_INDEX);
  }, [view.config.goalTileIndex]);

  // Re-sync dynamic 3D entities whenever game state or active operator changes (deferred if player is mid-drag)
  useEffect(() => {
    if (isDraggingCardRef.current) {
      deferredRebuildRef.current = true;
      return;
    }
    syncDynamicRef.current?.();
  }, [view, operatingPlayerId]);

  // Sync dedicated 3D Card Action VFX controller & gently frame both caster and target on new cast
  useEffect(() => {
    fxControllerRef.current?.sync(activeFx, viewRef.current, prefersReducedMotion());
    if (!activeFx) return;
    const { beam } = activeFx;
    if (lastFramedFxIdRef.current === beam.id) return;
    lastFramedFxIdRef.current = beam.id;

    if (
      !autoFollowRef.current ||
      callbacksRef.current.canPickPlayer ||
      isDraggingCardRef.current ||
      Date.now() < manualPauseUntilRef.current - 2500
    ) {
      return;
    }

    const flyTo = flyToRef.current;
    if (!flyTo) return;
    const aspect = cameraRef.current?.aspect ?? 1.55;
    fxFollowPauseUntilRef.current = Date.now() + 2100;

    if (beam.targetScope === 'all') {
      flyTo({
        phi: 0.58,
        radius: heroDistanceForAspect(aspect) * 1.15,
        target: new THREE.Vector3(0, 7.6, 0),
        durationMs: 650,
        force: false,
      });
      return;
    }

    const p1 = tileWorldPose(beam.fromTileIndex);
    if (beam.targetScope === 'self' || beam.fromTileIndex === beam.toTileIndex) {
      const g = computeFollowGoal(beam.fromTileIndex, false);
      flyTo({ ...g, durationMs: 560, force: false });
      return;
    }

    const p2 = tileWorldPose(beam.toTileIndex);
    const dTheta = shortestAngleDelta(p1.angle, p2.angle);
    const midAngle = p1.angle + dTheta * 0.5;
    const wideSpan = Math.abs(dTheta);
    const targetPhi = clamp(1.06 - wideSpan * 0.18, 0.5, 1.24);
    const targetRadius = heroDistanceForAspect(aspect) * (wideSpan > 1.3 ? 1.16 : 1.06);
    const targetY = clamp((p1.y + p2.y) * 0.5 + 0.9, 5.5, 11.4);
    flyTo({
      theta: midAngle,
      phi: targetPhi,
      radius: targetRadius,
      target: new THREE.Vector3(0, targetY, 0),
      durationMs: 620,
      force: false,
    });
  }, [activeFx?.beam.id, activeFx?.beam.outcomeText, activeFx?.expiresAtMs]);

  return <div ref={mountRef} className="relative z-0 isolate h-full w-full select-none" />;
});
