import * as THREE from 'three';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  applyAtmosphericFogToScene,
  evaluateAtmosphericFog,
  type EvaluatedFogProfile,
} from './atmosphericFog';
import { createBirdFlock, type BirdFlockBundle } from './birdFlock';
import { createCityBvhAccelerator, type CityBvhAccelerator } from './bvhRaycaster';
import { createSpatialAudioManager, type SpatialAudioManager } from './spatialAudio';
import { createCityEnvironment, type CityEnvironmentBundle } from './cityEnvironment';
import { createCityLights, type CityLightsBundle } from './cityLights';
import { applyCloudShadowsToScene } from './cloudShadows';
import { createDigitalBillboards, type DigitalBillboardsBundle } from './digitalBillboards';
import {
  createFoliageWindUniforms,
  updateFoliageWindUniforms,
  type FoliageWindUniforms,
} from './foliageWind';
import { createGodzillaKaiju, type GodzillaKaijuBundle } from './godzillaKaiju';
import { LightningController, LightningFlashEffect } from './lightningEffect';
import { createMaterialLibraryAsync, type MaterialLibrary } from './materials';
import { loadMeshoptCityAssets, type LoadedMeshoptAssets } from './meshoptLoader';
import { createMonasAndGarden, type MonasAndGardenBundle } from './monasMonument';
import { createPedestrianCrowd, type PedestrianCrowdBundle } from './pedestrians';
import { createSkyscraperDistrict, type SkylineDistrictBundle } from './skyscrapers';
import {
  applyWeatherToSkyState,
  createSkyDome,
  createSkyState,
  evaluateSkyAtHour,
  syncSharedUniforms,
  type SkyDomeBundle,
} from './skySystem';
import {
  CAMERA_PRESETS,
  type CameraPresetId,
  type EngineLoadProgress,
  type SharedAtmosphereUniforms,
  type SkyTelemetry,
  type WeatherMode,
} from './types';
import { createWeatherSystem, type WeatherSystemBundle } from './weatherSystem';

const yieldToNextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface SkylineEngineOptions {
  container: HTMLElement;
  initialHour?: number;
  onTelemetry?: (telemetry: SkyTelemetry) => void;
  onLoadProgress?: (state: EngineLoadProgress) => void;
  onContextLost?: (lost: boolean) => void;
}

export class SkylineEngine {
  private readonly container: HTMLElement;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly composer?: EffectComposer;
  private readonly bloomEffect?: BloomEffect;
  private readonly lightningEffect?: LightningFlashEffect;
  private readonly toneMappingEffect?: ToneMappingEffect;
  private readonly effectPass?: EffectPass;
  private readonly lightningController = new LightningController();

  private readonly fog: THREE.FogExp2;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;

  private readonly sharedUniforms: SharedAtmosphereUniforms;
  private readonly foliageWind: FoliageWindUniforms;
  private meshoptAssets?: LoadedMeshoptAssets;
  private skyDome?: SkyDomeBundle;
  private materials?: MaterialLibrary;
  private monasGarden?: MonasAndGardenBundle;
  private pedestrians?: PedestrianCrowdBundle;
  private district?: SkylineDistrictBundle;
  private digitalBillboards?: DigitalBillboardsBundle;
  private environment?: CityEnvironmentBundle;
  private cityLights?: CityLightsBundle;
  private weather?: WeatherSystemBundle;
  private bvh?: CityBvhAccelerator;
  private birdFlock?: BirdFlockBundle;
  private godzilla?: GodzillaKaijuBundle;
  private readonly spatialAudio: SpatialAudioManager;

  private readonly skyState = createSkyState();
  private readonly fogProfile: EvaluatedFogProfile = {
    distanceDensity: 0.002,
    heightDensity: 0.0015,
    heightFalloff: 0.032,
  };
  private readonly _camTargetPos = new THREE.Vector3();
  private readonly _camTargetLook = new THREE.Vector3();
  private readonly _pickPoint = new THREE.Vector3();
  private readonly _pickOffset = new THREE.Vector3();
  private readonly _flockCenter = new THREE.Vector3();
  private readonly _shakeOffset = new THREE.Vector3();
  private readonly _roarNdc = new THREE.Vector3();
  private readonly _rainFogTint = new THREE.Color('#2d3c52');
  private readonly _snowFogTint = new THREE.Color('#9ab2cf');

  private isCamTransitioning = false;
  private activeCameraPreset: CameraPresetId = 'monas';
  private currentHour: number;
  private pendingWeatherMode: WeatherMode = 'auto';
  private pendingGodzillaEnabled = false;
  private earthShakeTrauma = 0;
  private isPlaying = true;
  private speedMultiplier = 1;
  private autoOrbit = false;
  private ready = false;
  private disposed = false;
  private contextLost = false;

  private frameId = 0;
  private lastPerfTime = performance.now();
  private elapsedSec = 0;
  private lastTelemetryEmit = 0;

  private readonly onTelemetry?: (telemetry: SkyTelemetry) => void;
  private readonly onLoadProgress?: (state: EngineLoadProgress) => void;
  private readonly onContextLost?: (lost: boolean) => void;

  constructor(options: SkylineEngineOptions) {
    this.container = options.container;
    this.currentHour = options.initialHour ?? 17.65;
    this.onTelemetry = options.onTelemetry;
    this.onLoadProgress = options.onLoadProgress;
    this.onContextLost = options.onContextLost;

    this.isSoftwareGl = detectSoftwareGl();

    // === RENDERER ===
    // Disable default-framebuffer AA & stencil when pmndrs EffectComposer handles WebGL2 MSAA
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Let ToneMappingEffect handle ACES Filmic inside the merged postprocessing pass on GPU;
    // keep built-in ACES Filmic when rendering directly on software WebGL.
    this.renderer.toneMapping = this.isSoftwareGl
      ? THREE.ACESFilmicToneMapping
      : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // === SCENE & STUDIO ENVIRONMENT MAP ===
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#c98664', 0.0014);
    this.scene.fog = this.fog;

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // === CAMERA & ORBIT CONTROLS ===
    const initialPreset = CAMERA_PRESETS[0];
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.8, 2200);
    this.camera.position.set(...initialPreset.position);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...initialPreset.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.75;
    this.controls.minDistance = 24;
    this.controls.maxDistance = 820;
    this.controls.minPolarAngle = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.45;
    this.controls.addEventListener('start', this.handleControlsStart);
    this.controls.update();

    // === COMBINED PMNDRS POST-PROCESSING PIPELINE (RenderPass -> single merged EffectPass) ===
    // Merge reduced-mip BloomEffect + ACES Filmic ToneMappingEffect into ONE full-screen pass
    // via pmndrs `postprocessing`. Skip off-screen post-processing entirely on software WebGL.
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer, {
        frameBufferType: THREE.HalfFloatType,
        multisampling: 4,
      });

      const renderPass = new RenderPass(this.scene, this.camera);
      this.bloomEffect = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 1.45,
        luminanceSmoothing: 0.16,
        intensity: 0.18,
        radius: 0.36,
        levels: 5,
      });
      this.lightningEffect = new LightningFlashEffect();
      this.toneMappingEffect = new ToneMappingEffect({
        mode: ToneMappingMode.ACES_FILMIC,
      });
      this.effectPass = new EffectPass(
        this.camera,
        this.bloomEffect,
        this.lightningEffect,
        this.toneMappingEffect
      );

      this.composer.addPass(renderPass);
      this.composer.addPass(this.effectPass);
    }

    // === BALANCED 3-POINT LIGHTING RIG (1 SHADOW CASTER) ===
    this.keyLight = new THREE.DirectionalLight('#ffd59e', 2.4);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 20;
    this.keyLight.shadow.camera.far = 480;
    const shadowExtent = 136;
    this.keyLight.shadow.camera.left = -shadowExtent;
    this.keyLight.shadow.camera.right = shadowExtent;
    this.keyLight.shadow.camera.top = shadowExtent;
    this.keyLight.shadow.camera.bottom = -shadowExtent;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.045;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.hemiLight = new THREE.HemisphereLight('#84b4e8', '#2a3040', 0.78);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight('#6b93c8', 0.5);
    this.rimLight.position.set(-140, 82, 125);
    this.scene.add(this.rimLight);

    // === SHARED ATMOSPHERE UNIFORMS ===
    this.sharedUniforms = {
      uTime: { value: 0 },
      uHour: { value: this.currentHour },
      uSkyZenith: { value: new THREE.Color('#1c3c7a') },
      uSkyHorizon: { value: new THREE.Color('#f78748') },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.4).normalize() },
      uSunColor: { value: new THREE.Color('#ff9447') },
      uSunIntensity: { value: 2.3 },
      uCityGlow: { value: new THREE.Color('#ffb161') },
      uCloudTint: { value: new THREE.Color('#ffb07a') },
      uNightFactor: { value: 0.2 },
      uWindowGlow: { value: 0.25 },
      uReflectionBoost: { value: 1.0 },
      uRainWetness: { value: 0.0 },
      uSnowCover: { value: 0.0 },
      uRainIntensity: { value: 0.0 },
      uSnowIntensity: { value: 0.0 },
      uCloudCoverage: { value: 0.44 },
      uFogColor: { value: new THREE.Color('#c98664') },
      uFogDensity: { value: 0.0022 },
      uFogHeightDensity: { value: 0.0016 },
      uFogHeightFalloff: { value: 0.032 },
    };

    this.foliageWind = createFoliageWindUniforms();
    this.spatialAudio = createSpatialAudioManager();

    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('dblclick', this.handleDoubleClick);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Kick off non-blocking staged asset loading & shader precompilation
    void this.initializeAsync();
  }

  private reportLoad(progress: number, stage: string, ready = false): void {
    if (this.disposed) return;
    this.onLoadProgress?.({ progress, stage, ready });
  }

  private async initializeAsync(): Promise<void> {
    this.reportLoad(10, 'Initializing WebGL2 & HDR post-processing...');
    await yieldToNextFrame();
    if (this.disposed) return;

    // Stage 1: Staged procedural PBR textures & Sobel normal maps (14% -> 58%)
    this.materials = await createMaterialLibraryAsync(
      this.renderer,
      this.sharedUniforms,
      (frac, label) => {
        this.reportLoad(14 + frac * 44, label);
      },
      () => this.disposed
    );
    if (this.disposed) return;

    // Stage 1.5: Decode Meshopt-compressed .glb architectural, foliage & bird models (58% -> 65%)
    this.reportLoad(60, 'Decoding Meshopt-compressed .glb 3D models...');
    await yieldToNextFrame();
    if (this.disposed) return;

    try {
      this.meshoptAssets = await loadMeshoptCityAssets(this.materials);
    } catch {
      this.meshoptAssets = undefined;
    }
    if (this.disposed) return;

    // Stage 2: Sky dome, mirror waterfront, Monas landmark, gardens & pedestrians (65% -> 74%)
    this.reportLoad(66, 'Constructing Monas, gardens & reflective waterfront...');
    await yieldToNextFrame();
    if (this.disposed) return;

    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.mesh);

    this.environment = createCityEnvironment(
      this.materials,
      this.sharedUniforms,
      this.meshoptAssets?.vehicleGeometries,
      this.meshoptAssets?.pathwayGeometries,
      this.meshoptAssets?.foliageGeometries,
      this.foliageWind
    );
    this.scene.add(this.environment.group);

    this.monasGarden = createMonasAndGarden(
      this.materials,
      this.foliageWind,
      this.meshoptAssets
        ? {
            monasGroup: this.meshoptAssets.monasGroup,
            foliageGeometries: this.meshoptAssets.foliageGeometries,
          }
        : undefined
    );
    this.scene.add(this.monasGarden.group);

    this.pedestrians = createPedestrianCrowd(this.materials);
    this.scene.add(this.pedestrians.group);

    // Stage 3: Skyscraper district, animated digital billboards, city lights & weather (74% -> 81%)
    this.reportLoad(75, 'Assembling skyscrapers, digital billboards & weather system...');
    await yieldToNextFrame();
    if (this.disposed) return;

    this.district = createSkyscraperDistrict(
      this.materials,
      this.meshoptAssets?.skyscrapersGroup
    );
    this.scene.add(this.district.group);

    this.digitalBillboards = createDigitalBillboards(
      this.materials,
      this.sharedUniforms,
      this.renderer,
      this.meshoptAssets?.billboardGeometries
    );
    this.scene.add(this.digitalBillboards.group);

    this.cityLights = createCityLights(this.sharedUniforms, this.isSoftwareGl);
    this.scene.add(this.cityLights.group);

    this.weather = createWeatherSystem(this.sharedUniforms, this.isSoftwareGl);
    this.weather.setMode(this.pendingWeatherMode);
    this.scene.add(this.weather.group);

    this.godzilla = createGodzillaKaiju(
      this.renderer,
      this.meshoptAssets?.godzillaGeometries
    );
    this.godzilla.setEnabled(this.pendingGodzillaEnabled);
    this.scene.add(this.godzilla.group);

    // Stage 3.5: Build three-mesh-bvh spatial index & animated flocking bird system (81% -> 86%)
    this.reportLoad(81, 'Building BVH spatial index & animated bird flocks...');
    await yieldToNextFrame();
    if (this.disposed) return;

    this.bvh = createCityBvhAccelerator([
      this.district.group,
      this.monasGarden.group,
      this.environment.group,
    ]);
    this.birdFlock = createBirdFlock(
      this.bvh,
      this.isSoftwareGl,
      this.meshoptAssets?.birdGeometry
    );
    this.scene.add(this.birdFlock.group);

    // Stage 4: Bind scene-wide cloud shadows & atmospheric fog shaders (86% -> 92%)
    this.reportLoad(86, 'Binding cloud shadows & atmospheric fog shaders...');
    await yieldToNextFrame();
    if (this.disposed) return;

    applyCloudShadowsToScene(this.scene, this.sharedUniforms);
    applyAtmosphericFogToScene(this.scene, this.sharedUniforms);

    this.weather.update(0, 0, this.currentHour, this.camera.position);
    this.applyAtmosphere(0);

    // Stage 5: Async GPU shader precompilation & initial render warmup (92% -> 100%)
    this.reportLoad(93, 'Compiling GPU shaders & warming up renderer...');
    await yieldToNextFrame();
    if (this.disposed) return;

    if (!this.isSoftwareGl) {
      if (typeof this.renderer.compileAsync === 'function') {
        await this.renderer.compileAsync(this.scene, this.camera);
      } else {
        this.renderer.compile(this.scene, this.camera);
      }
      if (this.disposed) return;
    }

    // Warm up the rendering pipeline once so the first visible frame is stutter-free
    if (this.composer) {
      this.composer.render(0);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    await yieldToNextFrame();
    if (this.disposed) return;

    this.ready = true;
    this.emitTelemetry(true);
    this.reportLoad(100, 'Ready', true);

    this.lastPerfTime = performance.now();
    this.tick();
  }

  public setHour(hour: number): void {
    this.currentHour = ((hour % 24) + 24) % 24;
    if (!this.ready || !this.weather) return;
    this.weather.update(0, this.elapsedSec, this.currentHour, this.camera.position);
    this.applyAtmosphere(this.elapsedSec);
    this.emitTelemetry(true);
  }

  public setPlaying(playing: boolean): void {
    this.isPlaying = playing;
  }

  public setSpeed(multiplier: number): void {
    this.speedMultiplier = multiplier;
  }

  public setAutoOrbit(enabled: boolean): void {
    this.autoOrbit = enabled;
    this.controls.autoRotate = !this.isSoftwareGl && enabled;
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.pendingWeatherMode = mode;
    if (!this.weather) return;
    this.weather.setMode(mode);
    this.emitTelemetry(true);
  }

  public setAudioEnabled(enabled: boolean): void {
    this.spatialAudio.setEnabled(enabled);
  }

  public setGodzillaEnabled(enabled: boolean): void {
    this.pendingGodzillaEnabled = enabled;
    this.godzilla?.setEnabled(enabled);
    if (!enabled) {
      this.earthShakeTrauma = 0;
    }
  }

  public triggerGodzillaRoar(): void {
    this.godzilla?.triggerRoar();
  }

  public goToCameraPreset(id: CameraPresetId): void {
    const preset = CAMERA_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    this.activeCameraPreset = id;
    this._camTargetPos.set(...preset.position);
    this._camTargetLook.set(...preset.target);
    this.isCamTransitioning = true;
  }

  private handleControlsStart = (): void => {
    this.isCamTransitioning = false;
  };

  private handleDoubleClick = (e: MouseEvent): void => {
    if (!this.ready || !this.bvh || this.disposed) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    if (!this.bvh.pickSurfaceFromNdc(ndcX, ndcY, this.camera, this._pickPoint)) {
      return;
    }

    // Clamp target within the active skyline basin and maintain a comfortable viewing distance
    this._pickPoint.x = THREE.MathUtils.clamp(this._pickPoint.x, -165, 165);
    this._pickPoint.y = THREE.MathUtils.clamp(this._pickPoint.y, 1.5, 130);
    this._pickPoint.z = THREE.MathUtils.clamp(this._pickPoint.z, -165, 165);

    this._pickOffset.subVectors(this.camera.position, this.controls.target);
    const currentDist = this._pickOffset.length();
    const desiredDist = THREE.MathUtils.clamp(currentDist * 0.68, 38, 175);
    if (currentDist > 0.001) {
      this._pickOffset.multiplyScalar(desiredDist / currentDist);
    } else {
      this._pickOffset.set(0, 32, desiredDist);
    }

    this._camTargetLook.copy(this._pickPoint);
    this._camTargetPos.copy(this._pickPoint).add(this._pickOffset);
    this._camTargetPos.y = Math.max(this._camTargetPos.y, Math.max(8, this._pickPoint.y + 8));
    this.isCamTransitioning = true;
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const pixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height, false);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.onContextLost?.(true);
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.onContextLost?.(false);
    this.lastPerfTime = performance.now();
    if (this.ready) {
      this.tick();
    }
  };

  private applyAtmosphere(elapsedSec: number): void {
    if (!this.skyDome || !this.weather || !this.materials || !this.cityLights) return;
    const w = this.weather.state;
    const sky = evaluateSkyAtHour(this.currentHour, this.skyState);
    applyWeatherToSkyState(sky, w.rainIntensity, w.snowIntensity, w.mode);

    this.skyDome.uniforms.uZenith.value.copy(sky.zenith);
    this.skyDome.uniforms.uHorizon.value.copy(sky.horizon);
    this.skyDome.uniforms.uGround.value.copy(sky.ground);
    this.skyDome.uniforms.uSunDir.value.copy(sky.sunDir);
    this.skyDome.uniforms.uMoonDir.value.copy(sky.moonDir);
    this.skyDome.uniforms.uSunColor.value.copy(sky.keyLightColor);
    this.skyDome.uniforms.uCloudTint.value.copy(sky.cloudTint);
    this.skyDome.uniforms.uScatterColor.value.copy(sky.scatterColor);
    this.skyDome.uniforms.uCityGlow.value.copy(sky.cityGlow);
    this.skyDome.uniforms.uStarOpacity.value = sky.starOpacity;
    this.skyDome.uniforms.uNightFactor.value = sky.nightFactor;
    this.skyDome.uniforms.uClearWeight.value = sky.clearWeight;
    this.skyDome.uniforms.uCloudyWeight.value = sky.cloudyWeight;
    this.skyDome.uniforms.uStormyWeight.value = sky.stormyWeight;
    this.skyDome.uniforms.uTime.value = elapsedSec;

    // Sync horizon-matched exponential fog & exposure (deepened dynamically by rain/snow)
    const precipTotal = Math.min(1, w.rainIntensity + w.snowIntensity);
    const cloudCoverage = 0.44 + w.rainIntensity * 0.36 + w.snowIntensity * 0.30;
    this.skyDome.uniforms.uCloudCoverage.value = cloudCoverage;
    this.sharedUniforms.uCloudCoverage.value = cloudCoverage;

    // Evaluate dynamic day-night + weather distance & height fog profile
    const fogP = evaluateAtmosphericFog(
      this.currentHour,
      sky.fogDensity,
      w.rainIntensity,
      w.snowIntensity,
      this.fogProfile
    );

    this.fog.color.copy(sky.fog);
    if (w.rainIntensity > 0.01) {
      this._rainFogTint.set('#465872').lerp(sky.fog, 0.55 + sky.nightFactor * 0.35);
      this.fog.color.lerp(this._rainFogTint, w.rainIntensity * 0.25);
    }
    if (w.snowIntensity > 0.01) {
      this._snowFogTint.set('#b8cbe0').lerp(sky.fog, 0.45 + sky.nightFactor * 0.45);
      this.fog.color.lerp(this._snowFogTint, w.snowIntensity * 0.28);
    }
    this.fog.density = fogP.distanceDensity;
    this.renderer.toneMappingExposure = sky.exposure;

    // Sync key directional light (Sun by day, Moon by night; weather-modulated via applyWeatherToSkyState)
    this.keyLight.position.copy(sky.keyLightDir).multiplyScalar(195);
    this.keyLight.color.copy(sky.keyLightColor);
    this.keyLight.intensity = sky.keyLightIntensity;

    // Sync sky/ground hemisphere fill & opposite rim light matched to skybox scattering
    this.hemiLight.color.copy(sky.scatterColor).lerp(sky.zenith, 0.28);
    this.hemiLight.groundColor.copy(sky.ground);
    this.hemiLight.intensity = sky.hemiIntensity;

    this.rimLight.position.set(-sky.keyLightDir.x * 140, 82, -sky.keyLightDir.z * 140);
    this.rimLight.color.copy(sky.zenith).lerp(sky.scatterColor, 0.52);
    this.rimLight.intensity = (0.30 + (1 - sky.nightFactor) * 0.34) * (1.0 - sky.stormyWeight * 0.25);

    // Sync reflective glass, water surface, weather surface, and aerial-perspective fog uniforms
    syncSharedUniforms(this.sharedUniforms, sky, elapsedSec);
    this.sharedUniforms.uRainWetness.value = w.wetness;
    this.sharedUniforms.uSnowCover.value = w.snowCover;
    this.sharedUniforms.uRainIntensity.value = w.rainIntensity;
    this.sharedUniforms.uSnowIntensity.value = w.snowIntensity;
    this.sharedUniforms.uFogColor.value.copy(this.fog.color);
    this.sharedUniforms.uFogDensity.value = fogP.distanceDensity;
    this.sharedUniforms.uFogHeightDensity.value = fogP.heightDensity;
    this.sharedUniforms.uFogHeightFalloff.value = fogP.heightFalloff;

    // Update office interior emissive glow, beacons, streetlamps, city lights, and harbor ripple scroll
    this.materials.updateWindowGlow(sky.windowGlowFactor, elapsedSec);
    this.cityLights.update(sky.windowGlowFactor, elapsedSec, precipTotal);

    // Subtle, filmic day-night HDR bloom inside the merged pmndrs EffectPass:
    // crisp & minimal by day, restrained halo around bright night windows, streetlamps & beacons
    if (this.bloomEffect) {
      const duskNight = THREE.MathUtils.smoothstep(sky.nightFactor, 0.18, 0.94);
      this.bloomEffect.luminanceMaterial.threshold = THREE.MathUtils.lerp(1.78, 1.18, duskNight);
      this.bloomEffect.intensity =
        THREE.MathUtils.lerp(0.05, 0.24, duskNight) + precipTotal * duskNight * 0.04;
      this.bloomEffect.mipmapBlurPass.radius = THREE.MathUtils.lerp(0.3, 0.44, duskNight);
    }
  }

  private emitTelemetry(force = false): void {
    if (!this.onTelemetry || !this.weather) return;
    const now = performance.now();
    if (!force && now - this.lastTelemetryEmit < 85) return;
    this.lastTelemetryEmit = now;
    this.onTelemetry({
      hour: this.currentHour,
      phaseLabel: this.skyState.phaseLabel,
      sunElevationDeg: Math.round(this.skyState.sunElevationDeg),
      activeWeather: this.weather.state.activeKind,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed || this.contextLost) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed || this.contextLost) return;

    const now = performance.now();
    const rawDelta = (now - this.lastPerfTime) * 0.001;
    this.lastPerfTime = now;
    const delta = Math.min(rawDelta, 0.1);
    this.elapsedSec += delta;

    // Advance 24-hour cycle (base speed: 1 full 24h day every ~96 seconds at 1x)
    if (this.isPlaying) {
      this.currentHour = (this.currentHour + delta * 0.25 * this.speedMultiplier) % 24;
    }

    // Smooth camera preset damping
    if (this.isCamTransitioning) {
      const lambda = 4.6;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this._camTargetPos.x, lambda, delta);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this._camTargetPos.y, lambda, delta);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this._camTargetPos.z, lambda, delta);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this._camTargetLook.x, lambda, delta);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this._camTargetLook.y, lambda, delta);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this._camTargetLook.z, lambda, delta);

      if (
        this.camera.position.distanceToSquared(this._camTargetPos) < 0.08 &&
        this.controls.target.distanceToSquared(this._camTargetLook) < 0.08
      ) {
        this.camera.position.copy(this._camTargetPos);
        this.controls.target.copy(this._camTargetLook);
        this.isCamTransitioning = false;
      }
    } else if (this.autoOrbit && this.isSoftwareGl) {
      // Gentle manual orbit step when autoOrbit is toggled on software WebGL
      const angle = delta * 0.08;
      const dx = this.camera.position.x - this.controls.target.x;
      const dz = this.camera.position.z - this.controls.target.z;
      this.camera.position.x = this.controls.target.x + dx * Math.cos(angle) - dz * Math.sin(angle);
      this.camera.position.z = this.controls.target.z + dx * Math.sin(angle) + dz * Math.cos(angle);
    }

    this.controls.update();
    this.weather?.update(delta, this.elapsedSec, this.currentHour, this.camera.position);
    this.applyAtmosphere(this.elapsedSec);
    this.monasGarden?.update(this.elapsedSec);
    this.pedestrians?.update(delta);
    this.environment?.update(delta, this.skyState.nightFactor);
    if (this.weather) {
      const ws = this.weather.state;
      updateFoliageWindUniforms(
        this.foliageWind,
        delta,
        ws.rainIntensity,
        ws.snowIntensity
      );
      if (this.birdFlock) {
        this.birdFlock.update(
          delta,
          this.elapsedSec,
          ws.rainIntensity,
          ws.snowIntensity,
          this.skyState.nightFactor
        );
        const airborneRatio = this.birdFlock.getFlockState(this._flockCenter);
        this.spatialAudio.update({
          delta,
          elapsedSec: this.elapsedSec,
          camera: this.camera,
          activePreset: this.activeCameraPreset,
          hour: this.currentHour,
          nightFactor: this.skyState.nightFactor,
          rainIntensity: ws.rainIntensity,
          snowIntensity: ws.snowIntensity,
          flockCenter: this._flockCenter,
          airborneRatio,
        });
      }
    }

    if (this.godzilla) {
      const step = this.godzilla.update(delta, this.elapsedSec, this.camera.position);
      if (step.stomped) {
        this.earthShakeTrauma = Math.min(1, Math.max(this.earthShakeTrauma, step.stompIntensity));
        this.spatialAudio.triggerSeismicStomp(step.stompIntensity);
      }
      if (step.roarStarted) {
        this.earthShakeTrauma = Math.min(1, Math.max(this.earthShakeTrauma, 0.82));
        this.spatialAudio.triggerGodzillaRoar(0.95);
      }
      if (step.roarLightningTriggered) {
        // Project Godzilla's roaring head into screen UV space for synchronized atomic lightning
        this._roarNdc.copy(step.roarWorldOrigin).project(this.camera);
        const onScreen = this._roarNdc.z >= -1 && this._roarNdc.z <= 1;
        const originX = onScreen ? THREE.MathUtils.clamp(this._roarNdc.x * 0.5 + 0.5, 0.15, 0.85) : 0.5;
        const originY = onScreen ? THREE.MathUtils.clamp(this._roarNdc.y * 0.5 + 0.5, 0.48, 0.88) : 0.72;
        this.lightningController.triggerStrike({
          originX,
          originY,
          strength: 1.15,
          atomic: true,
          thunderDelaySec: 0.08,
        });
        this.earthShakeTrauma = Math.min(1, Math.max(this.earthShakeTrauma, 0.76));
      }
    }

    // Update stormy-weather & Godzilla-roar screen-space lightning + synchronized thunder audio
    const rainAmt = this.weather ? this.weather.state.rainIntensity : 0;
    const lf = this.lightningController.update(delta, rainAmt);
    if (lf.thunderTriggered) {
      this.spatialAudio.triggerThunder(lf.thunderIntensity, lf.thunderDelaySec);
    }
    this.lightningEffect?.setState(
      lf.intensity,
      lf.originX,
      lf.originY,
      lf.color,
      lf.seed,
      this.elapsedSec
    );
    if (lf.intensity > 0.005) {
      const sceneFlash = Math.min(1.0, lf.intensity);
      this.hemiLight.intensity += sceneFlash * 2.1;
      this.hemiLight.color.lerp(lf.color, sceneFlash * 0.65);
      this.rimLight.intensity += sceneFlash * 2.4;
      this.rimLight.color.lerp(lf.color, sceneFlash * 0.75);
      this.fog.color.lerp(lf.color, sceneFlash * 0.34);
      this.sharedUniforms.uFogColor.value.copy(this.fog.color);
    }

    // Drift-free camera earth-shake pulse from Godzilla's footsteps & roars
    let hasShake = false;
    if (this.earthShakeTrauma > 0.001) {
      this.earthShakeTrauma = Math.max(0, this.earthShakeTrauma - delta * 1.12);
      const mag = this.earthShakeTrauma * this.earthShakeTrauma;
      const t = this.elapsedSec;
      this._shakeOffset.set(
        (Math.sin(t * 37.0) * 0.65 + Math.cos(t * 23.0) * 0.35) * mag * 2.1,
        (Math.sin(t * 43.0) * 0.72 + Math.cos(t * 19.0) * 0.28) * mag * 2.8,
        (Math.cos(t * 31.0) * 0.65 + Math.sin(t * 29.0) * 0.35) * mag * 2.1
      );
      this.camera.position.add(this._shakeOffset);
      this.camera.updateMatrixWorld();
      hasShake = true;
    }

    if (this.composer) {
      this.composer.render(delta);
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (hasShake) {
      this.camera.position.sub(this._shakeOffset);
      this.camera.updateMatrixWorld();
    }
    this.emitTelemetry(false);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('dblclick', this.handleDoubleClick);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.dispose();

    this.spatialAudio.dispose();
    this.birdFlock?.dispose();
    this.bvh?.dispose();
    this.meshoptAssets?.dispose();
    this.skyDome?.dispose();
    this.monasGarden?.dispose();
    this.pedestrians?.dispose();
    this.district?.dispose();
    this.digitalBillboards?.dispose();
    this.environment?.dispose();
    this.cityLights?.dispose();
    this.weather?.dispose();
    this.godzilla?.dispose();
    this.materials?.dispose();
    this.envRT.dispose();

    this.bloomEffect?.dispose();
    this.lightningEffect?.dispose();
    this.toneMappingEffect?.dispose();
    this.effectPass?.dispose();
    this.composer?.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
