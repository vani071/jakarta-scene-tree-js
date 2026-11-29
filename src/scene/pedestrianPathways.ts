import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from './materials';

export interface PedestrianPathwaysBundle {
  group: THREE.Group;
  dispose: () => void;
}

function normalizeAndMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (const raw of parts) {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    const count = g.attributes.position.count;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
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
    throw new Error('Failed to merge pedestrian pathway geometries');
  }
  return merged;
}

/**
 * Adds a flat horizontal pathway strip with world-space metric UVs so high-contrast
 * checkerboard / ashlar stone pavers align seamlessly across every junction and corner.
 */
function pushPathQuad(
  list: THREE.BufferGeometry[],
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  uvTileMeters = 4.6
): void {
  const w = x1 - x0;
  const d = z1 - z0;
  if (w <= 0.1 || d <= 0.1) return;

  const cx = (x0 + x1) * 0.5;
  const cz = (z0 + z1) * 0.5;
  const geo = new THREE.PlaneGeometry(w, d, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(cx, y, cz);

  // World-space planar UVs guarantee zero distortion or mismatch at perpendicular grid crossings
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / uvTileMeters, pos.getZ(i) / uvTileMeters);
  }
  uv.needsUpdate = true;
  list.push(geo);
}

/**
 * Adds a low-profile raised granite curb strip edging the promenade or sidewalk.
 */
function pushCurbBox(
  list: THREE.BufferGeometry[],
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  yBase: number,
  height = 0.13
): void {
  const w = x1 - x0;
  const d = z1 - z0;
  if (w <= 0.05 || d <= 0.05) return;
  const geo = new THREE.BoxGeometry(w, height, d);
  geo.translate((x0 + x1) * 0.5, yBase + height * 0.5, (z0 + z1) * 0.5);
  list.push(geo);
}

/**
 * Adds high-contrast thermoplastic zebra crosswalk bars spanning across a road segment.
 */
function pushCrosswalk(
  list: THREE.BufferGeometry[],
  cx: number,
  cz: number,
  acrossAxis: 'x' | 'z',
  roadWidth: number,
  crosswalkDepth = 3.2,
  y = 0.062
): void {
  const stripeWidth = 0.62;
  const stripeGap = 0.62;
  const pitch = stripeWidth + stripeGap;
  const usableSpan = roadWidth - 1.4;
  const count = Math.max(3, Math.floor(usableSpan / pitch));
  const start = -((count - 1) * pitch) * 0.5;

  for (let i = 0; i < count; i++) {
    const offset = start + i * pitch;
    const g =
      acrossAxis === 'x'
        ? new THREE.PlaneGeometry(stripeWidth, crosswalkDepth)
        : new THREE.PlaneGeometry(crosswalkDepth, stripeWidth);
    g.rotateX(-Math.PI / 2);
    g.translate(
      acrossAxis === 'x' ? cx + offset : cx,
      y,
      acrossAxis === 'z' ? cz + offset : cz
    );
    list.push(g);
  }
}

/**
 * Generates the complete procedural grid of pedestrian pathways, raised curbs, and
 * boulevard zebra crosswalks around Monas and at the base of every skyscraper district.
 * Exported as a named geometry kit so scripts/compress-models.ts bakes it into
 * Meshopt-compressed /public/models/pedestrian-pathways.glb.
 */
export function createPedestrianPathwayGeometryKit(): Record<string, THREE.BufferGeometry> {
  const pathParts: THREE.BufferGeometry[] = [];
  const curbParts: THREE.BufferGeometry[] = [];
  const crossParts: THREE.BufferGeometry[] = [];

  // =========================================================================
  // 1. MONAS & TAMAN MEDAN MERDEKA HIGH-CONTRAST PROMENADE GRID (Y = 0.384)
  // Park lawn spans [-57, +57] at Y = 0.32; existing walks at Y = 0.355..0.375.
  // =========================================================================
  const yPark = 0.384;
  // Wide outer perimeter promenade ring framing the entire Monas park edge
  pushPathQuad(pathParts, -56.8, 56.8, 52.4, 56.8, yPark); // South rim
  pushPathQuad(pathParts, -56.8, 56.8, -56.8, -52.4, yPark); // North rim
  pushPathQuad(pathParts, -56.8, -52.4, -52.4, 52.4, yPark); // West rim
  pushPathQuad(pathParts, 52.4, 56.8, -52.4, 52.4, yPark); // East rim

  // Secondary orthogonal Monas garden pedestrian grid framing all four park quadrants
  // (cleanly skips the central octagon & north/south fountains while linking axial avenues)
  for (const sx of [-1, 1]) {
    // North-South quadrant paths at x = ±31.0 (split around the central EW avenue [-6.6, +6.6])
    const x0 = sx > 0 ? 29.4 : -32.6;
    const x1 = sx > 0 ? 32.6 : -29.4;
    pushPathQuad(pathParts, x0, x1, 6.6, 52.4, yPark);
    pushPathQuad(pathParts, x0, x1, -52.4, -6.6, yPark);
  }
  for (const sz of [-1, 1]) {
    // East-West quadrant paths at z = ±31.0 (split around the central NS avenue [-6.6, +6.6])
    const z0 = sz > 0 ? 29.4 : -32.6;
    const z1 = sz > 0 ? 32.6 : -29.4;
    pushPathQuad(pathParts, 6.6, 52.4, z0, z1, yPark);
    pushPathQuad(pathParts, -52.4, -6.6, z0, z1, yPark);
  }

  // Park perimeter granite edging curbs (outer rim of Monas promenade)
  pushCurbBox(curbParts, -57.2, 57.2, 56.8, 57.2, 0.31, 0.12);
  pushCurbBox(curbParts, -57.2, 57.2, -57.2, -56.8, 0.31, 0.12);
  pushCurbBox(curbParts, -57.2, -56.8, -56.8, 56.8, 0.31, 0.12);
  pushCurbBox(curbParts, 56.8, 57.2, -56.8, 56.8, 0.31, 0.12);

  // =========================================================================
  // 2. SKYSCRAPER DISTRICT PEDESTRIAN PATHWAY GRID (Y = 0.064)
  // Roads occupy:
  //   X in [-72.0, -59.0] and [59.0, 72.0]
  //   Z in [-72.0, -59.0] and [59.0, 72.0]
  //   Thamrin South: X in [-7.0, 7.0] for Z >= 59.0
  // Every pathway segment sits cleanly inside the 9 road-free city blocks!
  // =========================================================================
  const yCity = 0.064;
  const islandLim = 154.0;

  // Helper to build a complete bordered + internal pedestrian grid inside a road-free city block
  const addDistrictPathwayGrid = (
    bx0: number,
    bx1: number,
    bz0: number,
    bz1: number,
    internalXs: number[],
    internalZs: number[],
    borderWidth = 4.6,
    innerWidth = 3.2
  ) => {
    // 1. Perimeter boulevard sidewalks ringing the entire block
    pushPathQuad(pathParts, bx0, bx1, bz0, bz0 + borderWidth, yCity);
    pushPathQuad(pathParts, bx0, bx1, bz1 - borderWidth, bz1, yCity);
    pushPathQuad(pathParts, bx0, bx0 + borderWidth, bz0 + borderWidth, bz1 - borderWidth, yCity);
    pushPathQuad(pathParts, bx1 - borderWidth, bx1, bz0 + borderWidth, bz1 - borderWidth, yCity);

    // 2. Internal north-south pedestrian walkways threading between skyscraper bases
    const hw = innerWidth * 0.5;
    for (const gx of internalXs) {
      if (gx - hw <= bx0 + borderWidth || gx + hw >= bx1 - borderWidth) continue;
      pushPathQuad(pathParts, gx - hw, gx + hw, bz0 + borderWidth, bz1 - borderWidth, yCity);
    }

    // 3. Internal east-west pedestrian walkways (segmented around NS grid lines to avoid overlap)
    const sortedXs = [...internalXs]
      .filter((gx) => gx - hw > bx0 + borderWidth && gx + hw < bx1 - borderWidth)
      .sort((a, b) => a - b);

    for (const gz of internalZs) {
      if (gz - hw <= bz0 + borderWidth || gz + hw >= bz1 - borderWidth) continue;
      let cursorX = bx0 + borderWidth;
      for (const gx of sortedXs) {
        pushPathQuad(pathParts, cursorX, gx - hw, gz - hw, gz + hw, yCity);
        cursorX = gx + hw;
      }
      pushPathQuad(pathParts, cursorX, bx1 - borderWidth, gz - hw, gz + hw, yCity);
    }

    // 4. Crisp low granite curb along the outer perimeter of the city block
    const ct = 0.36;
    pushCurbBox(curbParts, bx0, bx1, bz0, bz0 + ct, 0.0, 0.13);
    pushCurbBox(curbParts, bx0, bx1, bz1 - ct, bz1, 0.0, 0.13);
    pushCurbBox(curbParts, bx0, bx0 + ct, bz0 + ct, bz1 - ct, 0.0, 0.13);
    pushCurbBox(curbParts, bx1 - ct, bx1, bz0 + ct, bz1 - ct, 0.0, 0.13);
  };

  // Block 1: North-Center (Medan Merdeka Utara — behind Monas)
  addDistrictPathwayGrid(-58.6, 58.6, -islandLim, -72.2, [-36, -12, 12, 36], [-132, -108, -86]);

  // Block 2: North-West Corner District
  addDistrictPathwayGrid(-islandLim, -72.2, -islandLim, -72.2, [-132, -106], [-132, -106]);

  // Block 3: North-East Corner District
  addDistrictPathwayGrid(72.2, islandLim, -islandLim, -72.2, [106, 132], [-132, -106]);

  // Block 4: West-Center (Medan Merdeka Barat / Thamrin Corridor)
  addDistrictPathwayGrid(-islandLim, -72.2, -58.6, 58.6, [-132, -106], [-32, 0, 32]);

  // Block 5: East-Center (Medan Merdeka Timur / Gambir Corridor)
  addDistrictPathwayGrid(72.2, islandLim, -58.6, 58.6, [106, 132], [-32, 0, 32]);

  // Block 6: South-West Inner (West of Thamrin Boulevard)
  addDistrictPathwayGrid(-58.6, -7.2, 72.2, islandLim, [-34], [108, 134]);

  // Block 7: South-East Inner (East of Thamrin Boulevard)
  addDistrictPathwayGrid(7.2, 58.6, 72.2, islandLim, [34], [108, 134]);

  // Block 8: South-West Corner District
  addDistrictPathwayGrid(-islandLim, -72.2, 72.2, islandLim, [-132, -106], [106, 132]);

  // Block 9: South-East Corner District
  addDistrictPathwayGrid(72.2, islandLim, 72.2, islandLim, [106, 132], [106, 132]);

  // =========================================================================
  // 3. ZEBRA CROSSWALKS LINKING MONAS PROMENADE TO ALL SKYSCRAPER SIDEWALKS
  // =========================================================================
  // Cardinal crossings directly out of Taman Medan Merdeka gates
  pushCrosswalk(crossParts, 0, -65.5, 'z', 12.6);
  pushCrosswalk(crossParts, -65.5, 0, 'x', 12.6);
  pushCrosswalk(crossParts, 65.5, 0, 'x', 12.6);
  // South gate flanking Thamrin intersection
  pushCrosswalk(crossParts, -14.5, 65.5, 'z', 12.6);
  pushCrosswalk(crossParts, 14.5, 65.5, 'z', 12.6);
  pushCrosswalk(crossParts, 0, 76.5, 'x', 13.6);
  pushCrosswalk(crossParts, 0, 110.0, 'x', 13.6);
  pushCrosswalk(crossParts, 0, 138.0, 'x', 13.6);

  // Corner boulevard crossings at all four Medan Merdeka ring intersections
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      pushCrosswalk(crossParts, sx * 53.5, sz * 65.5, 'z', 12.6);
      pushCrosswalk(crossParts, sx * 76.5, sz * 65.5, 'z', 12.6);
      pushCrosswalk(crossParts, sx * 65.5, sz * 53.5, 'x', 12.6);
      pushCrosswalk(crossParts, sx * 65.5, sz * 76.5, 'x', 12.6);
    }
  }

  return {
    pathwayGrid: normalizeAndMerge(pathParts),
    pathwayCurbs: normalizeAndMerge(curbParts),
    crosswalkGrid: normalizeAndMerge(crossParts),
  };
}

export function createPedestrianPathways(
  mats: MaterialLibrary,
  preloadedGeometries?: Record<string, THREE.BufferGeometry>
): PedestrianPathwaysBundle {
  const group = new THREE.Group();
  group.name = 'PedestrianPathwaysGrid';

  const ownedGeoms: THREE.BufferGeometry[] = [];
  const hasGlb =
    preloadedGeometries &&
    preloadedGeometries.pathwayGrid &&
    preloadedGeometries.pathwayCurbs &&
    preloadedGeometries.crosswalkGrid;

  const kit = hasGlb && preloadedGeometries ? preloadedGeometries : createPedestrianPathwayGeometryKit();
  if (!hasGlb) {
    ownedGeoms.push(...Object.values(kit));
  }

  const pathwayMesh = new THREE.Mesh(kit.pathwayGrid, mats.pedestrianPathway);
  pathwayMesh.name = 'HighContrastPedestrianGrid';
  pathwayMesh.receiveShadow = true;
  group.add(pathwayMesh);

  const curbMesh = new THREE.Mesh(kit.pathwayCurbs, mats.stoneLight);
  curbMesh.name = 'PedestrianPathwayCurbs';
  curbMesh.castShadow = true;
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  const crosswalkMesh = new THREE.Mesh(kit.crosswalkGrid, mats.crosswalkStripe);
  crosswalkMesh.name = 'BoulevardCrosswalkStripes';
  crosswalkMesh.receiveShadow = true;
  group.add(crosswalkMesh);

  return {
    group,
    dispose: () => {
      ownedGeoms.forEach((g) => g.dispose());
    },
  };
}
