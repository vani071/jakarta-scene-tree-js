import * as THREE from 'three';
import {
  acceleratedRaycast,
  computeBoundsTree,
  disposeBoundsTree,
} from 'three-mesh-bvh';

let bvhPatched = false;

/**
 * Patches Three.js BufferGeometry & Mesh prototypes once with three-mesh-bvh's
 * BVH-accelerated raycasting methods.
 */
export function ensureMeshBvhPatched(): void {
  if (bvhPatched) return;
  THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
  THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
  THREE.Mesh.prototype.raycast = acceleratedRaycast;
  bvhPatched = true;
}

export interface BvhRayHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  object: THREE.Object3D;
}

export interface CityBvhAccelerator {
  obstacleCount: number;
  bvhGeometryCount: number;
  raycastObstacle: (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    outHit: BvhRayHit
  ) => boolean;
  pickSurfaceFromNdc: (
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    outPoint: THREE.Vector3
  ) => boolean;
  dispose: () => void;
}

/**
 * Builds three-mesh-bvh bounding volume hierarchies across all static architectural
 * city geometry (skyscrapers, Monas, garden plazas, seawall & ground) for fast
 * first-hit raycasting used by boid obstacle avoidance and interactive camera focus.
 */
export function createCityBvhAccelerator(roots: THREE.Object3D[]): CityBvhAccelerator {
  ensureMeshBvhPatched();

  const bvhGeometries = new Set<THREE.BufferGeometry>();
  const obstacleMeshes: THREE.Mesh[] = [];
  const pickableMeshes: THREE.Mesh[] = [];

  for (let r = 0; r < roots.length; r++) {
    roots[r].updateMatrixWorld(true);
    roots[r].traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj instanceof THREE.InstancedMesh) return;
      if (obj.name === 'SkyDome' || obj.name === 'CityReflectiveWater') return;

      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat || mat.transparent) return;

      const geom = obj.geometry;
      if (!geom || !geom.attributes.position || geom.attributes.position.count < 3) return;

      if (!bvhGeometries.has(geom)) {
        if (!geom.boundsTree) {
          geom.computeBoundsTree({
            maxLeafTris: 10,
          });
        }
        bvhGeometries.add(geom);
      }

      pickableMeshes.push(obj);

      // Architectural meshes above ground act as 3D flight obstacles for birds
      // Evaluate height in world space so KHR_mesh_quantization scaled nodes are classified accurately
      geom.computeBoundingBox();
      if (geom.boundingBox) {
        const worldBox = geom.boundingBox.clone().applyMatrix4(obj.matrixWorld);
        const boxHeight = worldBox.max.y - worldBox.min.y;
        if (boxHeight > 1.2) {
          obstacleMeshes.push(obj);
        }
      }
    });
  }

  const obstacleRaycaster = new THREE.Raycaster();
  obstacleRaycaster.firstHitOnly = true;

  const pickRaycaster = new THREE.Raycaster();
  pickRaycaster.firstHitOnly = true;
  const _ndc = new THREE.Vector2();
  const _hits: THREE.Intersection[] = [];
  const _normalMat = new THREE.Matrix3();

  const raycastObstacle = (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    outHit: BvhRayHit
  ): boolean => {
    if (obstacleMeshes.length === 0) return false;
    obstacleRaycaster.set(origin, direction);
    obstacleRaycaster.near = 0.25;
    obstacleRaycaster.far = maxDistance;
    _hits.length = 0;
    obstacleRaycaster.intersectObjects(obstacleMeshes, false, _hits);
    if (_hits.length === 0) return false;

    const hit = _hits[0];
    outHit.point.copy(hit.point);
    outHit.distance = hit.distance;
    outHit.object = hit.object;

    if (hit.face) {
      _normalMat.getNormalMatrix(hit.object.matrixWorld);
      outHit.normal.copy(hit.face.normal).applyMatrix3(_normalMat).normalize();
    } else {
      outHit.normal.copy(direction).negate();
    }
    return true;
  };

  const pickSurfaceFromNdc = (
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    outPoint: THREE.Vector3
  ): boolean => {
    if (pickableMeshes.length === 0) return false;
    _ndc.set(ndcX, ndcY);
    pickRaycaster.setFromCamera(_ndc, camera);
    pickRaycaster.near = 0.5;
    pickRaycaster.far = 900;
    _hits.length = 0;
    pickRaycaster.intersectObjects(pickableMeshes, false, _hits);
    if (_hits.length === 0) return false;
    outPoint.copy(_hits[0].point);
    return true;
  };

  return {
    obstacleCount: obstacleMeshes.length,
    bvhGeometryCount: bvhGeometries.size,
    raycastObstacle,
    pickSurfaceFromNdc,
    dispose: () => {
      bvhGeometries.forEach((geom) => {
        if (geom.boundsTree) {
          geom.disposeBoundsTree();
        }
      });
      bvhGeometries.clear();
    },
  };
}
