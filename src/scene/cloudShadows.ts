import * as THREE from 'three';
import type { SharedAtmosphereUniforms } from './types';

const patchedCloudShadowMaterials = new WeakSet<THREE.Material>();

/**
 * Composes physically inspired projected GPU cloud shadows onto any Three.js
 * MeshStandardMaterial or MeshPhysicalMaterial without clobbering existing
 * onBeforeCompile hooks (reflections, AAA macro detail, Monas uplight, fog).
 *
 * Shadows drift across ground, park lawns, pavers, Monas marble, foliage, and
 * skyscraper facades along the live solar ray, scaling smoothly with sun
 * elevation, time of day, and weather-driven cloud coverage.
 */
export function applyCloudShadowsToMaterial(
  material: THREE.Material,
  sharedUniforms: SharedAtmosphereUniforms
): void {
  if (patchedCloudShadowMaterials.has(material)) return;
  if (
    !(material instanceof THREE.MeshStandardMaterial) &&
    !(material instanceof THREE.MeshPhysicalMaterial)
  ) {
    return;
  }

  patchedCloudShadowMaterials.add(material);

  const prevOnBeforeCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(material, shader, renderer);
    }

    // Dedicated uCloudSh* uniform names guarantee zero collision with existing hooks
    shader.uniforms.uCloudShTime = sharedUniforms.uTime;
    shader.uniforms.uCloudShSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uCloudShCoverage = sharedUniforms.uCloudCoverage;
    shader.uniforms.uCloudShNightFactor = sharedUniforms.uNightFactor;

    shader.vertexShader =
      /* glsl */ `
      varying vec3 vCloudShWorldPos;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec4 _csWp = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        _csWp = instanceMatrix * _csWp;
      #endif
      vCloudShWorldPos = ( modelMatrix * _csWp ).xyz;
      `
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform float uCloudShTime;
      uniform vec3 uCloudShSunDir;
      uniform float uCloudShCoverage;
      uniform float uCloudShNightFactor;
      varying vec3 vCloudShWorldPos;

      vec2 cloudShGrad2(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        vec2 h = fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
        return normalize(h + vec2(0.0001));
      }

      // C2-continuous quintic Perlin gradient noise matching the sky dome cumulus shapes
      float cloudShGradNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

        float a = dot(cloudShGrad2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
        float b = dot(cloudShGrad2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
        float c = dot(cloudShGrad2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
        float d = dot(cloudShGrad2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));

        return clamp(mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.72 + 0.5, 0.0, 1.0);
      }

      float cloudShFbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 3; i++) {
          v += a * cloudShGradNoise(p);
          p = rot * p * 2.04 + vec2(13.7, 7.9);
          a *= 0.5;
        }
        return v / 0.875;
      }

      float sampleCloudShadowDensity(vec2 p, float coverage) {
        vec2 warp = vec2(
          cloudShGradNoise(p * 0.55 + vec2(3.1, 8.4)),
          cloudShGradNoise(p * 0.55 + vec2(11.2, 2.7))
        ) - 0.5;

        float macroBanks = cloudShFbm(p * 0.62 + warp * 0.42);
        float puffDetail = cloudShGradNoise(p * 1.65 + warp * 0.50);
        float raw = macroBanks * 0.72 + puffDetail * 0.28;

        float threshold = mix(0.61, 0.37, clamp(coverage, 0.0, 1.0));
        return smoothstep(threshold, threshold + 0.22, raw);
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `
      #include <lights_fragment_end>
      {
        vec3 _csSunN = normalize(uCloudShSunDir);
        float _csSunVis = smoothstep(0.03, 0.20, _csSunN.y) * (1.0 - smoothstep(0.55, 0.92, uCloudShNightFactor));
        if (_csSunVis > 0.004) {
          float _csCloudAlt = 220.0;
          float _csHeightDelta = max(_csCloudAlt - vCloudShWorldPos.y, 12.0);
          float _csProjScale = min(_csHeightDelta / max(_csSunN.y, 0.22), 460.0);
          vec2 _csProjXZ = vCloudShWorldPos.xz + _csSunN.xz * _csProjScale;

          // Steady wind drift vector aligned with skySystem.ts cumulus motion (zero phase jump on weather change)
          vec2 _csWind = vec2(4.2, 1.58) * uCloudShTime;
          vec2 _csUv = (_csProjXZ - _csWind) * 0.0056;

          float _csDensity = sampleCloudShadowDensity(_csUv, uCloudShCoverage);
          float _csDistFade = 1.0 - smoothstep(420.0, 680.0, length(vCloudShWorldPos.xz));
          float _csMaxShadow = mix(0.58, 0.74, clamp((uCloudShCoverage - 0.44) * 2.5, 0.0, 1.0));
          float _csAtten = 1.0 - _csDensity * _csSunVis * _csDistFade * _csMaxShadow;

          reflectedLight.directDiffuse *= _csAtten;
          reflectedLight.directSpecular *= mix(1.0, _csAtten, 0.85);
        }
      }
      `
    );
  };

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey.call(material) : material.type;
    return `${base}-cloud-sh-v1`;
  };
  material.needsUpdate = true;
}

/**
 * Traverses the cityscape scene graph and upgrades all standard/physical materials
 * with synchronized dynamic moving cloud shadows.
 */
export function applyCloudShadowsToScene(
  root: THREE.Object3D,
  sharedUniforms: SharedAtmosphereUniforms
): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material;
      if (Array.isArray(mat)) {
        for (let i = 0; i < mat.length; i++) {
          applyCloudShadowsToMaterial(mat[i], sharedUniforms);
        }
      } else if (mat) {
        applyCloudShadowsToMaterial(mat, sharedUniforms);
      }
    }
  });
}
