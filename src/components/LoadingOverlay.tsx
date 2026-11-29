import type { EngineLoadProgress } from '../scene/types';

interface LoadingOverlayProps {
  loadState: EngineLoadProgress;
}

export function LoadingOverlay({ loadState }: LoadingOverlayProps) {
  const pct = Math.min(100, Math.max(0, Math.round(loadState.progress)));

  return (
    <div
      className={`fixed inset-0 z-40 flex items-center justify-center bg-[#090d14] transition-opacity duration-500 ease-out ${
        loadState.ready ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      aria-live="polite"
      aria-busy={!loadState.ready}
      aria-hidden={loadState.ready}
    >
      <div className="flex w-[min(360px,86vw)] flex-col gap-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2
            className="text-lg font-semibold tracking-tight text-slate-100"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Jakarta Meridian Skyline
          </h2>
          <span className="font-mono text-xs font-medium tabular-nums text-amber-300">
            {pct}%
          </span>
        </div>

        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-amber-400 transition-[width] duration-200 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>

        <p className="text-xs text-slate-400">{loadState.stage}</p>
      </div>
    </div>
  );
}
