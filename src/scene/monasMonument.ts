import * as THREE from 'three';
import {
  applyFoliageWindToMaterial,
  type FoliageWindUniforms,
} from './foliageWind';
import type { MaterialLibrary } from './materials';
import { createTropicalTreeGeometryKit } from './tropicalTrees';

export interface MonasPreloadedModels {
  monasGroup?: THREE.Group;
  foliageGeometries?: Record<string, THREE.BufferGeometry>;
}

export interface MonasAndGardenBundle {
  group: THREE.Group;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds a precision chamfered-square architectural loft along Y from a list of (y, halfWidth, chamfer) rings.
 * Produces clean outward normals and world-scaled marble UVs with zero stretching.
 */
function createSquareProfileLoft(
  rings: Array<{ y: number; hw: number; c: number }>,
  uvTile = 8
): THREE.BufferGeometry {
  const ringPoints = (hw: number, c: number): Array<[number, number]> => {
    const ch = Math.min(c, hw * 0.42);
    return [
      [-hw + ch, -hw],
      [hw - ch, -hw],
      [hw, -hw + ch],
      [hw, hw - ch],
      [hw - ch, hw],
      [-hw + ch, hw],
      [-hw, hw - ch],
      [-hw, -hw + ch],
    ];
  };

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ua: [number, number],
    ub: [number, number],
    uc: [number, number]
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    const p0 = ringPoints(r0.hw, r0.c);
    const p1 = ringPoints(r1.hw, r1.c);
    const n = p0.length;

    let accU = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const segLen = Math.hypot(p0[j][0] - p0[i][0], p0[j][1] - p0[i][1]);
      const u0 = accU / uvTile;
      const u1 = (accU + segLen) / uvTile;
      accU += segLen;

      const v0 = r0.y / uvTile;
      const v1 = r1.y / uvTile;

      const a: [number, number, number] = [p0[i][0], r0.y, p0[i][1]];
      const b: [number, number, number] = [p0[j][0], r0.y, p0[j][1]];
      const c: [number, number, number] = [p1[j][0], r1.y, p1[j][1]];
      const d: [number, number, number] = [p1[i][0], r1.y, p1[i][1]];

      // Winding order ensures outward-facing normals
      pushTri(a, c, b, [u0, v0], [u1, v1], [u1, v0]);
      pushTri(a, d, c, [u0, v0], [u0, v1], [u1, v1]);
    }
  }

  // Top cap
  const top = rings[rings.length - 1];
  const tp = ringPoints(top.hw, top.c);
  for (let i = 0; i < tp.length; i++) {
    const j = (i + 1) % tp.length;
    pushTri(
      [0, top.y, 0],
      [tp[j][0], top.y, tp[j][1]],
      [tp[i][0], top.y, tp[i][1]],
      [0, 0],
      [tp[j][0] / uvTile, tp[j][1] / uvTile],
      [tp[i][0] / uvTile, tp[i][1] / uvTile]
    );
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates Monas's iconic sculpted 24K Gold-Leaf Independence Flame (Lidah Api Kemerdekaan)
 * with a sinuous central lathe core and 5 sweeping organic flame tongues.
 */
function createGoldenFlameGroup(
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[]
): THREE.Group {
  const flameGroup = new THREE.Group();
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };

  // Sculpted central teardrop flame core
  const corePts = [
    new THREE.Vector2(0.05, 0.0),
    new THREE.Vector2(1.45, 0.35),
    new THREE.Vector2(2.05, 1.55),
    new THREE.Vector2(1.92, 3.2),
    new THREE.Vector2(1.42, 5.2),
    new THREE.Vector2(0.95, 7.4),
    new THREE.Vector2(0.55, 9.6),
    new THREE.Vector2(0.22, 11.4),
    new THREE.Vector2(0.05, 12.6),
  ];
  const coreGeo = track(new THREE.LatheGeometry(corePts, 24));
  // Subtle organic S-wave bend to the flame spire
  const pos = coreGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    const t = py / 12.6;
    pos.setX(i, pos.getX(i) + Math.sin(t * Math.PI * 1.5) * 0.35 * t);
    pos.setZ(i, pos.getZ(i) + Math.cos(t * Math.PI * 1.2) * 0.22 * t);
  }
  coreGeo.computeVertexNormals();
  const coreMesh = new THREE.Mesh(coreGeo, mats.monasGoldFlame);
  coreMesh.castShadow = true;
  flameGroup.add(coreMesh);

  // 5 outer curling golden flame licks hugging the main spire
  for (let k = 0; k < 5; k++) {
    const angle = (k / 5) * Math.PI * 2;
    const hScale = 0.68 + (k % 2) * 0.16;
    const h = 9.4 * hScale;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(angle) * 1.35, 0.5, Math.sin(angle) * 1.35),
      new THREE.Vector3(Math.cos(angle + 0.2) * 2.15, h * 0.28, Math.sin(angle + 0.2) * 2.15),
      new THREE.Vector3(Math.cos(angle + 0.45) * 1.55, h * 0.62, Math.sin(angle + 0.45) * 1.55),
      new THREE.Vector3(Math.cos(angle + 0.62) * 0.55, h * 0.9, Math.sin(angle + 0.62) * 0.55),
      new THREE.Vector3(Math.cos(angle + 0.72) * 0.12, h, Math.sin(angle + 0.72) * 0.12),
    ]);

    const tubeGeo = track(new THREE.TubeGeometry(curve, 18, 0.62, 10, false));
    // Taper flame lick smoothly toward its pointed tip
    const tPos = tubeGeo.attributes.position;
    const radialSegs = 11;
    const tubularSegs = 19;
    for (let ti = 0; ti < tubularSegs; ti++) {
      const frac = ti / (tubularSegs - 1);
      const center = curve.getPointAt(frac);
      const radiusScale = Math.max(
        0.04,
        Math.pow(Math.max(0, 1 - frac), 0.78) * (0.55 + 0.55 * Math.sin(frac * Math.PI))
      );
      for (let ri = 0; ri < radialSegs; ri++) {
        const idx = ti * radialSegs + ri;
        if (idx >= tPos.count) continue;
        const dx = tPos.getX(idx) - center.x;
        const dy = tPos.getY(idx) - center.y;
        const dz = tPos.getZ(idx) - center.z;
        tPos.setXYZ(
          idx,
          center.x + dx * radiusScale,
          center.y + dy * radiusScale,
          center.z + dz * radiusScale
        );
      }
    }
    tubeGeo.computeVertexNormals();
    const lick = new THREE.Mesh(tubeGeo, mats.monasGoldFlame);
    lick.castShadow = true;
    flameGroup.add(lick);
  }

  return flameGroup;
}

/**
 * Builds the composite architectural Monas (Monumen Nasional) landmark centered at (0, 0, 0).
 */
export function buildMonasLandmark(
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[]
): THREE.Group {
  const monas = new THREE.Group();
  monas.name = 'MonasMonument';
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };
  const shadow = (m: THREE.Mesh, cast = true, receive = true) => {
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  };

  // Soft ambient occlusion grounding beneath Monas plaza
  const contactGeo = track(new THREE.PlaneGeometry(46, 46));
  contactGeo.rotateX(-Math.PI / 2);
  const contact = new THREE.Mesh(contactGeo, mats.contactShadow);
  contact.position.y = 0.16;
  monas.add(contact);

  // 1. Ceremonial Terraced Marble Courtyard Base (y = 0 to 1.4)
  const terraceGeo = track(
    createSquareProfileLoft(
      [
        { y: 0.0, hw: 18.8, c: 3.4 },
        { y: 0.65, hw: 18.6, c: 3.4 },
        { y: 0.7, hw: 16.4, c: 2.6 },
        { y: 1.35, hw: 16.2, c: 2.6 },
      ],
      10
    )
  );
  monas.add(shadow(new THREE.Mesh(terraceGeo, mats.monasMarbleDark), true, true));

  // Four grand ceremonial approach staircases (N, S, E, W)
  const stairGeo = track(new THREE.BoxGeometry(7.2, 0.42, 3.6));
  const stairStep2Geo = track(new THREE.BoxGeometry(6.6, 0.85, 2.2));
  const cardinalDirs: Array<[number, number, number]> = [
    [0, 18.2, 0],
    [0, -18.2, Math.PI],
    [18.2, 0, Math.PI / 2],
    [-18.2, 0, -Math.PI / 2],
  ];
  cardinalDirs.forEach(([sx, sz, rotY]) => {
    const step1 = shadow(new THREE.Mesh(stairGeo, mats.monasMarble), false, true);
    step1.position.set(sx, 0.25, sz);
    step1.rotation.y = rotY;
    monas.add(step1);

    const step2 = shadow(new THREE.Mesh(stairStep2Geo, mats.monasMarble), false, true);
    step2.position.set(sx * 0.94, 0.55, sz * 0.94);
    step2.rotation.y = rotY;
    monas.add(step2);
  });

  // 2. Lower Museum Podium Hall (y = 1.35 to 6.2)
  const podiumGeo = track(
    createSquareProfileLoft(
      [
        { y: 1.35, hw: 12.6, c: 0.8 },
        { y: 5.8, hw: 12.2, c: 0.8 },
        { y: 6.2, hw: 9.2, c: 0.7 },
      ],
      8
    )
  );
  monas.add(shadow(new THREE.Mesh(podiumGeo, mats.monasMarble)));

  // Architectural colonnade pilasters & warm illuminated museum entrance niches
  const pilasterGeo = track(new THREE.BoxGeometry(0.65, 4.4, 0.75));
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    for (let k = -3; k <= 3; k++) {
      const p = shadow(new THREE.Mesh(pilasterGeo, mats.monasMarbleDark), true, false);
      const localX = k * 3.1;
      const localZ = 12.45;
      p.position.set(
        localX * Math.cos(a) - localZ * Math.sin(a),
        3.55,
        localX * Math.sin(a) + localZ * Math.cos(a)
      );
      p.rotation.y = -a;
      monas.add(p);
    }
  }

  const galleryGlassGeo = track(new THREE.BoxGeometry(5.6, 3.2, 0.5));
  [
    [0, 12.2, 0],
    [0, -12.2, 0],
    [12.2, 0, Math.PI / 2],
    [-12.2, 0, Math.PI / 2],
  ].forEach(([gx, gz, rot]) => {
    const g = new THREE.Mesh(galleryGlassGeo, mats.lobbyGlass);
    g.position.set(gx, 3.1, gz);
    g.rotation.y = rot;
    monas.add(g);
  });

  // 3. Iconic Outward-Flaring Chalice / Goblet ("Cawan" - Yoni symbol, y = 6.2 to 15.2)
  const chaliceGeo = track(
    createSquareProfileLoft(
      [
        { y: 6.1, hw: 8.6, c: 0.6 },
        { y: 7.4, hw: 9.5, c: 0.65 },
        { y: 9.2, hw: 11.2, c: 0.75 },
        { y: 11.4, hw: 13.4, c: 0.85 },
        { y: 13.6, hw: 15.6, c: 0.95 },
        { y: 14.5, hw: 16.4, c: 1.0 },
        { y: 15.35, hw: 16.5, c: 1.0 },
      ],
      9
    )
  );
  monas.add(shadow(new THREE.Mesh(chaliceGeo, mats.monasMarble)));

  // Pelataran Cawan observation terrace parapet railing & dark trim shadow band
  const rimBandGeo = track(
    createSquareProfileLoft(
      [
        { y: 14.25, hw: 16.65, c: 1.02 },
        { y: 14.65, hw: 16.7, c: 1.02 },
      ],
      8
    )
  );
  monas.add(shadow(new THREE.Mesh(rimBandGeo, mats.monasMarbleDark), false, true));

  const parapetW = 31.8;
  const parapetH = 1.05;
  const parapetThick = 0.55;
  const parapetNS = track(new THREE.BoxGeometry(parapetW, parapetH, parapetThick));
  const parapetEW = track(new THREE.BoxGeometry(parapetThick, parapetH, parapetW));
  [
    [parapetNS, 0, 15.85, 15.7],
    [parapetNS, 0, 15.85, -15.7],
    [parapetEW, 15.7, 15.85, 0],
    [parapetEW, -15.7, 15.85, 0],
  ].forEach(([geo, px, py, pz]) => {
    const wall = shadow(new THREE.Mesh(geo as THREE.BufferGeometry, mats.monasMarble), true, true);
    wall.position.set(px as number, py as number, pz as number);
    monas.add(wall);
  });

  // 4. Tall Tapered Marble Obelisk Shaft ("Tugu" - Lingga symbol, y = 15.2 to 63.8)
  const obeliskGeo = track(
    createSquareProfileLoft(
      [
        { y: 15.1, hw: 4.15, c: 0.35 },
        { y: 18.0, hw: 3.45, c: 0.3 },
        { y: 38.0, hw: 2.65, c: 0.25 },
        { y: 63.8, hw: 1.85, c: 0.2 },
      ],
      9
    )
  );
  monas.add(shadow(new THREE.Mesh(obeliskGeo, mats.monasMarble)));

  // Subtle recessed architectural accent ribs running up the 4 faces of the obelisk
  const ribGeo = track(new THREE.BoxGeometry(0.45, 45.2, 0.22));
  [
    [0, 2.6, 0, -0.032],
    [0, -2.6, 0, 0.032],
    [2.6, 0, Math.PI / 2, 0.032],
    [-2.6, 0, Math.PI / 2, -0.032],
  ].forEach(([rx, rz, rotY, tilt]) => {
    const rib = new THREE.Mesh(ribGeo, mats.monasMarbleDark);
    rib.position.set(rx, 40.6, rz);
    rib.rotation.y = rotY;
    if (rotY === 0) rib.rotation.x = tilt;
    else rib.rotation.z = tilt;
    monas.add(rib);
  });

  // 5. Flared Upper Capital & Summit Observation Deck ("Pelataran Puncak", y = 63.8 to 70.6)
  const capitalGeo = track(
    createSquareProfileLoft(
      [
        { y: 63.6, hw: 1.9, c: 0.2 },
        { y: 65.2, hw: 2.45, c: 0.25 },
        { y: 66.8, hw: 3.55, c: 0.32 },
        { y: 67.8, hw: 3.75, c: 0.35 },
      ],
      6
    )
  );
  monas.add(shadow(new THREE.Mesh(capitalGeo, mats.monasMarble)));

  // Illuminated Summit Panoramic Viewing Gallery Glass
  const summitGlassGeo = track(new THREE.BoxGeometry(6.1, 2.05, 6.1));
  const summitGlass = new THREE.Mesh(summitGlassGeo, mats.lobbyGlass);
  summitGlass.position.y = 68.85;
  monas.add(summitGlass);

  // Corner Mullion Piers & Upper Summit Roof Cap
  const summitCornerGeo = track(new THREE.BoxGeometry(0.55, 2.2, 0.55));
  [
    [-3.05, -3.05],
    [3.05, -3.05],
    [-3.05, 3.05],
    [3.05, 3.05],
  ].forEach(([cx, cz]) => {
    const post = shadow(new THREE.Mesh(summitCornerGeo, mats.monasMarble), false, false);
    post.position.set(cx, 68.9, cz);
    monas.add(post);
  });

  const summitRoofGeo = track(
    createSquareProfileLoft(
      [
        { y: 69.85, hw: 3.7, c: 0.35 },
        { y: 70.75, hw: 3.55, c: 0.35 },
        { y: 71.35, hw: 2.45, c: 0.3 },
      ],
      6
    )
  );
  monas.add(shadow(new THREE.Mesh(summitRoofGeo, mats.monasMarble)));

  // 6. Sculpted Bronze Calyx Pedestal Supporting the Independence Flame (y = 71.3 to 73.2)
  const calyxPts = [
    new THREE.Vector2(1.9, 0.0),
    new THREE.Vector2(2.15, 0.55),
    new THREE.Vector2(1.65, 1.15),
    new THREE.Vector2(2.05, 1.75),
    new THREE.Vector2(1.45, 2.1),
  ];
  const calyxGeo = track(new THREE.LatheGeometry(calyxPts, 16));
  const calyx = shadow(new THREE.Mesh(calyxGeo, mats.monasBronze), true, false);
  calyx.position.y = 71.25;
  monas.add(calyx);

  // 7. 24K Hammered Gold-Leaf Independence Flame (y = 73.1 to 85.7)
  const flame = createGoldenFlameGroup(mats, geoms);
  flame.position.y = 73.1;
  monas.add(flame);

  return monas;
}

/**
 * Builds the canonical Taman Medan Merdeka botanical & park prop BufferGeometry kit.
 * Shared identically by the Meshopt GLB build script and runtime fallback.
 */
export function createMonasFoliageGeometryKit(): Record<string, THREE.BufferGeometry> {
  const hedge = new THREE.BoxGeometry(1, 0.85, 1);
  hedge.translate(0, 0.425, 0);

  const flowerBush = new THREE.DodecahedronGeometry(0.68, 1);
  flowerBush.translate(0, 0.34, 0);

  const trees = createTropicalTreeGeometryKit();

  const lampPost = new THREE.CylinderGeometry(0.08, 0.16, 4.1, 7);
  lampPost.translate(0, 2.05, 0);

  const lampGlobe = new THREE.SphereGeometry(0.32, 10, 10);
  lampGlobe.translate(0, 4.25, 0);

  const benchSeat = new THREE.BoxGeometry(2.4, 0.14, 0.72);
  benchSeat.translate(0, 0.56, 0);

  const benchBack = new THREE.BoxGeometry(2.4, 0.52, 0.1);
  benchBack.translate(0, 0.88, -0.32);

  return {
    hedge,
    flowerBush,
    ...trees,
    lampPost,
    lampGlobe,
    benchSeat,
    benchBack,
  };
}

/**
 * Builds Taman Medan Merdeka — the lush symmetrical Jakarta garden enveloping Monas,
 * complete with cross-axis & diagonal promenades, twin reflecting pools & fountains,
 * Royal Palm avenues, tropical Rain Tree groves, flower parterres, hedges, and heritage park lamps.
 */
export function createMonasAndGarden(
  mats: MaterialLibrary,
  foliageWind?: FoliageWindUniforms,
  preloaded?: MonasPreloadedModels
): MonasAndGardenBundle {
  const group = new THREE.Group();
  group.name = 'MonasAndTamanMedanMerdeka';

  const geoms: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    localMats.push(m);
    return m;
  };

  // Resolve botanical/prop geometries from Meshopt-decoded GLB kit when available
  const fallbackKit = preloaded?.foliageGeometries ? null : createMonasFoliageGeometryKit();
  if (fallbackKit) {
    Object.values(fallbackKit).forEach((g) => geoms.push(g));
  }
  const getKitGeo = (key: string): THREE.BufferGeometry => {
    const pre = preloaded?.foliageGeometries?.[key];
    if (pre) return pre;
    if (fallbackKit && fallbackKit[key]) return fallbackKit[key];
    const generated = createMonasFoliageGeometryKit()[key];
    return trackGeo(generated);
  };

  // === 1. MONAS LANDMARK AT CENTER (0, 0, 0) ===
  const monas = preloaded?.monasGroup ?? buildMonasLandmark(mats, geoms);
  group.add(monas);

  // === 2. TAMAN MEDAN MERDEKA SQUARE LAWN & GRANITE PERIMETER CURB (114 x 114) ===
  const parkSize = 114;
  const curbGeo = trackGeo(new THREE.BoxGeometry(parkSize + 1.8, 0.34, parkSize + 1.8));
  const curb = new THREE.Mesh(curbGeo, mats.seawallGranite);
  curb.position.y = 0.14;
  curb.receiveShadow = true;
  group.add(curb);

  const lawnGeo = trackGeo(new THREE.PlaneGeometry(parkSize, parkSize));
  lawnGeo.rotateX(-Math.PI / 2);
  const lawn = new THREE.Mesh(lawnGeo, mats.parkGrass);
  lawn.position.y = 0.32;
  lawn.receiveShadow = true;
  group.add(lawn);

  // === 3. CEREMONIAL PAVED PLAZA, RING WALKWAYS & RADIAL PROMENADES (Y >= 0.35) ===
  const centralOctagonGeo = trackGeo(new THREE.CylinderGeometry(24.5, 24.8, 0.14, 8));
  centralOctagonGeo.rotateY(Math.PI / 8);
  const centralPlaza = new THREE.Mesh(centralOctagonGeo, mats.gardenPaver);
  centralPlaza.position.y = 0.33;
  centralPlaza.receiveShadow = true;
  group.add(centralPlaza);

  // Outer concentric garden promenade ring
  const ringGeo = trackGeo(new THREE.RingGeometry(41.5, 46.2, 64));
  ringGeo.rotateX(-Math.PI / 2);
  const ringPath = new THREE.Mesh(ringGeo, mats.gardenPaver);
  ringPath.position.y = 0.36;
  ringPath.receiveShadow = true;
  group.add(ringPath);

  // Cardinal Cross-Axis Grand Promenades (N-S and E-W)
  const nsWalkGeo = trackGeo(new THREE.PlaneGeometry(13.2, parkSize));
  nsWalkGeo.rotateX(-Math.PI / 2);
  const nsWalk = new THREE.Mesh(nsWalkGeo, mats.gardenPaver);
  nsWalk.position.y = 0.37;
  nsWalk.receiveShadow = true;
  group.add(nsWalk);

  const ewWalkGeo = trackGeo(new THREE.PlaneGeometry(parkSize, 13.2));
  ewWalkGeo.rotateX(-Math.PI / 2);
  const ewWalk = new THREE.Mesh(ewWalkGeo, mats.gardenPaver);
  ewWalk.position.y = 0.375;
  ewWalk.receiveShadow = true;
  group.add(ewWalk);

  // 45-degree Diagonal Park Promenades
  const diagLen = parkSize * 1.36;
  const diagGeo = trackGeo(new THREE.PlaneGeometry(5.4, diagLen));
  diagGeo.rotateX(-Math.PI / 2);
  [Math.PI / 4, -Math.PI / 4].forEach((rot, idx) => {
    const diag = new THREE.Mesh(diagGeo, mats.gardenPaver);
    diag.position.y = 0.355 + idx * 0.004;
    diag.rotation.y = rot;
    diag.receiveShadow = true;
    group.add(diag);
  });

  // === 4. TWIN CEREMONIAL REFLECTING POOLS & FOUNTAINS (NORTH & SOUTH AXES) ===
  const fountainPlumes: THREE.Mesh[] = [];
  const poolZPositions = [35.5, -35.5];
  const poolOuterGeo = trackGeo(new THREE.BoxGeometry(10.8, 0.42, 18.6));
  const poolWaterGeo = trackGeo(new THREE.PlaneGeometry(9.4, 17.2));
  poolWaterGeo.rotateX(-Math.PI / 2);
  const basinBaseGeo = trackGeo(new THREE.CylinderGeometry(2.3, 2.7, 0.65, 16));
  const basinBowlGeo = trackGeo(new THREE.CylinderGeometry(1.85, 0.9, 0.55, 16));
  const jetConeGeo = trackGeo(new THREE.ConeGeometry(1.45, 5.2, 14, 1, true));
  const jetCoreGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.45, 6.2, 10, 1, true));

  poolZPositions.forEach((pz) => {
    const coping = new THREE.Mesh(poolOuterGeo, mats.seawallGranite);
    coping.position.set(0, 0.46, pz);
    coping.receiveShadow = true;
    group.add(coping);

    const poolWater = new THREE.Mesh(poolWaterGeo, mats.water);
    poolWater.position.set(0, 0.69, pz);
    poolWater.receiveShadow = true;
    group.add(poolWater);

    const base = new THREE.Mesh(basinBaseGeo, mats.monasMarble);
    base.position.set(0, 0.72, pz);
    base.castShadow = true;
    group.add(base);

    const bowl = new THREE.Mesh(basinBowlGeo, mats.monasMarble);
    bowl.position.set(0, 1.32, pz);
    bowl.castShadow = true;
    group.add(bowl);

    // Translucent water spray plume + vertical fountain spire
    const plume = new THREE.Mesh(jetConeGeo, mats.fountainMist);
    plume.position.set(0, 4.1, pz);
    plume.rotation.x = Math.PI;
    group.add(plume);
    fountainPlumes.push(plume);

    const jet = new THREE.Mesh(jetCoreGeo, mats.fountainMist);
    jet.position.set(0, 4.4, pz);
    group.add(jet);
    fountainPlumes.push(jet);
  });

  // === 5. MANICURED HEDGE BORDERS & TROPICAL FLOWER PARTERRES (INSTANCED) ===
  const rand = createSeededRandom(62021);
  const hedgeCoords: Array<{ x: number; z: number; sx: number; sz: number; rotY?: number }> = [
    // Framing the North & South reflecting pools
    { x: -6.4, z: 35.5, sx: 1.0, sz: 18.8 },
    { x: 6.4, z: 35.5, sx: 1.0, sz: 18.8 },
    { x: -6.4, z: -35.5, sx: 1.0, sz: 18.8 },
    { x: 6.4, z: -35.5, sx: 1.0, sz: 18.8 },
    // Framing East & West ceremonial lawns
    { x: 35.5, z: -7.6, sx: 18.0, sz: 1.1 },
    { x: 35.5, z: 7.6, sx: 18.0, sz: 1.1 },
    { x: -35.5, z: -7.6, sx: 18.0, sz: 1.1 },
    { x: -35.5, z: 7.6, sx: 18.0, sz: 1.1 },
  ];

  const hedgeGeo = getKitGeo('hedge');
  const hedgeInst = new THREE.InstancedMesh(hedgeGeo, mats.hedgeFoliage, hedgeCoords.length);
  hedgeInst.castShadow = true;
  hedgeInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  hedgeCoords.forEach((h, i) => {
    dummy.position.set(h.x, 0.32, h.z);
    dummy.rotation.set(0, h.rotY ?? 0, 0);
    dummy.scale.set(h.sx, 1, h.sz);
    dummy.updateMatrix();
    hedgeInst.setMatrixAt(i, dummy.matrix);
  });
  hedgeInst.instanceMatrix.needsUpdate = true;
  hedgeInst.computeBoundingSphere();
  group.add(hedgeInst);

  // Tropical Flower Beds (Hibiscus coral, Bougainvillea magenta, Marigold gold, Frangipani cream)
  const flowerClusters: Array<{ x: number; z: number; scale: number; colorHex: string }> = [];
  const bloomColors = ['#e04f5f', '#f4a236', '#d64182', '#f7e9c4', '#eb6b38'];

  // Ring of floral parterres hugging the central octagonal plaza corners
  for (let i = 0; i < 64; i++) {
    const angle = (i / 64) * Math.PI * 2;
    // Leave gaps for the 4 cardinal and 4 diagonal walkways
    const mod45 = Math.abs(((angle * 180) / Math.PI) % 45);
    if (mod45 < 9 || mod45 > 36) continue;
    const r = 25.4 + (rand() - 0.5) * 1.4;
    flowerClusters.push({
      x: Math.cos(angle) * r,
      z: Math.sin(angle) * r,
      scale: 0.65 + rand() * 0.55,
      colorHex: bloomColors[Math.floor(rand() * bloomColors.length)],
    });
  }
  // Floral beds beside the reflecting pools
  for (const pz of poolZPositions) {
    for (let dz = -8; dz <= 8; dz += 2.2) {
      for (const side of [-8.1, 8.1]) {
        flowerClusters.push({
          x: side + (rand() - 0.5) * 0.6,
          z: pz + dz + (rand() - 0.5) * 0.5,
          scale: 0.6 + rand() * 0.5,
          colorHex: bloomColors[Math.floor(rand() * bloomColors.length)],
        });
      }
    }
  }

  const flowerBushGeo = getKitGeo('flowerBush');
  const flowerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0.02 })
  );
  const flowerInst = new THREE.InstancedMesh(flowerBushGeo, flowerMat, flowerClusters.length);
  const tempColor = new THREE.Color();
  flowerClusters.forEach((fl, i) => {
    dummy.position.set(fl.x, 0.32, fl.z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(fl.scale * 1.25, fl.scale * 0.72, fl.scale * 1.25);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);
    tempColor.set(fl.colorHex);
    flowerInst.setColorAt(i, tempColor);
  });
  flowerInst.instanceMatrix.needsUpdate = true;
  if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
  flowerInst.computeBoundingSphere();
  group.add(flowerInst);

  // === 6. REAL ROYAL / COCONUT PALM TREES LINING THE GRAND PROMENADES (ARTICULATED POLYGON) ===
  const palmCoords: Array<[number, number]> = [];
  // Lining North, South, East, West avenues leading toward Monas
  for (let d = 24; d <= 52; d += 7) {
    palmCoords.push([-9.2, d], [9.2, d], [-9.2, -d], [9.2, -d]);
    palmCoords.push([d, -9.2], [d, 9.2], [-d, -9.2], [-d, 9.2]);
  }

  const palmTrunkGeo = getKitGeo('palmTrunk');
  const crownShaftGeo = getKitGeo('palmCrownShaft');
  const coconutGeo = getKitGeo('palmCoconuts');
  const frondGeo = getKitGeo('palmFrond');

  const crownShaftMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#3e7738', roughness: 0.68, metalness: 0.04 })
  );
  const coconutMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#6b4f28', roughness: 0.74, metalness: 0.04 })
  );

  // 11 realistic two-tier arching pinnate polygon fronds radiating from every palm crown
  const frondsPerPalm = 11;
  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, mats.palmBark, palmCoords.length);
  const palmShaftInst = new THREE.InstancedMesh(crownShaftGeo, crownShaftMat, palmCoords.length);
  const palmNutInst = new THREE.InstancedMesh(coconutGeo, coconutMat, palmCoords.length);
  const palmFrondInst = new THREE.InstancedMesh(
    frondGeo,
    mats.palmFrond,
    palmCoords.length * frondsPerPalm
  );
  palmTrunkInst.castShadow = true;
  palmShaftInst.castShadow = true;
  palmFrondInst.castShadow = true;

  let frondIdx = 0;
  palmCoords.forEach(([px, pz], i) => {
    const s = 0.88 + rand() * 0.28;
    const baseRot = rand() * Math.PI * 2;
    const leanX = (rand() - 0.5) * 0.045;
    const leanZ = (rand() - 0.5) * 0.045;
    dummy.position.set(px, 0.32, pz);
    dummy.rotation.set(leanX, baseRot, leanZ);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(i, dummy.matrix);
    palmShaftInst.setMatrixAt(i, dummy.matrix);
    palmNutInst.setMatrixAt(i, dummy.matrix);

    for (let f = 0; f < frondsPerPalm; f++) {
      const isUpperTier = f < 5;
      const tierCount = isUpperTier ? 5 : 6;
      const tierIndex = isUpperTier ? f : f - 5;
      const fAngle =
        baseRot +
        (tierIndex / tierCount) * Math.PI * 2 +
        (isUpperTier ? 0.32 : 0) +
        (rand() - 0.5) * 0.18;
      // Upper fronds rise steeply; lower outer fronds arch gracefully outward & down
      const pitch = isUpperTier ? -0.34 - rand() * 0.12 : 0.08 + rand() * 0.14;
      const crownY = 0.32 + (isUpperTier ? 8.85 : 8.58) * s;
      const fScale = s * (isUpperTier ? 0.82 + rand() * 0.16 : 0.96 + rand() * 0.18);

      dummy.position.set(px, crownY, pz);
      dummy.rotation.set(pitch, fAngle, (rand() - 0.5) * 0.08, 'YXZ');
      dummy.scale.set(fScale, fScale, fScale);
      dummy.updateMatrix();
      palmFrondInst.setMatrixAt(frondIdx, dummy.matrix);

      tempColor.setHSL(0.30 + (rand() - 0.5) * 0.04, 0.42, 0.26 + (isUpperTier ? 0.07 : 0.0) + rand() * 0.08);
      palmFrondInst.setColorAt(frondIdx, tempColor);
      frondIdx++;
    }
  });
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmShaftInst.instanceMatrix.needsUpdate = true;
  palmNutInst.instanceMatrix.needsUpdate = true;
  palmFrondInst.instanceMatrix.needsUpdate = true;
  if (palmFrondInst.instanceColor) palmFrondInst.instanceColor.needsUpdate = true;
  palmTrunkInst.computeBoundingSphere();
  palmShaftInst.computeBoundingSphere();
  palmNutInst.computeBoundingSphere();
  palmFrondInst.computeBoundingSphere();
  group.add(palmTrunkInst, palmShaftInst, palmNutInst, palmFrondInst);

  // === 7. REAL TROPICAL MANGO & RAMBUTAN TREES IN THE 4 QUADRANT GARDENS ===
  const mangoCoords: Array<[number, number]> = [];
  const rambutanCoords: Array<[number, number]> = [];
  const quadrants: Array<[number, number]> = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  for (const [qx, qz] of quadrants) {
    for (let gx = 15; gx <= 52; gx += 7.8) {
      for (let gz = 15; gz <= 52; gz += 7.8) {
        const x = qx * (gx + (rand() - 0.5) * 3.6);
        const z = qz * (gz + (rand() - 0.5) * 3.6);
        const dist = Math.hypot(x, z);
        // Keep clear of central plaza, ring walkway, perimeter promenade & 45-deg diagonals
        if (dist < 28.5) continue;
        if (Math.abs(dist - 43.8) < 4.5) continue;
        if (Math.abs(Math.abs(x) - Math.abs(z)) < 5.8) continue;
        if (Math.abs(x) > 51.0 || Math.abs(z) > 51.0) continue;
        if (rand() < 0.24) continue;

        if (rand() < 0.54) {
          mangoCoords.push([x, z]);
        } else {
          rambutanCoords.push([x, z]);
        }
      }
    }
  }

  // Materials for hanging Mango (golden-amber blush) and Rambutan (vibrant crimson) fruit clusters
  const mangoFruitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e8a229',
      roughness: 0.44,
      metalness: 0.04,
    })
  );
  const rambutanFruitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d92836',
      roughness: 0.56,
      metalness: 0.03,
    })
  );

  // 7A. Real Articulated Polygon Mango Trees (Pohon Mangga)
  const mangoTrunkGeo = getKitGeo('mangoTrunk');
  const mangoFoliageGeo = getKitGeo('mangoFoliage');
  const mangoFruitGeo = getKitGeo('mangoFruit');

  const mangoTrunkInst = new THREE.InstancedMesh(mangoTrunkGeo, mats.woodBark, mangoCoords.length);
  const mangoFoliageInst = new THREE.InstancedMesh(mangoFoliageGeo, mats.treeFoliage, mangoCoords.length);
  const mangoFruitInst = new THREE.InstancedMesh(mangoFruitGeo, mangoFruitMat, mangoCoords.length);
  mangoTrunkInst.castShadow = true;
  mangoFoliageInst.castShadow = true;
  mangoFoliageInst.receiveShadow = true;

  mangoCoords.forEach(([tx, tz], i) => {
    const s = 0.86 + rand() * 0.36;
    dummy.position.set(tx, 0.32, tz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(s, s * (0.94 + rand() * 0.18), s);
    dummy.updateMatrix();
    mangoTrunkInst.setMatrixAt(i, dummy.matrix);
    mangoFoliageInst.setMatrixAt(i, dummy.matrix);
    mangoFruitInst.setMatrixAt(i, dummy.matrix);

    // Rich deep-emerald glossy mango foliage tint variation
    tempColor.setHSL(0.32 + (rand() - 0.5) * 0.045, 0.38 + rand() * 0.14, 0.21 + rand() * 0.1);
    mangoFoliageInst.setColorAt(i, tempColor);
    // Warm golden-green to sunset-orange ripe mango variation
    tempColor.setHSL(0.10 + rand() * 0.08, 0.78, 0.48 + rand() * 0.1);
    mangoFruitInst.setColorAt(i, tempColor);
  });
  mangoTrunkInst.instanceMatrix.needsUpdate = true;
  mangoFoliageInst.instanceMatrix.needsUpdate = true;
  mangoFruitInst.instanceMatrix.needsUpdate = true;
  if (mangoFoliageInst.instanceColor) mangoFoliageInst.instanceColor.needsUpdate = true;
  if (mangoFruitInst.instanceColor) mangoFruitInst.instanceColor.needsUpdate = true;
  mangoTrunkInst.computeBoundingSphere();
  mangoFoliageInst.computeBoundingSphere();
  mangoFruitInst.computeBoundingSphere();
  group.add(mangoTrunkInst, mangoFoliageInst, mangoFruitInst);

  // 7B. Real Articulated Polygon Indonesian Rambutan Trees (Pohon Rambutan)
  const rambutanTrunkGeo = getKitGeo('rambutanTrunk');
  const rambutanFoliageGeo = getKitGeo('rambutanFoliage');
  const rambutanFruitGeo = getKitGeo('rambutanFruit');

  const rambutanTrunkInst = new THREE.InstancedMesh(rambutanTrunkGeo, mats.woodBark, rambutanCoords.length);
  const rambutanFoliageInst = new THREE.InstancedMesh(rambutanFoliageGeo, mats.treeFoliage, rambutanCoords.length);
  const rambutanFruitInst = new THREE.InstancedMesh(rambutanFruitGeo, rambutanFruitMat, rambutanCoords.length);
  rambutanTrunkInst.castShadow = true;
  rambutanFoliageInst.castShadow = true;
  rambutanFoliageInst.receiveShadow = true;

  rambutanCoords.forEach(([tx, tz], i) => {
    const s = 0.85 + rand() * 0.34;
    dummy.position.set(tx, 0.32, tz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(s, s * (0.92 + rand() * 0.16), s);
    dummy.updateMatrix();
    rambutanTrunkInst.setMatrixAt(i, dummy.matrix);
    rambutanFoliageInst.setMatrixAt(i, dummy.matrix);
    rambutanFruitInst.setMatrixAt(i, dummy.matrix);

    // Lighter lush lime-emerald pinnate rambutan foliage tint variation
    tempColor.setHSL(0.28 + (rand() - 0.5) * 0.05, 0.42 + rand() * 0.12, 0.25 + rand() * 0.1);
    rambutanFoliageInst.setColorAt(i, tempColor);
    // Vivid crimson-scarlet to ruby-orange rambutan clusters
    tempColor.setHSL(0.985 + (rand() - 0.5) * 0.04, 0.82, 0.46 + rand() * 0.1);
    rambutanFruitInst.setColorAt(i, tempColor);
  });
  rambutanTrunkInst.instanceMatrix.needsUpdate = true;
  rambutanFoliageInst.instanceMatrix.needsUpdate = true;
  rambutanFruitInst.instanceMatrix.needsUpdate = true;
  if (rambutanFoliageInst.instanceColor) rambutanFoliageInst.instanceColor.needsUpdate = true;
  if (rambutanFruitInst.instanceColor) rambutanFruitInst.instanceColor.needsUpdate = true;
  rambutanTrunkInst.computeBoundingSphere();
  rambutanFoliageInst.computeBoundingSphere();
  rambutanFruitInst.computeBoundingSphere();
  group.add(rambutanTrunkInst, rambutanFoliageInst, rambutanFruitInst);

  // === 8. HERITAGE MERDEKA GARDEN LAMPS & PARK BENCHES (INSTANCED) ===
  const gardenLampCoords: Array<[number, number]> = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    gardenLampCoords.push([Math.cos(a) * 23.6, Math.sin(a) * 23.6]);
    gardenLampCoords.push([Math.cos(a) * 43.8, Math.sin(a) * 43.8]);
  }
  for (let d = 26; d <= 52; d += 12) {
    gardenLampCoords.push([-7.2, d], [7.2, d], [-7.2, -d], [7.2, -d]);
    gardenLampCoords.push([d, -7.2], [d, 7.2], [-d, -7.2], [-d, 7.2]);
  }

  const lampPostGeo = getKitGeo('lampPost');
  const lampGlobeGeo = getKitGeo('lampGlobe');

  const gardenPostInst = new THREE.InstancedMesh(lampPostGeo, mats.steelDark, gardenLampCoords.length);
  const gardenGlobeInst = new THREE.InstancedMesh(
    lampGlobeGeo,
    mats.streetlampGlow,
    gardenLampCoords.length
  );
  gardenLampCoords.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 0.34, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    gardenPostInst.setMatrixAt(i, dummy.matrix);
    gardenGlobeInst.setMatrixAt(i, dummy.matrix);
  });
  gardenPostInst.instanceMatrix.needsUpdate = true;
  gardenGlobeInst.instanceMatrix.needsUpdate = true;
  gardenPostInst.computeBoundingSphere();
  gardenGlobeInst.computeBoundingSphere();
  group.add(gardenPostInst, gardenGlobeInst);

  // Teak-and-iron garden benches facing the reflecting pools & central plaza
  const benchPositions: Array<[number, number, number]> = [
    [-7.3, 31, Math.PI / 2],
    [-7.3, 40, Math.PI / 2],
    [7.3, 31, -Math.PI / 2],
    [7.3, 40, -Math.PI / 2],
    [-7.3, -31, Math.PI / 2],
    [-7.3, -40, Math.PI / 2],
    [7.3, -31, -Math.PI / 2],
    [7.3, -40, -Math.PI / 2],
    [29, 7.4, Math.PI],
    [41, 7.4, Math.PI],
    [-29, 7.4, Math.PI],
    [-41, 7.4, Math.PI],
    [29, -7.4, 0],
    [41, -7.4, 0],
    [-29, -7.4, 0],
    [-41, -7.4, 0],
  ];
  const benchSeatGeo = getKitGeo('benchSeat');
  const benchBackGeo = getKitGeo('benchBack');
  const benchMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#6b4a32', roughness: 0.82, metalness: 0.04 })
  );
  const benchSeatInst = new THREE.InstancedMesh(benchSeatGeo, benchMat, benchPositions.length);
  const benchBackInst = new THREE.InstancedMesh(benchBackGeo, benchMat, benchPositions.length);
  benchPositions.forEach(([bx, bz, rotY], i) => {
    dummy.position.set(bx, 0.34, bz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    benchSeatInst.setMatrixAt(i, dummy.matrix);
    benchBackInst.setMatrixAt(i, dummy.matrix);
  });
  benchSeatInst.instanceMatrix.needsUpdate = true;
  benchBackInst.instanceMatrix.needsUpdate = true;
  benchSeatInst.computeBoundingSphere();
  benchBackInst.computeBoundingSphere();
  group.add(benchSeatInst, benchBackInst);

  // Attach weather-reactive GPU vertex shader wind sway to all real tropical trees, fruits & small foliage
  if (foliageWind) {
    applyFoliageWindToMaterial(mats.palmBark, foliageWind, 'palmTrunk');
    applyFoliageWindToMaterial(crownShaftMat, foliageWind, 'palmTrunk');
    applyFoliageWindToMaterial(coconutMat, foliageWind, 'palmTrunk');
    applyFoliageWindToMaterial(mats.palmFrond, foliageWind, 'palmFrond');
    applyFoliageWindToMaterial(mats.woodBark, foliageWind, 'treeTrunk');
    applyFoliageWindToMaterial(mats.treeFoliage, foliageWind, 'treeCanopy');
    applyFoliageWindToMaterial(mangoFruitMat, foliageWind, 'treeCanopy');
    applyFoliageWindToMaterial(rambutanFruitMat, foliageWind, 'treeCanopy');
    applyFoliageWindToMaterial(mats.hedgeFoliage, foliageWind, 'smallFoliage');
    applyFoliageWindToMaterial(flowerMat, foliageWind, 'smallFoliage');
  }

  const update = (elapsedSec: number) => {
    // Gentle animated vertical shimmer on the Merdeka Square fountain jets
    for (let i = 0; i < fountainPlumes.length; i++) {
      const s = 0.92 + 0.12 * Math.sin(elapsedSec * 4.2 + i * 1.4);
      fountainPlumes[i].scale.set(1.0, s, 1.0);
    }
  };

  return {
    group,
    update,
    dispose: () => {
      geoms.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
    },
  };
}
