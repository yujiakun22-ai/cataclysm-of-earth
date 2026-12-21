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
import { buildPawnStyleMap, computeTileSlots3D, shortPawnName, type PawnStyleId } from './pawnStyles';
import { buildPawnModel3D, createLightBeamTexture } from './pawnModel3D';
import { buildSokaizanSpire, createAlpineEnvironmentMap } from './spireSceneBuilder';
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
  paused?: boolean;
  onPickPlayer?: (p: PlayerPublicView) => void;
  onHoverTile: (t: BoardTile | null) => void;
  onPinTile: (t: BoardTile) => void;
  onClearSelection?: () => void;
  onFallback25D: (reason?: string) => void;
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

interface PickablePawnMeta {
  player: PlayerPublicView;
  pawnGroup: THREE.Group;
  ring: THREE.Mesh;
  labelEl: HTMLElement;
  activeTagEl: HTMLElement | null;
  hitMeshes: THREE.Object3D[];
  midY: number;
}

interface MeRig {
  group: THREE.Group;
  disc: THREE.Mesh;
  discMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  beam: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  beaconGroup: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  isActiveTheme: boolean;
}

interface ActiveRig {
  group: THREE.Group;
  halo: THREE.Mesh;
  outerHalo: THREE.Mesh;
  nonMeGroup: THREE.Group;
  beaconGroup: THREE.Group;
}

interface PawnRecord {
  playerId: string;
  styleId: PawnStyleId;
  colorHex: string;
  isMe: boolean;
  root: THREE.Group;
  modelGroup: THREE.Group;
  topY: number;
  propeller?: THREE.Object3D;
  hitMeshes: THREE.Object3D[];
  shieldMesh: THREE.Mesh | null;
  meRig: MeRig | null;
  activeRig: ActiveRig | null;
  lockRing: THREE.Mesh | null;
  labelObj: CSS2DObject;
  labelRoot: HTMLDivElement;
  labelInner: HTMLDivElement;
  dotEl: HTMLSpanElement;
  meTagEl: HTMLSpanElement | null;
  nameSpanEl: HTMLSpanElement;
  activeTagEl: HTMLSpanElement;
  lastScale: number;
  lastRotY: number;
  lastHasShield: boolean;
  lastIsActive: boolean;
  lastLabelText: string;
  lastLabelY: number;
  lastFanX: number;
  lastFanY: number;
  lastHiddenByCluster: boolean;
  lastIsCrowded: boolean;
  lastPlayerRef: PlayerPublicView;
}

interface TileEntityRecord {
  hasMazeWall: boolean;
  mazeWallDurability: number;
  wallGroup: THREE.Group | null;
  wallBadgeEl: HTMLDivElement | null;
  wallWorldPos: THREE.Vector3 | null;
  hasDarkRift: boolean;
  riftGroup: THREE.Group | null;
  ghostPrankBy: string | null;
  wispMesh: THREE.Mesh | null;
  ownerPlayerId: string | null;
  ownerColorHex: string | null;
  flagGroup: THREE.Group | null;
  pennantMat: THREE.MeshStandardMaterial | null;
}

interface ClusterRecord {
  tileIdx: number;
  obj: CSS2DObject;
  rootEl: HTMLDivElement;
  pillBtn: HTMLButtonElement;
  popoverEl: HTMLDivElement;
  worldPos: THREE.Vector3;
  members: PlayerPublicView[];
  signature: string;
}

const DEFAULT_HERO_THETA = -0.28;
const DEFAULT_HERO_PHI = 1.24;
const DEFAULT_HERO_TARGET_Y = 4.6;
const DEFAULT_OVERVIEW_TARGET_Y = 8.4;
const DEFAULT_TOP_PHI = 0.24;
const DEFAULT_TOP_TARGET_Y = 5.0;
const PAWN_SURFACE_OFFSET = 0.125;

// Epic Daylight vs Blackout Spade Night lighting constants (Report V.2.2)
const DAY_TONE_EXPOSURE = 1.32;
const NIGHT_TONE_EXPOSURE = 0.95;
const DAY_HEMI_INTENSITY = 1.42;
const NIGHT_HEMI_INTENSITY = 0.34;
const DAY_RIM_INTENSITY = 1.32;
const NIGHT_RIM_INTENSITY = 0.64;
const DAY_UP_BOUNCE_INTENSITY = 0.68;
const NIGHT_UP_BOUNCE_INTENSITY = 0.22;
const DAY_ENV_INTENSITY = 1.0;
const NIGHT_ENV_INTENSITY = 0.24;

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

function disposeObject3D(
  root: THREE.Object3D,
  skipTextures?: Set<THREE.Texture>,
  skipMaterials?: Set<THREE.Material>,
): void {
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
        if (!m || disposedMats.has(m) || skipMaterials?.has(m)) continue;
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

/** Computes crisp pixel fan offsets for 2–3 pawns sharing a tile so CSS2D nameplates never smear together. */
function computeLabelFanOffset3D(
  count: number,
  idx: number,
  isMe: boolean,
  isActive: boolean,
  tileHasMe: boolean,
  tileHasDistinctActive: boolean,
): { fx: number; fy: number } {
  if (count <= 1) return { fx: 0, fy: 0 };
  if (count === 2) {
    return idx === 0 ? { fx: -28, fy: -6 } : { fx: 30, fy: 4 };
  }
  if (count === 3) {
    if (idx === 0) return { fx: 0, fy: -18 };
    if (idx === 1) return { fx: -44, fy: 2 };
    return { fx: 44, fy: 2 };
  }
  // 4+ crowded tile: hero labels (Me / Active) fan cleanly apart while bystanders collapse into cluster pill
  if (isMe && tileHasDistinctActive) return { fx: -36, fy: -16 };
  if (isActive && !isMe && tileHasMe) return { fx: 38, fy: -16 };
  if (isMe || isActive) return { fx: 0, fy: -14 };
  return { fx: 0, fy: 0 };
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
    paused = false,
    onPickPlayer,
    onHoverTile,
    onPinTile,
    onClearSelection,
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
  const pausedRef = useRef<boolean>(paused);
  pausedRef.current = paused;

  const callbacksRef = useRef({
    canPickPlayer,
    onPickPlayer,
    onHoverTile,
    onPinTile,
    onClearSelection,
    onFallback25D,
  });
  callbacksRef.current = {
    canPickPlayer,
    onPickPlayer,
    onHoverTile,
    onPinTile,
    onClearSelection,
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
  const syncLoopStateRef = useRef<(() => void) | null>(null);
  const syncClusterPointerEventsRef = useRef<(() => void) | null>(null);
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
    const targetY = isSummit ? 13.4 : clamp(pose.y + 3.4, 4.1, 13.4);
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
    if (!turnChanged && Date.now() < manualPauseUntilRef.current) return;
    if (turnChanged && Date.now() < manualPauseUntilRef.current - 3500) return;

    const g = computeFollowGoal(active.position, false);
    flyTo({
      ...g,
      durationMs: turnChanged ? 920 : 680,
      force: false,
    });
  }, [view.activePlayerId, view.players, view.phase, autoFollow, canPickPlayer, isDraggingCard]);

  // Main WebGL scene setup (Winter Iron Peak + Procedural IBL + Incremental Diff + Context Recovery)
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
      if (!renderer.getContext()) {
        renderer.dispose();
        callbacksRef.current.onFallback25D('webgl-context-null');
        return;
      }
    } catch {
      callbacksRef.current.onFallback25D('webgl-init-error');
      return;
    }

    const initView = viewRef.current;
    const initSeason = seasonSpecRef.current;
    const initNight = initView.timeOfDay === 'NIGHT' ? 1 : 0;

    let curWidth = Math.max(240, Math.round(container.clientWidth || 300));
    let curHeight = Math.max(220, Math.round(container.clientHeight || 260));
    let curDpr = Math.min(window.devicePixelRatio || 1, 1.75);

    renderer.setPixelRatio(curDpr);
    renderer.setSize(curWidth, curHeight);
    renderer.setClearColor(0x0d1420, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure =
      DAY_TONE_EXPOSURE - initNight * (DAY_TONE_EXPOSURE - NIGHT_TONE_EXPOSURE);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(curWidth, curHeight);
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

    // Procedural PMREMGenerator alpine sky IBL so iron, bronze & helmets gleam instead of reflecting black
    let envRT: THREE.WebGLRenderTarget | null = null;
    const rebuildEnvironmentMap = () => {
      try {
        envRT?.dispose();
        envRT = createAlpineEnvironmentMap(renderer);
        scene.environment = envRT.texture;
        scene.environmentIntensity =
          DAY_ENV_INTENSITY - initNight * (DAY_ENV_INTENSITY - NIGHT_ENV_INTENSITY);
      } catch {
        envRT = null;
        scene.environment = null;
      }
    };
    rebuildEnvironmentMap();

    // First-frame accurate atmospheric fog initialized from actual initial season & timeOfDay
    const dayFogColor = new THREE.Color(initSeason.fogHex);
    const nightFogColor = new THREE.Color(0x050a14);
    const initialFogColor = dayFogColor.clone().lerp(nightFogColor, initNight);
    const fog = new THREE.FogExp2(initialFogColor.getHex(), initSeason.fogDensity + initNight * 0.0056);
    scene.fog = fog;

    const aspect = curWidth / curHeight;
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

    const onControlStart = () => {
      camTweenRef.current = null;
      manualPauseUntilRef.current = Date.now() + 7500;
    };
    controls.addEventListener('start', onControlStart);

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
      const goalPhi = clamp(
        phi ?? (camTweenRef.current?.toPhi ?? sph.phi),
        controls.minPolarAngle,
        controls.maxPolarAngle,
      );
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

    // Optional MSAA EffectComposer with subtle selective UnrealBloomPass
    let composer: EffectComposer | null = null;
    let renderTarget: THREE.WebGLRenderTarget | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    try {
      renderTarget = new THREE.WebGLRenderTarget(curWidth * curDpr, curHeight * curDpr, {
        type: THREE.HalfFloatType,
        samples: renderer.capabilities.isWebGL2 ? 4 : 0,
      });
      composer = new EffectComposer(renderer, renderTarget);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(curWidth / 2)), Math.max(1, Math.floor(curHeight / 2))),
        0.18,
        0.44,
        1.18,
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    } catch {
      composer = null;
      renderTarget?.dispose();
      renderTarget = null;
    }

    // 1. Epic Alpine Daylight vs Blackout Spade Night Lighting (first-frame accurate!)
    const hemiDaySky = new THREE.Color(initSeason.hemiSkyHex);
    const hemiNightSky = new THREE.Color(0x162847);
    const hemiDayGround = new THREE.Color(initSeason.hemiGroundHex);
    const hemiNightGround = new THREE.Color(0x060a12);
    const hemiLight = new THREE.HemisphereLight(
      hemiDaySky.clone().lerp(hemiNightSky, initNight).getHex(),
      hemiDayGround.clone().lerp(hemiNightGround, initNight).getHex(),
      DAY_HEMI_INTENSITY - initNight * (DAY_HEMI_INTENSITY - NIGHT_HEMI_INTENSITY),
    );
    scene.add(hemiLight);

    const sunDayCol = new THREE.Color(initSeason.sunHex);
    const sunNightCol = new THREE.Color(0x5b86c7);
    const sunLight = new THREE.DirectionalLight(
      sunDayCol.clone().lerp(sunNightCol, initNight).getHex(),
      initSeason.sunIntensity * (1 - initNight * 0.84),
    );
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

    const rimLight = new THREE.DirectionalLight(
      new THREE.Color(initSeason.rimHex).getHex(),
      DAY_RIM_INTENSITY - initNight * (DAY_RIM_INTENSITY - NIGHT_RIM_INTENSITY),
    );
    rimLight.position.set(18, 18, -16);
    scene.add(rimLight);

    const upBounce = new THREE.DirectionalLight(
      0x6b88a8,
      DAY_UP_BOUNCE_INTENSITY - initNight * (DAY_UP_BOUNCE_INTENSITY - NIGHT_UP_BOUNCE_INTENSITY),
    );
    upBounce.position.set(4, -10, 10);
    scene.add(upBounce);

    const summitLight = new THREE.PointLight(0x8ad8ff, 5.4 + initNight * 2.4, 24, 1.3);
    summitLight.position.set(0, SUMMIT_DAIS_Y + 2.2, -0.6);
    scene.add(summitLight);

    const focusSpot = new THREE.SpotLight(0xd9f0ff, initNight ? 7.2 : 0, 34, Math.PI / 6.2, 0.52, 1.2);
    focusSpot.position.set(0, 22, 0);
    scene.add(focusSpot);
    scene.add(focusSpot.target);

    // 2. Build the monumental Winter Iron Peak scene (first-frame accurate season + InstancedMesh batched!)
    const spire = buildSokaizanSpire(
      scene,
      initView.lastDiceRoll?.rawRoll ?? 20,
      initSeason,
      initNight,
    );
    // Shared reusable beam textures (zero CanvasTexture churn during gameplay!)
    const cyanBeamTex = createLightBeamTexture('#22d3ee');
    const goldBeamTex = createLightBeamTexture('#fde047');
    const trackedTexSet = new Set<THREE.Texture>([...spire.textures, cyanBeamTex, goldBeamTex]);
    const sharedMatSet = new Set<THREE.Material>([spire.brassMat]);

    // Dedicated goal overlay layer (short-map fogged tiles + movable summit crown/golden beacon)
    const goalVisualGroup = new THREE.Group();
    scene.add(goalVisualGroup);
    let appliedGoalIdx: number | null = null;

    const syncGoalVisuals = (goalIdx: number) => {
      if (appliedGoalIdx === goalIdx) return;
      appliedGoalIdx = goalIdx;
      const isShort = goalIdx < SUMMIT_TILE_INDEX;

      spire.setGoalTileIndex(goalIdx);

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

      const beaconBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18 * gs, 0.42 * gs, 3.6, 20, 1, true),
        new THREE.MeshBasicMaterial({
          map: goldBeamTex,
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
    syncGoalVisuals(initView.config.goalTileIndex ?? SUMMIT_TILE_INDEX);

    // 3. Incremental Dynamic Entity Layers (Zero-teardown diff keyed by playerId & tileIdx!)
    const dynamicGroup = new THREE.Group();
    const reachableGroup = new THREE.Group();
    const tileEntitiesGroup = new THREE.Group();
    const pawnsGroup = new THREE.Group();
    const clustersGroup = new THREE.Group();
    dynamicGroup.add(reachableGroup, tileEntitiesGroup, pawnsGroup, clustersGroup);
    scene.add(dynamicGroup);

    const reachableRingMap = new Map<number, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; danger: boolean }>();
    const tileEntityMap = new Map<number, TileEntityRecord>();
    const pawnRecords = new Map<string, PawnRecord>();
    const clusterRecords = new Map<number, ClusterRecord>();
    let expandedClusterTile: number | null = null;
    let hoveredClusterTile: number | null = null;

    const refreshClusterPopovers = () => {
      const canPick = callbacksRef.current.canPickPlayer;
      const dragging = isDraggingCardRef.current;
      const myPlayerId = viewRef.current.me?.playerId ?? null;
      const activeId = operatingPlayerIdRef.current ?? viewRef.current.activePlayerId;

      for (const [tileIdx, rec] of clusterRecords.entries()) {
        const open = !dragging && (expandedClusterTile === tileIdx || hoveredClusterTile === tileIdx);
        rec.rootEl.style.pointerEvents = dragging ? 'none' : 'auto';
        rec.pillBtn.textContent = `第 ${tileIdx + 1} 格 · ${rec.members.length} 人 ${open ? '▴' : '▾'}`;
        rec.popoverEl.style.display = open ? 'flex' : 'none';
        if (open) {
          rec.obj.renderOrder = 48;
          // Refresh pickable affordances inside popover rows
          const rows = rec.popoverEl.querySelectorAll<HTMLButtonElement>('[data-pid]');
          rows.forEach((btn) => {
            const pid = btn.dataset.pid ?? '';
            const member = rec.members.find((m) => m.id === pid);
            const pickable = Boolean(canPick && member && member.id !== myPlayerId && member.isAlive);
            btn.disabled = !pickable;
            btn.style.cursor = pickable ? 'pointer' : 'default';
            btn.style.borderColor = pickable
              ? 'rgba(251, 113, 133, 0.72)'
              : pid === activeId
                ? 'rgba(253, 224, 71, 0.55)'
                : 'rgba(148, 163, 184, 0.2)';
            btn.style.background = pickable
              ? 'rgba(76, 5, 25, 0.75)'
              : pid === myPlayerId
                ? 'rgba(8, 51, 68, 0.78)'
                : 'rgba(15, 23, 42, 0.68)';
          });
        } else {
          rec.obj.renderOrder = 26;
        }
      }
    };
    syncClusterPointerEventsRef.current = refreshClusterPopovers;

    const createMeRig = (isActive: boolean): MeRig => {
      const group = new THREE.Group();
      const beaconNum = isActive ? 0xfde047 : 0x22d3ee;

      const discMat = new THREE.MeshBasicMaterial({
        color: beaconNum,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.28, 24), discMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.02;
      group.add(disc);

      const ringMat = new THREE.MeshStandardMaterial({
        color: isActive ? 0xfef9c3 : 0xe0f2fe,
        emissive: beaconNum,
        emissiveIntensity: 1.55,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.03, 10, 28), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.055;
      group.add(ring);

      const beamMat = new THREE.MeshBasicMaterial({
        map: isActive ? goldBeamTex : cyanBeamTex,
        transparent: true,
        opacity: isActive ? 0.3 : 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 2.35, 20, 1, true), beamMat);
      beam.position.y = 1.18;
      group.add(beam);

      const beaconGroup = new THREE.Group();
      const beaconMat = new THREE.MeshStandardMaterial({
        color: isActive ? 0xfef08a : 0xa5f3fc,
        emissive: beaconNum,
        emissiveIntensity: 1.8,
        roughness: 0.15,
      });
      const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.23, 4), beaconMat);
      pointer.rotation.x = Math.PI;
      beaconGroup.add(pointer);
      group.add(beaconGroup);

      return { group, disc, discMat, ring, ringMat, beam, beamMat, beaconGroup, beaconMat, isActiveTheme: isActive };
    };

    const createActiveRig = (): ActiveRig => {
      const group = new THREE.Group();
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.34, 0.034, 10, 28),
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xfacc15,
          emissiveIntensity: 1.9,
        }),
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.075;
      group.add(halo);

      const outerHalo = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.02, 10, 32),
        new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        }),
      );
      outerHalo.rotation.x = Math.PI / 2;
      outerHalo.position.y = 0.055;
      group.add(outerHalo);

      const nonMeGroup = new THREE.Group();
      const activeDisc = new THREE.Mesh(
        new THREE.CircleGeometry(0.31, 24),
        new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        }),
      );
      activeDisc.rotation.x = -Math.PI / 2;
      activeDisc.position.y = 0.02;
      nonMeGroup.add(activeDisc);

      const activeBeamMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.3, 2.45, 20, 1, true),
        new THREE.MeshBasicMaterial({
          map: goldBeamTex,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      activeBeamMesh.position.y = 1.22;
      nonMeGroup.add(activeBeamMesh);

      const beaconGroup = new THREE.Group();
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
      nonMeGroup.add(beaconGroup);
      group.add(nonMeGroup);

      return { group, halo, outerHalo, nonMeGroup, beaconGroup };
    };

    const createPawnRecord = (
      player: PlayerPublicView,
      styleId: PawnStyleId,
      isMe: boolean,
      isActive: boolean,
    ): PawnRecord => {
      const root = new THREE.Group();
      const built = buildPawnModel3D(styleId, player.colorHex, isMe);
      root.add(built.group);

      const hitMeshes: THREE.Object3D[] = [];
      let lockRing: THREE.Mesh | null = null;
      if (!isMe) {
        lockRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.38, 0.048, 10, 28),
          new THREE.MeshStandardMaterial({
            color: 0xf43f5e,
            emissive: 0xf43f5e,
            emissiveIntensity: 2.1,
          }),
        );
        lockRing.rotation.x = Math.PI / 2;
        lockRing.position.y = 0.1;
        lockRing.visible = false;
        root.add(lockRing);

        built.group.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.userData = { pickPlayer: player };
            hitMeshes.push(child);
          }
        });
      }

      const meRig = isMe ? createMeRig(isActive) : null;
      if (meRig) root.add(meRig.group);

      // Wrapper div lets CSS2DRenderer manage root transform while inner div applies radial fan-offset cleanly
      const labelRoot = document.createElement('div');
      labelRoot.style.pointerEvents = 'none';

      const labelInner = document.createElement('div');
      labelInner.className = 'pawn-label-3d';

      const dotEl = document.createElement('span');
      dotEl.className = 'pawn-dot';
      dotEl.style.backgroundColor = player.colorHex;
      labelInner.appendChild(dotEl);

      let meTagEl: HTMLSpanElement | null = null;
      if (isMe) {
        meTagEl = document.createElement('span');
        meTagEl.className = 'pawn-me-tag';
        meTagEl.textContent = '我';
        labelInner.appendChild(meTagEl);
      }

      const nameSpanEl = document.createElement('span');
      labelInner.appendChild(nameSpanEl);

      const activeTagEl = document.createElement('span');
      activeTagEl.className = 'pawn-active-tag';
      activeTagEl.textContent = isMe ? '你的回合' : '操作中';
      activeTagEl.style.display = 'none';
      labelInner.appendChild(activeTagEl);

      labelRoot.appendChild(labelInner);
      const labelObj = new CSS2DObject(labelRoot);
      root.add(labelObj);

      pawnsGroup.add(root);
      return {
        playerId: player.id,
        styleId,
        colorHex: player.colorHex,
        isMe,
        root,
        modelGroup: built.group,
        topY: built.topY,
        propeller: built.propeller,
        hitMeshes,
        shieldMesh: null,
        meRig,
        activeRig: null,
        lockRing,
        labelObj,
        labelRoot,
        labelInner,
        dotEl,
        meTagEl,
        nameSpanEl,
        activeTagEl,
        lastScale: -1,
        lastRotY: Number.NaN,
        lastHasShield: false,
        lastIsActive: !isActive,
        lastLabelText: '',
        lastLabelY: Number.NaN,
        lastFanX: Number.NaN,
        lastFanY: Number.NaN,
        lastHiddenByCluster: false,
        lastIsCrowded: false,
        lastPlayerRef: player,
      };
    };

    const createClusterRecord = (tileIdx: number, pose: ReturnType<typeof tileWorldPose>): ClusterRecord => {
      const rootEl = document.createElement('div');
      rootEl.style.position = 'relative';
      rootEl.style.display = 'flex';
      rootEl.style.flexDirection = 'column';
      rootEl.style.alignItems = 'center';
      rootEl.style.pointerEvents = 'auto';
      rootEl.style.userSelect = 'none';

      const stopBubble = (ev: Event) => {
        ev.stopPropagation();
      };
      rootEl.addEventListener('pointerdown', stopBubble);
      rootEl.addEventListener('pointerup', stopBubble);
      rootEl.addEventListener('wheel', stopBubble);

      const popoverEl = document.createElement('div');
      popoverEl.style.display = 'none';
      popoverEl.style.flexDirection = 'column';
      popoverEl.style.gap = '3px';
      popoverEl.style.marginBottom = '4px';
      popoverEl.style.padding = '6px 7px';
      popoverEl.style.minWidth = '132px';
      popoverEl.style.maxWidth = '184px';
      popoverEl.style.borderRadius = '10px';
      popoverEl.style.background = 'rgba(10, 15, 25, 0.96)';
      popoverEl.style.border = '1.5px solid rgba(216, 180, 124, 0.72)';
      popoverEl.style.boxShadow = '0 10px 26px rgba(0, 0, 0, 0.78)';
      popoverEl.style.backdropFilter = 'blur(8px)';

      const pillBtn = document.createElement('button');
      pillBtn.type = 'button';
      pillBtn.style.display = 'inline-flex';
      pillBtn.style.alignItems = 'center';
      pillBtn.style.gap = '4px';
      pillBtn.style.padding = '2.5px 9px';
      pillBtn.style.borderRadius = '999px';
      pillBtn.style.background = 'linear-gradient(135deg, rgba(22, 31, 45, 0.95), rgba(10, 15, 23, 0.96))';
      pillBtn.style.border = '1.5px solid rgba(216, 180, 124, 0.8)';
      pillBtn.style.color = '#f6e1ba';
      pillBtn.style.fontSize = '10.5px';
      pillBtn.style.fontWeight = '900';
      pillBtn.style.whiteSpace = 'nowrap';
      pillBtn.style.cursor = 'pointer';
      pillBtn.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.72)';
      pillBtn.title = '悬停或点击查看此格全部玩家';

      pillBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        expandedClusterTile = expandedClusterTile === tileIdx ? null : tileIdx;
        if (expandedClusterTile === null && hoveredClusterTile === tileIdx) {
          hoveredClusterTile = null;
        }
        refreshClusterPopovers();
      });

      rootEl.addEventListener('pointerenter', (ev) => {
        if (ev.pointerType === 'mouse' && !isDraggingCardRef.current) {
          hoveredClusterTile = tileIdx;
          refreshClusterPopovers();
        }
      });
      rootEl.addEventListener('pointerleave', (ev) => {
        if (ev.pointerType === 'mouse' && hoveredClusterTile === tileIdx) {
          hoveredClusterTile = null;
          refreshClusterPopovers();
        }
      });

      rootEl.appendChild(popoverEl);
      rootEl.appendChild(pillBtn);

      const obj = new CSS2DObject(rootEl);
      const worldPos = new THREE.Vector3(pose.x, pose.y + PAWN_SURFACE_OFFSET + 1.56, pose.z);
      obj.position.copy(worldPos);
      obj.renderOrder = 26;
      clustersGroup.add(obj);

      return { tileIdx, obj, rootEl, pillBtn, popoverEl, worldPos, members: [], signature: '' };
    };

    // Zero-rebuild lightweight target-pick state sync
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
          const rec = pawnRecords.get(pid);
          meta.activeTagEl.style.display = !canPick && rec?.lastIsActive ? '' : 'none';
        }
        if (canPick) {
          pickableMetaRef.current.set(pid, meta);
          for (const m of meta.hitMeshes) {
            pickableObjectsRef.current.push(m);
          }
        }
      }
      refreshClusterPopovers();
    };
    syncPickableRef.current = syncPickableState;

    // 3f. Dedicated persistent Card Action VFX layer
    const fxGroup = new THREE.Group();
    scene.add(fxGroup);
    const fxController = createCardActionFx3D(fxGroup, (root) => disposeObject3D(root, trackedTexSet));
    fxControllerRef.current = fxController;
    if (activeFxRef.current) {
      fxController.sync(activeFxRef.current, initView, prefersReducedMotion());
    }

    // Incremental diff sync (reuses pawn meshes, tile obstacles, rings & CSS2D DOM across snapshots/chat!)
    const syncDynamicEntities = () => {
      const curView = viewRef.current;
      const nowMs = Date.now();

      spire.diceNumEl.textContent = String(curView.lastDiceRoll?.rawRoll ?? 20);
      if (curView.lastDiceRoll && curView.lastDiceRoll.timestamp !== diceStateRef.current.lastTs) {
        diceStateRef.current.lastTs = curView.lastDiceRoll.timestamp;
        diceStateRef.current.spinUntil = nowMs + 850;
      }

      const goalIdx = curView.config.goalTileIndex ?? SUMMIT_TILE_INDEX;
      syncGoalVisuals(goalIdx);

      // 3a. Incremental diff for reachable landing tile rings
      const mePriv = curView.me;
      const myPub = mePriv ? curView.players.find((p) => p.id === mePriv.playerId) : null;
      const nextReachable = new Map<number, boolean>();
      if (mePriv?.canPlayDayAction && !mePriv.dayHasActedPrimary && myPub?.isAlive && !myPub.isRooted) {
        const minS = myPub.isCursedDice ? 1 : 2;
        const maxS = myPub.isCursedDice ? 2 : 6;
        for (let s = minS; s <= maxS; s++) {
          const targetIdx = Math.min(goalIdx, myPub.position + s);
          if (targetIdx !== myPub.position) {
            const dyn = curView.tiles[targetIdx];
            nextReachable.set(targetIdx, Boolean(dyn?.hasDarkRift || dyn?.hasMazeWall));
          }
        }
      }
      for (const [tIdx, rec] of reachableRingMap.entries()) {
        if (!nextReachable.has(tIdx)) {
          disposeObject3D(rec.mesh, trackedTexSet);
          reachableGroup.remove(rec.mesh);
          reachableRingMap.delete(tIdx);
        }
      }
      for (const [tIdx, danger] of nextReachable.entries()) {
        const existing = reachableRingMap.get(tIdx);
        if (existing) {
          if (existing.danger !== danger) {
            existing.danger = danger;
            const hex = danger ? 0xf43f5e : 0x38bdf8;
            existing.mat.color.setHex(hex);
            existing.mat.emissive.setHex(hex);
          }
          continue;
        }
        const pose = tileWorldPose(tIdx);
        const ringR = tIdx === SUMMIT_TILE_INDEX ? 0.92 : 0.42 * pose.scale;
        const hex = danger ? 0xf43f5e : 0x38bdf8;
        const mat = new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 1.45,
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.044, 10, 28), mat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(pose.x, pose.y + 0.165, pose.z);
        reachableGroup.add(ring);
        reachableRingMap.set(tIdx, { mesh: ring, mat, danger });
      }

      // 3b. Incremental diff for dynamic tile obstacles (Maze Wall, Dark Rift, Ghost Wisp, Landlord Pennant)
      const playerColorById = new Map<string, string>();
      for (const p of curView.players) playerColorById.set(p.id, p.colorHex);

      for (const tile of BOARD_TILES) {
        const idx = tile.index;
        const dyn = idx <= goalIdx ? curView.tiles[idx] : undefined;
        const wantWallDur = dyn?.hasMazeWall ? Math.max(1, dyn.mazeWallDurability ?? 1) : 0;
        const wantWall = wantWallDur > 0;
        const wantRift = Boolean(dyn?.hasDarkRift);
        const wantGhost = dyn?.ghostPrankBy ?? null;
        const wantOwner = dyn?.ownerPlayerId ?? null;
        const wantOwnerColor = wantOwner ? (playerColorById.get(wantOwner) ?? null) : null;
        const wantAny = wantWall || wantRift || Boolean(wantGhost) || Boolean(wantOwner && wantOwnerColor);

        let rec = tileEntityMap.get(idx);
        if (!wantAny) {
          if (rec) {
            if (rec.wallGroup) {
              disposeObject3D(rec.wallGroup, trackedTexSet, sharedMatSet);
              tileEntitiesGroup.remove(rec.wallGroup);
            }
            if (rec.riftGroup) {
              disposeObject3D(rec.riftGroup, trackedTexSet, sharedMatSet);
              tileEntitiesGroup.remove(rec.riftGroup);
            }
            if (rec.wispMesh) {
              disposeObject3D(rec.wispMesh, trackedTexSet, sharedMatSet);
              tileEntitiesGroup.remove(rec.wispMesh);
            }
            if (rec.flagGroup) {
              disposeObject3D(rec.flagGroup, trackedTexSet, sharedMatSet);
              tileEntitiesGroup.remove(rec.flagGroup);
            }
            tileEntityMap.delete(idx);
          }
          continue;
        }

        if (!rec) {
          rec = {
            hasMazeWall: false,
            mazeWallDurability: 0,
            wallGroup: null,
            wallBadgeEl: null,
            wallWorldPos: null,
            hasDarkRift: false,
            riftGroup: null,
            ghostPrankBy: null,
            wispMesh: null,
            ownerPlayerId: null,
            ownerColorHex: null,
            flagGroup: null,
            pennantMat: null,
          };
          tileEntityMap.set(idx, rec);
        }

        const pose = tileWorldPose(idx);
        const s = pose.scale;

        if (wantWall !== rec.hasMazeWall || wantWallDur !== rec.mazeWallDurability) {
          rec.hasMazeWall = wantWall;
          rec.mazeWallDurability = wantWallDur;
          if (rec.wallGroup) {
            disposeObject3D(rec.wallGroup, trackedTexSet, sharedMatSet);
            tileEntitiesGroup.remove(rec.wallGroup);
            rec.wallGroup = null;
            rec.wallBadgeEl = null;
            rec.wallWorldPos = null;
          }
          if (wantWall) {
            const wg = new THREE.Group();
            wg.position.set(pose.x, pose.y + 0.12, pose.z);
            wg.rotation.y = pose.angle;

            if (wantWallDur >= 2) {
              // Reinforced maze_slot golden-iron battlement (catches procedural PMREM IBL highlights!)
              const goldArmorMat = new THREE.MeshPhysicalMaterial({
                color: 0xd99b26,
                emissive: 0xb45309,
                emissiveIntensity: 0.62,
                roughness: 0.22,
                metalness: 0.78,
                clearcoat: 0.85,
              });
              const ironTrimMat = new THREE.MeshStandardMaterial({
                color: 0x263240,
                roughness: 0.34,
                metalness: 0.84,
              });
              const core = new THREE.Mesh(new THREE.BoxGeometry(0.28 * s, 0.64 * s, 0.9 * s), goldArmorMat);
              core.position.y = 0.32 * s;
              core.castShadow = true;
              wg.add(core);

              // Forged-iron flank buttresses & top golden crenellations
              for (const dir of [-1, 1]) {
                const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.34 * s, 0.72 * s, 0.16 * s), ironTrimMat);
                pillar.position.set(0, 0.36 * s, dir * 0.38 * s);
                pillar.castShadow = true;
                wg.add(pillar);
              }
              for (const mz of [-0.28, 0, 0.28]) {
                const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.24 * s, 0.14 * s, 0.16 * s), goldArmorMat);
                merlon.position.set(0, 0.71 * s, mz * s);
                wg.add(merlon);
              }

              const badgeEl = document.createElement('div');
              badgeEl.style.display = 'inline-flex';
              badgeEl.style.alignItems = 'center';
              badgeEl.style.gap = '2px';
              badgeEl.style.padding = '1px 6px';
              badgeEl.style.borderRadius = '999px';
              badgeEl.style.background = 'rgba(28, 17, 4, 0.94)';
              badgeEl.style.border = '1.5px solid #fde047';
              badgeEl.style.color = '#fef08a';
              badgeEl.style.fontSize = '10px';
              badgeEl.style.fontWeight = '900';
              badgeEl.style.whiteSpace = 'nowrap';
              badgeEl.style.pointerEvents = 'none';
              badgeEl.style.boxShadow = '0 3px 10px rgba(0, 0, 0, 0.72), 0 0 10px rgba(250, 204, 21, 0.45)';
              badgeEl.style.transition = 'opacity 0.2s ease';
              badgeEl.textContent = `🛡️×${wantWallDur}`;

              const badgeObj = new CSS2DObject(badgeEl);
              badgeObj.position.set(0, 0.94 * s, 0);
              badgeObj.renderOrder = 20;
              wg.add(badgeObj);

              rec.wallBadgeEl = badgeEl;
              rec.wallWorldPos = new THREE.Vector3(pose.x, pose.y + 0.12 + 0.94 * s, pose.z);
            } else {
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
              wall.position.y = 0.28 * s;
              wall.castShadow = true;
              wg.add(wall);

              if (tile.type === 'maze_slot') {
                const plinth = new THREE.Mesh(
                  new THREE.BoxGeometry(0.3 * s, 0.1 * s, 0.9 * s),
                  spire.brassMat,
                );
                plinth.position.y = 0.05 * s;
                wg.add(plinth);
              }
            }

            tileEntitiesGroup.add(wg);
            rec.wallGroup = wg;
          }
        }

        if (wantRift !== rec.hasDarkRift) {
          rec.hasDarkRift = wantRift;
          if (wantRift) {
            const rg = new THREE.Group();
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
            rg.add(rift);

            const voidCore = new THREE.Mesh(
              new THREE.CircleGeometry(0.29 * s, 20),
              new THREE.MeshBasicMaterial({ color: 0x160529 }),
            );
            voidCore.rotation.x = -Math.PI / 2;
            voidCore.position.set(pose.x, pose.y + 0.145, pose.z);
            rg.add(voidCore);

            tileEntitiesGroup.add(rg);
            rec.riftGroup = rg;
          } else if (rec.riftGroup) {
            disposeObject3D(rec.riftGroup, trackedTexSet);
            tileEntitiesGroup.remove(rec.riftGroup);
            rec.riftGroup = null;
          }
        }

        if (Boolean(wantGhost) !== Boolean(rec.ghostPrankBy)) {
          rec.ghostPrankBy = wantGhost;
          if (wantGhost) {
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
            tileEntitiesGroup.add(wisp);
            rec.wispMesh = wisp;
          } else if (rec.wispMesh) {
            disposeObject3D(rec.wispMesh, trackedTexSet);
            tileEntitiesGroup.remove(rec.wispMesh);
            rec.wispMesh = null;
          }
        } else {
          rec.ghostPrankBy = wantGhost;
        }

        const hasValidOwner = Boolean(wantOwner && wantOwnerColor);
        if (hasValidOwner !== Boolean(rec.flagGroup)) {
          if (hasValidOwner && wantOwnerColor) {
            const flagG = new THREE.Group();
            flagG.position.set(pose.x, pose.y + 0.12, pose.z);
            flagG.rotation.y = pose.angle;
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.54, 8), spire.brassMat);
            pole.position.set(0.38 * s, 0.27, -0.34 * s);
            flagG.add(pole);
            const pennantMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(wantOwnerColor) });
            const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.03), pennantMat);
            pennant.position.set(0.5 * s, 0.46, -0.34 * s);
            flagG.add(pennant);
            tileEntitiesGroup.add(flagG);
            rec.flagGroup = flagG;
            rec.pennantMat = pennantMat;
            rec.ownerPlayerId = wantOwner;
            rec.ownerColorHex = wantOwnerColor;
          } else if (rec.flagGroup) {
            disposeObject3D(rec.flagGroup, trackedTexSet, sharedMatSet);
            tileEntitiesGroup.remove(rec.flagGroup);
            rec.flagGroup = null;
            rec.pennantMat = null;
            rec.ownerPlayerId = null;
            rec.ownerColorHex = null;
          }
        } else if (hasValidOwner && wantOwnerColor && rec.ownerColorHex !== wantOwnerColor && rec.pennantMat) {
          rec.pennantMat.color.set(wantOwnerColor);
          rec.ownerPlayerId = wantOwner;
          rec.ownerColorHex = wantOwnerColor;
        }
      }

      // 3c. Incremental diff for 3D player pawns (keyed by playerId) + crowded tile cluster pills
      const styleMap = buildPawnStyleMap(curView.players);
      const myPlayerId = curView.me?.playerId ?? null;
      const activeId = operatingPlayerIdRef.current ?? curView.activePlayerId;

      const aliveIds = new Set<string>();
      const byTile = new Map<number, PlayerPublicView[]>();
      for (const p of curView.players) {
        if (!p.isAlive) continue;
        aliveIds.add(p.id);
        const list = byTile.get(p.position) ?? [];
        list.push(p);
        byTile.set(p.position, list);
      }

      // Dispose only pawns that are dead or removed from match
      for (const [pid, rec] of pawnRecords.entries()) {
        if (!aliveIds.has(pid)) {
          disposeObject3D(rec.root, trackedTexSet);
          pawnsGroup.remove(rec.root);
          pawnRecords.delete(pid);
          pawnAnimMapRef.current.delete(pid);
        }
      }

      pawnMeshesRef.current.clear();
      pawnLabelsRef.current = [];
      allOpponentMetaRef.current.clear();
      activeHaloRef.current = null;
      activeOuterHaloRef.current = null;
      activeBeaconRef.current = null;
      meRingRef.current = null;
      meBeaconRef.current = null;
      propellerRefs.current = [];

      const crowdedClusterTiles = new Set<number>();

      for (const [tileIdx, rawGroup] of byTile.entries()) {
        const pose = tileWorldPose(tileIdx);
        const isSummit = tileIdx >= SUMMIT_TILE_INDEX;
        const outwardSlotAngle = isSummit ? Math.PI / 2 : Math.PI / 2 - pose.angle;
        const group = [...rawGroup].sort((a, b) => {
          const aRank = a.id === myPlayerId ? 2 : a.id === activeId ? 1 : 0;
          const bRank = b.id === myPlayerId ? 2 : b.id === activeId ? 1 : 0;
          return bRank - aRank;
        });
        const slots = computeTileSlots3D(group.length, outwardSlotAngle);
        const slotScale = isSummit ? 1.55 : pose.scale * 0.96;
        const isCrowded = group.length >= 2;
        const isClustered = group.length >= 4;
        const tileHasMe = Boolean(myPlayerId && group.some((p) => p.id === myPlayerId));
        const tileHasDistinctActive = Boolean(
          activeId && activeId !== myPlayerId && group.some((p) => p.id === activeId),
        );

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

          const isMe = player.id === myPlayerId;
          const isActive = activeId === player.id;
          const styleDef = styleMap.get(player.id)!;

          let rec = pawnRecords.get(player.id);
          if (
            rec &&
            (rec.styleId !== styleDef.id || rec.colorHex !== player.colorHex || rec.isMe !== isMe)
          ) {
            disposeObject3D(rec.root, trackedTexSet);
            pawnsGroup.remove(rec.root);
            pawnRecords.delete(player.id);
            rec = undefined;
          }
          if (!rec) {
            rec = createPawnRecord(player, styleDef.id, isMe, isActive);
            rec.root.position.copy(targetVec);
            pawnRecords.set(player.id, rec);
          }

          // Update hit mesh userData reference only when player object changed
          if (rec.lastPlayerRef !== player) {
            rec.lastPlayerRef = player;
            for (const m of rec.hitMeshes) {
              m.userData.pickPlayer = player;
            }
          }

          const baseScale = isSummit ? 1.52 : clamp(pose.scale * 1.48, 1.28, 1.5);
          const pawnScale = slot.crowdScale * baseScale * (isMe ? 1.16 : isActive ? 1.08 : 1.0);
          const targetRotY = isSummit ? 0 : pose.angle;
          const scaleChanged = Math.abs(rec.lastScale - pawnScale) > 0.002;
          if (scaleChanged) {
            rec.modelGroup.scale.setScalar(pawnScale);
            rec.lastScale = pawnScale;
          }
          if (Math.abs(rec.lastRotY - targetRotY) > 0.002 || Number.isNaN(rec.lastRotY)) {
            rec.modelGroup.rotation.y = targetRotY;
            rec.lastRotY = targetRotY;
          }
          if (rec.propeller) propellerRefs.current.push(rec.propeller);

          const scaledTopY = rec.topY * pawnScale;

          // Lazy/reusable Shield bubble
          if (player.hasShield) {
            if (!rec.shieldMesh) {
              rec.shieldMesh = new THREE.Mesh(
                new THREE.SphereGeometry(0.4, 18, 14),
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
              rec.root.add(rec.shieldMesh);
            }
            rec.shieldMesh.visible = true;
            rec.shieldMesh.scale.setScalar(pawnScale);
            rec.shieldMesh.position.y = 0.46 * pawnScale;
          } else if (rec.shieldMesh) {
            rec.shieldMesh.visible = false;
          }
          rec.lastHasShield = player.hasShield;

          // Reusable Me Rig (smooth cyan <-> gold theme switch, zero rebuild!)
          if (rec.meRig) {
            const mr = rec.meRig;
            mr.disc.scale.setScalar(pawnScale);
            mr.ring.scale.setScalar(pawnScale);
            mr.beam.scale.set(pawnScale, 1, pawnScale);
            const beaconBaseY = scaledTopY + 0.34;
            mr.beaconGroup.position.y = beaconBaseY;
            if (mr.isActiveTheme !== isActive) {
              mr.isActiveTheme = isActive;
              const beaconNum = isActive ? 0xfde047 : 0x22d3ee;
              mr.discMat.color.setHex(beaconNum);
              mr.ringMat.color.setHex(isActive ? 0xfef9c3 : 0xe0f2fe);
              mr.ringMat.emissive.setHex(beaconNum);
              mr.beamMat.map = isActive ? goldBeamTex : cyanBeamTex;
              mr.beamMat.opacity = isActive ? 0.3 : 0.22;
              mr.beamMat.needsUpdate = true;
              mr.beaconMat.color.setHex(isActive ? 0xfef08a : 0xa5f3fc);
              mr.beaconMat.emissive.setHex(beaconNum);
            }
            meRingRef.current = mr.ring;
            meBeaconRef.current = { obj: mr.beaconGroup, baseY: beaconBaseY };
          }

          // Lazy/reusable Active Turn Rig
          if (isActive) {
            if (!rec.activeRig) {
              rec.activeRig = createActiveRig();
              rec.root.add(rec.activeRig.group);
            }
            const ar = rec.activeRig;
            ar.group.visible = true;
            const haloScale = pawnScale * (isMe ? 1.09 : 0.94);
            ar.halo.scale.set(haloScale, haloScale, 1);
            ar.outerHalo.scale.set(haloScale, haloScale, 1);
            ar.nonMeGroup.visible = !isMe;
            activeHaloRef.current = ar.halo;
            activeOuterHaloRef.current = ar.outerHalo;
            if (!isMe) {
              ar.nonMeGroup.scale.set(pawnScale, 1, pawnScale);
              const beaconBaseY = scaledTopY + 0.34;
              ar.beaconGroup.position.y = beaconBaseY;
              activeBeaconRef.current = { obj: ar.beaconGroup, baseY: beaconBaseY };
            }
          } else if (rec.activeRig) {
            rec.activeRig.group.visible = false;
          }

          if (rec.lockRing && scaleChanged) {
            rec.lockRing.scale.set(pawnScale, pawnScale, 1);
          }

          // Always use real player nickname (3-4 chars + ellipsis when crowded; NEVER model label!)
          const canBePicked = callbacksRef.current.canPickPlayer && !isMe && player.isAlive;
          const displayName = isMe
            ? shortPawnName(player.name, isCrowded ? 3 : 4)
            : shortPawnName(player.name, isCrowded ? (canBePicked || isActive ? 4 : 3) : 5);
          if (rec.lastLabelText !== displayName) {
            rec.nameSpanEl.textContent = displayName;
            rec.lastLabelText = displayName;
          }

          if (rec.lastIsActive !== isActive || rec.lastIsCrowded !== isCrowded) {
            rec.lastIsActive = isActive;
            rec.lastIsCrowded = isCrowded;
            const classes = ['pawn-label-3d'];
            if (isMe) {
              classes.push('pawn-label-me');
              if (isActive) classes.push('pawn-label-me-active');
            } else if (isActive) {
              classes.push('pawn-label-active');
            } else if (isCrowded) {
              classes.push('pawn-label-compact');
            }
            if (canBePicked) classes.push('pawn-label-pickable');
            rec.labelInner.className = classes.join(' ');
            rec.activeTagEl.style.display = isActive && !canBePicked ? '' : 'none';
          }

          // Crowded tile label de-cluttering:
          // - 2-3 pawns: radial pixel fan offsets so labels never collide
          // - 4+ pawns: keep Me & Active (or drag-hovered target) cleanly fanned; fold bystanders into cluster pill
          const hiddenByCluster = isClustered && !isMe && !isActive;
          if (rec.lastHiddenByCluster !== hiddenByCluster) {
            rec.lastHiddenByCluster = hiddenByCluster;
            rec.labelInner.style.display = hiddenByCluster ? 'none' : '';
          }

          const { fx, fy } = computeLabelFanOffset3D(
            group.length,
            idx,
            isMe,
            isActive,
            tileHasMe,
            tileHasDistinctActive,
          );
          if (rec.lastFanX !== fx || rec.lastFanY !== fy) {
            rec.lastFanX = fx;
            rec.lastFanY = fy;
            rec.labelInner.style.transform =
              fx !== 0 || fy !== 0 ? `translate(${fx}px, ${fy}px)` : '';
          }

          const labelY = isMe
            ? scaledTopY + 0.68
            : isActive
              ? Math.max(scaledTopY + 0.68, scaledTopY + (isCrowded ? 0.16 + slot.labelLift * 0.72 : 0.22))
              : scaledTopY + (isCrowded ? 0.16 + slot.labelLift * 0.72 : 0.22);
          if (Math.abs(rec.lastLabelY - labelY) > 0.005 || Number.isNaN(rec.lastLabelY)) {
            rec.labelObj.position.set(0, labelY, 0);
            rec.lastLabelY = labelY;
          }
          rec.labelObj.renderOrder = isMe ? 30 : isActive ? 24 : canBePicked ? 18 : 5;

          pawnLabelsRef.current.push({
            el: rec.labelInner,
            isMe,
            isActive,
            pawnGroup: rec.root,
          });
          if (!isMe && rec.lockRing) {
            allOpponentMetaRef.current.set(player.id, {
              player,
              pawnGroup: rec.root,
              ring: rec.lockRing,
              labelEl: rec.labelInner,
              activeTagEl: rec.activeTagEl,
              hitMeshes: rec.hitMeshes,
              midY: scaledTopY * 0.62,
            });
          }

          pawnMeshesRef.current.set(player.id, rec.root);
        });

        // Crowded tile (>= 4 pawns) merged expandable cluster pill
        if (isClustered) {
          crowdedClusterTiles.add(tileIdx);
          let cRec = clusterRecords.get(tileIdx);
          if (!cRec) {
            cRec = createClusterRecord(tileIdx, pose);
            clusterRecords.set(tileIdx, cRec);
          }
          cRec.members = group;
          const sig = group
            .map((p) => `${p.id}:${p.name}:${p.colorHex}:${p.id === myPlayerId ? 1 : 0}:${p.id === activeId ? 1 : 0}`)
            .join('|');
          if (cRec.signature !== sig) {
            cRec.signature = sig;
            cRec.popoverEl.innerHTML = '';

            const header = document.createElement('div');
            header.style.fontSize = '9.5px';
            header.style.fontWeight = '900';
            header.style.color = '#d8b47c';
            header.style.paddingBottom = '3px';
            header.style.marginBottom = '1px';
            header.style.borderBottom = '1px solid rgba(216,180,124,0.28)';
            header.textContent = `第 ${tileIdx + 1} 格 · 共 ${group.length} 人`;
            cRec.popoverEl.appendChild(header);

            for (const member of group) {
              const rowBtn = document.createElement('button');
              rowBtn.type = 'button';
              rowBtn.dataset.pid = member.id;
              rowBtn.style.display = 'flex';
              rowBtn.style.alignItems = 'center';
              rowBtn.style.gap = '5px';
              rowBtn.style.width = '100%';
              rowBtn.style.padding = '3px 6px';
              rowBtn.style.borderRadius = '6px';
              rowBtn.style.border = '1px solid rgba(148,163,184,0.2)';
              rowBtn.style.color = '#f8fafc';
              rowBtn.style.fontSize = '10.5px';
              rowBtn.style.fontWeight = '800';
              rowBtn.style.textAlign = 'left';

              const dot = document.createElement('span');
              dot.className = 'pawn-dot';
              dot.style.backgroundColor = member.colorHex;
              rowBtn.appendChild(dot);

              const nameEl = document.createElement('span');
              nameEl.style.flex = '1';
              nameEl.style.overflow = 'hidden';
              nameEl.style.textOverflow = 'ellipsis';
              nameEl.style.whiteSpace = 'nowrap';
              nameEl.textContent = shortPawnName(member.name, 5);
              rowBtn.appendChild(nameEl);

              if (member.id === myPlayerId) {
                const tag = document.createElement('span');
                tag.className = 'pawn-me-tag';
                tag.textContent = '我';
                rowBtn.appendChild(tag);
              } else if (member.id === activeId) {
                const tag = document.createElement('span');
                tag.className = 'pawn-active-tag';
                tag.textContent = '行动';
                rowBtn.appendChild(tag);
              }

              rowBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (callbacksRef.current.canPickPlayer && member.id !== myPlayerId && member.isAlive) {
                  callbacksRef.current.onPickPlayer?.(member);
                  expandedClusterTile = null;
                  hoveredClusterTile = null;
                  refreshClusterPopovers();
                }
              });

              cRec.popoverEl.appendChild(rowBtn);
            }
          }
        }
      }

      // Remove cluster pills for tiles that are no longer crowded
      for (const [tileIdx, cRec] of clusterRecords.entries()) {
        if (!crowdedClusterTiles.has(tileIdx)) {
          disposeObject3D(cRec.obj, trackedTexSet);
          clustersGroup.remove(cRec.obj);
          clusterRecords.delete(tileIdx);
          if (expandedClusterTile === tileIdx) expandedClusterTile = null;
          if (hoveredClusterTile === tileIdx) hoveredClusterTile = null;
        }
      }

      syncPickableState();
    };

    syncDynamicRef.current = syncDynamicEntities;
    syncDynamicEntities();

    // 4. Depth-Occluded Pointer Raycasting (supports InstancedMesh instanceId + individual tiles!)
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
      const hit = hits[0];
      const instTiles = hit.object.userData.instanceTiles as BoardTile[] | undefined;
      if (instTiles && hit.instanceId !== undefined) {
        return instTiles[hit.instanceId] ?? null;
      }
      return (hit.object.userData.tile as BoardTile | undefined) ?? null;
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
      } else {
        if (expandedClusterTile !== null || hoveredClusterTile !== null) {
          expandedClusterTile = null;
          hoveredClusterTile = null;
          refreshClusterPopovers();
        }
        callbacksRef.current.onClearSelection?.();
      }
    };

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
        controls.target.lerp(new THREE.Vector3(0, DEFAULT_OVERVIEW_TARGET_Y, 0), 0.14);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('wheel', handleWheel, { passive: true });

    // Synchronous render helper (used after ResizeObserver setSize & on initial mount to eliminate black flash!)
    let contextLost = false;
    const renderFrameNow = () => {
      if (contextLost) return;
      if (composer) composer.render();
      else renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };

    // 5. Zero-Black-Flash ResizeObserver (calls setSize ONLY on real dimension change + synchronous render!)
    const ro = new ResizeObserver(() => {
      const rawW = container.clientWidth;
      const rawH = container.clientHeight;
      if (rawW <= 0 || rawH <= 0) return;
      const w = Math.max(200, Math.round(rawW));
      const h = Math.max(200, Math.round(rawH));
      const nextDpr = Math.min(window.devicePixelRatio || 1, 1.75);
      if (w === curWidth && h === curHeight && nextDpr === curDpr) return;

      curWidth = w;
      curHeight = h;
      curDpr = nextDpr;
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
      renderFrameNow();
    });
    ro.observe(container);

    // 6. Main Animation Loop with visibility + paused rAF gating + WebGL context loss/recovery
    let rafId = 0;
    let isDestroyed = false;
    let lastPerfMs = performance.now();
    let nightFactor = initNight;
    const tmpVec = new THREE.Vector3();
    const targetSeasonFog = new THREE.Color(initSeason.fogHex);
    const targetSeasonHemiSky = new THREE.Color(initSeason.hemiSkyHex);
    const targetSeasonHemiGround = new THREE.Color(initSeason.hemiGroundHex);
    const targetSeasonSun = new THREE.Color(initSeason.sunHex);
    const targetSeasonRim = new THREE.Color(initSeason.rimHex);
    let curSeasonFogDensity = initSeason.fogDensity;
    let curSeasonSunInt = initSeason.sunIntensity;

    const shouldRunLoop = () => !isDestroyed && !contextLost && !document.hidden && !pausedRef.current;

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const animate = (perfMs: number) => {
      if (!shouldRunLoop()) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (perfMs - lastPerfMs) * 0.001));
      lastPerfMs = perfMs;
      const nowMs = Date.now();
      const t = perfMs * 0.001;
      const curView = viewRef.current;

      // Smooth spherical camera glide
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
        controls.target.y = clamp(controls.target.y, 0.7, SUMMIT_DAIS_Y + 1.8);
        const targetHoriz = Math.hypot(controls.target.x, controls.target.z);
        if (targetHoriz > 8.5) {
          const s = 8.5 / targetHoriz;
          controls.target.x *= s;
          controls.target.z *= s;
        }
      }

      // Smooth Season + Epic Day / Blackout Night lighting & atmosphere interpolation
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
      fog.density = curSeasonFogDensity + nightFactor * 0.0056;
      hemiLight.color.lerpColors(hemiDaySky, hemiNightSky, nightFactor);
      hemiLight.groundColor.lerpColors(hemiDayGround, hemiNightGround, nightFactor);
      hemiLight.intensity =
        DAY_HEMI_INTENSITY - nightFactor * (DAY_HEMI_INTENSITY - NIGHT_HEMI_INTENSITY);
      sunLight.color.lerpColors(sunDayCol, sunNightCol, nightFactor);
      sunLight.intensity = curSeasonSunInt * (1 - nightFactor * 0.84);
      rimLight.intensity =
        DAY_RIM_INTENSITY - nightFactor * (DAY_RIM_INTENSITY - NIGHT_RIM_INTENSITY);
      upBounce.intensity =
        DAY_UP_BOUNCE_INTENSITY - nightFactor * (DAY_UP_BOUNCE_INTENSITY - NIGHT_UP_BOUNCE_INTENSITY);
      renderer.toneMappingExposure =
        DAY_TONE_EXPOSURE - nightFactor * (DAY_TONE_EXPOSURE - NIGHT_TONE_EXPOSURE);
      scene.environmentIntensity =
        DAY_ENV_INTENSITY - nightFactor * (DAY_ENV_INTENSITY - NIGHT_ENV_INTENSITY);
      summitLight.intensity = 5.4 + nightFactor * 2.6 + Math.sin(t * 2.8) * 0.55;

      const isNight = curView.timeOfDay === 'NIGHT';
      focusSpot.intensity += ((isNight ? 7.2 : 0) - focusSpot.intensity) * Math.min(1, dt * 4);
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

      const camX = camera.position.x;
      const camZ = camera.position.z;
      const camRad = Math.hypot(camX, camZ);
      const camOffY = camera.position.y - controls.target.y;
      const camPhi = Math.atan2(camRad, camOffY);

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

      // Lightweight back-side occlusion dimming for CSS2D pawn nameplates, cluster pills & D20 badge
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
      for (const cRec of clusterRecords.values()) {
        const p = cRec.worldPos;
        cRec.pillBtn.classList.toggle('pawn-label-occluded', isPointBehindSpire(p.x, p.y, p.z, 0.3));
      }
      for (const tRec of tileEntityMap.values()) {
        if (tRec.wallBadgeEl && tRec.wallWorldPos) {
          const wp = tRec.wallWorldPos;
          tRec.wallBadgeEl.classList.toggle('pawn-label-occluded', isPointBehindSpire(wp.x, wp.y, wp.z, 0.25));
        }
      }
      const dp = spire.diceMesh.position;
      spire.diceNumEl.classList.toggle(
        'pawn-label-occluded',
        isPointBehindSpire(dp.x, dp.y, dp.z, 0.35),
      );

      if (activeHaloRef.current) {
        const s = 1 + Math.sin(t * 5) * 0.13;
        const rec = activeHaloRef.current.parent?.parent ? pawnRecords.get(operatingPlayerIdRef.current ?? curView.activePlayerId ?? '') : undefined;
        const baseS = rec && rec.lastScale > 0 ? rec.lastScale * (rec.isMe ? 1.09 : 0.94) : 1;
        activeHaloRef.current.scale.set(baseS * s, baseS * s, 1);
      }
      if (activeOuterHaloRef.current) {
        const wave = (t * 0.9) % 1;
        const os = 0.92 + wave * 0.42;
        const rec = pawnRecords.get(operatingPlayerIdRef.current ?? curView.activePlayerId ?? '');
        const baseS = rec && rec.lastScale > 0 ? rec.lastScale * (rec.isMe ? 1.09 : 0.94) : 1;
        activeOuterHaloRef.current.scale.set(baseS * os, baseS * os, 1);
        (activeOuterHaloRef.current.material as THREE.MeshBasicMaterial).opacity = (1 - wave) * 0.72;
      }
      if (activeBeaconRef.current) {
        activeBeaconRef.current.obj.position.y =
          activeBeaconRef.current.baseY + Math.sin(t * 5.0) * 0.095;
        activeBeaconRef.current.obj.rotation.y = t * 2.5;
      }
      if (meRingRef.current) {
        const s = 1 + Math.sin(t * 3.4) * 0.1;
        const rec = curView.me?.playerId ? pawnRecords.get(curView.me.playerId) : undefined;
        const baseS = rec && rec.lastScale > 0 ? rec.lastScale : 1;
        meRingRef.current.scale.set(baseS * s, baseS * s, 1);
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

      // Pulse pickable lock rings & highlight hovered target (including temporarily surfacing hovered bystander label!)
      const hoveredId = hoveredTargetIdRef.current;
      for (const [pid, meta] of pickableMetaRef.current.entries()) {
        const isHovered = pid === hoveredId;
        const rec = pawnRecords.get(pid);
        const baseS = rec && rec.lastScale > 0 ? rec.lastScale : 1;
        const mat = meta.ring.material as THREE.MeshStandardMaterial;
        if (isHovered) {
          const hs = baseS * (1.48 + Math.sin(t * 11) * 0.16);
          meta.ring.scale.set(hs, hs, 1);
          mat.color.setHex(0xfde047);
          mat.emissive.setHex(0xfacc15);
          mat.emissiveIntensity = 3.0;
          if (rec?.lastHiddenByCluster) {
            meta.labelEl.style.display = '';
          }
        } else {
          const ps = baseS * (1.04 + Math.sin(t * 6.2) * 0.12);
          meta.ring.scale.set(ps, ps, 1);
          mat.color.setHex(0xf43f5e);
          mat.emissive.setHex(0xf43f5e);
          mat.emissiveIntensity = 2.0;
          if (rec?.lastHiddenByCluster) {
            meta.labelEl.style.display = 'none';
          }
        }
        meta.labelEl.classList.toggle('pawn-label-locked', isHovered);
      }

      fxController.update(perfMs, dt);
      renderFrameNow();
    };

    const startLoop = () => {
      if (rafId || !shouldRunLoop()) return;
      lastPerfMs = performance.now();
      rafId = requestAnimationFrame(animate);
    };

    const syncLoopState = () => {
      if (shouldRunLoop()) {
        renderFrameNow();
        startLoop();
      } else {
        stopLoop();
      }
    };
    syncLoopStateRef.current = syncLoopState;

    const handleVisibilityChange = () => {
      syncLoopState();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // WebGL Context Loss & Restore Recovery (prevents permanent black screen & localStorage pollution)
    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      contextLost = true;
      stopLoop();
    };
    const handleContextRestored = () => {
      contextLost = false;
      rebuildEnvironmentMap();
      renderer.setPixelRatio(curDpr);
      renderer.setSize(curWidth, curHeight);
      if (composer) {
        composer.setPixelRatio(curDpr);
        composer.setSize(curWidth, curHeight);
      }
      renderFrameNow();
      syncLoopState();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Render immediate first frame with accurate season/daylight before entering rAF loop
    renderFrameNow();
    startLoop();

    return () => {
      isDestroyed = true;
      stopLoop();
      ro.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored, false);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('wheel', handleWheel);
      controls.dispose();
      fxController.dispose();
      disposeObject3D(scene, trackedTexSet);
      for (const tex of trackedTexSet) tex.dispose();
      envRT?.dispose();
      scene.environment = null;
      composer?.dispose();
      renderTarget?.dispose();
      renderer.dispose();
      reachableRingMap.clear();
      tileEntityMap.clear();
      pawnRecords.clear();
      clusterRecords.clear();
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
      syncLoopStateRef.current = null;
      syncClusterPointerEventsRef.current = null;
    };
  }, []);

  // Pause/resume 60fps rAF loop cleanly when full-screen modal covers the board
  useEffect(() => {
    pausedRef.current = paused;
    syncLoopStateRef.current?.();
  }, [paused]);

  // Disable OrbitControls & freeze any camera tween while dragging a card; flush any deferred snapshot diff once drag finishes
  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = !isDraggingCard;
    }
    syncClusterPointerEventsRef.current?.();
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

  // Incremental diff sync whenever game state or active operator changes (deferred if player is mid-drag)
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
