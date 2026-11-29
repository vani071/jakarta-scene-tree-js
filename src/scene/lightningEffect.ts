import { BlendFunction, Effect } from 'postprocessing';
import * as THREE from 'three';

const LIGHTNING_FRAGMENT_SHADER = /* glsl */ `
uniform float uFlashIntensity;
uniform vec2 uFlashOrigin;
uniform vec3 uFlashColor;
uniform float uBoltSeed;
uniform float uTime;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

// Procedural jagged screen-space lightning filament anchored near uFlashOrigin
float lightningBoltMask(vec2 uv, vec2 origin, float seed) {
  // Bolt descends from top sky edge through/near origin
  float topY = clamp(origin.y + 0.34, 0.72, 1.02);
  float botY = clamp(origin.y - 0.36, 0.14, 0.62);
  if (uv.y > topY || uv.y < botY) return 0.0;

  float t = clamp((topY - uv.y) / max(0.05, topY - botY), 0.0, 1.0);
  // Multi-octave jagged lateral displacement
  float jag =
    sin(t * 17.0 + seed * 19.3) * 0.026 +
    sin(t * 41.0 + seed * 7.1) * 0.013 +
    sin(t * 89.0 + seed * 31.7) * 0.0055;
  float slant = (hash11(seed * 3.7) - 0.5) * 0.18 * t;
  float boltX = origin.x + slant + jag;

  float dist = abs(uv.x - boltX);
  float core = exp(-dist * 340.0);
  float halo = exp(-dist * 34.0) * 0.42;

  // Secondary fork splitting partway down
  float forkStart = 0.28 + hash11(seed * 11.3) * 0.25;
  float forkMask = 0.0;
  if (t > forkStart) {
    float ft = (t - forkStart) / max(0.1, 1.0 - forkStart);
    float forkDir = hash11(seed * 5.9) > 0.5 ? 1.0 : -1.0;
    float forkJag = sin(ft * 29.0 + seed * 13.1) * 0.014;
    float forkX = boltX + forkDir * ft * 0.13 + forkJag;
    float fDist = abs(uv.x - forkX);
    forkMask = (exp(-fDist * 420.0) * 0.75 + exp(-fDist * 45.0) * 0.25) * (1.0 - ft * 0.75);
  }

  float verticalFade = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.78, 1.0, t));
  return (core + halo + forkMask) * verticalFade;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float flash = clamp(uFlashIntensity, 0.0, 1.5);
  if (flash <= 0.001) {
    outputColor = inputColor;
    return;
  }

  vec3 col = inputColor.rgb;

  // Radial cloud-sheet atmospheric bloom centered on strike origin (upper sky weighted)
  vec2 delta = uv - uFlashOrigin;
  delta.x *= 0.85;
  float dist = length(delta);
  float skyBias = smoothstep(0.05, 0.88, uv.y);
  float radialSheet = exp(-dist * 2.15) * (0.48 + 0.52 * skyBias);

  // Brief high-contrast exposure surge + cool electric veil across the frame
  float exposureBoost = 1.0 + flash * (0.42 + radialSheet * 0.85);
  col *= exposureBoost;

  // Additive sheet-lightning atmospheric scatter
  col += uFlashColor * flash * (0.12 + radialSheet * 0.62);

  // Crisp jagged electric discharge bolt during peak flash impulse
  float boltStrength = smoothstep(0.32, 0.95, flash);
  if (boltStrength > 0.001) {
    float bolt = lightningBoltMask(uv, uFlashOrigin, uBoltSeed);
    vec3 boltCol = mix(uFlashColor, vec3(1.0, 1.0, 1.0), 0.68);
    col += boltCol * bolt * boltStrength * 1.45;
  }

  outputColor = vec4(col, inputColor.a);
}
`;

/**
 * Custom pmndrs postprocessing Effect that merges screen-space storm & Godzilla roar
 * lightning flashes directly into the single existing EffectPass (zero extra passes).
 */
export class LightningFlashEffect extends Effect {
  private readonly intensityUniform: THREE.Uniform<number>;
  private readonly originUniform: THREE.Uniform<THREE.Vector2>;
  private readonly colorUniform: THREE.Uniform<THREE.Color>;
  private readonly seedUniform: THREE.Uniform<number>;
  private readonly timeUniform: THREE.Uniform<number>;

  constructor() {
    const intensityUniform = new THREE.Uniform(0.0);
    const originUniform = new THREE.Uniform(new THREE.Vector2(0.5, 0.78));
    const colorUniform = new THREE.Uniform(new THREE.Color('#cce4ff'));
    const seedUniform = new THREE.Uniform(1.0);
    const timeUniform = new THREE.Uniform(0.0);

    super('LightningFlashEffect', LIGHTNING_FRAGMENT_SHADER, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform<unknown>>([
        ['uFlashIntensity', intensityUniform],
        ['uFlashOrigin', originUniform],
        ['uFlashColor', colorUniform],
        ['uBoltSeed', seedUniform],
        ['uTime', timeUniform],
      ]),
    });

    this.intensityUniform = intensityUniform;
    this.originUniform = originUniform;
    this.colorUniform = colorUniform;
    this.seedUniform = seedUniform;
    this.timeUniform = timeUniform;
  }

  public setState(
    intensity: number,
    originX: number,
    originY: number,
    color: THREE.Color,
    seed: number,
    elapsedSec: number
  ): void {
    this.intensityUniform.value = intensity;
    this.originUniform.value.set(originX, originY);
    this.colorUniform.value.copy(color);
    this.seedUniform.value = seed;
    this.timeUniform.value = elapsedSec;
  }
}

export interface LightningFrameState {
  intensity: number;
  originX: number;
  originY: number;
  color: THREE.Color;
  seed: number;
  thunderTriggered: boolean;
  thunderIntensity: number;
  thunderDelaySec: number;
}

/**
 * Coordinates organic double-flicker storm lightning flashes during heavy rain/stormy weather
 * as well as on-demand atomic-cyan lightning strikes triggered by Godzilla's roar.
 */
export class LightningController {
  private active = false;
  private age = 0;
  private duration = 0.65;
  private peakStrength = 0.85;
  private doubleStrike = true;
  private isAtomic = false;

  private stormCooldown = 2.2;
  private wasStormy = false;
  private strikeCounter = 1;

  private readonly stormColor = new THREE.Color('#cfe6ff');
  private readonly atomicColor = new THREE.Color('#5ce4ff');

  public readonly state: LightningFrameState = {
    intensity: 0,
    originX: 0.52,
    originY: 0.78,
    color: new THREE.Color('#cfe6ff'),
    seed: 1.0,
    thunderTriggered: false,
    thunderIntensity: 0,
    thunderDelaySec: 0.2,
  };

  /**
   * Triggers a single lightning strike (either natural monsoon storm or Godzilla atomic roar).
   */
  public triggerStrike(options: {
    originX: number;
    originY: number;
    strength?: number;
    atomic?: boolean;
    thunderDelaySec?: number;
  }): void {
    this.active = true;
    this.age = 0;
    this.isAtomic = Boolean(options.atomic);
    this.peakStrength = THREE.MathUtils.clamp(options.strength ?? 0.9, 0.35, 1.35);
    this.doubleStrike = this.isAtomic || Math.random() > 0.25;
    this.duration = this.doubleStrike ? 0.78 : 0.48;
    this.strikeCounter += 1.37;

    this.state.originX = THREE.MathUtils.clamp(options.originX, 0.12, 0.88);
    this.state.originY = THREE.MathUtils.clamp(options.originY, 0.42, 0.92);
    this.state.color.copy(this.isAtomic ? this.atomicColor : this.stormColor);
    this.state.seed = this.strikeCounter;

    this.state.thunderTriggered = true;
    this.state.thunderIntensity = THREE.MathUtils.clamp(this.peakStrength, 0.45, 1.0);
    this.state.thunderDelaySec = options.thunderDelaySec ?? (this.isAtomic ? 0.06 : 0.16 + Math.random() * 0.36);
  }

  public update(delta: number, rainIntensity: number): LightningFrameState {
    this.state.thunderTriggered = false;
    this.state.thunderIntensity = 0;

    const dt = Math.min(delta, 0.1);
    const isStormy = rainIntensity > 0.52;

    // Schedule natural storm lightning during stormy rain weather
    if (isStormy) {
      if (!this.wasStormy) {
        // Trigger a welcome storm flash soon after storm weather engages
        this.stormCooldown = 1.6 + Math.random() * 1.4;
      }
      this.stormCooldown -= dt * (0.75 + rainIntensity * 0.55);
      if (this.stormCooldown <= 0 && !this.active) {
        this.triggerStrike({
          originX: 0.18 + Math.random() * 0.64,
          originY: 0.68 + Math.random() * 0.2,
          strength: 0.68 + Math.random() * 0.38,
          atomic: false,
        });
        this.stormCooldown = 5.5 + Math.random() * 7.0;
      }
    } else {
      this.stormCooldown = 2.0;
    }
    this.wasStormy = isStormy;

    // Evaluate crisp natural double-pulse lightning envelope
    if (!this.active) {
      this.state.intensity = 0;
      return this.state;
    }

    this.age += dt;
    if (this.age >= this.duration) {
      this.active = false;
      this.state.intensity = 0;
      return this.state;
    }

    // Primary sharp strike pulse at t = 0..0.18s
    const p1 =
      this.age < 0.025
        ? this.age / 0.025
        : Math.exp(-(this.age - 0.025) * 14.5);

    // Secondary return-stroke restrike at t = 0.17..0.52s
    let p2 = 0;
    if (this.doubleStrike && this.age > 0.15) {
      const t2 = this.age - 0.15;
      p2 =
        (t2 < 0.02 ? t2 / 0.02 : Math.exp(-(t2 - 0.02) * 8.2)) * 0.88;
      // Subtle micro-flicker during decay
      p2 *= 0.84 + 0.16 * Math.sin(t2 * 95.0);
    }

    // Shift bolt seed slightly on return stroke for forked re-illumination
    if (this.doubleStrike && this.age > 0.15 && this.age - dt <= 0.15) {
      this.state.seed += 0.41;
    }

    this.state.intensity = Math.max(p1, p2) * this.peakStrength;
    return this.state;
  }
}
