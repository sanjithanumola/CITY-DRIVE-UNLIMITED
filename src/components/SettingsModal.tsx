import { Cloud, CloudFog, CloudRain, RotateCcw, Sun, X } from 'lucide-react';
import type { GameSettings, WeatherType } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onUpdate: (patch: Partial<GameSettings>) => void;
  onResetProgress: () => void;
  onClose: () => void;
}

const TIME_PRESETS = [
  { label: 'Dawn', value: 6.5 },
  { label: 'Noon', value: 12.0 },
  { label: 'Golden', value: 17.0 },
  { label: 'Night', value: 22.0 },
];

const WEATHER_OPTIONS: { id: WeatherType; label: string; icon: typeof Sun }[] = [
  { id: 'sunny', label: 'Sunny', icon: Sun },
  { id: 'cloudy', label: 'Cloudy', icon: Cloud },
  { id: 'rain', label: 'Rain', icon: CloudRain },
  { id: 'fog', label: 'Fog', icon: CloudFog },
];

function formatClock(h: number): string {
  const hr = Math.floor(h) % 24;
  const min = Math.floor((h - Math.floor(h)) * 60);
  return `${hr.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
}

export function SettingsModal({ settings, onUpdate, onResetProgress, onClose }: SettingsModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 sm:p-6">
      <div className="hud-panel-solid rounded-2xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-xl font-bold text-white tracking-tight">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto drive-scroll space-y-6">
          {/* Weather */}
          <div>
            <div className="text-xs font-semibold text-slate-400 mb-2.5">Weather</div>
            <div className="grid grid-cols-4 gap-2">
              {WEATHER_OPTIONS.map((w) => {
                const Icon = w.icon;
                const active = settings.weather === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onUpdate({ weather: w.id })}
                    className={`flex flex-col items-center gap-1.5 py-3 rounded-xl border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{w.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time of Day */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-slate-400">Time of Day</span>
              <span className="font-mono-num text-xs text-slate-200">{formatClock(settings.timeOfDay)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={23.9}
              step={0.1}
              value={settings.timeOfDay}
              onChange={(e) => onUpdate({ timeOfDay: Number(e.target.value) })}
              className="drive-slider mb-3"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {TIME_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => onUpdate({ timeOfDay: p.value })}
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/[0.06] text-slate-200 hover:bg-white/15 transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onUpdate({ dynamicTime: !settings.dynamicTime })}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                  settings.dynamicTime
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/10 bg-white/[0.04] text-slate-400'
                }`}
              >
                Cycle: {settings.dynamicTime ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          {/* Driving Preferences */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
            <div>
              <div className="text-xs font-semibold text-slate-400 mb-2">Transmission</div>
              <div className="flex gap-1 p-1 bg-black/40 rounded-lg">
                {(['auto', 'manual'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdate({ transmission: mode })}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors ${
                      settings.transmission === mode ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              {settings.transmission === 'manual' && (
                <div className="text-[11px] text-slate-400 mt-1.5">Keys: Q downshift · X upshift</div>
              )}
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-400 mb-2">Mini-Map Mode</div>
              <div className="flex gap-1 p-1 bg-black/40 rounded-lg">
                <button
                  type="button"
                  onClick={() => onUpdate({ miniMapRotate: true })}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    settings.miniMapRotate ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Rotating
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate({ miniMapRotate: false })}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    !settings.miniMapRotate ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  North-Up
                </button>
              </div>
            </div>
          </div>

          {/* Audio Sliders */}
          <div className="space-y-3.5 pt-2 border-t border-white/10">
            <div className="text-xs font-semibold text-slate-400">Audio Levels</div>
            {([
              ['engineVolume', 'Engine'],
              ['sfxVolume', 'Effects & Rain'],
              ['musicVolume', 'Background Music'],
            ] as const).map(([key, label]) => (
              <div key={key}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">{label}</span>
                  <span className="font-mono-num text-slate-400">{Math.round(settings[key] * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings[key]}
                  onChange={(e) => onUpdate({ [key]: Number(e.target.value) })}
                  className="drive-slider"
                />
              </div>
            ))}
          </div>

          {/* Reset Save */}
          <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-4">
            <span className="text-xs text-slate-400">Progress saves automatically in your browser.</span>
            <button
              type="button"
              onClick={onResetProgress}
              className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-500/15 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Save</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
