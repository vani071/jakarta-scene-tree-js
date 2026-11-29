import * as THREE from 'three';

export type CameraPresetId = 'monas' | 'garden' | 'canyon' | 'aerial';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'monas',
    label: 'Monas View',
    position: [86, 42, 118],
    target: [0, 32, 0],
  },
  {
    id: 'garden',
    label: 'Garden',
    position: [13, 6.2, 46],
    target: [0, 24, 0],
  },
  {
    id: 'canyon',
    label: 'Avenue',
    position: [74, 15, 76],
    target: [-12, 38, -28],
  },
  {
    id: 'aerial',
    label: 'Aerial',
    position: [0, 360, 72],
    target: [0, 0, 0],
  },
];

export type TimePresetId = 'dawn' | 'noon' | 'golden' | 'night';

export interface TimePreset {
  id: TimePresetId;
  label: string;
  hour: number;
}

export const TIME_PRESETS: TimePreset[] = [
  { id: 'dawn', label: 'Dawn', hour: 6.15 },
  { id: 'noon', label: 'Noon', hour: 12.6 },
  { id: 'golden', label: 'Golden', hour: 17.8 },
  { id: 'night', label: 'Night', hour: 21.8 },
];

export type WeatherMode = 'auto' | 'clear' | 'rain' | 'snow';
export type ActiveWeatherKind = 'clear' | 'rain' | 'snow';

export interface WeatherPreset {
  id: WeatherMode;
  label: string;
}

export const WEATHER_PRESETS: WeatherPreset[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'clear', label: 'Clear' },
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
];

export interface SharedAtmosphereUniforms {
  uTime: { value: number };
  uHour: { value: number };
  uSkyZenith: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSunIntensity: { value: number };
  uCityGlow: { value: THREE.Color };
  uCloudTint: { value: THREE.Color };
  uNightFactor: { value: number };
  uWindowGlow: { value: number };
  uReflectionBoost: { value: number };
  uRainWetness: { value: number };
  uSnowCover: { value: number };
  uRainIntensity: { value: number };
  uSnowIntensity: { value: number };
  uCloudCoverage: { value: number };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
  uFogHeightDensity: { value: number };
  uFogHeightFalloff: { value: number };
}

export interface SkyTelemetry {
  hour: number;
  phaseLabel: string;
  sunElevationDeg: number;
  activeWeather: ActiveWeatherKind;
}

export interface EngineLoadProgress {
  progress: number;
  stage: string;
  ready: boolean;
}
