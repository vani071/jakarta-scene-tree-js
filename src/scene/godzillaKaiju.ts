import * as THREE from 'three';

export const GODZILLA_HEIGHT_METERS = 300;

interface LoftRing {
  y: number;
  z: number;
  rx: number;
  rz: number;
  ridge?: number;
}

/**
 * Merges an array of BufferGeometries (position, normal, uv) into a single clean
 * non-indexed BufferGeometry ready for Meshopt GLB export.
 */
function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i];
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)
      );
    }
    totalVerts += g.attributes.position.count;
    clean.push(g);
    raw.dispose();
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < clean.length; i++) {
    const g = clean[i];
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    for (let k = 0; k < p.count; k++) {
      const i3 = (offset + k) * 3;
      const i2 = (offset + k) * 2;
      pos[i3] = p.getX(k);
      pos[i3 + 1] = p.getY(k);
      pos[i3 + 2] = p.getZ(k);
      norm[i3] = n.getX(k);
      norm[i3 + 1] = n.getY(k);
      norm[i3 + 2] = n.getZ(k);
      uv[i2] = u.getX(k);
      uv[i2 + 1] = u.getY(k);
    }
    offset += p.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Lofts an organic sculpted muscular cross-section along vertical rings with
 * armored iguana/reptilian scute ridges and clean spherical/cylindrical UVs.
 */
function createOrganicLoft(rings: LoftRing[], radialSegs = 16): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const v = r / Math.max(1, rings.length - 1);
    const ridgeAmp = ring.ridge ?? 0.045;

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Iguana-style dorsal/lateral ribbing + subtle ventral scale segmentation
      const rib =
        1.0 +
        Math.cos(theta * 7.0) * ridgeAmp +
        Math.sin(r * 1.75) * 0.024 +
        Math.max(0, sinT) * Math.sin(r * 3.1) * 0.018;
      const px = cosT * ring.rx * rib;
      const pz = ring.z + sinT * ring.rz * rib;
      positions.push(px, ring.y, pz);
      uvs.push(u * 2.0, v * 3.0);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = (r + 1) * stride + s;
      const c = (r + 1) * stride + (s + 1);
      const d = r * stride + (s + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Cap bottom and top cleanly
  const bottomCenterIdx = positions.length / 3;
  positions.push(0, rings[0].y, rings[0].z);
  uvs.push(0.5, 0);
  for (let s = 0; s < radialSegs; s++) {
    indices.push(bottomCenterIdx, s + 1, s);
  }

  const topRing = rings[rings.length - 1];
  const topRingStart = (rings.length - 1) * stride;
  const topCenterIdx = positions.length / 3;
  positions.push(0, topRing.y, topRing.z);
  uvs.push(0.5, 1);
  for (let s = 0; s < radialSegs; s++) {
    indices.push(topCenterIdx, topRingStart + s, topRingStart + s + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a single jagged crystalline dorsal spine plate (blending iguana crest
 * serrations with Godzilla's iconic maple-leaf dorsal silhouette).
 */
function createDorsalPlateGeometry(
  height: number,
  length: number,
  thickness: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-length * 0.5, 0);
  shape.lineTo(-length * 0.36, height * 0.42);
  shape.lineTo(-length * 0.44, height * 0.56);
  shape.lineTo(-length * 0.14, height * 0.78);
  shape.lineTo(0.0, height);
  shape.lineTo(length * 0.18, height * 0.72);
  shape.lineTo(length * 0.38, height * 0.52);
  shape.lineTo(length * 0.28, height * 0.34);
  shape.lineTo(length * 0.5, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.35,
    bevelSize: thickness * 0.22,
    bevelSegments: 1,
    curveSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates one articulated muscular iguana-armored Godzilla leg (hip = origin, foot sole at y = -0.36).
 */
function createLegGeometry(sideSign: number): {
  leg: THREE.BufferGeometry;
  claws: THREE.BufferGeometry;
} {
  const legParts: THREE.BufferGeometry[] = [];
  const clawParts: THREE.BufferGeometry[] = [];

  const legRings: LoftRing[] = [
    { y: -0.345, z: 0.025, rx: 0.066, rz: 0.09, ridge: 0.055 }, // broad padded heel & foot base
    { y: -0.30, z: 0.012, rx: 0.053, rz: 0.064, ridge: 0.045 }, // ankle
    { y: -0.21, z: -0.015, rx: 0.06, rz: 0.068, ridge: 0.055 }, // calf muscle
    { y: -0.14, z: 0.018, rx: 0.07, rz: 0.08, ridge: 0.06 }, // heavy forward-angled knee
    { y: -0.05, z: 0.005, rx: 0.09, rz: 0.10, ridge: 0.065 }, // massive upper thigh
    { y: 0.04, z: -0.005, rx: 0.074, rz: 0.084, ridge: 0.045 }, // hip socket cap
  ];
  legParts.push(createOrganicLoft(legRings, 14));

  // Iguana-style raised osteoderm osteoscute bosses running down the outer thigh & knee
  const bosses: Array<[number, number, number, number]> = [
    [sideSign * 0.082, -0.04, 0.032, 0.019],
    [sideSign * 0.074, -0.10, 0.048, 0.017],
    [sideSign * 0.062, -0.15, 0.066, 0.016],
    [sideSign * 0.054, -0.22, 0.028, 0.014],
  ];
  for (let b = 0; b < bosses.length; b++) {
    const [bx, by, bz, br] = bosses[b];
    const boss = new THREE.ConeGeometry(br, br * 1.45, 6);
    boss.rotateZ(-sideSign * 1.05);
    boss.rotateX(0.35);
    boss.translate(bx, by, bz);
    legParts.push(boss);
  }

  // 4 splayed thick reptilian toes + curved keratin claws planted flush at y = -0.36
  const toeAngles = [-0.46, -0.16, 0.16, 0.46];
  for (let t = 0; t < toeAngles.length; t++) {
    const a = toeAngles[t] * sideSign;
    const isOuter = t === 0 || t === 3;
    const toeLen = isOuter ? 0.062 : 0.078;
    const toe = new THREE.CylinderGeometry(0.016, 0.024, toeLen, 7);
    toe.rotateX(Math.PI / 2);
    toe.rotateY(a);
    toe.translate(Math.sin(a) * 0.055, -0.344, 0.055 + Math.cos(a) * 0.045);
    legParts.push(toe);

    const claw = new THREE.ConeGeometry(0.015, 0.042, 6);
    claw.rotateX(Math.PI * 0.56);
    claw.rotateY(a);
    claw.translate(
      Math.sin(a) * (0.055 + toeLen * 0.65),
      -0.348,
      0.055 + Math.cos(a) * (0.045 + toeLen * 0.65)
    );
    clawParts.push(claw);
  }

  return { leg: mergeParts(legParts), claws: mergeParts(clawParts) };
}

/**
 * Creates one articulated muscular iguana-armored Godzilla arm (pivoted at shoulder = origin).
 */
function createArmGeometry(sideSign: number): {
  arm: THREE.BufferGeometry;
  claws: THREE.BufferGeometry;
} {
  const armParts: THREE.BufferGeometry[] = [];
  const clawParts: THREE.BufferGeometry[] = [];

  // Muscular upper arm angling down & outward
  const upper = new THREE.CylinderGeometry(0.036, 0.05, 0.135, 10);
  upper.rotateZ(sideSign * 0.34);
  upper.rotateX(0.28);
  upper.translate(sideSign * 0.024, -0.055, 0.02);
  armParts.push(upper);

  // Iguana shoulder & elbow osteoderm spurs
  const shoulderSpur = new THREE.ConeGeometry(0.018, 0.032, 6);
  shoulderSpur.rotateZ(-sideSign * 1.1);
  shoulderSpur.translate(sideSign * 0.052, -0.02, 0.012);
  armParts.push(shoulderSpur);

  const elbowSpur = new THREE.ConeGeometry(0.014, 0.028, 6);
  elbowSpur.rotateX(-0.9);
  elbowSpur.rotateZ(-sideSign * 0.5);
  elbowSpur.translate(sideSign * 0.044, -0.105, -0.005);
  armParts.push(elbowSpur);

  // Heavy forearm bent forward toward chest/prey
  const forearm = new THREE.CylinderGeometry(0.028, 0.036, 0.13, 10);
  forearm.rotateX(1.08);
  forearm.rotateZ(-sideSign * 0.14);
  forearm.translate(sideSign * 0.042, -0.135, 0.085);
  armParts.push(forearm);

  // Broad clawed hand palm
  const palm = new THREE.DodecahedronGeometry(0.032, 1);
  palm.scale(0.9, 0.78, 1.15);
  palm.translate(sideSign * 0.042, -0.162, 0.145);
  armParts.push(palm);

  // 4 curved razor talons
  for (let c = -1.5; c <= 1.5; c += 1.0) {
    const claw = new THREE.ConeGeometry(0.008, 0.038, 5);
    claw.rotateX(Math.PI * 0.68);
    claw.rotateY(c * 0.18);
    claw.translate(sideSign * 0.042 + c * 0.013, -0.172, 0.176);
    clawParts.push(claw);
  }

  return { arm: mergeParts(armParts), claws: mergeParts(clawParts) };
}

/**
 * Creates a tapered organic reptilian tail segment extending along local -Z from z = 0 to z = -length.
 */
function createTailSegmentGeometry(
  length: number,
  rStartX: number,
  rStartY: number,
  rEndX: number,
  rEndY: number,
  plateCount: number,
  plateScale: number
): { body: THREE.BufferGeometry; plates: THREE.BufferGeometry } {
  const segs = 7;
  const rings: LoftRing[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    rings.push({
      y: -t * length,
      z: 0,
      rx: THREE.MathUtils.lerp(rStartX, rEndX, t),
      rz: THREE.MathUtils.lerp(rStartY, rEndY, t),
      ridge: 0.06,
    });
  }
  const body = createOrganicLoft(rings, 12);
  body.rotateX(-Math.PI / 2);

  const plateParts: THREE.BufferGeometry[] = [];
  for (let p = 0; p < plateCount; p++) {
    const t = (p + 0.5) / plateCount;
    const h = plateScale * THREE.MathUtils.lerp(1.0, 0.58, t);
    const l = h * 0.85;
    const th = h * 0.24;
    const plate = createDorsalPlateGeometry(h, l, th);
    const topY = THREE.MathUtils.lerp(rStartY, rEndY, t) * 0.82;
    plate.rotateX(-0.24);
    plate.translate(0, topY, -t * length);
    plateParts.push(plate);
  }

  return {
    body,
    plates: plateParts.length > 0 ? mergeParts(plateParts) : new THREE.BufferGeometry(),
  };
}

/**
 * Builds the canonical articulated 300m-scale iguana-detailed Godzilla kaiju BufferGeometry kit
 * (normalized to height = 1.0 unit with soles at y = 0.0, scaled to 300m at runtime).
 * Shared identically by scripts/compress-models.ts (Meshopt GLB) and runtime fallback.
 */
export function createGodzillaGeometryKit(): Record<string, THREE.BufferGeometry> {
  // 1. Massive Upright Theropod Torso + Iguana Neck Dewlap Throat Fan + Ribbed Ventral Scales
  const torsoParts: THREE.BufferGeometry[] = [];
  const torsoRings: LoftRing[] = [
    { y: 0.27, z: -0.03, rx: 0.105, rz: 0.12, ridge: 0.045 }, // lower pelvis
    { y: 0.36, z: -0.015, rx: 0.148, rz: 0.155, ridge: 0.055 }, // heavy hip girth
    { y: 0.48, z: 0.005, rx: 0.142, rz: 0.145, ridge: 0.065 }, // muscular waist
    { y: 0.60, z: 0.025, rx: 0.156, rz: 0.148, ridge: 0.065 }, // broad barrel chest
    { y: 0.72, z: 0.038, rx: 0.146, rz: 0.128, ridge: 0.055 }, // heavy shoulders
    { y: 0.80, z: 0.042, rx: 0.098, rz: 0.096, ridge: 0.055 }, // thick base of neck
    { y: 0.88, z: 0.048, rx: 0.072, rz: 0.078, ridge: 0.055 }, // mid neck
    { y: 0.935, z: 0.054, rx: 0.058, rz: 0.064, ridge: 0.045 }, // upper neck joint
  ];
  torsoParts.push(createOrganicLoft(torsoRings, 16));

  // Iguana-style throat dewlap skin fold + serrated gular spines along front of neck
  const dewlapShape = new THREE.Shape();
  dewlapShape.moveTo(0, 0.90);
  dewlapShape.lineTo(0.052, 0.86);
  dewlapShape.lineTo(0.068, 0.80);
  dewlapShape.lineTo(0.054, 0.73);
  dewlapShape.lineTo(0.018, 0.67);
  dewlapShape.lineTo(0, 0.69);
  dewlapShape.closePath();
  const dewlapGeo = new THREE.ExtrudeGeometry(dewlapShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.007,
    bevelSegments: 1,
    curveSegments: 2,
  });
  dewlapGeo.translate(0, 0, -0.011);
  dewlapGeo.rotateY(-Math.PI / 2);
  dewlapGeo.translate(0, 0, 0.11);
  torsoParts.push(dewlapGeo);

  // Serrated iguana dewlap/gular throat spikes along the front crest
  for (let d = 0; d < 6; d++) {
    const dt = d / 5;
    const sp = new THREE.ConeGeometry(0.009, 0.026, 5);
    sp.rotateX(Math.PI * 0.42);
    sp.translate(0, 0.875 - dt * 0.175, 0.158 + Math.sin(dt * Math.PI) * 0.022);
    torsoParts.push(sp);
  }

  // Sculpted armored iguana chest/collar osteoderm ridge folds
  for (let row = 0; row < 4; row++) {
    const ry = 0.43 + row * 0.088;
    const rx = 0.115 + Math.sin((row / 3) * Math.PI) * 0.025;
    const chestPlate = new THREE.CylinderGeometry(rx * 0.92, rx, 0.032, 10, 1, false, -0.85, 1.7);
    chestPlate.scale(1.0, 1.0, 0.55);
    chestPlate.translate(0, ry, 0.105 + row * 0.008);
    torsoParts.push(chestPlate);
  }

  const gzTorso = mergeParts(torsoParts);

  // 2. Sculpted Predatory Iguana-Kaiju Head (Upper Skull + Nasal Tubercles + Subtympanic Cheek Shields + Brow Crests)
  // Pivoted at neck joint (0, 0.92, 0.052) so local origin = head pivot, top crest at local y = +0.08 -> world y = 1.00!
  const headParts: THREE.BufferGeometry[] = [];
  const cranium = new THREE.DodecahedronGeometry(0.056, 1);
  cranium.scale(0.96, 0.88, 1.16);
  cranium.translate(0, 0.032, 0.016);
  headParts.push(cranium);

  // Flared angular iguana-crocodilian snout
  const snout = createOrganicLoft(
    [
      { y: 0.0, z: 0.0, rx: 0.048, rz: 0.036, ridge: 0.07 },
      { y: 0.055, z: 0.002, rx: 0.039, rz: 0.029, ridge: 0.065 },
      { y: 0.108, z: 0.005, rx: 0.027, rz: 0.022, ridge: 0.055 },
    ],
    12
  );
  snout.rotateX(Math.PI / 2);
  snout.translate(0, 0.032, 0.042);
  headParts.push(snout);

  // Characteristic iguana nasal horn tubercles along the bridge of the snout
  for (let n = 0; n < 3; n++) {
    const nasalSpur = new THREE.ConeGeometry(0.0085 - n * 0.0012, 0.022 - n * 0.002, 5);
    nasalSpur.rotateX(0.28);
    nasalSpur.translate(0, 0.058 - n * 0.004, 0.075 + n * 0.026);
    headParts.push(nasalSpur);
  }

  // Prominent spiked iguana brow ridges, cheek crests & iconic circular subtympanic jaw shields
  for (const sgn of [-1, 1]) {
    const brow = new THREE.BoxGeometry(0.024, 0.019, 0.062);
    brow.rotateY(sgn * 0.16);
    brow.rotateZ(-sgn * 0.24);
    brow.translate(sgn * 0.036, 0.063, 0.048);
    headParts.push(brow);

    // Supraorbital iguana crest tubercles along each brow
    for (let k = 0; k < 3; k++) {
      const browHorn = new THREE.ConeGeometry(0.007, 0.018, 5);
      browHorn.rotateZ(-sgn * 0.45);
      browHorn.rotateX(-0.2);
      browHorn.translate(sgn * (0.042 - k * 0.003), 0.074, 0.026 + k * 0.022);
      headParts.push(browHorn);
    }

    // Cheek horn scute
    const cheek = new THREE.ConeGeometry(0.022, 0.054, 6);
    cheek.rotateX(-Math.PI * 0.42);
    cheek.rotateZ(sgn * 0.35);
    cheek.translate(sgn * 0.051, 0.018, 0.004);
    headParts.push(cheek);

    // Iconic large circular iguana subtympanic cheek shield plate
    const shield = new THREE.CylinderGeometry(0.021, 0.023, 0.012, 10);
    shield.rotateZ(Math.PI / 2);
    shield.translate(sgn * 0.052, 0.014, 0.022);
    headParts.push(shield);
  }

  // Nuchal iguana comb crest spines crowning the back of the skull
  for (let nc = 0; nc < 3; nc++) {
    const comb = new THREE.ConeGeometry(0.009, 0.032 - nc * 0.004, 5);
    comb.rotateX(-0.62);
    comb.translate(0, 0.068 - nc * 0.012, -0.018 - nc * 0.018);
    headParts.push(comb);
  }

  const gzHeadUpper = mergeParts(headParts);

  // Glowing golden predator eyes seated under brow ridges
  const eyeParts: THREE.BufferGeometry[] = [];
  for (const sgn of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.0115, 8, 8);
    eye.scale(0.75, 0.85, 1.18);
    eye.translate(sgn * 0.04, 0.049, 0.058);
    eyeParts.push(eye);
  }
  const gzEyes = mergeParts(eyeParts);

  // Inner atomic mouth/throat glow core (revealed intensely when Godzilla opens jaws to roar)
  const mouthCore = new THREE.SphereGeometry(0.032, 10, 8);
  mouthCore.scale(0.85, 0.72, 1.55);
  mouthCore.translate(0, 0.016, 0.052);
  const gzMouthGlow = mergeParts([mouthCore]);

  // Upper fangs + Lower jaw + Lower fangs
  const upperTeethParts: THREE.BufferGeometry[] = [];
  const lowerTeethParts: THREE.BufferGeometry[] = [];
  for (const sgn of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const tz = 0.062 + k * 0.016;
      const tx = sgn * (0.034 - k * 0.0042);
      const uFang = new THREE.ConeGeometry(0.0052, 0.019, 4);
      uFang.rotateX(Math.PI);
      uFang.translate(tx, 0.012, tz);
      upperTeethParts.push(uFang);

      const lFang = new THREE.ConeGeometry(0.0048, 0.017, 4);
      lFang.translate(tx * 0.92, 0.008, tz - 0.006);
      lowerTeethParts.push(lFang);
    }
  }
  const gzUpperTeeth = mergeParts(upperTeethParts);

  // Articulated Lower Jaw with armored iguana chin scutes (pivoted at jaw hinge local y = 0.004, z = 0.02)
  const jawParts: THREE.BufferGeometry[] = [];
  const jawBase = createOrganicLoft(
    [
      { y: 0.0, z: 0.0, rx: 0.042, rz: 0.024, ridge: 0.06 },
      { y: 0.06, z: 0.0, rx: 0.033, rz: 0.019, ridge: 0.055 },
      { y: 0.104, z: 0.004, rx: 0.023, rz: 0.015, ridge: 0.045 },
    ],
    10
  );
  jawBase.rotateX(Math.PI / 2);
  jawBase.translate(0, -0.006, 0.022);
  jawParts.push(jawBase);

  // Serrated chin osteoderm ridge under lower jaw
  for (let c = 0; c < 3; c++) {
    const chinSpur = new THREE.ConeGeometry(0.007, 0.018, 5);
    chinSpur.rotateX(Math.PI * 0.85);
    chinSpur.translate(0, -0.024, 0.048 + c * 0.024);
    jawParts.push(chinSpur);
  }
  const gzJawLower = mergeParts(jawParts);
  const gzLowerTeeth = mergeParts(lowerTeethParts);

  // 3. Iconic 3-Row Jagged Iguana-Crested Atomic Dorsal Spines along Neck, Back & Pelvis
  const dorsalParts: THREE.BufferGeometry[] = [];
  const spineTrack: Array<{ y: number; z: number; size: number; tilt: number }> = [
    { y: 0.91, z: -0.004, size: 0.046, tilt: -0.45 },
    { y: 0.85, z: -0.026, size: 0.068, tilt: -0.58 },
    { y: 0.77, z: -0.065, size: 0.102, tilt: -0.78 },
    { y: 0.67, z: -0.105, size: 0.138, tilt: -0.96 },
    { y: 0.56, z: -0.128, size: 0.154, tilt: -1.08 },
    { y: 0.45, z: -0.135, size: 0.134, tilt: -1.16 },
    { y: 0.35, z: -0.136, size: 0.102, tilt: -1.24 },
  ];
  for (let i = 0; i < spineTrack.length; i++) {
    const sp = spineTrack[i];
    const centerFin = createDorsalPlateGeometry(sp.size, sp.size * 0.78, sp.size * 0.22);
    centerFin.rotateX(sp.tilt);
    centerFin.translate(0, sp.y, sp.z);
    dorsalParts.push(centerFin);

    if (i >= 1) {
      for (const sgn of [-1, 1]) {
        const sideFin = createDorsalPlateGeometry(
          sp.size * 0.64,
          sp.size * 0.54,
          sp.size * 0.18
        );
        sideFin.rotateX(sp.tilt + 0.08);
        sideFin.rotateZ(-sgn * 0.36);
        sideFin.translate(sgn * (0.042 + sp.size * 0.24), sp.y - 0.01, sp.z + 0.022);
        dorsalParts.push(sideFin);
      }
    }
  }
  const gzDorsalPlates = mergeParts(dorsalParts);

  // 4. Articulated Legs, Arms & Talons
  const leftLeg = createLegGeometry(-1);
  const rightLeg = createLegGeometry(1);
  const leftArm = createArmGeometry(-1);
  const rightArm = createArmGeometry(1);

  // 5. Four Articulated Sweeping Tail Segments (total tail length ~1.10x height = ~330m!)
  const tail0 = createTailSegmentGeometry(0.30, 0.105, 0.115, 0.076, 0.085, 3, 0.084);
  const tail1 = createTailSegmentGeometry(0.28, 0.076, 0.084, 0.052, 0.058, 3, 0.058);
  const tail2 = createTailSegmentGeometry(0.26, 0.052, 0.058, 0.030, 0.035, 2, 0.038);
  const tail3 = createTailSegmentGeometry(0.24, 0.030, 0.034, 0.008, 0.010, 2, 0.022);

  return {
    gzTorso,
    gzHeadUpper,
    gzEyes,
    gzMouthGlow,
    gzUpperTeeth,
    gzJawLower,
    gzLowerTeeth,
    gzDorsalPlates,
    gzLegLeft: leftLeg.leg,
    gzClawLeft: leftLeg.claws,
    gzLegRight: rightLeg.leg,
    gzClawRight: rightLeg.claws,
    gzArmLeft: leftArm.arm,
    gzArmClawLeft: leftArm.claws,
    gzArmRight: rightArm.arm,
    gzArmClawRight: rightArm.claws,
    gzTail0: tail0.body,
    gzTailPlates0: tail0.plates,
    gzTail1: tail1.body,
    gzTailPlates1: tail1.plates,
    gzTail2: tail2.body,
    gzTailPlates2: tail2.plates,
    gzTail3: tail3.body,
    gzTailPlates3: tail3.plates,
  };
}

/**
 * Generates high-detail 1024x1024 procedural marine/green iguana PBR textures:
 * - Albedo map: banded deep olive-emerald / charcoal-slate reptilian stripes, pebbled mosaic
 *   scales, dark ambient-occluded crevices, subtle mossy-teal scale crown iridescence, and
 *   raised conical osteoderm tubercles.
 * - Roughness map: glossy keratin scale domes contrasting with matte dusty crevices.
 * - Sobel tangent-space Normal map: deep multi-frequency sculptural relief across every scale.
 */
function createIguanaKaijuSkinTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const aCanvas = document.createElement('canvas');
  const hCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = hCanvas.width = rCanvas.width = size;
  aCanvas.height = hCanvas.height = rCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const hCtx = hCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;

  // Deep recessed reptilian skin-fold crevice base
  aCtx.fillStyle = '#121a16';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(28, 28, 28)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(232, 232, 232)'; // Matte dusty crevices (~0.91 roughness)
  rCtx.fillRect(0, 0, size, size);

  let s = 19541103;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Helper to evaluate natural iguana banded dorsal pattern (charcoal-black bands alternating with deep mossy-olive/teal-slate)
  const sampleBandTint = (x: number, y: number): [number, number, number] => {
    const ny = y / size;
    const nx = x / size;
    const wave =
      Math.sin(ny * Math.PI * 10.0 + Math.sin(nx * Math.PI * 4.0) * 0.9) * 0.5 + 0.5;
    const mottle =
      Math.sin(nx * Math.PI * 6.0 + ny * Math.PI * 8.0) * 0.5 + 0.5;
    // Deep volcanic-iguana charcoal band vs rich forest-olive / marine-iguana jade-slate scales
    const r = THREE.MathUtils.lerp(28, 66, wave) + mottle * 14;
    const g = THREE.MathUtils.lerp(36, 92, wave) + mottle * 18;
    const b = THREE.MathUtils.lerp(33, 74, wave) + (1 - mottle) * 14;
    return [r, g, b];
  };

  // Layer 1: Fine granular iguana pebbled micro-scales (dense tessellated mosaic)
  const microRows = 64;
  const microCols = 48;
  const mrh = size / microRows;
  const mcw = size / microCols;

  const drawPolygonScale = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    sides: number,
    rot: number
  ) => {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      const px = cx + Math.cos(a) * rx;
      const py = cy + Math.sin(a) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  for (let r = 0; r < microRows; r++) {
    const offX = (r % 2) * (mcw * 0.5);
    for (let c = -1; c <= microCols; c++) {
      const jitterX = (rand() - 0.5) * mcw * 0.18;
      const jitterY = (rand() - 0.5) * mrh * 0.18;
      const cx = c * mcw + offX + mcw * 0.5 + jitterX;
      const cy = r * mrh + mrh * 0.5 + jitterY;

      const [br, bg, bb] = sampleBandTint(cx, cy);
      const vScale = 0.82 + rand() * 0.36;
      const rx = mcw * (0.41 + rand() * 0.08);
      const ry = mrh * (0.43 + rand() * 0.08);
      const rot = (rand() - 0.5) * 0.35;

      // Radial domed shading inside each polygonal iguana scale (dark outer rim -> olive-jade keratin crown)
      const grad = aCtx.createRadialGradient(
        cx - rx * 0.18,
        cy - ry * 0.18,
        rx * 0.08,
        cx,
        cy,
        Math.max(rx, ry)
      );
      const cr = Math.min(255, Math.round(br * vScale * 1.28));
      const cg = Math.min(255, Math.round(bg * vScale * 1.32));
      const cb = Math.min(255, Math.round(bb * vScale * 1.24));
      const er = Math.max(8, Math.round(br * vScale * 0.52));
      const eg = Math.max(10, Math.round(bg * vScale * 0.54));
      const eb = Math.max(10, Math.round(bb * vScale * 0.54));
      grad.addColorStop(0.0, `rgb(${cr}, ${cg}, ${cb})`);
      grad.addColorStop(0.72, `rgb(${Math.round(br * vScale)}, ${Math.round(bg * vScale)}, ${Math.round(bb * vScale)})`);
      grad.addColorStop(1.0, `rgb(${er}, ${eg}, ${eb})`);

      aCtx.fillStyle = grad;
      drawPolygonScale(aCtx, cx, cy, rx, ry, 6, rot);
      aCtx.fill();

      // Domed height bump per scale for deep crisp Sobel normal edges
      const hPeak = Math.round(135 + rand() * 52);
      const hGrad = hCtx.createRadialGradient(cx, cy, 0.5, cx, cy, Math.max(rx, ry));
      hGrad.addColorStop(0.0, `rgb(${hPeak}, ${hPeak}, ${hPeak})`);
      hGrad.addColorStop(0.78, `rgb(${Math.round(hPeak * 0.72)}, ${Math.round(hPeak * 0.72)}, ${Math.round(hPeak * 0.72)})`);
      hGrad.addColorStop(1.0, 'rgb(34, 34, 34)');
      hCtx.fillStyle = hGrad;
      drawPolygonScale(hCtx, cx, cy, rx * 0.94, ry * 0.94, 6, rot);
      hCtx.fill();

      // Roughness dome: sleek keratin crown (~108/255 = 0.42), rougher edge (~195/255 = 0.76)
      const rPeak = Math.round(98 + rand() * 34);
      const rGrad = rCtx.createRadialGradient(cx, cy, 0.5, cx, cy, Math.max(rx, ry));
      rGrad.addColorStop(0.0, `rgb(${rPeak}, ${rPeak}, ${rPeak})`);
      rGrad.addColorStop(0.85, 'rgb(198, 198, 198)');
      rGrad.addColorStop(1.0, 'rgb(232, 232, 232)');
      rCtx.fillStyle = rGrad;
      drawPolygonScale(rCtx, cx, cy, rx * 0.92, ry * 0.92, 6, rot);
      rCtx.fill();
    }
  }

  // Layer 2: Staggered raised conical iguana osteoderm tubercles (prominent armored nodules)
  const tubRows = 16;
  const tubCols = 12;
  const trh = size / tubRows;
  const tcw = size / tubCols;
  for (let r = 0; r < tubRows; r++) {
    const offX = (r % 2) * (tcw * 0.5);
    for (let c = 0; c < tubCols; c++) {
      if (rand() > 0.68) continue; // organic clustered iguana tubercle distribution
      const cx = (c * tcw + offX + (rand() - 0.5) * tcw * 0.35 + size) % size;
      const cy = (r * trh + (rand() - 0.5) * trh * 0.35 + size) % size;
      const rx = 12 + rand() * 11;
      const ry = 10 + rand() * 9;
      const [br, bg, bb] = sampleBandTint(cx, cy);

      // Draw wrapped across tile edges for seamless tiling
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const px = cx + ox;
          const py = cy + oy;
          if (px < -30 || px > size + 30 || py < -30 || py > size + 30) continue;

          // Dark recessed ring around the tubercle base
          aCtx.fillStyle = 'rgba(10, 14, 12, 0.68)';
          aCtx.beginPath();
          aCtx.ellipse(px, py, rx * 1.18, ry * 1.18, 0, 0, Math.PI * 2);
          aCtx.fill();

          // Peaked weathered sage-olive/slate tubercle ridge highlight
          const tGrad = aCtx.createRadialGradient(px - rx * 0.22, py - ry * 0.22, 1, px, py, rx);
          tGrad.addColorStop(
            0.0,
            `rgb(${Math.min(255, Math.round(br * 1.65 + 22))}, ${Math.min(255, Math.round(bg * 1.62 + 24))}, ${Math.min(255, Math.round(bb * 1.48 + 18))})`
          );
          tGrad.addColorStop(
            0.65,
            `rgb(${Math.round(br * 1.05)}, ${Math.round(bg * 1.08)}, ${Math.round(bb * 1.02)})`
          );
          tGrad.addColorStop(1.0, 'rgb(18, 24, 20)');
          aCtx.fillStyle = tGrad;
          aCtx.beginPath();
          aCtx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
          aCtx.fill();

          // Tall conical height bump (peaks at 250)
          const thGrad = hCtx.createRadialGradient(px, py, 1, px, py, rx);
          thGrad.addColorStop(0.0, 'rgb(252, 252, 252)');
          thGrad.addColorStop(0.55, 'rgb(188, 188, 188)');
          thGrad.addColorStop(1.0, 'rgb(36, 36, 36)');
          hCtx.fillStyle = thGrad;
          hCtx.beginPath();
          hCtx.ellipse(px, py, rx * 1.04, ry * 1.04, 0, 0, Math.PI * 2);
          hCtx.fill();

          // Polished hard keratin peak on tubercle (~0.34 roughness)
          const trGrad = rCtx.createRadialGradient(px, py, 1, px, py, rx);
          trGrad.addColorStop(0.0, 'rgb(84, 84, 84)');
          trGrad.addColorStop(0.7, 'rgb(148, 148, 148)');
          trGrad.addColorStop(1.0, 'rgb(228, 228, 228)');
          rCtx.fillStyle = trGrad;
          rCtx.beginPath();
          rCtx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
          rCtx.fill();
        }
      }
    }
  }

  // Layer 3: Subtle transverse reptilian skin-wrinkle creases
  aCtx.strokeStyle = 'rgba(10, 14, 12, 0.34)';
  hCtx.strokeStyle = 'rgba(20, 20, 20, 0.55)';
  aCtx.lineWidth = 2.2;
  hCtx.lineWidth = 3.0;
  for (let w = 0; w < 18; w++) {
    const wy = (w / 18) * size + (rand() - 0.5) * 16;
    aCtx.beginPath();
    hCtx.beginPath();
    for (let x = 0; x <= size; x += 32) {
      const yy = wy + Math.sin((x / size) * Math.PI * 4.0 + w * 1.3) * 7.5;
      if (x === 0) {
        aCtx.moveTo(x, yy);
        hCtx.moveTo(x, yy);
      } else {
        aCtx.lineTo(x, yy);
        hCtx.lineTo(x, yy);
      }
    }
    aCtx.stroke();
    hCtx.stroke();
  }

  // Convert height canvas to high-relief Sobel tangent-space normal map
  const src = hCtx.getImageData(0, 0, size, size).data;
  const out = new Uint8Array(size * size * 4);
  const strength = 3.2;
  const hAt = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return src[(wy * size + wx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx =
        hAt(x + 1, y - 1) +
        2 * hAt(x + 1, y) +
        hAt(x + 1, y + 1) -
        (hAt(x - 1, y - 1) + 2 * hAt(x - 1, y) + hAt(x - 1, y + 1));
      const dy =
        hAt(x - 1, y + 1) +
        2 * hAt(x, y + 1) +
        hAt(x + 1, y + 1) -
        (hAt(x - 1, y - 1) + 2 * hAt(x, y - 1) + hAt(x + 1, y - 1));
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 4);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 4);
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(3, 4);
  normalMap.anisotropy = maxAnisotropy;
  normalMap.needsUpdate = true;

  return { map, normalMap, roughnessMap };
}

/**
 * Generates striated ridge albedo + normal texture for Godzilla's iguana-crested dorsal spines.
 */
function createDorsalSpineTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, size, 0, 0);
  bg.addColorStop(0.0, '#182422');
  bg.addColorStop(0.55, '#2b4248');
  bg.addColorStop(1.0, '#78b8c8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Carved crystalline bone striations
  for (let i = 0; i < 42; i++) {
    const x = (i / 42) * size;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(16, 28, 30, 0.55)' : 'rgba(130, 210, 235, 0.28)';
    ctx.lineWidth = 2 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(x, size);
    ctx.lineTo(x + Math.sin(i * 0.8) * 14, 0);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createShockwaveRingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 36, 128, 128, 126);
  g.addColorStop(0.0, 'rgba(220, 210, 195, 0.0)');
  g.addColorStop(0.45, 'rgba(215, 206, 192, 0.14)');
  g.addColorStop(0.76, 'rgba(228, 222, 210, 0.62)');
  g.addColorStop(0.90, 'rgba(180, 174, 166, 0.25)');
  g.addColorStop(1.0, 'rgba(150, 145, 140, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface GodzillaStepResult {
  stomped: boolean;
  stompIntensity: number;
  roarStarted: boolean;
  roarLightningTriggered: boolean;
  roarIntensity: number;
  roarWorldOrigin: THREE.Vector3;
}

export interface GodzillaKaijuBundle {
  group: THREE.Group;
  setEnabled: (enabled: boolean) => void;
  isEnabled: () => boolean;
  triggerRoar: () => void;
  update: (delta: number, elapsedSec: number, cameraPos: THREE.Vector3) => GodzillaStepResult;
  dispose: () => void;
}

/**
 * Creates the colossal 300-meter articulated iguana-textured Godzilla kaiju backed by
 * Meshopt-compressed .glb geometry, walking across the city skyline with thunderous footstep
 * dust shockwaves, seismic earth-shake triggers, full-body atomic roar animation, and
 * synchronized 3D & screen-space lightning discharges. Hidden by default until toggled on.
 */
export function createGodzillaKaiju(
  renderer: THREE.WebGLRenderer,
  preloadedGeometries?: Record<string, THREE.BufferGeometry>
): GodzillaKaijuBundle {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'GodzillaKaiju300m';
  rootGroup.visible = false;

  const ownedGeoms: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];
  const localTextures: THREE.Texture[] = [];

  const fallbackKit = preloadedGeometries ? null : createGodzillaGeometryKit();
  if (fallbackKit) {
    Object.values(fallbackKit).forEach((g) => ownedGeoms.push(g));
  }
  const getGeo = (key: string): THREE.BufferGeometry => {
    const g = preloadedGeometries?.[key] ?? fallbackKit?.[key];
    if (g) return g;
    const fresh = createGodzillaGeometryKit()[key];
    ownedGeoms.push(fresh);
    return fresh;
  };

  // === HIGH-DETAIL IGUANA PBR MATERIALS ===
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const skinMaps = createIguanaKaijuSkinTextures(maxAniso);
  const dorsalTex = createDorsalSpineTexture(maxAniso);
  localTextures.push(skinMaps.map, skinMaps.normalMap, skinMaps.roughnessMap, dorsalTex);

  const skinMat = new THREE.MeshPhysicalMaterial({
    map: skinMaps.map,
    normalMap: skinMaps.normalMap,
    normalScale: new THREE.Vector2(1.85, 1.85),
    roughnessMap: skinMaps.roughnessMap,
    roughness: 0.92, // modulated down to ~0.36 on scale crowns by roughnessMap
    metalness: 0.06,
    clearcoat: 0.16, // subtle damp reptilian scale sheen
    clearcoatRoughness: 0.55,
    color: new THREE.Color('#c8d4c6'),
  });

  const dorsalMat = new THREE.MeshPhysicalMaterial({
    map: dorsalTex,
    color: new THREE.Color('#273d47'),
    emissive: new THREE.Color('#24d2ff'),
    emissiveIntensity: 0.65,
    roughness: 0.34,
    metalness: 0.22,
    clearcoat: 0.72,
    clearcoatRoughness: 0.2,
  });

  const clawMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cfc4ab'),
    roughness: 0.42,
    metalness: 0.08,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffd34d'),
    emissive: new THREE.Color('#ffae19'),
    emissiveIntensity: 2.0,
    roughness: 0.15,
    metalness: 0.1,
  });

  const mouthGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#74ebff'),
    transparent: true,
    opacity: 0.0,
  });

  localMats.push(skinMat, dorsalMat, clawMat, eyeMat, mouthGlowMat);

  // === ARTICULATED 300-METER RIG ===
  const walkerGroup = new THREE.Group();
  const rig = new THREE.Group();
  rig.scale.setScalar(GODZILLA_HEIGHT_METERS);
  walkerGroup.add(rig);
  rootGroup.add(walkerGroup);

  const mkMesh = (geoKey: string, mat: THREE.Material, castShadow = true) => {
    const m = new THREE.Mesh(getGeo(geoKey), mat);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  // Pelvis / Torso pivot so body bobs, arches back during roars, and sways heavily on each stride
  const bodyPivot = new THREE.Group();
  rig.add(bodyPivot);

  bodyPivot.add(mkMesh('gzTorso', skinMat));
  bodyPivot.add(mkMesh('gzDorsalPlates', dorsalMat));

  // Head & Jaw articulated sub-rig
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.92, 0.052);
  headPivot.add(mkMesh('gzHeadUpper', skinMat));
  headPivot.add(mkMesh('gzEyes', eyeMat, false));
  headPivot.add(mkMesh('gzUpperTeeth', clawMat, false));

  const mouthGlowMesh = mkMesh('gzMouthGlow', mouthGlowMat, false);
  mouthGlowMesh.visible = false;
  headPivot.add(mouthGlowMesh);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.004, 0.02);
  jawPivot.add(mkMesh('gzJawLower', skinMat));
  jawPivot.add(mkMesh('gzLowerTeeth', clawMat, false));
  headPivot.add(jawPivot);
  bodyPivot.add(headPivot);

  // Left & Right Legs (pivoted at hips y = 0.36 so foot soles rest at y = 0.0)
  const legLeftPivot = new THREE.Group();
  legLeftPivot.position.set(-0.095, 0.36, 0.0);
  legLeftPivot.add(mkMesh('gzLegLeft', skinMat));
  legLeftPivot.add(mkMesh('gzClawLeft', clawMat));
  rig.add(legLeftPivot);

  const legRightPivot = new THREE.Group();
  legRightPivot.position.set(0.095, 0.36, 0.0);
  legRightPivot.add(mkMesh('gzLegRight', skinMat));
  legRightPivot.add(mkMesh('gzClawRight', clawMat));
  rig.add(legRightPivot);

  // Left & Right Muscular Arms (pivoted at shoulders)
  const armLeftPivot = new THREE.Group();
  armLeftPivot.position.set(-0.128, 0.72, 0.045);
  armLeftPivot.add(mkMesh('gzArmLeft', skinMat));
  armLeftPivot.add(mkMesh('gzArmClawLeft', clawMat));
  bodyPivot.add(armLeftPivot);

  const armRightPivot = new THREE.Group();
  armRightPivot.position.set(0.128, 0.72, 0.045);
  armRightPivot.add(mkMesh('gzArmRight', skinMat));
  armRightPivot.add(mkMesh('gzArmClawRight', clawMat));
  bodyPivot.add(armRightPivot);

  // 4-Segment Hierarchical Whipping Tail Chain
  const tail0Pivot = new THREE.Group();
  tail0Pivot.position.set(0, 0.33, -0.105);
  tail0Pivot.add(mkMesh('gzTail0', skinMat));
  tail0Pivot.add(mkMesh('gzTailPlates0', dorsalMat));
  bodyPivot.add(tail0Pivot);

  const tail1Pivot = new THREE.Group();
  tail1Pivot.position.set(0, -0.02, -0.285);
  tail1Pivot.add(mkMesh('gzTail1', skinMat));
  tail1Pivot.add(mkMesh('gzTailPlates1', dorsalMat));
  tail0Pivot.add(tail1Pivot);

  const tail2Pivot = new THREE.Group();
  tail2Pivot.position.set(0, -0.015, -0.265);
  tail2Pivot.add(mkMesh('gzTail2', skinMat));
  tail2Pivot.add(mkMesh('gzTailPlates2', dorsalMat));
  tail1Pivot.add(tail2Pivot);

  const tail3Pivot = new THREE.Group();
  tail3Pivot.position.set(0, -0.01, -0.245);
  tail3Pivot.add(mkMesh('gzTail3', skinMat));
  tail3Pivot.add(mkMesh('gzTailPlates3', dorsalMat));
  tail2Pivot.add(tail3Pivot);

  // === 3D DYNAMIC ROAR ATOMIC LIGHTNING RIBBONS (ZERO PER-FRAME GC) ===
  // 6 forked lightning bolts crackling off dorsal plates & erupting skyward from Godzilla's jaws during roars
  const BOLT_COUNT = 6;
  const BOLT_SEGS = 10;
  // Each segment renders 2 crossed quads (4 triangles = 12 verts) so bolts stay visible from any angle
  const VERTS_PER_BOLT = BOLT_SEGS * 12;
  const boltPositions = new Float32Array(BOLT_COUNT * VERTS_PER_BOLT * 3);
  const boltGeo = new THREE.BufferGeometry();
  const boltPosAttr = new THREE.BufferAttribute(boltPositions, 3);
  boltPosAttr.setUsage(THREE.DynamicDrawUsage);
  boltGeo.setAttribute('position', boltPosAttr);
  ownedGeoms.push(boltGeo);

  const boltMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#9df4ff'),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  localMats.push(boltMat);

  const boltMesh = new THREE.Mesh(boltGeo, boltMat);
  boltMesh.frustumCulled = false;
  boltMesh.visible = false;
  boltMesh.renderOrder = 8;
  bodyPivot.add(boltMesh);

  // Anchor points in normalized bodyPivot space (0..1 -> scaled by 300m)
  const boltSpecs: Array<{
    start: [number, number, number];
    end: [number, number, number];
    width: number;
    jag: number;
  }> = [
    // Sky-piercing crown lightning bolts erupting out of his open jaws & dorsal apex
    { start: [0.0, 0.94, 0.14], end: [0.16, 1.56, 0.28], width: 0.014, jag: 0.055 },
    { start: [0.0, 0.94, 0.14], end: [-0.18, 1.52, 0.22], width: 0.013, jag: 0.052 },
    // High-voltage electric arcs crackling upward off dorsal plates into storm clouds
    { start: [0.0, 0.72, -0.15], end: [0.24, 1.38, -0.26], width: 0.015, jag: 0.06 },
    { start: [0.0, 0.58, -0.21], end: [-0.26, 1.24, -0.32], width: 0.014, jag: 0.058 },
    // Dorsal-to-shoulder & spine-to-neck surface arcs
    { start: [-0.07, 0.48, -0.18], end: [-0.14, 0.84, 0.04], width: 0.01, jag: 0.036 },
    { start: [0.07, 0.44, -0.18], end: [0.14, 0.86, 0.04], width: 0.01, jag: 0.036 },
  ];

  // Pre-allocated bolt curve points
  const _bPts: THREE.Vector3[] = Array.from({ length: BOLT_SEGS + 1 }, () => new THREE.Vector3());
  const _bDir = new THREE.Vector3();
  const _bSideA = new THREE.Vector3();
  const _bSideB = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _altAxis = new THREE.Vector3(1, 0, 0);

  const rebuildRoarLightningBolts = (flickerSeed: number) => {
    let seed = Math.floor(flickerSeed * 997) >>> 0;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296 - 0.5;
    };

    let ptr = 0;
    const pushTri = (
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      cx: number,
      cy: number,
      cz: number
    ) => {
      boltPositions[ptr++] = ax;
      boltPositions[ptr++] = ay;
      boltPositions[ptr++] = az;
      boltPositions[ptr++] = bx;
      boltPositions[ptr++] = by;
      boltPositions[ptr++] = bz;
      boltPositions[ptr++] = cx;
      boltPositions[ptr++] = cy;
      boltPositions[ptr++] = cz;
    };

    for (let b = 0; b < BOLT_COUNT; b++) {
      const spec = boltSpecs[b];
      const [sx, sy, sz] = spec.start;
      const [ex, ey, ez] = spec.end;
      const dx = ex - sx;
      const dy = ey - sy;
      const dz = ez - sz;

      for (let i = 0; i <= BOLT_SEGS; i++) {
        const t = i / BOLT_SEGS;
        const env = Math.sin(t * Math.PI);
        _bPts[i].set(
          sx + dx * t + rng() * spec.jag * env * 2.0,
          sy + dy * t + rng() * spec.jag * env * 1.4,
          sz + dz * t + rng() * spec.jag * env * 2.0
        );
      }

      for (let i = 0; i < BOLT_SEGS; i++) {
        const p0 = _bPts[i];
        const p1 = _bPts[i + 1];
        const taper0 = 1.0 - (i / BOLT_SEGS) * 0.65;
        const taper1 = 1.0 - ((i + 1) / BOLT_SEGS) * 0.65;
        const w0 = spec.width * taper0;
        const w1 = spec.width * taper1;

        _bDir.subVectors(p1, p0).normalize();
        const ref = Math.abs(_bDir.y) > 0.92 ? _altAxis : _upAxis;
        _bSideA.crossVectors(_bDir, ref).normalize();
        _bSideB.crossVectors(_bDir, _bSideA).normalize();

        // Crossed quad A
        const ax0 = p0.x - _bSideA.x * w0;
        const ay0 = p0.y - _bSideA.y * w0;
        const az0 = p0.z - _bSideA.z * w0;
        const ax1 = p0.x + _bSideA.x * w0;
        const ay1 = p0.y + _bSideA.y * w0;
        const az1 = p0.z + _bSideA.z * w0;
        const ax2 = p1.x + _bSideA.x * w1;
        const ay2 = p1.y + _bSideA.y * w1;
        const az2 = p1.z + _bSideA.z * w1;
        const ax3 = p1.x - _bSideA.x * w1;
        const ay3 = p1.y - _bSideA.y * w1;
        const az3 = p1.z - _bSideA.z * w1;

        pushTri(ax0, ay0, az0, ax1, ay1, az1, ax2, ay2, az2);
        pushTri(ax0, ay0, az0, ax2, ay2, az2, ax3, ay3, az3);

        // Crossed quad B (perpendicular so lightning has solid thickness from every camera angle)
        const bx0 = p0.x - _bSideB.x * w0;
        const by0 = p0.y - _bSideB.y * w0;
        const bz0 = p0.z - _bSideB.z * w0;
        const bx1 = p0.x + _bSideB.x * w0;
        const by1 = p0.y + _bSideB.y * w0;
        const bz1 = p0.z + _bSideB.z * w0;
        const bx2 = p1.x + _bSideB.x * w1;
        const by2 = p1.y + _bSideB.y * w1;
        const bz2 = p1.z + _bSideB.z * w1;
        const bx3 = p1.x - _bSideB.x * w1;
        const by3 = p1.y - _bSideB.y * w1;
        const bz3 = p1.z - _bSideB.z * w1;

        pushTri(bx0, by0, bz0, bx1, by1, bz1, bx2, by2, bz2);
        pushTri(bx0, by0, bz0, bx2, by2, bz2, bx3, by3, bz3);
      }
    }

    boltPosAttr.needsUpdate = true;
  };

  // === FOOTSTEP GROUND DUST SHOCKWAVE RINGS (POOL OF 2) ===
  const ringTex = createShockwaveRingTexture();
  localTextures.push(ringTex);
  const ringGeo = new THREE.PlaneGeometry(1, 1);
  ringGeo.rotateX(-Math.PI / 2);
  ownedGeoms.push(ringGeo);

  interface ShockwaveRing {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    age: number;
    maxAge: number;
    active: boolean;
  }
  const shockwaves: ShockwaveRing[] = [];
  for (let i = 0; i < 2; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    localMats.push(rMat);
    const rMesh = new THREE.Mesh(ringGeo, rMat);
    rMesh.visible = false;
    rootGroup.add(rMesh);
    shockwaves.push({ mesh: rMesh, mat: rMat, age: 0, maxAge: 1.55, active: false });
  }
  let nextRingIdx = 0;

  // === GRAND CITY-CROSSING PATROL LOOP ===
  const patrolCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-95, 0, -148),
      new THREE.Vector3(24, 0, -142),
      new THREE.Vector3(145, 0, -124),
      new THREE.Vector3(162, 0, 12),
      new THREE.Vector3(132, 0, 148),
      new THREE.Vector3(-8, 0, 165),
      new THREE.Vector3(-148, 0, 126),
      new THREE.Vector3(-164, 0, -18),
    ],
    true,
    'catmullrom',
    0.5
  );
  const patrolLength = patrolCurve.getLength();

  // Pre-allocated math helpers (zero per-frame GC)
  const _pos = new THREE.Vector3();
  const _tan = new THREE.Vector3();
  const _footWorld = new THREE.Vector3();
  const _roarOrigin = new THREE.Vector3();
  const _stepResult: GodzillaStepResult = {
    stomped: false,
    stompIntensity: 0,
    roarStarted: false,
    roarLightningTriggered: false,
    roarIntensity: 0,
    roarWorldOrigin: _roarOrigin,
  };

  let enabled = false;
  let pathDist = 0;
  let strideCycle = 0;
  let prevHalfStep = -1;
  let pendingEntranceStomp = false;

  // Full-body roar state machine
  const ROAR_DURATION = 3.6;
  let roarActive = false;
  let roarTimer = 0;
  let roarCooldown = 2.4; // First dramatic roar happens ~2.4s after summon!
  let roarPrimaryFlashFired = false;
  let roarSecondaryFlashFired = false;
  let lastBoltRebuildBucket = -1;

  const startRoarSequence = () => {
    if (!enabled) return;
    roarActive = true;
    roarTimer = 0;
    roarPrimaryFlashFired = false;
    roarSecondaryFlashFired = false;
    roarCooldown = 11.5;
  };

  const spawnShockwaveAtFoot = (isLeft: boolean) => {
    const sideOffset = (isLeft ? -0.095 : 0.095) * GODZILLA_HEIGHT_METERS;
    const forwardOffset = 0.06 * GODZILLA_HEIGHT_METERS;
    const sinY = Math.sin(walkerGroup.rotation.y);
    const cosY = Math.cos(walkerGroup.rotation.y);
    _footWorld.set(
      walkerGroup.position.x + cosY * sideOffset + sinY * forwardOffset,
      0.55,
      walkerGroup.position.z - sinY * sideOffset + cosY * forwardOffset
    );

    const ring = shockwaves[nextRingIdx];
    nextRingIdx = (nextRingIdx + 1) % shockwaves.length;
    ring.mesh.position.copy(_footWorld);
    ring.mesh.scale.setScalar(26);
    ring.mesh.visible = true;
    ring.age = 0;
    ring.active = true;
    ring.mat.opacity = 0.85;
  };

  const placeOnCurve = (dist: number) => {
    const u = (((dist % patrolLength) + patrolLength) % patrolLength) / patrolLength;
    patrolCurve.getPointAt(u, _pos);
    patrolCurve.getTangentAt(u, _tan);
    walkerGroup.position.set(_pos.x, 0, _pos.z);
    walkerGroup.rotation.y = Math.atan2(_tan.x, _tan.z);
  };

  const setEnabled = (next: boolean) => {
    if (enabled === next) return;
    enabled = next;
    rootGroup.visible = next;
    if (next) {
      pathDist = 0;
      strideCycle = 0;
      prevHalfStep = 0;
      pendingEntranceStomp = true;
      roarActive = false;
      roarTimer = 0;
      roarCooldown = 2.2;
      boltMesh.visible = false;
      mouthGlowMesh.visible = false;
      placeOnCurve(pathDist);
    } else {
      roarActive = false;
      boltMesh.visible = false;
      mouthGlowMesh.visible = false;
      for (let i = 0; i < shockwaves.length; i++) {
        shockwaves[i].active = false;
        shockwaves[i].mesh.visible = false;
      }
    }
  };

  const update = (
    delta: number,
    elapsedSec: number,
    cameraPos: THREE.Vector3
  ): GodzillaStepResult => {
    _stepResult.stomped = false;
    _stepResult.stompIntensity = 0;
    _stepResult.roarStarted = false;
    _stepResult.roarLightningTriggered = false;
    _stepResult.roarIntensity = 0;
    if (!enabled) return _stepResult;

    const dt = Math.min(delta, 0.1);

    // === 1. ROAR STATE MACHINE ===
    if (!roarActive) {
      roarCooldown -= dt;
      if (roarCooldown <= 0) {
        startRoarSequence();
      }
    }

    let roarEnv = 0;
    let chargeEnv = 0;
    if (roarActive) {
      roarTimer += dt;
      const u = roarTimer / ROAR_DURATION;
      if (u >= 1.0) {
        roarActive = false;
        roarTimer = 0;
      } else {
        // Charge-up (0..0.22) -> Full skyward roar apex (0.22..0.72) -> Recovery (0.72..1.0)
        chargeEnv = THREE.MathUtils.smoothstep(u, 0.0, 0.24) * (1.0 - THREE.MathUtils.smoothstep(u, 0.78, 1.0));
        roarEnv =
          THREE.MathUtils.smoothstep(u, 0.16, 0.30) *
          (1.0 - THREE.MathUtils.smoothstep(u, 0.68, 0.94));

        // Fire synchronized roar audio + primary atomic lightning strike right as jaws snap skyward
        if (!roarPrimaryFlashFired && u >= 0.21) {
          roarPrimaryFlashFired = true;
          _stepResult.roarStarted = true;
          _stepResult.roarLightningTriggered = true;
        }
        // Secondary return lightning discharge midway through peak bellow
        if (!roarSecondaryFlashFired && u >= 0.46) {
          roarSecondaryFlashFired = true;
          _stepResult.roarLightningTriggered = true;
        }
      }
    }

    // === 2. HEAVY MARCH KINEMATICS (DECELERATES INTO BRACED STANCE DURING ROAR) ===
    const strideScale = 1.0 - roarEnv * 0.78;
    const walkSpeed = 18.5 * strideScale;
    pathDist = (pathDist + walkSpeed * dt) % patrolLength;
    placeOnCurve(pathDist);

    const strideRate = 0.45 * strideScale;
    strideCycle += dt * strideRate;
    const angle = strideCycle * Math.PI * 2;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);

    // Heavy stomping leg kinematics
    const leftLift = Math.max(0, sinA);
    const rightLift = Math.max(0, -sinA);
    legLeftPivot.rotation.x = -sinA * 0.34 * (1.0 - roarEnv * 0.45);
    legLeftPivot.position.y = 0.36 + Math.pow(leftLift, 1.35) * 0.048 * strideScale;

    legRightPivot.rotation.x = sinA * 0.34 * (1.0 - roarEnv * 0.45);
    legRightPivot.position.y = 0.36 + Math.pow(rightLift, 1.35) * 0.048 * strideScale;

    // Massive body weight shift + chest-arching skyward roar posture + vocal shudder
    const impactDip = Math.abs(cosA);
    const roarShudder = roarEnv * Math.sin(elapsedSec * 44.0) * 0.018;
    bodyPivot.position.y = -impactDip * 0.014 * strideScale + roarEnv * 0.018;
    bodyPivot.rotation.z = sinA * 0.042 * strideScale + roarShudder;
    // Arch torso dramatically backward (-X) as Godzilla roars to the sky!
    bodyPivot.rotation.x = 0.04 + impactDip * 0.028 * strideScale - roarEnv * 0.16;

    // Counter-swinging arms spread wide and flex aggressively during roar
    armLeftPivot.rotation.x = sinA * 0.24 * strideScale - 0.12 - roarEnv * 0.42;
    armLeftPivot.rotation.z = -roarEnv * 0.38 + roarShudder * 1.4;
    armRightPivot.rotation.x = -sinA * 0.24 * strideScale - 0.12 - roarEnv * 0.42;
    armRightPivot.rotation.z = roarEnv * 0.38 - roarShudder * 1.4;

    // Dramatic skyward head-throw & wide roaring jaw animation
    headPivot.rotation.y = Math.sin(elapsedSec * 0.55) * 0.14 * (1.0 - roarEnv * 0.65) + roarShudder * 1.8;
    headPivot.rotation.x = -0.05 - roarEnv * 0.48 + Math.sin(angle * 2.0) * 0.025 * strideScale;
    jawPivot.rotation.x = 0.06 + roarEnv * 0.72 + Math.sin(elapsedSec * 32.0) * 0.045 * roarEnv;

    // Atomic Cherenkov-blue dorsal spine surge + inner blazing mouth glow during roar
    const atomicPulse =
      0.45 +
      0.24 * Math.sin(elapsedSec * 2.4) +
      chargeEnv * 1.8 +
      roarEnv * 3.4 * (0.82 + 0.18 * Math.sin(elapsedSec * 36.0));
    dorsalMat.emissiveIntensity = atomicPulse;

    const mouthGlowAlpha = THREE.MathUtils.clamp(roarEnv * 1.15, 0, 0.95);
    mouthGlowMesh.visible = mouthGlowAlpha > 0.02;
    mouthGlowMat.opacity = mouthGlowAlpha;

    // 3D Forked Atomic Lightning Ribbons crackling off dorsal plates & open jaws during roar
    if (roarEnv > 0.08) {
      const flickerBucket = Math.floor(elapsedSec * 18.0);
      if (flickerBucket !== lastBoltRebuildBucket) {
        lastBoltRebuildBucket = flickerBucket;
        rebuildRoarLightningBolts(flickerBucket + roarTimer * 13.7);
      }
      boltMesh.visible = true;
      const flickerAmp = 0.55 + 0.45 * Math.abs(Math.sin(elapsedSec * 52.0));
      boltMat.opacity = THREE.MathUtils.clamp(roarEnv * 1.35 * flickerAmp, 0, 1.0);
    } else {
      boltMesh.visible = false;
    }

    // Sweeping phase-lagged 4-segment reptilian tail whip (thrashing faster during roar)
    const tailPhase = angle + roarEnv * Math.sin(elapsedSec * 5.2) * 0.35;
    tail0Pivot.rotation.y = Math.sin(tailPhase - 0.45) * (0.22 + roarEnv * 0.08);
    tail0Pivot.rotation.x = -0.14 + Math.cos(angle * 2.0) * 0.02 + roarEnv * 0.12;
    tail1Pivot.rotation.y = Math.sin(tailPhase - 1.15) * (0.28 + roarEnv * 0.1);
    tail2Pivot.rotation.y = Math.sin(tailPhase - 1.85) * (0.34 + roarEnv * 0.12);
    tail3Pivot.rotation.y = Math.sin(tailPhase - 2.55) * (0.38 + roarEnv * 0.14);

    // Compute Godzilla's head/mouth world origin for synchronized screen-space roar lightning
    const sinY = Math.sin(walkerGroup.rotation.y);
    const cosY = Math.cos(walkerGroup.rotation.y);
    _roarOrigin.set(
      walkerGroup.position.x + sinY * (0.14 * GODZILLA_HEIGHT_METERS),
      0.96 * GODZILLA_HEIGHT_METERS,
      walkerGroup.position.z + cosY * (0.14 * GODZILLA_HEIGHT_METERS)
    );
    _stepResult.roarIntensity = roarEnv;

    // Detect footfall impact every half stride (phase crossing 0.0 or 0.5)
    const halfStepIndex = Math.floor(strideCycle * 2.0);
    if (pendingEntranceStomp || halfStepIndex !== prevHalfStep) {
      const isLeftFoot = halfStepIndex % 2 === 0;
      prevHalfStep = halfStepIndex;
      pendingEntranceStomp = false;

      spawnShockwaveAtFoot(isLeftFoot);

      const camDist = cameraPos.distanceTo(walkerGroup.position);
      const distAtten = THREE.MathUtils.clamp(1.38 - camDist / 560, 0.35, 1.0);
      _stepResult.stomped = true;
      _stepResult.stompIntensity = distAtten;
    }

    // Animate expanding dust shockwave rings
    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i];
      if (!sw.active) continue;
      sw.age += dt;
      const t = sw.age / sw.maxAge;
      if (t >= 1.0) {
        sw.active = false;
        sw.mesh.visible = false;
      } else {
        const radius = THREE.MathUtils.lerp(28, 138, 1 - Math.pow(1 - t, 2.2));
        sw.mesh.scale.setScalar(radius);
        sw.mat.opacity = Math.pow(1 - t, 1.6) * 0.72;
      }
    }

    return _stepResult;
  };

  return {
    group: rootGroup,
    setEnabled,
    isEnabled: () => enabled,
    triggerRoar: startRoarSequence,
    update,
    dispose: () => {
      ownedGeoms.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
      localTextures.forEach((t) => t.dispose());
    },
  };
}
