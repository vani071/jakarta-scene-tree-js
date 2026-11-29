import * as THREE from 'three';
import type { SharedAtmosphereUniforms } from './types';

export interface CityWaterSurfaceBundle {
  mesh: THREE.Mesh;
  dispose: () => void;
}

/**
 * Builds a mirror-like reflective water surface plane at the base level of the city.
 * Features weather-reactive wave turbulence (glass-calm in Clear, turbulent chop +
 * expanding concentric raindrop impact ripples during Rain, tranquil wintry sheen in Snow),
 * live sky/cloud/sun/moon/cityline reflections, dynamic projected cloud shadows,
 * shoreline seawall edging, and seamless day-night aerial perspective horizon fog.
 */
export function createCityWaterSurface(
  sharedUniforms: SharedAtmosphereUniforms
): CityWaterSurfaceBundle {
  const geometry = new THREE.PlaneGeometry(1600, 1600, 1, 1);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    fog: false,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uSkyZenith: sharedUniforms.uSkyZenith,
      uSkyHorizon: sharedUniforms.uSkyHorizon,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uSunIntensity: sharedUniforms.uSunIntensity,
      uCityGlow: sharedUniforms.uCityGlow,
      uCloudTint: sharedUniforms.uCloudTint,
      uNightFactor: sharedUniforms.uNightFactor,
      uWindowGlow: sharedUniforms.uWindowGlow,
      uRainIntensity: sharedUniforms.uRainIntensity,
      uSnowIntensity: sharedUniforms.uSnowIntensity,
      uCloudCoverage: sharedUniforms.uCloudCoverage,
      uFogColor: sharedUniforms.uFogColor,
      uFogDensity: sharedUniforms.uFogDensity,
      uFogHeightDensity: sharedUniforms.uFogHeightDensity,
      uFogHeightFalloff: sharedUniforms.uFogHeightFalloff,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunIntensity;
      uniform vec3 uCityGlow;
      uniform vec3 uCloudTint;
      uniform float uNightFactor;
      uniform float uWindowGlow;
      uniform float uRainIntensity;
      uniform float uSnowIntensity;
      uniform float uCloudCoverage;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogHeightDensity;
      uniform float uFogHeightFalloff;

      varying vec3 vWorldPos;

      float wSafePow(float x, float y) {
        return x > 0.00001 ? pow(x, y) : 0.0;
      }

      float wHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      vec2 wHash2(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.xx + p3.yz) * p3.zy);
      }

      vec2 wGrad2(vec2 p) {
        vec2 h = wHash2(p) * 2.0 - 1.0;
        return normalize(h + vec2(0.0001));
      }

      float wGradNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        float a = dot(wGrad2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
        float b = dot(wGrad2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
        float c = dot(wGrad2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
        float d = dot(wGrad2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
        return clamp(mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.72 + 0.5, 0.0, 1.0);
      }

      float wFbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 3; i++) {
          v += a * wGradNoise(p);
          p = rot * p * 2.04 + vec2(13.7, 7.9);
          a *= 0.5;
        }
        return v / 0.875;
      }

      // Procedural expanding concentric raindrop impact rings across the water surface
      vec2 evalRainRippleLayer(vec2 p, float t, float scale) {
        vec2 sp = p * scale;
        vec2 cell = floor(sp);
        vec2 f = fract(sp);
        vec2 grad = vec2(0.0);

        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 nb = vec2(float(i), float(j));
            vec2 id = cell + nb;
            vec2 rnd = wHash2(id);
            float phase = fract(t * (0.95 + rnd.x * 0.55) + rnd.y * 7.3);
            vec2 center = nb + 0.18 + 0.64 * rnd;
            vec2 diff = f - center;
            float dist = length(diff);
            float radius = phase * 0.92;
            float delta = dist - radius;
            float envelope = exp(-(delta * delta) * 62.0) * (1.0 - phase) * smoothstep(0.0, 0.08, phase);
            float wave = sin(delta * 34.0) * envelope;
            grad += (diff / max(dist, 0.004)) * wave;
          }
        }
        return grad;
      }

      // Analytic multi-directional wave height derivative (fast, crisp, weather-reactive)
      vec3 computeWaterNormal(vec2 xz, float camDist, float rain, float snow) {
        // Distance damping eliminates far-horizon specular aliasing
        float detailFade = 1.0 - smoothstep(140.0, 560.0, camDist);
        float microFade = 1.0 - smoothstep(45.0, 220.0, camDist);

        // Clear = calm glassy mirror; Rain = choppy wind turbulence; Snow = tranquil slow swell
        float amp = mix(0.014, 0.048, rain) * (1.0 - snow * 0.25);
        float speed = 1.0 + rain * 0.55 - snow * 0.28;
        float t = uTime * speed;

        vec2 grad = vec2(0.0);

        // 4 directional gravity swells
        vec2 d1 = vec2(0.86, 0.51);
        float p1 = dot(xz, d1) * 0.14 + t * 1.05;
        grad += d1 * cos(p1) * 0.42;

        vec2 d2 = vec2(-0.44, 0.90);
        float p2 = dot(xz, d2) * 0.21 - t * 1.28;
        grad += d2 * cos(p2) * 0.34;

        vec2 d3 = vec2(0.32, -0.95);
        float p3 = dot(xz, d3) * 0.38 + t * 1.75;
        grad += d3 * cos(p3) * (0.24 + 0.32 * rain) * detailFade;

        vec2 d4 = vec2(-0.92, -0.39);
        float p4 = dot(xz, d4) * 0.64 - t * 2.35;
        grad += d4 * cos(p4) * (0.16 + 0.40 * rain) * detailFade;

        // Fine wind-driven capillary chop amplified during rain
        float chop1 = cos(xz.x * 1.35 + xz.y * 0.92 + t * 3.1) * microFade;
        float chop2 = sin(xz.x * 0.88 - xz.y * 1.52 - t * 2.7) * microFade;
        grad += vec2(chop1, chop2) * (0.12 + 0.46 * rain);

        vec2 totalSlope = grad * amp;

        // Add expanding concentric raindrop impact rings when rain is active
        if (rain > 0.02 && microFade > 0.01) {
          vec2 r1 = evalRainRippleLayer(xz, uTime, 0.24);
          vec2 r2 = evalRainRippleLayer(xz + vec2(37.4, 19.2), uTime * 1.18 + 0.37, 0.41);
          totalSlope += (r1 * 0.65 + r2 * 0.45) * (0.042 * rain * microFade);
        }

        return normalize(vec3(-totalSlope.x, 1.0, -totalSlope.y));
      }

      void main() {
        vec3 camToFrag = vWorldPos - cameraPosition;
        float camDist = length(camToFrag);
        vec3 rayDir = camToFrag / max(camDist, 0.0001);
        vec3 V = -rayDir;

        float rain = clamp(uRainIntensity, 0.0, 1.0);
        float snow = clamp(uSnowIntensity, 0.0, 1.0);

        vec3 N = computeWaterNormal(vWorldPos.xz, camDist, rain, snow);
        vec3 R = reflect(-V, N);
        R.y = max(R.y, 0.001);

        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        // Mirror-like Schlick Fresnel with elevated base mirror reflectivity
        float fresnel = mix(0.14, 0.98, wSafePow(1.0 - NdotV, 3.6));
        fresnel *= (1.0 - rain * 0.14);

        // === 1. MIRRORED SKY & CURVED-SHELL CLOUD REFLECTION ===
        float ry = clamp(R.y, 0.0, 1.0);
        vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, wSafePow(ry, 0.56));
        if (R.y > 0.015) {
          float rb = 26.0 * R.y;
          float rShell = sqrt(rb * rb + 53.0) - rb;
          vec2 cUv = R.xz * rShell * 0.72 + vec2(uTime * 0.012, uTime * 0.0045);
          float cVal = wFbm(cUv);
          float cThresh = mix(0.61, 0.41, clamp(uCloudCoverage, 0.0, 1.0));
          float cMask = smoothstep(cThresh, cThresh + 0.20, cVal)
            * smoothstep(0.015, 0.14, R.y)
            * exp(-max(0.0, rShell - 1.4) * 0.24);
          skyRefl = mix(skyRefl, uCloudTint, cMask * (0.62 - 0.28 * uNightFactor));
        }

        // === 2. SUN & MOON MIRROR GLITTER PATH ===
        vec3 sunDirN = normalize(uSunDir);
        float sunDot = clamp(dot(R, sunDirN), 0.0, 1.0);
        float sunAbove = smoothstep(-0.08, 0.06, sunDirN.y);
        float sunTightExp = mix(240.0, 75.0, rain);
        float sunWideExp = mix(28.0, 11.0, rain);
        float sunSpec = wSafePow(sunDot, sunTightExp) * mix(2.2, 1.25, rain)
          + wSafePow(sunDot, sunWideExp) * mix(0.32, 0.24, rain);
        vec3 sunGlitter = uSunColor * sunSpec * sunAbove * (0.45 + 0.34 * uSunIntensity);

        vec3 moonDirN = normalize(-sunDirN);
        float moonDot = clamp(dot(R, moonDirN), 0.0, 1.0);
        float moonAbove = smoothstep(-0.04, 0.12, moonDirN.y);
        float moonExp = mix(160.0, 56.0, rain);
        float moonSpec = wSafePow(moonDot, moonExp) * mix(1.35, 0.82, rain)
          + wSafePow(moonDot, 18.0) * 0.18;
        vec3 moonGlitter = vec3(0.76, 0.88, 1.0) * moonSpec * moonAbove * uNightFactor;

        // === 3. MIRRORED CITY SKYLINE & MONAS NOCTURNAL WATER STREAKS ===
        vec2 toCity = -vWorldPos.xz;
        float distFromCenter = length(toCity);
        vec2 cityDir = toCity / max(distFromCenter, 0.001);
        float viewAlignCity = clamp(dot(normalize(vec2(R.x, R.z) + vec2(0.0001)), cityDir), 0.0, 1.0);

        // Tall vertical reflection columns stretching across the ripples from skyline & Monas
        float islandEdgeDist = max(abs(vWorldPos.x), abs(vWorldPos.z)) - 157.0;
        float nearCityMask = exp(-max(islandEdgeDist, 0.0) * 0.011) * smoothstep(-4.0, 8.0, islandEdgeDist);
        float streakNoise = 0.5 + 0.5 * sin(
          (vWorldPos.x * 0.17 + vWorldPos.z * 0.13) + N.x * 16.0 + N.z * 16.0
        );
        float towerColumn = smoothstep(0.28, 0.86, wGradNoise(vec2(atan(vWorldPos.z, vWorldPos.x) * 14.0, distFromCenter * 0.012 + N.x * 4.5)));
        float shimmerWave = 0.62 + 0.38 * sin(distFromCenter * 0.42 - uTime * 2.4 + N.z * 18.0);

        // Dark mirrored building silhouette band by day, shimmering gold/cyan windows by night
        float silhouetteBand = nearCityMask * wSafePow(viewAlignCity, 2.2) * (0.4 + 0.6 * towerColumn);
        vec3 daySilhouette = mix(uSkyHorizon * 0.55, vec3(0.11, 0.16, 0.24), 0.68);
        skyRefl = mix(skyRefl, daySilhouette, silhouetteBand * (1.0 - uNightFactor * 0.65) * 0.42);

        vec3 nightTowerTint = mix(
          uCityGlow * vec3(1.0, 0.84, 0.58),
          vec3(0.55, 0.82, 1.0),
          smoothstep(0.55, 0.88, streakNoise) * 0.42
        );
        vec3 cityWaterLights = nightTowerTint * silhouetteBand * shimmerWave * uWindowGlow * (0.65 + 0.45 * rain);

        // === 4. DEEP WATER BODY ABSORPTION & SEAWALL SHORELINE FOAM ===
        vec3 clearDeep = mix(vec3(0.025, 0.085, 0.135), vec3(0.012, 0.028, 0.056), uNightFactor);
        vec3 snowDeep = mix(vec3(0.055, 0.085, 0.12), vec3(0.02, 0.032, 0.052), uNightFactor);
        vec3 waterBody = mix(clearDeep, snowDeep, snow * 0.7);
        waterBody = mix(waterBody, waterBody * 0.78, rain * 0.5);

        // Subtle turquoise/stone shoreline brightening & soft gentle foam right at the granite seawall
        float shoreProx = exp(-max(islandEdgeDist, 0.0) * 0.26) * smoothstep(-2.0, 1.0, islandEdgeDist);
        float shoreLap = 0.55 + 0.45 * sin(uTime * 1.8 + (vWorldPos.x + vWorldPos.z) * 0.22);
        vec3 foamColor = mix(vec3(0.76, 0.84, 0.90), uCityGlow * 0.42 + vec3(0.22, 0.28, 0.36), uNightFactor);
        float foamAlpha = shoreProx * (0.14 + 0.18 * rain) * shoreLap;

        // === 5. DYNAMIC PROJECTED CLOUD SHADOWS ON WATER ===
        float sunVis = smoothstep(0.03, 0.20, sunDirN.y) * (1.0 - smoothstep(0.55, 0.92, uNightFactor));
        float cloudAtten = 1.0;
        if (sunVis > 0.004) {
          float projScale = min(220.0 / max(sunDirN.y, 0.22), 460.0);
          vec2 projXZ = vWorldPos.xz + sunDirN.xz * projScale;
          vec2 csUv = (projXZ - vec2(4.2, 1.58) * uTime) * 0.0056;
          float csRaw = wFbm(csUv * 0.62) * 0.72 + wGradNoise(csUv * 1.65) * 0.28;
          float csThresh = mix(0.61, 0.37, clamp(uCloudCoverage, 0.0, 1.0));
          float csDensity = smoothstep(csThresh, csThresh + 0.22, csRaw);
          float csFade = 1.0 - smoothstep(420.0, 680.0, distFromCenter);
          cloudAtten = 1.0 - csDensity * sunVis * csFade * 0.42;
        }

        vec3 reflected = (skyRefl + sunGlitter * cloudAtten + moonGlitter + cityWaterLights);
        vec3 color = mix(waterBody * cloudAtten, reflected, fresnel);
        color = mix(color, foamColor, foamAlpha);

        // === 6. UNIFIED DAY-NIGHT AERIAL PERSPECTIVE HORIZON FOG ===
        float vertScale = mix(1.0, 0.36, abs(rayDir.y));
        float baseOpt = camDist * uFogDensity * vertScale;
        float distFog = 1.0 - exp(-baseOpt * (0.64 + 0.56 * baseOpt));
        float heightWeight = exp(-max(vWorldPos.y, 0.0) * uFogHeightFalloff);
        float groundFog = (1.0 - exp(-camDist * uFogHeightDensity * vertScale)) * heightWeight;
        float totalFog = clamp(max(distFog, groundFog * 0.86 + distFog * 0.36), 0.0, 0.985);

        float fogSunDot = clamp(dot(rayDir, sunDirN), 0.0, 1.0);
        float fogSunAbove = smoothstep(-0.10, 0.08, sunDirN.y);
        float fogLowSun = 1.0 - smoothstep(0.16, 0.72, sunDirN.y) * 0.65;
        float fogScatter = wSafePow(fogSunDot, 5.0) * 0.56 * fogSunAbove * fogLowSun;

        vec3 skyFogCol = mix(uFogColor, uSkyZenith, clamp(rayDir.y * 0.62, 0.0, 0.40));
        vec3 urbanMist = mix(skyFogCol, uCityGlow * 0.46 + uFogColor * 0.62, heightWeight * uNightFactor * 0.55);
        vec3 finalFogColor = mix(urbanMist, uSunColor * 1.04, clamp(fogScatter, 0.0, 0.58));

        color = mix(color, finalFogColor, totalFog);

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'CityReflectiveWater';
  mesh.position.set(0, -0.68, 0);
  mesh.renderOrder = 0;

  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
