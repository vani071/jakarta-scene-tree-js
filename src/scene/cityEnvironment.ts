import * as THREE from 'three';
import {
  applyFoliageWindToMaterial,
  type FoliageWindUniforms,
} from './foliageWind';
import type { MaterialLibrary } from './materials';
import { createPedestrianPathways } from './pedestrianPathways';
import { createTrafficVehicles } from './trafficVehicles';
import { createTropicalTreeGeometryKit } from './tropicalTrees';
import type { SharedAtmosphereUniforms } from './types';
import { createCityWaterSurface } from './waterSurface';

export interface CityEnvironmentBundle {
  group: THREE.Group;
  update: (delta: number, nightFactor: number) => void;
  dispose: () => void;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createCityEnvironment(
  mats: MaterialLibrary,
  sharedUniforms: SharedAtmosphereUniforms,
  vehicleGeometries?: Record<string, THREE.BufferGeometry>,
  pathwayGeometries?: Record<string, THREE.BufferGeometry>,
  foliageGeometries?: Record<string, THREE.BufferGeometry>,
  foliageWind?: FoliageWindUniforms
): CityEnvironmentBundle {
  const group = new THREE.Group();
  group.name = 'CityEnvironment';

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

  // === 1. MIRROR-LIKE REFLECTIVE WATER SURFACE PLANE AT CITY BASE LEVEL ===
  const waterSurface = createCityWaterSurface(sharedUniforms);
  group.add(waterSurface.mesh);

  // === 2. CENTRAL JAKARTA METROPOLIS ISLAND & GRANITE SEAWALL EMBANKMENT ===
  const islandSize = 314;
  const seawallGeo = trackGeo(new THREE.BoxGeometry(islandSize + 5.0, 1.45, islandSize + 5.0));
  const seawallMesh = new THREE.Mesh(seawallGeo, mats.seawallGranite);
  seawallMesh.position.set(0, -0.74, 0);
  seawallMesh.receiveShadow = true;
  group.add(seawallMesh);

  const groundGeo = trackGeo(new THREE.PlaneGeometry(islandSize, islandSize, 1, 1));
  groundGeo.rotateX(-Math.PI / 2);
  const groundMesh = new THREE.Mesh(groundGeo, mats.concretePlaza);
  groundMesh.position.set(0, 0, 0);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Waterfront granite causeway decks supporting boulevard extensions across the reflective bay
  const addCausewayDeck = (w: number, len: number, x: number, z: number, rotate90 = false) => {
    const deckGeo = trackGeo(new THREE.BoxGeometry(rotate90 ? len : w, 1.25, rotate90 ? w : len));
    const deck = new THREE.Mesh(deckGeo, mats.seawallGranite);
    deck.position.set(x, -0.63, z);
    deck.receiveShadow = true;
    group.add(deck);
  };
  // North/South/East/West ring boulevard causeway extensions outside the +/-157 seawall
  addCausewayDeck(17.5, 68, -65.5, 190, false);
  addCausewayDeck(17.5, 68, -65.5, -190, false);
  addCausewayDeck(17.5, 68, 65.5, 190, false);
  addCausewayDeck(17.5, 68, 65.5, -190, false);
  addCausewayDeck(17.5, 68, 190, 65.5, true);
  addCausewayDeck(17.5, 68, -190, 65.5, true);
  addCausewayDeck(17.5, 68, 190, -65.5, true);
  addCausewayDeck(17.5, 68, -190, -65.5, true);
  // Thamrin South waterfront bridge causeway
  addCausewayDeck(18.5, 102, 0, 206, false);

  // === 3. JALAN MEDAN MERDEKA RING BOULEVARDS & ARTERIAL AVENUES (Y >= 0.04) ===
  const addRoad = (w: number, len: number, x: number, z: number, rotate90 = false, yOff = 0.04) => {
    const geo = trackGeo(new THREE.PlaneGeometry(w, len));
    geo.rotateX(-Math.PI / 2);
    if (rotate90) geo.rotateY(Math.PI / 2);
    const road = new THREE.Mesh(geo, mats.asphaltRoad);
    road.position.set(x, yOff, z);
    road.receiveShadow = true;
    group.add(road);
  };

  // North-South Ring Boulevards (Jalan Medan Merdeka Barat & Timur)
  addRoad(13.0, 440, -65.5, 0, false, 0.04);
  addRoad(13.0, 440, 65.5, 0, false, 0.04);
  // Grand Southern Thamrin/Sudirman Ceremonial Boulevard extending south from Merdeka Square
  addRoad(14.0, 190, 0, 160, false, 0.042);

  // East-West Ring Boulevards (Jalan Medan Merdeka Selatan & Utara)
  addRoad(13.0, 440, 0, 65.5, true, 0.052);
  addRoad(13.0, 440, 0, -65.5, true, 0.052);

  // === 3.5 HIGH-CONTRAST PROCEDURAL PEDESTRIAN PATHWAY GRID (MONAS & SKYSCRAPER BASE) ===
  const pedestrianPathways = createPedestrianPathways(mats, pathwayGeometries);
  group.add(pedestrianPathways.group);

  // === 3. BOULEVARD SIDEWALK STREETLAMPS (INSTANCED AROUND MEDAN MERDEKA) ===
  const lampCoords: Array<[number, number]> = [];
  for (let c = -130; c <= 130; c += 18) {
    if (Math.abs(c) < 62) {
      lampCoords.push([c, 73.2], [c, -73.2]);
      lampCoords.push([73.2, c], [-73.2, c]);
    } else {
      lampCoords.push([c, 73.2], [c, 57.8], [c, -73.2], [c, -57.8]);
      lampCoords.push([73.2, c], [57.8, c], [-73.2, c], [-57.8, c]);
    }
  }
  for (let z = 82; z <= 180; z += 18) {
    lampCoords.push([-8.5, z], [8.5, z]);
  }

  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.15, 5.6, 7));
  poleGeo.translate(0, 2.8, 0);
  const bulbGeo = trackGeo(new THREE.SphereGeometry(0.34, 8, 8));
  bulbGeo.translate(0, 5.7, 0);

  const poleInst = new THREE.InstancedMesh(poleGeo, mats.steelDark, lampCoords.length);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, mats.streetlampGlow, lampCoords.length);

  const dummy = new THREE.Object3D();
  lampCoords.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 0, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    bulbInst.setMatrixAt(i, dummy.matrix);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  group.add(poleInst, bulbInst);

  // === 4. REAL POLYGON BOULEVARD TREES (ROYAL PALMS ALONG THAMRIN, MANGO & RAMBUTAN ALONG MERDEKA) ===
  const rand = createSeededRandom(884512);
  const fallbackTreeKit = foliageGeometries ? null : createTropicalTreeGeometryKit();
  if (fallbackTreeKit) {
    Object.values(fallbackTreeKit).forEach((g) => geoms.push(g));
  }
  const getTreeGeo = (key: keyof ReturnType<typeof createTropicalTreeGeometryKit>) =>
    foliageGeometries?.[key] ?? fallbackTreeKit![key];

  const tintColor = new THREE.Color();

  // 4A. Grand Royal Palms flanking Thamrin South Boulevard
  const thamrinPalms: Array<[number, number]> = [];
  for (let z = 82; z <= 146; z += 14) {
    thamrinPalms.push([-10.2, z], [10.2, z]);
  }
  const bPalmShaftMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#3e7738', roughness: 0.68, metalness: 0.04 })
  );
  const bCoconutMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#6b4f28', roughness: 0.74, metalness: 0.04 })
  );
  const bFrondsPerPalm = 9;
  const bPalmTrunkInst = new THREE.InstancedMesh(getTreeGeo('palmTrunk'), mats.palmBark, thamrinPalms.length);
  const bPalmShaftInst = new THREE.InstancedMesh(getTreeGeo('palmCrownShaft'), bPalmShaftMat, thamrinPalms.length);
  const bPalmNutInst = new THREE.InstancedMesh(getTreeGeo('palmCoconuts'), bCoconutMat, thamrinPalms.length);
  const bPalmFrondInst = new THREE.InstancedMesh(
    getTreeGeo('palmFrond'),
    mats.palmFrond,
    thamrinPalms.length * bFrondsPerPalm
  );
  bPalmTrunkInst.castShadow = true;
  bPalmFrondInst.castShadow = true;

  let bFrondIdx = 0;
  thamrinPalms.forEach(([px, pz], i) => {
    const s = 0.85 + rand() * 0.22;
    const baseRot = rand() * Math.PI * 2;
    dummy.position.set(px, 0.06, pz);
    dummy.rotation.set(0, baseRot, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    bPalmTrunkInst.setMatrixAt(i, dummy.matrix);
    bPalmShaftInst.setMatrixAt(i, dummy.matrix);
    bPalmNutInst.setMatrixAt(i, dummy.matrix);

    for (let f = 0; f < bFrondsPerPalm; f++) {
      const upper = f < 4;
      const tCount = upper ? 4 : 5;
      const tIdx = upper ? f : f - 4;
      const fAngle = baseRot + (tIdx / tCount) * Math.PI * 2 + (upper ? 0.35 : 0);
      const pitch = upper ? -0.34 : 0.1;
      dummy.position.set(px, 0.06 + (upper ? 8.85 : 8.58) * s, pz);
      dummy.rotation.set(pitch, fAngle, 0, 'YXZ');
      dummy.scale.setScalar(s * (upper ? 0.86 : 0.98));
      dummy.updateMatrix();
      bPalmFrondInst.setMatrixAt(bFrondIdx, dummy.matrix);
      tintColor.setHSL(0.30 + (rand() - 0.5) * 0.04, 0.42, 0.27 + rand() * 0.08);
      bPalmFrondInst.setColorAt(bFrondIdx, tintColor);
      bFrondIdx++;
    }
  });
  bPalmTrunkInst.instanceMatrix.needsUpdate = true;
  bPalmShaftInst.instanceMatrix.needsUpdate = true;
  bPalmNutInst.instanceMatrix.needsUpdate = true;
  bPalmFrondInst.instanceMatrix.needsUpdate = true;
  if (bPalmFrondInst.instanceColor) bPalmFrondInst.instanceColor.needsUpdate = true;
  bPalmTrunkInst.computeBoundingSphere();
  bPalmShaftInst.computeBoundingSphere();
  bPalmNutInst.computeBoundingSphere();
  bPalmFrondInst.computeBoundingSphere();
  group.add(bPalmTrunkInst, bPalmShaftInst, bPalmNutInst, bPalmFrondInst);

  // 4B. Alternating Real Mango & Rambutan Shade Trees lining Merdeka outer sidewalks
  const blvdMangoCoords: Array<[number, number]> = [];
  const blvdRambutanCoords: Array<[number, number]> = [];
  for (let c = -50; c <= 50; c += 14) {
    if (Math.abs(c) < 12) continue;
    const pts: Array<[number, number]> = [
      [c, 75.0],
      [c, -75.0],
      [75.0, c],
      [-75.0, c],
    ];
    pts.forEach((pt, idx) => {
      if ((Math.abs(Math.round(c)) + idx) % 2 === 0) blvdMangoCoords.push(pt);
      else blvdRambutanCoords.push(pt);
    });
  }

  const bMangoFruitMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e8a229', roughness: 0.44, metalness: 0.04 })
  );
  const bRambutanFruitMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#d92836', roughness: 0.56, metalness: 0.03 })
  );

  const bMangoTrunk = new THREE.InstancedMesh(getTreeGeo('mangoTrunk'), mats.woodBark, blvdMangoCoords.length);
  const bMangoLeaf = new THREE.InstancedMesh(getTreeGeo('mangoFoliage'), mats.treeFoliage, blvdMangoCoords.length);
  const bMangoFruit = new THREE.InstancedMesh(getTreeGeo('mangoFruit'), bMangoFruitMat, blvdMangoCoords.length);
  bMangoTrunk.castShadow = true;
  bMangoLeaf.castShadow = true;

  blvdMangoCoords.forEach(([tx, tz], i) => {
    const s = 0.78 + rand() * 0.24;
    dummy.position.set(tx, 0.06, tz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    bMangoTrunk.setMatrixAt(i, dummy.matrix);
    bMangoLeaf.setMatrixAt(i, dummy.matrix);
    bMangoFruit.setMatrixAt(i, dummy.matrix);
    tintColor.setHSL(0.32 + (rand() - 0.5) * 0.04, 0.38, 0.23 + rand() * 0.08);
    bMangoLeaf.setColorAt(i, tintColor);
  });
  bMangoTrunk.instanceMatrix.needsUpdate = true;
  bMangoLeaf.instanceMatrix.needsUpdate = true;
  bMangoFruit.instanceMatrix.needsUpdate = true;
  if (bMangoLeaf.instanceColor) bMangoLeaf.instanceColor.needsUpdate = true;
  bMangoTrunk.computeBoundingSphere();
  bMangoLeaf.computeBoundingSphere();
  bMangoFruit.computeBoundingSphere();
  group.add(bMangoTrunk, bMangoLeaf, bMangoFruit);

  const bRambTrunk = new THREE.InstancedMesh(getTreeGeo('rambutanTrunk'), mats.woodBark, blvdRambutanCoords.length);
  const bRambLeaf = new THREE.InstancedMesh(getTreeGeo('rambutanFoliage'), mats.treeFoliage, blvdRambutanCoords.length);
  const bRambFruit = new THREE.InstancedMesh(getTreeGeo('rambutanFruit'), bRambutanFruitMat, blvdRambutanCoords.length);
  bRambTrunk.castShadow = true;
  bRambLeaf.castShadow = true;

  blvdRambutanCoords.forEach(([tx, tz], i) => {
    const s = 0.78 + rand() * 0.24;
    dummy.position.set(tx, 0.06, tz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    bRambTrunk.setMatrixAt(i, dummy.matrix);
    bRambLeaf.setMatrixAt(i, dummy.matrix);
    bRambFruit.setMatrixAt(i, dummy.matrix);
    tintColor.setHSL(0.28 + (rand() - 0.5) * 0.04, 0.42, 0.26 + rand() * 0.08);
    bRambLeaf.setColorAt(i, tintColor);
  });
  bRambTrunk.instanceMatrix.needsUpdate = true;
  bRambLeaf.instanceMatrix.needsUpdate = true;
  bRambFruit.instanceMatrix.needsUpdate = true;
  if (bRambLeaf.instanceColor) bRambLeaf.instanceColor.needsUpdate = true;
  bRambTrunk.computeBoundingSphere();
  bRambLeaf.computeBoundingSphere();
  bRambFruit.computeBoundingSphere();
  group.add(bRambTrunk, bRambLeaf, bRambFruit);

  if (foliageWind) {
    applyFoliageWindToMaterial(bPalmShaftMat, foliageWind, 'palmTrunk');
    applyFoliageWindToMaterial(bCoconutMat, foliageWind, 'palmTrunk');
    applyFoliageWindToMaterial(bMangoFruitMat, foliageWind, 'treeCanopy');
    applyFoliageWindToMaterial(bRambutanFruitMat, foliageWind, 'treeCanopy');
  }

  // === 5. COASTAL BAY SKYLINE ISLANDS & OUTER URBAN DISTRICTS FRAMING THE REFLECTIVE WATER ===
  const coastalIslands: Array<{ cx: number; cz: number; w: number; d: number }> = [
    { cx: -245, cz: -235, w: 94, d: 86 },
    { cx: 245, cz: -235, w: 94, d: 86 },
    { cx: -245, cz: 235, w: 94, d: 86 },
    { cx: 245, cz: 235, w: 94, d: 86 },
    { cx: -255, cz: 0, w: 72, d: 108 },
    { cx: 255, cz: 0, w: 72, d: 108 },
    { cx: 0, cz: -255, w: 112, d: 72 },
  ];
  coastalIslands.forEach((isl) => {
    const quayGeo = trackGeo(new THREE.BoxGeometry(isl.w + 4, 1.35, isl.d + 4));
    const quay = new THREE.Mesh(quayGeo, mats.seawallGranite);
    quay.position.set(isl.cx, -0.69, isl.cz);
    quay.receiveShadow = true;
    group.add(quay);

    const topGeo = trackGeo(new THREE.PlaneGeometry(isl.w, isl.d));
    topGeo.rotateX(-Math.PI / 2);
    const top = new THREE.Mesh(topGeo, mats.concretePlaza);
    top.position.set(isl.cx, 0.0, isl.cz);
    top.receiveShadow = true;
    group.add(top);
  });

  const bgBlocks: Array<{ x: number; z: number; w: number; d: number; h: number }> = [];
  // Inner waterfront rim blocks along the central island edge (136..150) + outer coastal skyline islands
  for (const isl of coastalIslands) {
    const x0 = isl.cx - isl.w * 0.42;
    const x1 = isl.cx + isl.w * 0.42;
    const z0 = isl.cz - isl.d * 0.42;
    const z1 = isl.cz + isl.d * 0.42;
    for (let gx = x0; gx <= x1; gx += 24) {
      for (let gz = z0; gz <= z1; gz += 24) {
        if (rand() < 0.22) continue;
        const dist = Math.hypot(gx, gz);
        const maxH = Math.max(10, 42 - dist * 0.085);
        bgBlocks.push({
          x: gx + (rand() - 0.5) * 5.5,
          z: gz + (rand() - 0.5) * 5.5,
          w: 10 + rand() * 10,
          d: 10 + rand() * 10,
          h: 8 + rand() * maxH,
        });
      }
    }
  }

  const unitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  unitBox.translate(0, 0.5, 0);
  const bgInst = new THREE.InstancedMesh(unitBox, mats.distantBlock, bgBlocks.length);
  bgInst.receiveShadow = true;

  bgBlocks.forEach((b, i) => {
    dummy.position.set(b.x, 0, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    bgInst.setMatrixAt(i, dummy.matrix);

    const shade = 0.72 + rand() * 0.42;
    tintColor.setRGB(shade * 0.85, shade * 0.9, shade);
    bgInst.setColorAt(i, tintColor);
  });
  bgInst.instanceMatrix.needsUpdate = true;
  if (bgInst.instanceColor) bgInst.instanceColor.needsUpdate = true;
  bgInst.computeBoundingSphere();
  group.add(bgInst);

  // === 6. REALISTIC JAKARTA BOULEVARD TRAFFIC (CITY CARS, SUVs & TRANSJAKARTA BUSES) ===
  const traffic = createTrafficVehicles(vehicleGeometries);
  group.add(traffic.group);

  const update = (delta: number, nightFactor: number) => {
    traffic.update(delta, nightFactor);
  };

  return {
    group,
    update,
    dispose: () => {
      waterSurface.dispose();
      pedestrianPathways.dispose();
      traffic.dispose();
      localMats.forEach((m) => m.dispose());
      geoms.forEach((g) => g.dispose());
    },
  };
}
