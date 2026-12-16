import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import {
  BOARD_TILES,
  type BoardTile,
  type ClientGameView,
  type PlayerPublicView,
} from '@cataclysm/shared';
import { TABLE_THEMES, TILE_ICONS, tileGridCoord, type TableTheme } from './themes';

interface ThreeLegoBoardProps {
  view: ClientGameView;
  theme: TableTheme;
  canPickPlayer: boolean;
  onPickPlayer?: (p: PlayerPublicView) => void;
  onHoverTile: (t: BoardTile | null) => void;
  onPinTile: (t: BoardTile) => void;
  onFallback25D: () => void;
  resetSignal: number;
}

interface PawnAnim3D {
  tileIndex: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  startMs: number;
  durationMs: number;
}

const TILE_SPACING = 1.18;
const DEFAULT_CAM_POS = new THREE.Vector3(8.5, 11.4, 8.5);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.85, 0);

function tileWorldCenter(index: number): { x: number; y: number; z: number } {
  const { gx, gz, height } = tileGridCoord(index);
  return {
    x: (gx - 3) * TILE_SPACING,
    y: height,
    z: (gz - 3) * TILE_SPACING,
  };
}

function createWoodTexture(baseHex: string, grainHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = grainHex;
    for (let i = 0; i < 64; i++) {
      ctx.globalAlpha = 0.08 + (i % 5) * 0.025;
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      const y = i * 8;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + ((i % 2 === 0 ? 1 : -1) * 9), 340, y + ((i % 3) - 1) * 8, 512, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof CSS2DObject && obj.element.parentNode) {
      obj.element.parentNode.removeChild(obj.element);
    }
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
        m.dispose();
      }
    }
  });
}

export function ThreeLegoBoard({
  view,
  theme,
  canPickPlayer,
  onPickPlayer,
  onHoverTile,
  onPinTile,
  onFallback25D,
  resetSignal,
}: ThreeLegoBoardProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<ClientGameView>(view);
  viewRef.current = view;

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
  const dynamicGroupRef = useRef<THREE.Group | null>(null);
  const pawnMeshesRef = useRef<Map<string, THREE.Group>>(new Map());
  const pawnAnimMapRef = useRef<Map<string, PawnAnim3D>>(new Map());
  const activeHaloRef = useRef<THREE.Mesh | null>(null);
  const pickableObjectsRef = useRef<THREE.Object3D[]>([]);
  const tileHitMeshesRef = useRef<THREE.Mesh[]>([]);
  const diceStateRef = useRef<{ lastTs: number; spinUntil: number }>({ lastTs: 0, spinUntil: 0 });
  const syncDynamicRef = useRef<(() => void) | null>(null);

  // Camera smooth reset when user clicks "复位视角"
  useEffect(() => {
    if (resetSignal <= 0) return;
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (cam && ctrl) {
      cam.position.copy(DEFAULT_CAM_POS);
      ctrl.target.copy(DEFAULT_CAM_TARGET);
      ctrl.update();
    }
  }, [resetSignal]);

  // Main WebGL scene setup (rebuilt cleanly when theme changes)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      callbacksRef.current.onFallback25D();
      return;
    }

    const palette = TABLE_THEMES[theme];
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(260, container.clientHeight);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(width, height);
    labelRenderer.domElement.style.position = 'absolute';
    labelRenderer.domElement.style.inset = '0';
    labelRenderer.domElement.style.pointerEvents = 'none';
    labelRenderer.domElement.style.overflow = 'hidden';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    container.appendChild(labelRenderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.copy(DEFAULT_CAM_POS);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_CAM_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 10;
    controls.maxDistance = 19.5;
    controls.minPolarAngle = 0.45;
    controls.maxPolarAngle = 1.08;
    controls.update();
    controlsRef.current = controls;

    // 1. Lights (smoothly animated between Day & Night!)
    const hemiLight = new THREE.HemisphereLight(0xfff4dc, 0x261822, 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff0d4, 1.85);
    sunLight.position.set(9, 16, 7);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 36;
    const shadowBound = 7.8;
    sunLight.shadow.camera.left = -shadowBound;
    sunLight.shadow.camera.right = shadowBound;
    sunLight.shadow.camera.top = shadowBound;
    sunLight.shadow.camera.bottom = -shadowBound;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(
      theme === 'aurora' ? 0x7dd3fc : theme === 'jade' ? 0xa7f3d0 : 0xffb366,
      0.55,
    );
    rimLight.position.set(-8, 8, -9);
    scene.add(rimLight);

    const centerGlowColor = theme === 'aurora' ? 0x38bdf8 : theme === 'jade' ? 0xfbbf24 : 0xff5a1f;
    const centerLight = new THREE.PointLight(centerGlowColor, 2.2, 11, 1.5);
    centerLight.position.set(0, 3.3, 0);
    scene.add(centerLight);

    const focusSpot = new THREE.SpotLight(0xffe7a8, 0, 22, Math.PI / 6.5, 0.5, 1.2);
    focusSpot.position.set(0, 10, 0);
    scene.add(focusSpot);
    scene.add(focusSpot.target);

    // 2. Walnut Tabletop & Brass-Trimmed Lego Plinth
    const tableWoodColor = theme === 'aurora' ? '#131b33' : theme === 'jade' ? '#152e2b' : '#2d1a14';
    const tableGrainColor = theme === 'aurora' ? '#2c467e' : theme === 'jade' ? '#3f7663' : '#5e3523';
    const tableTex = createWoodTexture(tableWoodColor, tableGrainColor);
    const tabletop = new THREE.Mesh(
      new THREE.BoxGeometry(19, 0.36, 19),
      new THREE.MeshStandardMaterial({ map: tableTex, roughness: 0.72, metalness: 0.08 }),
    );
    tabletop.position.set(0, -0.18, 0);
    tabletop.receiveShadow = true;
    scene.add(tabletop);

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(8.85, 0.34, 8.85),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(palette.shadow),
        roughness: 0.45,
        metalness: 0.18,
      }),
    );
    plinth.position.set(0, 0.17, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const brassMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.accent),
      roughness: 0.3,
      metalness: 0.78,
    });
    const trimOffsets: Array<[number, number, number, number]> = [
      [0, 4.46, 9.0, 0.14],
      [0, -4.46, 9.0, 0.14],
      [4.46, 0, 0.14, 9.0],
      [-4.46, 0, 0.14, 9.0],
    ];
    for (const [x, z, w, d] of trimOffsets) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d), brassMat);
      bar.position.set(x, 0.28, z);
      scene.add(bar);
    }

    // 3. 42 Stepped PBR Glossy Lego Tiles + Instanced Lego Studs (168 studs in 1 draw call!)
    const tileHitMeshes: THREE.Mesh[] = [];
    const pillarMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.base),
      roughness: 0.78,
      metalness: 0.08,
    });
    const studGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.065, 14);
    const studMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.06,
      clearcoat: 0.7,
      clearcoatRoughness: 0.16,
    });
    const studInstanced = new THREE.InstancedMesh(studGeo, studMat, BOARD_TILES.length * 4);
    studInstanced.castShadow = true;
    studInstanced.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const studCorners: Array<[number, number]> = [
      [-0.36, -0.36],
      [0.36, -0.36],
      [-0.36, 0.36],
      [0.36, 0.36],
    ];

    let studIdx = 0;
    for (const tile of BOARD_TILES) {
      const { x, y, z } = tileWorldCenter(tile.index);
      const colH = Math.max(0.18, y - 0.16);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.06, colH, 1.06), pillarMat);
      pillar.position.set(x, colH / 2 + 0.12, z);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      scene.add(pillar);

      const faceHex = palette.faces[tile.type];
      const topPlate = new THREE.Mesh(
        new THREE.BoxGeometry(1.11, 0.18, 1.11),
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(faceHex),
          roughness: 0.24,
          metalness: 0.05,
          clearcoat: 0.68,
          clearcoatRoughness: 0.18,
        }),
      );
      topPlate.position.set(x, y + 0.03, z);
      topPlate.castShadow = true;
      topPlate.receiveShadow = true;
      topPlate.userData = { tile };
      scene.add(topPlate);
      tileHitMeshes.push(topPlate);

      tmpColor.set(faceHex).offsetHSL(0, 0.04, 0.05);
      for (const [ox, oz] of studCorners) {
        dummy.position.set(x + ox, y + 0.145, z + oz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        studInstanced.setMatrixAt(studIdx, dummy.matrix);
        studInstanced.setColorAt(studIdx, tmpColor);
        studIdx += 1;
      }

      // Crisp HTML CSS2D step number + micro icon on tile surface
      const el = document.createElement('div');
      el.className = 'tile-label-3d';
      el.innerHTML = `<span class="tile-label-ico">${TILE_ICONS[tile.type]}</span><span class="tile-label-num">${tile.stepNumber}</span>`;
      const labelObj = new CSS2DObject(el);
      labelObj.position.set(x, y + 0.19, z);
      scene.add(labelObj);
    }
    studInstanced.instanceMatrix.needsUpdate = true;
    if (studInstanced.instanceColor) studInstanced.instanceColor.needsUpdate = true;
    scene.add(studInstanced);
    tileHitMeshesRef.current = tileHitMeshes;

    // 4. Centerpiece 3D Mountain Sculpture on unused inner 3x3 cells (capped <= y 3.18 so zero occlusion!)
    const mountainGroup = new THREE.Group();
    const innerSculptCells: Array<[number, number, number]> = [
      [2, 2, 2.25],
      [3, 2, 2.55],
      [4, 2, 2.05],
      [2, 3, 2.35],
      [4, 3, 2.15],
      [3, 4, 1.95],
      [4, 4, 1.85],
    ];
    const rockMat = new THREE.MeshStandardMaterial({
      color: theme === 'aurora' ? 0x1e3a6e : theme === 'jade' ? 0x1d5e54 : 0x4b242c,
      roughness: 0.72,
      metalness: 0.12,
    });
    for (const [gx, gz, h] of innerSculptCells) {
      const wx = (gx - 3) * TILE_SPACING;
      const wz = (gz - 3) * TILE_SPACING;
      const block = new THREE.Mesh(new THREE.BoxGeometry(1.12, h, 1.12), rockMat);
      block.position.set(wx, h / 2 + 0.14, wz);
      block.castShadow = true;
      block.receiveShadow = true;
      mountainGroup.add(block);
    }

    let orbitingProp: THREE.Object3D | null = null;
    if (theme === 'ember') {
      // Glowing molten volcanic rim behind summit (3,3) centered at (2.7, 2.2) -> peak <= 3.18
      const volcano = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.92, 0.85, 7),
        new THREE.MeshStandardMaterial({ color: 0x3b1824, roughness: 0.8 }),
      );
      volcano.position.set(-0.35, 2.68, -0.78);
      volcano.castShadow = true;
      mountainGroup.add(volcano);

      const magma = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 0.08, 16),
        new THREE.MeshStandardMaterial({
          color: 0xff9a2e,
          emissive: 0xff4500,
          emissiveIntensity: 2.3,
          roughness: 0.2,
        }),
      );
      magma.position.set(-0.35, 3.12, -0.78);
      mountainGroup.add(magma);
      orbitingProp = magma;
    } else if (theme === 'aurora') {
      const crystalMat = new THREE.MeshPhysicalMaterial({
        color: 0x7dd3fc,
        emissive: 0x3b82f6,
        emissiveIntensity: 1.15,
        roughness: 0.12,
        metalness: 0.1,
        clearcoat: 1,
        transparent: true,
        opacity: 0.9,
      });
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.05, 6), crystalMat);
      spire.position.set(-0.32, 2.75, -0.75);
      mountainGroup.add(spire);

      const starRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.75, 0.035, 10, 32),
        new THREE.MeshStandardMaterial({
          color: 0x93edff,
          emissive: 0x38bdf8,
          emissiveIntensity: 1.4,
        }),
      );
      starRing.position.set(-0.32, 2.82, -0.75);
      starRing.rotation.x = Math.PI / 2.6;
      mountainGroup.add(starRing);
      orbitingProp = starRing;
    } else {
      // Jade miniature golden pagoda beside summit
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.42, 0.62),
        new THREE.MeshStandardMaterial({ color: 0xa9342d, roughness: 0.5 }),
      );
      body.position.set(-0.32, 2.55, -0.78);
      mountainGroup.add(body);

      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.58, 0.36, 4),
        new THREE.MeshStandardMaterial({
          color: 0x13383c,
          emissive: 0xd97706,
          emissiveIntensity: 0.35,
          roughness: 0.35,
        }),
      );
      roof.position.set(-0.32, 2.94, -0.78);
      roof.rotation.y = Math.PI / 4;
      mountainGroup.add(roof);
      orbitingProp = roof;
    }
    scene.add(mountainGroup);

    // 5. Tabletop Corner 3D Props: Red Rotating Siren, Turquoise Bacardi Bottle, Crystal D20, Gold Sycee!
    // 5a. Red Rotating Alarm Siren
    const sirenGroup = new THREE.Group();
    sirenGroup.position.set(5.15, 0.02, 2.45);
    const sirenBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.44, 0.22, 20),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 }),
    );
    sirenBase.position.y = 0.11;
    sirenGroup.add(sirenBase);

    const sirenDomeMat = new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      clearcoat: 1,
      transparent: true,
      opacity: 0.86,
    });
    const sirenDome = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.44, 20), sirenDomeMat);
    sirenDome.position.y = 0.42;
    sirenGroup.add(sirenDome);
    const sirenCap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 12), sirenDomeMat);
    sirenCap.position.y = 0.64;
    sirenGroup.add(sirenCap);

    const sirenLight = new THREE.PointLight(0xff2222, 0.4, 15, 1.3);
    sirenLight.position.set(5.15, 1.1, 2.45);
    scene.add(sirenLight);
    scene.add(sirenGroup);

    // 5b. Turquoise Bacardi Breezer Glass Bottle
    const bottleGroup = new THREE.Group();
    bottleGroup.position.set(5.25, 0.02, 1.15);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x2dd4bf,
      emissive: 0x0d9488,
      emissiveIntensity: 0.2,
      roughness: 0.08,
      clearcoat: 1,
      transparent: true,
      opacity: 0.85,
    });
    const bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.95, 18), glassMat);
    bBody.position.y = 0.475;
    bBody.castShadow = true;
    bottleGroup.add(bBody);
    const bNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.22, 0.45, 16), glassMat);
    bNeck.position.y = 1.16;
    bottleGroup.add(bNeck);
    const bLabel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.255, 0.255, 0.36, 18),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 }),
    );
    bLabel.position.y = 0.45;
    bottleGroup.add(bLabel);
    const bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.1, 14), brassMat);
    bCap.position.y = 1.42;
    bottleGroup.add(bCap);
    scene.add(bottleGroup);

    // 5c. Crystal Faceted 20-Sided D20 Die on front-right corner
    const diceMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.1,
      metalness: 0.12,
      clearcoat: 1,
      transparent: true,
      opacity: 0.88,
    });
    const diceMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 0), diceMat);
    const diceWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.47, 0)),
      new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 }),
    );
    diceMesh.add(diceWire);
    diceMesh.position.set(4.85, 0.48, 3.85);
    diceMesh.castShadow = true;
    scene.add(diceMesh);

    const diceNumEl = document.createElement('div');
    diceNumEl.className = 'dice-3d-badge';
    diceNumEl.textContent = String(viewRef.current.lastDiceRoll?.rawRoll ?? 20);
    const diceLabel = new CSS2DObject(diceNumEl);
    diceLabel.position.set(0, 0.65, 0);
    diceMesh.add(diceLabel);

    // 5d. Stacked Gold Sycee Ingots at front-left corner
    const syceeMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.22,
      metalness: 0.88,
    });
    const ingotCoords: Array<[number, number, number]> = [
      [-5.05, 0.14, 3.55],
      [-4.48, 0.14, 3.92],
      [-4.78, 0.38, 3.74],
    ];
    for (const [ix, iy, iz] of ingotCoords) {
      const boat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.18, 0.18, 12), syceeMat);
      boat.scale.set(1.35, 1, 0.78);
      boat.position.set(ix, iy, iz);
      boat.castShadow = true;
      scene.add(boat);
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), syceeMat);
      pearl.position.set(ix, iy + 0.1, iz);
      scene.add(pearl);
    }

    // 6. Dynamic Entity Layer (Pawns, Walls, Dark Rifts, Ghost Wisps, Reachable Rings, Action Beam)
    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);
    dynamicGroupRef.current = dynamicGroup;

    const rebuildDynamicEntities = () => {
      const curView = viewRef.current;
      const nowMs = Date.now();
      disposeObject3D(dynamicGroup);
      dynamicGroup.clear();
      pawnMeshesRef.current.clear();
      pickableObjectsRef.current = [];
      activeHaloRef.current = null;

      diceNumEl.textContent = String(curView.lastDiceRoll?.rawRoll ?? 20);
      if (curView.lastDiceRoll && curView.lastDiceRoll.timestamp !== diceStateRef.current.lastTs) {
        diceStateRef.current.lastTs = curView.lastDiceRoll.timestamp;
        diceStateRef.current.spinUntil = nowMs + 850;
      }

      const goalIdx = curView.config.goalTileIndex ?? 41;

      // 6a. Reachable landing tile highlight before rolling D20
      const mePriv = curView.me;
      const myPub = mePriv ? curView.players.find((p) => p.id === mePriv.playerId) : null;
      if (mePriv?.canPlayDayAction && !mePriv.dayHasActedPrimary && myPub?.isAlive && !myPub.isRooted) {
        const minS = myPub.isCursedDice ? 1 : 2;
        const maxS = myPub.isCursedDice ? 2 : 6;
        for (let s = minS; s <= maxS; s++) {
          const tIdx = Math.min(goalIdx, myPub.position + s);
          const pos = tileWorldCenter(tIdx);
          const dyn = curView.tiles[tIdx];
          const danger = Boolean(dyn?.hasDarkRift || dyn?.hasMazeWall);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.45, 0.045, 10, 28),
            new THREE.MeshStandardMaterial({
              color: danger ? 0xf43f5e : 0x38bdf8,
              emissive: danger ? 0xf43f5e : 0x38bdf8,
              emissiveIntensity: 1.4,
            }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.set(pos.x, pos.y + 0.2, pos.z);
          dynamicGroup.add(ring);
        }
      }

      // 6b. Short-lesson Finish Flag Beacon
      if (goalIdx < 41) {
        const gPos = tileWorldCenter(goalIdx);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 8), brassMat);
        pole.position.set(gPos.x + 0.35, gPos.y + 0.56, gPos.z - 0.35);
        dynamicGroup.add(pole);
        const flagEl = document.createElement('div');
        flagEl.className = 'goal-3d-badge';
        flagEl.textContent = '🏁终点';
        const flagObj = new CSS2DObject(flagEl);
        flagObj.position.set(gPos.x + 0.35, gPos.y + 1.12, gPos.z - 0.35);
        dynamicGroup.add(flagObj);
      }

      // 6c. Dynamic Tile Obstacles (Maze Wall, Dark Rift, Ghost Prank Wisp, Landlord Flag)
      for (const tile of BOARD_TILES) {
        const dyn = curView.tiles[tile.index];
        if (!dyn) continue;
        const pos = tileWorldCenter(tile.index);

        if (dyn.hasMazeWall) {
          const wall = new THREE.Mesh(
            new THREE.BoxGeometry(0.92, 0.55, 0.26),
            new THREE.MeshPhysicalMaterial({
              color: 0xf97316,
              emissive: 0xea580c,
              emissiveIntensity: 0.3,
              roughness: 0.25,
              clearcoat: 0.7,
            }),
          );
          wall.position.set(pos.x, pos.y + 0.4, pos.z);
          wall.castShadow = true;
          dynamicGroup.add(wall);
        }

        if (dyn.hasDarkRift) {
          const rift = new THREE.Mesh(
            new THREE.TorusGeometry(0.36, 0.07, 10, 24),
            new THREE.MeshStandardMaterial({
              color: 0xa855f7,
              emissive: 0xf43f5e,
              emissiveIntensity: 1.8,
            }),
          );
          rift.rotation.x = Math.PI / 2;
          rift.position.set(pos.x, pos.y + 0.2, pos.z);
          dynamicGroup.add(rift);

          const voidCore = new THREE.Mesh(
            new THREE.CircleGeometry(0.32, 20),
            new THREE.MeshBasicMaterial({ color: 0x1e0734 }),
          );
          voidCore.rotation.x = -Math.PI / 2;
          voidCore.position.set(pos.x, pos.y + 0.17, pos.z);
          dynamicGroup.add(voidCore);
        }

        if (dyn.ghostPrankBy) {
          const wisp = new THREE.Mesh(
            new THREE.SphereGeometry(0.2, 16, 14),
            new THREE.MeshStandardMaterial({
              color: 0xc084fc,
              emissive: 0x22d3ee,
              emissiveIntensity: 1.5,
              transparent: true,
              opacity: 0.85,
            }),
          );
          wisp.position.set(pos.x, pos.y + 0.45, pos.z);
          dynamicGroup.add(wisp);
        }

        if (dyn.ownerPlayerId) {
          const owner = curView.players.find((p) => p.id === dyn.ownerPlayerId);
          if (owner) {
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8), brassMat);
            pole.position.set(pos.x + 0.42, pos.y + 0.38, pos.z - 0.42);
            dynamicGroup.add(pole);
            const pennant = new THREE.Mesh(
              new THREE.BoxGeometry(0.24, 0.14, 0.03),
              new THREE.MeshStandardMaterial({ color: new THREE.Color(owner.colorHex) }),
            );
            pennant.position.set(pos.x + 0.54, pos.y + 0.58, pos.z - 0.42);
            dynamicGroup.add(pennant);
          }
        }
      }

      // 6d. 3D Sculpted Player Pawns
      const byTile = new Map<number, PlayerPublicView[]>();
      for (const p of curView.players) {
        if (!p.isAlive) continue;
        const list = byTile.get(p.position) ?? [];
        list.push(p);
        byTile.set(p.position, list);
      }

      for (const [tileIdx, group] of byTile.entries()) {
        const base = tileWorldCenter(tileIdx);
        group.forEach((player, idx) => {
          const angle = (Math.PI * 2 * idx) / Math.max(1, group.length);
          const radius = group.length === 1 ? 0 : 0.28;
          const targetVec = new THREE.Vector3(
            base.x + Math.cos(angle) * radius,
            base.y + 0.14,
            base.z + Math.sin(angle) * radius,
          );

          let anim = pawnAnimMapRef.current.get(player.id);
          if (!anim) {
            anim = {
              tileIndex: player.position,
              from: targetVec.clone(),
              to: targetVec.clone(),
              startMs: nowMs - 1000,
              durationMs: 440,
            };
            pawnAnimMapRef.current.set(player.id, anim);
          } else if (anim.tileIndex !== player.position) {
            anim = {
              tileIndex: player.position,
              from: anim.to.clone(),
              to: targetVec.clone(),
              startMs: nowMs,
              durationMs: 460,
            };
            pawnAnimMapRef.current.set(player.id, anim);
          } else {
            anim.to.copy(targetVec);
          }

          const pawnGroup = new THREE.Group();
          pawnGroup.position.copy(targetVec);

          const isActive = curView.activePlayerId === player.id;
          const canBePicked =
            callbacksRef.current.canPickPlayer &&
            player.id !== curView.me?.playerId &&
            player.isAlive;

          // Brass base
          const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.1, 18), brassMat);
          baseMesh.position.y = 0.05;
          baseMesh.castShadow = true;
          pawnGroup.add(baseMesh);

          // Glossy sculpted pawn torso + head
          const pawnMat = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(player.colorHex),
            roughness: 0.22,
            metalness: 0.12,
            clearcoat: 0.85,
          });
          const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 0.44, 18), pawnMat);
          bodyMesh.position.y = 0.31;
          bodyMesh.castShadow = true;
          pawnGroup.add(bodyMesh);

          const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 14), pawnMat);
          headMesh.position.y = 0.62;
          headMesh.castShadow = true;
          pawnGroup.add(headMesh);

          if (player.hasShield) {
            const shieldMesh = new THREE.Mesh(
              new THREE.SphereGeometry(0.39, 20, 16),
              new THREE.MeshPhysicalMaterial({
                color: 0x38bdf8,
                emissive: 0x0ea5e9,
                emissiveIntensity: 0.6,
                transparent: true,
                opacity: 0.32,
                roughness: 0.05,
              }),
            );
            shieldMesh.position.y = 0.42;
            pawnGroup.add(shieldMesh);
          }

          if (isActive) {
            const halo = new THREE.Mesh(
              new THREE.TorusGeometry(0.32, 0.035, 10, 28),
              new THREE.MeshStandardMaterial({
                color: 0xfacc15,
                emissive: 0xfef08a,
                emissiveIntensity: 1.8,
              }),
            );
            halo.rotation.x = Math.PI / 2;
            halo.position.y = 0.08;
            pawnGroup.add(halo);
            activeHaloRef.current = halo;
          }

          if (canBePicked) {
            const lockRing = new THREE.Mesh(
              new THREE.TorusGeometry(0.36, 0.045, 10, 28),
              new THREE.MeshStandardMaterial({
                color: 0xf43f5e,
                emissive: 0xf43f5e,
                emissiveIntensity: 2.2,
              }),
            );
            lockRing.rotation.x = Math.PI / 2;
            lockRing.position.y = 0.1;
            pawnGroup.add(lockRing);

            bodyMesh.userData = { pickPlayer: player };
            headMesh.userData = { pickPlayer: player };
            baseMesh.userData = { pickPlayer: player };
            pickableObjectsRef.current.push(bodyMesh, headMesh, baseMesh);
          }

          const nameEl = document.createElement('div');
          nameEl.className = `pawn-label-3d ${isActive ? 'pawn-label-active' : ''}`;
          nameEl.textContent = player.name.slice(0, 6);
          const nameObj = new CSS2DObject(nameEl);
          nameObj.position.set(0, 0.96, 0);
          pawnGroup.add(nameObj);

          dynamicGroup.add(pawnGroup);
          pawnMeshesRef.current.set(player.id, pawnGroup);
        });
      }

      // 6e. 3D Parabolic Action Beam between attacker & target
      if (curView.lastActionBeam && nowMs - curView.lastActionBeam.timestamp < 1850) {
        const beam = curView.lastActionBeam;
        const fromP = curView.players.find((p) => p.id === beam.fromPlayerId);
        const toP = curView.players.find((p) => p.id === beam.toPlayerId);
        if (fromP && toP) {
          const p1 = tileWorldCenter(fromP.position);
          const p2 = tileWorldCenter(toP.position);
          const start = new THREE.Vector3(p1.x, p1.y + 0.65, p1.z);
          const end = new THREE.Vector3(p2.x, p2.y + 0.65, p2.z);
          const mid = start.clone().lerp(end, 0.5);
          mid.y = Math.max(start.y, end.y) + 1.85;
          const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
          const tube = new THREE.Mesh(
            new THREE.TubeGeometry(curve, 24, 0.055, 8, false),
            new THREE.MeshStandardMaterial({
              color: new THREE.Color(beam.colorHex),
              emissive: new THREE.Color(beam.colorHex),
              emissiveIntensity: 1.9,
              transparent: true,
              opacity: 0.92,
            }),
          );
          dynamicGroup.add(tube);

          const beamEl = document.createElement('div');
          beamEl.className = 'beam-label-3d';
          beamEl.textContent = `⚡ ${beam.label}`;
          const beamObj = new CSS2DObject(beamEl);
          beamObj.position.copy(mid);
          dynamicGroup.add(beamObj);
        }
      }
    };

    syncDynamicRef.current = rebuildDynamicEntities;
    rebuildDynamicEntities();

    // 7. Pointer Raycasting for tile hover/click + 3D pawn target picking
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (ev.pointerType !== 'mouse') return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);

      if (callbacksRef.current.canPickPlayer && pickableObjectsRef.current.length > 0) {
        const pawnHits = raycaster.intersectObjects(pickableObjectsRef.current, false);
        if (pawnHits.length > 0) {
          renderer.domElement.style.cursor = 'pointer';
          callbacksRef.current.onHoverTile(null);
          return;
        }
      }

      const hits = raycaster.intersectObjects(tileHitMeshesRef.current, false);
      if (hits.length > 0 && hits[0].object.userData.tile) {
        renderer.domElement.style.cursor = 'pointer';
        callbacksRef.current.onHoverTile(hits[0].object.userData.tile as BoardTile);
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
      if (dist > 6) return; // User dragged to orbit camera, not a click
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);

      if (callbacksRef.current.canPickPlayer && pickableObjectsRef.current.length > 0) {
        const pawnHits = raycaster.intersectObjects(pickableObjectsRef.current, false);
        const picked = pawnHits[0]?.object.userData.pickPlayer as PlayerPublicView | undefined;
        if (picked) {
          callbacksRef.current.onPickPlayer?.(picked);
          return;
        }
      }

      const hits = raycaster.intersectObjects(tileHitMeshesRef.current, false);
      if (hits.length > 0 && hits[0].object.userData.tile) {
        callbacksRef.current.onPinTile(hits[0].object.userData.tile as BoardTile);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // 8. Responsive ResizeObserver
    const ro = new ResizeObserver(() => {
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      labelRenderer.setSize(w, h);
    });
    ro.observe(container);

    // 9. Animation Loop (60fps Pawn Hops, Crystal D20 Tumble, Siren Strobe, Day/Night Lighting)
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const nowMs = Date.now();
      const t = nowMs * 0.001;
      const curView = viewRef.current;

      controls.update();

      // Smooth Day / Night lighting interpolation
      const isNight = curView.timeOfDay === 'NIGHT';
      sunLight.intensity += ((isNight ? 0.35 : 1.85) - sunLight.intensity) * 0.06;
      hemiLight.intensity += ((isNight ? 0.32 : 0.88) - hemiLight.intensity) * 0.06;
      centerLight.intensity = (isNight ? 3.4 : 2.0) + Math.sin(t * 3.4) * 0.45;
      focusSpot.intensity += ((isNight ? 4.5 : 0) - focusSpot.intensity) * 0.08;

      if (isNight) {
        const focusId = curView.activePlayerId ?? curView.me?.playerId;
        const focusPawn = focusId ? pawnMeshesRef.current.get(focusId) : null;
        if (focusPawn) {
          focusSpot.target.position.lerp(focusPawn.position, 0.12);
          focusSpot.target.updateMatrixWorld();
        }
      }

      if (orbitingProp) {
        orbitingProp.rotation.y += 0.008;
      }

      // Red Alarm Siren Strobe when "为什么" taboo triggers
      const isAlarm = curView.alarmFlashUntilMs > nowMs;
      if (isAlarm) {
        sirenLight.intensity = 6.5 + Math.sin(t * 28) * 3.5;
        sirenLight.position.x = 5.15 + Math.cos(t * 14) * 0.6;
        sirenLight.position.z = 2.45 + Math.sin(t * 14) * 0.6;
        sirenDomeMat.emissiveIntensity = 2.8 + Math.sin(t * 28) * 1.2;
      } else {
        sirenLight.intensity += (0.45 - sirenLight.intensity) * 0.1;
        sirenDomeMat.emissiveIntensity += (0.45 - sirenDomeMat.emissiveIntensity) * 0.1;
      }

      // Crystal D20 Tumble Animation
      if (nowMs < diceStateRef.current.spinUntil) {
        const remain = (diceStateRef.current.spinUntil - nowMs) / 850;
        diceMesh.rotation.x += 0.24;
        diceMesh.rotation.y += 0.31;
        diceMesh.position.y = 0.48 + Math.abs(Math.sin(remain * Math.PI * 2.5)) * 1.15 * remain;
      } else {
        diceMesh.rotation.y += 0.005;
        diceMesh.position.y += (0.48 - diceMesh.position.y) * 0.15;
      }

      // Smooth 3D Parabolic Pawn Hops
      for (const [pid, pawnGroup] of pawnMeshesRef.current.entries()) {
        const anim = pawnAnimMapRef.current.get(pid);
        if (!anim) continue;
        const rawT = Math.min(1, Math.max(0, (nowMs - anim.startMs) / anim.durationMs));
        const easeT = 1 - Math.pow(1 - rawT, 3);
        const hop = Math.sin(rawT * Math.PI) * 0.95;
        pawnGroup.position.lerpVectors(anim.from, anim.to, easeT);
        pawnGroup.position.y += hop;
      }

      if (activeHaloRef.current) {
        const s = 1 + Math.sin(t * 5) * 0.12;
        activeHaloRef.current.scale.set(s, s, 1);
      }

      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      dynamicGroupRef.current = null;
      syncDynamicRef.current = null;
    };
  }, [theme]);

  // Re-sync dynamic 3D entities whenever game state or target-pick state changes
  useEffect(() => {
    syncDynamicRef.current?.();
  }, [view, canPickPlayer]);

  // Clear expired action beam after 1.9s
  useEffect(() => {
    if (!view.lastActionBeam) return;
    const elapsed = Date.now() - view.lastActionBeam.timestamp;
    if (elapsed >= 1900) return;
    const timer = setTimeout(() => syncDynamicRef.current?.(), Math.max(80, 1920 - elapsed));
    return () => clearTimeout(timer);
  }, [view.lastActionBeam?.id]);

  return <div ref={mountRef} className="relative h-full w-full select-none" />;
}
