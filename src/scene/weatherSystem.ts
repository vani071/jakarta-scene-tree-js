import * as THREE from 'three';
import { createBlowingDebris } from './blowingDebris';
import type { ActiveWeatherKind, SharedAtmosphereUniforms, WeatherMode } from './types';

export interface WeatherState {
  mode: WeatherMode;
  rainIntensity: number;
  snowIntensity: number;
  windIntensity: number;
  wetness: number;
  snowCover: number;
  activeKind: ActiveWeatherKind;
}

export interface WeatherSystemBundle {
  group: THREE.Group;
  state: WeatherState;
  setMode: (mode: WeatherMode) => void;
  update: (
    delta: number,
    elapsedSec: number,
    hour: number,
    cameraPos: THREE.Vector3
  ) => WeatherState;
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
 * Evaluates time-of-day automatic weather schedule:
 * - Late afternoon / evening tropical monsoon shower (15:30 - 20:45)
 * - Peaceful late-night / pre-dawn snowfall (00:30 - 05:30)
 * - Clear skies during bright morning, midday, and early night
 */
function evaluateAutoWeather(hour: number): { rain: number; snow: number } {
  const h = ((hour % 24) + 24) % 24;
  const rain =
    smoothstep(15.3, 16.5, h) * (1.0 - smoothstep(19.6, 20.9, h));
  const snow =
    smoothstep(0.4, 1.5, h) * (1.0 - smoothstep(4.5, 5.6, h));
  return { rain, snow };
}

export function createWeatherSystem(
  sharedUniforms: SharedAtmosphereUniforms,
  isSoftwareGl: boolean
): WeatherSystemBundle {
  const group = new THREE.Group();
  group.name = 'WeatherParticleSystem';

  const rand = createSeededRandom(20261129);
  const camPosUniform = { value: new THREE.Vector3() };
  const rainIntensityUniform = { value: 0.0 };
  const snowIntensityUniform = { value: 0.0 };

  const boxWidth = 210;
  const boxHeight = 135;

  // === 1. GPU INSTANCED RAIN STREAKS (VELOCITY-ALIGNED BILLBOARD QUADS) ===
  const rainCount = isSoftwareGl ? 1500 : 4200;
  const baseRainQuad = new THREE.PlaneGeometry(1, 1);
  const rainGeo = new THREE.InstancedBufferGeometry();
  rainGeo.index = baseRainQuad.index;
  rainGeo.attributes.position = baseRainQuad.attributes.position;
  rainGeo.attributes.uv = baseRainQuad.attributes.uv;
  baseRainQuad.dispose();

  const rainOffsets = new Float32Array(rainCount * 3);
  const rainParams = new Float32Array(rainCount * 3); // x: fallSpeed, y: streakLen, z: seed

  for (let i = 0; i < rainCount; i++) {
    rainOffsets[i * 3] = (rand() - 0.5) * boxWidth;
    rainOffsets[i * 3 + 1] = rand() * boxHeight;
    rainOffsets[i * 3 + 2] = (rand() - 0.5) * boxWidth;

    rainParams[i * 3] = 52 + rand() * 26;
    rainParams[i * 3 + 1] = 2.0 + rand() * 2.1;
    rainParams[i * 3 + 2] = rand();
  }

  rainGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(rainOffsets, 3));
  rainGeo.setAttribute('aParam', new THREE.InstancedBufferAttribute(rainParams, 3));
  rainGeo.instanceCount = rainCount;

  const rainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uCameraPos: camPosUniform,
      uIntensity: rainIntensityUniform,
      uSkyHorizon: sharedUniforms.uSkyHorizon,
      uSunColor: sharedUniforms.uSunColor,
      uCityGlow: sharedUniforms.uCityGlow,
      uNightFactor: sharedUniforms.uNightFactor,
      uBoxSize: { value: new THREE.Vector3(boxWidth, boxHeight, boxWidth) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute vec3 aParam;

      uniform float uTime;
      uniform vec3 uCameraPos;
      uniform float uIntensity;
      uniform vec3 uBoxSize;

      varying vec2 vUv;
      varying float vDepthFade;
      varying float vSeed;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vSeed = aParam.z;

        // Slanted tropical rain wind vector
        vec3 wind = vec3(5.2, 0.0, 2.6);
        float speed = aParam.x;

        vec3 p = aOffset;
        p.y -= uTime * speed;
        p.xz += wind.xz * uTime * 1.15;

        // Endless camera-centered wrap in XZ, and wrap Y in [0, boxHeight]
        vec2 halfXZ = uBoxSize.xz * 0.5;
        vec3 worldCenter;
        worldCenter.x = mod(p.x - uCameraPos.x + halfXZ.x, uBoxSize.x) - halfXZ.x + uCameraPos.x;
        worldCenter.z = mod(p.z - uCameraPos.z + halfXZ.y, uBoxSize.z) - halfXZ.y + uCameraPos.z;
        worldCenter.y = mod(p.y, uBoxSize.y);

        // Align streak along actual fall direction and billboard horizontally toward camera
        vec3 fallDir = normalize(vec3(wind.x, -speed, wind.z));
        vec3 toCam = normalize(cameraPosition - worldCenter);
        vec3 rawSide = cross(fallDir, toCam);
        vec3 sideAxis = length(rawSide) > 0.001 ? normalize(rawSide) : vec3(1.0, 0.0, 0.0);

        float streakWidth = 0.036 + aParam.z * 0.022;
        float streakLen = aParam.y * (0.75 + 0.35 * uIntensity);

        vec3 displaced = worldCenter
          + sideAxis * (position.x * streakWidth)
          + fallDir * (position.y * streakLen);

        vWorldPos = displaced;

        float camDist = length(cameraPosition - displaced);
        float nearFade = smoothstep(3.0, 12.0, camDist);
        float farFade = 1.0 - smoothstep(70.0, 118.0, camDist);
        float groundFade = smoothstep(0.15, 2.5, displaced.y);
        // Density thinning when intensity is low
        float activeMask = step(aParam.z, clamp(uIntensity * 1.18, 0.0, 1.0));
        vDepthFade = nearFade * farFade * groundFade * activeMask;

        gl_Position = projectionMatrix * viewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uCityGlow;
      uniform float uNightFactor;

      varying vec2 vUv;
      varying float vDepthFade;
      varying float vSeed;
      varying vec3 vWorldPos;

      void main() {
        if (vDepthFade <= 0.004 || uIntensity <= 0.004) discard;

        // Soft tapered rain streak profile (brightest near lower droplet head)
        float dx = abs(vUv.x - 0.5) * 2.0;
        float across = exp(-dx * dx * 5.2);
        float along = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
        float shape = across * along;

        // Atmospheric scattering tint: silver-blue in daylight, warm city/Monas catchlight at night
        float monasGlow = exp(-length(vWorldPos.xz) * 0.028) * smoothstep(90.0, 8.0, vWorldPos.y);
        vec3 dayTint = mix(vec3(0.76, 0.85, 0.96), uSkyHorizon * 0.92 + uSunColor * 0.25, 0.45);
        vec3 nightTint = mix(vec3(0.42, 0.54, 0.72), uCityGlow * 1.15, 0.42 + monasGlow * 0.55);
        vec3 col = mix(dayTint, nightTint, uNightFactor);

        float alpha = shape * vDepthFade * uIntensity * (0.28 + 0.24 * vSeed);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const rainMesh = new THREE.Mesh(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.renderOrder = 6;
  rainMesh.visible = false;
  group.add(rainMesh);

  // === 2. GROUND & POOL RAIN SPLASH RIPPLES (INSTANCED) ===
  const splashCount = isSoftwareGl ? 130 : 380;
  const baseSplashQuad = new THREE.PlaneGeometry(1, 1);
  baseSplashQuad.rotateX(-Math.PI / 2);
  const splashGeo = new THREE.InstancedBufferGeometry();
  splashGeo.index = baseSplashQuad.index;
  splashGeo.attributes.position = baseSplashQuad.attributes.position;
  splashGeo.attributes.uv = baseSplashQuad.attributes.uv;
  baseSplashQuad.dispose();

  const splashBox = 115;
  const splashOffsets = new Float32Array(splashCount * 3); // x, z, phase
  const splashScale = new Float32Array(splashCount);
  for (let i = 0; i < splashCount; i++) {
    splashOffsets[i * 3] = (rand() - 0.5) * splashBox;
    splashOffsets[i * 3 + 1] = (rand() - 0.5) * splashBox;
    splashOffsets[i * 3 + 2] = rand();
    splashScale[i] = 0.48 + rand() * 0.55;
  }
  splashGeo.setAttribute('aSplashOffset', new THREE.InstancedBufferAttribute(splashOffsets, 3));
  splashGeo.setAttribute('aSplashScale', new THREE.InstancedBufferAttribute(splashScale, 1));
  splashGeo.instanceCount = splashCount;

  const splashMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uCameraPos: camPosUniform,
      uIntensity: rainIntensityUniform,
      uSkyHorizon: sharedUniforms.uSkyHorizon,
      uCityGlow: sharedUniforms.uCityGlow,
      uNightFactor: sharedUniforms.uNightFactor,
      uSplashBox: { value: splashBox },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSplashOffset;
      attribute float aSplashScale;

      uniform float uTime;
      uniform vec3 uCameraPos;
      uniform float uIntensity;
      uniform float uSplashBox;

      varying vec2 vUv;
      varying float vLife;
      varying float vMask;

      void main() {
        vUv = uv;
        float speed = 2.6 + aSplashScale * 1.4;
        float cycle = uTime * speed + aSplashOffset.z * 23.0;
        vLife = fract(cycle);
        float cycleId = floor(cycle);

        // Shift each splash slightly each cycle so ripples patter across the plaza
        vec2 jitter = vec2(
          fract(sin(cycleId * 12.9898 + aSplashOffset.z * 78.233) * 43758.5453) - 0.5,
          fract(sin(cycleId * 39.3468 + aSplashOffset.z * 11.135) * 24634.6345) - 0.5
        ) * 14.0;

        float halfB = uSplashBox * 0.5;
        float wx = mod(aSplashOffset.x + jitter.x - uCameraPos.x + halfB, uSplashBox) - halfB + uCameraPos.x;
        float wz = mod(aSplashOffset.y + jitter.y - uCameraPos.z + halfB, uSplashBox) - halfB + uCameraPos.z;

        float radius = (0.2 + vLife * 1.05) * aSplashScale;
        vec3 wp = vec3(wx, 0.11, wz) + position * radius;

        float camDist = length(cameraPosition - wp);
        float distFade = (1.0 - smoothstep(42.0, 74.0, camDist)) * smoothstep(2.0, 6.0, camDist);
        vMask = distFade * step(aSplashOffset.z, clamp(uIntensity * 1.15, 0.0, 1.0));

        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform vec3 uSkyHorizon;
      uniform vec3 uCityGlow;
      uniform float uNightFactor;

      varying vec2 vUv;
      varying float vLife;
      varying float vMask;

      void main() {
        if (vMask <= 0.005 || uIntensity <= 0.01) discard;
        float r = length(vUv - 0.5) * 2.0;
        float rd = (r - 0.72) * 7.5;
        float ring = exp(-(rd * rd));
        float centerPop = exp(-r * r * 18.0) * (1.0 - smoothstep(0.0, 0.35, vLife));
        float fade = (1.0 - vLife) * smoothstep(0.0, 0.12, vLife);
        vec3 col = mix(mix(vec3(0.82, 0.9, 1.0), uSkyHorizon, 0.4), uCityGlow * 1.1, uNightFactor * 0.55);
        float alpha = (ring + centerPop * 0.7) * fade * vMask * uIntensity * 0.36;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const splashMesh = new THREE.Mesh(splashGeo, splashMat);
  splashMesh.frustumCulled = false;
  splashMesh.renderOrder = 5;
  splashMesh.visible = false;
  group.add(splashMesh);

  // === 3. VOLUMETRIC SWIRLING SNOW CRYSTALS (GPU POINTS SHADER) ===
  const snowCount = isSoftwareGl ? 1400 : 3800;
  const snowGeo = new THREE.BufferGeometry();
  const snowPositions = new Float32Array(snowCount * 3);
  const snowParams = new Float32Array(snowCount * 3); // x: fallSpeed, y: size, z: seed

  for (let i = 0; i < snowCount; i++) {
    snowPositions[i * 3] = (rand() - 0.5) * boxWidth;
    snowPositions[i * 3 + 1] = rand() * boxHeight;
    snowPositions[i * 3 + 2] = (rand() - 0.5) * boxWidth;

    snowParams[i * 3] = 3.2 + rand() * 3.8;
    snowParams[i * 3 + 1] = 0.55 + rand() * 1.15;
    snowParams[i * 3 + 2] = rand();
  }

  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  snowGeo.setAttribute('aParam', new THREE.BufferAttribute(snowParams, 3));

  const snowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uCameraPos: camPosUniform,
      uIntensity: snowIntensityUniform,
      uSkyHorizon: sharedUniforms.uSkyHorizon,
      uSunColor: sharedUniforms.uSunColor,
      uCityGlow: sharedUniforms.uCityGlow,
      uNightFactor: sharedUniforms.uNightFactor,
      uBoxSize: { value: new THREE.Vector3(boxWidth, boxHeight, boxWidth) },
      uPixelRatio: { value: isSoftwareGl ? 1.0 : Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aParam;

      uniform float uTime;
      uniform vec3 uCameraPos;
      uniform float uIntensity;
      uniform vec3 uBoxSize;
      uniform float uPixelRatio;

      varying float vFade;
      varying float vSeed;
      varying float vSpin;
      varying vec3 vWorldPos;

      void main() {
        vSeed = aParam.z;
        vSpin = uTime * (0.7 + aParam.z * 1.5) + aParam.z * 6.2831;

        float speed = aParam.x;
        float swayPhase = uTime * (0.55 + aParam.z * 0.45) + aParam.z * 31.4;
        vec3 p = position;
        p.y -= uTime * speed;
        p.x += sin(swayPhase) * 2.6 + cos(swayPhase * 0.53 + position.z * 0.04) * 1.4 + uTime * 1.6;
        p.z += cos(swayPhase * 0.82) * 2.2 + sin(swayPhase * 0.47 + position.x * 0.04) * 1.2 + uTime * 0.9;

        vec2 halfXZ = uBoxSize.xz * 0.5;
        vec3 worldPos;
        worldPos.x = mod(p.x - uCameraPos.x + halfXZ.x, uBoxSize.x) - halfXZ.x + uCameraPos.x;
        worldPos.z = mod(p.z - uCameraPos.z + halfXZ.y, uBoxSize.z) - halfXZ.y + uCameraPos.z;
        worldPos.y = mod(p.y, uBoxSize.y);

        vWorldPos = worldPos;

        vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
        float camDist = max(1.5, -mvPos.z);

        float nearFade = smoothstep(2.5, 9.0, camDist);
        float farFade = 1.0 - smoothstep(68.0, 118.0, camDist);
        float groundFade = smoothstep(0.05, 1.8, worldPos.y);
        float activeMask = step(aParam.z, clamp(uIntensity * 1.18, 0.0, 1.0));
        vFade = nearFade * farFade * groundFade * activeMask;

        float ptSize = (aParam.y * 155.0 * uPixelRatio) / camDist;
        gl_PointSize = clamp(ptSize, 1.6, 15.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uCityGlow;
      uniform float uNightFactor;

      varying float vFade;
      varying float vSeed;
      varying float vSpin;
      varying vec3 vWorldPos;

      void main() {
        if (vFade <= 0.004 || uIntensity <= 0.004) discard;

        vec2 p = gl_PointCoord - 0.5;
        float r = length(p);
        if (r > 0.5) discard;

        // Soft circular snow body + subtle rotating 6-point crystalline star sparkle
        float angle = atan(p.y, p.x) + vSpin;
        float crystal = 0.85 + 0.15 * cos(angle * 6.0);
        float softDisc = smoothstep(0.5, 0.08, r / crystal);
        float core = exp(-r * r * 14.0);
        float shape = mix(softDisc, core, 0.35);

        float monasGlow = exp(-length(vWorldPos.xz) * 0.026) * smoothstep(92.0, 8.0, vWorldPos.y);
        vec3 dayCol = mix(vec3(0.95, 0.97, 1.0), uSunColor * 0.4 + vec3(0.72), 0.3);
        vec3 nightCol = mix(vec3(0.74, 0.84, 0.98), uCityGlow * 1.08 + vec3(0.22), 0.35 + monasGlow * 0.55);
        vec3 col = mix(dayCol, nightCol, uNightFactor);

        float alpha = shape * vFade * uIntensity * (0.55 + 0.38 * vSeed);
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.renderOrder = 6;
  snowPoints.visible = false;
  group.add(snowPoints);

  // === 4. HIGH-WIND BLOWING DEBRIS (LEAVES, DUST MOTES & FLUTTERING PAPER) ===
  const blowingDebris = createBlowingDebris(sharedUniforms, isSoftwareGl);
  group.add(blowingDebris.mesh);

  const state: WeatherState = {
    mode: 'auto',
    rainIntensity: 0,
    snowIntensity: 0,
    windIntensity: 0,
    wetness: 0,
    snowCover: 0,
    activeKind: 'clear',
  };

  const setMode = (mode: WeatherMode) => {
    state.mode = mode;
  };

  const update = (
    delta: number,
    elapsedSec: number,
    hour: number,
    cameraPos: THREE.Vector3
  ): WeatherState => {
    let targetRain = 0;
    let targetSnow = 0;

    if (state.mode === 'auto') {
      const auto = evaluateAutoWeather(hour);
      targetRain = auto.rain;
      targetSnow = auto.snow;
    } else if (state.mode === 'rain') {
      targetRain = 1.0;
    } else if (state.mode === 'snow') {
      targetSnow = 1.0;
    }

    // Smooth atmospheric transitions so toggling weather or scrubbing hours feels organic
    const precipLambda = delta > 0 ? 3.2 : 100;
    const surfaceLambda = delta > 0 ? 1.45 : 100;

    if (delta === 0) {
      state.rainIntensity = targetRain;
      state.snowIntensity = targetSnow;
      state.wetness = targetRain;
      state.snowCover = targetSnow;
    } else {
      state.rainIntensity = THREE.MathUtils.damp(state.rainIntensity, targetRain, precipLambda, delta);
      state.snowIntensity = THREE.MathUtils.damp(state.snowIntensity, targetSnow, precipLambda, delta);
      state.wetness = THREE.MathUtils.damp(state.wetness, targetRain, surfaceLambda, delta);
      state.snowCover = THREE.MathUtils.damp(state.snowCover, targetSnow, surfaceLambda, delta);
    }

    if (state.rainIntensity < 0.003) state.rainIntensity = 0;
    if (state.snowIntensity < 0.003) state.snowIntensity = 0;
    if (state.wetness < 0.003) state.wetness = 0;
    if (state.snowCover < 0.003) state.snowCover = 0;

    camPosUniform.value.copy(cameraPos);
    rainIntensityUniform.value = state.rainIntensity;
    snowIntensityUniform.value = state.snowIntensity;

    rainMesh.visible = state.rainIntensity > 0.005;
    splashMesh.visible = state.rainIntensity > 0.02;
    snowPoints.visible = state.snowIntensity > 0.005;

    state.windIntensity = blowingDebris.update(
      delta,
      elapsedSec,
      state.rainIntensity,
      state.snowIntensity,
      cameraPos
    );

    if (state.rainIntensity > 0.12 && state.rainIntensity >= state.snowIntensity) {
      state.activeKind = 'rain';
    } else if (state.snowIntensity > 0.12) {
      state.activeKind = 'snow';
    } else {
      state.activeKind = 'clear';
    }

    return state;
  };

  return {
    group,
    state,
    setMode,
    update,
    dispose: () => {
      rainGeo.dispose();
      rainMat.dispose();
      splashGeo.dispose();
      splashMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      blowingDebris.dispose();
    },
  };
}
