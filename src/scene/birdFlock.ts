import * as THREE from 'three';
import type { BvhRayHit, CityBvhAccelerator } from './bvhRaycaster';

export interface BirdFlockBundle {
  group: THREE.Group;
  update: (
    delta: number,
    elapsedSec: number,
    rainIntensity: number,
    snowIntensity: number,
    nightFactor: number
  ) => void;
  /** Writes the current bird flock centroid into `out` and returns the airborne fraction (0..1). */
  getFlockState: (outCenter: THREE.Vector3) => number;
  dispose: () => void;
}

interface BirdAgent {
  pos: THREE.Vector3;
  heading: THREE.Vector3;
  speed: number;
  avoidDir: THREE.Vector3;
  avoidWeight: number;
  flockId: number;
  cruiseAlt: number;
  cruiseRadius: number;
  orbitDir: 1 | -1;
  cruiseSpeed: number;
  scale: number;
  wingPhase: number;
  flapRate: number;
  flapAmp: number;
  glideTimer: number;
  isGliding: boolean;
  bankAngle: number;
  yawAngle: number;
  perchPos: THREE.Vector3;
  perchYaw: number;
  groundedBlend: number; // 0 = soaring, 1 = perched/sheltering
  shelterThreshold: number;
  restPhase: number;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds a graceful, low-poly avian BufferGeometry (+Z forward, +Y up, +/-X wings)
 * with a continuous `aWingMask` attribute (0 on torso/head/tail, 0.01..0.52 inner arm,
 * 0.52..1.0 outer primary feathers) so the vertex shader performs two-joint articulated
 * flapping, gentle soaring dihedral, counter-phase body heave, and clean perched folding.
 */
export function createLowPolyBirdGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const wingMasks: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ma: number,
    mb: number,
    mc: number
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    wingMasks.push(ma, mb, mc);
    // Also mirror wing mask into UV.x so Meshopt-compressed GLB preserves it natively
    uvs.push(ma, 0, mb, 0, mc, 0);
  };

  // Streamlined gull/egret torso (+Z beak -> -Z forked tail)
  const beak: [number, number, number] = [0, 0.04, 1.02];
  const headTop: [number, number, number] = [0, 0.19, 0.54];
  const throat: [number, number, number] = [0, -0.10, 0.50];
  const chest: [number, number, number] = [0, -0.15, 0.16];
  const back: [number, number, number] = [0, 0.15, -0.08];
  const belly: [number, number, number] = [0, -0.11, -0.26];
  const tailBase: [number, number, number] = [0, 0.03, -0.62];
  const neckL: [number, number, number] = [-0.11, 0.04, 0.50];
  const neckR: [number, number, number] = [0.11, 0.04, 0.50];
  const sideL: [number, number, number] = [-0.17, 0.02, 0.10];
  const sideR: [number, number, number] = [0.17, 0.02, 0.10];

  // Head & tapered neck
  pushTri(beak, neckL, headTop, 0, 0, 0);
  pushTri(beak, headTop, neckR, 0, 0, 0);
  pushTri(beak, throat, neckL, 0, 0, 0);
  pushTri(beak, neckR, throat, 0, 0, 0);

  // Mid fuselage
  pushTri(headTop, neckL, sideL, 0, 0, 0);
  pushTri(headTop, sideL, back, 0, 0, 0);
  pushTri(headTop, sideR, neckR, 0, 0, 0);
  pushTri(headTop, back, sideR, 0, 0, 0);

  pushTri(throat, sideL, neckL, 0, 0, 0);
  pushTri(throat, chest, sideL, 0, 0, 0);
  pushTri(throat, neckR, sideR, 0, 0, 0);
  pushTri(throat, sideR, chest, 0, 0, 0);

  // Tapered tail cone
  pushTri(back, sideL, tailBase, 0, 0, 0);
  pushTri(back, tailBase, sideR, 0, 0, 0);
  pushTri(chest, belly, sideL, 0, 0, 0);
  pushTri(chest, sideR, belly, 0, 0, 0);
  pushTri(belly, tailBase, sideL, 0, 0, 0);
  pushTri(belly, sideR, tailBase, 0, 0, 0);

  // Slender V-tail
  const tailTipL: [number, number, number] = [-0.24, 0.06, -1.08];
  const tailTipR: [number, number, number] = [0.24, 0.06, -1.08];
  const tailMid: [number, number, number] = [0, 0.04, -0.88];
  pushTri(tailBase, tailTipL, tailMid, 0, 0, 0);
  pushTri(tailBase, tailMid, tailTipR, 0, 0, 0);
  pushTri(tailBase, tailMid, tailTipL, 0, 0, 0);
  pushTri(tailBase, tailTipR, tailMid, 0, 0, 0);

  // Articulated 2-segment swept wings (shoulder -> wrist/elbow -> tapered primary tip)
  const addWing = (dir: -1 | 1) => {
    const shFront: [number, number, number] = [dir * 0.14, 0.06, 0.30];
    const shBack: [number, number, number] = [dir * 0.12, 0.03, -0.22];
    const wristFront: [number, number, number] = [dir * 0.88, 0.12, 0.28];
    const wristBack: [number, number, number] = [dir * 0.80, 0.06, -0.22];
    const outerMidF: [number, number, number] = [dir * 1.46, 0.09, 0.06];
    const outerMidB: [number, number, number] = [dir * 1.38, 0.05, -0.26];
    const tip: [number, number, number] = [dir * 1.98, 0.04, -0.24];

    const pushDoubleSided = (
      p1: [number, number, number],
      p2: [number, number, number],
      p3: [number, number, number],
      m1: number,
      m2: number,
      m3: number
    ) => {
      if (dir === 1) {
        pushTri(p1, p2, p3, m1, m2, m3);
        pushTri(p1, p3, p2, m1, m3, m2);
      } else {
        pushTri(p1, p3, p2, m1, m3, m2);
        pushTri(p1, p2, p3, m1, m2, m3);
      }
    };

    // Inner wing (shoulder -> wrist)
    pushDoubleSided(shFront, wristFront, shBack, 0.0, 0.48, 0.0);
    pushDoubleSided(shBack, wristFront, wristBack, 0.0, 0.48, 0.42);
    // Mid-outer primary panel (wrist -> outerMid)
    pushDoubleSided(wristFront, outerMidF, wristBack, 0.48, 0.78, 0.42);
    pushDoubleSided(wristBack, outerMidF, outerMidB, 0.42, 0.78, 0.74);
    // Swept primary wingtip
    pushDoubleSided(outerMidF, tip, outerMidB, 0.78, 1.0, 0.74);
  };

  addWing(1);
  addWing(-1);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('aWingMask', new THREE.Float32BufferAttribute(wingMasks, 1));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a serene, minimal GPU-instanced low-poly bird flock driven by smooth
 * aerodynamic boids steering, two-joint articulated flapping + soaring glides,
 * three-mesh-bvh skyscraper avoidance, and calm weather/night grounding.
 */
export function createBirdFlock(
  bvh: CityBvhAccelerator,
  isSoftwareGl: boolean,
  preloadedBirdGeo?: THREE.BufferGeometry
): BirdFlockBundle {
  const group = new THREE.Group();
  group.name = 'SkylineBirdFlock';

  const rand = createSeededRandom(9451961);
  // Minimal, intentional flock size so birds read gracefully without clutter
  const count = isSoftwareGl ? 12 : 16;

  const baseGeo = preloadedBirdGeo ? preloadedBirdGeo.clone() : createLowPolyBirdGeometry();

  // Per-instance wing state: x = wingPhase, y = flapAmp (0 glide -> 1 active flap), z = foldAmount (0 flight -> 1 perched)
  const wingStateArray = new Float32Array(count * 3);
  const wingStateAttr = new THREE.InstancedBufferAttribute(wingStateArray, 3);
  wingStateAttr.setUsage(THREE.DynamicDrawUsage);
  baseGeo.setAttribute('aWingState', wingStateAttr);

  const birdMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.72,
    metalness: 0.04,
    flatShading: true,
  });

  birdMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      /* glsl */ `
      attribute float aWingMask;
      attribute vec3 aWingState;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      float _wPhase = aWingState.x;
      float _wAmp = aWingState.y;
      float _wFold = aWingState.z;

      // Subtle counter-phase torso heave: body rises gently on the wing downstroke
      float _bodyHeave = -sin(_wPhase) * _wAmp * 0.075 * (1.0 - _wFold);
      transformed.y += _bodyHeave;

      if (aWingMask > 0.001) {
        float _wSide = sign(transformed.x);
        float _ax = abs(transformed.x);
        float _ay = transformed.y;
        float _az = transformed.z;

        // Asymmetric natural wingbeat: crisp power downstroke + softer flexed upstroke
        float _innerWave = sin(_wPhase);
        float _innerFlap = (_innerWave + 0.18 * sin(2.0 * _wPhase)) * _wAmp * 0.44;

        // Outer primary feathers lag slightly in phase and flex smoothly beyond the wrist (mask > 0.45)
        float _outerWeight = smoothstep(0.42, 1.0, aWingMask);
        float _outerWave = sin(_wPhase - 0.72);
        float _outerBend = _outerWave * _wAmp * 0.56 * _outerWeight;

        // Gentle curved soaring dihedral (gull-wing arch) when gliding
        float _glideArch = (0.14 * aWingMask - 0.10 * _outerWeight) * (1.0 - _wAmp * 0.35);
        float _angle = (_innerFlap + _outerBend + _glideArch) * (1.0 - _wFold);

        // Rotate smoothly about the shoulder root (x = 0.13) so wing roots stay seamlessly attached
        float _arm = max(0.0, _ax - 0.13);
        float _s = sin(_angle);
        float _c = cos(_angle);
        float _rx = 0.13 + _arm * _c;
        float _ry = _ay + _arm * _s;

        // Slight backward wingtip sweep during recovery upstroke
        float _sweepZ = -max(0.0, _outerWave) * _wAmp * 0.14 * _outerWeight * (1.0 - _wFold);

        // Fold wings neatly alongside fuselage when perched on Taman Medan Merdeka
        float _foldedX = mix(_rx, 0.15 + _arm * 0.12, _wFold);
        float _foldedY = mix(_ry, _ay * 0.42 + 0.02, _wFold);
        float _foldedZ = mix(_az + _sweepZ, _az - aWingMask * 0.56, _wFold);

        transformed.x = _wSide * _foldedX;
        transformed.y = _foldedY;
        transformed.z = _foldedZ;
      }
      `
    );
  };
  birdMat.customProgramCacheKey = () => 'lowpoly-boids-bird-v2';

  const instMesh = new THREE.InstancedMesh(baseGeo, birdMat, count);
  instMesh.castShadow = !isSoftwareGl;
  instMesh.receiveShadow = false;
  instMesh.frustumCulled = false;

  // 2 calm altitude strata: lower park/mid-skyline flock & high soaring flock
  const flockBands = [
    { alt: 36, spread: 8, radius: 56, speed: 9.8, dir: 1 as const },
    { alt: 74, spread: 12, radius: 92, speed: 11.4, dir: -1 as const },
  ];

  const plumageHex = ['#f0f2f6', '#e3e7ee', '#d2d9e3', '#606b7c', '#ece7dc'];
  const tempCol = new THREE.Color();

  const birds: BirdAgent[] = [];
  const probeOrigin = new THREE.Vector3();
  const downDir = new THREE.Vector3(0, -1, 0);
  const bvhHit: BvhRayHit = {
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    distance: 0,
    object: group,
  };

  for (let i = 0; i < count; i++) {
    // Cluster each flock gently along a shared arc rather than scattering randomly
    const flockId = i < Math.ceil(count * 0.56) ? 0 : 1;
    const band = flockBands[flockId];
    const baseArc = flockId === 0 ? 0.6 : 3.5;

    const angle = baseArc + (rand() - 0.5) * 1.15;
    const r = band.radius + (rand() - 0.5) * 16;
    const y = band.alt + (rand() - 0.5) * band.spread;
    const px = Math.cos(angle) * r;
    const pz = Math.sin(angle) * r;

    const tangentX = -Math.sin(angle) * band.dir;
    const tangentZ = Math.cos(angle) * band.dir;
    const heading = new THREE.Vector3(tangentX, 0, tangentZ).normalize();
    const cruiseSpeed = band.speed * (0.92 + rand() * 0.16);

    // Query grounded perch spots on Taman Medan Merdeka via three-mesh-bvh
    const perchAngle = rand() * Math.PI * 2;
    const perchR = 22 + rand() * 28;
    const perchX = Math.cos(perchAngle) * perchR;
    const perchZ = Math.sin(perchAngle) * perchR;
    let perchY = 0.44;

    probeOrigin.set(perchX, 24, perchZ);
    if (bvh.raycastObstacle(probeOrigin, downDir, 26, bvhHit)) {
      // Keep perches on low ledges/lawns rather than tall spires
      perchY = bvhHit.point.y < 7.0 ? bvhHit.point.y + 0.15 : 0.44;
    }

    const scale = 0.70 + rand() * 0.24;
    const startGliding = rand() > 0.45;

    birds.push({
      pos: new THREE.Vector3(px, y, pz),
      heading,
      speed: cruiseSpeed,
      avoidDir: new THREE.Vector3(),
      avoidWeight: 0,
      flockId,
      cruiseAlt: band.alt + (rand() - 0.5) * band.spread,
      cruiseRadius: band.radius + (rand() - 0.5) * 12,
      orbitDir: band.dir,
      cruiseSpeed,
      scale,
      wingPhase: rand() * Math.PI * 2,
      flapRate: 5.4 + rand() * 1.5, // Calm, realistic gull/egret wingbeat cadence
      flapAmp: startGliding ? 0.08 : 0.85,
      glideTimer: 1.5 + rand() * 3.5,
      isGliding: startGliding,
      bankAngle: 0,
      yawAngle: Math.atan2(heading.x, heading.z),
      perchPos: new THREE.Vector3(perchX, perchY, perchZ),
      perchYaw: rand() * Math.PI * 2,
      groundedBlend: 0,
      shelterThreshold: 0.30 + rand() * 0.38,
      restPhase: rand() * Math.PI * 2,
    });

    tempCol.set(plumageHex[Math.floor(rand() * plumageHex.length)]);
    instMesh.setColorAt(i, tempCol);
  }

  if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
  group.add(instMesh);

  // Reusable zero-GC scratch vectors
  const _sep = new THREE.Vector3();
  const _ali = new THREE.Vector3();
  const _coh = new THREE.Vector3();
  const _diff = new THREE.Vector3();
  const _desired = new THREE.Vector3();
  const _toPerch = new THREE.Vector3();
  const _tangent = new THREE.Vector3();
  const _avoidSide = new THREE.Vector3();
  const _lookAt = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _mat4 = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _bankQuat = new THREE.Quaternion();
  const _fwdAxis = new THREE.Vector3(0, 0, 1);
  const _scaleVec = new THREE.Vector3();

  let bvhCursor = 0;

  const update = (
    delta: number,
    elapsedSec: number,
    rainIntensity: number,
    snowIntensity: number,
    nightFactor: number
  ) => {
    const dt = Math.min(delta, 0.05);
    if (dt <= 0) return;

    const weatherStress = Math.max(rainIntensity * 1.05, snowIntensity * 0.92);
    const nightRoost = THREE.MathUtils.smoothstep(nightFactor, 0.72, 0.98) * 0.72;
    const shelterSignal = Math.max(weatherStress, nightRoost);

    // Gentle long-range BVH look-ahead raycasts (smooth early avoidance around skyscrapers)
    const probesPerFrame = Math.min(count, isSoftwareGl ? 4 : 6);
    for (let p = 0; p < probesPerFrame; p++) {
      const idx = (bvhCursor + p) % count;
      const b = birds[idx];
      if (b.groundedBlend > 0.65) continue;

      const lookAhead = 38.0;
      if (bvh.raycastObstacle(b.pos, b.heading, lookAhead, bvhHit)) {
        const proximity = 1.0 - bvhHit.distance / lookAhead;
        // Steer tangentially around the tower face instead of bouncing backwards
        _avoidSide.crossVectors(_up, bvhHit.normal);
        if (_avoidSide.lengthSq() < 0.01) {
          _avoidSide.set(-b.heading.z, 0, b.heading.x);
        }
        _avoidSide.normalize();
        // Pick whichever horizontal tangent matches current heading better
        if (_avoidSide.dot(b.heading) < 0) {
          _avoidSide.negate();
        }

        b.avoidDir
          .copy(bvhHit.normal)
          .multiplyScalar(0.55)
          .addScaledVector(_avoidSide, 0.85);
        b.avoidDir.y = Math.max(0.18, b.avoidDir.y + 0.25);
        b.avoidDir.normalize();
        b.avoidWeight = Math.max(b.avoidWeight, 0.45 + proximity * 0.95);
      }
    }
    bvhCursor = (bvhCursor + probesPerFrame) % count;

    const sepDistSq = 9.0 * 9.0;
    const neighborDistSq = 34.0 * 34.0;

    for (let i = 0; i < count; i++) {
      const b = birds[i];
      const wantsGround = shelterSignal > b.shelterThreshold;
      const prevYaw = b.yawAngle;

      if (wantsGround) {
        // === CALM SPIRAL DESCENT & PERCHING ===
        _toPerch.subVectors(b.perchPos, b.pos);
        const perchDist = _toPerch.length();

        if (perchDist < 1.1) {
          b.groundedBlend = THREE.MathUtils.damp(b.groundedBlend, 1.0, 4.0, dt);
          b.pos.lerp(b.perchPos, Math.min(1, dt * 4.5));
          b.speed = THREE.MathUtils.damp(b.speed, 0, 5.0, dt);
          b.bankAngle = THREE.MathUtils.damp(b.bankAngle, 0, 5.5, dt);
          b.flapAmp = THREE.MathUtils.damp(b.flapAmp, 0, 6.0, dt);

          // Calm subtle perched look-around (no erratic hopping)
          const restYaw = b.perchYaw + Math.sin(elapsedSec * 0.35 + b.restPhase) * 0.22;
          _quat.setFromAxisAngle(_up, restYaw);
          _scaleVec.setScalar(b.scale);
          _mat4.compose(b.pos, _quat, _scaleVec);
          instMesh.setMatrixAt(i, _mat4);

          wingStateArray[i * 3] = b.wingPhase;
          wingStateArray[i * 3 + 1] = b.flapAmp;
          wingStateArray[i * 3 + 2] = b.groundedBlend;
          continue;
        }

        b.groundedBlend = THREE.MathUtils.damp(
          b.groundedBlend,
          perchDist < 4.0 ? 0.42 : 0.0,
          3.2,
          dt
        );

        // Smooth glide descent direction with mild lateral spiral when high above perch
        _desired.copy(_toPerch).divideScalar(perchDist);
        if (perchDist > 12 && b.pos.y - b.perchPos.y > 6) {
          _tangent.set(-_desired.z * b.orbitDir, 0, _desired.x * b.orbitDir);
          _desired.addScaledVector(_tangent, 0.35);
          _desired.y = THREE.MathUtils.clamp(_desired.y, -0.34, 0.15);
        } else {
          _desired.y = THREE.MathUtils.clamp(_desired.y, -0.45, 0.1);
        }
        if (b.avoidWeight > 0.01) {
          _desired.addScaledVector(b.avoidDir, b.avoidWeight * 0.8);
          b.avoidWeight = THREE.MathUtils.damp(b.avoidWeight, 0, 2.2, dt);
        }
        _desired.normalize();

        // Smooth heading turn toward descent path
        const turnRate = perchDist < 10 ? 3.2 : 1.8;
        b.heading.lerp(_desired, 1 - Math.exp(-turnRate * dt)).normalize();
        const targetSpeed = Math.min(b.cruiseSpeed * 0.9, 2.6 + perchDist * 0.34);
        b.speed = THREE.MathUtils.damp(b.speed, targetSpeed, 2.5, dt);
        b.pos.addScaledVector(b.heading, b.speed * dt);
        if (b.pos.y < b.perchPos.y) b.pos.y = b.perchPos.y;

        // Gentle braking wingbeats only during final landing flare
        const flaring = perchDist < 9;
        const targetAmp = flaring ? 0.92 : 0.16;
        b.flapAmp = THREE.MathUtils.damp(b.flapAmp, targetAmp, 4.0, dt);
        b.wingPhase += dt * b.flapRate * (flaring ? 1.2 : 0.65);
      } else {
        // === GRACEFUL AERODYNAMIC BOIDS SOARING & FLAPPING ===
        const takingOff = b.groundedBlend > 0.08;
        b.groundedBlend = THREE.MathUtils.damp(b.groundedBlend, 0.0, 3.2, dt);

        _sep.set(0, 0, 0);
        _ali.set(0, 0, 0);
        _coh.set(0, 0, 0);
        let sepCount = 0;
        let neighborWeight = 0;

        for (let j = 0; j < count; j++) {
          if (i === j) continue;
          const other = birds[j];
          if (other.groundedBlend > 0.5) continue;

          _diff.subVectors(b.pos, other.pos);
          const dSq = _diff.lengthSq();
          if (dSq < 0.01 || dSq > neighborDistSq) continue;

          if (dSq < sepDistSq) {
            const dist = Math.sqrt(dSq);
            const push = (9.0 - dist) / 9.0; // Linear falloff prevents explosive bouncing
            _sep.addScaledVector(_diff, push / dist);
            sepCount++;
          }

          const w = other.flockId === b.flockId ? 1.0 : 0.18;
          _ali.addScaledVector(other.heading, w);
          _coh.addScaledVector(other.pos, w);
          neighborWeight += w;
        }

        // Start from current heading so birds preserve natural forward momentum
        _desired.copy(b.heading).multiplyScalar(2.4);

        if (sepCount > 0) {
          _sep.divideScalar(sepCount);
          _desired.addScaledVector(_sep, 1.35);
        }

        if (neighborWeight > 0) {
          _ali.divideScalar(neighborWeight);
          _desired.addScaledVector(_ali, 1.15);

          _coh.divideScalar(neighborWeight).sub(b.pos);
          const cohLen = _coh.length();
          if (cohLen > 0.01) {
            _desired.addScaledVector(_coh, Math.min(0.65, cohLen * 0.025) / cohLen);
          }
        }

        // Smooth circular thermal cruising around Taman Medan Merdeka & skyscrapers
        const radXZ = Math.hypot(b.pos.x, b.pos.z) || 1;
        _tangent.set((-b.pos.z / radXZ) * b.orbitDir, 0, (b.pos.x / radXZ) * b.orbitDir);
        _desired.addScaledVector(_tangent, 1.45);

        // Gentle radial corridor attraction (wide, lazy arcs)
        const radialErr = THREE.MathUtils.clamp((b.cruiseRadius - radXZ) * 0.028, -0.85, 0.85);
        _desired.x += (b.pos.x / radXZ) * radialErr;
        _desired.z += (b.pos.z / radXZ) * radialErr;

        // Keep wide berth from Monas spire core directly at (0, 0)
        if (radXZ < 24 && b.pos.y < 92) {
          const pushOut = (24 - radXZ) / 24;
          _desired.x += (b.pos.x / radXZ) * pushOut * 1.8;
          _desired.z += (b.pos.z / radXZ) * pushOut * 1.8;
        }

        // Gentle outer containment
        if (radXZ > 135) {
          const pullIn = Math.min(1.6, (radXZ - 135) * 0.05);
          _desired.x -= (b.pos.x / radXZ) * pullIn;
          _desired.z -= (b.pos.z / radXZ) * pullIn;
        }

        // Smooth altitude wave (lowers gradually in light rain)
        const targetAlt = Math.max(
          18,
          b.cruiseAlt - weatherStress * 14.0 + Math.sin(elapsedSec * 0.18 + i * 1.3) * 4.5
        );
        const altErr = THREE.MathUtils.clamp((targetAlt - b.pos.y) * 0.045, -0.32, 0.34);
        _desired.y += takingOff ? 0.52 : altErr;

        // Smooth BVH skyscraper avoidance steering
        if (b.avoidWeight > 0.01) {
          _desired.addScaledVector(b.avoidDir, b.avoidWeight * 1.65);
          b.avoidWeight = THREE.MathUtils.damp(b.avoidWeight, 0, 1.8, dt);
        }

        // Enforce realistic avian pitch bounds (±22° cruise, steeper only on takeoff)
        const horizLen = Math.hypot(_desired.x, _desired.z) || 0.001;
        const maxPitchSlope = takingOff ? 0.48 : 0.28;
        _desired.y = THREE.MathUtils.clamp(
          _desired.y,
          -horizLen * 0.24,
          horizLen * maxPitchSlope
        );
        _desired.normalize();

        // Smooth aerodynamic turn-rate damping (eliminates jitter & sudden snaps)
        const turnLambda = takingOff ? 2.6 : 1.35;
        b.heading.lerp(_desired, 1 - Math.exp(-turnLambda * dt)).normalize();

        // Subtle airspeed variation: slightly faster in shallow dives, slightly slower climbing
        const targetSpeed =
          b.cruiseSpeed * (1.0 - b.heading.y * 0.22 + (b.isGliding ? 0.06 : -0.02));
        b.speed = THREE.MathUtils.damp(b.speed, targetSpeed, 1.8, dt);
        b.pos.addScaledVector(b.heading, b.speed * dt);

        // Soft altitude floor/ceiling clamp (smoothly pitches up/down instead of bouncing)
        if (b.pos.y < 14) {
          b.pos.y = THREE.MathUtils.damp(b.pos.y, 16, 2.5, dt);
          b.heading.y = Math.max(b.heading.y, 0.08);
          b.heading.normalize();
        } else if (b.pos.y > 125) {
          b.pos.y = THREE.MathUtils.damp(b.pos.y, 122, 2.0, dt);
          b.heading.y = Math.min(b.heading.y, -0.05);
          b.heading.normalize();
        }

        // Authentic flap-burst vs. calm soaring glide cycle
        b.glideTimer -= dt;
        const climbing = b.heading.y > 0.08 || takingOff;
        if (climbing) {
          b.isGliding = false;
          b.glideTimer = Math.max(b.glideTimer, 0.9);
        } else if (b.glideTimer <= 0) {
          b.isGliding = !b.isGliding;
          // 2.2-4.2s of calm flapping, alternating with 3.0-5.8s of smooth gliding
          b.glideTimer = b.isGliding ? 3.0 + rand() * 2.8 : 1.8 + rand() * 1.8;
        }

        const targetFlapAmp = takingOff
          ? 1.05
          : b.isGliding
            ? 0.06
            : climbing
              ? 0.95
              : 0.78;
        b.flapAmp = THREE.MathUtils.damp(b.flapAmp, targetFlapAmp, 2.8, dt);

        // Only advance wing phase smoothly while actively flapping; settle near level when gliding
        if (b.flapAmp > 0.14) {
          b.wingPhase += dt * b.flapRate * (climbing ? 1.15 : 0.96);
        } else {
          // Gently relax phase toward level dihedral (0 mod 2PI) while gliding
          const mod = ((b.wingPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const nearestZero = mod > Math.PI ? Math.PI * 2 : 0;
          b.wingPhase += (nearestZero - mod) * Math.min(1, dt * 3.0);
        }
      }

      // Compute smooth aerodynamic yaw turn rate -> natural banking roll
      const currYaw = Math.atan2(b.heading.x, b.heading.z);
      let dYaw = currYaw - prevYaw;
      if (dYaw > Math.PI) dYaw -= Math.PI * 2;
      if (dYaw < -Math.PI) dYaw += Math.PI * 2;
      b.yawAngle = currYaw;

      const yawRate = dYaw / dt;
      const targetBank = THREE.MathUtils.clamp(-yawRate * 0.65, -0.58, 0.58);
      b.bankAngle = THREE.MathUtils.damp(b.bankAngle, targetBank, 3.4, dt);

      _lookAt.copy(b.pos).add(b.heading);
      _mat4.lookAt(_lookAt, b.pos, _up);
      _quat.setFromRotationMatrix(_mat4);
      _bankQuat.setFromAxisAngle(_fwdAxis, b.bankAngle);
      _quat.multiply(_bankQuat);

      _scaleVec.setScalar(b.scale);
      _mat4.compose(b.pos, _quat, _scaleVec);
      instMesh.setMatrixAt(i, _mat4);

      wingStateArray[i * 3] = b.wingPhase;
      wingStateArray[i * 3 + 1] = b.flapAmp;
      wingStateArray[i * 3 + 2] = b.groundedBlend;
    }

    instMesh.instanceMatrix.needsUpdate = true;
    wingStateAttr.needsUpdate = true;
  };

  const getFlockState = (outCenter: THREE.Vector3): number => {
    outCenter.set(0, 0, 0);
    let airborne = 0;
    for (let i = 0; i < count; i++) {
      outCenter.add(birds[i].pos);
      if (birds[i].groundedBlend < 0.5) airborne++;
    }
    if (count > 0) outCenter.divideScalar(count);
    return count > 0 ? airborne / count : 0;
  };

  // Run one initial layout step so birds are positioned cleanly on frame 0
  update(0.016, 0, 0, 0, 0);

  return {
    group,
    update,
    getFlockState,
    dispose: () => {
      baseGeo.dispose();
      birdMat.dispose();
    },
  };
}
