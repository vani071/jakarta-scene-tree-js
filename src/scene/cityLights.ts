import * as THREE from 'three';
import type { SharedAtmosphereUniforms } from './types';

export interface CityLightsBundle {
  group: THREE.Group;
  update: (
    windowGlow: number,
    elapsedSec: number,
    precipIntensity: number
  ) => void;
  dispose: () => void;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createCityLights(
  sharedUniforms: SharedAtmosphereUniforms,
  isSoftwareGl: boolean
): CityLightsBundle {
  const group = new THREE.Group();
  group.name = 'JakartaCityLights';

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

  const rand = createSeededRandom(7731945);
  const pixelRatio = isSoftwareGl ? 1.0 : Math.min(window.devicePixelRatio, 2);

  const glowUniform = { value: 0.0 };
  const mistBoostUniform = { value: 0.0 };

  // === 1. REAL DYNAMIC NON-SHADOW POINT LIGHTS FOR MONAS, POOLS & BOULEVARD CORNERS ===
  interface DynamicLight {
    light: THREE.PointLight;
    baseIntensity: number;
    flickerAmp?: number;
    flickerFreq?: number;
  }

  const dynamicLights: DynamicLight[] = [];
  const addAccentLight = (
    color: string,
    x: number,
    y: number,
    z: number,
    baseIntensity: number,
    distance: number,
    decay = 1.5,
    flickerAmp = 0,
    flickerFreq = 0
  ) => {
    const light = new THREE.PointLight(color, 0, distance, decay);
    light.position.set(x, y, z);
    group.add(light);
    dynamicLights.push({ light, baseIntensity, flickerAmp, flickerFreq });
  };

  // Monas 24K golden flame aura & courtyard marble floodlight bounce
  addAccentLight('#ffbb42', 0, 82, 0, 32, 95, 1.55, 0.06, 3.1);
  addAccentLight('#ffd696', 0, 14, 0, 20, 68, 1.65);

  // Twin reflecting pool warm accent wash illuminating fountains & palm fronds
  addAccentLight('#ffcf86', 0, 7.5, 35, 24, 46, 1.65);
  addAccentLight('#ffcf86', 0, 7.5, -35, 24, 46, 1.65);

  // 4 Medan Merdeka boulevard intersection sodium/amber city lights
  addAccentLight('#ffaa4d', -66, 13, 66, 40, 86, 1.55);
  addAccentLight('#ffaa4d', 66, 13, 66, 40, 86, 1.55);
  addAccentLight('#ffaa4d', -66, 13, -66, 40, 86, 1.55);
  addAccentLight('#ffaa4d', 66, 13, -66, 40, 86, 1.55);

  // === 2. WARM GROUND LIGHT POOLS + VOLUMETRIC HALOS FOR ALL STREETLAMPS & PARK LAMPS ===
  const lampSites: Array<{ x: number; z: number; groundY: number; bulbY: number; radius: number }> = [];

  // Boulevard streetlamps (matching cityEnvironment.ts coordinates)
  for (let c = -130; c <= 130; c += 18) {
    if (Math.abs(c) < 62) {
      lampSites.push(
        { x: c, z: 73.2, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: c, z: -73.2, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: 73.2, z: c, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: -73.2, z: c, groundY: 0.09, bulbY: 5.7, radius: 10.5 }
      );
    } else {
      lampSites.push(
        { x: c, z: 73.2, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: c, z: 57.8, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: c, z: -73.2, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: c, z: -57.8, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: 73.2, z: c, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: 57.8, z: c, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: -73.2, z: c, groundY: 0.09, bulbY: 5.7, radius: 10.5 },
        { x: -57.8, z: c, groundY: 0.09, bulbY: 5.7, radius: 10.5 }
      );
    }
  }
  for (let z = 82; z <= 180; z += 18) {
    lampSites.push(
      { x: -8.5, z, groundY: 0.09, bulbY: 5.7, radius: 11.0 },
      { x: 8.5, z, groundY: 0.09, bulbY: 5.7, radius: 11.0 }
    );
  }

  // Taman Medan Merdeka heritage park lamps (matching monasMonument.ts coordinates)
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    lampSites.push(
      { x: Math.cos(a) * 23.6, z: Math.sin(a) * 23.6, groundY: 0.42, bulbY: 4.59, radius: 8.2 },
      { x: Math.cos(a) * 43.8, z: Math.sin(a) * 43.8, groundY: 0.42, bulbY: 4.59, radius: 8.2 }
    );
  }
  for (let d = 26; d <= 52; d += 12) {
    lampSites.push(
      { x: -7.2, z: d, groundY: 0.42, bulbY: 4.59, radius: 8.4 },
      { x: 7.2, z: d, groundY: 0.42, bulbY: 4.59, radius: 8.4 },
      { x: -7.2, z: -d, groundY: 0.42, bulbY: 4.59, radius: 8.4 },
      { x: 7.2, z: -d, groundY: 0.42, bulbY: 4.59, radius: 8.4 },
      { x: d, z: -7.2, groundY: 0.42, bulbY: 4.59, radius: 8.4 },
      { x: d, z: 7.2, groundY: 0.42, bulbY: 4.59, radius: 8.4 },
      { x: -d, z: -7.2, groundY: 0.42, bulbY: 4.59, radius: 8.4 },
      { x: -d, z: 7.2, groundY: 0.42, bulbY: 4.59, radius: 8.4 }
    );
  }

  // Soft additive ground light pools under every lamp
  const poolGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  poolGeo.rotateX(-Math.PI / 2);

  const poolMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: {
        uGlow: glowUniform,
        uWetBoost: sharedUniforms.uRainWetness,
      },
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
        uniform float uGlow;
        uniform float uWetBoost;
        varying vec2 vUv;

        void main() {
          if (uGlow <= 0.01) discard;
          float r = length(vUv - 0.5) * 2.0;
          if (r > 1.0) discard;
          float falloff = exp(-r * r * 3.8) * (1.0 - smoothstep(0.65, 1.0, r));
          vec3 col = mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.88, 0.64), exp(-r * r * 6.0));
          float alpha = falloff * uGlow * (0.17 + 0.09 * uWetBoost);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
    })
  );

  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, lampSites.length);
  poolInst.renderOrder = 2;
  const dummy = new THREE.Object3D();
  lampSites.forEach((s, i) => {
    dummy.position.set(s.x, s.groundY, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.radius * 2, 1, s.radius * 2);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  });
  poolInst.instanceMatrix.needsUpdate = true;
  poolInst.computeBoundingSphere();
  group.add(poolInst);

  // === 3. VOLUMETRIC MONAS ARCHITECTURAL UPLIGHT BEAMS (4 SOFT CORNERS) ===
  const beamGeo = trackGeo(new THREE.CylinderGeometry(2.6, 0.45, 58, 18, 1, true));
  beamGeo.translate(0, 29, 0);
  const beamMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uGlow: glowUniform,
        uMistBoost: mistBoostUniform,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uGlow;
        uniform float uMistBoost;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;

        void main() {
          if (uGlow <= 0.01) discard;
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          // Soft edges perpendicular to view ray so cone never looks like hard geometry
          float ndv = clamp(abs(dot(normalize(vWorldNormal), viewDir)), 0.0, 1.0);
          float edgeSoft = ndv > 0.0001 ? pow(ndv, 1.65) : 0.0;
          float invY = clamp(1.0 - vUv.y, 0.0, 1.0);
          float vFade = smoothstep(0.0, 0.14, vUv.y) * (invY > 0.0001 ? pow(invY, 1.75) : 0.0);
          vec3 col = mix(vec3(1.0, 0.80, 0.44), vec3(1.0, 0.94, 0.78), vUv.y);
          float alpha = edgeSoft * vFade * uGlow * (0.032 + 0.032 * uMistBoost);
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
    })
  );

  const beamCorners: Array<[number, number]> = [
    [-12.5, -12.5],
    [12.5, -12.5],
    [-12.5, 12.5],
    [12.5, 12.5],
  ];
  const beamTarget = new THREE.Vector3(0, 56, 0);
  const upVec = new THREE.Vector3(0, 1, 0);
  beamCorners.forEach(([bx, bz]) => {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(bx, 0.8, bz);
    const dir = beamTarget.clone().sub(beam.position).normalize();
    beam.quaternion.setFromUnitVectors(upVec, dir);
    beam.renderOrder = 4;
    group.add(beam);
  });

  // === 4. GPU CITY LIGHT BLOOM SPRITES: LAMP HALOS + MONAS FLAME + DISTANT JAKARTA METROPOLIS ===
  const spritePos: number[] = [];
  const spriteCol: number[] = [];
  const spriteParam: number[] = []; // x: size, y: twinklePhase, z: isBeacon

  const pushSprite = (
    x: number,
    y: number,
    z: number,
    r: number,
    g: number,
    b: number,
    size: number,
    phase: number,
    isBeacon = 0
  ) => {
    spritePos.push(x, y, z);
    spriteCol.push(r, g, b);
    spriteParam.push(size, phase, isBeacon);
  };

  // Streetlamp & park lamp atmospheric halos
  lampSites.forEach((s) => {
    const warmShift = (rand() - 0.5) * 0.08;
    pushSprite(
      s.x,
      s.bulbY,
      s.z,
      1.0,
      0.80 + warmShift,
      0.46 + warmShift * 0.5,
      s.bulbY > 5.0 ? 2.8 : 2.2,
      rand() * 100.0,
      0
    );
  });

  // Monas golden flame subtle aura & upper observation deck corner spotlights
  pushSprite(0, 80.5, 0, 1.0, 0.78, 0.34, 4.8, 1.5, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    pushSprite(Math.cos(a) * 5.2, 65.5, Math.sin(a) * 5.2, 1.0, 0.88, 0.64, 1.8, i * 3.1, 0);
  }

  // Hero skyscraper spire aviation beacons & crown glow nodes
  const spireBeacons: Array<[number, number, number]> = [
    [-28, 146, -94],
    [28, 108, -96],
    [-64, 103, -92],
    [98, 91, -96],
    [-92, 131, -32],
    [-92, 97, 42],
    [92, 107, -34],
    [118, 121, -14],
    [-84, 93, 92],
  ];
  spireBeacons.forEach(([sx, sy, sz], idx) => {
    pushSprite(sx, sy, sz, 1.0, 0.22, 0.16, 4.4, idx * 1.7, 1.0);
  });

  // Sprawling distant Jakarta metropolitan city lights (arterial avenues, intersections & horizon sparkle)
  const distantCount = isSoftwareGl ? 650 : 1750;
  for (let i = 0; i < distantCount; i++) {
    let lx: number;
    let lz: number;
    let ly: number;

    const kindRoll = rand();
    if (kindRoll < 0.32) {
      // Glowing major arterial corridors extending outward from Medan Merdeka
      const axis = Math.floor(rand() * 4);
      const dist = 115 + rand() * 365;
      const side = (rand() > 0.5 ? 1 : -1) * (5.5 + rand() * 4.5);
      if (axis === 0) {
        lx = side;
        lz = dist; // South Thamrin / Sudirman corridor
      } else if (axis === 1) {
        lx = dist * (rand() > 0.5 ? 1 : -1);
        lz = 65.5 + side;
      } else if (axis === 2) {
        lx = dist * (rand() > 0.5 ? 1 : -1);
        lz = -65.5 + side;
      } else {
        lx = (rand() > 0.5 ? 65.5 : -65.5) + side;
        lz = dist * (rand() > 0.5 ? 1 : -1);
      }
      ly = 3.5 + rand() * 2.5;
    } else {
      // Dense sprawling metropolitan ring of urban street & tower lights fading into horizon fog
      const angle = rand() * Math.PI * 2;
      const rad = 128 + Math.pow(rand(), 0.72) * 370;
      lx = Math.cos(angle) * rad;
      lz = Math.sin(angle) * rad;
      ly = rand() < 0.7 ? 1.8 + rand() * 4.5 : 8.0 + rand() * 26.0;
    }

    const colRoll = rand();
    let cr = 1.0;
    let cg = 0.78;
    let cb = 0.44;
    let sz = 2.6 + rand() * 2.8;

    if (colRoll < 0.54) {
      // Warm sodium vapor / golden street lighting
      cr = 1.0;
      cg = 0.72 + rand() * 0.14;
      cb = 0.34 + rand() * 0.14;
    } else if (colRoll < 0.78) {
      // Crisp white LED avenues & commercial towers
      cr = 0.92;
      cg = 0.95;
      cb = 1.0;
    } else if (colRoll < 0.90) {
      // Warm orange-amber urban signage & boulevards
      cr = 1.0;
      cg = 0.54;
      cb = 0.22;
    } else if (colRoll < 0.96) {
      // Subtle Jakarta cyan/emerald architectural tower accent
      cr = 0.42;
      cg = 0.86;
      cb = 1.0;
      sz *= 1.15;
    } else {
      // Ruby traffic intersections & distant rooftop beacons
      cr = 1.0;
      cg = 0.26;
      cb = 0.2;
    }

    pushSprite(lx, ly, lz, cr, cg, cb, sz, rand() * 100.0, colRoll >= 0.96 ? 0.5 : 0.0);
  }

  const spriteGeo = trackGeo(new THREE.BufferGeometry());
  spriteGeo.setAttribute('position', new THREE.Float32BufferAttribute(spritePos, 3));
  spriteGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(spriteCol, 3));
  spriteGeo.setAttribute('aParam', new THREE.Float32BufferAttribute(spriteParam, 3));

  const spriteMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: sharedUniforms.uTime,
        uGlow: glowUniform,
        uMistBoost: mistBoostUniform,
        uFogDensity: sharedUniforms.uFogDensity,
        uPixelRatio: { value: pixelRatio },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute vec3 aParam;

        uniform float uTime;
        uniform float uGlow;
        uniform float uMistBoost;
        uniform float uFogDensity;
        uniform float uPixelRatio;

        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vColor = aColor;
          vec4 mvPos = viewMatrix * modelMatrix * vec4(position, 1.0);
          float dist = max(6.0, -mvPos.z);

          float twinkle = 0.88 + 0.12 * sin(uTime * 2.2 + aParam.y);
          float beaconPulse = aParam.z > 0.75
            ? (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 2.4 + aParam.y)))
            : (aParam.z > 0.25 ? (0.65 + 0.35 * sin(uTime * 1.8 + aParam.y)) : twinkle);

          float fogFade = exp(-dist * (0.0013 + uFogDensity * 0.55));
          float sizeScale = aParam.x * (1.0 + uMistBoost * 0.24);
          gl_PointSize = clamp((sizeScale * 220.0 * uPixelRatio) / dist, 2.0, 38.0);
          vAlpha = uGlow * beaconPulse * fogFade * (0.48 + 0.16 * uMistBoost);

          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 p = gl_PointCoord - 0.5;
          float r = length(p) * 2.0;
          if (r > 1.0) discard;

          // Bright incandescent core + wide soft atmospheric bloom halo
          float core = exp(-r * r * 16.0);
          float halo = exp(-r * r * 3.4) * 0.42;
          float shape = (core + halo) * (1.0 - smoothstep(0.75, 1.0, r));
          vec3 col = mix(vColor, vec3(1.0, 0.98, 0.94), core * 0.55);
          float alpha = shape * vAlpha;
          if (alpha < 0.003) discard;
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
    })
  );

  const citySprites = new THREE.Points(spriteGeo, spriteMat);
  citySprites.frustumCulled = false;
  citySprites.renderOrder = 4;
  group.add(citySprites);

  const update = (windowGlow: number, elapsedSec: number, precipIntensity: number) => {
    const g = THREE.MathUtils.clamp(windowGlow, 0, 1);
    glowUniform.value = g;
    mistBoostUniform.value = THREE.MathUtils.clamp(precipIntensity, 0, 1);

    const visible = g > 0.01;
    poolInst.visible = visible;
    citySprites.visible = visible;
    beamMat.visible = visible;

    for (let i = 0; i < dynamicLights.length; i++) {
      const entry = dynamicLights[i];
      const mod =
        entry.flickerAmp && entry.flickerFreq
          ? 1.0 + Math.sin(elapsedSec * entry.flickerFreq) * entry.flickerAmp
          : 1.0;
      entry.light.intensity = entry.baseIntensity * g * mod;
    }
  };

  return {
    group,
    update,
    dispose: () => {
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
