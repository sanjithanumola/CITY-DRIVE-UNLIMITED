import { ArrowLeft, ArrowRight, Flame, Video } from 'lucide-react';
import type { ControlInput } from '../game/types';

interface MobileControlsProps {
  onInput: (patch: Partial<ControlInput>) => void;
  onCycleCamera: () => void;
  isDrifting?: boolean;
  className?: string;
}

export function MobileControls({ onInput, onCycleCamera, isDrifting = false, className = '' }: MobileControlsProps) {
  return (
    <div className={`fixed inset-x-0 bottom-3 px-4 flex items-end justify-between pointer-events-none z-20 ${className}`}>
      {/* Left steering cluster */}
      <div className="flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          aria-label="Steer left"
          onPointerDown={() => onInput({ steer: -1 })}
          onPointerUp={() => onInput({ steer: 0 })}
          onPointerLeave={() => onInput({ steer: 0 })}
          onPointerCancel={() => onInput({ steer: 0 })}
          className="touch-btn hud-panel w-14 h-14 rounded-2xl flex items-center justify-center text-white active:bg-white/25"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>
        <button
          type="button"
          aria-label="Steer right"
          onPointerDown={() => onInput({ steer: 1 })}
          onPointerUp={() => onInput({ steer: 0 })}
          onPointerLeave={() => onInput({ steer: 0 })}
          onPointerCancel={() => onInput({ steer: 0 })}
          className="touch-btn hud-panel w-14 h-14 rounded-2xl flex items-center justify-center text-white active:bg-white/25"
        >
          <ArrowRight className="w-6 h-6" />
        </button>
      </div>

      {/* Right pedals & actions */}
      <div className="flex flex-col items-end gap-2 pointer-events-auto">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Switch camera"
            onClick={onCycleCamera}
            className="touch-btn hud-panel w-11 h-11 rounded-xl flex items-center justify-center text-slate-200 active:bg-white/20"
          >
            <Video className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Nitro boost"
            onPointerDown={() => onInput({ nitro: true })}
            onPointerUp={() => onInput({ nitro: false })}
            onPointerLeave={() => onInput({ nitro: false })}
            onPointerCancel={() => onInput({ nitro: false })}
            className="touch-btn w-12 h-11 rounded-xl bg-cyan-500/25 border border-cyan-400/50 flex items-center justify-center text-cyan-200 active:bg-cyan-400/40"
          >
            <Flame className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Drift / Handbrake (+$500)"
            onPointerDown={() => onInput({ handbrake: true })}
            onPointerUp={() => onInput({ handbrake: false })}
            onPointerLeave={() => onInput({ handbrake: false })}
            onPointerCancel={() => onInput({ handbrake: false })}
            className={`touch-btn px-3.5 h-11 rounded-xl border text-[11px] font-bold tracking-wide transition-colors active:bg-amber-400 active:text-slate-950 ${
              isDrifting
                ? 'bg-amber-500 border-amber-200 text-slate-950'
                : 'bg-rose-500/25 border-rose-400/50 text-rose-100'
            }`}
          >
            DRIFT
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Brake or reverse"
            onPointerDown={() => onInput({ brake: 1 })}
            onPointerUp={() => onInput({ brake: 0 })}
            onPointerLeave={() => onInput({ brake: 0 })}
            onPointerCancel={() => onInput({ brake: 0 })}
            className="touch-btn w-16 h-16 rounded-2xl bg-rose-600/35 border border-rose-400/60 text-xs font-bold text-white active:bg-rose-600/60"
          >
            BRK
          </button>
          <button
            type="button"
            aria-label="Accelerate"
            onPointerDown={() => onInput({ throttle: 1 })}
            onPointerUp={() => onInput({ throttle: 0 })}
            onPointerLeave={() => onInput({ throttle: 0 })}
            onPointerCancel={() => onInput({ throttle: 0 })}
            className="touch-btn w-16 h-16 rounded-2xl bg-amber-500/80 border border-amber-300 text-xs font-bold text-slate-950 active:bg-amber-400"
          >
            GAS
          </button>
        </div>
      </div>
    </div>
  );
}
