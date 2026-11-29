import * as THREE from 'three';
import type { GlassStyleId, MaterialLibrary } from './materials';

function createChamferedRectShape(w: number, d: number, chamfer: number): THREE.Shape {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const c = Math.min(chamfer, hw * 0.45, hd * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + c, -hd);
  s.lineTo(hw - c, -hd);
  s.lineTo(hw, -hd + c);
  s.lineTo(hw, hd - c);
  s.lineTo(hw - c, hd);
  s.lineTo(-hw + c, hd);
  s.lineTo(-hw, hd - c);
  s.lineTo(-hw, -hd + c);
  s.closePath();
  return s;
}

function createLozengeShape(rx: number, rz: number, segments = 28): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    // Superellipse (squircle/lozenge) profile for sleek modern glass architecture
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const x = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72) * rx;
    const y = Math.sign(sa) * Math.pow(Math.abs(sa), 0.72) * rz;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function projectFacadeUVs(
  geometry: THREE.BufferGeometry,
  tileW: number,
  tileH: number,
  cylindrical = false,
  perimeter = 40
): void {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  if (!pos || !norm || !uv) return;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);

    if (Math.abs(ny) > 0.75) {
      // Roof / horizontal cap
      uv.setXY(i, px / tileW, pz / tileW);
    } else if (cylindrical) {
      const angle = Math.atan2(pz, px);
      const u = ((angle / (Math.PI * 2)) + 0.5) * (perimeter / tileW);
      uv.setXY(i, u, py / tileH);
    } else {
      // Tangent-aligned wall projection works cleanly on flat & 45-deg chamfered walls
      const hLen = Math.hypot(nx, nz) || 1;
      const tnx = nx / hLen;
      const tnz = nz / hLen;
      const u = (px * tnz - pz * tnx) / tileW;
      uv.setXY(i, u, py / tileH);
    }
  }
  uv.needsUpdate = true;
}

function buildExtrudedShaft(
  shape: THREE.Shape,
  height: number,
  bevelSize: number,
  tileW: number,
  tileH: number,
  cylindrical = false,
  perimeter = 40
): THREE.BufferGeometry {
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 20,
  });
  // Rotate so extrusion runs straight up along +Y starting at y = 0
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, bevelSize, 0);
  geom.computeVertexNormals();
  projectFacadeUVs(geom, tileW, tileH, cylindrical, perimeter);
  return geom;
}

function createTaperedSpireGeometry(baseRadius: number, height: number): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(baseRadius, 0),
    new THREE.Vector2(baseRadius * 0.92, height * 0.08),
    new THREE.Vector2(baseRadius * 0.56, height * 0.14),
    new THREE.Vector2(baseRadius * 0.42, height * 0.45),
    new THREE.Vector2(baseRadius * 0.24, height * 0.72),
    new THREE.Vector2(baseRadius * 0.12, height * 0.96),
    new THREE.Vector2(0.02, height),
  ];
  return new THREE.LatheGeometry(pts, 14);
}

function addContactShadow(
  group: THREE.Group,
  width: number,
  depth: number,
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[]
): void {
  const geo = new THREE.PlaneGeometry(width * 1.48, depth * 1.48);
  geo.rotateX(-Math.PI / 2);
  geoms.push(geo);
  const shadow = new THREE.Mesh(geo, mats.contactShadow);
  shadow.position.y = 0.035;
  shadow.renderOrder = 1;
  group.add(shadow);
}

function enableShadows(mesh: THREE.Mesh, cast = true, receive = true): THREE.Mesh {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/**
 * Archetype 1: Iconic Supertall Tapered Spire Landmark (10 distinct architectural parts)
 */
function createSupertallSpire(
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[],
  style: GlassStyleId,
  height: number,
  width: number
): THREE.Group {
  const group = new THREE.Group();
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };

  addContactShadow(group, width * 1.25, width * 1.25, mats, geoms);

  // 1. Stepped Travertine Stone Podium Plinth
  const plinthH = 4.2;
  const plinthGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width * 1.18, width * 1.18, 1.6), plinthH, 0.22, 10, 10)
  );
  group.add(enableShadows(new THREE.Mesh(plinthGeo, mats.stoneLight)));

  // 2. Recessed Double-Height Lobby Glazing
  const lobbyH = 5.4;
  const lobbyGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width * 0.94, width * 0.94, 1.4), lobbyH, 0.08, 12, 12)
  );
  const lobbyMesh = enableShadows(new THREE.Mesh(lobbyGeo, mats.lobbyGlass));
  lobbyMesh.position.y = plinthH;
  group.add(lobbyMesh);

  // 3. Lower Chamfered Curtain-Wall Glass Shaft
  const lowerY = plinthH + lobbyH;
  const lowerH = height * 0.56;
  const lowerGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width, width, width * 0.16), lowerH, 0.22, 15, 25)
  );
  const lowerMesh = enableShadows(new THREE.Mesh(lowerGeo, mats.glass[style]));
  lowerMesh.position.y = lowerY;
  group.add(lowerMesh);

  // 4. Mid-Tower Mechanical Louver & Sky-Garden Collar
  const collarY = lowerY + lowerH;
  const collarH = 3.2;
  const collarGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width * 0.92, width * 0.92, width * 0.14), collarH, 0.12, 12, 12)
  );
  const collarMesh = enableShadows(new THREE.Mesh(collarGeo, mats.louverMetal));
  collarMesh.position.y = collarY;
  group.add(collarMesh);

  // 5. Upper Setback Tapered Glass Shaft
  const upperY = collarY + collarH;
  const upperH = height * 0.34;
  const upperW = width * 0.78;
  const upperGeo = track(
    buildExtrudedShaft(createChamferedRectShape(upperW, upperW, upperW * 0.18), upperH, 0.2, 14, 24)
  );
  const upperMesh = enableShadows(new THREE.Mesh(upperGeo, mats.glass[style]));
  upperMesh.position.y = upperY;
  group.add(upperMesh);

  // 6. Sculpted Brushed-Aluminum Vertical Structural Fins (4 cardinal ribs)
  const finH = lowerH + collarH + upperH * 0.92;
  const finGeo = track(new THREE.BoxGeometry(0.65, finH, 1.35));
  const finPositions: Array<[number, number, number]> = [
    [0, width * 0.51, 0],
    [0, -width * 0.51, 0],
    [width * 0.51, 0, Math.PI / 2],
    [-width * 0.51, 0, Math.PI / 2],
  ];
  finPositions.forEach(([fx, fz, rot]) => {
    const fin = enableShadows(new THREE.Mesh(finGeo, mats.aluminum), true, false);
    fin.position.set(fx, lowerY + finH * 0.5, fz);
    fin.rotation.y = rot;
    group.add(fin);
  });

  // 7. Illuminated Architectural Crown Rim & Parapet
  const crownY = upperY + upperH;
  const crownH = 4.6;
  const crownGeo = track(
    buildExtrudedShaft(createChamferedRectShape(upperW * 0.84, upperW * 0.84, upperW * 0.16), crownH, 0.18, 12, 14)
  );
  const crownMesh = enableShadows(new THREE.Mesh(crownGeo, mats.steelDark));
  crownMesh.position.y = crownY;
  group.add(crownMesh);

  const glowBandGeo = track(new THREE.BoxGeometry(upperW * 0.88, 0.55, upperW * 0.88));
  const glowBand = new THREE.Mesh(glowBandGeo, mats.crownAccent);
  glowBand.position.y = crownY + crownH - 0.5;
  group.add(glowBand);

  // 8. Tapered Lathe-Turned Stainless Spire Mast
  const spireH = height * 0.28;
  const spireGeo = track(createTaperedSpireGeometry(1.45, spireH));
  const spireMesh = enableShadows(new THREE.Mesh(spireGeo, mats.aluminum), true, false);
  spireMesh.position.y = crownY + crownH;
  group.add(spireMesh);

  // 9. Aviation Obstruction Beacon at Spire Tip
  const beaconGeo = track(new THREE.SphereGeometry(0.45, 10, 10));
  const beacon = new THREE.Mesh(beaconGeo, mats.beaconRed);
  beacon.position.y = crownY + crownH + spireH + 0.15;
  group.add(beacon);

  return group;
}

/**
 * Archetype 2: Art-Deco Stepped Setback Glass & Bronze Tower (9 parts)
 */
function createSteppedDecoTower(
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[],
  style: GlassStyleId,
  height: number,
  width: number,
  depth: number
): THREE.Group {
  const group = new THREE.Group();
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };

  addContactShadow(group, width * 1.25, depth * 1.25, mats, geoms);

  // 1. Dark Granite Podium & Entrance Canopy
  const podiumH = 5.0;
  const podiumGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width * 1.08, depth * 1.08, 1.0), podiumH, 0.18, 10, 10)
  );
  group.add(enableShadows(new THREE.Mesh(podiumGeo, mats.stoneDark)));

  const canopyGeo = track(new THREE.BoxGeometry(width * 0.65, 0.55, 3.2));
  const canopy = enableShadows(new THREE.Mesh(canopyGeo, mats.bronze));
  canopy.position.set(0, 3.6, depth * 0.56);
  group.add(canopy);

  // 2. Three Stepped Architectural Tiers
  const tiers = [
    { w: width, d: depth, h: height * 0.44, y: podiumH },
    { w: width * 0.8, d: depth * 0.82, h: height * 0.31, y: podiumH + height * 0.44 },
    { w: width * 0.58, d: depth * 0.62, h: height * 0.25, y: podiumH + height * 0.75 },
  ];

  tiers.forEach((tier, idx) => {
    const shaftGeo = track(
      buildExtrudedShaft(createChamferedRectShape(tier.w, tier.d, 0.9), tier.h, 0.18, 14, 24)
    );
    const shaft = enableShadows(new THREE.Mesh(shaftGeo, mats.glass[style]));
    shaft.position.y = tier.y;
    group.add(shaft);

    // Bronze terrace cornice trim framing each setback step
    const trimGeo = track(new THREE.BoxGeometry(tier.w + 0.55, 0.65, tier.d + 0.55));
    const trim = enableShadows(new THREE.Mesh(trimGeo, mats.bronze), false, true);
    trim.position.y = tier.y + tier.h;
    group.add(trim);

    // Corner vertical bronze piers on the lower two tiers
    if (idx < 2) {
      const pierGeo = track(new THREE.BoxGeometry(0.95, tier.h, 0.95));
      const offsets: Array<[number, number]> = [
        [-tier.w * 0.49, -tier.d * 0.49],
        [tier.w * 0.49, -tier.d * 0.49],
        [-tier.w * 0.49, tier.d * 0.49],
        [tier.w * 0.49, tier.d * 0.49],
      ];
      offsets.forEach(([px, pz]) => {
        const pier = enableShadows(new THREE.Mesh(pierGeo, mats.bronze), true, false);
        pier.position.set(px, tier.y + tier.h * 0.5, pz);
        group.add(pier);
      });
    }
  });

  // 3. Crown Lantern Pavilion & Twin Fin Spire
  const topY = podiumH + height;
  const crownW = width * 0.42;
  const crownD = depth * 0.44;
  const lanternGeo = track(new THREE.BoxGeometry(crownW, 4.2, crownD));
  const lantern = enableShadows(new THREE.Mesh(lanternGeo, mats.lobbyGlass));
  lantern.position.y = topY + 2.1;
  group.add(lantern);

  const roofCapGeo = track(new THREE.ConeGeometry(Math.max(crownW, crownD) * 0.65, 5.2, 4));
  roofCapGeo.rotateY(Math.PI / 4);
  const roofCap = enableShadows(new THREE.Mesh(roofCapGeo, mats.bronze));
  roofCap.position.y = topY + 4.2 + 2.6;
  group.add(roofCap);

  const mastGeo = track(createTaperedSpireGeometry(0.55, 11.5));
  const mast = enableShadows(new THREE.Mesh(mastGeo, mats.aluminum), false, false);
  mast.position.y = topY + 8.6;
  group.add(mast);

  const beaconGeo = track(new THREE.SphereGeometry(0.35, 8, 8));
  const beacon = new THREE.Mesh(beaconGeo, mats.beaconRed);
  beacon.position.y = topY + 20.2;
  group.add(beacon);

  return group;
}

/**
 * Archetype 3: Sculpted Elliptical / Lozenge Glass Tower with Structural Bands (8 parts)
 */
function createSculptedLozengeTower(
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[],
  style: GlassStyleId,
  height: number,
  rx: number,
  rz: number
): THREE.Group {
  const group = new THREE.Group();
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };

  addContactShadow(group, rx * 2.5, rz * 2.5, mats, geoms);
  const perimeter = Math.PI * (3 * (rx + rz) - Math.sqrt((3 * rx + rz) * (rx + 3 * rz)));

  // 1. Stone Circular/Lozenge Base Plinth
  const plinthH = 3.8;
  const plinthGeo = track(
    buildExtrudedShaft(createLozengeShape(rx * 1.12, rz * 1.12), plinthH, 0.2, 12, 12, true, perimeter)
  );
  group.add(enableShadows(new THREE.Mesh(plinthGeo, mats.stoneLight)));

  // 2. Luminous Recessed Atrium Lobby
  const lobbyH = 4.6;
  const lobbyGeo = track(
    buildExtrudedShaft(createLozengeShape(rx * 0.9, rz * 0.9), lobbyH, 0.1, 12, 12, true, perimeter)
  );
  const lobby = enableShadows(new THREE.Mesh(lobbyGeo, mats.lobbyGlass));
  lobby.position.y = plinthH;
  group.add(lobby);

  // 3. Sculpted Curved Glass Tower Shaft
  const shaftY = plinthH + lobbyH;
  const shaftGeo = track(
    buildExtrudedShaft(createLozengeShape(rx, rz), height, 0.25, 14, 24, true, perimeter)
  );
  const shaft = enableShadows(new THREE.Mesh(shaftGeo, mats.glass[style]));
  shaft.position.y = shaftY;
  group.add(shaft);

  // 4. Exterior Horizontal Brushed-Aluminum Belt Rings (3 structural sky-bands)
  const bandGeo = track(
    buildExtrudedShaft(createLozengeShape(rx * 1.03, rz * 1.03), 0.72, 0.08, 12, 12, true, perimeter)
  );
  [0.28, 0.62, 0.96].forEach((ratio) => {
    const band = enableShadows(new THREE.Mesh(bandGeo, mats.aluminum), false, true);
    band.position.y = shaftY + height * ratio;
    group.add(band);
  });

  // 5. Illuminated Crown Halo Ring
  const topY = shaftY + height;
  const crownRingGeo = track(
    buildExtrudedShaft(createLozengeShape(rx * 0.96, rz * 0.96), 2.4, 0.14, 12, 12, true, perimeter)
  );
  const crownRing = enableShadows(new THREE.Mesh(crownRingGeo, mats.steelDark));
  crownRing.position.y = topY;
  group.add(crownRing);

  const accentGeo = track(
    buildExtrudedShaft(createLozengeShape(rx * 0.99, rz * 0.99), 0.42, 0.05, 10, 10, true, perimeter)
  );
  const accent = new THREE.Mesh(accentGeo, mats.crownAccent);
  accent.position.y = topY + 2.35;
  group.add(accent);

  // 6. Recessed Mechanical Penthouse & Twin Masts
  const mechGeo = track(
    buildExtrudedShaft(createLozengeShape(rx * 0.56, rz * 0.56), 3.6, 0.1, 10, 10, true, perimeter * 0.5)
  );
  const mech = enableShadows(new THREE.Mesh(mechGeo, mats.louverMetal));
  mech.position.y = topY + 2.4;
  group.add(mech);

  const antennaGeo = track(new THREE.CylinderGeometry(0.08, 0.22, 10.5, 8));
  [-rx * 0.22, rx * 0.22].forEach((ax) => {
    const ant = new THREE.Mesh(antennaGeo, mats.aluminum);
    ant.position.set(ax, topY + 2.4 + 3.6 + 5.1, 0);
    group.add(ant);
  });

  return group;
}

/**
 * Archetype 4: Twin-Tower Skybridge Corporate Complex (11 parts)
 */
function createSkybridgeComplex(
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[],
  style: GlassStyleId,
  heightA: number,
  heightB: number,
  towerW: number
): THREE.Group {
  const group = new THREE.Group();
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };

  const gap = towerW * 0.65;
  const totalW = towerW * 2 + gap;
  addContactShadow(group, totalW * 1.18, towerW * 1.45, mats, geoms);

  // 1. Shared Urban Granite Podium
  const podiumH = 4.6;
  const podiumGeo = track(
    buildExtrudedShaft(createChamferedRectShape(totalW + 2.4, towerW * 1.18, 1.4), podiumH, 0.2, 12, 12)
  );
  group.add(enableShadows(new THREE.Mesh(podiumGeo, mats.stoneDark)));

  // 2. East & West Glass Towers
  const offsetX = (towerW + gap) * 0.5;
  const specs = [
    { x: -offsetX, h: heightA },
    { x: offsetX, h: heightB },
  ];

  specs.forEach(({ x, h }) => {
    const shaftGeo = track(
      buildExtrudedShaft(createChamferedRectShape(towerW, towerW * 0.95, 1.1), h, 0.18, 14, 24)
    );
    const shaft = enableShadows(new THREE.Mesh(shaftGeo, mats.glass[style]));
    shaft.position.set(x, podiumH, 0);
    group.add(shaft);

    // Crown dark steel cornice + vertical architectural fin
    const capGeo = track(new THREE.BoxGeometry(towerW + 0.4, 2.2, towerW * 0.95 + 0.4));
    const cap = enableShadows(new THREE.Mesh(capGeo, mats.steelDark));
    cap.position.set(x, podiumH + h + 1.1, 0);
    group.add(cap);

    const hvacGeo = track(new THREE.BoxGeometry(towerW * 0.55, 2.6, towerW * 0.52));
    const hvac = enableShadows(new THREE.Mesh(hvacGeo, mats.louverMetal));
    hvac.position.set(x, podiumH + h + 3.4, 0);
    group.add(hvac);
  });

  // 3. Elevated Glazed Skybridge Connecting Both Towers
  const bridgeY = podiumH + Math.min(heightA, heightB) * 0.66;
  const bridgeSpan = gap + 1.4;
  const bridgeGlassGeo = track(new THREE.BoxGeometry(bridgeSpan, 4.2, towerW * 0.52));
  const bridgeGlass = enableShadows(new THREE.Mesh(bridgeGlassGeo, mats.lobbyGlass));
  bridgeGlass.position.set(0, bridgeY, 0);
  group.add(bridgeGlass);

  // Structural upper & lower steel trusses on the skybridge
  const trussGeo = track(new THREE.BoxGeometry(bridgeSpan + 0.4, 0.72, towerW * 0.58));
  const lowerTruss = enableShadows(new THREE.Mesh(trussGeo, mats.aluminum));
  lowerTruss.position.set(0, bridgeY - 2.3, 0);
  const upperTruss = enableShadows(new THREE.Mesh(trussGeo, mats.aluminum));
  upperTruss.position.set(0, bridgeY + 2.3, 0);
  group.add(lowerTruss, upperTruss);

  // 4. Spire Beacon on the Taller Tower
  const tallerX = heightA >= heightB ? -offsetX : offsetX;
  const tallerTop = podiumH + Math.max(heightA, heightB) + 4.7;
  const mastGeo = track(createTaperedSpireGeometry(0.5, 10));
  const mast = new THREE.Mesh(mastGeo, mats.aluminum);
  mast.position.set(tallerX, tallerTop, 0);
  group.add(mast);

  const beaconGeo = track(new THREE.SphereGeometry(0.32, 8, 8));
  const beacon = new THREE.Mesh(beaconGeo, mats.beaconRed);
  beacon.position.set(tallerX, tallerTop + 10.1, 0);
  group.add(beacon);

  return group;
}

/**
 * Archetype 5: Contemporary Offset Crown / Cantilevered Tower (7 parts)
 */
function createModernCrownTower(
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[],
  style: GlassStyleId,
  height: number,
  width: number,
  depth: number,
  trimMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };

  addContactShadow(group, width * 1.24, depth * 1.24, mats, geoms);

  // 1. Stone Base Podium
  const podiumH = 3.6;
  const podiumGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width * 1.06, depth * 1.06, 0.8), podiumH, 0.14, 12, 12)
  );
  group.add(enableShadows(new THREE.Mesh(podiumGeo, mats.stoneLight)));

  // 2. Main Glass Curtain-Wall Shaft
  const mainH = height * 0.74;
  const shaftGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width, depth, 0.85), mainH, 0.16, 14, 24)
  );
  const shaft = enableShadows(new THREE.Mesh(shaftGeo, mats.glass[style]));
  shaft.position.y = podiumH;
  group.add(shaft);

  // 3. Mechanical Louver Mid-Crown Collar
  const collarY = podiumH + mainH;
  const collarH = 2.2;
  const collarGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width * 0.94, depth * 0.94, 0.7), collarH, 0.1, 10, 10)
  );
  const collar = enableShadows(new THREE.Mesh(collarGeo, mats.louverMetal));
  collar.position.y = collarY;
  group.add(collar);

  // 4. Offset Upper Setback Volume
  const upperY = collarY + collarH;
  const upperH = height * 0.26;
  const upperW = width * 0.74;
  const upperD = depth * 0.78;
  const upperGeo = track(
    buildExtrudedShaft(createChamferedRectShape(upperW, upperD, 0.65), upperH, 0.14, 14, 22)
  );
  const upper = enableShadows(new THREE.Mesh(upperGeo, mats.glass[style]));
  upper.position.set(width * 0.1, upperY, -depth * 0.06);
  group.add(upper);

  // 5. Architectural Overhanging Roof Shade Crown (Brise-soleil Frame)
  const roofY = upperY + upperH;
  const crownGeo = track(new THREE.BoxGeometry(upperW + 1.6, 0.7, upperD + 1.6));
  const crown = enableShadows(new THREE.Mesh(crownGeo, trimMat));
  crown.position.set(width * 0.1, roofY + 0.9, -depth * 0.06);
  group.add(crown);

  // 6. Recessed Rooftop Cooling Enclosure + Dual Comms Masts
  const mechGeo = track(new THREE.BoxGeometry(upperW * 0.56, 2.2, upperD * 0.52));
  const mech = enableShadows(new THREE.Mesh(mechGeo, mats.steelDark));
  mech.position.set(width * 0.1, roofY + 2.2, -depth * 0.06);
  group.add(mech);

  const antGeo = track(new THREE.CylinderGeometry(0.06, 0.14, 6.5, 6));
  const ant = new THREE.Mesh(antGeo, mats.aluminum);
  ant.position.set(width * 0.1 + upperW * 0.2, roofY + 6.3, -depth * 0.06);
  group.add(ant);

  return group;
}

/**
 * Archetype 6: Mid-Rise Commercial & Civic Podium Block (16m - 36m, 6 parts)
 */
function createMidRiseCommercialBlock(
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[],
  style: GlassStyleId,
  height: number,
  width: number,
  depth: number,
  stoneMat: THREE.Material,
  trimMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };

  addContactShadow(group, width * 1.18, depth * 1.18, mats, geoms);

  // 1. Stone Ground-Floor Retail Arcade Plinth
  const plinthH = 3.2;
  const plinthGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width * 1.04, depth * 1.04, 0.55), plinthH, 0.12, 10, 10)
  );
  group.add(enableShadows(new THREE.Mesh(plinthGeo, stoneMat)));

  // 2. Main Mid-Rise Curtain-Wall Body
  const bodyGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width, depth, 0.5), height, 0.12, 12, 18)
  );
  const body = enableShadows(new THREE.Mesh(bodyGeo, mats.glass[style]));
  body.position.y = plinthH;
  group.add(body);

  // 3. Horizontal Architectural Stone Spandrel Ribbon Bands
  const bandGeo = track(new THREE.BoxGeometry(width + 0.36, 0.65, depth + 0.36));
  const bandCount = height > 26 ? 2 : 1;
  for (let b = 1; b <= bandCount; b++) {
    const band = enableShadows(new THREE.Mesh(bandGeo, stoneMat), false, true);
    band.position.y = plinthH + (height * b) / (bandCount + 1);
    group.add(band);
  }

  // 4. Overhanging Brise-Soleil Roof Cornice Parapet
  const topY = plinthH + height;
  const corniceGeo = track(new THREE.BoxGeometry(width + 0.85, 0.72, depth + 0.85));
  const cornice = enableShadows(new THREE.Mesh(corniceGeo, trimMat));
  cornice.position.y = topY + 0.36;
  group.add(cornice);

  // 5. Recessed Rooftop Mechanical & Cooling Penthouse
  const mechGeo = track(new THREE.BoxGeometry(width * 0.54, 2.0, depth * 0.48));
  const mech = enableShadows(new THREE.Mesh(mechGeo, mats.louverMetal));
  mech.position.set(-width * 0.08, topY + 1.5, depth * 0.06);
  group.add(mech);

  return group;
}

/**
 * Archetype 7: Mid-Rise Stepped Terraced Office / Boutique Hotel (22m - 46m, 7 parts)
 */
function createMidRiseSteppedOffice(
  mats: MaterialLibrary,
  geoms: THREE.BufferGeometry[],
  style: GlassStyleId,
  height: number,
  width: number,
  depth: number,
  trimMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };

  addContactShadow(group, width * 1.2, depth * 1.2, mats, geoms);

  // 1. Dark Granite Lobby Base
  const baseH = 3.8;
  const baseGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width * 1.05, depth * 1.05, 0.6), baseH, 0.14, 10, 10)
  );
  group.add(enableShadows(new THREE.Mesh(baseGeo, mats.stoneDark)));

  // 2. Lower Wide Mid-Rise Massing (62% of shaft)
  const lowH = height * 0.62;
  const lowGeo = track(
    buildExtrudedShaft(createChamferedRectShape(width, depth, 0.6), lowH, 0.14, 12, 20)
  );
  const lowMesh = enableShadows(new THREE.Mesh(lowGeo, mats.glass[style]));
  lowMesh.position.y = baseH;
  group.add(lowMesh);

  // 3. Terrace Cornice Trim
  const midY = baseH + lowH;
  const midTrimGeo = track(new THREE.BoxGeometry(width + 0.45, 0.55, depth + 0.45));
  const midTrim = enableShadows(new THREE.Mesh(midTrimGeo, trimMat), false, true);
  midTrim.position.y = midY;
  group.add(midTrim);

  // 4. Upper Stepped Setback Volume (38% of shaft)
  const upH = height * 0.38;
  const upW = width * 0.72;
  const upD = depth * 0.74;
  const upGeo = track(
    buildExtrudedShaft(createChamferedRectShape(upW, upD, 0.5), upH, 0.12, 12, 18)
  );
  const upMesh = enableShadows(new THREE.Mesh(upGeo, mats.glass[style]));
  upMesh.position.set(-width * 0.08, midY, depth * 0.05);
  group.add(upMesh);

  // 5. Vertical Corner Facade Pilasters on Lower Tier
  const pilGeo = track(new THREE.BoxGeometry(0.68, lowH, 0.68));
  const corners: Array<[number, number]> = [
    [-width * 0.49, -depth * 0.49],
    [width * 0.49, -depth * 0.49],
    [-width * 0.49, depth * 0.49],
    [width * 0.49, depth * 0.49],
  ];
  corners.forEach(([px, pz]) => {
    const pil = enableShadows(new THREE.Mesh(pilGeo, trimMat), true, false);
    pil.position.set(px, baseH + lowH * 0.5, pz);
    group.add(pil);
  });

  // 6. Roof Crown Cap & Mechanical Enclosure
  const topY = midY + upH;
  const capGeo = track(new THREE.BoxGeometry(upW + 0.5, 0.85, upD + 0.5));
  const cap = enableShadows(new THREE.Mesh(capGeo, mats.steelDark));
  cap.position.set(-width * 0.08, topY + 0.42, depth * 0.05);
  group.add(cap);

  const hvacGeo = track(new THREE.BoxGeometry(upW * 0.52, 1.8, upD * 0.5));
  const hvac = enableShadows(new THREE.Mesh(hvacGeo, mats.louverMetal));
  hvac.position.set(-width * 0.08, topY + 1.65, depth * 0.05);
  group.add(hvac);

  return group;
}

export interface SkylineDistrictBundle {
  group: THREE.Group;
  dispose: () => void;
}

export function createSkyscraperDistrict(
  mats: MaterialLibrary,
  preloadedGroup?: THREE.Group
): SkylineDistrictBundle {
  if (preloadedGroup) {
    return {
      group: preloadedGroup,
      dispose: () => {},
    };
  }

  const group = new THREE.Group();
  group.name = 'SkyscraperDistrict';
  const geoms: THREE.BufferGeometry[] = [];

  // Road & park corridor exclusion guard so NO building can ever sit on a road, sidewalk curb,
  // or inside Taman Medan Merdeka.
  // Ring roads occupy X in [-72, -59] & [59, 72] and Z in [-72, -59] & [59, 72];
  // Thamrin South occupies X in [-7, +7] for Z >= 59;
  // Sidewalks extend ~4.6m from each curb edge (buffer to +/-77.0 outer, +/-54.0 inner, +/-12.0 Thamrin).
  const isClearOfRoadsAndPark = (x: number, z: number, halfW: number, halfD: number): boolean => {
    const minX = x - halfW;
    const maxX = x + halfW;
    const minZ = z - halfD;
    const maxZ = z + halfD;

    // Stay cleanly inside the central island seawall (+/-150)
    if (minX < -150 || maxX > 150 || minZ < -150 || maxZ > 150) return false;
    // Stay strictly outside Taman Medan Merdeka park ([-58.5, +58.5])
    if (maxX > -59.0 && minX < 59.0 && maxZ > -59.0 && minZ < 59.0) return false;
    // West & East ring boulevards + sidewalks (X in [-76.8, -58.5] and [58.5, 76.8])
    if (maxX > -76.8 && minX < -58.5) return false;
    if (maxX > 58.5 && minX < 76.8) return false;
    // North & South ring boulevards + sidewalks (Z in [-76.8, -58.5] and [58.5, 76.8])
    if (maxZ > -76.8 && minZ < -58.5) return false;
    if (maxZ > 58.5 && minZ < 76.8) return false;
    // Grand Thamrin South ceremonial boulevard + sidewalks (X in [-11.8, +11.8] for Z > 58.5)
    if (maxZ > 58.5 && maxX > -11.8 && minX < 11.8) return false;

    return true;
  };

  interface PlacedFootprint {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }
  const placedFootprints: PlacedFootprint[] = [];

  const overlapsExisting = (x: number, z: number, halfW: number, halfD: number): boolean => {
    const pad = 1.4;
    const minX = x - halfW - pad;
    const maxX = x + halfW + pad;
    const minZ = z - halfD - pad;
    const maxZ = z + halfD + pad;
    for (let i = 0; i < placedFootprints.length; i++) {
      const p = placedFootprints[i];
      if (maxX > p.minX && minX < p.maxX && maxZ > p.minZ && minZ < p.maxZ) {
        return true;
      }
    }
    return false;
  };

  interface BuildingPlacement {
    build: () => THREE.Group;
    x: number;
    z: number;
    halfW: number;
    halfD: number;
    rotY?: number;
  }

  // Curated dense Jakarta Thamrin / Medan Merdeka skyline across ALL 9 road-free urban blocks:
  // Hero supertall & high-rise towers layered seamlessly with dense mid-level height buildings (16m-48m).
  const placements: BuildingPlacement[] = [
    // =========================================================================
    // BLOCK 1: NORTH-CENTER (MEDAN MERDEKA UTARA: X in [-56, +56], Z in [-148, -78])
    // =========================================================================
    {
      build: () => createSupertallSpire(mats, geoms, 'sapphire', 106, 17.5),
      x: -24,
      z: -95,
      halfW: 10.6,
      halfD: 10.6,
    },
    {
      build: () => createSkybridgeComplex(mats, geoms, 'obsidian', 86, 72, 11.5),
      x: 24,
      z: -96,
      halfW: 16.5,
      halfD: 7.5,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'champagne', 68, 13.8, 12.8, mats.bronze),
      x: 0,
      z: -120,
      halfW: 7.8,
      halfD: 7.4,
    },
    {
      build: () => createSteppedDecoTower(mats, geoms, 'emerald', 74, 14.5, 13.5),
      x: -44,
      z: -118,
      halfW: 8.2,
      halfD: 7.8,
    },
    {
      build: () => createSculptedLozengeTower(mats, geoms, 'sapphire', 72, 8.2, 6.4),
      x: 44,
      z: -122,
      halfW: 9.2,
      halfD: 7.4,
    },
    // Mid-level buildings crowding Block 1
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'champagne', 38, 12.5, 11.0, mats.bronze),
      x: -46,
      z: -94,
      halfW: 6.8,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'obsidian', 28, 11.5, 10.5, mats.stoneLight, mats.steelDark),
      x: -22,
      z: -122,
      halfW: 6.4,
      halfD: 5.8,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'emerald', 34, 12.0, 10.8, mats.aluminum),
      x: 22,
      z: -122,
      halfW: 6.6,
      halfD: 6.0,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'sapphire', 24, 11.0, 10.0, mats.stoneDark, mats.bronze),
      x: 0,
      z: -92,
      halfW: 6.0,
      halfD: 5.6,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'champagne', 26, 12.0, 10.5, mats.stoneLight, mats.aluminum),
      x: -42,
      z: -140,
      halfW: 6.6,
      halfD: 5.8,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'sapphire', 42, 13.0, 11.0, mats.aluminum),
      x: -16,
      z: -141,
      halfW: 7.2,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'obsidian', 30, 12.5, 10.5, mats.stoneDark, mats.steelDark),
      x: 16,
      z: -141,
      halfW: 6.8,
      halfD: 5.8,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'emerald', 22, 11.0, 10.0, mats.stoneLight, mats.bronze),
      x: 44,
      z: -141,
      halfW: 6.2,
      halfD: 5.6,
    },

    // =========================================================================
    // BLOCK 2: NORTH-WEST CORNER (X in [-148, -78], Z in [-148, -78])
    // =========================================================================
    {
      build: () => createSteppedDecoTower(mats, geoms, 'champagne', 78, 15.0, 14.0),
      x: -91,
      z: -91,
      halfW: 8.6,
      halfD: 8.2,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'sapphire', 62, 13.5, 12.5, mats.aluminum),
      x: -119,
      z: -92,
      halfW: 7.6,
      halfD: 7.0,
    },
    {
      build: () => createSculptedLozengeTower(mats, geoms, 'obsidian', 66, 8.2, 6.4),
      x: -118,
      z: -120,
      halfW: 9.2,
      halfD: 7.4,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'emerald', 40, 13.0, 11.5, mats.bronze),
      x: -90,
      z: -118,
      halfW: 7.2,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'champagne', 26, 12.0, 10.5, mats.stoneLight, mats.steelDark),
      x: -140,
      z: -92,
      halfW: 6.6,
      halfD: 5.8,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'sapphire', 30, 12.0, 11.0, mats.stoneDark, mats.aluminum),
      x: -140,
      z: -120,
      halfW: 6.6,
      halfD: 6.0,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'obsidian', 34, 12.5, 11.0, mats.aluminum),
      x: -91,
      z: -140,
      halfW: 6.8,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'emerald', 22, 12.0, 10.5, mats.stoneLight, mats.bronze),
      x: -120,
      z: -141,
      halfW: 6.6,
      halfD: 5.8,
    },

    // =========================================================================
    // BLOCK 3: NORTH-EAST CORNER (X in [78, 148], Z in [-148, -78])
    // =========================================================================
    {
      build: () => createSculptedLozengeTower(mats, geoms, 'emerald', 74, 8.6, 6.6),
      x: 91,
      z: -91,
      halfW: 9.6,
      halfD: 7.6,
    },
    {
      build: () => createSteppedDecoTower(mats, geoms, 'obsidian', 68, 14.2, 13.2),
      x: 119,
      z: -92,
      halfW: 8.2,
      halfD: 7.6,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'champagne', 60, 13.5, 12.5, mats.bronze),
      x: 119,
      z: -120,
      halfW: 7.6,
      halfD: 7.0,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'sapphire', 38, 13.0, 11.5, mats.aluminum),
      x: 91,
      z: -119,
      halfW: 7.2,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'emerald', 28, 12.0, 10.5, mats.stoneLight, mats.steelDark),
      x: 141,
      z: -92,
      halfW: 6.6,
      halfD: 5.8,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'champagne', 24, 12.0, 11.0, mats.stoneDark, mats.bronze),
      x: 141,
      z: -120,
      halfW: 6.6,
      halfD: 6.0,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'obsidian', 32, 12.5, 11.0, mats.bronze),
      x: 91,
      z: -140,
      halfW: 6.8,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'sapphire', 24, 12.0, 10.5, mats.stoneLight, mats.aluminum),
      x: 120,
      z: -141,
      halfW: 6.6,
      halfD: 5.8,
    },

    // =========================================================================
    // BLOCK 4: WEST-CENTER (MEDAN MERDEKA BARAT: X in [-148, -78], Z in [-56, +56])
    // =========================================================================
    {
      build: () => createSupertallSpire(mats, geoms, 'champagne', 94, 16.0),
      x: -91,
      z: -42,
      halfW: 9.8,
      halfD: 9.8,
    },
    {
      build: () => createSculptedLozengeTower(mats, geoms, 'sapphire', 76, 8.4, 6.4),
      x: -91,
      z: -14,
      halfW: 9.4,
      halfD: 7.4,
    },
    {
      build: () => createSteppedDecoTower(mats, geoms, 'emerald', 72, 14.5, 13.5),
      x: -91,
      z: 42,
      halfW: 8.2,
      halfD: 7.8,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'obsidian', 64, 13.8, 12.8, mats.aluminum),
      x: -119,
      z: -16,
      halfW: 7.8,
      halfD: 7.2,
      rotY: Math.PI / 2,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'sapphire', 58, 13.5, 12.5, mats.bronze),
      x: -119,
      z: 18,
      halfW: 7.6,
      halfD: 7.0,
    },
    // Mid-level buildings crowding Block 4
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'champagne', 38, 12.5, 11.5, mats.bronze),
      x: -91,
      z: 16,
      halfW: 6.8,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'obsidian', 32, 12.5, 11.0, mats.stoneDark, mats.aluminum),
      x: -119,
      z: -44,
      halfW: 6.8,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'emerald', 36, 12.5, 11.0, mats.aluminum),
      x: -119,
      z: 44,
      halfW: 6.8,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'sapphire', 28, 11.5, 11.5, mats.stoneLight, mats.steelDark),
      x: -141,
      z: -42,
      halfW: 6.4,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'champagne', 44, 12.0, 12.0, mats.bronze),
      x: -141,
      z: -14,
      halfW: 6.6,
      halfD: 6.6,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'obsidian', 24, 11.5, 11.5, mats.stoneDark, mats.bronze),
      x: -141,
      z: 16,
      halfW: 6.4,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'emerald', 30, 11.5, 11.5, mats.stoneLight, mats.aluminum),
      x: -141,
      z: 44,
      halfW: 6.4,
      halfD: 6.4,
    },

    // =========================================================================
    // BLOCK 5: EAST-CENTER (MEDAN MERDEKA TIMUR: X in [78, 148], Z in [-56, +56])
    // =========================================================================
    {
      build: () => createSteppedDecoTower(mats, geoms, 'sapphire', 84, 15.0, 14.0),
      x: 91,
      z: -42,
      halfW: 8.6,
      halfD: 8.0,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'champagne', 68, 14.0, 13.0, mats.bronze),
      x: 91,
      z: -14,
      halfW: 7.8,
      halfD: 7.4,
      rotY: -Math.PI / 2,
    },
    {
      build: () => createSculptedLozengeTower(mats, geoms, 'obsidian', 62, 8.0, 6.2),
      x: 91,
      z: 42,
      halfW: 9.0,
      halfD: 7.2,
    },
    {
      build: () => createSupertallSpire(mats, geoms, 'emerald', 88, 15.0),
      x: 119,
      z: -14,
      halfW: 9.2,
      halfD: 9.2,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'sapphire', 58, 13.5, 12.5, mats.aluminum),
      x: 119,
      z: 18,
      halfW: 7.6,
      halfD: 7.0,
    },
    // Mid-level buildings crowding Block 5
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'emerald', 36, 12.5, 11.5, mats.aluminum),
      x: 91,
      z: 16,
      halfW: 6.8,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'champagne', 42, 12.5, 11.5, mats.bronze),
      x: 119,
      z: -44,
      halfW: 6.8,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'obsidian', 28, 12.5, 11.0, mats.stoneDark, mats.steelDark),
      x: 119,
      z: 44,
      halfW: 6.8,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'sapphire', 30, 11.5, 11.5, mats.stoneLight, mats.aluminum),
      x: 141,
      z: -42,
      halfW: 6.4,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'champagne', 26, 11.5, 11.5, mats.stoneDark, mats.bronze),
      x: 141,
      z: -14,
      halfW: 6.4,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'obsidian', 40, 12.0, 11.5, mats.aluminum),
      x: 141,
      z: 16,
      halfW: 6.6,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'emerald', 24, 11.5, 11.5, mats.stoneLight, mats.steelDark),
      x: 141,
      z: 44,
      halfW: 6.4,
      halfD: 6.4,
    },

    // =========================================================================
    // BLOCK 6: SOUTH-WEST INNER (X in [-56, -13], Z in [78, 148])
    // =========================================================================
    {
      build: () => createModernCrownTower(mats, geoms, 'emerald', 60, 13.8, 12.4, mats.aluminum),
      x: -46,
      z: 92,
      halfW: 7.6,
      halfD: 7.0,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'champagne', 38, 12.2, 11.2, mats.bronze),
      x: -22,
      z: 92,
      halfW: 6.8,
      halfD: 6.2,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'champagne', 52, 13.2, 12.0, mats.aluminum),
      x: -46,
      z: 120,
      halfW: 7.4,
      halfD: 6.8,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'sapphire', 30, 12.0, 11.0, mats.stoneLight, mats.steelDark),
      x: -22,
      z: 120,
      halfW: 6.6,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'obsidian', 24, 12.0, 10.5, mats.stoneDark, mats.bronze),
      x: -46,
      z: 142,
      halfW: 6.6,
      halfD: 5.8,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'emerald', 34, 12.0, 10.5, mats.aluminum),
      x: -22,
      z: 142,
      halfW: 6.6,
      halfD: 5.8,
    },

    // =========================================================================
    // BLOCK 7: SOUTH-EAST INNER (X in [13, 56], Z in [78, 148])
    // Kept sculpted & balanced so Monas View camera [86, 42, 118] -> [0, 32, 0] stays dramatic!
    // =========================================================================
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'champagne', 24, 12.0, 11.0, mats.stoneLight, mats.bronze),
      x: 22,
      z: 92,
      halfW: 6.6,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'obsidian', 22, 12.0, 11.0, mats.stoneDark, mats.aluminum),
      x: 46,
      z: 92,
      halfW: 6.6,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'sapphire', 38, 12.2, 11.2, mats.aluminum),
      x: 22,
      z: 120,
      halfW: 6.8,
      halfD: 6.2,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'emerald', 48, 13.0, 11.8, mats.steelDark),
      x: 46,
      z: 122,
      halfW: 7.2,
      halfD: 6.6,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'champagne', 26, 12.0, 10.5, mats.stoneLight, mats.bronze),
      x: 22,
      z: 142,
      halfW: 6.6,
      halfD: 5.8,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'obsidian', 32, 12.0, 10.5, mats.bronze),
      x: 46,
      z: 142,
      halfW: 6.6,
      halfD: 5.8,
    },

    // =========================================================================
    // BLOCK 8: SOUTH-WEST CORNER (X in [-148, -78], Z in [78, 148])
    // =========================================================================
    {
      build: () => createSteppedDecoTower(mats, geoms, 'champagne', 68, 14.5, 13.5),
      x: -91,
      z: 91,
      halfW: 8.2,
      halfD: 7.8,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'sapphire', 40, 13.0, 11.5, mats.aluminum),
      x: -119,
      z: 91,
      halfW: 7.2,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'emerald', 28, 12.0, 11.0, mats.stoneLight, mats.steelDark),
      x: -141,
      z: 91,
      halfW: 6.6,
      halfD: 6.0,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'obsidian', 56, 13.5, 12.5, mats.bronze),
      x: -91,
      z: 120,
      halfW: 7.6,
      halfD: 7.0,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'champagne', 36, 12.5, 11.5, mats.bronze),
      x: -119,
      z: 120,
      halfW: 6.8,
      halfD: 6.4,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'sapphire', 24, 11.5, 11.0, mats.stoneDark, mats.aluminum),
      x: -141,
      z: 120,
      halfW: 6.4,
      halfD: 6.0,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'emerald', 26, 12.0, 10.5, mats.stoneLight, mats.bronze),
      x: -91,
      z: 142,
      halfW: 6.6,
      halfD: 5.8,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'obsidian', 22, 12.0, 10.5, mats.stoneDark, mats.steelDark),
      x: -119,
      z: 142,
      halfW: 6.6,
      halfD: 5.8,
    },

    // =========================================================================
    // BLOCK 9: SOUTH-EAST CORNER (X in [78, 148], Z in [78, 148])
    // Lower foreground under Monas View camera [86, 42, 118], taller towers framing outer East/South
    // =========================================================================
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'sapphire', 20, 12.0, 11.0, mats.stoneLight, mats.aluminum),
      x: 91,
      z: 91,
      halfW: 6.6,
      halfD: 6.2,
    },
    {
      build: () => createSculptedLozengeTower(mats, geoms, 'sapphire', 58, 8.0, 6.2),
      x: 119,
      z: 91,
      halfW: 9.0,
      halfD: 7.2,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'champagne', 38, 12.0, 11.0, mats.bronze),
      x: 141,
      z: 91,
      halfW: 6.6,
      halfD: 6.2,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'obsidian', 18, 11.5, 11.0, mats.stoneDark, mats.steelDark),
      x: 91,
      z: 120,
      halfW: 6.4,
      halfD: 6.0,
    },
    {
      build: () => createModernCrownTower(mats, geoms, 'champagne', 52, 13.5, 12.5, mats.bronze),
      x: 119,
      z: 120,
      halfW: 7.6,
      halfD: 7.0,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'emerald', 30, 12.0, 11.0, mats.stoneLight, mats.aluminum),
      x: 141,
      z: 120,
      halfW: 6.6,
      halfD: 6.0,
    },
    {
      build: () => createMidRiseCommercialBlock(mats, geoms, 'sapphire', 26, 12.0, 10.5, mats.stoneLight, mats.bronze),
      x: 91,
      z: 142,
      halfW: 6.6,
      halfD: 5.8,
    },
    {
      build: () => createMidRiseSteppedOffice(mats, geoms, 'obsidian', 36, 12.5, 10.5, mats.aluminum),
      x: 119,
      z: 142,
      halfW: 6.8,
      halfD: 5.8,
    },
  ];

  placements.forEach(({ build, x, z, halfW, halfD, rotY }) => {
    if (!isClearOfRoadsAndPark(x, z, halfW, halfD)) return;
    if (overlapsExisting(x, z, halfW, halfD)) return;

    placedFootprints.push({
      minX: x - halfW,
      maxX: x + halfW,
      minZ: z - halfD,
      maxZ: z + halfD,
    });
    const tower = build();
    tower.position.set(x, 0, z);
    if (rotY) tower.rotation.y = rotY;
    group.add(tower);
  });

  return {
    group,
    dispose: () => {
      geoms.forEach((g) => g.dispose());
    },
  };
}
