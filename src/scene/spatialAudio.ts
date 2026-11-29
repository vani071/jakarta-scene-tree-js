import * as THREE from 'three';
import type { CameraPresetId } from './types';

export interface SpatialAudioUpdateParams {
  delta: number;
  elapsedSec: number;
  camera: THREE.PerspectiveCamera;
  activePreset: CameraPresetId;
  hour: number;
  nightFactor: number;
  rainIntensity: number;
  snowIntensity: number;
  flockCenter: THREE.Vector3;
  airborneRatio: number;
}

export interface SpatialAudioManager {
  setEnabled: (enabled: boolean) => void;
  isEnabled: () => boolean;
  triggerSeismicStomp: (intensity: number) => void;
  triggerThunder: (intensity: number, delaySec?: number) => void;
  triggerGodzillaRoar: (intensity: number) => void;
  update: (params: SpatialAudioUpdateParams) => void;
  dispose: () => void;
}

interface PresetAcousticBias {
  windGain: number;
  windFreq: number;
  trafficGain: number;
  trafficFreq: number;
  gardenGain: number;
  birdGain: number;
  birdFreqScale: number;
}

const PRESET_ACOUSTICS: Record<CameraPresetId, PresetAcousticBias> = {
  monas: {
    windGain: 1.0,
    windFreq: 420,
    trafficGain: 0.85,
    trafficFreq: 260,
    gardenGain: 0.55,
    birdGain: 0.78,
    birdFreqScale: 1.0,
  },
  garden: {
    windGain: 0.52,
    windFreq: 260,
    trafficGain: 0.42,
    trafficFreq: 175,
    gardenGain: 1.35,
    birdGain: 1.35,
    birdFreqScale: 1.08,
  },
  canyon: {
    windGain: 0.78,
    windFreq: 350,
    trafficGain: 1.35,
    trafficFreq: 390,
    gardenGain: 0.32,
    birdGain: 0.58,
    birdFreqScale: 0.96,
  },
  aerial: {
    windGain: 1.55,
    windFreq: 690,
    trafficGain: 0.36,
    trafficFreq: 165,
    gardenGain: 0.1,
    birdGain: 0.34,
    birdFreqScale: 0.82,
  },
};

function createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
      b6 = white * 0.115926;
    }
  }
  return buffer;
}

function createBrownNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.024 * white) / 1.024;
      out[i] = Math.max(-1, Math.min(1, last * 2.8));
    }
  }
  return buffer;
}

function setPannerPos(panner: PannerNode, x: number, y: number, z: number, now: number): void {
  if (panner.positionX) {
    panner.positionX.setTargetAtTime(x, now, 0.08);
    panner.positionY.setTargetAtTime(y, now, 0.08);
    panner.positionZ.setTargetAtTime(z, now, 0.08);
  } else {
    panner.setPosition(x, y, z);
  }
}

function setListenerPose(
  listener: AudioListener,
  pos: THREE.Vector3,
  fwd: THREE.Vector3,
  up: THREE.Vector3,
  now: number
): void {
  if (listener.positionX) {
    listener.positionX.setTargetAtTime(pos.x, now, 0.04);
    listener.positionY.setTargetAtTime(pos.y, now, 0.04);
    listener.positionZ.setTargetAtTime(pos.z, now, 0.04);
    listener.forwardX.setTargetAtTime(fwd.x, now, 0.04);
    listener.forwardY.setTargetAtTime(fwd.y, now, 0.04);
    listener.forwardZ.setTargetAtTime(fwd.z, now, 0.04);
    listener.upX.setTargetAtTime(up.x, now, 0.04);
    listener.upY.setTargetAtTime(up.y, now, 0.04);
    listener.upZ.setTargetAtTime(up.z, now, 0.04);
  } else {
    listener.setPosition(pos.x, pos.y, pos.z);
    listener.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
  }
}

/**
 * Evaluates urban traffic activity curve across the 24-hour cycle:
 * morning commute (07-09:30), steady daytime, evening rush (16:30-20:00), hushed late night.
 */
function evaluateTrafficActivity(hour: number): number {
  const morningPeak = Math.exp(-Math.pow((hour - 8.2) / 2.0, 2)) * 0.42;
  const eveningPeak = Math.exp(-Math.pow((hour - 18.0) / 2.4, 2)) * 0.52;
  const dayBase =
    THREE.MathUtils.smoothstep(hour, 5.2, 8.0) *
    (1 - THREE.MathUtils.smoothstep(hour, 20.5, 23.8)) *
    0.45;
  return THREE.MathUtils.clamp(0.18 + dayBase + morningPeak + eveningPeak, 0.16, 1.0);
}

/**
 * Evaluates bird song activity curve: strong dawn chorus, calm daytime, fading at dusk.
 */
function evaluateBirdActivity(hour: number): number {
  const dawnChorus = Math.exp(-Math.pow((hour - 6.6) / 1.7, 2)) * 0.65;
  const dayWindow =
    THREE.MathUtils.smoothstep(hour, 5.0, 6.2) *
    (1 - THREE.MathUtils.smoothstep(hour, 17.5, 19.3));
  return THREE.MathUtils.clamp(dayWindow * 0.55 + dawnChorus, 0, 1);
}

/**
 * Procedural Web Audio API 3D spatial soundscape manager.
 * Synthesizes subtle altitude wind, spatialized avenue traffic, Taman Medan Merdeka
 * fountain shimmer, nocturnal crickets, weather ambience, and 3D-positioned bird chirps
 * that dynamically shift in volume and frequency with camera view, altitude, time of day, and weather.
 */
export function createSpatialAudioManager(): SpatialAudioManager {
  let ctx: AudioContext | null = null;
  let enabled = true;
  let disposed = false;
  let unlocked = false;

  // Audio graph nodes (created lazily on first user interaction)
  let masterGain: GainNode | null = null;
  let windFilter: BiquadFilterNode | null = null;
  let windLowpass: BiquadFilterNode | null = null;
  let windGain: GainNode | null = null;

  let trafficFilterA: BiquadFilterNode | null = null;
  let trafficFilterB: BiquadFilterNode | null = null;
  let trafficGainA: GainNode | null = null;
  let trafficGainB: GainNode | null = null;

  let gardenFilter: BiquadFilterNode | null = null;
  let gardenGain: GainNode | null = null;

  let cricketGain: GainNode | null = null;
  let cricketLfo: OscillatorNode | null = null;

  let rainFilter: BiquadFilterNode | null = null;
  let rainGain: GainNode | null = null;

  let birdBusGain: GainNode | null = null;
  let birdPanner: PannerNode | null = null;

  const activeSources: AudioScheduledSourceNode[] = [];

  // Smoothly damped acoustic state
  let smoothWindGain = 0.08;
  let smoothWindFreq = 400;
  let smoothTrafficGain = 0.08;
  let smoothTrafficFreq = 260;
  let smoothGardenGain = 0.04;
  let smoothBirdGain = 0.1;
  let smoothBirdFreqScale = 1.0;

  let nextChirpCountdown = 1.4;
  let nextCarSwellCountdown = 4.5;

  const _camForward = new THREE.Vector3();
  const _camUp = new THREE.Vector3();
  const _chirpPos = new THREE.Vector3();

  const initGraph = () => {
    if (ctx || disposed) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      ctx = new AudioCtx();
    } catch {
      return;
    }

    const now = ctx.currentTime;
    const pinkBuf = createPinkNoiseBuffer(ctx, 6.0);
    const brownBuf = createBrownNoiseBuffer(ctx, 6.0);

    // Master bus with gentle soft limiter feel (low ceiling for serene subtlety)
    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    const masterComp = ctx.createDynamicsCompressor();
    masterComp.threshold.value = -16;
    masterComp.knee.value = 18;
    masterComp.ratio.value = 3;
    masterGain.connect(masterComp);
    masterComp.connect(ctx.destination);

    // === 1. HIGH-ALTITUDE & SKYLINE WIND BED ===
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = pinkBuf;
    windSrc.loop = true;

    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(380, now);
    windFilter.Q.setValueAtTime(0.85, now);

    windLowpass = ctx.createBiquadFilter();
    windLowpass.type = 'lowpass';
    windLowpass.frequency.setValueAtTime(920, now);

    // Slow gust modulation LFO on wind filter cutoff
    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.setValueAtTime(0.09, now);
    const windLfoDepth = ctx.createGain();
    windLfoDepth.gain.setValueAtTime(115, now);
    windLfo.connect(windLfoDepth);
    windLfoDepth.connect(windFilter.frequency);

    windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.06, now);

    windSrc.connect(windFilter);
    windFilter.connect(windLowpass);
    windLowpass.connect(windGain);
    windGain.connect(masterGain);

    windSrc.start(now);
    windLfo.start(now);
    activeSources.push(windSrc, windLfo);

    // === 2. SPATIALIZED AVENUE TRAFFIC HUM (Two Opposed 3D Boulevard Emitters) ===
    const createTrafficEmitter = (
      x: number,
      y: number,
      z: number,
      offsetSec: number
    ): { filter: BiquadFilterNode; gain: GainNode } => {
      const src = ctx!.createBufferSource();
      src.buffer = brownBuf;
      src.loop = true;

      const filter = ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240, now);
      filter.Q.setValueAtTime(0.6, now);

      const gain = ctx!.createGain();
      gain.gain.setValueAtTime(0.08, now);

      const panner = ctx!.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 32;
      panner.maxDistance = 420;
      panner.rolloffFactor = 1.1;
      setPannerPos(panner, x, y, z, now);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(masterGain!);

      src.start(now, offsetSec);
      activeSources.push(src);
      return { filter, gain };
    };

    const emitterA = createTrafficEmitter(-76, 3, 28, 0.0);
    const emitterB = createTrafficEmitter(76, 3, -24, 2.7);
    trafficFilterA = emitterA.filter;
    trafficGainA = emitterA.gain;
    trafficFilterB = emitterB.filter;
    trafficGainB = emitterB.gain;

    // === 3. TAMAN MEDAN MERDEKA FOUNTAIN & FOLIAGE BED (Spatialized at Park Center) ===
    const gardenSrc = ctx.createBufferSource();
    gardenSrc.buffer = pinkBuf;
    gardenSrc.loop = true;

    gardenFilter = ctx.createBiquadFilter();
    gardenFilter.type = 'bandpass';
    gardenFilter.frequency.setValueAtTime(1450, now);
    gardenFilter.Q.setValueAtTime(0.55, now);

    gardenGain = ctx.createGain();
    gardenGain.gain.setValueAtTime(0.02, now);

    const gardenPanner = ctx.createPanner();
    gardenPanner.panningModel = 'HRTF';
    gardenPanner.distanceModel = 'inverse';
    gardenPanner.refDistance = 18;
    gardenPanner.maxDistance = 190;
    gardenPanner.rolloffFactor = 1.65;
    setPannerPos(gardenPanner, 0, 2.0, 12, now);

    gardenSrc.connect(gardenFilter);
    gardenFilter.connect(gardenGain);
    gardenGain.connect(gardenPanner);
    gardenPanner.connect(masterGain);

    gardenSrc.start(now, 1.3);
    activeSources.push(gardenSrc);

    // === 4. NOCTURNAL GARDEN CRICKETS (Subtle Pulsed High-Frequency Park Chorus) ===
    const cricketOscA = ctx.createOscillator();
    cricketOscA.type = 'sine';
    cricketOscA.frequency.setValueAtTime(4180, now);
    const cricketOscB = ctx.createOscillator();
    cricketOscB.type = 'sine';
    cricketOscB.frequency.setValueAtTime(4415, now);

    const cricketPulse = ctx.createGain();
    cricketPulse.gain.setValueAtTime(0.0, now);

    cricketLfo = ctx.createOscillator();
    cricketLfo.type = 'sine';
    cricketLfo.frequency.setValueAtTime(4.2, now);
    const cricketLfoAmp = ctx.createGain();
    cricketLfoAmp.gain.setValueAtTime(0.5, now);
    cricketLfo.connect(cricketLfoAmp);
    cricketLfoAmp.connect(cricketPulse.gain);

    cricketGain = ctx.createGain();
    cricketGain.gain.setValueAtTime(0.0001, now);

    cricketOscA.connect(cricketPulse);
    cricketOscB.connect(cricketPulse);
    cricketPulse.connect(cricketGain);
    cricketGain.connect(gardenPanner);

    cricketOscA.start(now);
    cricketOscB.start(now);
    cricketLfo.start(now);
    activeSources.push(cricketOscA, cricketOscB, cricketLfo);

    // === 5. WEATHER RAIN / SNOW ATMOSPHERE ===
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = pinkBuf;
    rainSrc.loop = true;

    rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.setValueAtTime(2200, now);
    rainFilter.Q.setValueAtTime(0.45, now);

    rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0.0001, now);

    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(masterGain);

    rainSrc.start(now, 3.1);
    activeSources.push(rainSrc);

    // === 6. 3D SPATIALIZED BIRD CHIRP BUS ===
    birdBusGain = ctx.createGain();
    birdBusGain.gain.setValueAtTime(0.18, now);

    birdPanner = ctx.createPanner();
    birdPanner.panningModel = 'HRTF';
    birdPanner.distanceModel = 'inverse';
    birdPanner.refDistance = 32;
    birdPanner.maxDistance = 340;
    birdPanner.rolloffFactor = 1.05;
    setPannerPos(birdPanner, 12, 24, 18, now);

    // Subtle open-air echo tail so chirps sit naturally inside the skyline canyon
    const delay = ctx.createDelay(0.5);
    delay.delayTime.setValueAtTime(0.19, now);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(2400, now);
    const delayFb = ctx.createGain();
    delayFb.gain.setValueAtTime(0.18, now);

    birdBusGain.connect(birdPanner);
    birdBusGain.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(delayFb);
    delayFb.connect(birdPanner);
    birdPanner.connect(masterGain);
  };

  /**
   * Triggers a single delicate, procedural bird chirp/whistle routed through the 3D bird panner.
   */
  const triggerBirdChirp = (
    worldPos: THREE.Vector3,
    freqScale: number,
    isAerialCall: boolean
  ) => {
    if (!ctx || !birdBusGain || !birdPanner || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    setPannerPos(birdPanner, worldPos.x, worldPos.y, worldPos.z, now);

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';

    if (isAerialCall) {
      // Soft distant soaring gull/egret gliding whistle
      const base = (1280 + Math.random() * 420) * freqScale;
      osc.frequency.setValueAtTime(base * 1.15, now);
      osc.frequency.exponentialRampToValueAtTime(base * 0.78, now + 0.34);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.065, now + 0.045);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

      osc.connect(env);
      env.connect(birdBusGain);
      osc.start(now);
      osc.stop(now + 0.42);
      return;
    }

    // Tropical urban songbird: delicate 2- or 3-note melodic chirp
    const notes = Math.random() > 0.4 ? 2 : 3;
    const rootFreq = (2450 + Math.random() * 1150) * freqScale;

    let t = now;
    env.gain.setValueAtTime(0.0001, now);

    for (let n = 0; n < notes; n++) {
      const dur = 0.065 + Math.random() * 0.055;
      const startF = rootFreq * (0.94 + Math.random() * 0.16);
      const endF = startF * (n % 2 === 0 ? 1.18 + Math.random() * 0.12 : 0.84 + Math.random() * 0.08);

      osc.frequency.setValueAtTime(startF, t);
      osc.frequency.exponentialRampToValueAtTime(endF, t + dur);

      const peak = 0.055 + Math.random() * 0.03;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak, t + dur * 0.25);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      t += dur + 0.045 + Math.random() * 0.04;
    }

    osc.connect(env);
    env.connect(birdBusGain);
    osc.start(now);
    osc.stop(t + 0.05);
  };

  /**
   * Subtle distant passing vehicle swell along the avenue filter.
   */
  const triggerPassingTrafficSwell = (activity: number, baseFreq: number) => {
    if (!ctx || !trafficFilterA || !trafficFilterB || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const filter = Math.random() > 0.5 ? trafficFilterA : trafficFilterB;
    const swellFreq = baseFreq * (1.28 + activity * 0.32);
    filter.frequency.setTargetAtTime(swellFreq, now, 0.7);
    filter.frequency.setTargetAtTime(baseFreq, now + 1.4, 1.1);
  };

  const unlockAudio = () => {
    if (disposed || !enabled) return;
    initGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        unlocked = true;
        if (ctx && masterGain && enabled && !disposed) {
          masterGain.gain.setTargetAtTime(0.56, ctx.currentTime, 0.45);
        }
      });
    } else if (ctx.state === 'running') {
      unlocked = true;
      if (masterGain && enabled) {
        masterGain.gain.setTargetAtTime(0.56, ctx.currentTime, 0.45);
      }
    }
  };

  const handleFirstInteraction = () => {
    if (enabled && !unlocked) {
      unlockAudio();
    }
  };

  window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
  window.addEventListener('keydown', handleFirstInteraction, { passive: true });

  const setEnabled = (nextEnabled: boolean) => {
    enabled = nextEnabled;
    if (enabled) {
      unlockAudio();
    } else if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.14);
    }
  };

  const update = (params: SpatialAudioUpdateParams) => {
    if (disposed || !ctx || ctx.state !== 'running' || !enabled) return;
    const {
      delta,
      camera,
      activePreset,
      hour,
      nightFactor,
      rainIntensity,
      snowIntensity,
      flockCenter,
      airborneRatio,
    } = params;

    const dt = Math.min(delta, 0.1);
    const now = ctx.currentTime;

    // 1. Sync 3D AudioListener pose with Three.js camera
    camera.getWorldDirection(_camForward);
    _camUp.copy(camera.up).applyQuaternion(camera.quaternion).normalize();
    setListenerPose(ctx.listener, camera.position, _camForward, _camUp, now);

    // 2. Compute smooth camera-view + physical altitude + distance acoustic weighting
    const bias = PRESET_ACOUSTICS[activePreset];
    const camAlt = Math.max(0, camera.position.y);
    const altitudeNorm = THREE.MathUtils.clamp((camAlt - 6) / 220, 0, 1);
    const distToPark = Math.hypot(camera.position.x, camera.position.z);
    const parkProximity = 1 - THREE.MathUtils.smoothstep(distToPark, 22, 130);

    const trafficActivity = evaluateTrafficActivity(hour);
    const birdActivity = evaluateBirdActivity(hour);
    const precipTotal = Math.min(1, rainIntensity + snowIntensity);

    // Smooth preset transition targets
    const targetWindGain =
      (0.048 + altitudeNorm * 0.095 + precipTotal * 0.042) *
      bias.windGain *
      (1.0 - nightFactor * 0.14);
    const targetWindFreq =
      (bias.windFreq * 0.65 + (240 + altitudeNorm * 560) * 0.35) *
      (1.0 - nightFactor * 0.18 + rainIntensity * 0.15);

    const targetTrafficGain =
      (0.075 + trafficActivity * 0.13) *
      bias.trafficGain *
      (1.0 - altitudeNorm * 0.48);
    const targetTrafficFreq =
      (bias.trafficFreq * 0.72 + (175 + trafficActivity * 165) * 0.28) *
      (1.0 - nightFactor * 0.22 - altitudeNorm * 0.25);

    const targetGardenGain =
      (0.015 + parkProximity * 0.048) * bias.gardenGain * (1.0 - altitudeNorm * 0.75);

    const targetBirdGain =
      0.22 * bias.birdGain * birdActivity * (0.25 + airborneRatio * 0.75) * (1.0 - rainIntensity * 0.88);
    const targetBirdFreqScale = bias.birdFreqScale * (1.0 - nightFactor * 0.08);

    const dampK = 2.6;
    smoothWindGain = THREE.MathUtils.damp(smoothWindGain, targetWindGain, dampK, dt);
    smoothWindFreq = THREE.MathUtils.damp(smoothWindFreq, targetWindFreq, dampK, dt);
    smoothTrafficGain = THREE.MathUtils.damp(smoothTrafficGain, targetTrafficGain, dampK, dt);
    smoothTrafficFreq = THREE.MathUtils.damp(smoothTrafficFreq, targetTrafficFreq, dampK, dt);
    smoothGardenGain = THREE.MathUtils.damp(smoothGardenGain, targetGardenGain, dampK, dt);
    smoothBirdGain = THREE.MathUtils.damp(smoothBirdGain, targetBirdGain, dampK, dt);
    smoothBirdFreqScale = THREE.MathUtils.damp(smoothBirdFreqScale, targetBirdFreqScale, dampK, dt);

    // 3. Apply smooth Web Audio parameter updates
    if (windGain && windFilter && windLowpass) {
      windGain.gain.setTargetAtTime(smoothWindGain, now, 0.18);
      windFilter.frequency.setTargetAtTime(smoothWindFreq, now, 0.25);
      windLowpass.frequency.setTargetAtTime(Math.min(1800, smoothWindFreq * 2.15), now, 0.25);
    }

    if (trafficGainA && trafficGainB && trafficFilterA && trafficFilterB) {
      trafficGainA.gain.setTargetAtTime(smoothTrafficGain, now, 0.22);
      trafficGainB.gain.setTargetAtTime(smoothTrafficGain * 0.92, now, 0.22);
      trafficFilterA.frequency.setTargetAtTime(Math.max(110, smoothTrafficFreq), now, 0.35);
      trafficFilterB.frequency.setTargetAtTime(Math.max(110, smoothTrafficFreq * 0.94), now, 0.35);
    }

    if (gardenGain && gardenFilter) {
      gardenGain.gain.setTargetAtTime(smoothGardenGain, now, 0.2);
      gardenFilter.frequency.setTargetAtTime(1250 + parkProximity * 550, now, 0.25);
    }

    if (cricketGain && cricketLfo) {
      const nightCrickets =
        THREE.MathUtils.smoothstep(nightFactor, 0.42, 0.85) *
        (1.0 - precipTotal * 0.92) *
        (0.25 + parkProximity * 0.75) *
        (1.0 - altitudeNorm * 0.85);
      cricketGain.gain.setTargetAtTime(0.0001 + nightCrickets * 0.014, now, 0.4);
      cricketLfo.frequency.setTargetAtTime(3.6 + (1.0 - rainIntensity) * 1.1, now, 0.4);
    }

    if (rainGain && rainFilter) {
      const weatherLevel =
        rainIntensity * 0.115 * (1.0 - altitudeNorm * 0.32) +
        snowIntensity * 0.028 * (0.65 + altitudeNorm * 0.35);
      rainGain.gain.setTargetAtTime(0.0001 + weatherLevel, now, 0.25);
      const weatherCutoff =
        rainIntensity > snowIntensity
          ? 1900 + (1.0 - altitudeNorm) * 1100
          : 780 + altitudeNorm * 420;
      rainFilter.frequency.setTargetAtTime(weatherCutoff, now, 0.3);
    }

    if (birdBusGain) {
      birdBusGain.gain.setTargetAtTime(Math.max(0.0001, smoothBirdGain), now, 0.2);
    }

    // 4. Schedule organic intermittent bird chirps spatialized to garden canopy / active flock
    if (birdActivity > 0.08 && rainIntensity < 0.55 && snowIntensity < 0.65) {
      nextChirpCountdown -= dt;
      if (nextChirpCountdown <= 0) {
        const isAerialCall = activePreset === 'aerial' || altitudeNorm > 0.48;
        if (isAerialCall) {
          _chirpPos.copy(flockCenter);
          _chirpPos.x += (Math.random() - 0.5) * 45;
          _chirpPos.z += (Math.random() - 0.5) * 45;
        } else if (activePreset === 'garden' || parkProximity > 0.55) {
          // Localized around Taman Medan Merdeka trees & garden canopy
          const angle = Math.random() * Math.PI * 2;
          const r = 14 + Math.random() * 28;
          _chirpPos.set(Math.cos(angle) * r, 5 + Math.random() * 14, Math.sin(angle) * r);
        } else {
          // Blend between live flock centroid and park edge
          _chirpPos.copy(flockCenter).multiplyScalar(0.65);
          _chirpPos.x += (Math.random() - 0.5) * 32;
          _chirpPos.z += (Math.random() - 0.5) * 32;
        }

        triggerBirdChirp(_chirpPos, smoothBirdFreqScale, isAerialCall);

        // Faster gentle cadence at dawn/garden, sparser in aerial or late afternoon
        const density = Math.max(0.2, birdActivity * bias.birdGain);
        nextChirpCountdown = (2.1 + Math.random() * 3.8) / density;
      }
    }

    // 5. Occasional subtle passing traffic swell on boulevards
    nextCarSwellCountdown -= dt;
    if (nextCarSwellCountdown <= 0) {
      triggerPassingTrafficSwell(trafficActivity, smoothTrafficFreq);
      nextCarSwellCountdown = 4.5 + Math.random() * 6.5;
    }
  };

  const dispose = () => {
    disposed = true;
    window.removeEventListener('pointerdown', handleFirstInteraction);
    window.removeEventListener('keydown', handleFirstInteraction);

    for (let i = 0; i < activeSources.length; i++) {
      try {
        activeSources[i].stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeSources.length = 0;

    if (ctx) {
      void ctx.close().catch(() => {});
      ctx = null;
    }
  };

  const triggerSeismicStomp = (intensity: number) => {
    if (disposed || !enabled || !ctx || ctx.state !== 'running' || !masterGain) return;
    const clamped = THREE.MathUtils.clamp(intensity, 0.15, 1.0);
    const now = ctx.currentTime;

    // Deep cinematic sub-bass earth impact (56Hz -> 22Hz pitch drop)
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(56, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + 0.65);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.42 * clamped, now + 0.035);
    oscGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.92);

    osc.connect(oscGain);
    oscGain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.96);

    // Low-passed seismic rumble crackle burst
    const rumbleLen = Math.floor(ctx.sampleRate * 0.75);
    const buf = ctx.createBuffer(1, rumbleLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < rumbleLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rumbleLen, 1.6);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(140, now);
    lpf.frequency.exponentialRampToValueAtTime(48, now + 0.72);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.26 * clamped, now);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.74);

    noise.connect(lpf);
    lpf.connect(nGain);
    nGain.connect(masterGain);
    noise.start(now);
    noise.stop(now + 0.75);
  };

  /**
   * Synthesizes a realistic rolling storm thunderclap synchronized with a lightning flash:
   * crisp electric crack transient followed by a multi-stage booming low-frequency rumble.
   */
  const triggerThunder = (intensity: number, delaySec = 0.18) => {
    if (disposed || !enabled || !ctx || ctx.state !== 'running' || !masterGain) return;
    const clamped = THREE.MathUtils.clamp(intensity, 0.25, 1.0);
    const startT = ctx.currentTime + Math.max(0.02, delaySec);

    // 1. Brief sharp high-voltage thunder crack transient
    const crackDur = 0.34;
    const crackBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * crackDur), ctx.sampleRate);
    const crackData = crackBuf.getChannelData(0);
    for (let i = 0; i < crackData.length; i++) {
      const t = i / crackData.length;
      const env = Math.pow(1 - t, 2.4) * (0.72 + 0.28 * Math.sin(t * 48.0));
      crackData[i] = (Math.random() * 2 - 1) * env;
    }
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = crackBuf;

    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(1150, startT);
    crackFilter.frequency.exponentialRampToValueAtTime(240, startT + crackDur);
    crackFilter.Q.setValueAtTime(0.9, startT);

    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.0001, startT);
    crackGain.gain.linearRampToValueAtTime(0.32 * clamped, startT + 0.015);
    crackGain.gain.exponentialRampToValueAtTime(0.0008, startT + crackDur);

    crackSrc.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(masterGain);
    crackSrc.start(startT);
    crackSrc.stop(startT + crackDur + 0.02);

    // 2. Deep rolling atmospheric thunderboom with secondary cloud-canyon echo swells
    const boomDur = 2.95;
    const boomBuf = ctx.createBuffer(2, Math.floor(ctx.sampleRate * boomDur), ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = boomBuf.getChannelData(ch);
      let last = 0;
      const phaseOff = ch * 1.4;
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length;
        const white = Math.random() * 2 - 1;
        last = (last + 0.065 * white) / 1.065;
        // Rolling multi-peak storm envelope (initial clap + 2 rolling aftershocks)
        const attack = Math.min(1, t * 28.0);
        const decay = Math.pow(1 - t, 1.55);
        const roll =
          0.65 +
          0.35 * Math.sin(t * 14.5 + phaseOff) * Math.cos(t * 6.2) +
          0.25 * Math.exp(-Math.pow((t - 0.34) / 0.09, 2));
        data[i] = Math.max(-1, Math.min(1, last * 4.2 * attack * decay * roll));
      }
    }

    const boomSrc = ctx.createBufferSource();
    boomSrc.buffer = boomBuf;

    const boomLpf = ctx.createBiquadFilter();
    boomLpf.type = 'lowpass';
    boomLpf.frequency.setValueAtTime(340, startT);
    boomLpf.frequency.exponentialRampToValueAtTime(62, startT + boomDur);
    boomLpf.Q.setValueAtTime(0.75, startT);

    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.001, startT);
    boomGain.gain.linearRampToValueAtTime(0.46 * clamped, startT + 0.06);
    boomGain.gain.exponentialRampToValueAtTime(0.0008, startT + boomDur);

    boomSrc.connect(boomLpf);
    boomLpf.connect(boomGain);
    boomGain.connect(masterGain);
    boomSrc.start(startT);
    boomSrc.stop(startT + boomDur + 0.04);
  };

  /**
   * Synthesizes Godzilla's signature colossal resonant kaiju roar:
   * metallic high-harmonic skreeonk attack sweeping down into a guttural sub-bass titan bellow.
   */
  const triggerGodzillaRoar = (intensity: number) => {
    if (disposed || !enabled || !ctx || ctx.state !== 'running' || !masterGain) return;
    const clamped = THREE.MathUtils.clamp(intensity, 0.35, 1.0);
    const now = ctx.currentTime;
    const totalDur = 2.85;

    // 1. Metallic resonant formant screech (FM-modulated sawtooth sweeping high -> guttural)
    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(520, now);
    carrier.frequency.exponentialRampToValueAtTime(640, now + 0.22);
    carrier.frequency.exponentialRampToValueAtTime(215, now + 1.15);
    carrier.frequency.exponentialRampToValueAtTime(68, now + totalDur);

    const modOsc = ctx.createOscillator();
    modOsc.type = 'triangle';
    modOsc.frequency.setValueAtTime(38, now);
    modOsc.frequency.linearRampToValueAtTime(19, now + totalDur);
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(145, now);
    modGain.gain.exponentialRampToValueAtTime(18, now + totalDur);
    modOsc.connect(modGain);
    modGain.connect(carrier.frequency);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1320, now);
    formant.frequency.exponentialRampToValueAtTime(420, now + 1.35);
    formant.frequency.exponentialRampToValueAtTime(160, now + totalDur);
    formant.Q.setValueAtTime(3.2, now);

    const screechGain = ctx.createGain();
    screechGain.gain.setValueAtTime(0.0001, now);
    screechGain.gain.linearRampToValueAtTime(0.28 * clamped, now + 0.14);
    screechGain.gain.setValueAtTime(0.24 * clamped, now + 0.72);
    screechGain.gain.exponentialRampToValueAtTime(0.0008, now + totalDur);

    carrier.connect(formant);
    formant.connect(screechGain);
    screechGain.connect(masterGain);
    carrier.start(now);
    modOsc.start(now);
    carrier.stop(now + totalDur + 0.05);
    modOsc.stop(now + totalDur + 0.05);

    // 2. Colossal sub-bass chest bellow (92Hz -> 34Hz)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(92, now + 0.08);
    subOsc.frequency.exponentialRampToValueAtTime(34, now + totalDur);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.36 * clamped, now + 0.25);
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + totalDur);

    subOsc.connect(subGain);
    subGain.connect(masterGain);
    subOsc.start(now);
    subOsc.stop(now + totalDur + 0.05);

    // 3. Raspy breathy kaiju throat texture
    const breathBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * totalDur), ctx.sampleRate);
    const bData = breathBuf.getChannelData(0);
    for (let i = 0; i < bData.length; i++) {
      const t = i / bData.length;
      const env = Math.sin(Math.min(1, t * 5.0) * Math.PI * 0.5) * Math.pow(1 - t, 1.35);
      bData[i] = (Math.random() * 2 - 1) * env * (0.7 + 0.3 * Math.sin(t * 72.0));
    }
    const breathSrc = ctx.createBufferSource();
    breathSrc.buffer = breathBuf;

    const breathFilter = ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.setValueAtTime(620, now);
    breathFilter.frequency.exponentialRampToValueAtTime(190, now + totalDur);
    breathFilter.Q.setValueAtTime(1.4, now);

    const breathGain = ctx.createGain();
    breathGain.gain.setValueAtTime(0.22 * clamped, now);
    breathGain.gain.exponentialRampToValueAtTime(0.0008, now + totalDur);

    breathSrc.connect(breathFilter);
    breathFilter.connect(breathGain);
    breathGain.connect(masterGain);
    breathSrc.start(now);
    breathSrc.stop(now + totalDur + 0.04);
  };

  return {
    setEnabled,
    isEnabled: () => enabled,
    triggerSeismicStomp,
    triggerThunder,
    triggerGodzillaRoar,
    update,
    dispose,
  };
}
