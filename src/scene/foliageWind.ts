import * as THREE from 'three';

export interface FoliageWindUniforms {
  uWindTime: { value: number };
  uWindStrength: { value: number };
  uWindGust: { value: number };
}

export type FoliageWindMode =
  | 'palmTrunk'
  | 'palmFrond'
  | 'treeTrunk'
  | 'treeCanopy'
  | 'smallFoliage';

export function createFoliageWindUniforms(): FoliageWindUniforms {
  return {
    uWindTime: { value: 0 },
    uWindStrength: { value: 0.28 },
    uWindGust: { value: 0.15 },
  };
}

/**
 * Monotonically integrates wind phase and smoothly damps sway intensity based on
 * the currently active weather (calm tropical breeze in clear weather, gusty sway
 * during rain, brisk cold sway during snow).
 */
export function updateFoliageWindUniforms(
  uniforms: FoliageWindUniforms,
  delta: number,
  rainIntensity: number,
  snowIntensity: number
): void {
  const dt = Math.min(delta, 0.1);
  if (dt <= 0) return;

  // Monotonic phase integration prevents any jump or rewind when toggling weather modes
  const speedMult = 1.0 + rainIntensity * 1.15 + snowIntensity * 0.55;
  uniforms.uWindTime.value += dt * speedMult;

  const targetStrength = 0.28 + rainIntensity * 0.96 + snowIntensity * 0.56;
  const targetGust = 0.14 + rainIntensity * 0.85 + snowIntensity * 0.42;

  uniforms.uWindStrength.value = THREE.MathUtils.damp(
    uniforms.uWindStrength.value,
    targetStrength,
    2.4,
    dt
  );
  uniforms.uWindGust.value = THREE.MathUtils.damp(
    uniforms.uWindGust.value,
    targetGust,
    2.0,
    dt
  );
}

/**
 * Injects a weather-reactive GPU vertex shader wind sway into a Three.js PBR material
 * while preserving existing onBeforeCompile hooks (such as cloud shadows & atmospheric fog).
 * Supports both regular meshes and InstancedMesh trees/foliage.
 */
export function applyFoliageWindToMaterial(
  mat: THREE.Material,
  uniforms: FoliageWindUniforms,
  mode: FoliageWindMode
): void {
  if (mat.userData.__foliageWindApplied === mode) return;
  mat.userData.__foliageWindApplied = mode;

  const prevCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey?.bind(mat);

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile(shader, renderer);
    }

    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindGust = uniforms.uWindGust;

    const header = /* glsl */ `
      uniform float uWindTime;
      uniform float uWindStrength;
      uniform float uWindGust;
    `;

    // Helper computes consistent world-space instance anchor so trunks, crown shafts,
    // canopies, and fronds of the same tree sway seamlessly together without detaching.
    const anchorBlock = /* glsl */ `
      vec3 _wAnchor = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      #ifdef USE_INSTANCING
        _wAnchor = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      #endif
      float _wSpatialPhase = _wAnchor.x * 0.075 + _wAnchor.z * 0.055;
      float _wGustWave = 0.65 + 0.35 * sin(uWindTime * 0.55 - _wAnchor.x * 0.032 - _wAnchor.z * 0.024);
      float _wAmp = uWindStrength * mix(1.0, _wGustWave, uWindGust);
      vec2 _wDir = vec2(0.84, 0.54);
    `;

    let displacementGlsl = '';
    if (mode === 'palmTrunk') {
      displacementGlsl = /* glsl */ `
        ${anchorBlock}
        float _hNorm = clamp(transformed.y / 8.8, 0.0, 1.1);
        float _bend = _hNorm * _hNorm;
        float _sway1 = sin(uWindTime * 1.15 + _wSpatialPhase);
        float _sway2 = cos(uWindTime * 1.85 + _wSpatialPhase * 1.4) * 0.32;
        vec2 _worldDisp = (_wDir * (_sway1 + 0.25 * uWindGust) + vec2(-_wDir.y, _wDir.x) * _sway2) * (0.28 * _wAmp * _bend);
        #ifdef USE_INSTANCING
          vec2 _c0 = instanceMatrix[0].xz;
          vec2 _c2 = instanceMatrix[2].xz;
          transformed.x += dot(_c0, _worldDisp) / max(0.0625, dot(_c0, _c0));
          transformed.z += dot(_c2, _worldDisp) / max(0.0625, dot(_c2, _c2));
        #else
          transformed.xz += _worldDisp;
        #endif
      `;
    } else if (mode === 'palmFrond') {
      displacementGlsl = /* glsl */ `
        ${anchorBlock}
        // Base crown sway matches palmTrunk at hNorm = 1.0 so fronds stay rooted to the crown shaft
        float _sway1 = sin(uWindTime * 1.15 + _wSpatialPhase);
        float _sway2 = cos(uWindTime * 1.85 + _wSpatialPhase * 1.4) * 0.32;
        vec2 _worldCrownDisp = (_wDir * (_sway1 + 0.25 * uWindGust) + vec2(-_wDir.y, _wDir.x) * _sway2) * (0.28 * _wAmp);

        #ifdef USE_INSTANCING
          vec2 _c0 = instanceMatrix[0].xz;
          vec2 _c2 = instanceMatrix[2].xz;
          transformed.x += dot(_c0, _worldCrownDisp) / max(0.0625, dot(_c0, _c0));
          transformed.z += dot(_c2, _worldCrownDisp) / max(0.0625, dot(_c2, _c2));
        #else
          transformed.xz += _worldCrownDisp;
        #endif

        // Lively feathered frond tip flutter & vertical flex along local +Z frond length
        float _tipT = clamp(transformed.z / 3.4, 0.0, 1.0);
        float _tipFlex = _tipT * _tipT;
        float _fPhase = uWindTime * 2.55 + _wSpatialPhase * 1.7 + transformed.x * 1.6;
        float _flutterY = sin(_fPhase) * 0.22 * _wAmp * _tipFlex;
        float _flutterX = cos(_fPhase * 0.85 + 0.9) * 0.16 * _wAmp * _tipFlex;
        transformed.y += _flutterY - 0.08 * uWindGust * _tipFlex;
        transformed.x += _flutterX;
      `;
    } else if (mode === 'treeTrunk') {
      displacementGlsl = /* glsl */ `
        ${anchorBlock}
        float _hNorm = clamp(transformed.y / 5.4, 0.0, 1.25);
        float _bend = _hNorm * _hNorm;
        float _sway = sin(uWindTime * 1.35 + _wSpatialPhase);
        float _cross = cos(uWindTime * 2.05 + _wSpatialPhase * 1.3) * 0.36;
        vec2 _worldDisp = (_wDir * (_sway + 0.16 * uWindGust) + vec2(-_wDir.y, _wDir.x) * _cross) * (0.22 * _wAmp * _bend);
        #ifdef USE_INSTANCING
          vec2 _c0 = instanceMatrix[0].xz;
          vec2 _c2 = instanceMatrix[2].xz;
          transformed.x += dot(_c0, _worldDisp) / max(0.0625, dot(_c0, _c0));
          transformed.z += dot(_c2, _worldDisp) / max(0.0625, dot(_c2, _c2));
        #else
          transformed.xz += _worldDisp;
        #endif
      `;
    } else if (mode === 'treeCanopy') {
      displacementGlsl = /* glsl */ `
        ${anchorBlock}
        // Exact same height-squared sway curve as treeTrunk so leaf clusters & fruit stay locked to branch tips
        float _hNorm = clamp(transformed.y / 5.4, 0.0, 1.25);
        float _bend = _hNorm * _hNorm;
        float _sway = sin(uWindTime * 1.35 + _wSpatialPhase);
        float _cross = cos(uWindTime * 2.05 + _wSpatialPhase * 1.3) * 0.36;
        vec2 _worldDisp = (_wDir * (_sway + 0.16 * uWindGust) + vec2(-_wDir.y, _wDir.x) * _cross) * (0.22 * _wAmp * _bend);

        #ifdef USE_INSTANCING
          vec2 _c0 = instanceMatrix[0].xz;
          vec2 _c2 = instanceMatrix[2].xz;
          transformed.x += dot(_c0, _worldDisp) / max(0.0625, dot(_c0, _c0));
          transformed.z += dot(_c2, _worldDisp) / max(0.0625, dot(_c2, _c2));
        #else
          transformed.xz += _worldDisp;
        #endif

        // Subtle organic leaf-cluster flutter weighted by outer crown height
        float _leafMask = smoothstep(1.8, 4.6, transformed.y);
        float _rustlePhase = uWindTime * 3.1 + _wSpatialPhase * 2.1 + transformed.x * 1.3 + transformed.z * 1.1;
        float _rustleAmp = 0.052 * _wAmp * _leafMask;
        transformed.x += sin(_rustlePhase) * _rustleAmp;
        transformed.y += cos(_rustlePhase * 1.2 + 0.7) * _rustleAmp * 0.6;
        transformed.z += sin(_rustlePhase * 0.9 + 1.4) * _rustleAmp;
      `;
    } else {
      // 'smallFoliage' (manicured hedges & tropical flower parterres)
      displacementGlsl = /* glsl */ `
        ${anchorBlock}
        float _hMask = smoothstep(0.02, 0.82, transformed.y);
        float _p = uWindTime * 2.85 + _wSpatialPhase * 2.2 + transformed.x * 1.5 + transformed.z * 1.5;
        float _amp = 0.068 * _wAmp * _hMask;
        transformed.x += sin(_p) * _amp;
        transformed.z += cos(_p * 0.92 + 0.8) * _amp * 0.82;
        transformed.y += sin(_p * 1.35) * _amp * 0.25;
      `;
    }

    shader.vertexShader = header + '\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      {
        ${displacementGlsl}
      }
      `
    );
  };

  mat.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : mat.type;
    return `${base}|foliagewind-${mode}`;
  };
  mat.needsUpdate = true;
}
