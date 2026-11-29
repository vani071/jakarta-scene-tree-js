import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type VehicleKind = 'city' | 'suv' | 'bus';

interface TrafficVehicleInstance {
  kind: VehicleKind;
  slotIndex: number;
  axis: 'x' | 'z';
  laneCoord: number;
  pos: number;
  dir: 1 | -1;
  speed: number;
  minBound: number;
  maxBound: number;
  halfLength: number;
  widthScale: number;
}

interface VehicleBlueprint {
  paint: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  chrome: THREE.BufferGeometry;
  headlight: THREE.BufferGeometry;
  taillight: THREE.BufferGeometry;
  halfLength: number;
  widthScale: number;
}

export interface TrafficVehiclesBundle {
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

/**
 * Normalizes every sub-geometry to non-indexed with guaranteed position, normal, and uv
 * attributes before merging so BufferGeometryUtils.mergeGeometries never fails.
 */
function normalizeAndMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (const raw of parts) {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    const vertCount = g.attributes.position.count;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertCount * 2), 2));
    }
    // Strip extra attributes like tangent/color if mismatched
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    normalized.push(g);
    raw.dispose();
  }
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  if (!merged) {
    throw new Error('Failed to merge vehicle sub-geometries');
  }
  return merged;
}

function makeBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/**
 * Extrudes a 2D side silhouette (profileX = Z forward/back, profileY = Y height)
 * symmetrically along the X axis (vehicle width), centered at X = 0.
 */
function makeProfileExtrusion(
  points: Array<[number, number]>,
  width: number,
  bevelSize = 0.055,
  bevelThickness = 0.055
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const innerW = Math.max(0.05, width - bevelThickness * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: bevelSize > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 4,
  });
  // ExtrudeGeometry extrudes along +Z with shape in XY.
  // Center along Z then rotateY(-PI/2) so shape.x maps to +Z (forward) and extrusion maps to X (width).
  g.translate(0, 0, -innerW * 0.5);
  g.rotateY(-Math.PI / 2);
  return g;
}

function addWheelSet(
  trimParts: THREE.BufferGeometry[],
  chromeParts: THREE.BufferGeometry[],
  wheelX: number,
  frontZ: number,
  rearZ: number,
  radius: number,
  tireWidth: number
): void {
  const rimRadius = radius * 0.58;
  const hubRadius = radius * 0.24;
  const positions: Array<[number, number]> = [
    [-wheelX, frontZ],
    [wheelX, frontZ],
    [-wheelX, rearZ],
    [wheelX, rearZ],
  ];

  for (const [wx, wz] of positions) {
    const tire = new THREE.CylinderGeometry(radius, radius, tireWidth, 12);
    tire.rotateZ(Math.PI / 2);
    tire.translate(wx, radius, wz);
    trimParts.push(tire);

    const rim = new THREE.CylinderGeometry(rimRadius, rimRadius, tireWidth + 0.025, 10);
    rim.rotateZ(Math.PI / 2);
    rim.translate(wx, radius, wz);
    chromeParts.push(rim);

    const hub = new THREE.CylinderGeometry(hubRadius, hubRadius, tireWidth + 0.045, 8);
    hub.rotateZ(Math.PI / 2);
    hub.translate(wx, radius, wz);
    trimParts.push(hub);
  }
}

/**
 * 1) Compact Urban City Car (modern hatchback / sedan) — 1.76m W x 1.44m H x 3.92m L
 */
function buildCityCarBlueprint(): VehicleBlueprint {
  const paint: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [];
  const chrome: THREE.BufferGeometry[] = [];
  const headlight: THREE.BufferGeometry[] = [];
  const taillight: THREE.BufferGeometry[] = [];

  // Sculpted aerodynamic main body profile (Z forward, Y up)
  paint.push(
    makeProfileExtrusion(
      [
        [-1.88, 0.27],
        [1.90, 0.27],
        [1.94, 0.54],
        [1.76, 0.78],
        [0.98, 0.86],
        [0.44, 1.38],
        [-0.78, 1.40],
        [-1.46, 0.94],
        [-1.88, 0.84],
        [-1.93, 0.50],
      ],
      1.68,
      0.06,
      0.06
    )
  );
  // Subtle wheel-arch fender flares & compact rear spoiler lip
  paint.push(makeBox(1.74, 0.28, 0.72, 0, 0.50, 1.18));
  paint.push(makeBox(1.74, 0.28, 0.72, 0, 0.50, -1.14));
  paint.push(makeBox(1.38, 0.06, 0.18, 0, 1.39, -0.92, -0.15));

  // Tinted automotive cabin glazing (windshield, side windows, rear hatchback glass)
  glass.push(makeBox(1.48, 0.44, 0.76, 0, 1.10, 0.74, -0.66)); // Raked windshield
  glass.push(makeBox(1.46, 0.42, 0.70, 0, 1.11, -1.10, 0.62)); // Rear glass
  glass.push(makeBox(1.63, 0.40, 1.56, 0, 1.11, -0.16)); // Side greenhouse glass band

  // Rubber tires + alloy rims
  addWheelSet(trim, chrome, 0.80, 1.18, -1.14, 0.30, 0.22);

  // Dark matte bumpers, underbody skirt, B-pillars & side mirrors
  trim.push(makeBox(1.66, 0.16, 3.84, 0, 0.24, 0.0));
  trim.push(makeBox(1.70, 0.22, 0.18, 0, 0.34, 1.91)); // Front lower bumper
  trim.push(makeBox(1.70, 0.22, 0.18, 0, 0.34, -1.91)); // Rear lower diffuser
  trim.push(makeBox(1.65, 0.42, 0.10, 0, 1.12, -0.10)); // B-pillar divider
  trim.push(makeBox(0.20, 0.11, 0.15, -0.92, 0.94, 0.48)); // Left mirror
  trim.push(makeBox(0.20, 0.11, 0.15, 0.92, 0.94, 0.48)); // Right mirror

  // Chrome radiator grille & subtle side beltline accents
  chrome.push(makeBox(0.84, 0.18, 0.08, 0, 0.56, 1.94));
  chrome.push(makeBox(1.72, 0.04, 1.72, 0, 0.87, -0.14));

  // Sculpted dual LED headlamps & twin ruby taillights
  headlight.push(makeBox(0.36, 0.14, 0.12, -0.58, 0.64, 1.90, 0, -0.14));
  headlight.push(makeBox(0.36, 0.14, 0.12, 0.58, 0.64, 1.90, 0, 0.14));

  taillight.push(makeBox(0.42, 0.14, 0.10, -0.56, 0.72, -1.91));
  taillight.push(makeBox(0.42, 0.14, 0.10, 0.56, 0.72, -1.91));

  return {
    paint: normalizeAndMerge(paint),
    glass: normalizeAndMerge(glass),
    trim: normalizeAndMerge(trim),
    chrome: normalizeAndMerge(chrome),
    headlight: normalizeAndMerge(headlight),
    taillight: normalizeAndMerge(taillight),
    halfLength: 1.96,
    widthScale: 0.95,
  };
}

/**
 * 2) Modern Urban SUV / Crossover — 2.02m W x 1.82m H x 4.68m L
 */
function buildSuvBlueprint(): VehicleBlueprint {
  const paint: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [];
  const chrome: THREE.BufferGeometry[] = [];
  const headlight: THREE.BufferGeometry[] = [];
  const taillight: THREE.BufferGeometry[] = [];

  // Muscular high-stance SUV side profile with commanding square hood & long roofline
  paint.push(
    makeProfileExtrusion(
      [
        [-2.24, 0.36],
        [2.26, 0.36],
        [2.31, 0.72],
        [2.16, 1.06],
        [1.14, 1.12],
        [0.64, 1.72],
        [-1.68, 1.74],
        [-2.08, 1.24],
        [-2.28, 1.08],
        [-2.30, 0.60],
      ],
      1.92,
      0.065,
      0.065
    )
  );
  // Wide sculpted SUV fender haunches
  paint.push(makeBox(2.00, 0.36, 0.88, 0, 0.64, 1.42));
  paint.push(makeBox(2.00, 0.36, 0.88, 0, 0.64, -1.38));

  // Tinted 3-bay SUV cabin glass (upright windshield, long side greenhouse, rear tailgate glass)
  glass.push(makeBox(1.72, 0.54, 0.66, 0, 1.40, 0.92, -0.52)); // Windshield
  glass.push(makeBox(1.68, 0.48, 0.44, 0, 1.42, -1.94, 0.38)); // Rear tailgate window
  glass.push(makeBox(1.88, 0.50, 2.38, 0, 1.40, -0.52)); // 3-bay side windows

  // Chunky larger SUV tires & deep alloy rims
  addWheelSet(trim, chrome, 0.92, 1.42, -1.38, 0.38, 0.27);

  // Protective lower matte cladding, bumpers, B/C pillars & wing mirrors
  trim.push(makeBox(1.94, 0.22, 4.56, 0, 0.34, 0.0)); // Lower rocker cladding
  trim.push(makeBox(1.98, 0.28, 0.22, 0, 0.46, 2.26)); // Front bumper
  trim.push(makeBox(1.98, 0.28, 0.22, 0, 0.46, -2.26)); // Rear bumper
  trim.push(makeBox(1.90, 0.52, 0.11, 0, 1.40, -0.05)); // B-pillar
  trim.push(makeBox(1.90, 0.52, 0.12, 0, 1.40, -1.06)); // C-pillar
  trim.push(makeBox(0.24, 0.14, 0.18, -1.06, 1.18, 0.64)); // Left SUV mirror
  trim.push(makeBox(0.24, 0.14, 0.18, 1.06, 1.18, 0.64)); // Right SUV mirror

  // Bold multi-slat SUV grille, front/rear silver skid plates & twin longitudinal roof rails
  chrome.push(makeBox(1.06, 0.34, 0.10, 0, 0.80, 2.30)); // Bold front grille
  chrome.push(makeBox(1.02, 0.14, 0.12, 0, 0.36, 2.33)); // Front silver skid plate
  chrome.push(makeBox(1.02, 0.14, 0.12, 0, 0.36, -2.33)); // Rear silver skid plate
  chrome.push(makeBox(0.07, 0.08, 2.18, -0.70, 1.80, -0.54)); // Left roof rail
  chrome.push(makeBox(0.07, 0.08, 2.18, 0.70, 1.80, -0.54)); // Right roof rail

  // High-mounted dual LED headlights + lower fog lamps + full-width ruby LED tail bar
  headlight.push(makeBox(0.40, 0.16, 0.12, -0.72, 0.88, 2.26));
  headlight.push(makeBox(0.40, 0.16, 0.12, 0.72, 0.88, 2.26));
  headlight.push(makeBox(0.20, 0.10, 0.10, -0.74, 0.54, 2.31)); // Fog light L
  headlight.push(makeBox(0.20, 0.10, 0.10, 0.74, 0.54, 2.31)); // Fog light R

  taillight.push(makeBox(1.64, 0.12, 0.09, 0, 0.96, -2.28)); // Full-width LED tail bar
  taillight.push(makeBox(0.36, 0.22, 0.12, -0.76, 0.96, -2.26)); // Corner cluster L
  taillight.push(makeBox(0.36, 0.22, 0.12, 0.76, 0.96, -2.26)); // Corner cluster R

  return {
    paint: normalizeAndMerge(paint),
    glass: normalizeAndMerge(glass),
    trim: normalizeAndMerge(trim),
    chrome: normalizeAndMerge(chrome),
    headlight: normalizeAndMerge(headlight),
    taillight: normalizeAndMerge(taillight),
    halfLength: 2.34,
    widthScale: 1.08,
  };
}

/**
 * 3) Jakarta Metropolitan City Bus / TransJakarta Coach — 2.46m W x 3.06m H x 10.2m L
 */
function buildCityBusBlueprint(): VehicleBlueprint {
  const paint: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [];
  const chrome: THREE.BufferGeometry[] = [];
  const headlight: THREE.BufferGeometry[] = [];
  const taillight: THREE.BufferGeometry[] = [];

  // Long streamlined transit coach body shell (slightly raked aerodynamic nose)
  paint.push(
    makeProfileExtrusion(
      [
        [-5.02, 0.42],
        [4.96, 0.42],
        [5.08, 0.84],
        [5.04, 1.56],
        [4.74, 2.86],
        [4.42, 2.94],
        [-4.82, 2.94],
        [-5.06, 2.76],
        [-5.08, 0.76],
      ],
      2.38,
      0.06,
      0.06
    )
  );
  // Twin streamlined rooftop HVAC / AC condenser pods (signature aerial & oblique silhouette)
  paint.push(makeBox(1.56, 0.24, 2.50, 0, 3.04, 1.15));
  paint.push(makeBox(1.56, 0.22, 2.10, 0, 3.03, -2.05));

  // Panoramic front windshield, continuous side passenger glazing & rear upper glass
  glass.push(makeBox(2.24, 1.46, 0.24, 0, 1.96, 4.86, -0.18)); // Panoramic front windshield
  glass.push(makeBox(2.43, 1.18, 8.70, 0, 2.02, -0.05)); // Continuous side window band
  glass.push(makeBox(2.12, 0.88, 0.14, 0, 2.18, -5.04)); // Rear upper window

  // Heavy-duty transit tires & wheel hubs
  addWheelSet(trim, chrome, 1.14, 2.95, -2.85, 0.48, 0.34);

  // Dark matte transit bumpers, side rub rails, window mullions, HVAC vents & wing mirrors
  trim.push(makeBox(2.44, 0.32, 0.24, 0, 0.56, 5.04)); // Front rubber bumper
  trim.push(makeBox(2.44, 0.32, 0.24, 0, 0.56, -5.04)); // Rear rubber bumper
  trim.push(makeBox(2.44, 0.14, 9.80, 0, 0.44, 0.0)); // Lower transit skirt
  trim.push(makeBox(2.45, 0.12, 9.20, 0, 1.36, 0.0)); // Side rub rail molding
  // Window pillar dividers along bus sides for multi-bay rhythm
  for (const pz of [-3.4, -1.7, 0.0, 1.7, 3.4]) {
    trim.push(makeBox(2.45, 1.20, 0.14, 0, 2.02, pz));
  }
  // Overhead bus wing mirrors extending forward from A-pillars
  trim.push(makeBox(0.24, 0.34, 0.16, -1.32, 2.08, 4.96));
  trim.push(makeBox(0.24, 0.34, 0.16, 1.32, 2.08, 4.96));
  // Dark AC grille vents on rooftop pods
  trim.push(makeBox(1.24, 0.06, 2.10, 0, 3.16, 1.15));
  trim.push(makeBox(1.24, 0.06, 1.72, 0, 3.14, -2.05));

  // Brushed chrome transit grille, side livery stripe & rear engine louver trim
  chrome.push(makeBox(1.38, 0.26, 0.10, 0, 0.96, 5.06));
  chrome.push(makeBox(2.45, 0.12, 9.40, 0, 1.12, 0.0)); // Crisp metallic transit stripe
  chrome.push(makeBox(1.76, 0.42, 0.08, 0, 1.16, -5.07)); // Rear engine louver grille

  // Dual low-mounted coach headlights + glowing front destination route LED matrix above windshield
  headlight.push(makeBox(0.42, 0.20, 0.12, -0.84, 0.88, 5.05));
  headlight.push(makeBox(0.42, 0.20, 0.12, 0.84, 0.88, 5.05));
  headlight.push(makeBox(1.48, 0.24, 0.10, 0, 2.74, 4.78, -0.14)); // Illuminated route sign

  // Vertical ruby rear brake stacks & top rear clearance markers
  taillight.push(makeBox(0.22, 0.62, 0.10, -0.98, 1.06, -5.06));
  taillight.push(makeBox(0.22, 0.62, 0.10, 0.98, 1.06, -5.06));
  taillight.push(makeBox(0.22, 0.12, 0.08, -0.96, 2.78, -5.04));
  taillight.push(makeBox(0.22, 0.12, 0.08, 0.96, 2.78, -5.04));

  return {
    paint: normalizeAndMerge(paint),
    glass: normalizeAndMerge(glass),
    trim: normalizeAndMerge(trim),
    chrome: normalizeAndMerge(chrome),
    headlight: normalizeAndMerge(headlight),
    taillight: normalizeAndMerge(taillight),
    halfLength: 5.1,
    widthScale: 1.32,
  };
}

/**
 * Exports all 18 named PBR sub-part geometries (6 material slots x 3 vehicle classes:
 * City Car, SUV, Bus) so scripts/compress-models.ts can pack them into a single
 * Meshopt-compressed traffic-vehicles.glb asset.
 */
export function createTrafficVehicleGeometryKit(): Record<string, THREE.BufferGeometry> {
  const city = buildCityCarBlueprint();
  const suv = buildSuvBlueprint();
  const bus = buildCityBusBlueprint();
  return {
    city_paint: city.paint,
    city_glass: city.glass,
    city_trim: city.trim,
    city_chrome: city.chrome,
    city_headlight: city.headlight,
    city_taillight: city.taillight,
    suv_paint: suv.paint,
    suv_glass: suv.glass,
    suv_trim: suv.trim,
    suv_chrome: suv.chrome,
    suv_headlight: suv.headlight,
    suv_taillight: suv.taillight,
    bus_paint: bus.paint,
    bus_glass: bus.glass,
    bus_trim: bus.trim,
    bus_chrome: bus.chrome,
    bus_headlight: bus.headlight,
    bus_taillight: bus.taillight,
  };
}

interface VehicleInstancedPool {
  paintInst: THREE.InstancedMesh;
  glassInst: THREE.InstancedMesh;
  trimInst: THREE.InstancedMesh;
  chromeInst: THREE.InstancedMesh;
  headInst: THREE.InstancedMesh;
  tailInst: THREE.InstancedMesh;
  count: number;
}

export function createTrafficVehicles(
  preloadedGeometries?: Record<string, THREE.BufferGeometry>
): TrafficVehiclesBundle {
  const group = new THREE.Group();
  group.name = 'BoulevardTrafficVehicles';

  const rand = createSeededRandom(20261199);
  const geoms: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // === REALISTIC AUTOMOTIVE PBR MATERIALS ===
  // 1. Metallic automotive clearcoat body paint (per-instance tinted via setColorAt)
  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      metalness: 0.62,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.45,
    })
  );

  // 2. Dark-tinted reflective automotive cabin glass
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#0e1824',
      metalness: 0.14,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.75,
    })
  );

  // 3. Matte vulcanized rubber tires, wheel arches, bumpers & dark pillars (Δroughness > 0.6)
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#171a20',
      roughness: 0.88,
      metalness: 0.05,
    })
  );

  // 4. Brushed alloy rims, front radiator grilles, roof rails & chrome livery trim
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d4dce6',
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 1.4,
    })
  );

  // 5. LED Headlights & bus destination sign
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff8ea',
      emissive: '#ffebb8',
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.1,
    })
  );

  // 6. Ruby LED Taillights & brake bars
  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cc1b18',
      emissive: '#ff2418',
      emissiveIntensity: 0.4,
      roughness: 0.18,
      metalness: 0.1,
    })
  );

  // Use Meshopt-decoded .glb vehicle geometries when available; fallback to procedural builder
  const hasFullGlbKit =
    preloadedGeometries &&
    (['city', 'suv', 'bus'] as VehicleKind[]).every(
      (k) =>
        preloadedGeometries[`${k}_paint`] &&
        preloadedGeometries[`${k}_glass`] &&
        preloadedGeometries[`${k}_trim`] &&
        preloadedGeometries[`${k}_chrome`] &&
        preloadedGeometries[`${k}_headlight`] &&
        preloadedGeometries[`${k}_taillight`]
    );

  let blueprints: Record<VehicleKind, VehicleBlueprint>;
  if (hasFullGlbKit && preloadedGeometries) {
    blueprints = {
      city: {
        paint: preloadedGeometries.city_paint,
        glass: preloadedGeometries.city_glass,
        trim: preloadedGeometries.city_trim,
        chrome: preloadedGeometries.city_chrome,
        headlight: preloadedGeometries.city_headlight,
        taillight: preloadedGeometries.city_taillight,
        halfLength: 1.96,
        widthScale: 0.95,
      },
      suv: {
        paint: preloadedGeometries.suv_paint,
        glass: preloadedGeometries.suv_glass,
        trim: preloadedGeometries.suv_trim,
        chrome: preloadedGeometries.suv_chrome,
        headlight: preloadedGeometries.suv_headlight,
        taillight: preloadedGeometries.suv_taillight,
        halfLength: 2.34,
        widthScale: 1.08,
      },
      bus: {
        paint: preloadedGeometries.bus_paint,
        glass: preloadedGeometries.bus_glass,
        trim: preloadedGeometries.bus_trim,
        chrome: preloadedGeometries.bus_chrome,
        headlight: preloadedGeometries.bus_headlight,
        taillight: preloadedGeometries.bus_taillight,
        halfLength: 5.1,
        widthScale: 1.32,
      },
    };
  } else {
    blueprints = {
      city: buildCityCarBlueprint(),
      suv: buildSuvBlueprint(),
      bus: buildCityBusBlueprint(),
    };
    for (const bp of Object.values(blueprints)) {
      trackGeo(bp.paint);
      trackGeo(bp.glass);
      trackGeo(bp.trim);
      trackGeo(bp.chrome);
      trackGeo(bp.headlight);
      trackGeo(bp.taillight);
    }
  }

  // Real-world Jakarta automotive paint palettes
  const cityCarPalette = [
    '#e9edf2', // Pearl white
    '#c8d0d8', // Metallic silver
    '#4d5664', // Graphite grey
    '#1e232c', // Obsidian black
    '#243e6b', // Deep sapphire blue
    '#8c2228', // Crimson metallic
    '#c9b89c', // Warm champagne silver
    '#2b5649', // Deep emerald
    '#b56a2c', // Copper metallic
  ];
  const suvPalette = [
    '#dfe5ec', // Alpine white
    '#20242c', // Jet black
    '#57606e', // Titanium gunmetal
    '#a8b2be', // Liquid silver
    '#1e3552', // Midnight navy
    '#4b5848', // Urban olive metallic
    '#74262b', // Deep burgundy
    '#7b6855', // Bronze metallic
  ];
  const busPalette = [
    '#1d5db0', // Iconic TransJakarta royal blue
    '#22769c', // Coastal teal transit
    '#e4eaf2', // Crisp white metropolitan coach
    '#204885', // Deep corridor navy
    '#c96828', // Express metropolitan orange
  ];

  // === POPULATE HARMONIZED, NON-OVERLAPPING BOULEVARD LANES ===
  const vehicles: TrafficVehicleInstance[] = [];
  const kindBuckets: Record<VehicleKind, TrafficVehicleInstance[]> = {
    city: [],
    suv: [],
    bus: [],
  };

  const addLaneTraffic = (
    axis: 'x' | 'z',
    laneCoord: number,
    dir: 1 | -1,
    minBound: number,
    maxBound: number,
    count: number,
    laneSpeed: number,
    allowBus: boolean
  ) => {
    const span = maxBound - minBound;
    const slotSpacing = span / count;

    for (let i = 0; i < count; i++) {
      const r = rand();
      let kind: VehicleKind;
      if (allowBus && r < 0.24) {
        kind = 'bus';
      } else if (r < (allowBus ? 0.56 : 0.42)) {
        kind = 'suv';
      } else {
        kind = 'city';
      }

      const bp = blueprints[kind];
      // Keep generous margin inside each slot so buses (10.2m) never overlap neighboring vehicles
      const maxJitter = Math.max(0, slotSpacing - bp.halfLength * 2 - 7.5);
      const pos = minBound + i * slotSpacing + (rand() * 0.65 + 0.15) * maxJitter;

      const v: TrafficVehicleInstance = {
        kind,
        slotIndex: kindBuckets[kind].length,
        axis,
        laneCoord,
        pos,
        dir,
        speed: laneSpeed,
        minBound,
        maxBound,
        halfLength: bp.halfLength,
        widthScale: bp.widthScale,
      };
      kindBuckets[kind].push(v);
      vehicles.push(v);
    }
  };

  // Jalan Medan Merdeka Selatan (Z = +65.5) — outer transit lane includes buses
  addLaneTraffic('x', 62.8, 1, -185, 185, 13, 13.8, false);
  addLaneTraffic('x', 68.2, -1, -185, 185, 11, 11.2, true);
  // Jalan Medan Merdeka Utara (Z = -65.5)
  addLaneTraffic('x', -68.2, 1, -185, 185, 10, 11.0, true);
  addLaneTraffic('x', -62.8, -1, -185, 185, 12, 14.2, false);
  // Jalan Medan Merdeka Barat (X = -65.5)
  addLaneTraffic('z', -68.2, 1, -185, 185, 11, 11.4, true);
  addLaneTraffic('z', -62.8, -1, -185, 185, 12, 13.9, false);
  // Jalan Medan Merdeka Timur (X = +65.5)
  addLaneTraffic('z', 62.8, 1, -185, 185, 12, 14.0, false);
  addLaneTraffic('z', 68.2, -1, -185, 185, 10, 11.1, true);
  // Grand Thamrin South Boulevard (X = 0)
  addLaneTraffic('z', -3.2, 1, 74, 215, 7, 11.8, true);
  addLaneTraffic('z', 3.2, -1, 74, 215, 8, 13.6, false);

  // Create batched InstancedMesh pools per vehicle class (6 PBR material layers each)
  const pools: Record<VehicleKind, VehicleInstancedPool> = {} as Record<
    VehicleKind,
    VehicleInstancedPool
  >;
  const tempColor = new THREE.Color();

  for (const kind of ['city', 'suv', 'bus'] as VehicleKind[]) {
    const bp = blueprints[kind];
    const bucket = kindBuckets[kind];
    const count = Math.max(1, bucket.length);

    const paintInst = new THREE.InstancedMesh(bp.paint, paintMat, count);
    const glassInst = new THREE.InstancedMesh(bp.glass, glassMat, count);
    const trimInst = new THREE.InstancedMesh(bp.trim, trimMat, count);
    const chromeInst = new THREE.InstancedMesh(bp.chrome, chromeMat, count);
    const headInst = new THREE.InstancedMesh(bp.headlight, headlightMat, count);
    const tailInst = new THREE.InstancedMesh(bp.taillight, taillightMat, count);

    paintInst.castShadow = true;
    paintInst.receiveShadow = true;
    glassInst.receiveShadow = true;
    trimInst.castShadow = true;

    const palette =
      kind === 'bus' ? busPalette : kind === 'suv' ? suvPalette : cityCarPalette;
    for (let i = 0; i < bucket.length; i++) {
      tempColor.set(palette[Math.floor(rand() * palette.length)]);
      // Subtle realistic tonal variance (+/-4%)
      tempColor.offsetHSL((rand() - 0.5) * 0.015, (rand() - 0.5) * 0.04, (rand() - 0.5) * 0.03);
      paintInst.setColorAt(i, tempColor);
    }
    if (paintInst.instanceColor) paintInst.instanceColor.needsUpdate = true;

    for (const mesh of [paintInst, glassInst, trimInst, chromeInst, headInst, tailInst]) {
      mesh.frustumCulled = false;
      group.add(mesh);
    }

    pools[kind] = {
      paintInst,
      glassInst,
      trimInst,
      chromeInst,
      headInst,
      tailInst,
      count: bucket.length,
    };
  }

  // === PROJECTED ROAD-LEVEL NIGHT HEADLIGHT CONES & RUBY TAILLIGHT STREAKS ===
  const beamPlaneGeo = trackGeo(new THREE.PlaneGeometry(2.6, 8.4));
  beamPlaneGeo.rotateX(-Math.PI / 2);
  beamPlaneGeo.translate(0, 0, 4.4);
  const headBeamMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uNight: { value: 0.0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNight;
        varying vec2 vUv;
        void main() {
          if (uNight <= 0.02) discard;
          float y = 1.0 - vUv.y;
          float halfWidth = mix(0.22, 0.5, y);
          float xDist = abs(vUv.x - 0.5) / max(0.05, halfWidth);
          float across = exp(-xDist * xDist * 2.6);
          float invY = clamp(1.0 - y, 0.0, 1.0);
          float along = smoothstep(0.0, 0.14, y) * (invY > 0.0001 ? pow(invY, 1.55) : 0.0);
          float alpha = across * along * uNight * 0.34;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * alpha, alpha);
        }
      `,
    })
  );

  const tailGlowGeo = trackGeo(new THREE.PlaneGeometry(2.2, 4.2));
  tailGlowGeo.rotateX(-Math.PI / 2);
  tailGlowGeo.translate(0, 0, -2.1);
  const tailGlowMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uNight: { value: 0.0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNight;
        varying vec2 vUv;
        void main() {
          if (uNight <= 0.02) discard;
          float dx = (vUv.x - 0.5) * 2.0;
          float dy = vUv.y;
          float invDy = clamp(1.0 - dy, 0.0, 1.0);
          float glow = exp(-dx * dx * 3.8) * smoothstep(0.0, 0.25, dy) * (invDy > 0.0001 ? pow(invDy, 1.4) : 0.0);
          float alpha = glow * uNight * 0.38;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(vec3(1.0, 0.16, 0.12) * alpha, alpha);
        }
      `,
    })
  );

  const headBeamInst = new THREE.InstancedMesh(beamPlaneGeo, headBeamMat, vehicles.length);
  const tailGlowInst = new THREE.InstancedMesh(tailGlowGeo, tailGlowMat, vehicles.length);
  headBeamInst.frustumCulled = false;
  tailGlowInst.frustumCulled = false;
  headBeamInst.renderOrder = 3;
  tailGlowInst.renderOrder = 3;
  group.add(headBeamInst, tailGlowInst);

  const _dummy = new THREE.Object3D();

  const update = (delta: number, nightFactor: number) => {
    headlightMat.emissiveIntensity = 0.42 + nightFactor * 2.75;
    taillightMat.emissiveIntensity = 0.36 + nightFactor * 2.45;
    headBeamMat.uniforms.uNight.value = nightFactor;
    tailGlowMat.uniforms.uNight.value = nightFactor;

    const showRoadGlow = nightFactor > 0.02;
    headBeamInst.visible = showRoadGlow;
    tailGlowInst.visible = showRoadGlow;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      v.pos += v.dir * v.speed * delta;
      if (v.pos > v.maxBound) v.pos = v.minBound;
      else if (v.pos < v.minBound) v.pos = v.maxBound;

      const x = v.axis === 'x' ? v.pos : v.laneCoord;
      const z = v.axis === 'z' ? v.pos : v.laneCoord;
      const rotY =
        v.axis === 'x' ? (v.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : v.dir > 0 ? 0 : Math.PI;
      const fwdX = v.axis === 'x' ? v.dir : 0;
      const fwdZ = v.axis === 'z' ? v.dir : 0;

      // Ground tires flush on the boulevard asphalt (road Y = 0.04..0.052)
      _dummy.position.set(x, 0.055, z);
      _dummy.rotation.set(0, rotY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();

      const pool = pools[v.kind];
      const idx = v.slotIndex;
      pool.paintInst.setMatrixAt(idx, _dummy.matrix);
      pool.glassInst.setMatrixAt(idx, _dummy.matrix);
      pool.trimInst.setMatrixAt(idx, _dummy.matrix);
      pool.chromeInst.setMatrixAt(idx, _dummy.matrix);
      pool.headInst.setMatrixAt(idx, _dummy.matrix);
      pool.tailInst.setMatrixAt(idx, _dummy.matrix);

      if (showRoadGlow) {
        _dummy.position.set(x + fwdX * (v.halfLength - 0.1), 0.095, z + fwdZ * (v.halfLength - 0.1));
        _dummy.scale.set(v.widthScale, 1, 1);
        _dummy.updateMatrix();
        headBeamInst.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(x - fwdX * (v.halfLength - 0.1), 0.095, z - fwdZ * (v.halfLength - 0.1));
        _dummy.scale.set(v.widthScale, 1, 1);
        _dummy.updateMatrix();
        tailGlowInst.setMatrixAt(i, _dummy.matrix);
      }
    }

    for (const kind of ['city', 'suv', 'bus'] as VehicleKind[]) {
      const pool = pools[kind];
      if (pool.count === 0) continue;
      pool.paintInst.instanceMatrix.needsUpdate = true;
      pool.glassInst.instanceMatrix.needsUpdate = true;
      pool.trimInst.instanceMatrix.needsUpdate = true;
      pool.chromeInst.instanceMatrix.needsUpdate = true;
      pool.headInst.instanceMatrix.needsUpdate = true;
      pool.tailInst.instanceMatrix.needsUpdate = true;
    }

    if (showRoadGlow) {
      headBeamInst.instanceMatrix.needsUpdate = true;
      tailGlowInst.instanceMatrix.needsUpdate = true;
    }
  };

  update(0, 0);

  return {
    group,
    update,
    dispose: () => {
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
