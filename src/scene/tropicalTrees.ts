import * as THREE from 'three';

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Normalizes and merges an array of BufferGeometries (position, normal, uv) into one
 * clean non-indexed BufferGeometry ready for Meshopt GLB compression and InstancedMesh rendering.
 */
function mergePartGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i];
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    const posCount = g.attributes.position.count;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(posCount * 2), 2));
    }
    totalVerts += posCount;
    nonIndexed.push(g);
    raw.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (let i = 0; i < nonIndexed.length; i++) {
    const g = nonIndexed[i];
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const count = pos.count;

    for (let k = 0; k < count; k++) {
      const i3 = (vOffset + k) * 3;
      const i2 = (vOffset + k) * 2;
      positions[i3] = pos.getX(k);
      positions[i3 + 1] = pos.getY(k);
      positions[i3 + 2] = pos.getZ(k);

      normals[i3] = norm.getX(k);
      normals[i3 + 1] = norm.getY(k);
      normals[i3 + 2] = norm.getZ(k);

      uvs[i2] = uv.getX(k);
      uvs[i2 + 1] = uv.getY(k);
    }
    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Sweeps a tapered, organically knotted tube along a 3D CatmullRomCurve3.
 * Produces smooth bark UVs, outward normals, and optional flared base / closed tip.
 */
function createTaperedBranchGeometry(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  tubularSegs: number,
  radialSegs: number,
  ringAmplitude = 0,
  ringFreq = 0,
  rootFlare = 0
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const vtx = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    // Smooth power taper with optional palm leaf-scar ridges and flared root buttress
    let baseR = THREE.MathUtils.lerp(radiusStart, radiusEnd, Math.pow(t, 0.85));
    if (ringAmplitude > 0) {
      baseR += Math.sin(t * ringFreq * Math.PI * 2) * ringAmplitude * (1 - t * 0.35);
    }
    const flareWeight = rootFlare > 0 ? Math.pow(Math.max(0, 1 - t * 4.5), 2.2) : 0;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let r = baseR;
      if (flareWeight > 0.001) {
        // 5-lobed organic tropical root buttresses at ground level
        r *= 1 + flareWeight * rootFlare * (0.65 + 0.35 * Math.cos(theta * 5.0));
      }

      vtx.copy(pt).addScaledVector(N, cosT * r).addScaledVector(B, sinT * r);
      positions.push(vtx.x, vtx.y, vtx.z);
      uvs.push(u, t * 2.5);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single multi-blade lanceolate polygon leaf rosette / bough tuft.
 * Instead of spherical/dodecahedron blobs, each cluster is built from real overlapping
 * diamond/lanceolate polygon leaf blades radiating at natural botanical angles with
 * softly outward-biased normals for lush sunlit foliage shading.
 */
function createLeafClusterRosette(
  center: THREE.Vector3,
  radius: number,
  bladeCount: number,
  bladeLength: number,
  bladeWidth: number,
  canopyCenter: THREE.Vector3,
  rand: () => number,
  droopFactor = 0.25
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);

  const p0 = new THREE.Vector3();
  const pMidL = new THREE.Vector3();
  const pMidR = new THREE.Vector3();
  const pMidC = new THREE.Vector3();
  const pTip = new THREE.Vector3();

  const nOut = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();

  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    ua: [number, number],
    ub: [number, number],
    uc: [number, number]
  ) => {
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    faceN.crossVectors(e1, e2);
    if (faceN.lengthSq() > 1e-8) faceN.normalize();
    else faceN.set(0, 1, 0);

    // Blend geometric face normal with canopy-outward spherical normal so leaves catch
    // sunlight naturally across the whole tree crown without harsh dark underside seams.
    const verts = [a, b, c];
    const triUvs = [ua, ub, uc];
    for (let k = 0; k < 3; k++) {
      const v = verts[k];
      nOut.subVectors(v, canopyCenter);
      nOut.y += 0.55;
      if (nOut.lengthSq() > 1e-6) nOut.normalize();
      else nOut.set(0, 1, 0);
      nOut.lerp(faceN, 0.36).normalize();

      positions.push(v.x, v.y, v.z);
      normals.push(nOut.x, nOut.y, nOut.z);
      uvs.push(triUvs[k][0], triUvs[k][1]);
    }
  };

  for (let b = 0; b < bladeCount; b++) {
    // Golden-angle spherical distribution for dense natural leaf spray
    const phi = Math.acos(1 - (2 * (b + 0.5)) / bladeCount);
    const theta = b * 2.399963 + rand() * 0.45;
    const sinPhi = Math.sin(phi);

    dir.set(
      sinPhi * Math.cos(theta),
      Math.cos(phi) * 0.72 + 0.18 - droopFactor * 0.25,
      sinPhi * Math.sin(theta)
    ).normalize();

    if (Math.abs(dir.y) > 0.94) {
      side.set(1, 0, 0);
    } else {
      side.crossVectors(dir, worldUp).normalize();
    }
    up.crossVectors(side, dir).normalize();

    // Slight stem offset from cluster center
    const stemR = radius * (0.14 + rand() * 0.48);
    p0.copy(center).addScaledVector(dir, stemR);

    const len = bladeLength * (0.78 + rand() * 0.44);
    const wid = bladeWidth * (0.8 + rand() * 0.4);
    const fold = wid * 0.18;

    // 4-triangle arched, V-creased lanceolate leaf blade (visible from above & below)
    pMidC
      .copy(p0)
      .addScaledVector(dir, len * 0.48)
      .addScaledVector(up, len * 0.12);
    pMidL
      .copy(pMidC)
      .addScaledVector(side, -wid * 0.5)
      .addScaledVector(up, fold);
    pMidR
      .copy(pMidC)
      .addScaledVector(side, wid * 0.5)
      .addScaledVector(up, fold);
    pTip
      .copy(p0)
      .addScaledVector(dir, len)
      .addScaledVector(up, -len * droopFactor);

    // Top-facing V-creased blade halves
    pushTri(p0, pMidL, pMidC, [0.5, 0.0], [0.05, 0.5], [0.5, 0.5]);
    pushTri(p0, pMidC, pMidR, [0.5, 0.0], [0.5, 0.5], [0.95, 0.5]);
    pushTri(pMidL, pTip, pMidC, [0.05, 0.5], [0.5, 1.0], [0.5, 0.5]);
    pushTri(pMidC, pTip, pMidR, [0.5, 0.5], [0.5, 1.0], [0.95, 0.5]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * 1. REAL ROYAL / COCONUT PALM GEOMETRIES
 *    - Curved ringed trunk with flared root collar (`palmTrunk`)
 *    - Smooth green crown shaft (`palmCrownShaft`)
 *    - Hanging coconut cluster (`palmCoconuts`)
 *    - Arching multi-leaflet pinnate polygon palm frond (`palmFrond`, 36 V-creased leaflets + arched rachis)
 */
function buildRoyalPalmGeometries(): {
  palmTrunk: THREE.BufferGeometry;
  palmCrownShaft: THREE.BufferGeometry;
  palmCoconuts: THREE.BufferGeometry;
  palmFrond: THREE.BufferGeometry;
} {
  // Subtle natural tropical curve in the ringed palm trunk (y = 0 to 7.8)
  const palmTrunk = createTaperedBranchGeometry(
    [
      new THREE.Vector3(0, 0.0, 0),
      new THREE.Vector3(0.08, 1.8, -0.05),
      new THREE.Vector3(0.18, 4.1, 0.06),
      new THREE.Vector3(0.1, 6.2, 0.14),
      new THREE.Vector3(0.0, 7.85, 0.06),
    ],
    0.42,
    0.22,
    18,
    9,
    0.022,
    14,
    0.34
  );

  // Smooth elongated green crown shaft atop the ringed trunk (y = 7.6 to 8.95)
  const palmCrownShaft = createTaperedBranchGeometry(
    [
      new THREE.Vector3(0.0, 7.6, 0.06),
      new THREE.Vector3(-0.02, 8.25, 0.04),
      new THREE.Vector3(0.0, 8.92, 0.0),
    ],
    0.26,
    0.21,
    6,
    9,
    0.01,
    3,
    0
  );

  // Cluster of 7 hanging coconuts nestled beneath the frond crown (y ~ 8.15..8.55)
  const coconutParts: THREE.BufferGeometry[] = [];
  for (let c = 0; c < 7; c++) {
    const a = (c / 7) * Math.PI * 2 + (c % 2) * 0.22;
    const drop = c % 2 === 0 ? 8.32 : 8.12;
    const rad = 0.34 + (c % 2) * 0.06;
    const nut = new THREE.IcosahedronGeometry(0.16, 1);
    nut.scale(0.86, 1.18, 0.86);
    nut.rotateZ((c % 2 === 0 ? 1 : -1) * 0.25);
    nut.translate(Math.cos(a) * rad, drop, Math.sin(a) * rad);
    coconutParts.push(nut);
  }
  const palmCoconuts = mergePartGeometries(coconutParts);

  // Real Pinnate Polygon Palm Frond extending along local +Z from z = 0 to z = 3.75
  // Arching central rachis stem + 18 pairs (36) of angled, V-creased, drooping leaflets!
  const frondParts: THREE.BufferGeometry[] = [];
  const rachisCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0.0),
    new THREE.Vector3(0, 0.42, 0.95),
    new THREE.Vector3(0, 0.48, 1.95),
    new THREE.Vector3(0, 0.12, 2.95),
    new THREE.Vector3(0, -0.58, 3.75),
  ]);
  const rachisGeo = createTaperedBranchGeometry(
    rachisCurve.getPoints(8),
    0.062,
    0.014,
    10,
    5,
    0,
    0,
    0
  );
  frondParts.push(rachisGeo);

  // Build 18 pairs of real polygon leaflets flanking the arching rachis
  const leafletPositions: number[] = [];
  const leafletNormals: number[] = [];
  const leafletUvs: number[] = [];

  const spinePt = new THREE.Vector3();
  const spineTan = new THREE.Vector3();
  const sideVec = new THREE.Vector3();
  const upVec = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);

  const lBase = new THREE.Vector3();
  const lMid = new THREE.Vector3();
  const lEdgeA = new THREE.Vector3();
  const lEdgeB = new THREE.Vector3();
  const lTip = new THREE.Vector3();
  const eA = new THREE.Vector3();
  const eB = new THREE.Vector3();
  const fN = new THREE.Vector3();

  const pushLeafletTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    ua: [number, number],
    ub: [number, number],
    uc: [number, number]
  ) => {
    eA.subVectors(b, a);
    eB.subVectors(c, a);
    fN.crossVectors(eA, eB);
    if (fN.lengthSq() > 1e-8) fN.normalize();
    else fN.set(0, 1, 0);
    // Keep normal biased slightly upward for clean sun catch on DoubleSide palmFrond material
    fN.lerp(worldUp, 0.35).normalize();

    leafletPositions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    leafletNormals.push(fN.x, fN.y, fN.z, fN.x, fN.y, fN.z, fN.x, fN.y, fN.z);
    leafletUvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  const pairs = 17;
  for (let p = 0; p < pairs; p++) {
    const t = 0.14 + (p / (pairs - 1)) * 0.84;
    rachisCurve.getPointAt(t, spinePt);
    rachisCurve.getTangentAt(t, spineTan).normalize();

    sideVec.crossVectors(worldUp, spineTan).normalize();
    upVec.crossVectors(spineTan, sideVec).normalize();

    // Leaflets are longest in the middle third of the frond and taper gracefully at both ends
    const envelope = Math.sin(Math.pow(t, 0.82) * Math.PI);
    const leafLen = 0.28 + envelope * 0.82;
    const leafHalfW = 0.042 + envelope * 0.036;

    for (const sign of [-1, 1]) {
      lBase.copy(spinePt).addScaledVector(sideVec, sign * 0.025);

      // Leaflet angles slightly forward along the frond, lifts gently, then droops toward its pointed tip
      const outDir = sideVec
        .clone()
        .multiplyScalar(sign * 0.86)
        .addScaledVector(spineTan, 0.44)
        .addScaledVector(upVec, 0.16)
        .normalize();

      lMid
        .copy(lBase)
        .addScaledVector(outDir, leafLen * 0.48)
        .addScaledVector(worldUp, 0.05);
      lEdgeA.copy(lMid).addScaledVector(spineTan, -leafHalfW);
      lEdgeB.copy(lMid).addScaledVector(spineTan, leafHalfW);
      lTip
        .copy(lBase)
        .addScaledVector(outDir, leafLen)
        .addScaledVector(worldUp, -leafLen * 0.34);

      const uCenter = sign < 0 ? 0.25 : 0.75;
      pushLeafletTri(lBase, lEdgeA, lTip, [0.5, t], [uCenter, t], [sign < 0 ? 0.02 : 0.98, Math.min(1, t + 0.04)]);
      pushLeafletTri(lBase, lTip, lEdgeB, [0.5, t], [sign < 0 ? 0.02 : 0.98, Math.min(1, t + 0.04)], [uCenter, Math.min(1, t + 0.03)]);
    }
  }

  const leafletsGeo = new THREE.BufferGeometry();
  leafletsGeo.setAttribute('position', new THREE.Float32BufferAttribute(leafletPositions, 3));
  leafletsGeo.setAttribute('normal', new THREE.Float32BufferAttribute(leafletNormals, 3));
  leafletsGeo.setAttribute('uv', new THREE.Float32BufferAttribute(leafletUvs, 2));
  frondParts.push(leafletsGeo);

  const palmFrond = mergePartGeometries(frondParts);

  return { palmTrunk, palmCrownShaft, palmCoconuts, palmFrond };
}

/**
 * 2. REAL TROPICAL MANGO TREE (POHON MANGGA) GEOMETRIES
 *    - Stout flared trunk dividing into 5 spreading primary limbs & 13 gnarly secondary branches
 *    - Dense oval-dome canopy composed of 34 overlapping multi-blade lanceolate leaf rosettes
 *    - Hanging clusters of golden-blush mangoes beneath the boughs
 */
function buildMangoTreeGeometries(): {
  mangoTrunk: THREE.BufferGeometry;
  mangoFoliage: THREE.BufferGeometry;
  mangoFruit: THREE.BufferGeometry;
} {
  const rand = createSeededRandom(314159);
  const woodParts: THREE.BufferGeometry[] = [];
  const leafParts: THREE.BufferGeometry[] = [];
  const fruitParts: THREE.BufferGeometry[] = [];

  // Main gnarled hardwood trunk rising from flared root buttresses at y = 0 to crown fork y = 2.65
  const trunkTop = new THREE.Vector3(0.06, 2.65, -0.04);
  woodParts.push(
    createTaperedBranchGeometry(
      [
        new THREE.Vector3(0, 0.0, 0),
        new THREE.Vector3(-0.08, 0.9, 0.06),
        new THREE.Vector3(0.05, 1.85, -0.05),
        trunkTop,
      ],
      0.42,
      0.27,
      9,
      8,
      0,
      0,
      0.42
    )
  );

  const canopyCenter = new THREE.Vector3(0.05, 4.45, 0.0);
  const branchTips: THREE.Vector3[] = [];

  // 5 spreading primary limbs + 10 secondary outer boughs + 1 central crown leader
  const primaryCount = 5;
  for (let i = 0; i < primaryCount; i++) {
    const angle = (i / primaryCount) * Math.PI * 2 + (rand() - 0.5) * 0.28;
    const reach = 1.95 + rand() * 0.65;
    const rise = 1.55 + rand() * 0.65;

    const mid = new THREE.Vector3(
      trunkTop.x + Math.cos(angle) * reach * 0.52,
      trunkTop.y + rise * 0.55,
      trunkTop.z + Math.sin(angle) * reach * 0.52
    );
    const tip = new THREE.Vector3(
      trunkTop.x + Math.cos(angle) * reach,
      trunkTop.y + rise,
      trunkTop.z + Math.sin(angle) * reach
    );

    woodParts.push(
      createTaperedBranchGeometry(
        [
          trunkTop.clone().add(new THREE.Vector3(0, -0.18, 0)),
          mid,
          tip,
        ],
        0.19,
        0.075,
        6,
        6
      )
    );
    branchTips.push(tip.clone());

    // 2 secondary forked branches off each primary limb
    for (const sideSign of [-1, 1]) {
      const subAngle = angle + sideSign * (0.48 + rand() * 0.25);
      const subReach = 1.05 + rand() * 0.55;
      const subRise = 0.55 + rand() * 0.72;
      const subStart = mid.clone().lerp(tip, 0.55);
      const subMid = new THREE.Vector3(
        subStart.x + Math.cos(subAngle) * subReach * 0.55,
        subStart.y + subRise * 0.62,
        subStart.z + Math.sin(subAngle) * subReach * 0.55
      );
      const subTip = new THREE.Vector3(
        subStart.x + Math.cos(subAngle) * subReach,
        subStart.y + subRise,
        subStart.z + Math.sin(subAngle) * subReach
      );
      woodParts.push(
        createTaperedBranchGeometry([subStart, subMid, subTip], 0.095, 0.036, 4, 5)
      );
      branchTips.push(subTip.clone());

      // Hang 1-2 elongated mango fruits below outer lower boughs
      if (subTip.y < 5.3) {
        const fruitPos = subMid.clone().lerp(subTip, 0.65);
        fruitPos.y -= 0.34;
        const mango = new THREE.IcosahedronGeometry(0.145, 1);
        mango.scale(0.76, 1.24, 0.72);
        mango.rotateZ(sideSign * 0.18);
        mango.translate(fruitPos.x, fruitPos.y, fruitPos.z);
        fruitParts.push(mango);
      }
    }
  }

  // Central upright leader filling the dome apex of the mango canopy
  const leaderTip = new THREE.Vector3(0.08, 5.55, -0.06);
  woodParts.push(
    createTaperedBranchGeometry(
      [trunkTop, new THREE.Vector3(-0.08, 4.0, 0.08), leaderTip],
      0.16,
      0.055,
      6,
      6
    )
  );
  branchTips.push(
    leaderTip,
    new THREE.Vector3(0.65, 5.2, 0.55),
    new THREE.Vector3(-0.7, 5.15, -0.5),
    new THREE.Vector3(-0.55, 5.3, 0.65),
    new THREE.Vector3(0.6, 5.1, -0.65)
  );

  // Attach dense overlapping lanceolate mango leaf rosettes to every branch tip + inner crown
  for (let i = 0; i < branchTips.length; i++) {
    const tip = branchTips[i];
    leafParts.push(
      createLeafClusterRosette(tip, 0.72, 16, 1.05, 0.44, canopyCenter, rand, 0.32)
    );
    // Secondary offset leaf tuft slightly outward for thick lush tropical silhouette
    const offset = tip
      .clone()
      .sub(canopyCenter)
      .normalize()
      .multiplyScalar(0.55);
    offset.y += (rand() - 0.35) * 0.35;
    leafParts.push(
      createLeafClusterRosette(
        tip.clone().add(offset),
        0.58,
        12,
        0.92,
        0.4,
        canopyCenter,
        rand,
        0.36
      )
    );
  }

  return {
    mangoTrunk: mergePartGeometries(woodParts),
    mangoFoliage: mergePartGeometries(leafParts),
    mangoFruit: mergePartGeometries(fruitParts),
  };
}

/**
 * 3. REAL INDONESIAN RAMBUTAN TREE (POHON RAMBUTAN) GEOMETRIES
 *    - Low-forked wide-spreading gnarled orchard trunk with 6 main limbs & 12 outer branches
 *    - Airy, feathery layered tropical pinnate leaf-sprig clusters
 *    - Signature bright crimson-red hanging rambutan fruit bunches around the outer canopy
 */
function buildRambutanTreeGeometries(): {
  rambutanTrunk: THREE.BufferGeometry;
  rambutanFoliage: THREE.BufferGeometry;
  rambutanFruit: THREE.BufferGeometry;
} {
  const rand = createSeededRandom(827364);
  const woodParts: THREE.BufferGeometry[] = [];
  const leafParts: THREE.BufferGeometry[] = [];
  const fruitParts: THREE.BufferGeometry[] = [];

  // Slightly shorter, wider-forking rambutan trunk (y = 0 to 2.15)
  const forkPt = new THREE.Vector3(-0.04, 2.15, 0.05);
  woodParts.push(
    createTaperedBranchGeometry(
      [
        new THREE.Vector3(0, 0.0, 0),
        new THREE.Vector3(0.09, 0.75, -0.05),
        new THREE.Vector3(-0.05, 1.48, 0.06),
        forkPt,
      ],
      0.38,
      0.24,
      8,
      8,
      0,
      0,
      0.38
    )
  );

  const canopyCenter = new THREE.Vector3(0, 3.85, 0);
  const branchTips: THREE.Vector3[] = [];

  const limbCount = 6;
  for (let i = 0; i < limbCount; i++) {
    const angle = (i / limbCount) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    const reach = 2.05 + rand() * 0.55;
    const rise = 1.25 + rand() * 0.58;

    const mid = new THREE.Vector3(
      forkPt.x + Math.cos(angle) * reach * 0.54,
      forkPt.y + rise * 0.58,
      forkPt.z + Math.sin(angle) * reach * 0.54
    );
    const tip = new THREE.Vector3(
      forkPt.x + Math.cos(angle) * reach,
      forkPt.y + rise,
      forkPt.z + Math.sin(angle) * reach
    );

    woodParts.push(
      createTaperedBranchGeometry(
        [forkPt.clone().add(new THREE.Vector3(0, -0.15, 0)), mid, tip],
        0.165,
        0.062,
        6,
        6
      )
    );
    branchTips.push(tip.clone());

    for (const sgn of [-1, 1]) {
      const subA = angle + sgn * (0.44 + rand() * 0.22);
      const subReach = 0.95 + rand() * 0.45;
      const subRise = 0.45 + rand() * 0.65;
      const start = mid.clone().lerp(tip, 0.58);
      const end = new THREE.Vector3(
        start.x + Math.cos(subA) * subReach,
        start.y + subRise,
        start.z + Math.sin(subA) * subReach
      );
      woodParts.push(
        createTaperedBranchGeometry(
          [
            start,
            start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.18, 0)),
            end,
          ],
          0.08,
          0.032,
          4,
          5
        )
      );
      branchTips.push(end.clone());

      // Drooping bunch of 3 bright crimson rambutan fruits hanging at outer branch tips!
      if (rand() > 0.28) {
        const bunchOrigin = end.clone().add(new THREE.Vector3(0, -0.22, 0));
        for (let f = 0; f < 3; f++) {
          const fa = (f / 3) * Math.PI * 2 + rand();
          const berry = new THREE.OctahedronGeometry(0.105, 0);
          berry.scale(0.95, 1.15, 0.95);
          berry.rotateY(fa);
          berry.translate(
            bunchOrigin.x + Math.cos(fa) * 0.13,
            bunchOrigin.y - f * 0.08,
            bunchOrigin.z + Math.sin(fa) * 0.13
          );
          fruitParts.push(berry);
        }
      }
    }
  }

  // Upper central crown branches
  const crownTop = new THREE.Vector3(0.05, 4.85, -0.05);
  woodParts.push(
    createTaperedBranchGeometry(
      [forkPt, new THREE.Vector3(0.12, 3.45, -0.1), crownTop],
      0.14,
      0.048,
      5,
      6
    )
  );
  branchTips.push(
    crownTop,
    new THREE.Vector3(0.75, 4.55, 0.55),
    new THREE.Vector3(-0.72, 4.6, -0.58),
    new THREE.Vector3(-0.62, 4.5, 0.68),
    new THREE.Vector3(0.68, 4.52, -0.62)
  );

  // Feathery tropical rambutan leaf sprays across all branch tips
  for (let i = 0; i < branchTips.length; i++) {
    const tip = branchTips[i];
    leafParts.push(
      createLeafClusterRosette(tip, 0.64, 15, 0.94, 0.36, canopyCenter, rand, 0.24)
    );
    const out = tip.clone().sub(canopyCenter).normalize().multiplyScalar(0.48);
    leafParts.push(
      createLeafClusterRosette(
        tip.clone().add(out),
        0.52,
        11,
        0.82,
        0.34,
        canopyCenter,
        rand,
        0.28
      )
    );
  }

  return {
    rambutanTrunk: mergePartGeometries(woodParts),
    rambutanFoliage: mergePartGeometries(leafParts),
    rambutanFruit: mergePartGeometries(fruitParts),
  };
}

export interface TropicalTreeGeometryKit {
  palmTrunk: THREE.BufferGeometry;
  palmCrownShaft: THREE.BufferGeometry;
  palmCoconuts: THREE.BufferGeometry;
  palmFrond: THREE.BufferGeometry;
  mangoTrunk: THREE.BufferGeometry;
  mangoFoliage: THREE.BufferGeometry;
  mangoFruit: THREE.BufferGeometry;
  rambutanTrunk: THREE.BufferGeometry;
  rambutanFoliage: THREE.BufferGeometry;
  rambutanFruit: THREE.BufferGeometry;
}

/**
 * Generates the complete set of real articulated polygon tropical tree models
 * (Royal/Coconut Palm, Mango Tree, Rambutan Tree) for Meshopt GLB compression and instancing.
 */
export function createTropicalTreeGeometryKit(): TropicalTreeGeometryKit {
  const palm = buildRoyalPalmGeometries();
  const mango = buildMangoTreeGeometries();
  const rambutan = buildRambutanTreeGeometries();

  return {
    ...palm,
    ...mango,
    ...rambutan,
  };
}
