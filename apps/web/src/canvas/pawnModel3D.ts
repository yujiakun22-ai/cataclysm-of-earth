import * as THREE from 'three';
import type { PawnStyleId } from './pawnStyles';

export interface BuiltPawnModel3D {
  group: THREE.Group;
  /** Local Y coordinate of the tallest point of this pawn (before scaling). */
  topY: number;
  /** Optional spinning rotor mesh (for the propeller cap style). */
  propeller?: THREE.Object3D;
}

function glossyMat(hex: string | number, roughness = 0.24, metalness = 0.08): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    roughness,
    metalness,
    clearcoat: 0.78,
    clearcoatRoughness: 0.18,
  });
}

function addCuteEyes(parent: THREE.Group, y: number, z: number, spacing = 0.056, r = 0.022): void {
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
  for (const dir of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), eyeMat);
    eye.position.set(dir * spacing, y, z);
    parent.add(eye);
  }
}

function addStubbyArms(
  parent: THREE.Group,
  sleeveMat: THREE.Material,
  handMat: THREE.Material,
  spreadX = 0.2,
  y = 0.31,
): void {
  for (const dir of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.12, 4, 8), sleeveMat);
    arm.position.set(dir * spreadX, y, 0.01);
    arm.rotation.z = dir * 0.42;
    arm.castShadow = true;
    parent.add(arm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), handMat);
    hand.position.set(dir * (spreadX + 0.042), y - 0.08, 0.025);
    parent.add(hand);
  }
}

/**
 * Creates a soft vertical fade gradient texture for the local player's spotlight pillar.
 */
export function createLightBeamTexture(colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = new THREE.Color(colorHex);
    const r = Math.round(c.r * 255);
    const g = Math.round(c.g * 255);
    const b = Math.round(c.b * 255);
    const grad = ctx.createLinearGradient(0, 64, 0, 0);
    grad.addColorStop(0, `rgba(${r},${g},${b},0.9)`);
    grad.addColorStop(0.32, `rgba(${r},${g},${b},0.38)`);
    grad.addColorStop(0.78, `rgba(${r},${g},${b},0.06)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 4, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds one of 8 radically distinct Lego-toy-inspired 3D pawns facing local +Z.
 * All geometries and materials are scoped to this group so disposeObject3D() frees them cleanly.
 */
export function buildPawnModel3D(
  styleId: PawnStyleId,
  colorHex: string,
  isMe: boolean,
): BuiltPawnModel3D {
  const group = new THREE.Group();
  const suitMat = glossyMat(colorHex, 0.22, 0.1);
  if (isMe) {
    suitMat.emissive = new THREE.Color(colorHex);
    suitMat.emissiveIntensity = 0.22;
  }
  const whiteMat = glossyMat(0xf8fafc, 0.22, 0.05);
  const skinMat = glossyMat(0xffd7b5, 0.38, 0.0);
  const darkMat = glossyMat(0x18181b, 0.3, 0.15);

  // Pedestal base (square brushed-silver for robot, round brass/cyan-lit for others)
  const baseMat = isMe
    ? new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.75,
        metalness: 0.45,
        roughness: 0.2,
      })
    : styleId === 'robot'
      ? new THREE.MeshStandardMaterial({
          color: 0xdbeafe,
          metalness: 0.52,
          roughness: 0.24,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xd4a34f,
          metalness: 0.65,
          roughness: 0.26,
        });

  const baseMesh =
    styleId === 'robot'
      ? new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.36), baseMat)
      : new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.225, 0.09, 18), baseMat);
  baseMesh.position.y = 0.045;
  baseMesh.castShadow = true;
  group.add(baseMesh);

  let topY = 0.96;
  let propeller: THREE.Object3D | undefined;

  if (styleId === 'astronaut') {
    // Bulky spacesuit torso + white collar & backpack + oversized bubble helmet + gold visor
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.185, 0.38, 16), suitMat);
    body.position.y = 0.28;
    body.castShadow = true;
    group.add(body);

    const chestPack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.05), whiteMat);
    chestPack.position.set(0, 0.33, 0.145);
    group.add(chestPack);

    const chestDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    chestDot.position.set(-0.03, 0.34, 0.172);
    group.add(chestDot);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.032, 8, 18), whiteMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.47;
    group.add(collar);

    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.14), whiteMat);
    backpack.position.set(0, 0.32, -0.17);
    backpack.castShadow = true;
    group.add(backpack);

    addStubbyArms(group, whiteMat, suitMat, 0.195, 0.31);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 16), whiteMat);
    helmet.position.y = 0.65;
    helmet.castShadow = true;
    group.add(helmet);

    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.32,
      metalness: 0.85,
      roughness: 0.08,
      clearcoat: 1,
    });
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 16, 12, -Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.26, Math.PI * 0.48),
      visorMat,
    );
    visor.rotation.y = Math.PI / 2;
    visor.position.set(0, 0.65, 0.055);
    group.add(visor);

    const antRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.17, 6), whiteMat);
    antRod.position.set(-0.18, 0.81, -0.02);
    antRod.rotation.z = 0.22;
    group.add(antRod);

    const antTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.034, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    antTip.position.set(-0.2, 0.9, -0.02);
    group.add(antTip);
    topY = 0.96;
  } else if (styleId === 'robot') {
    // Chunky square robot head & torso + glowing cyan LED eyes + ear bolts + top antenna ball
    const silverMat = glossyMat(0xcbd5e1, 0.25, 0.72);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.24), suitMat);
    body.position.y = 0.27;
    body.castShadow = true;
    group.add(body);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.14, 0.04), silverMat);
    chestPlate.position.set(0, 0.3, 0.115);
    group.add(chestPlate);

    for (const dir of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.09), silverMat);
      arm.position.set(dir * 0.195, 0.28, 0);
      arm.rotation.z = dir * 0.16;
      arm.castShadow = true;
      group.add(arm);
    }

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.25), suitMat);
    head.position.y = 0.6;
    head.castShadow = true;
    group.add(head);

    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.03), darkMat);
    screen.position.set(0, 0.61, 0.12);
    group.add(screen);

    const ledMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    for (const dir of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.02), ledMat);
      eye.position.set(dir * 0.058, 0.615, 0.132);
      group.add(eye);

      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.06, 10), silverMat);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(dir * 0.175, 0.6, 0);
      group.add(bolt);
    }

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.18, 6), silverMat);
    rod.position.y = 0.81;
    group.add(rod);

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.9,
      }),
    );
    ball.position.y = 0.92;
    group.add(ball);
    topY = 0.99;
  } else if (styleId === 'bunny') {
    // Tall asymmetric twin white bunny ears with pink inner pads + cute bow tie + pom-pom tail
    const pinkMat = glossyMat(0xf472b6, 0.3, 0.0);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.185, 0.38, 16), suitMat);
    body.position.y = 0.28;
    body.castShadow = true;
    group.add(body);

    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), whiteMat);
    tail.position.set(0, 0.18, -0.175);
    group.add(tail);

    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.045), pinkMat);
    bow.position.set(0, 0.44, 0.115);
    group.add(bow);

    addStubbyArms(group, suitMat, whiteMat, 0.175, 0.3);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 14), whiteMat);
    head.position.y = 0.61;
    head.castShadow = true;
    group.add(head);

    addCuteEyes(group, 0.62, 0.158, 0.058, 0.023);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), pinkMat);
    nose.position.set(0, 0.585, 0.17);
    group.add(nose);

    // Left ear tall upright, right ear playfully tilted outward
    const earSpecs = [
      { x: -0.078, y: 0.9, rz: 0.14 },
      { x: 0.125, y: 0.855, rz: -0.56 },
    ];
    for (const es of earSpecs) {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.24, 5, 10), whiteMat);
      ear.scale.set(1, 1, 0.58);
      ear.position.set(es.x, es.y, -0.01);
      ear.rotation.z = es.rz;
      ear.castShadow = true;
      group.add(ear);

      const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.17, 4, 8), pinkMat);
      inner.scale.set(1, 1, 0.45);
      inner.position.set(es.x, es.y - 0.01, 0.018);
      inner.rotation.z = es.rz;
      group.add(inner);
    }
    topY = 1.12;
  } else if (styleId === 'chef') {
    // Chubby round body + white apron + mustache + towering puffy white chef toque
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 14), suitMat);
    body.scale.set(1.06, 1.08, 0.98);
    body.position.y = 0.28;
    body.castShadow = true;
    group.add(body);

    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.3, 0.05), whiteMat);
    apron.position.set(0, 0.26, 0.185);
    group.add(apron);

    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.032, 8, 16), glossyMat(0xef4444));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.46;
    group.add(scarf);

    addStubbyArms(group, whiteMat, skinMat, 0.21, 0.3);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 14), skinMat);
    head.position.y = 0.6;
    head.castShadow = true;
    group.add(head);

    addCuteEyes(group, 0.615, 0.14, 0.052, 0.02);
    const stacheMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.96, metalness: 0 });
    const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.095, 4, 8), stacheMat);
    stache.rotation.z = Math.PI / 2;
    stache.position.set(0, 0.56, 0.148);
    group.add(stache);

    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.15, 0.16, 16), whiteMat);
    hatBand.position.y = 0.77;
    hatBand.castShadow = true;
    group.add(hatBand);

    const puffOffsets: Array<[number, number, number, number]> = [
      [0, 0.94, 0, 0.145],
      [-0.1, 0.89, 0.04, 0.115],
      [0.1, 0.89, 0.04, 0.115],
      [0, 0.9, -0.09, 0.115],
    ];
    for (const [px, py, pz, pr] of puffOffsets) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(pr, 12, 10), whiteMat);
      puff.position.set(px, py, pz);
      puff.castShadow = true;
      group.add(puff);
    }
    topY = 1.11;
  } else if (styleId === 'cowboy') {
    // Widest dramatic brown cowboy hat brim + bright yellow hatband & triangular scarf
    const leatherMat = glossyMat(0x854d0e, 0.42, 0.05);
    const goldBandMat = glossyMat(0xfacc15, 0.28, 0.15);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.19, 0.37, 16), suitMat);
    body.position.y = 0.275;
    body.castShadow = true;
    group.add(body);

    const bandana = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.19, 4), goldBandMat);
    bandana.rotation.x = Math.PI;
    bandana.rotation.y = Math.PI / 4;
    bandana.scale.set(1.15, 1, 0.45);
    bandana.position.set(0, 0.39, 0.125);
    group.add(bandana);

    addStubbyArms(group, suitMat, skinMat, 0.185, 0.29);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 14), skinMat);
    head.position.y = 0.59;
    head.castShadow = true;
    group.add(head);

    addCuteEyes(group, 0.595, 0.136, 0.05, 0.02);

    // Super wide brim
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.042, 22), leatherMat);
    brim.scale.set(1.06, 1, 0.9);
    brim.position.y = 0.71;
    brim.castShadow = true;
    group.add(brim);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.168, 0.05, 16), goldBandMat);
    band.position.y = 0.755;
    group.add(band);

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.16, 0.16, 16), leatherMat);
    crown.position.y = 0.85;
    crown.castShadow = true;
    group.add(crown);
    topY = 0.95;
  } else if (styleId === 'propeller') {
    // Sporty striped tee + baseball cap with bright yellow bill + spinning red/yellow rotor!
    const yellowMat = glossyMat(0xfacc15, 0.22, 0.05);
    const redMat = glossyMat(0xef4444, 0.22, 0.05);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.38, 16), suitMat);
    body.position.y = 0.28;
    body.castShadow = true;
    group.add(body);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.146, 0.158, 0.09, 16), whiteMat);
    stripe.position.y = 0.27;
    group.add(stripe);

    addStubbyArms(group, whiteMat, skinMat, 0.175, 0.3);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 14), skinMat);
    head.position.y = 0.6;
    head.castShadow = true;
    group.add(head);

    addCuteEyes(group, 0.605, 0.14, 0.052, 0.021);

    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      redMat,
    );
    capDome.position.y = 0.625;
    capDome.castShadow = true;
    group.add(capDome);

    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, 0.18), yellowMat);
    bill.position.set(0, 0.67, 0.16);
    bill.rotation.x = 0.12;
    bill.castShadow = true;
    group.add(bill);

    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 8), whiteMat);
    pin.position.y = 0.83;
    group.add(pin);

    const rotor = new THREE.Group();
    rotor.position.y = 0.875;
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.068), yellowMat);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.024, 0.42), redMat);
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), redMat);
    rotor.add(blade1, blade2, hub);
    group.add(rotor);
    propeller = rotor;
    topY = 0.94;
  } else if (styleId === 'afro') {
    // Huge warm matte chestnut puffy disco afro + bright headband & yellow retro shades
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x6b3a22, roughness: 0.94, metalness: 0 });
    const shadeMat = glossyMat(0xfde047, 0.12, 0.45);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.21, 0.38, 16), suitMat);
    body.position.y = 0.28;
    body.castShadow = true;
    group.add(body);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.18), whiteMat);
    collar.position.set(0, 0.45, 0.02);
    group.add(collar);

    addStubbyArms(group, suitMat, skinMat, 0.19, 0.3);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), skinMat);
    head.position.set(0, 0.59, 0.03);
    group.add(head);

    const hairCore = new THREE.Mesh(new THREE.SphereGeometry(0.245, 18, 16), hairMat);
    hairCore.scale.set(1.14, 1.0, 1.02);
    hairCore.position.set(0, 0.7, -0.055);
    hairCore.castShadow = true;
    group.add(hairCore);

    const tufts: Array<[number, number, number, number]> = [
      [-0.21, 0.72, 0.02, 0.11],
      [0.21, 0.72, 0.02, 0.11],
      [-0.14, 0.87, -0.02, 0.105],
      [0.14, 0.87, -0.02, 0.105],
      [0, 0.9, -0.04, 0.11],
    ];
    for (const [tx, ty, tz, tr] of tufts) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(tr, 10, 8), hairMat);
      tuft.position.set(tx, ty, tz);
      group.add(tuft);
    }

    const headband = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.024, 8, 22), shadeMat);
    headband.rotation.x = Math.PI / 2 - 0.18;
    headband.position.set(0, 0.71, -0.025);
    group.add(headband);

    // Oversized bright retro sunglasses
    const visorBar = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.09, 0.045), shadeMat);
    visorBar.position.set(0, 0.6, 0.165);
    group.add(visorBar);
    const lensL = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.058, 0.015), darkMat);
    lensL.position.set(-0.062, 0.6, 0.188);
    const lensR = lensL.clone();
    lensR.position.x = 0.062;
    group.add(lensL, lensR);
    topY = 1.02;
  } else {
    // 'dino': chunky dino onesie + cream belly + bright orange/yellow dorsal spikes + tail!
    const spikeMat = glossyMat(0xf97316, 0.25, 0.05);
    const bellyMat = glossyMat(0xfef9c3, 0.35, 0.0);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 14), suitMat);
    body.scale.set(1.0, 1.08, 1.05);
    body.position.y = 0.28;
    body.castShadow = true;
    group.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), bellyMat);
    belly.scale.set(0.82, 1.02, 0.52);
    belly.position.set(0, 0.27, 0.155);
    group.add(belly);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 10), suitMat);
    tail.rotation.x = -Math.PI * 0.42;
    tail.position.set(0, 0.19, -0.25);
    tail.castShadow = true;
    group.add(tail);

    addStubbyArms(group, suitMat, bellyMat, 0.19, 0.29);

    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), suitMat);
    hood.position.y = 0.62;
    hood.castShadow = true;
    group.add(hood);

    const face = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), skinMat);
    face.scale.set(0.95, 0.9, 0.72);
    face.position.set(0, 0.6, 0.1);
    group.add(face);
    addCuteEyes(group, 0.615, 0.19, 0.048, 0.02);

    // Jagged bright orange dorsal spikes over head & back
    const spikes: Array<[number, number, number, number]> = [
      [0.82, 0.05, 0.35, 0.072],
      [0.83, -0.08, -0.35, 0.08],
      [0.72, -0.19, -1.05, 0.075],
      [0.54, -0.23, -1.45, 0.07],
      [0.36, -0.23, -1.65, 0.068],
    ];
    for (const [sy, sz, rx, sr] of spikes) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(sr, sr * 2.1, 4), spikeMat);
      spike.position.set(0, sy, sz);
      spike.rotation.x = rx;
      spike.castShadow = true;
      group.add(spike);
    }
    topY = 0.94;
  }

  return { group, topY, propeller };
}
