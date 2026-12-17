import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { BOARD_TILES, SUMMIT_TILE_INDEX } from '@cataclysm/shared';
import {
  ARCHWAY_TILE_INDICES,
  ASTROLABE_INNER_RADIUS,
  ASTROLABE_OUTER_RADIUS,
  ASTROLABE_Y,
  BOARD_PALETTE,
  SPIRE_TIERS,
  SUMMIT_DAIS_RADIUS,
  SUMMIT_DAIS_Y,
  spireCoreRadius,
  tileWorldPose,
} from './themes';
import {
  createCloudPuffTexture,
  createCloudRibbonTexture,
  createGodRayTexture,
  createStarSpriteTexture,
  createStoneBumpTexture,
  createSummitSealTexture,
  createTileFaceTexture,
  createWaterfallTexture,
  createWoodRingTexture,
} from './spireTextures';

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
    const waveR = Math.sin(a * 4 + 1.1) * 0.14;
    const scaleR = r > 0.001 ? (r + waveR) / r : 1;
    pos.setXYZ(i, x * scaleR, y + waveY, z * scaleR);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Curved waterfall ribbon hugging the cliff radius down to `yEnd`. */
function createWaterfallRibbon(
  angle: number,
  yTop: number,
  yBottom: number,
  width: number,
  outwardBoost: number,
  freeFall: boolean,
): THREE.BufferGeometry {
  const segs = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);
  const tx = cosA;
  const tz = -sinA;

  for (let i = 0; i <= segs; i++) {
    const v = i / segs; // 0 = top, 1 = bottom
    const y = yTop + (yBottom - yTop) * v;
    let r: number;
    if (freeFall) {
      r = 4.42 + outwardBoost + Math.pow(v, 0.72) * 0.58;
    } else {
      r = spireCoreRadius(y) + outwardBoost + Math.sin(v * Math.PI) * 0.08;
    }
    const halfW = width * 0.5 * (0.86 + v * 0.34);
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

/** Sculpted faceted cliff drum with vertical vertex-color gradient and deterministic organic jitter. */
function createSculptedDrumGeometry(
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
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, height, radialSegs, heightSegs, false);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cDark = new THREE.Color(darkHex);
  const cMid = new THREE.Color(midHex);
  const cLight = new THREE.Color(lightHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const ny = (y + height / 2) / height; // 0 bottom -> 1 top
    if (r > 0.05) {
      // Quantize angle so seam vertices share identical displacement (no cracks!)
      const a = Math.atan2(x, z);
      const bin = Math.round(((a + Math.PI) / (Math.PI * 2)) * radialSegs) % radialSegs;
      const row = Math.round(ny * heightSegs);
      const n1 = seeded(seedOffset + bin * 13.7 + row * 7.3) - 0.5;
      const n2 = Math.sin(bin * 2.1 + seedOffset) * 0.25;
      const edgeFade = Math.sin(Math.min(1, Math.max(0, ny)) * Math.PI);
      const disp = (n1 + n2 * 0.45) * roughnessAmp * (0.45 + 0.55 * edgeFade);
      const targetR = Math.max(0.15, r + disp);
      const factor = targetR / r;
      pos.setXYZ(i, x * factor, y, z * factor);

      const shadeJitter = (seeded(seedOffset * 3 + bin * 5.1 + row * 19.3) - 0.5) * 0.14;
      const t = Math.max(0, Math.min(1, ny + shadeJitter));
      if (t < 0.5) tmp.lerpColors(cDark, cMid, t * 2);
      else tmp.lerpColors(cMid, cLight, (t - 0.5) * 2);
    } else {
      tmp.copy(ny > 0.5 ? cLight : cDark);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Add a tiny recessed arched sanctuary doorway flush against a cliff drum at angle & base height. */
function addCliffPortal(
  parent: THREE.Group,
  angle: number,
  radius: number,
  yBottom: number,
  scale: number,
  frameMat: THREE.Material,
  doorMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(Math.sin(angle) * radius, yBottom, Math.cos(angle) * radius);
  g.rotation.y = angle;

  const w = 0.52 * scale;
  const h = 0.62 * scale;
  const depth = 0.14 * scale;

  const arch = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.54, w * 0.54, depth, 14), frameMat);
  arch.rotation.x = Math.PI / 2;
  arch.position.set(0, h, 0);
  g.add(arch);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(w * 1.12, h, depth), frameMat);
  frame.position.set(0, h / 2, 0);
  g.add(frame);

  const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.92, depth * 0.4), doorMat);
  door.position.set(0, h * 0.46, depth * 0.36);
  g.add(door);

  const doorTop = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.36, w * 0.36, depth * 0.4, 12), doorMat);
  doorTop.rotation.x = Math.PI / 2;
  doorTop.position.set(0, h * 0.94, depth * 0.36);
  g.add(doorTop);

  // Twin side pilasters
  for (const dir of [-1, 1]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, h * 1.05, depth * 1.2), frameMat);
    pil.position.set(dir * w * 0.48, h * 0.52, depth * 0.08);
    g.add(pil);
  }
  parent.add(g);
}

/** Add a delicate miniature archway spanning radially across a spiral stepping tile. */
function addTrackArchway(
  parent: THREE.Group,
  pose: ReturnType<typeof tileWorldPose>,
  stoneMat: THREE.Material,
  brassMat: THREE.Material,
  lanternMatrices: THREE.Matrix4[],
  lanternDummy: THREE.Object3D,
): void {
  const g = new THREE.Group();
  g.position.set(pose.x, pose.y + 0.11, pose.z);
  g.rotation.y = pose.angle;
  const s = pose.scale;
  const spanHalf = 0.46 * s;
  const colH = 0.92 * s;

  for (const dir of [-1, 1]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.16 * s, 0.16 * s, 0.16 * s), brassMat);
    plinth.position.set(0, 0.08 * s, dir * spanHalf);
    plinth.castShadow = true;
    g.add(plinth);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.052 * s, 0.064 * s, colH, 10), stoneMat);
    col.position.set(0, 0.16 * s + colH / 2, dir * spanHalf);
    col.castShadow = true;
    g.add(col);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.15 * s, 0.09 * s, 0.15 * s), brassMat);
    cap.position.set(0, 0.16 * s + colH, dir * spanHalf);
    g.add(cap);
  }

  // Semicircular arch spanning along local Z (radially across the path)
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(spanHalf, 0.056 * s, 8, 20, Math.PI),
    stoneMat,
  );
  arch.rotation.y = Math.PI / 2;
  arch.position.set(0, 0.16 * s + colH, 0);
  arch.castShadow = true;
  g.add(arch);

  const trimArch = new THREE.Mesh(
    new THREE.TorusGeometry(spanHalf + 0.03 * s, 0.024 * s, 6, 20, Math.PI),
    brassMat,
  );
  trimArch.rotation.y = Math.PI / 2;
  trimArch.position.set(0, 0.16 * s + colH, 0);
  g.add(trimArch);

  const keystone = new THREE.Mesh(new THREE.ConeGeometry(0.065 * s, 0.19 * s, 4), brassMat);
  keystone.position.set(0, 0.16 * s + colH + spanHalf + 0.1 * s, 0);
  g.add(keystone);

  // Add warm hanging lantern on the outer pillar
  const outerWorld = new THREE.Vector3(0.08 * s, 0.16 * s + colH - 0.18 * s, spanHalf + 0.08 * s);
  outerWorld.applyAxisAngle(new THREE.Vector3(0, 1, 0), pose.angle);
  outerWorld.add(new THREE.Vector3(pose.x, pose.y + 0.11, pose.z));
  lanternDummy.position.copy(outerWorld);
  lanternDummy.scale.setScalar(s * 0.92);
  lanternDummy.updateMatrix();
  lanternMatrices.push(lanternDummy.matrix.clone());

  parent.add(g);
}

interface CloudPuffRecord {
  sprite: THREE.Sprite;
  baseAngle: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
  dayColor: THREE.Color;
  nightColor: THREE.Color;
  baseOpacity: number;
}

export interface SpireSceneHandle {
  tileHitMeshes: THREE.Mesh[];
  occluderMeshes: THREE.Object3D[];
  brassMat: THREE.MeshStandardMaterial;
  diceMesh: THREE.Mesh;
  diceNumEl: HTMLDivElement;
  textures: THREE.Texture[];
  updateAmbient: (
    t: number,
    dt: number,
    nightFactor: number,
    camPhi: number,
    isAlarm: boolean,
    isSpinningDice: boolean,
    spinRemain: number,
  ) => void;
}

export function buildSokaizanSpire(scene: THREE.Scene, initialDiceRoll: number): SpireSceneHandle {
  const textures: THREE.Texture[] = [];
  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    textures.push(tex);
    return tex;
  };

  const woodTex = trackTex(createWoodRingTexture());
  const stoneBump = trackTex(createStoneBumpTexture());
  const cloudPuffTex = trackTex(createCloudPuffTexture());
  const cloudRibbonTex = trackTex(createCloudRibbonTexture());
  const waterfallTexA = trackTex(createWaterfallTexture());
  const waterfallTexB = trackTex(createWaterfallTexture());
  waterfallTexB.repeat.set(1, 1.5);
  const starTex = trackTex(createStarSpriteTexture());
  const godRayTex = trackTex(createGodRayTexture());
  const summitSealTex = trackTex(createSummitSealTexture());

  const occluderMeshes: THREE.Object3D[] = [];
  const tileHitMeshes: THREE.Mesh[] = [];

  // Shared PBR materials
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe6b85c,
    roughness: 0.28,
    metalness: 0.82,
    emissive: 0x3b2406,
    emissiveIntensity: 0.12,
  });
  const darkBronzeMat = new THREE.MeshStandardMaterial({
    color: 0x6f5128,
    roughness: 0.42,
    metalness: 0.72,
  });
  const ivoryMarbleMat = new THREE.MeshStandardMaterial({
    color: 0xf0e7d4,
    roughness: 0.46,
    metalness: 0.06,
    bumpMap: stoneBump,
    bumpScale: 0.025,
  });
  const warmStoneMat = new THREE.MeshStandardMaterial({
    color: 0xd5c5a8,
    roughness: 0.58,
    metalness: 0.06,
    bumpMap: stoneBump,
    bumpScale: 0.035,
  });
  const doorWoodMat = new THREE.MeshStandardMaterial({
    color: 0x452a19,
    roughness: 0.72,
    metalness: 0.14,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xffe49e,
    emissive: 0xffa73b,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfff0b8,
    emissive: 0xff9f2e,
    emissiveIntensity: 1.55,
    roughness: 0.18,
  });

  // ---------------------------------------------------------------------------
  // 1. Twilight / Astral SkyDome (custom smooth gradient + warm sun glow + wispy cloud strata)
  // ---------------------------------------------------------------------------
  const skyUniforms = {
    uNight: { value: 0 },
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.9, 0.08, -0.42).normalize() },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(96, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNight;
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec3 vDir;

        float waveNoise(vec2 p) {
          float n = sin(p.x * 2.1 + uTime * 0.02) * cos(p.y * 1.9 - uTime * 0.015);
          n += 0.5 * sin(p.x * 4.7 - p.y * 3.1 + 1.4);
          n += 0.25 * cos(p.x * 8.3 + p.y * 6.4 - 0.8);
          return n * 0.5 + 0.5;
        }

        void main() {
          vec3 d = normalize(vDir);
          float y = d.y;

          // Day: deep royal twilight sapphire zenith dropping to warm golden-peach horizon
          vec3 dayZenith = vec3(0.065, 0.105, 0.265);
          vec3 dayMid    = vec3(0.18, 0.22, 0.42);
          vec3 dayHoriz  = vec3(0.68, 0.50, 0.44);
          vec3 dayAbyss  = vec3(0.055, 0.068, 0.18);

          // Night: deep starry astral indigo sky
          vec3 nightZenith = vec3(0.02, 0.03, 0.095);
          vec3 nightMid    = vec3(0.065, 0.085, 0.23);
          vec3 nightHoriz  = vec3(0.14, 0.19, 0.39);
          vec3 nightAbyss  = vec3(0.012, 0.016, 0.055);

          vec3 zenith = mix(dayZenith, nightZenith, uNight);
          vec3 mid    = mix(dayMid, nightMid, uNight);
          vec3 horiz  = mix(dayHoriz, nightHoriz, uNight);
          vec3 abyss  = mix(dayAbyss, nightAbyss, uNight);

          vec3 col;
          if (y >= 0.0) {
            float t1 = smoothstep(0.0, 0.16, y);
            float t2 = smoothstep(0.12, 0.52, y);
            col = mix(horiz, mid, t1);
            col = mix(col, zenith, t2);
          } else {
            float tb = smoothstep(0.0, -0.38, y);
            col = mix(horiz * 0.62, abyss, tb);
          }

          // Focused warm golden sunset glow tucked low on the left horizon (keeps upper sky rich dark blue)
          float sunAmt = max(0.0, dot(d, normalize(uSunDir)));
          float horizMask = smoothstep(0.42, -0.05, y);
          vec3 daySunCol = vec3(0.98, 0.72, 0.38);
          vec3 nightSunCol = vec3(0.36, 0.54, 0.88);
          vec3 sunCol = mix(daySunCol, nightSunCol, uNight);
          col += sunCol * pow(sunAmt, 7.5) * horizMask * mix(0.48, 0.24, uNight);
          col += vec3(1.0, 0.88, 0.62) * pow(sunAmt, 28.0) * horizMask * mix(0.38, 0.14, uNight);

          // Soft painted high-altitude twilight cloud strata
          if (y > -0.08 && y < 0.55) {
            vec2 uv = d.xz / (abs(y) + 0.38);
            float c = waveNoise(uv * 1.15);
            float band = smoothstep(0.46, 0.84, c) * smoothstep(-0.08, 0.08, y) * smoothstep(0.52, 0.16, y);
            vec3 cloudLit = mix(vec3(0.88, 0.66, 0.50), vec3(0.24, 0.32, 0.56), uNight);
            vec3 cloudShd = mix(vec3(0.28, 0.28, 0.48), vec3(0.09, 0.12, 0.26), uNight);
            col = mix(col, mix(cloudShd, cloudLit, pow(sunAmt, 1.8)), band * 0.28);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  scene.add(skyDome);

  // ---------------------------------------------------------------------------
  // 2. Twinkling Starfield (Zenith sky + Deep starry abyss visible inside astrolabe ring)
  // ---------------------------------------------------------------------------
  const starCount = 680;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  const starPalette = [
    new THREE.Color(0xfff6dc),
    new THREE.Color(0xcce4ff),
    new THREE.Color(0xffe1a6),
    new THREE.Color(0xe6d4ff),
  ];
  for (let i = 0; i < starCount; i++) {
    const isAbyss = i < 240;
    const a = seeded(i * 3.1) * Math.PI * 2;
    if (isAbyss) {
      const r = seeded(i * 5.7) * 28;
      const y = -4.5 - seeded(i * 9.3) * 24;
      starPos[i * 3] = Math.sin(a) * r;
      starPos[i * 3 + 1] = y;
      starPos[i * 3 + 2] = Math.cos(a) * r;
    } else {
      const r = 42 + seeded(i * 7.9) * 34;
      const elev = 0.08 + seeded(i * 11.3) * 0.88;
      const y = r * elev;
      const hr = Math.sqrt(Math.max(1, r * r - y * y));
      starPos[i * 3] = Math.sin(a) * hr;
      starPos[i * 3 + 1] = y;
      starPos[i * 3 + 2] = Math.cos(a) * hr;
    }
    const c = starPalette[i % starPalette.length];
    starCol[i * 3] = c.r;
    starCol[i * 3 + 1] = c.g;
    starCol[i * 3 + 2] = c.b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({
    size: 0.42,
    map: starTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  scene.add(starPoints);

  // ---------------------------------------------------------------------------
  // 3. Outer Billowing Cloud-Sea Basin + High Flanking Sunset Clouds
  // ---------------------------------------------------------------------------
  const cloudPuffs: CloudPuffRecord[] = [];
  const sunDir2D = new THREE.Vector2(-0.82, -0.57).normalize();
  const addCloudPuff = (
    angle: number,
    radius: number,
    y: number,
    scaleX: number,
    scaleY: number,
    opacity: number,
    speed: number,
    seed: number,
    warmBias = 0,
  ) => {
    const dirDot = Math.sin(angle) * sunDir2D.x + Math.cos(angle) * sunDir2D.y;
    const sunMix = Math.max(0, Math.min(1, dirDot * 0.55 + 0.46 + warmBias));
    const dayColor = new THREE.Color(0x525682).lerp(new THREE.Color(0xe6b584), sunMix);
    const nightColor = new THREE.Color(0x131838).lerp(new THREE.Color(0x34467c), sunMix);
    const mat = new THREE.SpriteMaterial({
      map: cloudPuffTex,
      color: dayColor.clone(),
      transparent: true,
      opacity,
      depthWrite: false,
      fog: true,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
    sprite.scale.set(scaleX, scaleY, 1);
    scene.add(sprite);
    cloudPuffs.push({
      sprite,
      baseAngle: angle,
      radius,
      baseY: y,
      speed,
      phase: seeded(seed) * Math.PI * 2,
      dayColor,
      nightColor,
      baseOpacity: opacity,
    });
  };

  // Inner abyssal cloud rim right outside the astrolabe ring
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + (seeded(i * 4.1) - 0.5) * 0.2;
    const r = 10.6 + seeded(i * 8.3) * 5.8;
    const y = -2.2 + seeded(i * 12.7) * 3.1;
    const sx = 6.5 + seeded(i * 16.9) * 4.8;
    addCloudPuff(a, r, y, sx, sx * 0.56, 0.72, 0.008 + seeded(i) * 0.006, i + 100);
  }
  // Wide distant billowing sea of clouds (kept low so the summit temple & rainbow halo stand against rich sapphire sky)
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + (seeded(i * 6.2) - 0.5) * 0.18;
    const r = 19.5 + seeded(i * 14.5) * 14.5;
    const y = -4.2 + seeded(i * 18.1) * 4.2;
    const sx = 12.5 + seeded(i * 22.4) * 8.5;
    addCloudPuff(a, r, y, sx, sx * 0.52, 0.58, 0.005 + seeded(i * 2) * 0.004, i + 200);
  }
  // Deep hazy abyss clouds directly below the floating mountain (framed softly inside the ring)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + seeded(i * 3.9);
    const r = 2.8 + seeded(i * 9.1) * 5.5;
    const y = -5.6 - seeded(i * 11.4) * 2.8;
    const sx = 6.2 + seeded(i * 13.7) * 3.8;
    addCloudPuff(a, r, y, sx, sx * 0.55, 0.34, -0.009, i + 260, -0.15);
  }
  // Low flanking sunset cumulus silhouettes along the mid-horizon (never crowding the top zenith/title)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.35;
    const r = 31 + seeded(i * 19.2) * 12;
    const y = 0.2 + seeded(i * 23.6) * 3.2;
    const sx = 13 + seeded(i * 27.1) * 6;
    addCloudPuff(a, r, y, sx, sx * 0.44, 0.34, 0.003, i + 300, 0.04);
  }

  // 3 graceful mid-spire drifting cloud ribbon rings (iconic scale cue!)
  const cloudRibbons: Array<{ mesh: THREE.Mesh; speed: number; mat: THREE.MeshBasicMaterial }> = [];
  const ribbonSpecs: Array<[number, number, number, number, number, number]> = [
    [2.75, 5.15, 4.95, 1.45, 0.055, 0.56],
    [5.85, 3.62, 3.48, 1.25, -0.072, 0.52],
    [8.95, 2.55, 2.38, 1.05, 0.095, 0.48],
  ];
  ribbonSpecs.forEach(([y, rTop, rBot, h, speed, opacity], idx) => {
    const mat = new THREE.MeshBasicMaterial({
      map: cloudRibbonTex,
      color: 0xfff3e0,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(createWavyRibbonGeometry(rTop, rBot, h, 0.24), mat);
    mesh.position.y = y;
    mesh.rotation.y = idx * 1.9;
    scene.add(mesh);
    cloudRibbons.push({ mesh, speed, mat });
  });
  // Soft tiny trailing wispy cloud puffs clinging to the mid-spire ribbons
  for (let i = 0; i < 12; i++) {
    const band = i % 3;
    const y = [2.65, 5.75, 8.9][band] + (seeded(i * 7.1) - 0.5) * 0.55;
    const r = [4.98, 3.56, 2.48][band] + (seeded(i * 9.4) - 0.5) * 0.25;
    const a = (i / 12) * Math.PI * 2 + seeded(i * 5.2) * 0.6;
    const sx = [2.4, 2.0, 1.6][band];
    addCloudPuff(a, r, y, sx, sx * 0.55, 0.4, (band % 2 === 0 ? 1 : -1) * 0.048, i + 400, 0.22);
  }

  // ---------------------------------------------------------------------------
  // 4. Recessed Brass-and-Walnut Astrolabe Compass Ring + 4 Catenary Anchor Chains
  // ---------------------------------------------------------------------------
  const astrolabeGroup = new THREE.Group();
  astrolabeGroup.position.y = ASTROLABE_Y;

  const rIn = ASTROLABE_INNER_RADIUS;
  const rOut = ASTROLABE_OUTER_RADIUS;
  const ringProfile = [
    new THREE.Vector2(rIn + 0.08, -0.34),
    new THREE.Vector2(rOut - 0.08, -0.34),
    new THREE.Vector2(rOut, -0.18),
    new THREE.Vector2(rOut, 0.18),
    new THREE.Vector2(rOut - 0.14, 0.28),
    new THREE.Vector2(rIn + 0.14, 0.28),
    new THREE.Vector2(rIn, 0.18),
    new THREE.Vector2(rIn, -0.18),
    new THREE.Vector2(rIn + 0.08, -0.34),
  ];
  const walnutRingMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.58,
    metalness: 0.12,
  });
  const walnutRing = new THREE.Mesh(new THREE.LatheGeometry(ringProfile, 72), walnutRingMat);
  walnutRing.receiveShadow = true;
  walnutRing.castShadow = true;
  astrolabeGroup.add(walnutRing);

  // Gleaming beveled brass rails & inlaid compass circles
  const railSpecs: Array<[number, number, number]> = [
    [rIn, 0.095, 0.22],
    [rIn + 0.26, 0.04, 0.29],
    [(rIn + rOut) / 2, 0.032, 0.29],
    [rOut - 0.26, 0.04, 0.29],
    [rOut, 0.11, 0.22],
    [rOut + 0.06, 0.06, 0.0],
  ];
  for (const [rad, tube, y] of railSpecs) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(rad, tube, 10, 72), brassMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = y;
    astrolabeGroup.add(rail);
  }

  // 72 engraved brass degree tick marks around the top face
  const tickGeo = new THREE.BoxGeometry(0.035, 0.024, 0.24);
  const tickInst = new THREE.InstancedMesh(tickGeo, brassMat, 72);
  const dummy = new THREE.Object3D();
  const rMid = (rIn + rOut) / 2;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const isMajor = i % 9 === 0;
    dummy.position.set(Math.sin(a) * rMid, 0.295, Math.cos(a) * rMid);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(isMajor ? 2.1 : 1, 1, isMajor ? 2.6 : 1);
    dummy.updateMatrix();
    tickInst.setMatrixAt(i, dummy.matrix);
  }
  tickInst.instanceMatrix.needsUpdate = true;
  astrolabeGroup.add(tickInst);

  // 8 sculpted compass-rose pointer spikes
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const isCardinal = i % 2 === 0;
    const len = isCardinal ? 0.92 : 0.56;
    const spikeOut = new THREE.Mesh(new THREE.ConeGeometry(isCardinal ? 0.34 : 0.22, len, 4), brassMat);
    spikeOut.position.set(Math.sin(a) * (rOut + len * 0.42), 0.16, Math.cos(a) * (rOut + len * 0.42));
    spikeOut.rotation.set(Math.PI / 2, 0, -a);
    spikeOut.scale.set(1, 1, 0.38);
    astrolabeGroup.add(spikeOut);

    if (isCardinal) {
      const spikeIn = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 4), brassMat);
      spikeIn.position.set(Math.sin(a) * (rIn - 0.32), 0.18, Math.cos(a) * (rIn - 0.32));
      spikeIn.rotation.set(-Math.PI / 2, 0, a);
      spikeIn.scale.set(1, 1, 0.36);
      astrolabeGroup.add(spikeIn);

      // Decorative brass boss on the cardinal ring axis
      const boss = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 1.38), brassMat);
      boss.position.set(Math.sin(a) * rMid, 0.29, Math.cos(a) * rMid);
      boss.rotation.y = a;
      astrolabeGroup.add(boss);
    }
  }
  scene.add(astrolabeGroup);

  // 4 heavy catenary bronze anchor chains connecting the astrolabe ring to the floating Tier 1 cliff
  const chainAngles = [-2.35, -0.88, 0.88, 2.35];
  const linksPerChain = 18;
  const linkGeo = new THREE.TorusGeometry(0.098, 0.032, 7, 14);
  linkGeo.scale(0.68, 1.18, 0.85);
  const chainInst = new THREE.InstancedMesh(linkGeo, darkBronzeMat, chainAngles.length * linksPerChain);
  chainInst.castShadow = true;
  let linkIdx = 0;
  const upVec = new THREE.Vector3(0, 1, 0);

  for (const a of chainAngles) {
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const pStart = new THREE.Vector3(sinA * (rIn + 0.08), ASTROLABE_Y + 0.34, cosA * (rIn + 0.08));
    const pMid = new THREE.Vector3(sinA * 5.25, ASTROLABE_Y + 0.72, cosA * 5.25);
    const pEnd = new THREE.Vector3(sinA * 4.12, 1.48, cosA * 4.12);

    // Mooring rings at both anchors
    for (const [pt, rad] of [
      [pStart, 0.16],
      [pEnd, 0.15],
    ] as const) {
      const bolt = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.045, 8, 16), brassMat);
      bolt.position.copy(pt);
      bolt.rotation.y = a;
      scene.add(bolt);
    }

    const curve = new THREE.CatmullRomCurve3([pStart, pMid, pEnd]);
    for (let k = 0; k < linksPerChain; k++) {
      const u = (k + 0.5) / linksPerChain;
      const pt = curve.getPoint(u);
      const tan = curve.getTangent(u).normalize();
      dummy.position.copy(pt);
      dummy.quaternion.setFromUnitVectors(upVec, tan);
      if (k % 2 === 1) dummy.rotateY(Math.PI / 2);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      chainInst.setMatrixAt(linkIdx++, dummy.matrix);
    }
  }
  chainInst.instanceMatrix.needsUpdate = true;
  scene.add(chainInst);

  // ---------------------------------------------------------------------------
  // 5. Floating Jagged Mountain Underside Roots + Hovering Rock Shards
  // ---------------------------------------------------------------------------
  const mountainGroup = new THREE.Group();
  const rootGeo = createSculptedDrumGeometry(
    4.24,
    0.22,
    4.35,
    22,
    7,
    0.42,
    51,
    '#0d1926',
    '#1b3640',
    '#284f57',
  );
  const rootMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.88,
    metalness: 0.06,
  });
  const rootMesh = new THREE.Mesh(rootGeo, rootMat);
  rootMesh.position.y = 0.35 - 4.35 / 2;
  rootMesh.castShadow = true;
  rootMesh.receiveShadow = true;
  mountainGroup.add(rootMesh);
  occluderMeshes.push(rootMesh);

  // 14 staggered jagged hanging stalactite spires
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + seeded(i * 4.7) * 0.25;
    const r = 1.45 + seeded(i * 8.9) * 2.45;
    const h = 1.15 + seeded(i * 12.1) * 1.95;
    const rad = 0.34 + seeded(i * 15.3) * 0.42;
    const stal = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 6), rootMat);
    // Assign dark vertex color so rootMat renders cleanly
    const cArr = new Float32Array(stal.geometry.attributes.position.count * 3);
    const col = new THREE.Color(i % 2 === 0 ? '#18303a' : '#12242e');
    for (let k = 0; k < cArr.length; k += 3) {
      cArr[k] = col.r;
      cArr[k + 1] = col.g;
      cArr[k + 2] = col.b;
    }
    stal.geometry.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
    stal.rotation.x = Math.PI;
    stal.rotation.y = seeded(i * 19.7) * Math.PI;
    stal.position.set(Math.sin(a) * r, 0.38 - h * 0.5 - (4.0 - r) * 0.32, Math.cos(a) * r);
    mountainGroup.add(stal);
  }

  // 7 small detached gently bobbing floating rock fragments in the abyss chasm
  const floatingRocks: Array<{ mesh: THREE.Mesh; baseY: number; phase: number; speed: number }> = [];
  const shardMat = new THREE.MeshStandardMaterial({
    color: 0x24464e,
    flatShading: true,
    roughness: 0.85,
  });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    const r = 3.2 + seeded(i * 21.3) * 2.1;
    const baseY = -0.85 - seeded(i * 25.7) * 2.1;
    const size = 0.18 + seeded(i * 29.1) * 0.24;
    const shard = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), shardMat);
    shard.scale.set(1, 1.45, 0.85);
    shard.position.set(Math.sin(a) * r, baseY, Math.cos(a) * r);
    shard.rotation.set(seeded(i), seeded(i * 2), seeded(i * 3));
    mountainGroup.add(shard);
    floatingRocks.push({ mesh: shard, baseY, phase: seeded(i * 6.4) * Math.PI * 2, speed: 0.7 + seeded(i) * 0.6 });
  }

  // ---------------------------------------------------------------------------
  // 6. 7 Stacked Biome-Graded Cliff Tiers + Colonnades + Portals + Buttresses
  // ---------------------------------------------------------------------------
  const lanternMatrices: THREE.Matrix4[] = [];
  const lanternDummy = new THREE.Object3D();
  const banners: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xb52b34,
    roughness: 0.62,
    side: THREE.DoubleSide,
  });

  for (let ti = 0; ti < SPIRE_TIERS.length - 1; ti++) {
    const tier = SPIRE_TIERS[ti];
    const h = tier.yTop - tier.yBottom;
    const rBot = spireCoreRadius(tier.yBottom) + 0.04;
    const rTop = spireCoreRadius(tier.yTop);
    const isMarble = ti >= 4;
    const roughnessAmp = isMarble ? 0.03 : 0.16 - ti * 0.018;

    const drumGeo = createSculptedDrumGeometry(
      rTop,
      rBot,
      h,
      isMarble ? 32 : 24,
      isMarble ? 2 : 4,
      roughnessAmp,
      100 + ti * 41,
      tier.rockDarkHex,
      tier.rockHex,
      tier.rockLightHex,
    );
    const drumMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: !isMarble,
      roughness: isMarble ? 0.5 : 0.82,
      metalness: isMarble ? 0.06 : 0.04,
      bumpMap: stoneBump,
      bumpScale: isMarble ? 0.025 : 0.055,
    });
    const drum = new THREE.Mesh(drumGeo, drumMat);
    drum.position.y = tier.yBottom + h / 2;
    drum.castShadow = true;
    drum.receiveShadow = true;
    mountainGroup.add(drum);
    occluderMeshes.push(drum);

    // Flared molded cornice ledge ring between stacked tiers
    const trimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(tier.trimHex),
      roughness: 0.36,
      metalness: 0.62,
    });
    const cornice = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop + 0.09, rTop - 0.02, 0.13, 32),
      trimMat,
    );
    cornice.position.y = tier.yTop - 0.02;
    cornice.receiveShadow = true;
    mountainGroup.add(cornice);

    // Lush emerald moss collar on lower twilight tiers (0 & 1)
    if (tier.hasMoss) {
      const mossMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(tier.capHex),
        flatShading: true,
        roughness: 0.9,
      });
      const mossCount = 16 - ti * 2;
      for (let m = 0; m < mossCount; m++) {
        const a = (m / mossCount) * Math.PI * 2 + seeded(ti * 19 + m * 3.1) * 0.3;
        const patch = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.18 + seeded(m * 7.3) * 0.14, 0),
          mossMat,
        );
        patch.scale.set(1.5, 0.45, 0.75);
        patch.position.set(
          Math.sin(a) * (rTop + 0.02),
          tier.yTop - 0.06,
          Math.cos(a) * (rTop + 0.02),
        );
        patch.rotation.y = a;
        mountainGroup.add(patch);
      }
    }

    // Protruding vertical faceted rock buttress pilasters on natural rock tiers (0..3)
    if (!isMarble) {
      const cragMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(tier.rockLightHex),
        flatShading: true,
        roughness: 0.86,
      });
      const cragCount = 14 - ti;
      for (let c = 0; c < cragCount; c++) {
        const a = (c / cragCount) * Math.PI * 2 + seeded(ti * 31 + c * 9.7) * 0.35;
        const cw = 0.28 + seeded(c * 4.3 + ti) * 0.24;
        const ch = h * (0.62 + seeded(c * 8.1 + ti) * 0.34);
        const crag = new THREE.Mesh(new THREE.CylinderGeometry(cw * 0.65, cw, ch, 5), cragMat);
        const midR = (rBot + rTop) * 0.5 - 0.02;
        crag.position.set(Math.sin(a) * midR, tier.yBottom + ch / 2, Math.cos(a) * midR);
        crag.rotation.y = seeded(c * 13.3) * Math.PI;
        crag.castShadow = true;
        crag.receiveShadow = true;
        mountainGroup.add(crag);
      }
    }

    // Classical arched colonnade gallery with glowing warm windows on upper marble tiers (4 & 5)
    if (tier.hasColonnade) {
      const colCount = ti === 4 ? 14 : 12;
      const midR = (rBot + rTop) * 0.5 + 0.03;
      const galleryMat = ti === 4 ? warmStoneMat : ivoryMarbleMat;
      for (let k = 0; k < colCount; k++) {
        const a = (k / colCount) * Math.PI * 2;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, h * 0.82, 10), galleryMat);
        col.position.set(Math.sin(a) * midR, tier.yBottom + h * 0.45, Math.cos(a) * midR);
        mountainGroup.add(col);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.16), brassMat);
        cap.position.set(Math.sin(a) * midR, tier.yBottom + h * 0.86, Math.cos(a) * midR);
        cap.rotation.y = a;
        mountainGroup.add(cap);

        // Glowing arched sanctuary window nestled between every pair of columns
        const wa = a + Math.PI / colCount;
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.24, h * 0.46, 0.04), windowMat);
        win.position.set(Math.sin(wa) * (midR - 0.025), tier.yBottom + h * 0.44, Math.cos(wa) * (midR - 0.025));
        win.rotation.y = wa;
        mountainGroup.add(win);
      }
      // Upper golden frieze belt
      const belt = new THREE.Mesh(new THREE.TorusGeometry(rTop + 0.05, 0.045, 8, 32), brassMat);
      belt.rotation.x = Math.PI / 2;
      belt.position.y = tier.yTop - 0.12;
      mountainGroup.add(belt);
    } else {
      // Recessed arched sanctuary portals on natural tiers
      const portalCount = ti <= 1 ? 3 : 2;
      for (let p = 0; p < portalCount; p++) {
        const a = (p / portalCount) * Math.PI * 2 + ti * 1.15 + 0.25;
        addCliffPortal(mountainGroup, a, (rBot + rTop) * 0.5 - 0.02, tier.yBottom + 0.1, 0.92 - ti * 0.08, darkBronzeMat, doorWoodMat);
      }
    }

    // Scattered warm glowing slit windows + fluttering crimson-and-gold cliff banners on Tiers 1..3
    if (ti >= 1 && ti <= 3) {
      const midR = (rBot + rTop) * 0.5 + 0.04;
      for (let b = 0; b < 3; b++) {
        const a = (b / 3) * Math.PI * 2 + ti * 0.92 + 0.65;
        const bGroup = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.62), bannerMat);
        bGroup.position.set(Math.sin(a) * (midR + 0.05), tier.yTop - 0.42, Math.cos(a) * (midR + 0.05));
        bGroup.rotation.y = a;
        // Gold vertical stripe ornament
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.44), brassMat);
        stripe.position.z = 0.008;
        bGroup.add(stripe);
        mountainGroup.add(bGroup);
        banners.push({ mesh: bGroup, phase: seeded(ti * 17 + b * 9) * Math.PI * 2 });
      }
    }

    // Glowing brass lanterns dotting cliff rims (Tiers 1..5)
    if (tier.hasLanterns) {
      const lCount = 6;
      for (let l = 0; l < lCount; l++) {
        const a = (l / lCount) * Math.PI * 2 + ti * 0.58;
        lanternDummy.position.set(
          Math.sin(a) * (rTop + 0.12),
          tier.yTop - 0.24,
          Math.cos(a) * (rTop + 0.12),
        );
        lanternDummy.scale.setScalar(0.85);
        lanternDummy.updateMatrix();
        lanternMatrices.push(lanternDummy.matrix.clone());
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 7. 42 Spiral Beveled Stepping Tiles + Retaining Piers + Balustrades + Archways
  // ---------------------------------------------------------------------------
  const tileSlabBaseMat = new THREE.MeshStandardMaterial({
    color: 0xe2d5bc,
    roughness: 0.48,
    metalness: 0.08,
  });
  const bollardGeo = new THREE.CylinderGeometry(0.036, 0.048, 0.16, 8);
  const bollardInst = new THREE.InstancedMesh(bollardGeo, brassMat, (BOARD_TILES.length - 1) * 2);
  let bollardIdx = 0;

  const tierPierMats = SPIRE_TIERS.map(
    (tier) =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(tier.rockHex),
        flatShading: tier.index < 4,
        roughness: tier.index < 4 ? 0.84 : 0.52,
        bumpMap: stoneBump,
        bumpScale: 0.04,
      }),
  );

  const guideCurvePts: THREE.Vector3[] = [];
  const archwaySet = new Set<number>(ARCHWAY_TILE_INDICES);

  for (const tile of BOARD_TILES) {
    const pose = tileWorldPose(tile.index);
    if (tile.index === SUMMIT_TILE_INDEX) {
      const p40 = tileWorldPose(BOARD_TILES.length - 2);
      const endA = p40.angle + 0.22;
      const endR = SUMMIT_DAIS_RADIUS + 0.06;
      guideCurvePts.push(
        new THREE.Vector3(Math.sin(endA) * endR, SUMMIT_DAIS_Y + 0.14, Math.cos(endA) * endR),
      );
      continue;
    }

    const s = pose.scale;
    const tileW = 1.04 * s;
    const tileD = 0.94 * s;
    const tg = new THREE.Group();
    tg.position.set(pose.x, pose.y, pose.z);
    tg.rotation.y = pose.angle;

    // Sturdy retaining pier extending downward into the stacked cliff body (never floats!)
    const pierBottom = Math.max(0.18, pose.y - (tile.index < 18 ? 3.2 : 2.35));
    const pierH = pose.y - pierBottom;
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(tileW * 0.94, pierH, tileD * 0.84),
      tierPierMats[pose.tierIndex],
    );
    pier.position.set(0, -pierH / 2 - 0.06, -0.08 * s);
    pier.castShadow = true;
    pier.receiveShadow = true;
    tg.add(pier);
    occluderMeshes.push(pier);

    // Beveled antique-brass under-lip bracket
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(tileW + 0.05, 0.075, tileD + 0.05),
      brassMat,
    );
    lip.position.set(0, -0.03, 0);
    tg.add(lip);

    // Carved rounded stone stepping slab
    const slab = new THREE.Mesh(
      new RoundedBoxGeometry(tileW, 0.2, tileD, 2, 0.032),
      tileSlabBaseMat,
    );
    slab.position.set(0, 0.02, 0);
    slab.castShadow = true;
    slab.receiveShadow = true;
    slab.userData = { tile };
    tg.add(slab);
    tileHitMeshes.push(slab);

    // Crisp high-DPI glazed cloisonné inlay face with vector icon + outward-facing step number
    const faceTex = trackTex(
      createTileFaceTexture(tile.stepNumber, tile.type, BOARD_PALETTE.faces[tile.type]),
    );
    const faceMat = new THREE.MeshPhysicalMaterial({
      map: faceTex,
      roughness: 0.28,
      metalness: 0.06,
      clearcoat: 0.58,
      clearcoatRoughness: 0.18,
    });
    const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(tileW * 0.9, tileD * 0.88), faceMat);
    facePlane.rotation.x = -Math.PI / 2;
    facePlane.position.set(0, 0.123, 0);
    facePlane.receiveShadow = true;
    facePlane.userData = { tile };
    tg.add(facePlane);
    tileHitMeshes.push(facePlane);

    // Low outer stone-and-brass parapet curb (+Z outward edge)
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(tileW * 0.92, 0.095, 0.072),
      pose.tierIndex >= 4 ? ivoryMarbleMat : warmStoneMat,
    );
    curb.position.set(0, 0.14, tileD * 0.465);
    curb.castShadow = true;
    tg.add(curb);

    // Twin tiny brass corner bollards (batched via InstancedMesh)
    for (const dir of [-1, 1]) {
      const worldPt = new THREE.Vector3(dir * tileW * 0.45, 0.175, tileD * 0.465);
      worldPt.applyAxisAngle(upVec, pose.angle);
      worldPt.add(new THREE.Vector3(pose.x, pose.y, pose.z));
      dummy.position.copy(worldPt);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      bollardInst.setMatrixAt(bollardIdx++, dummy.matrix);
    }

    // Track glowing ascent guide path along the outer curb
    guideCurvePts.push(
      new THREE.Vector3(
        Math.sin(pose.angle) * (pose.radius + tileD * 0.49),
        pose.y + 0.19,
        Math.cos(pose.angle) * (pose.radius + tileD * 0.49),
      ),
    );

    mountainGroup.add(tg);

    if (archwaySet.has(tile.index)) {
      addTrackArchway(
        mountainGroup,
        pose,
        pose.tierIndex >= 4 ? ivoryMarbleMat : warmStoneMat,
        brassMat,
        lanternMatrices,
        lanternDummy,
      );
    }
  }
  bollardInst.instanceMatrix.needsUpdate = true;
  mountainGroup.add(bollardInst);

  // Subtle luminous golden guide rail tracing the continuous spiral ascent
  const guideCurve = new THREE.CatmullRomCurve3(guideCurvePts);
  const guideRail = new THREE.Mesh(
    new THREE.TubeGeometry(guideCurve, 180, 0.02, 6, false),
    new THREE.MeshStandardMaterial({
      color: 0xffe49e,
      emissive: 0xf4b942,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    }),
  );
  mountainGroup.add(guideRail);

  // Grand stepped marble approach bridge from Tile 40 onto the Summit Crown Dais (Tile 41)
  const pose40 = tileWorldPose(BOARD_TILES.length - 2);
  for (let step = 0; step < 3; step++) {
    const u = (step + 1) / 4;
    const r = pose40.radius * (1 - u) + (SUMMIT_DAIS_RADIUS - 0.15) * u;
    const a = pose40.angle + u * 0.24;
    const y = pose40.y + (SUMMIT_DAIS_Y - pose40.y) * u;
    const stair = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.16, 0.36), ivoryMarbleMat);
    stair.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    stair.rotation.y = a;
    stair.castShadow = true;
    stair.receiveShadow = true;
    mountainGroup.add(stair);
  }

  // ---------------------------------------------------------------------------
  // 8. Tier 7 · Summit Crown Open Golden Rotunda + Rainbow Halo + God-Rays
  // ---------------------------------------------------------------------------
  const summitGroup = new THREE.Group();
  const daisR = SUMMIT_DAIS_RADIUS;

  // Stepped circular marble summit dais
  const daisBase = new THREE.Mesh(
    new THREE.CylinderGeometry(daisR + 0.12, daisR + 0.24, 0.42, 36),
    ivoryMarbleMat,
  );
  daisBase.position.y = SUMMIT_DAIS_Y - 0.18;
  daisBase.castShadow = true;
  daisBase.receiveShadow = true;
  summitGroup.add(daisBase);
  occluderMeshes.push(daisBase);

  const daisRim = new THREE.Mesh(new THREE.TorusGeometry(daisR + 0.1, 0.065, 10, 48), brassMat);
  daisRim.rotation.x = Math.PI / 2;
  daisRim.position.y = SUMMIT_DAIS_Y + 0.04;
  summitGroup.add(daisRim);

  // Tile 41 (Step 42) clickable golden compass-rose sanctuary floor
  const summitTile = BOARD_TILES[SUMMIT_TILE_INDEX];
  const summitGlowMat = new THREE.MeshPhysicalMaterial({
    map: summitSealTex,
    emissive: 0xffcf5c,
    emissiveIntensity: 0.22,
    roughness: 0.24,
    metalness: 0.18,
    clearcoat: 0.65,
  });
  const summitFloor = new THREE.Mesh(new THREE.CylinderGeometry(daisR, daisR, 0.1, 36), summitGlowMat);
  summitFloor.position.y = SUMMIT_DAIS_Y + 0.06;
  summitFloor.receiveShadow = true;
  summitFloor.userData = { tile: summitTile };
  summitGroup.add(summitFloor);
  tileHitMeshes.push(summitFloor);

  // 8 slender open-air ivory-and-gold columns (rotated so entrance aligns between two columns at pose40!)
  const rotundaCols = 8;
  const rotundaR = daisR + 0.12;
  const colH = 2.18;
  const colAngleOffset = pose40.angle + 0.22 + Math.PI / rotundaCols;
  for (let i = 0; i < rotundaCols; i++) {
    const a = colAngleOffset + (i / rotundaCols) * Math.PI * 2;
    const cx = Math.sin(a) * rotundaR;
    const cz = Math.cos(a) * rotundaR;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.145, 0.18, 10), brassMat);
    base.position.set(cx, SUMMIT_DAIS_Y + 0.14, cz);
    summitGroup.add(base);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.088, colH, 12), ivoryMarbleMat);
    col.position.set(cx, SUMMIT_DAIS_Y + 0.22 + colH / 2, cz);
    col.castShadow = true;
    summitGroup.add(col);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.088, 0.18, 10), brassMat);
    cap.position.set(cx, SUMMIT_DAIS_Y + 0.22 + colH, cz);
    summitGroup.add(cap);

    // Tiny decorative pinnacle spire above each column
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.34, 6), brassMat);
    pin.position.set(cx, SUMMIT_DAIS_Y + 0.68 + colH, cz);
    summitGroup.add(pin);
  }

  // Ornate circular entablature frieze & gilded cornice (fades softly in top-down overview so Tile 42 stays visible)
  const roofBaseY = SUMMIT_DAIS_Y + 0.28 + colH;
  const roofMarbleMat = ivoryMarbleMat.clone();
  roofMarbleMat.transparent = true;
  const roofBrassMat = brassMat.clone();
  roofBrassMat.transparent = true;

  const entablature = new THREE.Mesh(
    new THREE.CylinderGeometry(rotundaR + 0.14, rotundaR + 0.08, 0.34, 32),
    roofMarbleMat,
  );
  entablature.position.y = roofBaseY + 0.14;
  entablature.castShadow = true;
  summitGroup.add(entablature);

  const roofTrimA = new THREE.Mesh(new THREE.TorusGeometry(rotundaR + 0.16, 0.075, 10, 48), roofBrassMat);
  roofTrimA.rotation.x = Math.PI / 2;
  roofTrimA.position.y = roofBaseY + 0.3;
  summitGroup.add(roofTrimA);

  const roofTrimB = new THREE.Mesh(new THREE.TorusGeometry(rotundaR + 0.12, 0.05, 8, 48), roofBrassMat);
  roofTrimB.rotation.x = Math.PI / 2;
  roofTrimB.position.y = roofBaseY - 0.02;
  summitGroup.add(roofTrimB);

  // Ribbed gleaming golden celestial ogee dome
  const domePts = [
    new THREE.Vector2(rotundaR - 0.06, 0),
    new THREE.Vector2(rotundaR + 0.02, 0.22),
    new THREE.Vector2(rotundaR * 0.86, 0.56),
    new THREE.Vector2(rotundaR * 0.54, 0.92),
    new THREE.Vector2(rotundaR * 0.24, 1.18),
    new THREE.Vector2(0.08, 1.38),
    new THREE.Vector2(0, 1.44),
  ];
  const goldDomeMat = new THREE.MeshStandardMaterial({
    color: 0xf4c24d,
    emissive: 0xc27714,
    emissiveIntensity: 0.22,
    roughness: 0.24,
    metalness: 0.82,
    transparent: true,
  });
  const dome = new THREE.Mesh(new THREE.LatheGeometry(domePts, 32), goldDomeMat);
  dome.position.y = roofBaseY + 0.3;
  dome.castShadow = true;
  summitGroup.add(dome);

  // Tall golden finial spire & orb
  const spireBaseY = roofBaseY + 1.66;
  const finialOrbMat = new THREE.MeshStandardMaterial({
    color: 0xfff0a8,
    emissive: 0xffc038,
    emissiveIntensity: 0.95,
    roughness: 0.16,
    metalness: 0.65,
    transparent: true,
  });
  const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), finialOrbMat);
  finialOrb.position.y = spireBaseY + 0.1;
  summitGroup.add(finialOrb);

  const finialNeedle = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.62, 8), goldDomeMat);
  finialNeedle.position.y = spireBaseY + 0.48;
  summitGroup.add(finialNeedle);

  // Soft golden inner sanctuary glow beneath the dome ceiling
  const domeCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffe296,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const domeCore = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), domeCoreMat);
  domeCore.position.y = roofBaseY - 0.18;
  summitGroup.add(domeCore);

  // 3 petite flanking marble turret pinnacles around the Tier 5/6 rim (clear of Tile 40's approach)
  for (const relA of [Math.PI * 0.62, Math.PI * 1.12, Math.PI * 1.56]) {
    const a = pose40.angle + relA;
    const pr = 1.98;
    const px = Math.sin(a) * pr;
    const pz = Math.cos(a) * pr;
    const turret = new THREE.Group();
    turret.position.set(px, 8.15, pz);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 1.38, 10), ivoryMarbleMat);
    body.position.y = 0.69;
    turret.add(body);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.56, 8), goldDomeMat);
    cap.position.y = 1.64;
    turret.add(cap);
    summitGroup.add(turret);
  }

  // Vivid iridescent floating Rainbow Aurora Halo crowning the golden finial (iconic Sōkaizan signature!)
  const haloUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uOpacity: { value: 1 },
  };
  const haloRing = new THREE.Mesh(
    new THREE.RingGeometry(1.02, 2.58, 72, 1),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: haloUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vPos;
        void main() {
          vPos = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uNight;
        uniform float uOpacity;
        varying vec2 vPos;

        vec3 spectral(float t) {
          // Vivid gold -> warm coral -> emerald-mint -> luminous cyan -> royal violet
          vec3 c0 = vec3(1.0, 0.90, 0.42);
          vec3 c1 = vec3(1.0, 0.46, 0.34);
          vec3 c2 = vec3(0.28, 0.95, 0.68);
          vec3 c3 = vec3(0.26, 0.68, 1.0);
          vec3 c4 = vec3(0.72, 0.36, 1.0);
          if (t < 0.25) return mix(c0, c1, t / 0.25);
          if (t < 0.50) return mix(c1, c2, (t - 0.25) / 0.25);
          if (t < 0.75) return mix(c2, c3, (t - 0.50) / 0.25);
          return mix(c3, c4, (t - 0.75) / 0.25);
        }

        void main() {
          float r = length(vPos);
          float u = (r - 1.02) / (2.58 - 1.02);
          if (u < 0.0 || u > 1.0) discard;
          float angle = atan(vPos.y, vPos.x);
          float shimmer = 0.88 + 0.12 * sin(angle * 6.0 - uTime * 1.4);
          float band = exp(-pow((u - 0.48) / 0.24, 2.0));
          float goldRim = exp(-pow((u - 0.26) / 0.09, 2.0)) * 0.42;
          float alpha = clamp((band * 0.86 + goldRim) * shimmer * mix(0.95, 1.0, uNight) * uOpacity, 0.0, 0.96);
          vec3 col = spectral(clamp(u * 1.08 - 0.04, 0.0, 1.0)) * 1.05;
          col = mix(col, vec3(1.0, 0.95, 0.72), goldRim * 0.65);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }),
  );
  haloRing.rotation.x = Math.PI / 2;
  haloRing.position.y = spireBaseY + 0.36;
  summitGroup.add(haloRing);

  // Soft radiant sunburst sprite right behind the summit spire tip
  const sunburstMat = new THREE.SpriteMaterial({
    map: starTex,
    color: 0xffdf94,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sunburst = new THREE.Sprite(sunburstMat);
  sunburst.position.y = spireBaseY + 0.22;
  sunburst.scale.set(3.4, 3.4, 1);
  summitGroup.add(sunburst);

  // Descending golden divine god-rays (2 concentric soft open cones)
  const godRayMat = new THREE.MeshBasicMaterial({
    map: godRayTex,
    color: 0xffdc92,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const godRayOuter = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 4.6, 12.5, 28, 1, true), godRayMat);
  godRayOuter.position.y = 14.2;
  summitGroup.add(godRayOuter);

  const godRayInner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 2.1, 12.5, 24, 1, true),
    godRayMat.clone(),
  );
  godRayInner.position.y = 14.2;
  summitGroup.add(godRayInner);

  mountainGroup.add(summitGroup);

  // ---------------------------------------------------------------------------
  // 9. Animated Cascading Waterfalls + Splash Mist Puffs
  // ---------------------------------------------------------------------------
  const makeWaterfallMat = (tex: THREE.CanvasTexture, repeatY: number, fadeBottom: number) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: tex },
        uOffsetY: { value: 0 },
        uRepeatY: { value: repeatY },
        uFadeBottom: { value: fadeBottom },
        uNight: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uOffsetY;
        uniform float uRepeatY;
        uniform float uFadeBottom;
        uniform float uNight;
        varying vec2 vUv;
        void main() {
          vec4 s = texture2D(uMap, vec2(vUv.x, vUv.y * uRepeatY + uOffsetY));
          float botFade = smoothstep(0.0, uFadeBottom, vUv.y);
          float topFade = smoothstep(1.0, 0.9, vUv.y);
          vec3 col = mix(s.rgb, s.rgb * vec3(0.56, 0.74, 0.96), uNight);
          gl_FragColor = vec4(col, s.a * botFade * topFade * 0.86);
        }
      `,
    });
  const wfMatA = makeWaterfallMat(waterfallTexA, 2.2, 0.36);
  const wfMatB = makeWaterfallMat(waterfallTexB, 1.5, 0.16);
  const mistPuffs: Array<{ sprite: THREE.Sprite; baseScale: number; phase: number }> = [];
  const addSplashMist = (x: number, y: number, z: number, scale: number, seed: number) => {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: cloudPuffTex,
        color: 0xecfbff,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      }),
    );
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale * 0.65, 1);
    mountainGroup.add(sp);
    mistPuffs.push({ sprite: sp, baseScale: scale, phase: seeded(seed) * Math.PI * 2 });
  };

  // 4 dramatic lower free-fall cascades plunging off the floating mountain into the abyss
  const freeFallAngles = [-0.14, 1.38, 2.98, -1.72];
  freeFallAngles.forEach((a, i) => {
    const mesh = new THREE.Mesh(createWaterfallRibbon(a, 0.82, -4.15, 0.52, 0.08, true), wfMatA);
    mountainGroup.add(mesh);
    addSplashMist(Math.sin(a) * 4.5, 0.72, Math.cos(a) * 4.5, 1.05, 500 + i * 3);
    addSplashMist(Math.sin(a) * 5.0, -3.75, Math.cos(a) * 5.0, 2.1, 501 + i * 3);
  });
  // 4 upper-tier cliff cascades pouring down the tiered rock walls
  const upperFalls: Array<[number, number, number, number]> = [
    [-0.14, 4.1, 1.25, 0.44],
    [0.58, 6.45, 3.35, 0.36],
    [2.28, 5.15, 2.1, 0.4],
    [-1.72, 4.75, 1.4, 0.42],
  ];
  upperFalls.forEach(([a, yt, yb, w], i) => {
    const mesh = new THREE.Mesh(createWaterfallRibbon(a, yt, yb, w, 0.1, false), wfMatB);
    mountainGroup.add(mesh);
    const rt = spireCoreRadius(yt) + 0.12;
    addSplashMist(Math.sin(a) * rt, yt - 0.1, Math.cos(a) * rt, 0.68, 540 + i);
  });

  // ---------------------------------------------------------------------------
  // 10. Miniature Scale Cues: Warm Lanterns, Cliff Pine Trees & 6 Exterior Flying Buttresses
  // ---------------------------------------------------------------------------
  if (lanternMatrices.length > 0) {
    const lanternGeo = new THREE.SphereGeometry(0.068, 8, 8);
    lanternGeo.scale(1, 1.32, 1);
    const lanternInst = new THREE.InstancedMesh(lanternGeo, lanternMat, lanternMatrices.length);
    lanternMatrices.forEach((mat, i) => lanternInst.setMatrixAt(i, mat));
    lanternInst.instanceMatrix.needsUpdate = true;
    mountainGroup.add(lanternInst);
  }

  // Stylized miniature emerald-teal cypress pines nestled on mossy lower ledges
  const pineLeafMat = new THREE.MeshStandardMaterial({
    color: 0x2f6e52,
    flatShading: true,
    roughness: 0.85,
  });
  const pineCount = 20;
  for (let i = 0; i < pineCount; i++) {
    const tierIdx = i < 12 ? 0 : 1;
    const tier = SPIRE_TIERS[tierIdx];
    const a = (i / (tierIdx === 0 ? 12 : 8)) * Math.PI * 2 + seeded(i * 15.1) * 0.4;
    const r = spireCoreRadius(tier.yTop) - 0.04;
    const s = 0.72 + seeded(i * 11.7) * 0.48;
    const tree = new THREE.Group();
    tree.position.set(Math.sin(a) * r, tier.yTop - 0.02, Math.cos(a) * r);
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.16 * s, 0.34 * s, 6), pineLeafMat);
    c1.position.y = 0.17 * s;
    tree.add(c1);
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.28 * s, 6), pineLeafMat);
    c2.position.y = 0.35 * s;
    tree.add(c2);
    mountainGroup.add(tree);
  }

  // 6 delicate exterior flying buttress arches accentuating the vertical silhouette (skipping angles crossing the spiral)
  const isClearOfTrack = (angle: number, yMin: number, yMax: number): boolean => {
    for (let i = 0; i < BOARD_TILES.length - 1; i++) {
      const p = tileWorldPose(i);
      if (p.y < yMin - 0.35 || p.y > yMax + 0.95) continue;
      const da = Math.abs((((p.angle - angle + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI);
      if (da < 0.38) return false;
    }
    return true;
  };
  for (const ti of [1, 2, 3, 4]) {
    const tier = SPIRE_TIERS[ti];
    let placed = 0;
    for (let k = 0; k < 12 && placed < 2; k++) {
      const a = (k / 12) * Math.PI * 2 + ti * 0.52;
      if (!isClearOfTrack(a, tier.yBottom, tier.yTop)) continue;
      placed += 1;
      const rWall = spireCoreRadius(tier.yTop - 0.1);
      const rPier = rWall + 0.44;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      const mat = ti >= 4 ? ivoryMarbleMat : warmStoneMat;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.88, 0.15), mat);
      pier.position.set(sinA * rPier, tier.yBottom + 0.44, cosA * rPier);
      pier.rotation.y = a;
      mountainGroup.add(pier);
      const pin = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.28, 4), brassMat);
      pin.position.set(sinA * rPier, tier.yBottom + 1.02, cosA * rPier);
      mountainGroup.add(pin);
      const ribCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(sinA * rPier, tier.yBottom + 0.78, cosA * rPier),
        new THREE.Vector3(sinA * ((rPier + rWall) * 0.5), tier.yTop + 0.08, cosA * ((rPier + rWall) * 0.5)),
        new THREE.Vector3(sinA * (rWall - 0.04), tier.yTop - 0.12, cosA * (rWall - 0.04)),
      );
      const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 12, 0.046, 6, false), mat);
      mountainGroup.add(rib);
    }
  }

  scene.add(mountainGroup);

  // ---------------------------------------------------------------------------
  // 11. 4 Subordinate Signature Relic Props on the Astrolabe Ring Pedestals
  // ---------------------------------------------------------------------------
  const propY = ASTROLABE_Y + 0.3;
  const propR = rMid;
  const addPropPedestal = (angle: number) => {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.64, 0.1, 20), brassMat);
    ped.position.set(Math.sin(angle) * propR, propY + 0.02, Math.cos(angle) * propR);
    scene.add(ped);
    const inlay = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.11, 20), walnutRingMat);
    inlay.position.set(Math.sin(angle) * propR, propY + 0.025, Math.cos(angle) * propR);
    scene.add(inlay);
  };

  // 11a. Crystal Faceted D20 Die (mid-left, θ = -1.28)
  const d20Angle = -1.28;
  addPropPedestal(d20Angle);
  const diceBaseY = propY + 0.42;
  const diceMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff4ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.42,
    roughness: 0.1,
    metalness: 0.12,
    clearcoat: 1,
    transparent: true,
    opacity: 0.9,
  });
  const diceMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), diceMat);
  const diceWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.37, 0)),
    new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.88 }),
  );
  diceMesh.add(diceWire);
  diceMesh.position.set(Math.sin(d20Angle) * propR, diceBaseY, Math.cos(d20Angle) * propR);
  diceMesh.castShadow = true;
  scene.add(diceMesh);

  const diceNumEl = document.createElement('div');
  diceNumEl.className = 'dice-3d-badge';
  diceNumEl.textContent = String(initialDiceRoll);
  const diceLabel = new CSS2DObject(diceNumEl);
  diceLabel.position.set(0, 0.54, 0);
  diceLabel.renderOrder = 10;
  diceMesh.add(diceLabel);

  // 11b. Red Rotating Alarm Siren (front-left, θ = -0.44)
  const sirenAngle = -0.44;
  addPropPedestal(sirenAngle);
  const sx = Math.sin(sirenAngle) * propR;
  const sz = Math.cos(sirenAngle) * propR;
  const sirenGroup = new THREE.Group();
  sirenGroup.position.set(sx, propY + 0.07, sz);
  const sirenBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.34, 0.16, 18),
    new THREE.MeshStandardMaterial({ color: 0x262938, roughness: 0.38, metalness: 0.72 }),
  );
  sirenBase.position.y = 0.08;
  sirenGroup.add(sirenBase);
  const sirenDomeMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 0.55,
    roughness: 0.12,
    clearcoat: 1,
    transparent: true,
    opacity: 0.88,
  });
  const sirenDome = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 18), sirenDomeMat);
  sirenDome.position.y = 0.29;
  sirenGroup.add(sirenDome);
  const sirenCap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), sirenDomeMat);
  sirenCap.position.y = 0.44;
  sirenGroup.add(sirenCap);
  scene.add(sirenGroup);

  const sirenLight = new THREE.PointLight(0xff2222, 0.4, 16, 1.3);
  sirenLight.position.set(sx, propY + 0.92, sz);
  scene.add(sirenLight);

  // 11c. 3 Classic Boat-Shaped Gold Sycee Ingots (front-right, θ = +0.44)
  const goldAngle = 0.44;
  addPropPedestal(goldAngle);
  const syceeMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.2,
    metalness: 0.88,
    emissive: 0x5c3c00,
    emissiveIntensity: 0.16,
  });
  const syceeGroup = new THREE.Group();
  syceeGroup.position.set(Math.sin(goldAngle) * propR, propY + 0.07, Math.cos(goldAngle) * propR);
  syceeGroup.rotation.y = goldAngle;
  const ingotOffsets: Array<[number, number, number]> = [
    [-0.2, 0.08, 0.08],
    [0.2, 0.08, -0.02],
    [0.0, 0.23, 0.02],
  ];
  for (const [ix, iy, iz] of ingotOffsets) {
    const boat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.13, 0.13, 12), syceeMat);
    boat.scale.set(1.38, 1, 0.76);
    boat.position.set(ix, iy, iz);
    boat.castShadow = true;
    syceeGroup.add(boat);
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), syceeMat);
    pearl.position.set(ix, iy + 0.075, iz);
    syceeGroup.add(pearl);
  }
  scene.add(syceeGroup);

  // 11d. Turquoise Bacardi Breezer Glass Bottle (mid-right, θ = +1.28)
  const bottleAngle = 1.28;
  addPropPedestal(bottleAngle);
  const bottleGroup = new THREE.Group();
  bottleGroup.position.set(Math.sin(bottleAngle) * propR, propY + 0.07, Math.cos(bottleAngle) * propR);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x2dd4bf,
    emissive: 0x0d9488,
    emissiveIntensity: 0.28,
    roughness: 0.08,
    clearcoat: 1,
    transparent: true,
    opacity: 0.88,
  });
  const bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.62, 16), glassMat);
  bBody.position.y = 0.31;
  bBody.castShadow = true;
  bottleGroup.add(bBody);
  const bNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.15, 0.28, 14), glassMat);
  bNeck.position.y = 0.76;
  bottleGroup.add(bNeck);
  const bLabel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.174, 0.174, 0.23, 16),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55 }),
  );
  bLabel.position.y = 0.29;
  bottleGroup.add(bLabel);
  const bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.07, 12), brassMat);
  bCap.position.y = 0.93;
  bottleGroup.add(bCap);
  scene.add(bottleGroup);

  // ---------------------------------------------------------------------------
  // 12. Rising Golden Celestial Light Motes spiraling lazily around the spire
  // ---------------------------------------------------------------------------
  const moteCount = 190;
  const motePositions = new Float32Array(moteCount * 3);
  const moteMeta: Array<{ angle: number; radius: number; y: number; speedY: number; speedA: number }> = [];
  for (let i = 0; i < moteCount; i++) {
    const y = -1.2 + seeded(i * 6.7) * 14.8;
    const baseR = 2.0 + seeded(i * 11.1) * 5.2 * Math.max(0.28, 1 - y / 16);
    const angle = seeded(i * 17.3) * Math.PI * 2;
    moteMeta.push({
      angle,
      radius: baseR,
      y,
      speedY: 0.18 + seeded(i * 23.1) * 0.28,
      speedA: 0.08 + seeded(i * 29.3) * 0.14,
    });
    motePositions[i * 3] = Math.sin(angle) * baseR;
    motePositions[i * 3 + 1] = y;
    motePositions[i * 3 + 2] = Math.cos(angle) * baseR;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    size: 0.22,
    color: 0xffe49e,
    map: starTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motePoints = new THREE.Points(moteGeo, moteMat);
  scene.add(motePoints);

  // Pre-allocated colors for zero-GC per-frame interpolation
  const ribbonDay = new THREE.Color(0xfff1dc);
  const ribbonNight = new THREE.Color(0x3a4d82);
  const rayDay = new THREE.Color(0xffe19c);
  const rayNight = new THREE.Color(0x7aa8ff);
  const godRayInnerMat = godRayInner.material as THREE.MeshBasicMaterial;
  const moteDay = new THREE.Color(0xffe296);
  const moteNight = new THREE.Color(0x9ce2ff);

  const updateAmbient: SpireSceneHandle['updateAmbient'] = (
    t,
    dt,
    nightFactor,
    camPhi,
    isAlarm,
    isSpinningDice,
    spinRemain,
  ) => {
    skyUniforms.uNight.value = nightFactor;
    skyUniforms.uTime.value = t;
    haloUniforms.uTime.value = t;
    haloUniforms.uNight.value = nightFactor;

    // Smoothly fade summit rays & temple dome when looking nearly straight down ("俯瞰") so Tile 42 stays crisp
    const topRayFade = Math.max(0.08, Math.min(1, (camPhi - 0.34) / 0.44));
    const roofOpacity = Math.max(0.18, Math.min(1, (camPhi - 0.34) / 0.28));
    const roofDepthWrite = roofOpacity > 0.85;
    goldDomeMat.opacity = roofOpacity;
    goldDomeMat.depthWrite = roofDepthWrite;
    roofMarbleMat.opacity = roofOpacity;
    roofMarbleMat.depthWrite = roofDepthWrite;
    roofBrassMat.opacity = roofOpacity;
    roofBrassMat.depthWrite = roofDepthWrite;
    finialOrbMat.opacity = roofOpacity;
    finialOrbMat.depthWrite = roofDepthWrite;
    domeCoreMat.opacity = 0.36 * topRayFade;
    haloUniforms.uOpacity.value = 0.38 + 0.62 * topRayFade;

    // Gentle downward scroll of cascading waterfalls
    wfMatA.uniforms.uOffsetY.value += dt * 0.92;
    wfMatB.uniforms.uOffsetY.value += dt * 0.78;
    wfMatA.uniforms.uNight.value = nightFactor;
    wfMatB.uniforms.uNight.value = nightFactor;

    // Drift & tint outer cloud-sea puffs
    for (const cp of cloudPuffs) {
      const a = cp.baseAngle + t * cp.speed;
      cp.sprite.position.set(
        Math.sin(a) * cp.radius,
        cp.baseY + Math.sin(t * 0.35 + cp.phase) * 0.14,
        Math.cos(a) * cp.radius,
      );
      cp.sprite.material.color.lerpColors(cp.dayColor, cp.nightColor, nightFactor);
      cp.sprite.material.opacity = cp.baseOpacity * (1 - nightFactor * 0.18);
    }

    // Rotate & tint mid-spire swirling cloud ribbons
    for (const cr of cloudRibbons) {
      cr.mesh.rotation.y += cr.speed * dt;
      cr.mat.color.lerpColors(ribbonDay, ribbonNight, nightFactor);
    }

    // Pulse waterfall plunge mist puffs
    for (const mp of mistPuffs) {
      const s = mp.baseScale * (0.92 + Math.sin(t * 2.1 + mp.phase) * 0.12);
      mp.sprite.scale.set(s, s * 0.65, 1);
      mp.sprite.material.opacity = (0.48 - nightFactor * 0.12) + Math.sin(t * 1.7 + mp.phase) * 0.08;
    }

    // Bob detached floating rock fragments
    for (const fr of floatingRocks) {
      fr.mesh.position.y = fr.baseY + Math.sin(t * fr.speed + fr.phase) * 0.18;
      fr.mesh.rotation.y += 0.12 * dt;
    }

    // Subtle banner sway
    for (const b of banners) {
      b.mesh.rotation.z = Math.sin(t * 1.8 + b.phase) * 0.06;
    }

    // Summit rainbow halo, sunburst & divine god-rays
    haloRing.position.y = spireBaseY + 0.36 + Math.sin(t * 1.1) * 0.08;
    haloRing.rotation.z = t * 0.12;
    const burstS = 3.2 + Math.sin(t * 1.6) * 0.28;
    sunburst.scale.set(burstS, burstS, 1);
    sunburstMat.opacity = (0.28 + Math.sin(t * 1.6) * 0.06 + nightFactor * 0.08) * topRayFade;

    godRayOuter.rotation.y = t * 0.05;
    godRayInner.rotation.y = -t * 0.08;
    godRayMat.color.lerpColors(rayDay, rayNight, nightFactor);
    godRayInnerMat.color.lerpColors(rayDay, rayNight, nightFactor);
    godRayMat.opacity = (0.12 + Math.sin(t * 0.9) * 0.025) * topRayFade;
    godRayInnerMat.opacity = (0.17 + Math.sin(t * 1.3 + 1) * 0.03) * topRayFade;
    summitGlowMat.emissiveIntensity = 0.2 + Math.sin(t * 2.4) * 0.06 + nightFactor * 0.2;

    // Lanterns, windows & stars intensify warmly at night
    starMat.opacity = 0.48 + nightFactor * 0.48 + Math.sin(t * 1.5) * 0.05;
    lanternMat.emissiveIntensity = 1.2 + nightFactor * 1.65 + Math.sin(t * 3.1) * 0.18;
    windowMat.emissiveIntensity = 0.72 + nightFactor * 1.35 + Math.sin(t * 2.2) * 0.1;

    // Spiral rising golden light motes
    const arr = moteGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < moteCount; i++) {
      const m = moteMeta[i];
      m.y += m.speedY * dt;
      m.angle += m.speedA * dt;
      if (m.y > 13.8) m.y = -1.2;
      const r = m.radius * (0.85 + 0.15 * Math.sin(t + i));
      arr[i * 3] = Math.sin(m.angle) * r;
      arr[i * 3 + 1] = m.y;
      arr[i * 3 + 2] = Math.cos(m.angle) * r;
    }
    moteGeo.attributes.position.needsUpdate = true;
    moteMat.color.lerpColors(moteDay, moteNight, nightFactor);

    // Red alarm siren strobe
    if (isAlarm) {
      sirenLight.intensity = 7.5 + Math.sin(t * 28) * 3.8;
      sirenLight.position.x = sx + Math.cos(t * 14) * 0.45;
      sirenLight.position.z = sz + Math.sin(t * 14) * 0.45;
      sirenDomeMat.emissiveIntensity = 3.0 + Math.sin(t * 28) * 1.2;
    } else {
      sirenLight.intensity += (0.45 - sirenLight.intensity) * 0.1;
      sirenDomeMat.emissiveIntensity += ((0.5 + nightFactor * 0.45) - sirenDomeMat.emissiveIntensity) * 0.1;
    }

    // Crystal D20 tumble
    if (isSpinningDice) {
      diceMesh.rotation.x += 0.24;
      diceMesh.rotation.y += 0.31;
      diceMesh.position.y = diceBaseY + Math.abs(Math.sin(spinRemain * Math.PI * 2.5)) * 1.05 * spinRemain;
    } else {
      diceMesh.rotation.y += 0.006;
      diceMesh.position.y += (diceBaseY - diceMesh.position.y) * 0.15;
    }
  };

  return {
    tileHitMeshes,
    occluderMeshes,
    brassMat,
    diceMesh,
    diceNumEl,
    textures,
    updateAmbient,
  };
}
