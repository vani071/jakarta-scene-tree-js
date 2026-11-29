import * as THREE from 'three';
import type { MaterialLibrary } from './materials';

type PathKind = 'innerRing' | 'outerRing' | 'nsWalk' | 'ewWalk' | 'diagA' | 'diagB';

interface WalkerAgent {
  path: PathKind;
  /** Progress parameter: angle in radians for rings, or signed coordinate along linear paths */
  param: number;
  /** Lateral lane offset so walkers spread naturally across wide promenades */
  lane: number;
  /** Radius for circular walkways */
  radius: number;
  /** Direction (+1 or -1) */
  dir: 1 | -1;
  /** Travel speed in world units/sec */
  speed: number;
  /** Stride animation phase */
  stridePhase: number;
  /** Stride cadence frequency */
  strideFreq: number;
  /** Height scale (0.90 - 1.10) */
  scale: number;
  /** Occasional pause timer for visitors admiring Monas */
  pauseCooldown: number;
  pauseRemaining: number;
  /** Facing yaw cached when paused */
  facingYaw: number;
}

export interface PedestrianCrowdBundle {
  group: THREE.Group;
  update: (delta: number) => void;
  dispose: () => void;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const SKIN_PALETTE = ['#e8be9e', '#d6a37f', '#c28b67', '#aa7452', '#f0cfb6', '#b87f5a'];
const HAIR_PALETTE = ['#171412', '#261e1a', '#3a2b22', '#1d1c20', '#4a3a2f', '#d9d4cc'];
const SHIRT_PALETTE = [
  '#e6eef7',
  '#2d5488',
  '#b83b3b',
  '#d98b32',
  '#2d6b56',
  '#475569',
  '#c9566e',
  '#f2d388',
  '#1e293b',
  '#5e4b8b',
  '#38768c',
  '#d4d0c5',
];
const PANTS_PALETTE = ['#1e2530', '#2b3a4f', '#383634', '#5c5346', '#232833', '#424b57'];

export function createPedestrianCrowd(mats: MaterialLibrary): PedestrianCrowdBundle {
  const group = new THREE.Group();
  group.name = 'MonasPedestrianCrowd';

  const rand = createSeededRandom(451945);
  const agents: WalkerAgent[] = [];

  const pushAgent = (
    path: PathKind,
    param: number,
    lane: number,
    radius: number,
    dir: 1 | -1
  ) => {
    const scale = 0.91 + rand() * 0.19;
    const speed = 1.25 + rand() * 0.95;
    agents.push({
      path,
      param,
      lane,
      radius,
      dir,
      speed,
      stridePhase: rand() * Math.PI * 2,
      strideFreq: 4.2 + speed * 1.45,
      scale,
      pauseCooldown: 6 + rand() * 24,
      pauseRemaining: 0,
      facingYaw: 0,
    });
  };

  // 1. Inner Monas Ceremonial Courtyard Ring (34 visitors strolling around Monas base)
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + (rand() - 0.5) * 0.14;
    const r = 20.4 + rand() * 3.1;
    pushAgent('innerRing', a, 0, r, rand() > 0.5 ? 1 : -1);
  }

  // 2. Outer Taman Medan Merdeka Ring Walkway (38 strollers & joggers)
  for (let i = 0; i < 38; i++) {
    const a = (i / 38) * Math.PI * 2 + (rand() - 0.5) * 0.12;
    const r = 42.1 + rand() * 3.5;
    pushAgent('outerRing', a, 0, r, rand() > 0.5 ? 1 : -1);
  }

  // 3. North-South Grand Promenade flanking the reflecting pools (28 visitors)
  // Reflecting pools occupy x in [-5.4, +5.4] at z in [26..45] and [-45..-26],
  // so pedestrians walk along the spacious flanking sidewalks at x in [-6.3..-5.8] or [+5.8..+6.3]
  // Wait: let's keep them safely on the open promenade edge x = ±6.05 or on the open E-W promenades!
  for (let i = 0; i < 18; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const zStart = (rand() > 0.5 ? 1 : -1) * (22 + rand() * 32);
    pushAgent('nsWalk', zStart, side * (5.95 + (rand() - 0.5) * 0.35), 0, rand() > 0.5 ? 1 : -1);
  }

  // 4. East-West Grand Ceremonial Promenades (wide open stone walkways, 24 visitors)
  for (let i = 0; i < 24; i++) {
    const xStart = (rand() > 0.5 ? 1 : -1) * (22 + rand() * 32);
    const laneZ = (rand() - 0.5) * 9.8;
    pushAgent('ewWalk', xStart, laneZ, 0, rand() > 0.5 ? 1 : -1);
  }

  // 5. Four 45-degree Diagonal Garden Paths (20 visitors strolling through the shade tree groves)
  for (let i = 0; i < 10; i++) {
    const d = (rand() > 0.5 ? 1 : -1) * (25 + rand() * 44);
    pushAgent('diagA', d, (rand() - 0.5) * 3.4, 0, rand() > 0.5 ? 1 : -1);
  }
  for (let i = 0; i < 10; i++) {
    const d = (rand() > 0.5 ? 1 : -1) * (25 + rand() * 44);
    pushAgent('diagB', d, (rand() - 0.5) * 3.4, 0, rand() > 0.5 ? 1 : -1);
  }

  const count = agents.length;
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

  // === COMPOSITE 7-PART ARTICULATED PEDESTRIAN GEOMETRIES ===
  // Proportioned to realistic ~1.75 world-unit human height so scale beside Monas (85u) & lamps (4.2u) feels authentic!
  const headGeo = trackGeo(new THREE.SphereGeometry(0.145, 10, 8));
  const hairGeo = trackGeo(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62));
  const torsoGeo = trackGeo(new THREE.CylinderGeometry(0.19, 0.155, 0.58, 8));
  torsoGeo.scale(1.18, 1.0, 0.72);

  // Arms pivoted at shoulder (top of cylinder at y = 0)
  const armGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.045, 0.54, 6));
  armGeo.translate(0, -0.25, 0);

  // Legs pivoted at hip (top of cylinder at y = 0)
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.052, 0.74, 7));
  legGeo.translate(0, -0.37, 0);

  // Soft contact shadow directly under feet
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(0.95, 0.95));
  shadowGeo.rotateX(-Math.PI / 2);

  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, metalness: 0.02 }));
  const hairMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0.04 }));
  const shirtMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84, metalness: 0.03 }));
  const pantsMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.02 }));

  const headInst = new THREE.InstancedMesh(headGeo, skinMat, count);
  const hairInst = new THREE.InstancedMesh(hairGeo, hairMat, count);
  const torsoInst = new THREE.InstancedMesh(torsoGeo, shirtMat, count);
  const leftArmInst = new THREE.InstancedMesh(armGeo, shirtMat, count);
  const rightArmInst = new THREE.InstancedMesh(armGeo, shirtMat, count);
  const leftLegInst = new THREE.InstancedMesh(legGeo, pantsMat, count);
  const rightLegInst = new THREE.InstancedMesh(legGeo, pantsMat, count);
  const shadowInst = new THREE.InstancedMesh(shadowGeo, mats.contactShadow, count);

  const allParts = [headInst, hairInst, torsoInst, leftArmInst, rightArmInst, leftLegInst, rightLegInst];
  allParts.forEach((inst) => {
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
  });
  shadowInst.frustumCulled = false;

  // Assign varied skin, hair, clothing & trousers per visitor
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    c.set(SKIN_PALETTE[Math.floor(rand() * SKIN_PALETTE.length)]);
    headInst.setColorAt(i, c);

    c.set(HAIR_PALETTE[Math.floor(rand() * HAIR_PALETTE.length)]);
    hairInst.setColorAt(i, c);

    c.set(SHIRT_PALETTE[Math.floor(rand() * SHIRT_PALETTE.length)]);
    torsoInst.setColorAt(i, c);
    leftArmInst.setColorAt(i, c);
    rightArmInst.setColorAt(i, c);

    c.set(PANTS_PALETTE[Math.floor(rand() * PANTS_PALETTE.length)]);
    leftLegInst.setColorAt(i, c);
    rightLegInst.setColorAt(i, c);
  }
  allParts.forEach((inst) => {
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  group.add(
    headInst,
    hairInst,
    torsoInst,
    leftArmInst,
    rightArmInst,
    leftLegInst,
    rightLegInst,
    shadowInst
  );

  // Pre-allocated zero-GC scratch transform objects
  const _rootDummy = new THREE.Object3D();
  const _partDummy = new THREE.Object3D();
  const _worldMat = new THREE.Matrix4();
  const _diagCos = Math.SQRT1_2;

  const evalPositionAndYaw = (a: WalkerAgent, out: { x: number; z: number; yaw: number }) => {
    if (a.path === 'innerRing' || a.path === 'outerRing') {
      out.x = Math.cos(a.param) * a.radius;
      out.z = Math.sin(a.param) * a.radius;
      // Tangent direction along circle
      const tx = -Math.sin(a.param) * a.dir;
      const tz = Math.cos(a.param) * a.dir;
      out.yaw = Math.atan2(tx, tz);
    } else if (a.path === 'nsWalk') {
      out.x = a.lane;
      out.z = a.param;
      out.yaw = a.dir > 0 ? 0 : Math.PI;
    } else if (a.path === 'ewWalk') {
      out.x = a.param;
      out.z = a.lane;
      out.yaw = a.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else if (a.path === 'diagA') {
      // Along x = z
      out.x = a.param * _diagCos - a.lane * _diagCos;
      out.z = a.param * _diagCos + a.lane * _diagCos;
      out.yaw = a.dir > 0 ? Math.PI / 4 : -Math.PI * 0.75;
    } else {
      // Along x = -z
      out.x = a.param * _diagCos + a.lane * _diagCos;
      out.z = -a.param * _diagCos + a.lane * _diagCos;
      out.yaw = a.dir > 0 ? (Math.PI * 3) / 4 : -Math.PI / 4;
    }
  };

  const _posOut = { x: 0, z: 0, yaw: 0 };
  const WALK_GROUND_Y = 0.38;

  const update = (delta: number) => {
    for (let i = 0; i < count; i++) {
      const a = agents[i];

      // Occasional brief pause on the inner courtyard ring to gaze up at Monas
      if (a.path === 'innerRing') {
        if (a.pauseRemaining > 0) {
          a.pauseRemaining -= delta;
        } else {
          a.pauseCooldown -= delta;
          if (a.pauseCooldown <= 0) {
            a.pauseRemaining = 2.5 + (i % 4) * 1.1;
            a.pauseCooldown = 18 + (i % 7) * 4.5;
          }
        }
      }

      const isPaused = a.pauseRemaining > 0;
      if (!isPaused) {
        if (a.path === 'innerRing' || a.path === 'outerRing') {
          a.param += (a.dir * a.speed * delta) / a.radius;
        } else {
          a.param += a.dir * a.speed * delta;
          const minP = 21.5;
          const maxP = a.path === 'diagA' || a.path === 'diagB' ? 72 : 55;
          const absP = Math.abs(a.param);
          if (absP > maxP) {
            a.param = Math.sign(a.param) * maxP;
            a.dir = (a.dir * -1) as 1 | -1;
          } else if (absP < minP) {
            a.param = Math.sign(a.param || 1) * minP;
            a.dir = (a.dir * -1) as 1 | -1;
          }
        }
        a.stridePhase += delta * a.strideFreq;
      }

      evalPositionAndYaw(a, _posOut);

      // When paused near Monas, face gently inward toward Monas at (0, 0)
      const yaw = isPaused ? Math.atan2(-_posOut.x, -_posOut.z) : _posOut.yaw;
      const swing = isPaused ? 0 : Math.sin(a.stridePhase) * 0.52;
      const bob = isPaused ? 0 : Math.abs(Math.sin(a.stridePhase)) * 0.055;
      const s = a.scale;

      // Ground contact shadow
      _rootDummy.position.set(_posOut.x, WALK_GROUND_Y + 0.015, _posOut.z);
      _rootDummy.rotation.set(0, 0, 0);
      _rootDummy.scale.set(s, 1, s);
      _rootDummy.updateMatrix();
      shadowInst.setMatrixAt(i, _rootDummy.matrix);

      // Root pedestrian transform at ground level
      _rootDummy.position.set(_posOut.x, WALK_GROUND_Y + bob * s, _posOut.z);
      _rootDummy.rotation.set(0, yaw, 0);
      _rootDummy.scale.set(s, s, s);
      _rootDummy.updateMatrix();

      // 1. Torso
      _partDummy.position.set(0, 1.04, 0);
      _partDummy.rotation.set(isPaused ? -0.08 : 0.04, 0, 0);
      _partDummy.scale.set(1, 1, 1);
      _partDummy.updateMatrix();
      _worldMat.multiplyMatrices(_rootDummy.matrix, _partDummy.matrix);
      torsoInst.setMatrixAt(i, _worldMat);

      // 2. Head (tilts slightly upward when admiring Monas!)
      _partDummy.position.set(0, 1.49, 0.01);
      _partDummy.rotation.set(isPaused ? -0.32 : 0, 0, 0);
      _partDummy.updateMatrix();
      _worldMat.multiplyMatrices(_rootDummy.matrix, _partDummy.matrix);
      headInst.setMatrixAt(i, _worldMat);

      // 3. Hair / Cap
      _partDummy.position.set(0, 1.52, -0.01);
      _partDummy.rotation.set(isPaused ? -0.32 : 0, 0, 0);
      _partDummy.updateMatrix();
      _worldMat.multiplyMatrices(_rootDummy.matrix, _partDummy.matrix);
      hairInst.setMatrixAt(i, _worldMat);

      // 4. Left & Right Arms (counter-swinging)
      _partDummy.position.set(-0.24, 1.29, 0);
      _partDummy.rotation.set(-swing * 0.85, 0, 0.08);
      _partDummy.updateMatrix();
      _worldMat.multiplyMatrices(_rootDummy.matrix, _partDummy.matrix);
      leftArmInst.setMatrixAt(i, _worldMat);

      _partDummy.position.set(0.24, 1.29, 0);
      _partDummy.rotation.set(swing * 0.85, 0, -0.08);
      _partDummy.updateMatrix();
      _worldMat.multiplyMatrices(_rootDummy.matrix, _partDummy.matrix);
      rightArmInst.setMatrixAt(i, _worldMat);

      // 5. Left & Right Legs (natural walk stride)
      _partDummy.position.set(-0.1, 0.76, 0);
      _partDummy.rotation.set(swing, 0, 0);
      _partDummy.updateMatrix();
      _worldMat.multiplyMatrices(_rootDummy.matrix, _partDummy.matrix);
      leftLegInst.setMatrixAt(i, _worldMat);

      _partDummy.position.set(0.1, 0.76, 0);
      _partDummy.rotation.set(-swing, 0, 0);
      _partDummy.updateMatrix();
      _worldMat.multiplyMatrices(_rootDummy.matrix, _partDummy.matrix);
      rightLegInst.setMatrixAt(i, _worldMat);
    }

    headInst.instanceMatrix.needsUpdate = true;
    hairInst.instanceMatrix.needsUpdate = true;
    torsoInst.instanceMatrix.needsUpdate = true;
    leftArmInst.instanceMatrix.needsUpdate = true;
    rightArmInst.instanceMatrix.needsUpdate = true;
    leftLegInst.instanceMatrix.needsUpdate = true;
    rightLegInst.instanceMatrix.needsUpdate = true;
    shadowInst.instanceMatrix.needsUpdate = true;
  };

  // Populate initial pose immediately on frame 0
  update(0);

  return {
    group,
    update,
    dispose: () => {
      geoms.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
    },
  };
}
