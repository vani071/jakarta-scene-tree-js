import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { LoadingOverlay } from './components/LoadingOverlay';
import { SkylineEngine } from './scene/SkylineEngine';
import {
  CAMERA_PRESETS,
  WEATHER_PRESETS,
  type CameraPresetId,
  type EngineLoadProgress,
  type SkyTelemetry,
  type WeatherMode,
} from './scene/types';

const INITIAL_HOUR = 17.65;

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SkylineEngine | null>(null);

  const [telemetry, setTelemetry] = useState<SkyTelemetry>({
    hour: INITIAL_HOUR,
    phaseLabel: 'Golden Hour',
    sunElevationDeg: 6,
    activeWeather: 'rain',
  });
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [activeCamera, setActiveCamera] = useState<CameraPresetId>('monas');
  const [weatherMode, setWeatherMode] = useState<WeatherMode>('auto');
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [godzillaEnabled, setGodzillaEnabled] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<EngineLoadProgress>({
    progress: 4,
    stage: 'Initializing 3D viewport...',
    ready: false,
  });

  // Initialize Three.js WebGL scene once inside the isolated ref container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    try {
      const engine = new SkylineEngine({
        container,
        initialHour: INITIAL_HOUR,
        onTelemetry: (next) => setTelemetry(next),
        onLoadProgress: (state) => setLoadState(state),
        onContextLost: (lost) => setContextLost(lost),
      });
      engineRef.current = engine;
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'Unable to initialize 3D WebGL viewport.'
      );
    }

    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      engineRef.current?.setPlaying(next);
      return next;
    });
  }, []);

  const handleSpeedChange = useCallback((nextSpeed: number) => {
    setSpeed(nextSpeed);
    engineRef.current?.setSpeed(nextSpeed);
  }, []);

  const handleScrubHour = useCallback((hour: number) => {
    engineRef.current?.setHour(hour);
  }, []);

  const handleSelectCamera = useCallback((id: CameraPresetId) => {
    setActiveCamera(id);
    engineRef.current?.goToCameraPreset(id);
  }, []);

  const handleSelectWeather = useCallback((mode: WeatherMode) => {
    setWeatherMode(mode);
    engineRef.current?.setWeatherMode(mode);
  }, []);

  const handleCycleWeather = useCallback(() => {
    setWeatherMode((prev) => {
      const idx = WEATHER_PRESETS.findIndex((p) => p.id === prev);
      const next = WEATHER_PRESETS[(idx + 1) % WEATHER_PRESETS.length].id;
      engineRef.current?.setWeatherMode(next);
      return next;
    });
  }, []);

  const handleToggleAutoOrbit = useCallback(() => {
    setAutoOrbit((prev) => {
      const next = !prev;
      engineRef.current?.setAutoOrbit(next);
      return next;
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setAudioEnabled(next);
      return next;
    });
  }, []);

  const handleToggleGodzilla = useCallback(() => {
    setGodzillaEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setGodzillaEnabled(next);
      return next;
    });
  }, []);

  const handleTriggerGodzillaRoar = useCallback(() => {
    engineRef.current?.triggerGodzillaRoar();
  }, []);

  const handleToggleCollapsed = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, []);

  // Keyboard shortcuts: Space = play/pause, H = toggle HUD, W = cycle weather, M = toggle sound, 1-4 = camera presets
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'h' || e.key === 'H') {
        handleToggleCollapsed();
      } else if (e.key === 'w' || e.key === 'W') {
        handleCycleWeather();
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleSound();
      } else if (e.key >= '1' && e.key <= String(CAMERA_PRESETS.length)) {
        const preset = CAMERA_PRESETS[Number(e.key) - 1];
        if (preset) handleSelectCamera(preset.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleToggleCollapsed, handleCycleWeather, handleToggleSound, handleSelectCamera]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#090d14]">
      {/* Dedicated isolated WebGL canvas container (never re-rendered by HUD state) */}
      <div
        ref={canvasMountRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D skyscraper skyline viewport"
      />

      {/* Graceful fallback if WebGL is unavailable or context is temporarily lost */}
      {(webglError || contextLost) && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090d14]/95 p-6">
          <div className="max-w-md rounded-2xl border border-white/12 bg-[#111827] p-6 text-center shadow-2xl">
            <h2
              className="text-lg font-semibold text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {contextLost ? 'Restoring 3D Graphics Context' : 'WebGL Viewport Unavailable'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {contextLost
                ? 'The browser paused WebGL rendering. The skyline will resume automatically once graphics context is restored.'
                : webglError}
            </p>
          </div>
        </div>
      )}

      {/* Staged Asset & Shader Preprocessing Overlay */}
      {!webglError && <LoadingOverlay loadState={loadState} />}

      {/* Semantic DOM HUD Overlay */}
      {!webglError && loadState.ready && (
        <ControlDock
          telemetry={telemetry}
          isPlaying={isPlaying}
          speed={speed}
          activeCamera={activeCamera}
          weatherMode={weatherMode}
          autoOrbit={autoOrbit}
          soundEnabled={soundEnabled}
          godzillaEnabled={godzillaEnabled}
          collapsed={collapsed}
          onTogglePlay={handleTogglePlay}
          onSpeedChange={handleSpeedChange}
          onScrubHour={handleScrubHour}
          onSelectCamera={handleSelectCamera}
          onSelectWeather={handleSelectWeather}
          onToggleAutoOrbit={handleToggleAutoOrbit}
          onToggleSound={handleToggleSound}
          onToggleGodzilla={handleToggleGodzilla}
          onTriggerGodzillaRoar={handleTriggerGodzillaRoar}
          onToggleCollapsed={handleToggleCollapsed}
        />
      )}
    </main>
  );
}
