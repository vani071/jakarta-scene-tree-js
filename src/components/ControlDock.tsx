import {
  ChevronDown,
  ChevronUp,
  CloudRain,
  CloudSun,
  Compass,
  Flame,
  Pause,
  Play,
  RotateCw,
  Snowflake,
  Sun,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { formatClock } from '../scene/skySystem';
import {
  CAMERA_PRESETS,
  TIME_PRESETS,
  WEATHER_PRESETS,
  type CameraPresetId,
  type SkyTelemetry,
  type WeatherMode,
} from '../scene/types';

interface ControlDockProps {
  telemetry: SkyTelemetry;
  isPlaying: boolean;
  speed: number;
  activeCamera: CameraPresetId;
  weatherMode: WeatherMode;
  autoOrbit: boolean;
  soundEnabled: boolean;
  godzillaEnabled: boolean;
  collapsed: boolean;
  onTogglePlay: () => void;
  onSpeedChange: (speed: number) => void;
  onScrubHour: (hour: number) => void;
  onSelectCamera: (id: CameraPresetId) => void;
  onSelectWeather: (mode: WeatherMode) => void;
  onToggleAutoOrbit: () => void;
  onToggleSound: () => void;
  onToggleGodzilla: () => void;
  onTriggerGodzillaRoar: () => void;
  onToggleCollapsed: () => void;
}

const SPEED_OPTIONS = [1, 4, 12];

function WeatherIcon({ mode }: { mode: WeatherMode }) {
  if (mode === 'rain') return <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />;
  if (mode === 'snow') return <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />;
  if (mode === 'clear') return <Sun className="h-3.5 w-3.5" aria-hidden="true" />;
  return <CloudSun className="h-3.5 w-3.5" aria-hidden="true" />;
}

export function ControlDock({
  telemetry,
  isPlaying,
  speed,
  activeCamera,
  weatherMode,
  autoOrbit,
  soundEnabled,
  godzillaEnabled,
  collapsed,
  onTogglePlay,
  onSpeedChange,
  onScrubHour,
  onSelectCamera,
  onSelectWeather,
  onToggleAutoOrbit,
  onToggleSound,
  onToggleGodzilla,
  onTriggerGodzillaRoar,
  onToggleCollapsed,
}: ControlDockProps) {
  const clockString = formatClock(telemetry.hour);
  const weatherLabel =
    telemetry.activeWeather === 'rain'
      ? 'Rain'
      : telemetry.activeWeather === 'snow'
        ? 'Snow'
        : 'Clear';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Minimal Top-Left Architectural Title & Unboxed Live Solar/Weather Readout */}
      <header className="pointer-events-auto self-start rounded-xl border border-white/12 bg-[#0c111b]/88 px-4 py-2.5 shadow-xl">
        <div className="flex items-baseline gap-3">
          <h1
            className="text-base font-semibold tracking-tight text-slate-50 whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Jakarta Meridian Skyline
          </h1>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <div className="flex items-center gap-2 text-xs text-slate-300 whitespace-nowrap">
            <span className="font-mono font-medium tabular-nums text-slate-100">{clockString}</span>
            <span className="text-slate-500" aria-hidden="true">
              /
            </span>
            <span>{telemetry.phaseLabel}</span>
            <span className="text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-200">{weatherLabel}</span>
          </div>
        </div>
      </header>

      {/* Unified Collapsible Bottom Control Dock (Zero Side-Panel Clutter) */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-20 flex w-[min(1260px,96vw)] -translate-x-1/2 flex-col items-center">
        {/* Collapse / Expand Handle */}
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Show Controls' : 'Hide Controls'}
          className="pointer-events-auto mb-1.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#0c111b]/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#141c2c] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 whitespace-nowrap shrink-0"
        >
          {collapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {/* Main Horizontal Control Surface (No backdrop-filter over WebGL) */}
        <div
          className={`pointer-events-auto w-full rounded-2xl border border-white/12 bg-[#0c111b]/92 px-4 py-3 shadow-2xl transition-[transform,opacity] duration-200 ease-out ${
            collapsed ? 'pointer-events-none translate-y-28 opacity-0' : 'translate-y-0 opacity-100'
          }`}
          aria-hidden={collapsed}
        >
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:gap-3.5">
            {/* Playback & Cycle Speed */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause day-night cycle' : 'Play day-night cycle'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950 transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 shrink-0"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 translate-x-0.5 fill-current" aria-hidden="true" />
                )}
              </button>

              <div
                className="flex items-center rounded-xl bg-white/6 p-1"
                role="group"
                aria-label="Cycle speed"
              >
                {SPEED_OPTIONS.map((opt) => {
                  const active = speed === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onSpeedChange(opt)}
                      className={`h-8 rounded-lg px-2 font-mono text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-slate-100 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt}x
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 24-Hour Time-of-Day Scrubber + Quick Time Jumps */}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1" role="group" aria-label="Time of day presets">
                  {TIME_PRESETS.map((preset) => {
                    const isNear = Math.abs(telemetry.hour - preset.hour) < 0.85;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onScrubHour(preset.hour)}
                        className={`rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0 ${
                          isNear
                            ? 'bg-amber-400/20 text-amber-200'
                            : 'text-slate-400 hover:bg-white/6 hover:text-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-300 whitespace-nowrap shrink-0">
                  {clockString}
                </span>
              </div>

              <div className="relative flex h-6 items-center">
                <div
                  className="pointer-events-none absolute inset-x-0 h-1.5 rounded-full"
                  style={{
                    background:
                      'linear-gradient(90deg, #0b1429 0%, #172546 18%, #e98d5c 26%, #68ace8 36%, #3f87d4 52%, #e98249 74%, #252b4f 84%, #0b1429 100%)',
                  }}
                />
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.02}
                  value={telemetry.hour}
                  onChange={(e) => onScrubHour(parseFloat(e.target.value))}
                  aria-label="Time of day"
                  className="skyline-slider relative z-10 w-full focus-visible:outline-none"
                />
              </div>
            </div>

            {/* Subtle Hairline Divider */}
            <div className="hidden h-9 w-px bg-white/10 xl:block shrink-0" aria-hidden="true" />

            {/* Weather & Camera Viewpoint Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              {/* Atmospheric Weather Selector (Auto by time of day, Clear, Rain, Snow) */}
              <div
                className="flex items-center gap-0.5 rounded-xl bg-white/6 p-1"
                role="group"
                aria-label="Atmospheric weather"
              >
                {WEATHER_PRESETS.map((preset) => {
                  const active = weatherMode === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectWeather(preset.id)}
                      aria-pressed={active}
                      title={
                        preset.id === 'auto'
                          ? 'Auto weather based on time of day'
                          : `${preset.label} weather`
                      }
                      className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-sky-200 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <WeatherIcon mode={preset.id} />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Camera Viewpoint Selector */}
              <div
                className="flex items-center gap-0.5 rounded-xl bg-white/6 p-1"
                role="group"
                aria-label="Camera viewpoints"
              >
                <Compass className="ml-1.5 mr-0.5 hidden h-3.5 w-3.5 text-slate-400 sm:block" aria-hidden="true" />
                {CAMERA_PRESETS.map((preset) => {
                  const active = activeCamera === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectCamera(preset.id)}
                      className={`h-8 rounded-lg px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-slate-100 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onToggleAutoOrbit}
                aria-pressed={autoOrbit}
                aria-label="Toggle auto-orbit camera"
                title="Auto-orbit"
                className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0 ${
                  autoOrbit
                    ? 'border-amber-400/50 bg-amber-400/18 text-amber-200'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Orbit</span>
              </button>

              <button
                type="button"
                onClick={onToggleSound}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? 'Mute spatial soundscape' : 'Enable spatial soundscape'}
                title={soundEnabled ? 'Mute sound (M)' : 'Enable sound (M)'}
                className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0 ${
                  soundEnabled
                    ? 'border-sky-300/40 bg-sky-400/16 text-sky-100'
                    : 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:text-slate-100'
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{soundEnabled ? 'Sound' : 'Muted'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleGodzilla}
                aria-pressed={godzillaEnabled}
                aria-label={godzillaEnabled ? 'Hide 300m Godzilla' : 'Summon 300m Godzilla'}
                title={
                  godzillaEnabled
                    ? 'Dismiss 300m Godzilla'
                    : 'Summon 300m Godzilla across the city'
                }
                className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0 ${
                  godzillaEnabled
                    ? 'border-cyan-300/60 bg-cyan-400/20 text-cyan-100'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Godzilla</span>
              </button>

              {godzillaEnabled && (
                <button
                  type="button"
                  onClick={onTriggerGodzillaRoar}
                  aria-label="Trigger Godzilla roar and lightning"
                  title="Trigger Godzilla roar & lightning"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-cyan-300/60 bg-cyan-400/24 px-2.5 text-xs font-medium text-cyan-50 transition-colors hover:bg-cyan-400/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 whitespace-nowrap shrink-0"
                >
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Roar</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
