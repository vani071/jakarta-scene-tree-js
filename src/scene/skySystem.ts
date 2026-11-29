import * as THREE from 'three';
import type { SharedAtmosphereUniforms, WeatherMode } from './types';

interface SkyKeyframe {
  hour: number;
  zenith: THREE.Color;
  horizon: THREE.Color;
  ground: THREE.Color;
  fog: THREE.Color;
  sunLight: THREE.Color;
  sunIntensity: number;
  hemiIntensity: number;
  fogDensity: number;
  cityGlow: THREE.Color;
  exposure: number;
  cloudTint: THREE.Color;
}

const KEYFRAMES: SkyKeyframe[] = [
  {
    hour: 0.0,
    zenith: new THREE.Color('#040814'),
    horizon: new THREE.Color('#101c34'),
    ground: new THREE.Color('#0b111d'),
    fog: new THREE.Color('#0e182d'),
    sunLight: new THREE.Color('#92baf0'),
    sunIntensity: 0.62,
    hemiIntensity: 0.36,
    fogDensity: 0.00215,
    cityGlow: new THREE.Color('#f7b55e'),
    exposure: 1.08,
    cloudTint: new THREE.Color('#1d2e4c'),
  },
  {
    hour: 4.9,
    zenith: new THREE.Color('#0a132a'),
    horizon: new THREE.Color('#282b4b'),
    ground: new THREE.Color('#151a28'),
    fog: new THREE.Color('#212642'),
    sunLight: new THREE.Color('#a4bfe8'),
    sunIntensity: 0.54,
    hemiIntensity: 0.42,
    fogDensity: 0.00235,
    cityGlow: new THREE.Color('#f2ad56'),
    exposure: 1.06,
    cloudTint: new THREE.Color('#3b3c60'),
  },
  {
    hour: 6.1,
    zenith: new THREE.Color('#234987'),
    horizon: new THREE.Color('#f59a62'),
    ground: new THREE.Color('#42363c'),
    fog: new THREE.Color('#db926c'),
    sunLight: new THREE.Color('#ffad66'),
    sunIntensity: 2.25,
    hemiIntensity: 0.78,
    fogDensity: 0.00225,
    cityGlow: new THREE.Color('#ffd094'),
    exposure: 1.09,
    cloudTint: new THREE.Color('#ffc79e'),
  },
  {
    hour: 7.7,
    zenith: new THREE.Color('#266bc0'),
    horizon: new THREE.Color('#c2e0f9'),
    ground: new THREE.Color('#4b5768'),
    fog: new THREE.Color('#bad8f2'),
    sunLight: new THREE.Color('#fff2dc'),
    sunIntensity: 2.9,
    hemiIntensity: 0.96,
    fogDensity: 0.00175,
    cityGlow: new THREE.Color('#a9caec'),
    exposure: 1.12,
    cloudTint: new THREE.Color('#ffffff'),
  },
  {
    hour: 12.5,
    zenith: new THREE.Color('#195ab8'),
    horizon: new THREE.Color('#aed8fa'),
    ground: new THREE.Color('#536070'),
    fog: new THREE.Color('#a9d2f4'),
    sunLight: new THREE.Color('#fffbf2'),
    sunIntensity: 3.3,
    hemiIntensity: 1.08,
    fogDensity: 0.00155,
    cityGlow: new THREE.Color('#98c4ee'),
    exposure: 1.12,
    cloudTint: new THREE.Color('#ffffff'),
  },
  {
    hour: 16.4,
    zenith: new THREE.Color('#225ba8'),
    horizon: new THREE.Color('#dedcd8'),
    ground: new THREE.Color('#4e5561'),
    fog: new THREE.Color('#d2d3d6'),
    sunLight: new THREE.Color('#ffe5ba'),
    sunIntensity: 2.75,
    hemiIntensity: 0.92,
    fogDensity: 0.00185,
    cityGlow: new THREE.Color('#e5c195'),
    exposure: 1.1,
    cloudTint: new THREE.Color('#fff0dc'),
  },
  {
    hour: 17.8,
    zenith: new THREE.Color('#1c3c7a'),
    horizon: new THREE.Color('#f78748'),
    ground: new THREE.Color('#3f2f34'),
    fog: new THREE.Color('#df8154'),
    sunLight: new THREE.Color('#ff9447'),
    sunIntensity: 2.45,
    hemiIntensity: 0.72,
    fogDensity: 0.00225,
    cityGlow: new THREE.Color('#ffb161'),
    exposure: 1.09,
    cloudTint: new THREE.Color('#ffb07a'),
  },
  {
    hour: 19.05,
    zenith: new THREE.Color('#102048'),
    horizon: new THREE.Color('#6f4769'),
    ground: new THREE.Color('#201f32'),
    fog: new THREE.Color('#513b59'),
    sunLight: new THREE.Color('#de8e7a'),
    sunIntensity: 0.8,
    hemiIntensity: 0.48,
    fogDensity: 0.00242,
    cityGlow: new THREE.Color('#f7b35c'),
    exposure: 1.06,
    cloudTint: new THREE.Color('#755275'),
  },
  {
    hour: 20.3,
    zenith: new THREE.Color('#060d21'),
    horizon: new THREE.Color('#162542'),
    ground: new THREE.Color('#0d1424'),
    fog: new THREE.Color('#121f3a'),
    sunLight: new THREE.Color('#92baf0'),
    sunIntensity: 0.64,
    hemiIntensity: 0.38,
    fogDensity: 0.0022,
    cityGlow: new THREE.Color('#f7b763'),
    exposure: 1.08,
    cloudTint: new THREE.Color('#213456'),
  },
  {
    hour: 24.0,
    zenith: new THREE.Color('#040814'),
    horizon: new THREE.Color('#101c34'),
    ground: new THREE.Color('#0b111d'),
    fog: new THREE.Color('#0e182d'),
    sunLight: new THREE.Color('#92baf0'),
    sunIntensity: 0.62,
    hemiIntensity: 0.36,
    fogDensity: 0.00215,
    cityGlow: new THREE.Color('#f7b55e'),
    exposure: 1.08,
    cloudTint: new THREE.Color('#1d2e4c'),
  },
];

export interface EvaluatedSkyState {
  zenith: THREE.Color;
  horizon: THREE.Color;
  ground: THREE.Color;
  fog: THREE.Color;
  keyLightColor: THREE.Color;
  keyLightIntensity: number;
  hemiIntensity: number;
  fogDensity: number;
  cityGlow: THREE.Color;
  cloudTint: THREE.Color;
  scatterColor: THREE.Color;
  exposure: number;
  sunDir: THREE.Vector3;
  moonDir: THREE.Vector3;
  keyLightDir: THREE.Vector3;
  sunElevationDeg: number;
  hour: number;
  nightFactor: number;
  windowGlowFactor: number;
  starOpacity: number;
  clearWeight: number;
  cloudyWeight: number;
  stormyWeight: number;
  phaseLabel: string;
}

export function createSkyState(): EvaluatedSkyState {
  return {
    zenith: new THREE.Color(),
    horizon: new THREE.Color(),
    ground: new THREE.Color(),
    fog: new THREE.Color(),
    keyLightColor: new THREE.Color(),
    keyLightIntensity: 1,
    hemiIntensity: 0.5,
    fogDensity: 0.0013,
    cityGlow: new THREE.Color(),
    cloudTint: new THREE.Color(),
    scatterColor: new THREE.Color('#c8ddf5'),
    exposure: 1.1,
    sunDir: new THREE.Vector3(0, 1, 0),
    moonDir: new THREE.Vector3(0, -1, 0),
    keyLightDir: new THREE.Vector3(0, 1, 0),
    sunElevationDeg: 45,
    hour: 12,
    nightFactor: 0,
    windowGlowFactor: 0,
    starOpacity: 0,
    clearWeight: 1,
    cloudyWeight: 0,
    stormyWeight: 0,
    phaseLabel: 'Daylight',
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function getPhaseLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5.2 && h < 7.0) return 'Sunrise';
  if (h >= 7.0 && h < 10.5) return 'Morning';
  if (h >= 10.5 && h < 15.5) return 'Midday';
  if (h >= 15.5 && h < 17.2) return 'Late Afternoon';
  if (h >= 17.2 && h < 18.8) return 'Golden Hour';
  if (h >= 18.8 && h < 20.2) return 'Blue Hour';
  return 'Night';
}

export function formatClock(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const hrs = Math.floor(normalized);
  const mins = Math.floor((normalized - hrs) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function evaluateSkyAtHour(rawHour: number, out: EvaluatedSkyState): EvaluatedSkyState {
  const h = ((rawHour % 24) + 24) % 24;
  out.hour = h;

  let prev = KEYFRAMES[0];
  let next = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (h >= KEYFRAMES[i].hour && h <= KEYFRAMES[i + 1].hour) {
      prev = KEYFRAMES[i];
      next = KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, next.hour - prev.hour);
  const rawT = THREE.MathUtils.clamp((h - prev.hour) / span, 0, 1);
  const t = rawT * rawT * (3 - 2 * rawT);

  out.zenith.copy(prev.zenith).lerp(next.zenith, t);
  out.horizon.copy(prev.horizon).lerp(next.horizon, t);
  out.ground.copy(prev.ground).lerp(next.ground, t);
  out.fog.copy(prev.fog).lerp(next.fog, t);
  out.keyLightColor.copy(prev.sunLight).lerp(next.sunLight, t);
  out.cityGlow.copy(prev.cityGlow).lerp(next.cityGlow, t);
  out.cloudTint.copy(prev.cloudTint).lerp(next.cloudTint, t);

  out.keyLightIntensity = THREE.MathUtils.lerp(prev.sunIntensity, next.sunIntensity, t);
  out.hemiIntensity = THREE.MathUtils.lerp(prev.hemiIntensity, next.hemiIntensity, t);
  out.fogDensity = THREE.MathUtils.lerp(prev.fogDensity, next.fogDensity, t);
  out.exposure = THREE.MathUtils.lerp(prev.exposure, next.exposure, t);

  // Tropical Jakarta solar path (high zenith near 12:00, crisp sunrise at 6:00, sunset at 18:00)
  const sunAngle = ((h - 6) / 24) * Math.PI * 2;
  const sinElev = Math.sin(sunAngle);
  const cosElev = Math.cos(sunAngle);

  out.sunDir.set(cosElev * 0.94, sinElev * 0.92, -0.28 - Math.abs(sinElev) * 0.12).normalize();
  out.moonDir.set(-out.sunDir.x, -out.sunDir.y, -out.sunDir.z * 0.65).normalize();

  out.sunElevationDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(out.sunDir.y, -1, 1)));

  const nightFactor = 1.0 - smoothstep(-0.08, 0.16, out.sunDir.y);
  out.nightFactor = nightFactor;
  out.starOpacity = 1.0 - smoothstep(-0.14, 0.04, out.sunDir.y);

  const eveningOn = 1.0 - smoothstep(0.02, 0.24, out.sunDir.y);
  const lateNightDim = 1.0 - 0.16 * smoothstep(1.0, 3.5, h) * (1.0 - smoothstep(4.2, 5.5, h));
  out.windowGlowFactor = THREE.MathUtils.clamp(eveningOn * lateNightDim, 0, 1);

  if (out.sunDir.y >= -0.02) {
    out.keyLightDir.copy(out.sunDir);
    out.keyLightDir.y = Math.max(0.09, out.keyLightDir.y);
    out.keyLightDir.normalize();
  } else {
    out.keyLightDir.copy(out.moonDir);
    out.keyLightDir.y = Math.max(0.2, out.keyLightDir.y);
    out.keyLightDir.normalize();
  }

  out.clearWeight = 1;
  out.cloudyWeight = 0;
  out.stormyWeight = 0;
  out.scatterColor.copy(out.horizon).lerp(out.keyLightColor, 0.35);

  out.phaseLabel = getPhaseLabel(h);
  return out;
}

// Reusable scratch colors so weather-sky synchronization produces zero per-frame allocations
const _cloudyZenithDay = new THREE.Color('#5a728e');
const _cloudyZenithNight = new THREE.Color('#0c1629');
const _cloudyHorizonDay = new THREE.Color('#bccad8');
const _cloudyHorizonNight = new THREE.Color('#1e2d47');
const _cloudyLightDay = new THREE.Color('#dce6f2');
const _cloudyLightNight = new THREE.Color('#9ab2d4');
const _cloudyCloudDay = new THREE.Color('#dce4ee');
const _cloudyCloudNight = new THREE.Color('#2c3c56');

const _stormZenithDay = new THREE.Color('#233245');
const _stormZenithNight = new THREE.Color('#050a14');
const _stormHorizonDay = new THREE.Color('#4f6278');
const _stormHorizonNight = new THREE.Color('#132034');
const _stormLightDay = new THREE.Color('#b4c6dc');
const _stormLightNight = new THREE.Color('#7492ba');
const _stormCloudDay = new THREE.Color('#64768d');
const _stormCloudNight = new THREE.Color('#19273d');

const _tmpZ = new THREE.Color();
const _tmpH = new THREE.Color();
const _tmpL = new THREE.Color();
const _tmpC = new THREE.Color();

/**
 * Synchronizes skybox weather texture blend weights (clear / cloudy / stormy)
 * and modulates the atmospheric scattering, horizon, zenith, fog, and lighting colors
 * cohesively so the skybox and 3D lighting environment always match.
 */
export function applyWeatherToSkyState(
  sky: EvaluatedSkyState,
  rainIntensity: number,
  snowIntensity: number,
  weatherMode: WeatherMode
): EvaluatedSkyState {
  const h = sky.hour;
  const nf = sky.nightFactor;

  // Stormy regime ramps smoothly with active rainstorms
  const stormy = smoothstep(0.06, 0.88, rainIntensity);

  // Cloudy regime rises with snowfall/overcast, during rain buildup, and gently in auto-mode transitions
  const snowCloudy = smoothstep(0.04, 0.78, snowIntensity) * 0.96;
  const rainLeadCloudy = smoothstep(0.02, 0.42, rainIntensity) * (1.0 - stormy * 0.78);
  let autoCloudy = 0;
  if (weatherMode === 'auto') {
    const preMonsoon = smoothstep(13.8, 15.6, h) * (1.0 - smoothstep(20.4, 22.0, h)) * 0.42;
    const preSnow = smoothstep(23.2, 24.0, h) * 0.25 + (1.0 - smoothstep(5.0, 6.4, h)) * 0.28;
    autoCloudy = Math.max(preMonsoon, preSnow);
  }
  const rawCloudy = Math.max(snowCloudy, rainLeadCloudy, autoCloudy * (1.0 - stormy));

  // Normalize weights cleanly across Clear, Cloudy, and Stormy textures
  const stormyW = THREE.MathUtils.clamp(stormy, 0, 1);
  const cloudyW = THREE.MathUtils.clamp(rawCloudy * (1.0 - stormyW * 0.72), 0, 1 - stormyW);
  const clearW = Math.max(0, 1.0 - cloudyW - stormyW);

  sky.clearWeight = clearW;
  sky.cloudyWeight = cloudyW;
  sky.stormyWeight = stormyW;

  // Preserve warm sunrise / sunset hues partially even in cloudy weather
  const goldenPreserve = 1.0 - smoothstep(0.18, 0.55, Math.abs(sky.sunDir.y)) * (1.0 - nf);

  // 1. Apply Cloudy atmospheric scattering shift
  if (cloudyW > 0.002) {
    _tmpZ.copy(_cloudyZenithDay).lerp(_cloudyZenithNight, nf);
    _tmpH.copy(_cloudyHorizonDay).lerp(_cloudyHorizonNight, nf);
    _tmpL.copy(_cloudyLightDay).lerp(_cloudyLightNight, nf);
    _tmpC.copy(_cloudyCloudDay).lerp(_cloudyCloudNight, nf);

    // Keep subtle golden-hour warmth on overcast clouds near sunrise/sunset
    _tmpH.lerp(sky.horizon, goldenPreserve * 0.34);
    _tmpC.lerp(sky.cloudTint, goldenPreserve * 0.32);

    sky.zenith.lerp(_tmpZ, cloudyW * 0.78);
    sky.horizon.lerp(_tmpH, cloudyW * 0.72);
    sky.fog.lerp(_tmpH, cloudyW * 0.76);
    sky.ground.lerp(_tmpZ, cloudyW * 0.42);
    sky.keyLightColor.lerp(_tmpL, cloudyW * 0.52);
    sky.cloudTint.lerp(_tmpC, cloudyW * 0.75);

    sky.keyLightIntensity *= 1.0 - cloudyW * 0.24;
    sky.hemiIntensity *= 1.0 + cloudyW * 0.14;
    sky.starOpacity *= 1.0 - cloudyW * 0.78;
  }

  // 2. Apply Stormy atmospheric scattering shift (brooding monsoon sky & diffused storm light)
  if (stormyW > 0.002) {
    _tmpZ.copy(_stormZenithDay).lerp(_stormZenithNight, nf);
    _tmpH.copy(_stormHorizonDay).lerp(_stormHorizonNight, nf);
    _tmpL.copy(_stormLightDay).lerp(_stormLightNight, nf);
    _tmpC.copy(_stormCloudDay).lerp(_stormCloudNight, nf);

    _tmpH.lerp(sky.horizon, goldenPreserve * 0.16);
    _tmpC.lerp(sky.cloudTint, goldenPreserve * 0.18);

    sky.zenith.lerp(_tmpZ, stormyW * 0.9);
    sky.horizon.lerp(_tmpH, stormyW * 0.86);
    sky.fog.lerp(_tmpH, stormyW * 0.88);
    sky.ground.lerp(_tmpZ, stormyW * 0.55);
    sky.keyLightColor.lerp(_tmpL, stormyW * 0.68);
    sky.cloudTint.lerp(_tmpC, stormyW * 0.88);

    sky.keyLightIntensity *= 1.0 - stormyW * 0.44;
    sky.hemiIntensity *= 1.0 - stormyW * 0.14;
    sky.exposure *= 1.0 - stormyW * 0.06;
    sky.starOpacity *= 1.0 - stormyW * 0.96;
  }

  // Unified atmospheric scattering color shared by skybox Rayleigh/Mie halo & lighting environment
  sky.scatterColor
    .copy(sky.horizon)
    .lerp(sky.keyLightColor, 0.36 * (1.0 - stormyW * 0.55))
    .lerp(sky.zenith, 0.14 + stormyW * 0.18);

  return sky;
}

// === SEAMLESS PERIODIC PROCEDURAL SKYBOX TEXTURE GENERATOR (CLEAR / CLOUDY / STORMY) ===
function periodicHash(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  let h = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const a = periodicHash(ix, iy, period, seed);
  const b = periodicHash(ix + 1, iy, period, seed);
  const c = periodicHash(ix, iy + 1, period, seed);
  const d = periodicHash(ix + 1, iy + 1, period, seed);

  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

function periodicFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicValueNoise(u, v, p, seed + o * 37);
    norm += amp;
    amp *= 0.52;
    p *= 2;
  }
  return sum / norm;
}

function createProceduralWeatherSkyTextures(): {
  clearTex: THREE.DataTexture;
  cloudyTex: THREE.DataTexture;
  stormyTex: THREE.DataTexture;
} {
  const size = 256;
  const clearData = new Uint8Array(size * size * 4);
  const cloudyData = new Uint8Array(size * size * 4);
  const stormyData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      // Domain-warp coordinates periodically so every texture tiles seamlessly across the sky dome
      const wx = (periodicFbm(u, v, 4, 3, 11) - 0.5) * 0.14;
      const wy = (periodicFbm(u, v, 4, 3, 29) - 0.5) * 0.14;
      const wu = u + wx;
      const wv = v + wy;

      // 1. CLEAR SKY TEXTURE: delicate wind-streaked cirrus wisps (R) + sparse fair cumulus (G) + airy shimmer (B)
      const cirrusStreak = periodicFbm(wu * 0.5 + wv * 0.25, wv * 1.5 - wu * 0.25, 6, 4, 101);
      const fairCumulus = periodicFbm(wu, wv, 5, 4, 151);
      const clearMicro = periodicValueNoise(u, v, 32, 199);
      clearData[idx] = Math.round(THREE.MathUtils.clamp(cirrusStreak * 255, 0, 255));
      clearData[idx + 1] = Math.round(THREE.MathUtils.clamp(fairCumulus * 255, 0, 255));
      clearData[idx + 2] = Math.round(THREE.MathUtils.clamp(clearMicro * 255, 0, 255));
      clearData[idx + 3] = 255;

      // 2. CLOUDY SKY TEXTURE: cohesive rolling stratocumulus blanket (R), billow volume (G), soft edge breakup (B)
      const overcastMacro = periodicFbm(wu, wv, 4, 4, 307);
      const overcastPuff = periodicFbm(wu + 0.23, wv + 0.41, 8, 4, 353);
      const overcastBreak = periodicFbm(u, v, 12, 3, 401);
      const cloudyDensity = THREE.MathUtils.clamp(overcastMacro * 0.62 + overcastPuff * 0.38, 0, 1);
      cloudyData[idx] = Math.round(cloudyDensity * 255);
      cloudyData[idx + 1] = Math.round(THREE.MathUtils.clamp(overcastPuff * 255, 0, 255));
      cloudyData[idx + 2] = Math.round(THREE.MathUtils.clamp(overcastBreak * 255, 0, 255));
      cloudyData[idx + 3] = 255;

      // 3. STORMY SKY TEXTURE: dense cumulonimbus anvil (R), deep turbulent base thickness (G), squall/lightning cells (B)
      const stormWarpX = (periodicFbm(u, v, 6, 3, 503) - 0.5) * 0.22;
      const stormWarpY = (periodicFbm(u, v, 6, 3, 547) - 0.5) * 0.22;
      const su = u + stormWarpX;
      const sv = v + stormWarpY;
      const anvil = periodicFbm(su, sv, 4, 5, 601);
      const ridgeBase = 1.0 - Math.abs(periodicFbm(su + 0.17, sv + 0.31, 6, 4, 653) * 2.0 - 1.0);
      const stormThickness = THREE.MathUtils.clamp(anvil * 0.55 + ridgeBase * 0.45, 0, 1);
      const squallCell = periodicFbm(su * 1.5, sv * 0.75, 8, 3, 709);
      stormyData[idx] = Math.round(THREE.MathUtils.clamp(anvil * 255, 0, 255));
      stormyData[idx + 1] = Math.round(stormThickness * 255);
      stormyData[idx + 2] = Math.round(THREE.MathUtils.clamp(squallCell * 255, 0, 255));
      stormyData[idx + 3] = 255;
    }
  }

  const makeTex = (data: Uint8Array): THREE.DataTexture => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    clearTex: makeTex(clearData),
    cloudyTex: makeTex(cloudyData),
    stormyTex: makeTex(stormyData),
  };
}

export interface SkyDomeBundle {
  mesh: THREE.Mesh;
  uniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uMoonDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uCloudTint: { value: THREE.Color };
    uScatterColor: { value: THREE.Color };
    uCityGlow: { value: THREE.Color };
    uStarOpacity: { value: number };
    uNightFactor: { value: number };
    uCloudCoverage: { value: number };
    uClearWeight: { value: number };
    uCloudyWeight: { value: number };
    uStormyWeight: { value: number };
    uTime: { value: number };
    uClearTex: { value: THREE.DataTexture };
    uCloudyTex: { value: THREE.DataTexture };
    uStormyTex: { value: THREE.DataTexture };
  };
  dispose: () => void;
}

export function createSkyDome(): SkyDomeBundle {
  const { clearTex, cloudyTex, stormyTex } = createProceduralWeatherSkyTextures();

  const uniforms = {
    uZenith: { value: new THREE.Color('#195ab8') },
    uHorizon: { value: new THREE.Color('#aed8fa') },
    uGround: { value: new THREE.Color('#2a3240') },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.4).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.4, -0.7, 0.4).normalize() },
    uSunColor: { value: new THREE.Color('#fff5dd') },
    uCloudTint: { value: new THREE.Color('#ffffff') },
    uScatterColor: { value: new THREE.Color('#c8ddf5') },
    uCityGlow: { value: new THREE.Color('#f7b55e') },
    uStarOpacity: { value: 0.0 },
    uNightFactor: { value: 0.0 },
    uCloudCoverage: { value: 0.46 },
    uClearWeight: { value: 1.0 },
    uCloudyWeight: { value: 0.0 },
    uStormyWeight: { value: 0.0 },
    uTime: { value: 0.0 },
    uClearTex: { value: clearTex },
    uCloudyTex: { value: cloudyTex },
    uStormyTex: { value: stormyTex },
  };

  const geometry = new THREE.SphereGeometry(680, 64, 40);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform vec3 uSunColor;
      uniform vec3 uCloudTint;
      uniform vec3 uScatterColor;
      uniform vec3 uCityGlow;
      uniform float uStarOpacity;
      uniform float uNightFactor;
      uniform float uCloudCoverage;
      uniform float uClearWeight;
      uniform float uCloudyWeight;
      uniform float uStormyWeight;
      uniform float uTime;
      uniform sampler2D uClearTex;
      uniform sampler2D uCloudyTex;
      uniform sampler2D uStormyTex;

      varying vec3 vWorldDir;

      // Precision-safe hash for crisp stars & distant storm lightning cells
      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      // True ray-sphere intersection with curved atmospheric cloud layer
      float intersectCloudShell(float rayY, float shellHeight) {
        float rEarth = 26.0;
        float rCloud = rEarth + shellHeight;
        float b = rEarth * max(rayY, 0.0);
        return sqrt(b * b + rCloud * rCloud - rEarth * rEarth) - b;
      }

      float safePow(float x, float y) {
        return x > 0.00001 ? pow(x, y) : 0.0;
      }

      // Samples the dynamically blended Clear / Cloudy / Stormy procedural sky textures
      // Returns vec3(density, opticalThickness, detailAccent)
      vec3 sampleWeatherCloudField(vec2 uv, float windPhase) {
        vec2 clearUv = uv * 0.145 + vec2(windPhase * 0.0042, windPhase * 0.0018);
        vec2 cloudyUv = uv * 0.135 + vec2(windPhase * 0.0065, windPhase * 0.0031);
        vec2 stormUv = uv * 0.120 + vec2(windPhase * 0.0115, windPhase * 0.0062);

        vec3 tClear = texture2D(uClearTex, clearUv).rgb;
        vec3 tCloudy = texture2D(uCloudyTex, cloudyUv).rgb;
        vec3 tCloudyHi = texture2D(uCloudyTex, cloudyUv * 2.15 + vec2(0.31, -0.19)).rgb;
        vec3 tStorm = texture2D(uStormyTex, stormUv).rgb;
        vec3 tStormHi = texture2D(uStormyTex, stormUv * 2.35 + vec2(-0.27, 0.42)).rgb;

        // 1. Clear fair-weather cumulus tufts
        float clearThresh = mix(0.68, 0.56, clamp(uCloudCoverage, 0.0, 1.0));
        float dClear = smoothstep(clearThresh, clearThresh + 0.22, tClear.g) * 0.72;
        float thickClear = dClear * (0.45 + 0.55 * tClear.g);

        // 2. Cloudy rolling stratocumulus deck
        float cloudyRaw = tCloudy.r * 0.68 + tCloudyHi.g * 0.32;
        float dCloudy = smoothstep(0.34, 0.68, cloudyRaw);
        float thickCloudy = dCloudy * (0.55 + 0.45 * tCloudy.g);

        // 3. Stormy brooding cumulonimbus anvil + heavy storm bases
        float stormRaw = tStorm.r * 0.64 + tStormHi.g * 0.36;
        float dStorm = smoothstep(0.20, 0.56, stormRaw);
        float thickStorm = dStorm * (0.72 + 0.58 * tStorm.g);

        float density = dClear * uClearWeight + dCloudy * uCloudyWeight + dStorm * uStormyWeight;
        float thickness = thickClear * uClearWeight + thickCloudy * uCloudyWeight + thickStorm * uStormyWeight;
        float accent = tClear.r * uClearWeight + tCloudy.b * uCloudyWeight + tStorm.b * uStormyWeight;

        return vec3(clamp(density, 0.0, 1.0), clamp(thickness, 0.0, 1.35), accent);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float y = dir.y;
        float overcastAmt = clamp(uCloudyWeight * 0.72 + uStormyWeight, 0.0, 1.0);

        // Physically inspired atmospheric Rayleigh gradient matched to weather-modulated lighting
        float horizonExp = mix(2.85, 1.75, overcastAmt);
        float horizonCurve = safePow(1.0 - clamp(y, 0.0, 1.0), horizonExp);
        vec3 sky = mix(uZenith, uHorizon, horizonCurve);

        // Harmonized Rayleigh/Mie atmospheric scattering tint across mid-sky dome
        float midScatter = safePow(1.0 - clamp(y, 0.0, 1.0), 1.6) * (0.14 + 0.16 * uCloudyWeight);
        sky = mix(sky, uScatterColor, midScatter * (1.0 - 0.55 * uNightFactor));

        // Warm subtle metropolitan horizon skyglow at night (reflected under storm clouds too)
        float urbanHaze = safePow(1.0 - clamp(abs(y), 0.0, 1.0), mix(6.0, 3.8, overcastAmt)) * uNightFactor;
        sky += uCityGlow * urbanHaze * (0.14 + 0.08 * overcastAmt);

        if (y < 0.0) {
          sky = mix(uHorizon, uGround, smoothstep(0.0, -0.22, y));
        }

        // Solar Mie forward-scattering halo + luminous disc (veiled naturally by cloudy & stormy skies)
        vec3 sunDirN = normalize(uSunDir);
        float sunCos = clamp(dot(dir, sunDirN), 0.0, 1.0);
        float sunAbove = smoothstep(-0.12, 0.06, sunDirN.y);
        float clearSunMask = clamp(1.0 - uCloudyWeight * 0.65 - uStormyWeight * 0.92, 0.06, 1.0);
        float mieWide = safePow(sunCos, mix(6.0, 3.2, overcastAmt)) * (0.32 * (1.0 - uStormyWeight * 0.55));
        float mieCore = safePow(sunCos, 46.0) * 0.66 * clearSunMask;
        float sunDisc = smoothstep(0.9985, 0.99945, sunCos) * clamp(1.0 - uCloudyWeight * 0.85 - uStormyWeight * 0.98, 0.0, 1.0);
        vec3 sunScatterCol = mix(uSunColor, uScatterColor, overcastAmt * 0.45);
        sky += sunScatterCol * ((mieWide + mieCore) * (0.58 + 0.62 * (1.0 - max(sunDirN.y, 0.0))) + sunDisc * 3.2) * sunAbove;

        // Golden-hour / sunrise horizon blaze around solar azimuth
        float twilightBand = safePow(1.0 - clamp(abs(y), 0.0, 1.0), 6.2) * safePow(sunCos, 2.0) * (1.0 - smoothstep(0.14, 0.55, sunDirN.y)) * sunAbove;
        sky += mix(uSunColor, uScatterColor, overcastAmt * 0.4) * twilightBand * (0.52 * (1.0 - uStormyWeight * 0.72));

        // Lunar disc & atmospheric halo (diffused by clouds)
        vec3 moonDirN = normalize(uMoonDir);
        float moonCos = clamp(dot(dir, moonDirN), 0.0, 1.0);
        float moonAbove = smoothstep(-0.05, 0.12, moonDirN.y);
        float moonVis = clamp(1.0 - uCloudyWeight * 0.65 - uStormyWeight * 0.92, 0.05, 1.0);
        float moonHalo = (safePow(moonCos, 16.0) * 0.18 + safePow(moonCos, 140.0) * 0.46) * moonVis;
        float moonDisc = smoothstep(0.99905, 0.9996, moonCos) * clamp(1.0 - uCloudyWeight * 0.85 - uStormyWeight, 0.0, 1.0);
        vec3 moonCol = vec3(0.84, 0.92, 1.0);
        sky += moonCol * (moonHalo + moonDisc * 2.1) * moonAbove * (0.4 + 0.6 * uNightFactor);

        // Crisp twinkling stars at night (occluded naturally by clouds and stormy overcast)
        if (uStarOpacity > 0.01 && y > 0.03) {
          vec2 starUv = (dir.xz / (y + 0.35)) * 185.0;
          vec2 starGrid = floor(starUv);
          float starRand = hash21(starGrid);
          if (starRand > 0.993) {
            vec2 starFrac = fract(starUv) - 0.5;
            float dist = length(starFrac);
            float twinkle = 0.66 + 0.34 * sin(uTime * 2.4 + starRand * 260.0);
            float starSpot = smoothstep(0.26, 0.02, dist) * twinkle;
            float elevFade = smoothstep(0.03, 0.28, y);
            vec3 starTint = mix(vec3(0.80, 0.90, 1.0), vec3(1.0, 0.93, 0.82), fract(starRand * 71.3));
            sky += starTint * starSpot * uStarOpacity * elevFade * 1.45;
          }
        }

        // Curved-shell Clear / Cloudy / Stormy procedural textured sky layers
        if (y > 0.006) {
          // 1. High-altitude clear cirrus veil (most visible in Clear mode, softly veiled in Cloudy)
          float cirrusVis = clamp(uClearWeight + uCloudyWeight * 0.35, 0.0, 1.0);
          if (cirrusVis > 0.01) {
            float tCirrus = intersectCloudShell(y, 1.9);
            vec2 cirrusUv = dir.xz * tCirrus * 0.09 + vec2(uTime * 0.0022, uTime * 0.0009);
            float cTex = texture2D(uClearTex, cirrusUv).r;
            float cirrusDensity = smoothstep(0.52, 0.78, cTex) * 0.28 * cirrusVis;
            float cirrusAerial = exp(-max(0.0, tCirrus - 2.0) * 0.18) * smoothstep(0.006, 0.14, y);
            vec3 cirrusCol = mix(uCloudTint, uScatterColor, 0.32) + uSunColor * safePow(sunCos, 8.0) * 0.20 * sunAbove;
            sky = mix(sky, cirrusCol, cirrusDensity * cirrusAerial * (1.0 - 0.62 * uNightFactor));
          }

          // 2. Primary weather-blended cloud deck (Clear tufts <-> Cloudy blanket <-> Stormy cumulonimbus)
          float shellHeight = mix(1.05, 0.78, uStormyWeight);
          float tCloud = intersectCloudShell(y, shellHeight);
          vec2 cloudUv = dir.xz * tCloud * 0.68;

          vec3 cSample = sampleWeatherCloudField(cloudUv, uTime);
          float d0 = cSample.x;
          float thick0 = cSample.y;
          float stormAccent = cSample.z;

          if (d0 > 0.004) {
            vec3 lightDir = mix(sunDirN, moonDirN, uNightFactor);
            vec2 lightStep = lightDir.xz / max(0.35, lightDir.y + 0.42);
            float stepLen = length(lightStep);
            if (stepLen > 1.8) {
              lightStep *= 1.8 / stepLen;
            }

            float d1 = sampleWeatherCloudField(cloudUv + lightStep * 0.14, uTime).y;
            float d2 = sampleWeatherCloudField(cloudUv + lightStep * 0.36, uTime).y;

            // Beer-Lambert optical transmittance + deeper shadow core for stormy thunderheads
            float extCoeff = mix(1.18, 1.72, uStormyWeight);
            float opticalDepth = thick0 * 0.38 + d1 * 0.95 + d2 * 1.10;
            float transmittance = exp(-opticalDepth * extCoeff);
            float powder = mix(0.64, 0.42, uStormyWeight) + (1.0 - mix(0.64, 0.42, uStormyWeight)) * (1.0 - exp(-d0 * 2.8));
            float directLit = clamp(transmittance * powder * mix(1.25, 0.95, uStormyWeight), 0.0, 1.0);

            // Soft Henyey-Greenstein forward scattering around sun/moon
            float forwardScatter = (safePow(sunCos, 6.0) * 0.32 + safePow(sunCos, 28.0) * 0.72)
              * (1.0 - d0 * 0.45) * sunAbove * (1.0 - uStormyWeight * 0.62);
            float moonScatter = safePow(moonCos, 10.0) * 0.24 * moonAbove * uNightFactor * (1.0 - uStormyWeight * 0.75);

            // Harmonious daytime cloud shading matched to weather-modulated sky scatter
            vec3 stormUnderside = mix(uZenith * 0.48 + uHorizon * 0.26, uCloudTint * 0.46, 0.5);
            vec3 clearDayBase = mix(uZenith * 0.55 + uHorizon * 0.45, uCloudTint * 0.74, 0.58);
            vec3 dayBase = mix(clearDayBase, stormUnderside, uStormyWeight * 0.85 + uCloudyWeight * 0.25);

            vec3 dayTop = mix(uCloudTint * 1.06, uScatterColor * 1.02, uCloudyWeight * 0.35 + uStormyWeight * 0.25)
              + uSunColor * (0.20 * sunAbove * (1.0 - uStormyWeight * 0.65) + forwardScatter * 0.85);
            vec3 dayCloud = mix(dayBase, dayTop, directLit);

            // Night cloud shading with city-glow underlighting
            vec3 nightBase = mix(uZenith * 0.88, uHorizon * 0.78, 0.5)
              + uCityGlow * (0.14 + 0.09 * overcastAmt) * (1.0 - y * 0.55);
            vec3 nightTop = mix(uCloudTint * 0.88, vec3(0.52, 0.64, 0.84), 0.28 * (1.0 - uStormyWeight * 0.65))
              + moonCol * moonScatter;
            vec3 nightCloud = mix(nightBase, nightTop, directLit * 0.75);

            vec3 cloudCol = mix(dayCloud, nightCloud, uNightFactor);

            // Subtle distant intra-cloud sheet lightning inside deep storm anvil cells
            if (uStormyWeight > 0.45) {
              float boltSlot = floor(uTime * 0.42);
              float boltSeed = hash21(vec2(boltSlot, 19.7));
              float boltTime = fract(uTime * 0.42);
              float boltTrigger = step(0.74, boltSeed);
              // Brief double-flicker envelope (tasteful, non-blinding)
              float flicker = exp(-abs(boltTime - 0.12) * 34.0) + 0.55 * exp(-abs(boltTime - 0.23) * 42.0);
              vec2 boltCenter = vec2(hash21(vec2(boltSlot, 3.1)) - 0.5, hash21(vec2(boltSlot, 7.7)) - 0.5) * 4.5;
              float cellDist = length(dir.xz * 2.6 - boltCenter);
              float sheetGlow = exp(-cellDist * cellDist * 1.35)
                * smoothstep(0.56, 0.86, stormAccent)
                * smoothstep(0.45, 0.92, uStormyWeight)
                * boltTrigger * flicker;
              cloudCol += vec3(0.68, 0.82, 1.0) * sheetGlow * 0.58;
            }

            // Aerial perspective dissolves distant horizon clouds smoothly into weather-matched horizon haze
            float aerialFade = exp(-max(0.0, tCloud - 1.35) * mix(0.28, 0.36, uStormyWeight));
            cloudCol = mix(uHorizon, cloudCol, 0.30 + 0.70 * aerialFade);

            float horizonMask = smoothstep(0.006, 0.10, y);
            float maxAlpha = mix(0.92, 0.98, uStormyWeight);
            float cloudAlpha = clamp(d0 * maxAlpha, 0.0, maxAlpha) * horizonMask * (0.36 + 0.64 * aerialFade);
            sky = mix(sky, cloudCol, cloudAlpha);
          }

          // 3. Soft rain-curtain horizon veil during stormy weather
          if (uStormyWeight > 0.05) {
            float curtainBand = safePow(1.0 - clamp(y, 0.0, 1.0), 5.2);
            float curtainTex = texture2D(uStormyTex, vec2(atan(dir.z, dir.x) * 0.9 + uTime * 0.005, y * 1.6)).b;
            float curtainMask = curtainBand * (0.28 + 0.22 * curtainTex) * uStormyWeight;
            vec3 curtainCol = mix(uHorizon, uScatterColor * 0.82, 0.45);
            sky = mix(sky, curtainCol, clamp(curtainMask, 0.0, 0.55));
          }
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'SkyDome';
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms,
    dispose: () => {
      clearTex.dispose();
      cloudyTex.dispose();
      stormyTex.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

export function syncSharedUniforms(
  shared: SharedAtmosphereUniforms,
  skyState: EvaluatedSkyState,
  elapsedSec: number
): void {
  shared.uTime.value = elapsedSec;
  shared.uHour.value = skyState.hour;
  shared.uSkyZenith.value.copy(skyState.zenith);
  shared.uSkyHorizon.value.copy(skyState.horizon);
  shared.uSunDir.value.copy(skyState.sunDir);
  shared.uSunColor.value.copy(skyState.keyLightColor);
  shared.uSunIntensity.value = skyState.keyLightIntensity;
  shared.uCityGlow.value.copy(skyState.cityGlow);
  shared.uCloudTint.value.copy(skyState.cloudTint);
  shared.uNightFactor.value = skyState.nightFactor;
  shared.uWindowGlow.value = skyState.windowGlowFactor;
}
