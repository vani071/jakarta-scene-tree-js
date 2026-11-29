import * as THREE from 'three';
import type { SharedAtmosphereUniforms } from './types';

export interface BlowingDebrisBundle {
  mesh: THREE.Mesh;
  update: (
    delta: number,
    elapsedSec: number,
    rainIntensity: number,
    snowIntensity: number,
    cameraPos: THREE.Vector3
  ) => number;
  dispose: () => void;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * GPU-instanced subtle blowing-debris particle system (leaves, windblown dust motes,
 * and fluttering paper slips) triggered smoothly during high-wind weather conditions.
 * Runs in a single instanced draw call with camera-centered wrapping and monotonic
 * wind-phase advection so weather transitions never stutter or jump.
 */
export function createBlowingDebris(
  sharedUniforms: SharedAtmosphereUniforms,
  isSoftwareGl: boolean
): BlowingDebrisBundle {
  const rand = createSeededRandom(20261204);
  const count = isSoftwareGl ? 110 : 280;

  const boxWidth = 138;
  const boxHeight = 36;

  // 2x2 subdivided quad so fluttering paper slips and leaves can gently curl in 3D
  const baseQuad = new THREE.PlaneGeometry(1, 1, 2, 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;
  baseQuad.dispose();

  const offsets = new Float32Array(count * 3);
  // aSpec: x = type (0 = leaf, 1 = dust mote, 2 = paper slip), y = baseScale, z = speedFactor, w = seed
  const specs = new Float32Array(count * 4);
  // aColor: per-particle base albedo tint
  const colors = new Float32Array(count * 3);

  const leafPalette = [
    new THREE.Color('#5a7c3a'),
    new THREE.Color('#6f8b3c'),
    new THREE.Color('#8e7a3a'),
    new THREE.Color('#9f6e34'),
    new THREE.Color('#4b6b33'),
  ];
  const dustPalette = [
    new THREE.Color('#bfb4a2'),
    new THREE.Color('#c9c0b0'),
    new THREE.Color('#a8a095'),
  ];
  const paperPalette = [
    new THREE.Color('#e8e3d6'),
    new THREE.Color('#dad4c6'),
    new THREE.Color('#efeae0'),
  ];

  for (let i = 0; i < count; i++) {
    const r = rand();
    let kind: number;
    let scale: number;
    let speed: number;
    let maxY: number;
    let col: THREE.Color;

    if (r < 0.52) {
      // Type 0: Tropical foliage leaves (Taman Medan Merdeka & boulevard trees)
      kind = 0;
      scale = 0.22 + rand() * 0.22;
      speed = 0.85 + rand() * 0.55;
      maxY = 18.0;
      col = leafPalette[Math.floor(rand() * leafPalette.length)];
    } else if (r < 0.86) {
      // Type 1: Fine windblown street dust wisps (low & brisk)
      kind = 1;
      scale = 0.28 + rand() * 0.36;
      speed = 1.15 + rand() * 0.65;
      maxY = 11.5;
      col = dustPalette[Math.floor(rand() * dustPalette.length)];
    } else {
      // Type 2: Fluttering paper slips caught in skyscraper canyon drafts
      kind = 2;
      scale = 0.24 + rand() * 0.16;
      speed = 0.78 + rand() * 0.48;
      maxY = boxHeight - 2.0;
      col = paperPalette[Math.floor(rand() * paperPalette.length)];
    }

    offsets[i * 3] = (rand() - 0.5) * boxWidth;
    offsets[i * 3 + 1] = 0.4 + rand() * maxY;
    offsets[i * 3 + 2] = (rand() - 0.5) * boxWidth;

    specs[i * 4] = kind;
    specs[i * 4 + 1] = scale;
    specs[i * 4 + 2] = speed;
    specs[i * 4 + 3] = rand();

    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  geo.setAttribute('aSpec', new THREE.InstancedBufferAttribute(specs, 4));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geo.instanceCount = count;

  const uWindTime = { value: 0.0 };
  const uWindIntensity = { value: 0.0 };
  const uGustFactor = { value: 0.0 };
  const uCameraPos = { value: new THREE.Vector3() };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uWindTime,
      uWindIntensity,
      uGustFactor,
      uCameraPos,
      uBoxSize: { value: new THREE.Vector3(boxWidth, boxHeight, boxWidth) },
      uSkyHorizon: sharedUniforms.uSkyHorizon,
      uSunColor: sharedUniforms.uSunColor,
      uCityGlow: sharedUniforms.uCityGlow,
      uNightFactor: sharedUniforms.uNightFactor,
      uFogColor: sharedUniforms.uFogColor,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute vec4 aSpec;
      attribute vec3 aColor;

      uniform float uWindTime;
      uniform float uWindIntensity;
      uniform float uGustFactor;
      uniform vec3 uCameraPos;
      uniform vec3 uBoxSize;

      varying vec2 vUv;
      varying float vKind;
      varying float vFade;
      varying float vSeed;
      varying float vShade;
      varying vec3 vTint;
      varying vec3 vWorldPos;

      mat3 rotAxisAngle(vec3 axis, float a) {
        float c = cos(a);
        float s = sin(a);
        float oc = 1.0 - c;
        return mat3(
          oc * axis.x * axis.x + c,           oc * axis.x * axis.y - axis.z * s,  oc * axis.z * axis.x + axis.y * s,
          oc * axis.x * axis.y + axis.z * s,  oc * axis.y * axis.y + c,           oc * axis.y * axis.z - axis.x * s,
          oc * axis.z * axis.x - axis.y * s,  oc * axis.y * axis.z + axis.x * s,  oc * axis.z * axis.z + c
        );
      }

      void main() {
        vUv = uv;
        float kind = aSpec.x;
        float scale = aSpec.y;
        float speed = aSpec.z;
        float seed = aSpec.w;

        vKind = kind;
        vSeed = seed;
        vTint = aColor;

        // Prevailing storm wind aligned with foliageWind & slanted monsoon rain
        vec2 windDir = normalize(vec2(0.84, 0.54));
        vec2 windPerp = vec2(-windDir.y, windDir.x);

        float t = uWindTime * speed;
        float travel = t * (8.5 + uGustFactor * 3.8);
        float swirlPhase = t * (1.35 + seed * 1.15) + seed * 41.2;

        // Advect along wind with turbulent lateral eddies & gentle updraft arcs
        vec3 p = aOffset;
        p.xz += windDir * travel;
        p.xz += windPerp * (sin(swirlPhase) * (1.8 + kind * 0.65) + cos(swirlPhase * 0.47 + aOffset.y * 0.25) * 1.1);

        float liftAmp = kind > 1.5 ? 2.4 : (kind < 0.5 ? 1.55 : 0.75);
        p.y += sin(swirlPhase * 0.85 + seed * 17.0) * liftAmp
             + cos(swirlPhase * 0.37) * (liftAmp * 0.45)
             + uGustFactor * (kind > 1.5 ? 1.9 : 0.85);

        // Endless camera-centered wrap in XZ, bounded wrap in Y
        vec2 halfXZ = uBoxSize.xz * 0.5;
        vec3 worldCenter;
        worldCenter.x = mod(p.x - uCameraPos.x + halfXZ.x, uBoxSize.x) - halfXZ.x + uCameraPos.x;
        worldCenter.z = mod(p.z - uCameraPos.z + halfXZ.y, uBoxSize.z) - halfXZ.y + uCameraPos.z;
        worldCenter.y = mod(p.y, uBoxSize.y) + 0.35;

        // Local quad shaping + 3D flutter / billboard orientation
        vec3 localPos = position;
        float shade = 0.85;

        if (kind > 0.5 && kind < 1.5) {
          // Type 1: Dust mote — wind-aligned translucent wisp billboarded toward camera
          vec3 wind3 = normalize(vec3(windDir.x, 0.08 * sin(swirlPhase), windDir.y));
          vec3 toCam = normalize(cameraPosition - worldCenter);
          vec3 rawUp = cross(wind3, toCam);
          vec3 upAxis = length(rawUp) > 0.001 ? normalize(rawUp) : vec3(0.0, 1.0, 0.0);

          float lenScale = scale * (1.85 + uGustFactor * 0.65);
          float thickScale = scale * 0.62;
          localPos = wind3 * (position.x * lenScale) + upAxis * (position.y * thickScale);
          shade = 0.92;
        } else {
          // Type 0 (Leaf) or Type 2 (Paper slip): 3D fluttering & tumbling card
          float aspect = kind > 1.5 ? 1.38 : 0.68;
          vec3 card = vec3(position.x * scale, position.y * scale * aspect, 0.0);

          // Gentle aerodynamic bend / flutter across the card surface
          float flutterFreq = kind > 1.5 ? 6.2 : 4.8;
          float curl = sin((uv.x - 0.5) * 3.14159 + t * flutterFreq + seed * 19.0);
          card.z += curl * scale * (kind > 1.5 ? 0.24 : 0.16);

          // Smooth 3D tumbling around a deterministic oblique spin axis
          vec3 spinAxis = normalize(vec3(
            0.35 + sin(seed * 19.3) * 0.65,
            0.55 + cos(seed * 11.7) * 0.45,
            0.25 + sin(seed * 29.1) * 0.65
          ));
          float spinAngle = t * (2.6 + seed * 3.1) + seed * 6.2831;
          float wobbleAngle = sin(t * 1.9 + seed * 13.0) * 1.1;
          mat3 rot = rotAxisAngle(spinAxis, spinAngle) * rotAxisAngle(vec3(0.0, 1.0, 0.0), wobbleAngle);
          localPos = rot * card;

          // Subtle catchlight variation as the tumbling face turns toward sky/sun
          vec3 faceNormal = rot * vec3(0.0, 0.0, 1.0);
          shade = 0.62 + 0.38 * abs(dot(faceNormal, normalize(vec3(0.35, 0.85, 0.25))));
        }

        vec3 displaced = worldCenter + localPos;
        vWorldPos = displaced;
        vShade = shade;

        float camDist = length(cameraPosition - displaced);
        float nearFade = smoothstep(3.2, 10.5, camDist);
        float farFade = 1.0 - smoothstep(42.0, 74.0, camDist);
        float groundFade = smoothstep(0.15, 1.4, displaced.y);
        // Thin out particle count progressively as wind ramps up
        float activeMask = smoothstep(seed - 0.12, seed + 0.08, clamp(uWindIntensity * 1.12, 0.0, 1.0));
        vFade = nearFade * farFade * groundFade * activeMask;

        gl_Position = projectionMatrix * viewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uWindIntensity;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uCityGlow;
      uniform float uNightFactor;
      uniform vec3 uFogColor;

      varying vec2 vUv;
      varying float vKind;
      varying float vFade;
      varying float vSeed;
      varying float vShade;
      varying vec3 vTint;
      varying vec3 vWorldPos;

      void main() {
        if (vFade <= 0.004 || uWindIntensity <= 0.004) discard;

        vec2 p = vUv * 2.0 - 1.0; // [-1, 1]
        float alpha = 0.0;
        vec3 col = vTint;

        if (vKind < 0.5) {
          // Type 0: Organic pointed leaf silhouette with subtle central vein
          float taper = max(0.001, 1.0 - p.x * p.x);
          float halfWidth = 0.68 * sqrt(taper) * (0.85 + 0.15 * cos(p.x * 2.2));
          float edge = abs(p.y) - halfWidth;
          if (edge > 0.06 || abs(p.x) > 0.98) discard;

          float mask = smoothstep(0.06, -0.08, edge) * smoothstep(0.98, 0.84, abs(p.x));
          float vein = exp(-abs(p.y) * 18.0) * 0.16;
          col = vTint * (0.88 + vein);
          alpha = mask * 0.78;
        } else if (vKind < 1.5) {
          // Type 1: Soft windblown dust wisp
          float r2 = p.x * p.x * 0.85 + p.y * p.y * 1.45;
          if (r2 > 1.0) discard;
          float soft = exp(-r2 * 3.8) * (1.0 - smoothstep(0.65, 1.0, r2));
          col = mix(vTint, uFogColor, 0.35);
          alpha = soft * (0.14 + 0.12 * vSeed);
        } else {
          // Type 2: Crisp fluttering paper slip with subtle center fold shading
          float edgeX = smoothstep(0.96, 0.82, abs(p.x));
          float edgeY = smoothstep(0.96, 0.82, abs(p.y));
          float mask = edgeX * edgeY;
          if (mask < 0.02) discard;

          float crease = 0.94 + 0.06 * sign(p.x) * smoothstep(0.0, 0.25, abs(p.x));
          col = vTint * crease;
          alpha = mask * 0.72;
        }

        // Blend day/night ambient lighting + warm Monas / streetlamp catchlight at night
        float monasGlow = exp(-length(vWorldPos.xz) * 0.026) * smoothstep(64.0, 4.0, vWorldPos.y);
        vec3 dayLight = mix(vec3(0.86, 0.9, 0.95), uSunColor * 0.65 + uSkyHorizon * 0.45, 0.45);
        vec3 nightLight = mix(vec3(0.28, 0.35, 0.46), uCityGlow * 0.85, 0.38 + monasGlow * 0.48);
        vec3 lightTint = mix(dayLight, nightLight, uNightFactor);

        // Keep brightness safely below HDR bloom threshold so debris never glows unnaturally
        vec3 finalCol = clamp(col * lightTint * vShade, 0.0, 0.92);
        float finalAlpha = alpha * vFade * smoothstep(0.02, 0.42, uWindIntensity);
        if (finalAlpha < 0.006) discard;

        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'BlowingDebrisParticles';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;

  let windIntensity = 0;
  let windTime = 0;

  const update = (
    delta: number,
    elapsedSec: number,
    rainIntensity: number,
    snowIntensity: number,
    cameraPos: THREE.Vector3
  ): number => {
    // High-wind trigger: activates smoothly during gusty rainstorms or brisk snow squalls,
    // and fades away completely during calm clear skies.
    const stormDrive = Math.max(rainIntensity, snowIntensity * 0.78);
    const targetBaseWind = smoothstep(0.22, 0.82, stormDrive);

    // Periodic natural wind gusts so debris surges & ebbs organically
    const gustWave =
      0.58 +
      0.42 * (0.62 * Math.sin(elapsedSec * 0.43 + 0.5) + 0.38 * Math.sin(elapsedSec * 1.07 + 2.1));
    const targetWind = targetBaseWind * (0.68 + 0.32 * gustWave);

    if (delta === 0) {
      windIntensity = targetWind;
    } else {
      windIntensity = THREE.MathUtils.damp(windIntensity, targetWind, 1.85, delta);
    }
    if (windIntensity < 0.004) windIntensity = 0;

    // Monotonic wind-phase integration (zero jumping when toggling weather)
    if (windIntensity > 0) {
      windTime += delta * (0.55 + windIntensity * 1.45);
    }

    uWindTime.value = windTime;
    uWindIntensity.value = windIntensity;
    uGustFactor.value = windIntensity * gustWave;
    uCameraPos.value.copy(cameraPos);

    mesh.visible = windIntensity > 0.008;
    return windIntensity;
  };

  return {
    mesh,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
