import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { BOARD_TILES, SUMMIT_TILE_INDEX } from '@cataclysm/shared';
import {
  ARCHWAY_TILE_INDICES,
  BOARD_PALETTE,
  SPIRE_PEAK_Y,
  SPIRE_TIERS,
  SUMMIT_DAIS_RADIUS,
  SUMMIT_DAIS_Y,
  spireCoreRadius,
  tileWorldPose,
} from './themes';
import {
  createAutumnLeafTexture,
  createCloudPuffTexture,
  createCloudRibbonTexture,
  createGodRayTexture,
  createMagmaCrackTexture,
  createRainStreakTexture,
  createSnowflakeTexture,
  createSpindriftTexture,
  createStarSpriteTexture,
  createStoneBumpTexture,
  createSummitSealTexture,
  createTileFaceAtlasTexture,
  createWaterfallTexture,
} from './spireTextures';
import { SEASON_SPECS, type SeasonClimateSpec } from './climateSystem';

function seeded(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Smooth horizontal cloud-ribbon geometry with gentle vertical wave so it feels organic. */
function createWavyRibbonGeometry(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  waveAmp: number,
  radialSegments = 56,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, 3, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(x, z);
    const r = Math.hypot(x, z);
    const waveY = Math.sin(a * 3 + 0.5) * waveAmp + Math.cos(a * 5 - 1.2) * waveAmp * 0.45;
    const waveR = Math.sin(a * 4 + 1.1) * 0.22;
    const scaleR = r > 0.001 ? (r + waveR) / r : 1;
    pos.setXYZ(i, x * scaleR, y + waveY, z * scaleR);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Curved ribbon hugging the mountain cliff radius (for glacial waterfalls & magma fissures). */
function createCliffRibbon(
  angle: number,
  yTop: number,
  yBottom: number,
  width: number,
  outwardBoost: number,
  wiggleAmp = 0.06,
): THREE.BufferGeometry {
  const segs = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const v = i / segs; // 0 = top, 1 = bottom
    const y = yTop + (yBottom - yTop) * v;
    const localAngle = angle + Math.sin(v * Math.PI * 2.4) * wiggleAmp;
    const sinA = Math.sin(localAngle);
    const cosA = Math.cos(localAngle);
    const tx = cosA;
    const tz = -sinA;
    const r = spireCoreRadius(y) + outwardBoost + Math.sin(v * Math.PI) * 0.07;
    const halfW = width * 0.5 * (0.85 + v * 0.32);
    const cx = sinA * r;
    const cz = cosA * r;
    positions.push(cx - tx * halfW, y, cz - tz * halfW);
    positions.push(cx + tx * halfW, y, cz + tz * halfW);
    uvs.push(0, 1 - v);
    uvs.push(1, 1 - v);
    if (i < segs) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted angular faceted alpine cliff drum with vertical biome vertex-color gradient. */
function createSculptedCliffDrum(
  rTop: number,
  rBottom: number,
  height: number,
  radialSegs: number,
  heightSegs: number,
  roughnessAmp: number,
  seedOffset: number,
  darkHex: string,
  midHex: string,
  lightHex: string,
  snowCapBlend = 0,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, height, radialSegs, heightSegs, false);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cDark = new THREE.Color(darkHex);
  const cMid = new THREE.Color(midHex);
  const cLight = new THREE.Color(lightHex);
  const cSnow = new THREE.Color('#eef6ff');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const ny = (y + height / 2) / height; // 0 bottom -> 1 top
    if (r > 0.08) {
      const a = Math.atan2(x, z);
      const bin = Math.round(((a + Math.PI) / (Math.PI * 2)) * radialSegs) % radialSegs;
      const row = Math.round(ny * heightSegs);
      // Sharp inward-biased faceted ridge flutes (capped strictly <= +0.06 outward so cliff NEVER clips tiles!)
      const n1 = seeded(seedOffset + bin * 17.3 + row * 9.1) - 0.5;
      const ridgeFlute = Math.sin(bin * 2.4 + seedOffset) * 0.32 + Math.cos(bin * 4.1 - seedOffset * 0.7) * 0.18;
      const edgeFade = Math.sin(Math.min(1, Math.max(0, ny)) * Math.PI);
      const rawDisp = (n1 * 0.85 + ridgeFlute * 0.5 - 0.18) * roughnessAmp * (0.4 + 0.6 * edgeFade);
      const disp = Math.min(0.06, rawDisp);
      const targetR = Math.max(0.25, r + disp);
      const factor = targetR / r;
      pos.setXYZ(i, x * factor, y, z * factor);

      const shadeJitter = (seeded(seedOffset * 3 + bin * 5.7 + row * 19.3) - 0.5) * 0.18;
      const t = Math.max(0, Math.min(1, ny + shadeJitter));
      if (t < 0.5) tmp.lerpColors(cDark, cMid, t * 2);
      else tmp.lerpColors(cMid, cLight, (t - 0.5) * 2);

      // Blend crisp snow patches onto upper ridges / cold tiers
      if (snowCapBlend > 0) {
        const snowPatch = Math.max(0, Math.min(1, (ny - (1 - snowCapBlend) * 0.72) * 2.2 + (n1 + 0.15) * 0.55));
        tmp.lerp(cSnow, snowPatch * snowCapBlend);
      }
    } else {
      tmp.copy(ny > 0.5 ? (snowCapBlend > 0.4 ? cSnow : cLight) : cDark);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Jagged Matterhorn / Frostfangs-style alpine mountain peak geometry with multi-ridge flutes
 * and realistic altitude snowline vertex coloring (dark granite base -> frosted mid -> crisp snow peak).
 */
function createAlpinePeakGeometry(
  baseRadius: number,
  height: number,
  seedOffset: number,
  snowLine = 0.46,
  baseHex = '#1e2832',
  midHex = '#48596a',
  snowHex = '#edf6ff',
  radialSegs = 14,
  heightSegs = 9,
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(baseRadius, height, radialSegs, heightSegs, false);
  geo.translate(0, height * 0.5, 0);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(baseHex);
  const cMid = new THREE.Color(midHex);
  const cSnow = new THREE.Color(snowHex);
  const tmp = new THREE.Color();

  // Pick 3-4 sharp ridge azimuths so the peak looks chiseled like a real glaciated alpine horn
  const rA1 = seeded(seedOffset + 1.3) * Math.PI * 2;
  const rA2 = rA1 + 1.9 + seeded(seedOffset + 2.7) * 0.6;
  const rA3 = rA2 + 2.0 + seeded(seedOffset + 4.1) * 0.6;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = Math.max(0, Math.min(1, y / height));
    const r = Math.hypot(x, z);

    if (r > 0.04) {
      const a = Math.atan2(x, z);
      const bin = Math.round(((a + Math.PI) / (Math.PI * 2)) * radialSegs) % radialSegs;
      const row = Math.round(ny * heightSegs);

      // Ridge crest ribs radiating down the mountain faces
      const ridgeBoost =
        Math.pow(Math.max(0, Math.cos(a - rA1)), 4) * 0.34 +
        Math.pow(Math.max(0, Math.cos(a - rA2)), 4) * 0.28 +
        Math.pow(Math.max(0, Math.cos(a - rA3)), 4) * 0.26;

      // Concave alpine erosion sweep + jagged strata noise
      const concave = 1 - Math.sin(ny * Math.PI) * 0.16;
      const jitter = (seeded(seedOffset * 7 + bin * 13.7 + row * 5.9) - 0.5) * 0.24;
      const scale = Math.max(0.18, concave + ridgeBoost * (1 - ny * 0.55) + jitter * (1 - ny * 0.35));

      // Subtle lean near tip so peaks don't look mathematically vertical
      const leanX = Math.sin(seedOffset * 3.1) * ny * ny * baseRadius * 0.14;
      const leanZ = Math.cos(seedOffset * 2.3) * ny * ny * baseRadius * 0.14;
      pos.setXYZ(i, x * scale + leanX, y, z * scale + leanZ);

      // Snowline follows ridges slightly lower and hollows slightly higher
      const localSnowLine = snowLine - ridgeBoost * 0.22 + (seeded(seedOffset + bin * 11.3) - 0.5) * 0.12;
      if (ny < localSnowLine) {
        const rockT = Math.max(0, Math.min(1, ny / Math.max(0.05, localSnowLine)));
        tmp.lerpColors(cBase, cMid, rockT);
      } else {
        const snowT = Math.max(0, Math.min(1, (ny - localSnowLine) / Math.max(0.12, 0.26)));
        tmp.lerpColors(cMid, cSnow, snowT);
      }
      // Subtle ambient occlusion darkening in recessed faces
      const shade = 0.88 + ridgeBoost * 0.36;
      tmp.multiplyScalar(Math.min(1.08, shade));
    } else {
      tmp.copy(ny > 0.5 ? cSnow : cBase);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Add a medieval crenellated stone watchtower perched on a cliff shoulder (Zone 1 · 峭壁古堡). */
function addCliffWatchtower(
  parent: THREE.Group,
  angle: number,
  radius: number,
  yBase: number,
  height: number,
  stoneMat: THREE.Material,
  darkIronMat: THREE.Material,
  windowMat: THREE.Material,
  brazierMat: THREE.Material,
  bannerList: Array<{ mesh: THREE.Mesh; phase: number }>,
  seed: number,
): void {
  const g = new THREE.Group();
  g.position.set(Math.sin(angle) * radius, yBase, Math.cos(angle) * radius);
  g.rotation.y = angle;

  // Tapered rocky plinth foundation merging into cliff
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.64, 0.85, 8), stoneMat);
  plinth.position.y = -0.25;
  g.add(plinth);

  // Main square/octagonal keep shaft
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.68, height, 0.68), stoneMat);
  shaft.position.y = height * 0.5;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  // Overhanging machicolation collar + battlements
  const crownY = height + 0.12;
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.2, 0.84), stoneMat);
  collar.position.y = crownY;
  collar.castShadow = true;
  g.add(collar);

  const merlonOffsets: Array<[number, number]> = [
    [-0.34, -0.34],
    [0, -0.34],
    [0.34, -0.34],
    [-0.34, 0.34],
    [0, 0.34],
    [0.34, 0.34],
    [-0.34, 0],
    [0.34, 0],
  ];
  for (const [mx, mz] of merlonOffsets) {
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.16), stoneMat);
    merlon.position.set(mx, crownY + 0.18, mz);
    g.add(merlon);
  }

  // Glowing narrow arrow-slit windows on outer face
  for (const wy of [height * 0.42, height * 0.72]) {
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.04), windowMat);
    slit.position.set(0, wy, 0.345);
    g.add(slit);
  }

  // Rooftop burning signal brazier
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.12, 8), darkIronMat);
  bowl.position.set(0, crownY + 0.18, 0);
  g.add(bowl);
  const fire = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), brazierMat);
  fire.scale.set(0.85, 1.35, 0.85);
  fire.position.set(0, crownY + 0.34, 0);
  g.add(fire);

  // Dark crimson war pennant fluttering beside tower
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.82, 6), darkIronMat);
  pole.position.set(0.36, crownY + 0.5, 0.36);
  g.add(pole);
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.54),
    new THREE.MeshStandardMaterial({
      color: seed % 2 === 0 ? 0x7c1f28 : 0x26384c,
      roughness: 0.78,
      side: THREE.DoubleSide,
    }),
  );
  banner.position.set(0.45, crownY + 0.58, 0.36);
  g.add(banner);
  bannerList.push({ mesh: banner, phase: seed * 1.9 });

  parent.add(g);
}

/** Add a biome-matched medieval stone / forged-iron / frosted rune archway spanning a stepping tile. */
function addTrackArchway(
  parent: THREE.Group,
  pose: ReturnType<typeof tileWorldPose>,
  tierIndex: number,
  stoneMat: THREE.Material,
  ironMat: THREE.Material,
  frostMat: THREE.Material,
  brazierMatrices: THREE.Matrix4[],
  brazierDummy: THREE.Object3D,
): void {
  const g = new THREE.Group();
  g.position.set(pose.x, pose.y + 0.11, pose.z);
  g.rotation.y = pose.angle;
  const s = pose.scale;
  const spanHalf = 0.48 * s;
  const colH = 0.96 * s;
  const archMat = tierIndex >= 3 ? frostMat : tierIndex === 2 ? ironMat : stoneMat;
  const trimMat = tierIndex >= 3 ? frostMat : ironMat;

  for (const dir of [-1, 1]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.19 * s, 0.18 * s, 0.19 * s), trimMat);
    plinth.position.set(0, 0.09 * s, dir * spanHalf);
    plinth.castShadow = true;
    g.add(plinth);

    const col = new THREE.Mesh(new THREE.BoxGeometry(0.13 * s, colH, 0.13 * s), archMat);
    col.position.set(0, 0.18 * s + colH / 2, dir * spanHalf);
    col.castShadow = true;
    g.add(col);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.19 * s, 0.1 * s, 0.19 * s), trimMat);
    cap.position.set(0, 0.18 * s + colH, dir * spanHalf);
    g.add(cap);
  }

  // Pointed gothic / rugged fortress arch spanning radially across the path
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(spanHalf, 0.068 * s, 7, 16, Math.PI),
    archMat,
  );
  arch.rotation.y = Math.PI / 2;
  arch.position.set(0, 0.18 * s + colH, 0);
  arch.castShadow = true;
  g.add(arch);

  // Portcullis iron spikes on volcanic / fortress gates
  if (tierIndex === 1 || tierIndex === 2) {
    for (let k = -2; k <= 2; k++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015 * s, 0.015 * s, 0.24 * s, 5), ironMat);
      bar.position.set(0, 0.18 * s + colH + spanHalf * 0.72, k * 0.14 * s);
      g.add(bar);
    }
  }

  // Keystone emblem + glowing brazier flame atop arch
  const keystone = new THREE.Mesh(new THREE.OctahedronGeometry(0.09 * s, 0), trimMat);
  keystone.position.set(0, 0.18 * s + colH + spanHalf + 0.07 * s, 0);
  g.add(keystone);

  // Twin side brazier flames perched on pillar caps
  for (const dir of [-1, 1]) {
    const worldPos = new THREE.Vector3(0, 0.28 * s + colH, dir * spanHalf);
    worldPos.applyAxisAngle(new THREE.Vector3(0, 1, 0), pose.angle);
    worldPos.add(new THREE.Vector3(pose.x, pose.y + 0.11, pose.z));
    brazierDummy.position.copy(worldPos);
    brazierDummy.scale.setScalar(0.082 * s);
    brazierDummy.updateMatrix();
    brazierMatrices.push(brazierDummy.matrix.clone());
  }

  parent.add(g);
}

export interface SpireSceneHandle {
  tileHitMeshes: THREE.Object3D[];
  occluderMeshes: THREE.Object3D[];
  brassMat: THREE.MeshStandardMaterial;
  diceMesh: THREE.Mesh;
  diceNumEl: HTMLElement;
  textures: THREE.Texture[];
  setGoalTileIndex: (goalIdx: number) => void;
  updateAmbient: (
    t: number,
    dt: number,
    nightFactor: number,
    camPhi: number,
    isAlarm: boolean,
    isSpinningDice: boolean,
    spinRemain: number,
    seasonSpec: SeasonClimateSpec,
  ) => void;
}

/**
 * Generates a lightweight procedural alpine sky & glacier IBL environment map via PMREMGenerator
 * so metallic forged iron, antique bronze, gold ingots, and astronaut visors reflect bright sky
 * and warm sunlight instead of pure black. Caller owns disposing the returned WebGLRenderTarget.
 */
export function createAlpineEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];

  // Procedural sky-to-valley gradient dome
  const domeGeo = new THREE.SphereGeometry(28, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 zenith = vec3(0.28, 0.56, 0.92);
        vec3 midSky = vec3(0.62, 0.82, 0.98);
        vec3 horizon = vec3(0.95, 0.97, 1.0);
        vec3 ground = vec3(0.22, 0.28, 0.36);
        vec3 col = h >= 0.0
          ? mix(horizon, mix(midSky, zenith, smoothstep(0.18, 0.82, h)), smoothstep(0.0, 0.35, h))
          : mix(horizon * 0.72, ground, smoothstep(0.0, -0.45, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  disposables.push(domeGeo, domeMat);

  // High-intensity specular sun disc matching primary sunLight direction (-18, 28, 16)
  const sunGeo = new THREE.SphereGeometry(3.2, 14, 12);
  const sunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 3.45, 3.1) });
  const sunDisc = new THREE.Mesh(sunGeo, sunMat);
  sunDisc.position.set(-10, 15.5, 9);
  envScene.add(sunDisc);
  disposables.push(sunGeo, sunMat);

  // Cool glacier bounce panel & warm golden ridge reflection cards for rich metallic sheen
  const cardGeo = new THREE.PlaneGeometry(14, 7);
  const coolCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.4, 1.85, 2.35),
    side: THREE.DoubleSide,
  });
  const coolCard = new THREE.Mesh(cardGeo, coolCardMat);
  coolCard.position.set(14, 8, -11);
  coolCard.lookAt(0, 0, 0);
  envScene.add(coolCard);

  const warmCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 1.55, 1.1),
    side: THREE.DoubleSide,
  });
  const warmCard = new THREE.Mesh(cardGeo, warmCardMat);
  warmCard.position.set(-12, 4, -12);
  warmCard.lookAt(0, 0, 0);
  envScene.add(warmCard);

  const zenithBounceMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.15, 1.45, 1.85),
    side: THREE.DoubleSide,
  });
  const zenithBounce = new THREE.Mesh(cardGeo, zenithBounceMat);
  zenithBounce.position.set(0, 18, 0);
  zenithBounce.rotation.x = Math.PI / 2;
  envScene.add(zenithBounce);
  disposables.push(cardGeo, coolCardMat, warmCardMat, zenithBounceMat);

  const envRT = pmrem.fromScene(envScene, 0.035);
  for (const d of disposables) d.dispose();
  pmrem.dispose();
  return envRT;
}

/**
 * Builds Scheme A: "创界山 · 凛冬铁峰" (Winter Iron Peak) —
 * A monumental Game of Thrones–inspired 60-tile alpine mountain range rising across 5 altitude biomes
 * (黑松苔谷 -> 峭壁古堡 -> 黑曜熔隙 -> 寒霜冰脊 -> 凛冬雪巅) with snowstorm VFX & windblown spindrift.
 */
export function buildSokaizanSpire(
  scene: THREE.Scene,
  initialDiceRoll: number,
  initialSeason: SeasonClimateSpec = SEASON_SPECS.winter,
  initialNightFactor = 0,
): SpireSceneHandle {
  const textures: THREE.Texture[] = [];
  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    textures.push(tex);
    return tex;
  };

  const stoneBump = trackTex(createStoneBumpTexture());
  const cloudPuffTex = trackTex(createCloudPuffTexture());
  const cloudRibbonTex = trackTex(createCloudRibbonTexture());
  const waterfallTex = trackTex(createWaterfallTexture());
  const magmaTex = trackTex(createMagmaCrackTexture());
  const snowTex = trackTex(createSnowflakeTexture());
  const rainTex = trackTex(createRainStreakTexture());
  const leafTex = trackTex(createAutumnLeafTexture());
  const spindriftTex = trackTex(createSpindriftTexture());
  const starTex = trackTex(createStarSpriteTexture());
  const godRayTex = trackTex(createGodRayTexture());
  const summitSealTex = trackTex(createSummitSealTexture());

  // Precomputed tile poses for guaranteed zero-occlusion clearance checks across all 60 tiles
  const allTilePoses = BOARD_TILES.map((t) => tileWorldPose(t.index));
  const isNearAnyTile = (x: number, y: number, z: number, padXZ: number, padY: number): boolean => {
    for (const p of allTilePoses) {
      if (Math.abs(y - p.y) > padY) continue;
      if (Math.hypot(x - p.x, z - p.z) < padXZ) return true;
    }
    return false;
  };

  const tileHitMeshes: THREE.Object3D[] = [];
  const occluderMeshes: THREE.Object3D[] = [];
  const banners: Array<{ mesh: THREE.Mesh; phase: number }> = [];

  // Shared forged-iron, antique-bronze, slate-stone & glacial-ice materials
  const forgedIronMat = new THREE.MeshStandardMaterial({
    color: 0x26303c,
    roughness: 0.42,
    metalness: 0.78,
  });
  const agedBronzeMat = new THREE.MeshStandardMaterial({
    color: 0xb68d52,
    roughness: 0.34,
    metalness: 0.82,
    emissive: 0x3b260c,
    emissiveIntensity: 0.12,
  });
  const castleStoneMat = new THREE.MeshStandardMaterial({
    color: 0x566270,
    roughness: 0.88,
    metalness: 0.08,
    bumpMap: stoneBump,
    bumpScale: 0.06,
  });
  const frostStoneMat = new THREE.MeshStandardMaterial({
    color: 0xa6c4dc,
    roughness: 0.45,
    metalness: 0.18,
    bumpMap: stoneBump,
    bumpScale: 0.04,
  });
  const iceCrystalMat = new THREE.MeshPhysicalMaterial({
    color: 0x9bdcff,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.55,
    roughness: 0.14,
    metalness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.9,
  });
  const brazierFlameMat = new THREE.MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xff6e1a,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xffd584,
    emissive: 0xff8c2b,
    emissiveIntensity: 1.25,
    roughness: 0.25,
  });

  // ---------------------------------------------------------------------------
  // 1. Dynamic Four-Season & Climate Sky Dome (Spring/Summer/Autumn/Winter x Day/Night + Lightning)
  // ---------------------------------------------------------------------------
  const initSeason = initialSeason;
  const initNight = Math.max(0, Math.min(1, initialNightFactor));
  const skyUniforms = {
    uNight: { value: initNight },
    uTime: { value: 0 },
    uLightning: { value: 0 },
    uDayZenith: { value: new THREE.Color(initSeason.skyZenith) },
    uDayMid: { value: new THREE.Color(initSeason.skyMid) },
    uDayHorizon: { value: new THREE.Color(initSeason.skyHorizon) },
    uDayBreak: { value: new THREE.Color(initSeason.skyBreak) },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(125, 36, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uNight;
        uniform float uTime;
        uniform float uLightning;
        uniform vec3 uDayZenith;
        uniform vec3 uDayMid;
        uniform vec3 uDayHorizon;
        uniform vec3 uDayBreak;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, -1.0, 1.0);

          vec3 dayValley = uDayZenith * 0.78;
          vec3 nightZenith = vec3(0.015, 0.028, 0.065);
          vec3 nightMid = vec3(0.035, 0.065, 0.13);
          vec3 nightHorizon = vec3(0.08, 0.13, 0.22);
          vec3 nightValley = vec3(0.01, 0.018, 0.04);

          vec3 zenith = mix(uDayZenith, nightZenith, uNight);
          vec3 mid = mix(uDayMid, nightMid, uNight);
          vec3 horizon = mix(uDayHorizon, nightHorizon, uNight);
          vec3 valley = mix(dayValley, nightValley, uNight);

          vec3 col = h >= 0.0
            ? mix(horizon, mix(mid, zenith, smoothstep(0.14, 0.68, h)), smoothstep(0.0, 0.34, h))
            : mix(horizon, valley, smoothstep(0.0, -0.32, h));

          // Dramatic diagonal sky break behind the snow summit
          vec3 sunDir = normalize(vec3(-0.38, 0.42, -0.78));
          float sunDot = max(0.0, dot(vDir, sunDir));
          float cloudBreak = pow(sunDot, 4.2) * 0.58 + pow(sunDot, 20.0) * 0.52;
          vec3 breakNight = vec3(0.24, 0.4, 0.65);
          col += mix(uDayBreak, breakNight, uNight) * cloudBreak * (1.0 - uNight * 0.52);

          // Moving storm cloud wisps + summer lightning cloud illumination
          float band = sin(vDir.x * 7.5 + uTime * 0.045) * cos(vDir.z * 6.0 - uTime * 0.03);
          float cloudMask = smoothstep(-0.02, 0.28, h) * (1.0 - smoothstep(0.32, 0.78, h));
          col += vec3(0.08, 0.1, 0.13) * band * cloudMask * (1.0 - uNight * 0.6);
          col += vec3(0.75, 0.88, 1.0) * uLightning * smoothstep(-0.05, 0.55, h) * 0.45;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  scene.add(skyDome);

  // Subtle arctic starfield (prominent at Night)
  const starCount = 320;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = seeded(i * 19.3) * Math.PI * 2;
    const phi = 0.08 + seeded(i * 31.7) * 1.15;
    const r = 92 + seeded(i * 7.1) * 14;
    starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPos[i * 3 + 1] = Math.cos(phi) * r;
    starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    size: 0.85,
    color: 0xdbeeff,
    map: starTex,
    transparent: true,
    opacity: 0.12 + initNight * 0.82,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  scene.add(new THREE.Points(starGeo, starMat));

  // ---------------------------------------------------------------------------
  // 2. Grounded Misty Alpine Valley Floor & Surrounding Jagged Mountain Range
  // ---------------------------------------------------------------------------
  const valleyGeo = new THREE.CircleGeometry(96, 48);
  valleyGeo.rotateX(-Math.PI / 2);
  const vPos = valleyGeo.attributes.position;
  const vCols = new Float32Array(vPos.count * 3);
  const cValInner = new THREE.Color('#202c2a');
  const cValMid = new THREE.Color('#16202a');
  const cValOuter = new THREE.Color('#1b2838');
  const tmpC = new THREE.Color();
  for (let i = 0; i < vPos.count; i++) {
    const x = vPos.getX(i);
    const z = vPos.getZ(i);
    const d = Math.hypot(x, z);
    const undul = d > 9 ? (Math.sin(x * 0.14) * Math.cos(z * 0.14) + seeded(i * 3.1) * 0.45) * Math.min(1.6, (d - 9) * 0.06) : 0;
    vPos.setY(i, -0.38 + undul);
    const t = Math.min(1, d / 56);
    if (t < 0.45) tmpC.lerpColors(cValInner, cValMid, t / 0.45);
    else tmpC.lerpColors(cValMid, cValOuter, (t - 0.45) / 0.55);
    vCols[i * 3] = tmpC.r;
    vCols[i * 3 + 1] = tmpC.g;
    vCols[i * 3 + 2] = tmpC.b;
  }
  valleyGeo.setAttribute('color', new THREE.BufferAttribute(vCols, 3));
  valleyGeo.computeVertexNormals();
  const valleyFloor = new THREE.Mesh(
    valleyGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.04,
    }),
  );
  valleyFloor.receiveShadow = true;
  scene.add(valleyFloor);

  // Surrounding 16 distant jagged Game-of-Thrones mountain peaks framing the horizon & misty valley
  // Kept well beyond camera orbit maxDistance so the camera NEVER clips inside a peak!
  const rangeGroup = new THREE.Group();
  const rangeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.05,
    flatShading: true,
  });
  const surroundingSpecs: Array<{ angle: number; dist: number; r: number; h: number; snow: number }> = [
    // Mid-distance flanking alpine peaks framing left, right & back vistas cleanly
    { angle: -1.42, dist: 36, r: 10.5, h: 16.5, snow: 0.48 },
    { angle: -2.02, dist: 38, r: 11.8, h: 20.5, snow: 0.42 },
    { angle: -2.62, dist: 40, r: 12.6, h: 22.8, snow: 0.4 },
    { angle: Math.PI, dist: 43, r: 13.8, h: 24.5, snow: 0.38 },
    { angle: 2.58, dist: 39, r: 12.4, h: 22.0, snow: 0.4 },
    { angle: 1.98, dist: 37, r: 11.4, h: 19.6, snow: 0.44 },
    { angle: 1.38, dist: 36, r: 10.2, h: 16.0, snow: 0.48 },
    // Far colossal snow-capped mountain range encircling the entire continent horizon
    { angle: -0.96, dist: 58, r: 15.5, h: 24.0, snow: 0.42 },
    { angle: -1.68, dist: 62, r: 17.5, h: 29.0, snow: 0.38 },
    { angle: -2.35, dist: 65, r: 18.8, h: 33.0, snow: 0.35 },
    { angle: -2.92, dist: 67, r: 19.5, h: 35.0, snow: 0.34 },
    { angle: 2.88, dist: 66, r: 19.0, h: 34.0, snow: 0.35 },
    { angle: 2.3, dist: 64, r: 18.2, h: 31.5, snow: 0.37 },
    { angle: 1.64, dist: 60, r: 17.0, h: 27.5, snow: 0.4 },
    { angle: 0.96, dist: 58, r: 15.2, h: 23.5, snow: 0.42 },
  ];
  surroundingSpecs.forEach((sp, idx) => {
    const peakGeo = createAlpinePeakGeometry(
      sp.r,
      sp.h,
      100 + idx * 17.3,
      sp.snow,
      '#1a252e',
      '#46586a',
      '#e2effa',
      12,
      8,
    );
    const mesh = new THREE.Mesh(peakGeo, rangeMat);
    mesh.position.set(Math.sin(sp.angle) * sp.dist, -0.6, Math.cos(sp.angle) * sp.dist);
    mesh.rotation.y = seeded(idx * 9.7) * Math.PI * 2;
    rangeGroup.add(mesh);
  });
  scene.add(rangeGroup);

  // ---------------------------------------------------------------------------
  // 3. Central Monumental 5-Biome Mountain Massif (y = -0.35 -> 14.85)
  // ---------------------------------------------------------------------------
  const mountainGroup = new THREE.Group();
  const cliffMats: THREE.MeshStandardMaterial[] = [];

  for (const tier of SPIRE_TIERS) {
    const h = tier.yTop - tier.yBottom;
    // Stay strictly inside spireCoreRadius so sculpted cliff rock NEVER occludes or pokes through stepping tiles
    const rBot = spireCoreRadius(tier.yBottom) + (tier.index === 0 ? 0.06 : 0.01);
    const rTop = Math.max(1.18, spireCoreRadius(tier.yTop) - 0.03);
    const drumGeo = createSculptedCliffDrum(
      rTop,
      rBot,
      h + 0.12,
      36,
      7,
      tier.index === 0 ? 0.34 : 0.26,
      20 + tier.index * 31.7,
      tier.rockDarkHex,
      tier.rockHex,
      tier.rockLightHex,
      tier.hasSnow ? 0.92 : tier.hasFrost ? 0.42 : 0,
    );
    const drumMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: tier.hasSnow ? 0.72 : tier.hasFrost ? 0.58 : 0.9,
      metalness: tier.hasMagma ? 0.16 : 0.06,
      bumpMap: stoneBump,
      bumpScale: tier.hasSnow ? 0.04 : 0.1,
      flatShading: true,
    });
    cliffMats.push(drumMat);

    const drum = new THREE.Mesh(drumGeo, drumMat);
    drum.position.y = (tier.yBottom + tier.yTop) * 0.5;
    drum.castShadow = true;
    drum.receiveShadow = true;
    mountainGroup.add(drum);
    occluderMeshes.push(drum);

    // Subtle recessed biome cornice tucked cleanly behind the inner tile rim (zero overlap)
    const ledgeR = Math.max(1.15, rTop - 0.04);
    const ledgeColor = tier.hasSnow ? '#eef7ff' : tier.hasFrost ? '#c4ddf0' : tier.capHex;
    const ledge = new THREE.Mesh(
      new THREE.TorusGeometry(ledgeR, tier.hasSnow ? 0.1 : 0.08, 6, 32),
      new THREE.MeshStandardMaterial({
        color: ledgeColor,
        roughness: tier.hasSnow ? 0.65 : 0.85,
        flatShading: true,
      }),
    );
    ledge.rotation.x = Math.PI / 2;
    ledge.scale.set(1, 1, 0.7);
    ledge.position.y = tier.yTop - 0.04;
    mountainGroup.add(ledge);
  }

  // Outer valley flanking foothill crags placed strictly OUTSIDE the entire 60-tile spiral corridor (dist >= 16.5)
  // so they add dramatic alpine valley depth with 0% tile occlusion from any angle!
  const cragSpecs: Array<{ angle: number; dist: number; yBase: number; r: number; h: number; tier: number }> = [
    { angle: -1.16, dist: 17.2, yBase: -0.5, r: 4.4, h: 7.4, tier: 0 },
    { angle: 1.18, dist: 17.0, yBase: -0.5, r: 4.2, h: 7.1, tier: 0 },
    { angle: -1.84, dist: 18.4, yBase: -0.5, r: 4.8, h: 9.2, tier: 1 },
    { angle: 1.88, dist: 18.2, yBase: -0.5, r: 4.6, h: 8.8, tier: 1 },
    { angle: -2.48, dist: 19.2, yBase: -0.5, r: 5.2, h: 10.6, tier: 3 },
    { angle: 2.52, dist: 19.0, yBase: -0.5, r: 5.0, h: 10.2, tier: 3 },
    { angle: 3.12, dist: 19.8, yBase: -0.5, r: 5.4, h: 11.4, tier: 4 },
  ];
  cragSpecs.forEach((c, idx) => {
    const tSpec = SPIRE_TIERS[c.tier];
    const geo = createAlpinePeakGeometry(
      c.r,
      c.h,
      300 + idx * 13.7,
      c.tier >= 3 ? 0.36 : 0.72,
      tSpec.rockDarkHex,
      tSpec.rockHex,
      c.tier >= 3 ? '#eaf5ff' : tSpec.rockLightHex,
      10,
      6,
    );
    const crag = new THREE.Mesh(geo, rangeMat);
    crag.position.set(Math.sin(c.angle) * c.dist, c.yBase, Math.cos(c.angle) * c.dist);
    crag.castShadow = true;
    crag.receiveShadow = true;
    mountainGroup.add(crag);
  });

  scene.add(mountainGroup);

  // ---------------------------------------------------------------------------
  // 4. Zone-Specific Landmarks & Environmental Storytelling
  // ---------------------------------------------------------------------------
  const landmarksGroup = new THREE.Group();
  const brazierFlameMatrices: THREE.Matrix4[] = [];
  const brazierDummy = new THREE.Object3D();

  // 4a. Zone 0 (黑松苔谷): Dense Instanced Dark Nordic Pine Forest (~210 conifers!)
  const pinePositions: Array<{ x: number; y: number; z: number; s: number }> = [];
  // Valley floor pine woods encircling base (strictly outside tile & prop footprints)
  for (let i = 0; i < 165; i++) {
    const a = seeded(i * 13.3 + 5.1) * Math.PI * 2;
    const r = 9.4 + seeded(i * 23.7 + 1.9) * 14.5;
    const px = Math.sin(a) * r;
    const pz = Math.cos(a) * r;
    if (pz > 5.8 && Math.abs(px) < 4.5) continue;
    if (isNearAnyTile(px, 0.6, pz, 1.45, 2.2)) continue;
    const s = 0.55 + seeded(i * 31.1) * 0.72;
    pinePositions.push({ x: px, y: -0.32, z: pz, s });
  }
  // Lower cliffside pine trees tucked safely away from every stepping tile
  for (let i = 0; i < 45; i++) {
    const a = seeded(i * 41.7 + 9.3) * Math.PI * 2;
    const py = 0.25 + seeded(i * 17.9) * 2.55;
    const r = spireCoreRadius(py) - 0.32;
    const px = Math.sin(a) * r;
    const pz = Math.cos(a) * r;
    if (isNearAnyTile(px, py + 0.8, pz, 1.35, 1.85)) continue;
    const s = 0.36 + seeded(i * 53.3) * 0.28;
    pinePositions.push({ x: px, y: py, z: pz, s });
  }

  const pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x2f241c, roughness: 0.92 });
  const pineLeafMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initSeason.pineLeafHex),
    roughness: 0.88,
    flatShading: true,
  });
  const pineLeafTopMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initSeason.pineTopHex),
    roughness: 0.85,
    flatShading: true,
  });
  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.08, 0.42, 5), pineTrunkMat, pinePositions.length);
  const coneBotInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.42, 0.95, 6), pineLeafMat, pinePositions.length);
  const coneMidInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.32, 0.82, 6), pineLeafTopMat, pinePositions.length);
  const coneTopInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.2, 0.64, 6), pineLeafTopMat, pinePositions.length);
  const treeDummy = new THREE.Object3D();
  pinePositions.forEach((p, idx) => {
    const rotY = seeded(idx * 11.7) * Math.PI * 2;
    treeDummy.rotation.set(0, rotY, 0);
    treeDummy.scale.setScalar(p.s);
    treeDummy.position.set(p.x, p.y + 0.21 * p.s, p.z);
    treeDummy.updateMatrix();
    trunkInst.setMatrixAt(idx, treeDummy.matrix);
    treeDummy.position.set(p.x, p.y + 0.72 * p.s, p.z);
    treeDummy.updateMatrix();
    coneBotInst.setMatrixAt(idx, treeDummy.matrix);
    treeDummy.position.set(p.x, p.y + 1.18 * p.s, p.z);
    treeDummy.updateMatrix();
    coneMidInst.setMatrixAt(idx, treeDummy.matrix);
    treeDummy.position.set(p.x, p.y + 1.56 * p.s, p.z);
    treeDummy.updateMatrix();
    coneTopInst.setMatrixAt(idx, treeDummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  coneBotInst.instanceMatrix.needsUpdate = true;
  coneMidInst.instanceMatrix.needsUpdate = true;
  coneTopInst.instanceMatrix.needsUpdate = true;
  landmarksGroup.add(trunkInst, coneBotInst, coneMidInst, coneTopInst);

  // Zone 0 Trailhead Stone Arched Bridge & Warm Campfire near Tile 1
  const startPose = tileWorldPose(0);
  const campAngle = startPose.angle - 0.16;
  const campR = startPose.radius + 0.85;
  const campX = Math.sin(campAngle) * campR;
  const campZ = Math.cos(campAngle) * campR;
  const campGroup = new THREE.Group();
  campGroup.position.set(campX, startPose.y - 0.32, campZ);
  const campBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.85, 0.5, 8), castleStoneMat);
  campGroup.add(campBase);
  for (let k = 0; k < 4; k++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.42, 6), pineTrunkMat);
    log.rotation.z = Math.PI / 2 - 0.25;
    log.rotation.y = (k * Math.PI) / 4;
    log.position.y = 0.28;
    campGroup.add(log);
  }
  const campFireMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), brazierFlameMat);
  campFireMesh.scale.set(0.8, 1.45, 0.8);
  campFireMesh.position.y = 0.46;
  campGroup.add(campFireMesh);
  landmarksGroup.add(campGroup);
  const campLight = new THREE.PointLight(0xff842b, 2.6, 8.5, 1.5);
  campLight.position.set(campX, startPose.y + 0.45, campZ);
  scene.add(campLight);

  // 4b. Zone 1 (峭壁古堡): 4 Medieval Crenellated Stone Watchtowers tucked safely into cliff niches (never overlapping tiles!)
  const towerSpecs = [
    { angle: -0.78, y: 3.65, h: 1.75 },
    { angle: 0.76, y: 4.1, h: 1.65 },
    { angle: 2.35, y: 4.55, h: 1.8 },
    { angle: -2.28, y: 4.95, h: 1.7 },
  ];
  const brazierLights: Array<{ light: THREE.PointLight; baseInt: number; phase: number }> = [];
  towerSpecs.forEach((tw, idx) => {
    const r = spireCoreRadius(tw.y + 0.85) - 0.24;
    let bestAngle = tw.angle;
    for (let step = 0; step < 8; step++) {
      const cand = tw.angle + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * 0.14;
      const cx = Math.sin(cand) * r;
      const cz = Math.cos(cand) * r;
      if (!isNearAnyTile(cx, tw.y + tw.h * 0.5, cz, 1.12, tw.h * 0.65)) {
        bestAngle = cand;
        break;
      }
    }
    addCliffWatchtower(
      landmarksGroup,
      bestAngle,
      r,
      tw.y,
      tw.h,
      castleStoneMat,
      forgedIronMat,
      windowMat,
      brazierFlameMat,
      banners,
      idx + 1,
    );
    if (idx < 2) {
      const bl = new THREE.PointLight(0xff7e26, 2.2, 7.5, 1.6);
      bl.position.set(Math.sin(bestAngle) * (r + 0.4), tw.y + tw.h + 0.65, Math.cos(bestAngle) * (r + 0.4));
      scene.add(bl);
      brazierLights.push({ light: bl, baseInt: 2.2, phase: idx * 2.1 });
    }
  });

  // 4c. Zone 2 (黑曜熔隙): 6 Animated Glowing Molten Magma Fissures snaking down the basalt cliff
  const magmaUniforms = {
    uMap: { value: magmaTex },
    uTime: { value: 0 },
    uNight: { value: initNight },
  };
  const magmaMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: magmaUniforms,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uNight;
      varying vec2 vUv;
      void main() {
        vec2 uv = vec2(vUv.x, vUv.y + uTime * 0.08);
        vec4 s = texture2D(uMap, uv);
        float pulse = 0.82 + 0.28 * sin(uTime * 3.2 + vUv.y * 9.0);
        float edgeFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
        float boost = (1.15 + uNight * 0.65) * pulse;
        gl_FragColor = vec4(s.rgb * boost, s.a * edgeFade * 0.92);
      }
    `,
  });
  const magmaAngles = [-0.42, 0.36, 1.24, 2.18, -1.55, -2.52];
  magmaAngles.forEach((ang, idx) => {
    const yTop = 8.95 - (idx % 2) * 0.35;
    const yBot = 6.3 + (idx % 3) * 0.25;
    const ribbon = new THREE.Mesh(
      createCliffRibbon(ang, yTop, yBot, 0.85, 0.09, 0.07),
      magmaMat,
    );
    landmarksGroup.add(ribbon);
  });
  // Warm molten volcanic rim light in Zone 2
  const magmaLight = new THREE.PointLight(0xff4c12, 3.0, 10.5, 1.5);
  magmaLight.position.set(1.8, 7.8, 4.4);
  scene.add(magmaLight);
  brazierLights.push({ light: magmaLight, baseInt: 3.0, phase: 4.3 });

  // 4d. Zone 3 (寒霜冰脊): 5 Glistening Frozen Glacial Waterfalls + Instanced Hanging Icicles
  const wfMatA = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: waterfallTex },
      uOffsetY: { value: 0 },
      uNight: { value: initNight },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uOffsetY;
      uniform float uNight;
      varying vec2 vUv;
      void main() {
        vec4 s = texture2D(uMap, vec2(vUv.x, vUv.y * 1.8 + uOffsetY));
        vec3 tint = mix(vec3(0.88, 0.97, 1.0), vec3(0.45, 0.72, 0.96), uNight);
        float fade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        gl_FragColor = vec4(s.rgb * tint, s.a * fade * 0.84);
      }
    `,
  });
  const frozenFallSpecs = [
    { angle: -0.62, yTop: 12.15, yBot: 9.25, w: 0.72 },
    { angle: 0.56, yTop: 12.25, yBot: 9.35, w: 0.68 },
    { angle: 1.78, yTop: 12.0, yBot: 9.2, w: 0.64 },
    { angle: -1.88, yTop: 12.1, yBot: 9.28, w: 0.66 },
    { angle: 3.02, yTop: 12.0, yBot: 9.3, w: 0.7 },
  ];
  for (const wf of frozenFallSpecs) {
    landmarksGroup.add(new THREE.Mesh(createCliffRibbon(wf.angle, wf.yTop, wf.yBot, wf.w, 0.08, 0.03), wfMatA));
  }

  // Instanced hanging icicle spears tucked against Zone 3 & Zone 4 cliffs (guarded against tile overlap)
  const icicleEntries: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number; sx: number; sy: number }> = [];
  for (let i = 0; i < 110; i++) {
    const a = seeded(i * 19.7 + 7.2) * Math.PI * 2;
    const py = 9.35 + seeded(i * 29.3) * 4.7;
    const r = spireCoreRadius(py) - 0.04;
    const ix = Math.sin(a) * r;
    const iz = Math.cos(a) * r;
    if (isNearAnyTile(ix, py, iz, 0.85, 0.85)) continue;
    const hanging = i % 3 !== 0;
    icicleEntries.push({
      x: ix,
      y: py,
      z: iz,
      rx: hanging ? Math.PI : 0.22,
      ry: a,
      rz: (seeded(i * 7.7) - 0.5) * 0.22,
      sx: 0.6 + seeded(i * 11.1) * 0.6,
      sy: 0.5 + seeded(i * 15.3) * 1.0,
    });
  }
  const icicleInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.11, 0.82, 5), iceCrystalMat, Math.max(1, icicleEntries.length));
  const icicleDummy = new THREE.Object3D();
  icicleEntries.forEach((ic, idx) => {
    icicleDummy.position.set(ic.x, ic.y, ic.z);
    icicleDummy.rotation.set(ic.rx, ic.ry, ic.rz);
    icicleDummy.scale.set(ic.sx, ic.sy, ic.sx);
    icicleDummy.updateMatrix();
    icicleInst.setMatrixAt(idx, icicleDummy.matrix);
  });
  icicleInst.instanceMatrix.needsUpdate = true;
  landmarksGroup.add(icicleInst);

  scene.add(landmarksGroup);

  // ---------------------------------------------------------------------------
  // 5. 60 Forged-Stone & Aged-Bronze Stepping Tiles (InstancedMesh Batched) + Archways
  // ---------------------------------------------------------------------------
  const tileGroup = new THREE.Group();
  const STEP_COUNT = BOARD_TILES.length - 1; // Tiles 0..58 (Step 1..59); Step 60 is the Summit Dais
  const stepTiles = BOARD_TILES.slice(0, STEP_COUNT);

  // Pack all 59 tile faces into 1 single 8x8 GPU atlas texture (instead of 59 separate textures & draw calls)
  const ATLAS_COLS = 8;
  const tileAtlasTex = trackTex(
    createTileFaceAtlasTexture(
      stepTiles.map((tile, i) => {
        const pose = allTilePoses[i];
        return {
          stepNumber: tile.stepNumber,
          type: tile.type,
          faceHex: BOARD_PALETTE.faces[tile.type],
          tierIndex: pose.tierIndex,
        };
      }),
      ATLAS_COLS,
    ),
  );

  // 5a. Batched 59 Rounded Stone Stepping Slabs (1 InstancedMesh draw call + exact instanceId raycasting!)
  const slabBodyGeo = new RoundedBoxGeometry(0.9, 0.24, 0.9, 2, 0.048);
  const slabBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.52,
    metalness: 0.26,
  });
  const slabInst = new THREE.InstancedMesh(slabBodyGeo, slabBodyMat, STEP_COUNT);
  slabInst.castShadow = true;
  slabInst.receiveShadow = true;
  slabInst.userData = { instanceTiles: stepTiles };

  // 5b. Batched 59 Stone Plinth / Corbel Brackets (1 InstancedMesh draw call)
  const corbelInstGeo = new THREE.BoxGeometry(0.46, 0.46, 0.94);
  const corbelInstMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.18,
    bumpMap: stoneBump,
    bumpScale: 0.04,
  });
  const corbelInst = new THREE.InstancedMesh(corbelInstGeo, corbelInstMat, STEP_COUNT);
  corbelInst.castShadow = true;
  corbelInst.receiveShadow = true;

  // 5c. Batched 30 Outer Bollard Pillars on every 2nd step (1 InstancedMesh draw call)
  const postTileIndices: number[] = [];
  for (let i = 0; i < STEP_COUNT; i += 2) postTileIndices.push(i);
  const postInstGeo = new THREE.CylinderGeometry(0.032, 0.046, 0.3, 6);
  const postInstMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.44,
    metalness: 0.56,
  });
  const postInst = new THREE.InstancedMesh(postInstGeo, postInstMat, postTileIndices.length);

  // 5d. Batched 58 Connecting Bridge Rails / Ramps (1 InstancedMesh draw call)
  const bridgeCount = Math.max(0, STEP_COUNT - 1);
  const bridgeInstGeo = new THREE.BoxGeometry(0.28, 0.1, 1.0);
  const bridgeInstMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.48,
    metalness: 0.54,
  });
  const bridgeInst = new THREE.InstancedMesh(bridgeInstGeo, bridgeInstMat, bridgeCount);

  // 5e. Single Batched Top-Face Quad Mesh (59 world-space quads sampling the 1x 8x8 tile atlas)
  const facePositions = new Float32Array(STEP_COUNT * 4 * 3);
  const faceNormals = new Float32Array(STEP_COUNT * 4 * 3);
  const faceUvs = new Float32Array(STEP_COUNT * 4 * 2);
  const faceColors = new Float32Array(STEP_COUNT * 4 * 3);
  const faceIndices: number[] = [];

  const slabBaseColors: THREE.Color[] = [];
  const corbelBaseColors: THREE.Color[] = [];
  const postBaseColors: THREE.Color[] = [];
  const bridgeBaseColors: THREE.Color[] = [];

  const stepDummy = new THREE.Object3D();
  const faceCorner = new THREE.Vector3();
  const faceHalf = 0.416;
  const faceTopY = 0.1215;
  const uvPad = 0.004;
  let postIdx = 0;

  for (let i = 0; i < STEP_COUNT; i++) {
    const pose = allTilePoses[i];
    const s = pose.scale;
    const tierSpec = SPIRE_TIERS[pose.tierIndex];

    // Slab matrix + biome color
    stepDummy.position.set(pose.x, pose.y, pose.z);
    stepDummy.rotation.set(0, pose.angle, 0);
    stepDummy.scale.setScalar(s);
    stepDummy.updateMatrix();
    slabInst.setMatrixAt(i, stepDummy.matrix);
    const slabCol = new THREE.Color(
      pose.tierIndex >= 4 ? 0xb8cfe3 : pose.tierIndex === 3 ? 0x6b87a0 : 0x3f4c59,
    );
    slabBaseColors.push(slabCol);
    slabInst.setColorAt(i, slabCol);

    // Top-face quad transformed by slab matrix (normal strictly +Y, +Z outward plaque)
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    const u0 = (col + uvPad) / ATLAS_COLS;
    const u1 = (col + 1 - uvPad) / ATLAS_COLS;
    const v1 = 1 - (row + uvPad) / ATLAS_COLS;
    const v0 = 1 - (row + 1 - uvPad) / ATLAS_COLS;
    const localCorners: ReadonlyArray<readonly [number, number, number, number]> = [
      [-faceHalf, -faceHalf, u0, v1], // back-left
      [-faceHalf, faceHalf, u0, v0],  // front-left (+Z)
      [faceHalf, faceHalf, u1, v0],   // front-right (+Z)
      [faceHalf, -faceHalf, u1, v1],  // back-right
    ];
    const baseVert = i * 4;
    for (let k = 0; k < 4; k++) {
      const [lx, lz, u, v] = localCorners[k];
      faceCorner.set(lx, faceTopY, lz).applyMatrix4(stepDummy.matrix);
      const vi = baseVert + k;
      facePositions[vi * 3] = faceCorner.x;
      facePositions[vi * 3 + 1] = faceCorner.y;
      facePositions[vi * 3 + 2] = faceCorner.z;
      faceNormals[vi * 3] = 0;
      faceNormals[vi * 3 + 1] = 1;
      faceNormals[vi * 3 + 2] = 0;
      faceUvs[vi * 2] = u;
      faceUvs[vi * 2 + 1] = v;
      faceColors[vi * 3] = 1;
      faceColors[vi * 3 + 1] = 1;
      faceColors[vi * 3 + 2] = 1;
    }
    faceIndices.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);

    // Stone plinth / corbel bracket anchoring the tile into the mountain cliff
    stepDummy.position.set(
      Math.sin(pose.angle) * (pose.radius - 0.24 * s),
      pose.y - 0.29 * s,
      Math.cos(pose.angle) * (pose.radius - 0.24 * s),
    );
    stepDummy.rotation.set(0, pose.angle, 0);
    stepDummy.scale.setScalar(s);
    stepDummy.updateMatrix();
    corbelInst.setMatrixAt(i, stepDummy.matrix);
    const corbelCol = new THREE.Color(pose.tierIndex >= 3 ? 0xa6c4dc : 0x3b4855);
    corbelBaseColors.push(corbelCol);
    corbelInst.setColorAt(i, corbelCol);

    // Forged-iron / snowy outer bollard posts on every 2nd step
    if (i % 2 === 0) {
      const postR = pose.radius + 0.42 * s;
      stepDummy.position.set(Math.sin(pose.angle) * postR, pose.y + 0.22 * s, Math.cos(pose.angle) * postR);
      stepDummy.rotation.set(0, 0, 0);
      stepDummy.scale.setScalar(s);
      stepDummy.updateMatrix();
      postInst.setMatrixAt(postIdx, stepDummy.matrix);
      const postCol = new THREE.Color(pose.tierIndex >= 4 ? 0xedf6ff : 0x2c3745);
      postBaseColors.push(postCol);
      postInst.setColorAt(postIdx, postCol);
      postIdx += 1;

      // Warm torch/brazier embers on milestone steps every 6 tiles
      if (i % 6 === 3 && tierSpec.hasLanterns) {
        brazierDummy.position.set(
          Math.sin(pose.angle) * postR,
          pose.y + 0.42 * s,
          Math.cos(pose.angle) * postR,
        );
        brazierDummy.scale.setScalar(0.068 * s);
        brazierDummy.updateMatrix();
        brazierFlameMatrices.push(brazierDummy.matrix.clone());
      }
    }

    // Connecting forged-iron bridge rail / stone ramp to next step
    if (i < bridgeCount) {
      const nextPose = allTilePoses[i + 1];
      const midX = (pose.x + nextPose.x) * 0.5;
      const midY = (pose.y + nextPose.y) * 0.5 - 0.04;
      const midZ = (pose.z + nextPose.z) * 0.5;
      const dist = Math.hypot(nextPose.x - pose.x, nextPose.y - pose.y, nextPose.z - pose.z);
      stepDummy.position.set(midX, midY, midZ);
      stepDummy.rotation.set(0, 0, 0);
      stepDummy.scale.set(s, s, Math.max(0.2, dist * 0.72));
      stepDummy.lookAt(nextPose.x, nextPose.y - 0.04, nextPose.z);
      stepDummy.updateMatrix();
      bridgeInst.setMatrixAt(i, stepDummy.matrix);
      const bridgeCol = new THREE.Color(pose.tierIndex === 1 || pose.tierIndex === 2 ? 0x2c3846 : 0x3c4957);
      bridgeBaseColors.push(bridgeCol);
      bridgeInst.setColorAt(i, bridgeCol);
    }

    // Biome transition & trailhead milestone archways
    if (ARCHWAY_TILE_INDICES.includes(i)) {
      addTrackArchway(
        tileGroup,
        pose,
        pose.tierIndex,
        castleStoneMat,
        forgedIronMat,
        frostStoneMat,
        brazierFlameMatrices,
        brazierDummy,
      );
    }
  }

  slabInst.instanceMatrix.needsUpdate = true;
  if (slabInst.instanceColor) slabInst.instanceColor.needsUpdate = true;
  slabInst.computeBoundingBox();
  slabInst.computeBoundingSphere();

  corbelInst.instanceMatrix.needsUpdate = true;
  if (corbelInst.instanceColor) corbelInst.instanceColor.needsUpdate = true;
  corbelInst.computeBoundingSphere();

  postInst.instanceMatrix.needsUpdate = true;
  if (postInst.instanceColor) postInst.instanceColor.needsUpdate = true;
  postInst.computeBoundingSphere();

  bridgeInst.instanceMatrix.needsUpdate = true;
  if (bridgeInst.instanceColor) bridgeInst.instanceColor.needsUpdate = true;
  bridgeInst.computeBoundingSphere();

  const tileFaceGeo = new THREE.BufferGeometry();
  tileFaceGeo.setAttribute('position', new THREE.BufferAttribute(facePositions, 3));
  tileFaceGeo.setAttribute('normal', new THREE.BufferAttribute(faceNormals, 3));
  tileFaceGeo.setAttribute('uv', new THREE.BufferAttribute(faceUvs, 2));
  const faceColorAttr = new THREE.BufferAttribute(faceColors, 3);
  tileFaceGeo.setAttribute('color', faceColorAttr);
  tileFaceGeo.setIndex(faceIndices);
  const tileFaceMat = new THREE.MeshStandardMaterial({
    map: tileAtlasTex,
    vertexColors: true,
    emissive: 0x1a2636,
    emissiveIntensity: 0.22,
    roughness: 0.36,
    metalness: 0.16,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const tileFaceMesh = new THREE.Mesh(tileFaceGeo, tileFaceMat);
  tileFaceMesh.receiveShadow = true;

  tileGroup.add(slabInst, tileFaceMesh, corbelInst, postInst, bridgeInst);
  tileHitMeshes.push(slabInst);
  scene.add(tileGroup);

  // Instanced warm glowing fire braziers across all archways & milestones
  if (brazierFlameMatrices.length > 0) {
    const flameInst = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1, 0),
      brazierFlameMat,
      brazierFlameMatrices.length,
    );
    brazierFlameMatrices.forEach((m, idx) => flameInst.setMatrixAt(idx, m));
    flameInst.instanceMatrix.needsUpdate = true;
    scene.add(flameInst);
  }

  // ---------------------------------------------------------------------------
  // 6. Tier 5 · Summit Iron-and-Ice Crown Sanctuary (Step 60) + Jagged Snow Peak
  // ---------------------------------------------------------------------------
  const summitGroup = new THREE.Group();
  const summitTile = BOARD_TILES[SUMMIT_TILE_INDEX];

  // Forged-iron & frost-granite stepped circular sanctuary plinth
  const daisRing = new THREE.Mesh(
    new THREE.CylinderGeometry(SUMMIT_DAIS_RADIUS + 0.16, SUMMIT_DAIS_RADIUS + 0.32, 0.34, 24),
    forgedIronMat,
  );
  daisRing.position.y = SUMMIT_DAIS_Y - 0.15;
  daisRing.receiveShadow = true;
  summitGroup.add(daisRing);

  const summitSealMat = new THREE.MeshStandardMaterial({
    map: summitSealTex,
    roughness: 0.3,
    metalness: 0.25,
    emissive: 0x3b82b6,
    emissiveIntensity: 0.18,
  });
  const daisTop = new THREE.Mesh(
    new THREE.CylinderGeometry(SUMMIT_DAIS_RADIUS, SUMMIT_DAIS_RADIUS + 0.06, 0.16, 24),
    [agedBronzeMat, summitSealMat, forgedIronMat],
  );
  daisTop.position.y = SUMMIT_DAIS_Y;
  daisTop.receiveShadow = true;
  daisTop.userData = { tile: summitTile };
  summitGroup.add(daisTop);
  tileHitMeshes.push(daisTop);

  // 6 sculpted Iron-and-Ice Crown Prongs encircling the rear/flank of the sanctuary (open in front!)
  const crownProngAngles = [-2.55, -1.95, -1.35, 1.35, 1.95, 2.55];
  const crownFadeMats: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> = [];
  const summitPeakMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: 0x344e69,
    emissiveIntensity: 0.24,
    roughness: 0.56,
    metalness: 0.05,
    flatShading: true,
    transparent: true,
    opacity: 1,
  });
  crownFadeMats.push(summitPeakMat);

  crownProngAngles.forEach((ang, idx) => {
    const r = SUMMIT_DAIS_RADIUS + 0.06;
    const h = idx === 0 || idx === 5 ? 2.15 : idx === 1 || idx === 4 ? 1.65 : 1.25;
    const prong = new THREE.Mesh(new THREE.ConeGeometry(0.18, h, 5), iceCrystalMat);
    prong.position.set(Math.sin(ang) * r, SUMMIT_DAIS_Y + h * 0.45, Math.cos(ang) * r);
    prong.rotation.z = -Math.sin(ang) * 0.14;
    prong.rotation.x = Math.cos(ang) * 0.14;
    summitGroup.add(prong);
  });

  // Glowing Glacial Crown Core floating behind center of Tile 60
  const summitCoreMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff6ff,
    emissive: 0x67d4ff,
    emissiveIntensity: 1.5,
    roughness: 0.08,
    clearcoat: 1,
    transparent: true,
    opacity: 0.92,
  });
  crownFadeMats.push(summitCoreMat);
  const summitCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), summitCoreMat);
  summitCore.scale.set(0.75, 1.45, 0.75);
  summitCore.position.set(0, SUMMIT_DAIS_Y + 1.55, -0.95);
  summitGroup.add(summitCore);

  // Towering Jagged Alpine Snow Peak Crown positioned strictly BEHIND Tile 60 & upper spiral tiles (zero tile clipping!)
  const mainSnowPeak = new THREE.Mesh(
    createAlpinePeakGeometry(2.35, SPIRE_PEAK_Y - (SUMMIT_DAIS_Y - 0.4), 707, 0.16, '#66819c', '#cde1f2', '#ffffff', 14, 9),
    summitPeakMat,
  );
  mainSnowPeak.position.set(0, SUMMIT_DAIS_Y - 0.4, -4.35);
  mainSnowPeak.castShadow = true;
  summitGroup.add(mainSnowPeak);

  const leftSnowShoulder = new THREE.Mesh(
    createAlpinePeakGeometry(1.72, 4.1, 719, 0.2, '#5a748f', '#bed5ea', '#f7fbff', 11, 7),
    summitPeakMat,
  );
  leftSnowShoulder.position.set(-3.05, SUMMIT_DAIS_Y - 0.55, -3.55);
  summitGroup.add(leftSnowShoulder);

  const rightSnowShoulder = new THREE.Mesh(
    createAlpinePeakGeometry(1.68, 3.85, 733, 0.2, '#5a748f', '#bed5ea', '#f7fbff', 11, 7),
    summitPeakMat,
  );
  rightSnowShoulder.position.set(3.0, SUMMIT_DAIS_Y - 0.55, -3.5);
  summitGroup.add(rightSnowShoulder);

  scene.add(summitGroup);

  // ---------------------------------------------------------------------------
  // 7. Mid-Mountain Cloud Sea + Valley Mist Ribbons
  // ---------------------------------------------------------------------------
  const cloudPuffs: Array<{
    sprite: THREE.Sprite;
    baseAngle: number;
    radius: number;
    baseY: number;
    speed: number;
    phase: number;
    dayColor: THREE.Color;
    nightColor: THREE.Color;
    baseOpacity: number;
  }> = [];

  // 28 drifting valley & cloud-belt puffs (subtle organic mist without obscuring the climbing trail!)
  const initCloudCol = new THREE.Color(initSeason.cloudHex);
  for (let i = 0; i < 28; i++) {
    const isUpperBelt = i >= 16;
    const angle = (i / (isUpperBelt ? 12 : 16)) * Math.PI * 2 + seeded(i * 9.1) * 0.4;
    const radius = isUpperBelt ? 6.6 + seeded(i * 15.7) * 4.4 : 13.5 + seeded(i * 15.7) * 14.5;
    const baseY = isUpperBelt ? 8.3 + seeded(i * 21.3) * 1.5 : 0.35 + seeded(i * 21.3) * 1.6;
    const dayCol = initCloudCol.clone();
    const nightCol = new THREE.Color(isUpperBelt ? '#2c4161' : '#152236');
    const baseOpacity = isUpperBelt ? 0.24 + seeded(i * 33.1) * 0.12 : 0.22 + seeded(i * 33.1) * 0.14;
    const mat = new THREE.SpriteMaterial({
      map: cloudPuffTex,
      color: dayCol.clone().lerp(nightCol, initNight),
      transparent: true,
      opacity: baseOpacity * (1 - initNight * 0.16),
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const sc = isUpperBelt ? 4.8 + seeded(i * 41.3) * 2.2 : 9.0 + seeded(i * 41.3) * 5.2;
    sprite.scale.set(sc * 1.7, sc * 0.58, 1);
    sprite.position.set(Math.sin(angle) * radius, baseY, Math.cos(angle) * radius);
    scene.add(sprite);
    cloudPuffs.push({
      sprite,
      baseAngle: angle,
      radius,
      baseY,
      speed: (isUpperBelt ? 0.028 : 0.014) * (i % 2 === 0 ? 1 : -0.75),
      phase: seeded(i * 51.7) * Math.PI * 2,
      dayColor: dayCol,
      nightColor: nightCol,
      baseOpacity,
    });
  }

  // 2 delicate gossamer cloud wisps around the Zone 2/3 cloudline (no harsh opaque ring!)
  const cloudRibbons: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; speed: number }> = [];
  const ribbonSpecs = [
    { rTop: 5.8, rBot: 6.4, y: 8.65, h: 1.45, op: 0.18, speed: 0.036 },
    { rTop: 12.2, rBot: 14.5, y: 1.25, h: 1.8, op: 0.14, speed: -0.02 },
  ];
  for (const rs of ribbonSpecs) {
    const mat = new THREE.MeshBasicMaterial({
      map: cloudRibbonTex,
      color: initCloudCol.clone().lerp(new THREE.Color(0x23344f), initNight),
      transparent: true,
      opacity: rs.op,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(createWavyRibbonGeometry(rs.rTop, rs.rBot, rs.h, 0.28, 48), mat);
    mesh.position.y = rs.y;
    scene.add(mesh);
    cloudRibbons.push({ mesh, mat, speed: rs.speed });
  }

  // ---------------------------------------------------------------------------
  // 8. Snow Mountain Special Effects (山顶雪山特效: Snowfall + Wind Spindrift + Cold God-Rays)
  // ---------------------------------------------------------------------------
  // 8a. 560 Animated Alpine Snowflakes swirling diagonally in mountain gale
  const snowCount = 560;
  const snowPositions = new Float32Array(snowCount * 3);
  const snowMeta: Array<{
    x: number;
    y: number;
    z: number;
    fallSpeed: number;
    windSpeed: number;
    swirlPhase: number;
    isSummitDense: boolean;
  }> = [];
  for (let i = 0; i < snowCount; i++) {
    const isSummitDense = i < 340;
    const rad = isSummitDense ? seeded(i * 11.3) * 7.2 : 2.5 + seeded(i * 11.3) * 14.5;
    const ang = seeded(i * 17.9) * Math.PI * 2;
    const x = Math.sin(ang) * rad;
    const z = Math.cos(ang) * rad;
    const y = isSummitDense ? 10.2 + seeded(i * 23.1) * 10.6 : 1.0 + seeded(i * 23.1) * 19.5;
    snowMeta.push({
      x,
      y,
      z,
      fallSpeed: 1.05 + seeded(i * 29.7) * 1.45,
      windSpeed: 1.1 + seeded(i * 37.1) * 1.35,
      swirlPhase: seeded(i * 43.3) * Math.PI * 2,
      isSummitDense,
    });
    snowPositions[i * 3] = x;
    snowPositions[i * 3 + 1] = y;
    snowPositions[i * 3 + 2] = z;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowPointMat = new THREE.PointsMaterial({
    size: 0.28,
    color: 0xf0f8ff,
    map: snowTex,
    transparent: true,
    opacity: 0.32 + initSeason.snowIntensity * 0.6,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(snowGeo, snowPointMat));

  // 8b. 5 Wind-Whipped Summit Spindrift Snow Plumes (山巅吹雪旗云)
  const spindriftUniforms = {
    uMap: { value: spindriftTex },
    uTime: { value: 0 },
    uNight: { value: initNight },
    uOpacity: { value: initSeason.spindriftOpacity },
  };
  const spindriftMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: spindriftUniforms,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uNight;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec2 uv = vec2(vUv.x * 1.35 - uTime * 0.28, vUv.y);
        vec4 s = texture2D(uMap, uv);
        float trailFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.25, vUv.x);
        vec3 col = mix(vec3(0.92, 0.97, 1.0), vec3(0.55, 0.76, 0.96), uNight);
        gl_FragColor = vec4(col, s.a * trailFade * 0.68 * uOpacity);
      }
    `,
  });
  const plumeSpecs = [
    { x: 3.1, y: 18.0, z: -2.9, w: 6.8, h: 1.75, rotY: 0.14, rotZ: -0.14 },
    { x: 2.4, y: 16.8, z: -2.2, w: 5.6, h: 1.45, rotY: -0.2, rotZ: -0.1 },
    { x: -0.4, y: 15.8, z: -1.9, w: 5.0, h: 1.35, rotY: 0.26, rotZ: -0.12 },
    { x: 3.5, y: 15.1, z: -1.4, w: 4.8, h: 1.25, rotY: 0.08, rotZ: -0.15 },
    { x: 1.6, y: 13.8, z: 0.8, w: 4.4, h: 1.15, rotY: -0.1, rotZ: -0.08 },
  ];
  for (const ps of plumeSpecs) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(ps.w, ps.h, 8, 1), spindriftMat);
    // Slight wind-billow arc
    const pAttr = plane.geometry.attributes.position;
    for (let k = 0; k < pAttr.count; k++) {
      const px = pAttr.getX(k);
      const bend = Math.sin(((px + ps.w * 0.5) / ps.w) * Math.PI) * 0.45;
      pAttr.setZ(k, bend);
    }
    plane.position.set(ps.x, ps.y, ps.z);
    plane.rotation.set(0, ps.rotY, ps.rotZ);
    scene.add(plane);
  }

  // 8c. Cold Winter Volumetric God-Rays breaking diagonally onto the snow peak
  const godRayMat = new THREE.MeshBasicMaterial({
    map: godRayTex,
    color: 0xcbe6ff,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const godRayCone = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 5.4, 14.5, 24, 1, true), godRayMat);
  godRayCone.position.set(-1.6, 17.4, -1.8);
  godRayCone.rotation.z = -0.34;
  scene.add(godRayCone);

  // 8d. Rising Volcanic Embers (Zone 2) & Glacial Ice Glint Motes (Zone 4)
  const moteCount = 140;
  const motePositions = new Float32Array(moteCount * 3);
  const moteColors = new Float32Array(moteCount * 3);
  const moteMeta: Array<{ angle: number; radius: number; y: number; speedY: number; speedA: number; isEmber: boolean }> = [];
  const cEmber = new THREE.Color('#ff8438');
  const cIceGlint = new THREE.Color('#c8ecff');
  for (let i = 0; i < moteCount; i++) {
    const isEmber = i < 55;
    const y = isEmber ? 6.2 + seeded(i * 6.7) * 3.8 : 11.4 + seeded(i * 6.7) * 7.6;
    const baseR = isEmber ? 3.4 + seeded(i * 11.1) * 2.4 : 1.2 + seeded(i * 11.1) * 3.8;
    const angle = seeded(i * 17.3) * Math.PI * 2;
    moteMeta.push({
      angle,
      radius: baseR,
      y,
      speedY: isEmber ? 0.45 + seeded(i * 23.1) * 0.4 : 0.15 + seeded(i * 23.1) * 0.22,
      speedA: 0.12 + seeded(i * 29.3) * 0.18,
      isEmber,
    });
    motePositions[i * 3] = Math.sin(angle) * baseR;
    motePositions[i * 3 + 1] = y;
    motePositions[i * 3 + 2] = Math.cos(angle) * baseR;
    const col = isEmber ? cEmber : cIceGlint;
    moteColors[i * 3] = col.r;
    moteColors[i * 3 + 1] = col.g;
    moteColors[i * 3 + 2] = col.b;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
  const moteMat = new THREE.PointsMaterial({
    size: 0.24,
    vertexColors: true,
    map: starTex,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(moteGeo, moteMat));

  // 8e. Spring & Summer Rain Streaks (360 crisp diagonal falling rain particles)
  const rainCount = 360;
  const rainPositions = new Float32Array(rainCount * 3);
  const rainMeta: Array<{ x: number; y: number; z: number; speed: number }> = [];
  for (let i = 0; i < rainCount; i++) {
    const rad = 1.5 + seeded(i * 19.3 + 4.1) * 15.0;
    const ang = seeded(i * 27.1 + 1.3) * Math.PI * 2;
    const x = Math.sin(ang) * rad;
    const z = Math.cos(ang) * rad;
    const y = 0.5 + seeded(i * 13.7) * 18.5;
    rainMeta.push({ x, y, z, speed: 12.0 + seeded(i * 31.9) * 6.5 });
    rainPositions[i * 3] = x;
    rainPositions[i * 3 + 1] = y;
    rainPositions[i * 3 + 2] = z;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainPointMat = new THREE.PointsMaterial({
    size: 0.62,
    color: 0xd0eefc,
    map: rainTex,
    transparent: true,
    opacity: initSeason.rainIntensity * 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(rainGeo, rainPointMat));

  // 8f. Autumn Golden & Crimson Falling Leaves (240 swirling windblown maple leaves)
  const leafCount = 240;
  const leafPositions = new Float32Array(leafCount * 3);
  const leafColors = new Float32Array(leafCount * 3);
  const leafMeta: Array<{ x: number; y: number; z: number; fall: number; wind: number; phase: number }> = [];
  const leafPalette = [
    new THREE.Color('#f59e0b'),
    new THREE.Color('#ea580c'),
    new THREE.Color('#dc2626'),
    new THREE.Color('#fbbf24'),
  ];
  for (let i = 0; i < leafCount; i++) {
    const rad = 2.0 + seeded(i * 21.7 + 6.3) * 13.5;
    const ang = seeded(i * 17.3 + 2.9) * Math.PI * 2;
    const x = Math.sin(ang) * rad;
    const z = Math.cos(ang) * rad;
    const y = 0.6 + seeded(i * 29.1) * 12.5;
    leafMeta.push({
      x,
      y,
      z,
      fall: 0.9 + seeded(i * 11.7) * 1.0,
      wind: 1.6 + seeded(i * 37.3) * 1.4,
      phase: seeded(i * 41.1) * Math.PI * 2,
    });
    leafPositions[i * 3] = x;
    leafPositions[i * 3 + 1] = y;
    leafPositions[i * 3 + 2] = z;
    const col = leafPalette[i % leafPalette.length];
    leafColors[i * 3] = col.r;
    leafColors[i * 3 + 1] = col.g;
    leafColors[i * 3 + 2] = col.b;
  }
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.BufferAttribute(leafPositions, 3));
  leafGeo.setAttribute('color', new THREE.BufferAttribute(leafColors, 3));
  const leafPointMat = new THREE.PointsMaterial({
    size: 0.42,
    vertexColors: true,
    map: leafTex,
    transparent: true,
    opacity: initSeason.leafIntensity * 0.92,
    depthWrite: false,
  });
  scene.add(new THREE.Points(leafGeo, leafPointMat));

  // 8g. Summer Storm Distant Lightning Flash Light
  const lightningLight = new THREE.PointLight(0xd8eeff, 0, 58, 1.1);
  lightningLight.position.set(-10, 22, -12);
  scene.add(lightningLight);

  // ---------------------------------------------------------------------------
  // 9. Foreground Rocky Outcrops with 4 Iconic Tabletop Relics (Exact Scheme A Placement)
  // ---------------------------------------------------------------------------
  const propR = 9.05;
  const propY = 0.22;
  const addCragPedestal = (angle: number, scale = 1.0) => {
    const px = Math.sin(angle) * propR;
    const pz = Math.cos(angle) * propR;
    const crag = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95 * scale, 1.48 * scale, 0.92, 9),
      castleStoneMat,
    );
    crag.position.set(px, propY - 0.36, pz);
    crag.rotation.y = angle;
    crag.receiveShadow = true;
    scene.add(crag);
  };

  // 9a. Faceted Icy Sapphire Crystal D20 (front-left crag, θ = -0.58)
  const diceAngle = -0.58;
  addCragPedestal(diceAngle, 1.25);
  const diceBaseY = propY + 0.56;
  const diceMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.54, 0),
    new THREE.MeshPhysicalMaterial({
      color: 0x3b8ec9,
      emissive: 0x154b7a,
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.18,
      clearcoat: 1,
      transparent: true,
      opacity: 0.92,
    }),
  );
  diceMesh.position.set(Math.sin(diceAngle) * propR, diceBaseY, Math.cos(diceAngle) * propR);
  diceMesh.castShadow = true;
  scene.add(diceMesh);

  const diceEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.55, 0)),
    new THREE.LineBasicMaterial({ color: 0xdbeeff, transparent: true, opacity: 0.78 }),
  );
  diceMesh.add(diceEdges);

  const diceNumEl = document.createElement('div');
  diceNumEl.className = 'dice-3d-badge';
  diceNumEl.textContent = String(initialDiceRoll);
  const diceLabel = new CSS2DObject(diceNumEl);
  diceLabel.position.set(0, 0.76, 0);
  diceMesh.add(diceLabel);

  // 9b. 3 Boat-Shaped Gold Sycee Ingots right beside D20 (θ = -0.43)
  const goldAngle = -0.43;
  const syceeMat = new THREE.MeshStandardMaterial({
    color: 0xe6b43c,
    roughness: 0.22,
    metalness: 0.88,
    emissive: 0x4d3006,
    emissiveIntensity: 0.16,
  });
  const syceeGroup = new THREE.Group();
  syceeGroup.position.set(Math.sin(goldAngle) * (propR - 0.12), propY + 0.08, Math.cos(goldAngle) * (propR - 0.12));
  syceeGroup.rotation.y = goldAngle;
  const ingotOffsets: Array<[number, number, number]> = [
    [-0.22, 0.08, 0.08],
    [0.22, 0.08, -0.02],
    [0.0, 0.24, 0.02],
  ];
  for (const [ix, iy, iz] of ingotOffsets) {
    const boat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.14, 12), syceeMat);
    boat.scale.set(1.38, 1, 0.76);
    boat.position.set(ix, iy, iz);
    boat.castShadow = true;
    syceeGroup.add(boat);
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), syceeMat);
    pearl.position.set(ix, iy + 0.08, iz);
    syceeGroup.add(pearl);
  }
  scene.add(syceeGroup);

  // 9c. Weathered Crimson Rotating Alarm Siren (front-right crag, θ = +0.58)
  const sirenAngle = 0.58;
  addCragPedestal(sirenAngle, 1.05);
  const sx = Math.sin(sirenAngle) * propR;
  const sz = Math.cos(sirenAngle) * propR;
  const sirenGroup = new THREE.Group();
  sirenGroup.position.set(sx, propY + 0.08, sz);
  const sirenBase = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.18, 16), forgedIronMat);
  sirenBase.position.y = 0.09;
  sirenGroup.add(sirenBase);
  const sirenDomeMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 0.65,
    roughness: 0.12,
    clearcoat: 1,
    transparent: true,
    opacity: 0.9,
  });
  const sirenDome = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.34, 18), sirenDomeMat);
  sirenDome.position.y = 0.32;
  sirenGroup.add(sirenDome);
  const sirenCap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), sirenDomeMat);
  sirenCap.position.y = 0.49;
  sirenGroup.add(sirenCap);
  scene.add(sirenGroup);

  const sirenLight = new THREE.PointLight(0xff2222, 0.55, 16, 1.3);
  sirenLight.position.set(sx, propY + 1.05, sz);
  scene.add(sirenLight);

  // 9d. Frosted Turquoise Bacardi Breezer Bottle (mid-right rocky ledge, θ = +1.05)
  const bottleAngle = 1.05;
  addCragPedestal(bottleAngle, 0.85);
  const bottleGroup = new THREE.Group();
  bottleGroup.position.set(Math.sin(bottleAngle) * propR, propY + 0.08, Math.cos(bottleAngle) * propR);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x2dd4bf,
    emissive: 0x0d9488,
    emissiveIntensity: 0.3,
    roughness: 0.08,
    clearcoat: 1,
    transparent: true,
    opacity: 0.88,
  });
  const bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.66, 16), glassMat);
  bBody.position.y = 0.33;
  bBody.castShadow = true;
  bottleGroup.add(bBody);
  const bNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.16, 0.28, 14), glassMat);
  bNeck.position.y = 0.8;
  bottleGroup.add(bNeck);
  const bLabel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.184, 0.184, 0.24, 16),
    new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.55 }),
  );
  bLabel.position.y = 0.31;
  bottleGroup.add(bLabel);
  const bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 12), agedBronzeMat);
  bCap.position.y = 0.97;
  bottleGroup.add(bCap);
  scene.add(bottleGroup);

  // Pre-allocated colors for zero-GC per-frame seasonal & diurnal interpolation
  const ribbonDay = new THREE.Color(initSeason.cloudHex);
  const ribbonNight = new THREE.Color(0x23344f);
  const rayDay = new THREE.Color(initSeason.skyBreak);
  const rayNight = new THREE.Color(0x6da6f5);
  const targetSkyZenith = new THREE.Color(initSeason.skyZenith);
  const targetSkyMid = new THREE.Color(initSeason.skyMid);
  const targetSkyHorizon = new THREE.Color(initSeason.skyHorizon);
  const targetSkyBreak = new THREE.Color(initSeason.skyBreak);
  const targetCloud = new THREE.Color(initSeason.cloudHex);
  const targetPineLeaf = new THREE.Color(initSeason.pineLeafHex);
  const targetPineTop = new THREE.Color(initSeason.pineTopHex);
  let curRain = initSeason.rainIntensity;
  let curLeaf = initSeason.leafIntensity;
  let curSnow = initSeason.snowIntensity;
  let curSpindrift = initSeason.spindriftOpacity;
  let curLightningAmt = initSeason.lightningIntensity;

  // Short-map goal dimming across all batched InstancedMeshes, tile face atlas vertices & summit dais
  const lockedSlabCol = new THREE.Color(0x1f2b3a);
  const lockedCorbelCol = new THREE.Color(0x18222e);
  const lockedPostCol = new THREE.Color(0x1a2533);
  const lockedBridgeCol = new THREE.Color(0x192330);
  const summitSealBaseColor = summitSealMat.color.clone();
  const summitSealBaseEmissive = summitSealMat.emissive.clone();
  const summitSealBaseEmissiveInt = summitSealMat.emissiveIntensity;
  let lastAppliedGoalIdx: number | null = null;

  const setGoalTileIndex = (goalIdx: number): void => {
    if (lastAppliedGoalIdx === goalIdx) return;
    lastAppliedGoalIdx = goalIdx;
    const isShort = goalIdx < SUMMIT_TILE_INDEX;

    const cArr = faceColorAttr.array as Float32Array;
    for (let i = 0; i < STEP_COUNT; i++) {
      const locked = i > goalIdx;
      slabInst.setColorAt(i, locked ? lockedSlabCol : slabBaseColors[i]);
      corbelInst.setColorAt(i, locked ? lockedCorbelCol : corbelBaseColors[i]);

      const r = locked ? 0.25 : 1.0;
      const g = locked ? 0.33 : 1.0;
      const b = locked ? 0.44 : 1.0;
      const baseV = i * 4;
      for (let k = 0; k < 4; k++) {
        const vi = (baseV + k) * 3;
        cArr[vi] = r;
        cArr[vi + 1] = g;
        cArr[vi + 2] = b;
      }
    }
    if (slabInst.instanceColor) slabInst.instanceColor.needsUpdate = true;
    if (corbelInst.instanceColor) corbelInst.instanceColor.needsUpdate = true;
    faceColorAttr.needsUpdate = true;

    for (let pi = 0; pi < postTileIndices.length; pi++) {
      const locked = postTileIndices[pi] > goalIdx;
      postInst.setColorAt(pi, locked ? lockedPostCol : postBaseColors[pi]);
    }
    if (postInst.instanceColor) postInst.instanceColor.needsUpdate = true;

    for (let bi = 0; bi < bridgeCount; bi++) {
      const locked = bi >= goalIdx;
      bridgeInst.setColorAt(bi, locked ? lockedBridgeCol : bridgeBaseColors[bi]);
    }
    if (bridgeInst.instanceColor) bridgeInst.instanceColor.needsUpdate = true;

    if (isShort) {
      summitSealMat.transparent = true;
      summitSealMat.opacity = 0.36;
      summitSealMat.color.setHex(0x3a4a5e);
      summitSealMat.emissive.setHex(0x09111e);
      summitSealMat.emissiveIntensity = 0.04;
    } else {
      summitSealMat.transparent = false;
      summitSealMat.opacity = 1;
      summitSealMat.color.copy(summitSealBaseColor);
      summitSealMat.emissive.copy(summitSealBaseEmissive);
      summitSealMat.emissiveIntensity = summitSealBaseEmissiveInt;
    }
    summitSealMat.needsUpdate = true;
    summitCore.visible = !isShort;
  };

  const updateAmbient: SpireSceneHandle['updateAmbient'] = (
    t,
    dt,
    nightFactor,
    camPhi,
    isAlarm,
    isSpinningDice,
    spinRemain,
    seasonSpec,
  ) => {
    const lerpRate = Math.min(1, dt * 1.8);

    // Smoothly morph Sky Dome, Cloud Belt, and Pine Foliage toward current Season!
    targetSkyZenith.set(seasonSpec.skyZenith);
    targetSkyMid.set(seasonSpec.skyMid);
    targetSkyHorizon.set(seasonSpec.skyHorizon);
    targetSkyBreak.set(seasonSpec.skyBreak);
    targetCloud.set(seasonSpec.cloudHex);
    targetPineLeaf.set(seasonSpec.pineLeafHex);
    targetPineTop.set(seasonSpec.pineTopHex);

    skyUniforms.uDayZenith.value.lerp(targetSkyZenith, lerpRate);
    skyUniforms.uDayMid.value.lerp(targetSkyMid, lerpRate);
    skyUniforms.uDayHorizon.value.lerp(targetSkyHorizon, lerpRate);
    skyUniforms.uDayBreak.value.lerp(targetSkyBreak, lerpRate);
    ribbonDay.lerp(targetCloud, lerpRate);
    rayDay.lerp(targetSkyBreak, lerpRate);
    pineLeafMat.color.lerp(targetPineLeaf, lerpRate);
    pineLeafTopMat.color.lerp(targetPineTop, lerpRate);

    curRain += (seasonSpec.rainIntensity - curRain) * lerpRate;
    curLeaf += (seasonSpec.leafIntensity - curLeaf) * lerpRate;
    curSnow += (seasonSpec.snowIntensity - curSnow) * lerpRate;
    curSpindrift += (seasonSpec.spindriftOpacity - curSpindrift) * lerpRate;
    curLightningAmt += (seasonSpec.lightningIntensity - curLightningAmt) * lerpRate;

    // Periodic dramatic double-flash lightning during Summer Thunderstorms
    let lightningFlash = 0;
    if (curLightningAmt > 0.05) {
      const cycle = t % 6.8;
      if (cycle < 0.14) lightningFlash = 1.0;
      else if (cycle > 0.24 && cycle < 0.34) lightningFlash = 0.65;
      lightningFlash *= curLightningAmt;
    }
    skyUniforms.uLightning.value = lightningFlash;
    lightningLight.intensity = lightningFlash * 16.0;

    skyUniforms.uNight.value = nightFactor;
    skyUniforms.uTime.value = t;
    magmaUniforms.uTime.value = t;
    magmaUniforms.uNight.value = nightFactor;
    spindriftUniforms.uTime.value = t;
    spindriftUniforms.uNight.value = nightFactor;

    // Gracefully soften snow peaks & god-rays in steep top-down view so Tile 60 stays crisp
    const topFade = Math.max(0.14, Math.min(1, (camPhi - 0.32) / 0.42));
    spindriftUniforms.uOpacity.value = (0.35 + 0.65 * topFade) * curSpindrift;
    const peakOpacity = Math.max(0.32, Math.min(1, (camPhi - 0.26) / 0.38));
    summitPeakMat.opacity = peakOpacity;
    summitPeakMat.depthWrite = peakOpacity > 0.88;

    // Gentle shimmer scroll on frozen glacial cascades
    wfMatA.uniforms.uOffsetY.value += dt * 0.22;
    wfMatA.uniforms.uNight.value = nightFactor;

    // Drift & tint valley mist & upper cloud belt
    for (const cp of cloudPuffs) {
      const a = cp.baseAngle + t * cp.speed;
      cp.sprite.position.set(
        Math.sin(a) * cp.radius,
        cp.baseY + Math.sin(t * 0.32 + cp.phase) * 0.16,
        Math.cos(a) * cp.radius,
      );
      cp.dayColor.lerp(targetCloud, lerpRate * 0.6);
      cp.sprite.material.color.lerpColors(cp.dayColor, cp.nightColor, nightFactor);
      cp.sprite.material.opacity = cp.baseOpacity * (1 - nightFactor * 0.16);
    }

    for (const cr of cloudRibbons) {
      cr.mesh.rotation.y += cr.speed * dt;
      cr.mat.color.lerpColors(ribbonDay, ribbonNight, nightFactor);
    }

    // Sway medieval war banners
    for (const b of banners) {
      b.mesh.rotation.z = Math.sin(t * (2.4 + curLeaf * 1.4) + b.phase) * (0.1 + curLeaf * 0.06);
    }

    // Pulse Summit Ice Crystal Core & Volumetric God-Rays
    summitCore.rotation.y = t * 0.55;
    summitCore.position.y = SUMMIT_DAIS_Y + 1.55 + Math.sin(t * 1.9) * 0.12;
    summitCoreMat.emissiveIntensity = 1.35 + Math.sin(t * 2.6) * 0.35 + nightFactor * 0.55;

    godRayCone.rotation.y = t * 0.04;
    godRayMat.color.lerpColors(rayDay, rayNight, nightFactor);
    godRayMat.opacity = (0.13 + Math.sin(t * 0.8) * 0.025) * topFade;

    // Flicker campfires, castle braziers, magma glow & night stars
    starMat.opacity = 0.12 + nightFactor * 0.82 + Math.sin(t * 1.4) * 0.04;
    brazierFlameMat.emissiveIntensity = 1.9 + nightFactor * 1.4 + Math.sin(t * 7.5) * 0.35;
    windowMat.emissiveIntensity = 0.85 + nightFactor * 1.45 + Math.sin(t * 3.1) * 0.14;
    campFireMesh.scale.y = 1.35 + Math.sin(t * 9.2) * 0.2;
    campLight.intensity = 2.4 + nightFactor * 1.8 + Math.sin(t * 8.5) * 0.45;
    for (const bl of brazierLights) {
      bl.light.intensity = bl.baseInt * (1 + nightFactor * 0.75) + Math.sin(t * 6.4 + bl.phase) * 0.4;
    }

    // Animate 560 alpine snowflakes (Summit snow ALWAYS active; expands to full-mountain blizzard in Winter!)
    snowPointMat.opacity = 0.32 + curSnow * 0.6;
    const sArr = snowGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < snowCount; i++) {
      const sm = snowMeta[i];
      sm.y -= sm.fallSpeed * (0.7 + curSnow * 0.65) * dt;
      sm.x += (sm.windSpeed * (0.65 + curSnow * 0.6) + Math.sin(t * 1.3 + sm.swirlPhase) * 0.45) * dt;
      sm.z += Math.cos(t * 0.9 + sm.swirlPhase) * 0.32 * dt;
      const minY = sm.isSummitDense ? 10.6 : curSnow > 0.6 ? 0.4 : 11.2;
      const bound = sm.isSummitDense ? 7.8 : 16.5;
      if (sm.y < minY) {
        sm.y = sm.isSummitDense ? 20.6 : 20.2;
        sm.x = (seeded(i * 19.1 + Math.floor(t)) - 0.5) * bound * 2 - 2.2;
      }
      if (sm.x > bound) sm.x = -bound;
      sArr[i * 3] = sm.x;
      sArr[i * 3 + 1] = sm.y;
      sArr[i * 3 + 2] = sm.z;
    }
    snowGeo.attributes.position.needsUpdate = true;

    // Animate Spring / Summer diagonal rain streaks
    rainPointMat.opacity = curRain * 0.62;
    if (curRain > 0.02) {
      const rArr = rainGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < rainCount; i++) {
        const rm = rainMeta[i];
        rm.y -= rm.speed * dt;
        rm.x += rm.speed * 0.16 * dt;
        if (rm.y < 0.2) {
          rm.y = 18.8;
          rm.x = (seeded(i * 23.7 + Math.floor(t * 2)) - 0.5) * 28.0;
        }
        rArr[i * 3] = rm.x;
        rArr[i * 3 + 1] = rm.y;
        rArr[i * 3 + 2] = rm.z;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    // Animate Autumn swirling golden/crimson falling leaves
    leafPointMat.opacity = curLeaf * 0.92;
    if (curLeaf > 0.02) {
      const lArr = leafGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < leafCount; i++) {
        const lm = leafMeta[i];
        lm.y -= lm.fall * dt;
        lm.x += (lm.wind + Math.sin(t * 2.2 + lm.phase) * 0.85) * dt;
        lm.z += Math.cos(t * 1.7 + lm.phase) * 0.65 * dt;
        if (lm.y < 0.2) {
          lm.y = 12.8;
          lm.x = (seeded(i * 17.3 + Math.floor(t)) - 0.5) * 24.0 - 4.0;
        }
        if (lm.x > 16) lm.x = -16;
        lArr[i * 3] = lm.x;
        lArr[i * 3 + 1] = lm.y;
        lArr[i * 3 + 2] = lm.z;
      }
      leafGeo.attributes.position.needsUpdate = true;
    }

    // Animate rising volcanic embers (Zone 2) & glacial diamond dust (Zone 4)
    const mArr = moteGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < moteCount; i++) {
      const m = moteMeta[i];
      m.y += m.speedY * dt;
      m.angle += m.speedA * dt;
      if (m.isEmber && m.y > 10.2) m.y = 6.2;
      if (!m.isEmber && m.y > 19.6) m.y = 11.4;
      const r = m.radius * (0.88 + 0.12 * Math.sin(t * 1.2 + i));
      mArr[i * 3] = Math.sin(m.angle) * r;
      mArr[i * 3 + 1] = m.y;
      mArr[i * 3 + 2] = Math.cos(m.angle) * r;
    }
    moteGeo.attributes.position.needsUpdate = true;

    // Red alarm siren strobe
    if (isAlarm) {
      sirenLight.intensity = 8.5 + Math.sin(t * 28) * 4.0;
      sirenLight.position.x = sx + Math.cos(t * 14) * 0.48;
      sirenLight.position.z = sz + Math.sin(t * 14) * 0.48;
      sirenDomeMat.emissiveIntensity = 3.4 + Math.sin(t * 28) * 1.2;
    } else {
      sirenLight.intensity += (0.55 - sirenLight.intensity) * 0.1;
      sirenDomeMat.emissiveIntensity += ((0.6 + nightFactor * 0.55) - sirenDomeMat.emissiveIntensity) * 0.1;
    }

    // Crystal D20 tumble
    if (isSpinningDice) {
      diceMesh.rotation.x += 0.24;
      diceMesh.rotation.y += 0.31;
      diceMesh.position.y = diceBaseY + Math.abs(Math.sin(spinRemain * Math.PI * 2.5)) * 1.15 * spinRemain;
    } else {
      diceMesh.rotation.y += 0.006;
      diceMesh.position.y += (diceBaseY - diceMesh.position.y) * 0.15;
    }
  };

  return {
    tileHitMeshes,
    occluderMeshes,
    brassMat: agedBronzeMat,
    diceMesh,
    diceNumEl,
    textures,
    setGoalTileIndex,
    updateAmbient,
  };
}
