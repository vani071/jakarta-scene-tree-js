import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO, type Material as GltfMaterial, type Mesh as GltfMesh } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three';
import { createLowPolyBirdGeometry } from '../src/scene/birdFlock';
import { createDigitalBillboardGeometryKit } from '../src/scene/digitalBillboards';
import { createGodzillaGeometryKit } from '../src/scene/godzillaKaiju';
import type { GlassStyleId, MaterialLibrary } from '../src/scene/materials';
import { buildMonasLandmark, createMonasFoliageGeometryKit } from '../src/scene/monasMonument';
import { createPedestrianPathwayGeometryKit } from '../src/scene/pedestrianPathways';
import { createSkyscraperDistrict } from '../src/scene/skyscrapers';
import { createTrafficVehicleGeometryKit } from '../src/scene/trafficVehicles';

function createStubMaterialLibrary(): MaterialLibrary {
  const mk = (name: string) => {
    const m = new THREE.MeshStandardMaterial({ name });
    m.userData.materialKey = name;
    return m;
  };
  const mkPhys = (name: string) => {
    const m = new THREE.MeshPhysicalMaterial({ name });
    m.userData.materialKey = name;
    return m;
  };
  const mkBasic = (name: string) => {
    const m = new THREE.MeshBasicMaterial({ name });
    m.userData.materialKey = name;
    return m;
  };

  const glass: Record<GlassStyleId, THREE.MeshPhysicalMaterial> = {
    sapphire: mkPhys('glass:sapphire'),
    champagne: mkPhys('glass:champagne'),
    obsidian: mkPhys('glass:obsidian'),
    emerald: mkPhys('glass:emerald'),
  };

  return {
    glass,
    glassList: Object.values(glass),
    lobbyGlass: mkPhys('lobbyGlass'),
    monasMarble: mkPhys('monasMarble'),
    monasMarbleDark: mk('monasMarbleDark'),
    monasGoldFlame: mkPhys('monasGoldFlame'),
    monasBronze: mkPhys('monasBronze'),
    stoneLight: mk('stoneLight'),
    stoneDark: mk('stoneDark'),
    steelDark: mk('steelDark'),
    aluminum: mkPhys('aluminum'),
    bronze: mkPhys('bronze'),
    louverMetal: mk('louverMetal'),
    concretePlaza: mk('concretePlaza'),
    gardenPaver: mk('gardenPaver'),
    pedestrianPathway: mkPhys('pedestrianPathway'),
    crosswalkStripe: mk('crosswalkStripe'),
    asphaltRoad: mk('asphaltRoad'),
    seawallGranite: mk('seawallGranite'),
    parkGrass: mk('parkGrass'),
    palmBark: mk('palmBark'),
    woodBark: mk('woodBark'),
    palmFrond: mk('palmFrond'),
    treeFoliage: mk('treeFoliage'),
    hedgeFoliage: mk('hedgeFoliage'),
    distantBlock: mk('distantBlock'),
    beaconRed: mk('beaconRed'),
    crownAccent: mk('crownAccent'),
    streetlampGlow: mk('streetlampGlow'),
    fountainMist: mkBasic('fountainMist'),
    water: mkPhys('water'),
    contactShadow: mkBasic('contactShadow'),
    updateWindowGlow: () => {},
    dispose: () => {},
  };
}

function getFloatArray(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array {
  const itemSize = attr.itemSize;
  const out = new Float32Array(attr.count * itemSize);
  for (let i = 0; i < attr.count; i++) {
    out[i * itemSize] = attr.getX(i);
    if (itemSize >= 2) out[i * itemSize + 1] = attr.getY(i);
    if (itemSize >= 3) out[i * itemSize + 2] = attr.getZ(i);
    if (itemSize >= 4) out[i * itemSize + 3] = attr.getW(i);
  }
  return out;
}

function threeObjectToGltfDocument(root: THREE.Object3D, sceneName: string): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene(sceneName);

  const matCache = new Map<string, GltfMaterial>();
  const meshCache = new Map<string, GltfMesh>();

  const getOrCreateMaterial = (key: string): GltfMaterial => {
    const existing = matCache.get(key);
    if (existing) return existing;
    const mat = doc.createMaterial(key).setRoughnessFactor(0.7).setMetallicFactor(0.1);
    matCache.set(key, mat);
    return mat;
  };

  const getOrCreateMesh = (
    geom: THREE.BufferGeometry,
    materialKey: string,
    meshName: string
  ): GltfMesh => {
    const cacheKey = `${geom.uuid}|${materialKey}|${meshName}`;
    const existing = meshCache.get(cacheKey);
    if (existing) return existing;

    const posAttr = geom.attributes.position;
    if (!geom.attributes.normal) {
      geom.computeVertexNormals();
    }
    const normAttr = geom.attributes.normal;
    const uvAttr = geom.attributes.uv;

    const prim = doc.createPrimitive();
    const posAcc = doc
      .createAccessor()
      .setType('VEC3')
      .setArray(getFloatArray(posAttr))
      .setBuffer(buffer);
    prim.setAttribute('POSITION', posAcc);

    if (normAttr) {
      const normAcc = doc
        .createAccessor()
        .setType('VEC3')
        .setArray(getFloatArray(normAttr))
        .setBuffer(buffer);
      prim.setAttribute('NORMAL', normAcc);
    }

    if (uvAttr) {
      const uvAcc = doc
        .createAccessor()
        .setType('VEC2')
        .setArray(getFloatArray(uvAttr))
        .setBuffer(buffer);
      prim.setAttribute('TEXCOORD_0', uvAcc);
    }

    if (geom.index) {
      const rawIdx = geom.index.array;
      const idxArr =
        posAttr.count > 65535 ? new Uint32Array(rawIdx) : new Uint16Array(rawIdx);
      const idxAcc = doc.createAccessor().setType('SCALAR').setArray(idxArr).setBuffer(buffer);
      prim.setIndices(idxAcc);
    }

    prim.setMaterial(getOrCreateMaterial(materialKey));

    const gltfMesh = doc.createMesh(meshName).addPrimitive(prim);
    meshCache.set(cacheKey, gltfMesh);
    return gltfMesh;
  };

  const convertNode = (obj: THREE.Object3D) => {
    obj.updateMatrix();
    const node = doc.createNode(obj.name || '');
    node.setTranslation([obj.position.x, obj.position.y, obj.position.z]);
    node.setRotation([
      obj.quaternion.x,
      obj.quaternion.y,
      obj.quaternion.z,
      obj.quaternion.w,
    ]);
    node.setScale([obj.scale.x, obj.scale.y, obj.scale.z]);

    if (obj instanceof THREE.Mesh && obj.geometry?.attributes.position) {
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const materialKey =
        (mat?.userData?.materialKey as string | undefined) || mat?.name || 'default';
      const gltfMesh = getOrCreateMesh(obj.geometry, materialKey, obj.name || materialKey);
      node.setMesh(gltfMesh);
      node.setExtras({
        materialKey,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
      });
    }

    for (const child of obj.children) {
      node.addChild(convertNode(child));
    }
    return node;
  };

  for (const child of root.children) {
    scene.addChild(convertNode(child));
  }

  return doc;
}

async function writeMeshoptGlb(
  io: NodeIO,
  rawIo: NodeIO,
  root: THREE.Object3D,
  sceneName: string,
  outFile: string
): Promise<void> {
  const rawDoc = threeObjectToGltfDocument(root, sceneName);
  const rawBytes = await rawIo.writeBinary(rawDoc);

  const compressedDoc = threeObjectToGltfDocument(root, sceneName);
  await compressedDoc.transform(
    dedup(),
    weld(),
    meshopt({
      encoder: MeshoptEncoder,
      level: 'medium',
      quantizePosition: 14,
      quantizeNormal: 10,
      quantizeTexcoord: 12,
    })
  );

  const compressedBytes = await io.writeBinary(compressedDoc);
  fs.writeFileSync(outFile, compressedBytes);

  const ratio = ((1 - compressedBytes.byteLength / rawBytes.byteLength) * 100).toFixed(1);
  console.log(
    `[meshopt] ${path.basename(outFile)}: ${(rawBytes.byteLength / 1024).toFixed(1)} KB -> ${(
      compressedBytes.byteLength / 1024
    ).toFixed(1)} KB (${ratio}% smaller)`
  );
}

async function main() {
  await MeshoptEncoder.ready;

  const outDir = path.resolve(process.cwd(), 'public/models');
  fs.mkdirSync(outDir, { recursive: true });

  const rawIo = new NodeIO();
  const meshoptIo = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
    });

  const stubMats = createStubMaterialLibrary();

  // 1. Monas Monument Landmark
  const monasGeoms: THREE.BufferGeometry[] = [];
  const monasGroup = buildMonasLandmark(stubMats, monasGeoms);
  const monasRoot = new THREE.Group();
  monasRoot.add(monasGroup);
  await writeMeshoptGlb(
    meshoptIo,
    rawIo,
    monasRoot,
    'MonasMonument',
    path.join(outDir, 'monas-monument.glb')
  );
  monasGeoms.forEach((g) => g.dispose());

  // 2. Skyscraper District
  const district = createSkyscraperDistrict(stubMats);
  await writeMeshoptGlb(
    meshoptIo,
    rawIo,
    district.group,
    'SkyscraperDistrict',
    path.join(outDir, 'skyscrapers.glb')
  );
  district.dispose();

  // 3. Taman Medan Merdeka Foliage & Park Prop Kit
  const foliageKit = createMonasFoliageGeometryKit();
  const foliageRoot = new THREE.Group();
  const kitMat = new THREE.MeshStandardMaterial({ name: 'foliageKit' });
  for (const [name, geom] of Object.entries(foliageKit)) {
    const m = new THREE.Mesh(geom, kitMat);
    m.name = name;
    foliageRoot.add(m);
  }
  await writeMeshoptGlb(
    meshoptIo,
    rawIo,
    foliageRoot,
    'MonasFoliageKit',
    path.join(outDir, 'monas-foliage.glb')
  );
  Object.values(foliageKit).forEach((g) => g.dispose());
  kitMat.dispose();

  // 4. Articulated Low-Poly Bird
  const birdGeo = createLowPolyBirdGeometry();
  const birdMat = new THREE.MeshStandardMaterial({ name: 'birdPlumage' });
  const birdMesh = new THREE.Mesh(birdGeo, birdMat);
  birdMesh.name = 'LowPolyBird';
  const birdRoot = new THREE.Group();
  birdRoot.add(birdMesh);
  await writeMeshoptGlb(
    meshoptIo,
    rawIo,
    birdRoot,
    'SkylineBird',
    path.join(outDir, 'skyline-bird.glb')
  );
  birdGeo.dispose();
  birdMat.dispose();

  // 5. Boulevard Traffic Vehicles Kit (City Car, SUV, Metropolitan Bus)
  const vehicleKit = createTrafficVehicleGeometryKit();
  const vehicleRoot = new THREE.Group();
  const vehicleMat = new THREE.MeshStandardMaterial({ name: 'vehicleKit' });
  for (const [name, geom] of Object.entries(vehicleKit)) {
    const m = new THREE.Mesh(geom, vehicleMat);
    m.name = name;
    vehicleRoot.add(m);
  }
  await writeMeshoptGlb(
    meshoptIo,
    rawIo,
    vehicleRoot,
    'TrafficVehiclesKit',
    path.join(outDir, 'traffic-vehicles.glb')
  );
  Object.values(vehicleKit).forEach((g) => g.dispose());
  vehicleMat.dispose();

  // 6. High-Contrast Procedural Pedestrian Pathway Grid & Crosswalks (Monas & Skyscraper Base)
  const pathwayKit = createPedestrianPathwayGeometryKit();
  const pathwayRoot = new THREE.Group();
  const pathwayMat = new THREE.MeshStandardMaterial({ name: 'pathwayKit' });
  for (const [name, geom] of Object.entries(pathwayKit)) {
    const m = new THREE.Mesh(geom, pathwayMat);
    m.name = name;
    pathwayRoot.add(m);
  }
  await writeMeshoptGlb(
    meshoptIo,
    rawIo,
    pathwayRoot,
    'PedestrianPathwaysKit',
    path.join(outDir, 'pedestrian-pathways.glb')
  );
  Object.values(pathwayKit).forEach((g) => g.dispose());
  pathwayMat.dispose();

  // 7. Animated Skyscraper Digital Billboards Kit (Steel Frames + 6 LED Screen Channels)
  const billboardKit = createDigitalBillboardGeometryKit();
  const billboardRoot = new THREE.Group();
  const billboardMat = new THREE.MeshStandardMaterial({ name: 'billboardKit' });
  for (const [name, geom] of Object.entries(billboardKit)) {
    const m = new THREE.Mesh(geom, billboardMat);
    m.name = name;
    billboardRoot.add(m);
  }
  await writeMeshoptGlb(
    meshoptIo,
    rawIo,
    billboardRoot,
    'DigitalBillboardsKit',
    path.join(outDir, 'digital-billboards.glb')
  );
  Object.values(billboardKit).forEach((g) => g.dispose());
  billboardMat.dispose();

  // 8. 300m Articulated Godzilla Kaiju Kit
  const godzillaKit = createGodzillaGeometryKit();
  const godzillaRoot = new THREE.Group();
  const godzillaMat = new THREE.MeshStandardMaterial({ name: 'godzillaKit' });
  for (const [name, geom] of Object.entries(godzillaKit)) {
    const m = new THREE.Mesh(geom, godzillaMat);
    m.name = name;
    godzillaRoot.add(m);
  }
  await writeMeshoptGlb(
    meshoptIo,
    rawIo,
    godzillaRoot,
    'GodzillaKaijuKit',
    path.join(outDir, 'godzilla.glb')
  );
  Object.values(godzillaKit).forEach((g) => g.dispose());
  godzillaMat.dispose();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
