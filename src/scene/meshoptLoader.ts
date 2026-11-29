import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { GlassStyleId, MaterialLibrary } from './materials';

export interface LoadedMeshoptAssets {
  monasGroup: THREE.Group;
  skyscrapersGroup: THREE.Group;
  foliageGeometries: Record<string, THREE.BufferGeometry>;
  birdGeometry: THREE.BufferGeometry;
  vehicleGeometries: Record<string, THREE.BufferGeometry>;
  pathwayGeometries: Record<string, THREE.BufferGeometry>;
  billboardGeometries: Record<string, THREE.BufferGeometry>;
  godzillaGeometries: Record<string, THREE.BufferGeometry>;
  dispose: () => void;
}

function resolveMaterialKey(key: string, mats: MaterialLibrary): THREE.Material | null {
  if (key.startsWith('glass:')) {
    const style = key.slice(6) as GlassStyleId;
    return mats.glass[style] ?? mats.glass.sapphire;
  }

  const direct = (mats as unknown as Record<string, unknown>)[key];
  if (direct instanceof THREE.Material) {
    return direct;
  }
  return null;
}

/**
 * Re-binds a Meshopt-decoded GLB scene graph onto the live procedural PBR MaterialLibrary
 * and restores per-mesh shadow flags stored in glTF node/mesh extras.
 */
function rebindSceneMaterials(root: THREE.Object3D, mats: MaterialLibrary): void {
  const placeholderMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;

    const extras = (obj.userData ?? {}) as {
      materialKey?: string;
      castShadow?: boolean;
      receiveShadow?: boolean;
    };

    if (typeof extras.castShadow === 'boolean') obj.castShadow = extras.castShadow;
    if (typeof extras.receiveShadow === 'boolean') obj.receiveShadow = extras.receiveShadow;

    const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const key = extras.materialKey || origMat?.name || '';
    const resolved = resolveMaterialKey(key, mats);

    if (resolved) {
      if (origMat && origMat !== resolved) {
        placeholderMats.add(origMat);
      }
      obj.material = resolved;
    }
  });

  placeholderMats.forEach((m) => m.dispose());
}

function ensureFloat32Attribute(geom: THREE.BufferGeometry, name: string): void {
  const attr = geom.attributes[name];
  if (!attr) return;
  if (
    attr instanceof THREE.BufferAttribute &&
    attr.array instanceof Float32Array &&
    !attr.normalized
  ) {
    return;
  }
  const itemSize = attr.itemSize;
  const out = new Float32Array(attr.count * itemSize);
  for (let i = 0; i < attr.count; i++) {
    out[i * itemSize] = attr.getX(i);
    if (itemSize >= 2) out[i * itemSize + 1] = attr.getY(i);
    if (itemSize >= 3) out[i * itemSize + 2] = attr.getZ(i);
    if (itemSize >= 4) out[i * itemSize + 3] = attr.getW(i);
  }
  geom.setAttribute(name, new THREE.Float32BufferAttribute(out, itemSize));
}

/**
 * Extracts named BufferGeometries from a Meshopt-decoded GLB kit, dequantizing any
 * KHR_mesh_quantization integer attributes to Float32 and baking each node's world
 * matrix into local vertex space so geometries drop cleanly into InstancedMesh builders.
 */
function extractBakedGeometries(
  root: THREE.Object3D,
  trackedGeoms: THREE.BufferGeometry[]
): Record<string, THREE.BufferGeometry> {
  root.updateMatrixWorld(true);
  const result: Record<string, THREE.BufferGeometry> = {};
  const tempMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const key = obj.name;
    if (!key) return;

    const geom = obj.geometry.clone();
    ensureFloat32Attribute(geom, 'position');
    ensureFloat32Attribute(geom, 'normal');
    ensureFloat32Attribute(geom, 'uv');
    geom.applyMatrix4(obj.matrixWorld);
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    result[key] = geom;
    trackedGeoms.push(geom);

    obj.geometry.dispose();
    const m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (m) tempMats.add(m);
  });

  tempMats.forEach((m) => m.dispose());
  return result;
}

function loadGlbAsync(loader: GLTFLoader, url: string): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

/**
 * Loads all Meshopt-compressed (.glb with EXT_meshopt_compression + KHR_mesh_quantization)
 * architectural, botanical, and fauna 3D models via Three.js GLTFLoader + MeshoptDecoder.
 */
export async function loadMeshoptCityAssets(
  mats: MaterialLibrary
): Promise<LoadedMeshoptAssets> {
  await MeshoptDecoder.ready;

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const [
    monasGltf,
    skyscrapersGltf,
    foliageGltf,
    birdGltf,
    vehiclesGltf,
    pathwaysGltf,
    billboardsGltf,
    godzillaGltf,
  ] = await Promise.all([
    loadGlbAsync(loader, '/models/monas-monument.glb'),
    loadGlbAsync(loader, '/models/skyscrapers.glb'),
    loadGlbAsync(loader, '/models/monas-foliage.glb'),
    loadGlbAsync(loader, '/models/skyline-bird.glb'),
    loadGlbAsync(loader, '/models/traffic-vehicles.glb'),
    loadGlbAsync(loader, '/models/pedestrian-pathways.glb'),
    loadGlbAsync(loader, '/models/digital-billboards.glb'),
    loadGlbAsync(loader, '/models/godzilla.glb'),
  ]);

  const trackedGeoms: THREE.BufferGeometry[] = [];
  const collectSceneGeoms = (root: THREE.Object3D) => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        trackedGeoms.push(obj.geometry);
      }
    });
  };

  // 1. Monas Landmark
  const monasGroup = monasGltf.scene;
  monasGroup.name = 'MonasMonument';
  rebindSceneMaterials(monasGroup, mats);
  collectSceneGeoms(monasGroup);

  // 2. Skyscraper District
  const skyscrapersGroup = skyscrapersGltf.scene;
  skyscrapersGroup.name = 'SkyscraperDistrict';
  rebindSceneMaterials(skyscrapersGroup, mats);
  collectSceneGeoms(skyscrapersGroup);

  // 3. Taman Medan Merdeka Foliage & Park Prop Kit
  const foliageGeometries = extractBakedGeometries(foliageGltf.scene, trackedGeoms);

  // 4. Articulated Low-Poly Bird Geometry (reconstruct aWingMask from quantized UV.x)
  const birdMap = extractBakedGeometries(birdGltf.scene, trackedGeoms);
  const birdGeometry = birdMap.LowPolyBird ?? Object.values(birdMap)[0];
  if (birdGeometry && !birdGeometry.attributes.aWingMask) {
    const uvAttr = birdGeometry.attributes.uv;
    const count = birdGeometry.attributes.position.count;
    const wingMasks = new Float32Array(count);
    if (uvAttr) {
      for (let i = 0; i < count; i++) {
        wingMasks[i] = uvAttr.getX(i);
      }
    }
    birdGeometry.setAttribute('aWingMask', new THREE.Float32BufferAttribute(wingMasks, 1));
  }

  // 5. Boulevard Traffic Vehicles (City Car, SUV, Bus)
  const vehicleGeometries = extractBakedGeometries(vehiclesGltf.scene, trackedGeoms);

  // 6. Procedural Pedestrian Pathways, Curbs & Crosswalks
  const pathwayGeometries = extractBakedGeometries(pathwaysGltf.scene, trackedGeoms);

  // 7. Skyscraper Digital Billboards (Steel Frames & 6 LED Screen Channels)
  const billboardGeometries = extractBakedGeometries(billboardsGltf.scene, trackedGeoms);

  // 8. 300m Articulated Godzilla Kaiju
  const godzillaGeometries = extractBakedGeometries(godzillaGltf.scene, trackedGeoms);

  return {
    monasGroup,
    skyscrapersGroup,
    foliageGeometries,
    birdGeometry,
    vehicleGeometries,
    pathwayGeometries,
    billboardGeometries,
    godzillaGeometries,
    dispose: () => {
      const unique = new Set(trackedGeoms);
      unique.forEach((g) => g.dispose());
    },
  };
}
