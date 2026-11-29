import * as THREE from 'three';
import type { SharedAtmosphereUniforms } from './types';

export interface EvaluatedFogProfile {
  distanceDensity: number;
  heightDensity: number;
  heightFalloff: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates physically inspired day-night atmospheric fog density & low-altitude mist layering:
 * - Dawn (04:30 - 07:30): Dense low-lying morning mist hugging park & tower bases, spires piercing above
 * - Midday (09:30 - 15:30): Crisp, high-visibility cerulean aerial perspective for grand cityscape scale
 * - Golden / Blue Hour (16:45 - 20:15): Rich amber-to-violet atmospheric depth haze
 * - Night (20:30 - 04:30): Deep nocturnal haze softly catching warm metropolitan city glow
 * - Rain / Snow weather seamlessly thickens both distance haze and low mist ceiling
 */
export function evaluateAtmosphericFog(
  hour: number,
  baseSkyFogDensity: number,
  rainIntensity: number,
  snowIntensity: number,
  out: EvaluatedFogProfile
): EvaluatedFogProfile {
  const h = ((hour % 24) + 24) % 24;

  // Morning valley mist peaks around 05:30 - 06:45, then burns off cleanly by 09:30
  const dawnMist =
    smoothstep(3.8, 5.8, h) * (1.0 - smoothstep(6.8, 9.6, h));

  // Evening humid tropical haze builds through golden hour & blue hour
  const duskHaze =
    smoothstep(16.2, 18.0, h) * (1.0 - smoothstep(19.6, 21.8, h));

  // Nocturnal low-altitude city-glow mist layer
  const nightMist =
    smoothstep(19.2, 21.2, h) + (1.0 - smoothstep(4.8, 6.8, h));
  const clampedNightMist = Math.min(1, nightMist);

  const weatherBoost = rainIntensity * 0.00145 + snowIntensity * 0.00175;
  const distanceDensity =
    baseSkyFogDensity +
    dawnMist * 0.00095 +
    duskHaze * 0.00055 +
    weatherBoost;

  const heightDensity =
    0.00085 +
    dawnMist * 0.0034 +
    duskHaze * 0.00145 +
    clampedNightMist * 0.00135 +
    rainIntensity * 0.0022 +
    snowIntensity * 0.0026;

  // Lower falloff = taller mist ceiling (rises higher in rain/snow & dawn)
  const heightFalloff = THREE.MathUtils.clamp(
    0.044 - dawnMist * 0.015 - duskHaze * 0.008 - clampedNightMist * 0.01 - (rainIntensity + snowIntensity) * 0.012,
    0.016,
    0.048
  );

  out.distanceDensity = distanceDensity;
  out.heightDensity = heightDensity;
  out.heightFalloff = heightFalloff;
  return out;
}

const patchedMaterials = new WeakSet<THREE.Material>();

/**
 * Composes physically inspired aerial-perspective distance + height + directional sun-scatter fog
 * onto any Three.js MeshStandardMaterial or MeshPhysicalMaterial without clobbering existing
 * onBeforeCompile hooks (glass reflections, AAA macro detail, Monas uplight, distant windows).
 */
export function applyAtmosphericFogToMaterial(
  material: THREE.Material,
  sharedUniforms: SharedAtmosphereUniforms
): void {
  if (patchedMaterials.has(material)) return;
  if (
    !(material instanceof THREE.MeshStandardMaterial) &&
    !(material instanceof THREE.MeshPhysicalMaterial)
  ) {
    return;
  }
  if (!material.fog) return;

  patchedMaterials.add(material);

  const prevOnBeforeCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(material, shader, renderer);
    }

    // Dedicated uAtmoFog* uniform names guarantee zero collision with any existing shader uniforms
    shader.uniforms.uAtmoFogDensity = sharedUniforms.uFogDensity;
    shader.uniforms.uAtmoFogHeightDensity = sharedUniforms.uFogHeightDensity;
    shader.uniforms.uAtmoFogHeightFalloff = sharedUniforms.uFogHeightFalloff;
    shader.uniforms.uAtmoFogSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uAtmoFogSunColor = sharedUniforms.uSunColor;
    shader.uniforms.uAtmoFogSkyZenith = sharedUniforms.uSkyZenith;
    shader.uniforms.uAtmoFogCityGlow = sharedUniforms.uCityGlow;
    shader.uniforms.uAtmoFogNightFactor = sharedUniforms.uNightFactor;

    shader.vertexShader =
      /* glsl */ `
      varying vec3 vAtmoFogWorldPos;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec4 _afWp = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        _afWp = instanceMatrix * _afWp;
      #endif
      vAtmoFogWorldPos = ( modelMatrix * _afWp ).xyz;
      `
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform float uAtmoFogDensity;
      uniform float uAtmoFogHeightDensity;
      uniform float uAtmoFogHeightFalloff;
      uniform vec3 uAtmoFogSunDir;
      uniform vec3 uAtmoFogSunColor;
      uniform vec3 uAtmoFogSkyZenith;
      uniform vec3 uAtmoFogCityGlow;
      uniform float uAtmoFogNightFactor;
      varying vec3 vAtmoFogWorldPos;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      /* glsl */ `
      #ifdef USE_FOG
      {
        vec3 _afCamToFrag = vAtmoFogWorldPos - cameraPosition;
        float _afDist = length(_afCamToFrag);
        vec3 _afRayDir = _afCamToFrag / max(_afDist, 0.0001);

        // 1. Exponential distance aerial perspective (shorter optical column for steep top-down aerial rays)
        float _afVertScale = mix(1.0, 0.36, abs(_afRayDir.y));
        float _afBaseOpt = _afDist * uAtmoFogDensity * _afVertScale;
        float _afDistFog = 1.0 - exp(-_afBaseOpt * (0.64 + 0.56 * _afBaseOpt));

        // 2. Low-altitude ground mist layer (thicker near plazas/boulevards at dawn, dusk, night & rain)
        float _afAlt = max(vAtmoFogWorldPos.y, 0.0);
        float _afHeightWeight = exp(-_afAlt * uAtmoFogHeightFalloff);
        float _afGroundFog = (1.0 - exp(-_afDist * uAtmoFogHeightDensity * _afVertScale)) * _afHeightWeight;

        float _afTotalFog = clamp(max(_afDistFog, _afGroundFog * 0.86 + _afDistFog * 0.36), 0.0, 0.96);

        // 3. Physically inspired directional in-scattering & nocturnal city-glow mist tint
        vec3 _afSunN = normalize(uAtmoFogSunDir);
        float _afSunDot = clamp(dot(_afRayDir, _afSunN), 0.0, 1.0);
        float _afSunAbove = smoothstep(-0.10, 0.08, _afSunN.y);
        float _afLowSunBoost = 1.0 - smoothstep(0.16, 0.72, _afSunN.y) * 0.65;
        float _afSunPow = _afSunDot > 0.0001 ? pow(_afSunDot, 5.0) : 0.0;
        float _afSunScatter = _afSunPow * 0.56 * _afSunAbove * _afLowSunBoost;

        // Blend fog color softly toward zenith overhead and toward warm city underglow in low night mist
        vec3 _afSkyFogCol = mix(fogColor, uAtmoFogSkyZenith, clamp(_afRayDir.y * 0.62, 0.0, 0.40));
        vec3 _afUrbanMist = mix(_afSkyFogCol, uAtmoFogCityGlow * 0.46 + fogColor * 0.62, _afHeightWeight * uAtmoFogNightFactor * 0.55);
        vec3 _afFinalFogColor = mix(_afUrbanMist, uAtmoFogSunColor * 1.04, clamp(_afSunScatter, 0.0, 0.58));

        gl_FragColor.rgb = mix(gl_FragColor.rgb, _afFinalFogColor, _afTotalFog);
      }
      #endif
      `
    );
  };

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey.call(material) : material.type;
    return `${base}-atmo-fog-v1`;
  };
  material.needsUpdate = true;
}

/**
 * Traverses a Three.js scene/group and upgrades all eligible standard/physical materials
 * with the unified day-night aerial perspective distance + height fog shader.
 */
export function applyAtmosphericFogToScene(
  root: THREE.Object3D,
  sharedUniforms: SharedAtmosphereUniforms
): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material;
      if (Array.isArray(mat)) {
        for (let i = 0; i < mat.length; i++) {
          applyAtmosphericFogToMaterial(mat[i], sharedUniforms);
        }
      } else if (mat) {
        applyAtmosphericFogToMaterial(mat, sharedUniforms);
      }
    }
  });
}
