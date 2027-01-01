import { ArrowLeft, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { CAR_CATALOG, PAINT_SWATCHES, RIM_OPTIONS, SPOILER_OPTIONS, UPGRADE_META } from '../game/data';
import type { RimStyle, SaveState, SpoilerStyle, UpgradeKey } from '../game/types';

interface GarageOverlayProps {
  saveState: SaveState;
  previewCarId: string;
  onSelectPreview: (carId: string) => void;
  onBuyCar: (carId: string) => void;
  onSelectActiveCar: (carId: string) => void;
  onChangeColor: (carId: string, hex: string) => void;
  onChangeRim: (carId: string, rim: RimStyle, cost: number) => void;
  onChangeSpoiler: (carId: string, spoiler: SpoilerStyle, cost: number) => void;
  onUpgrade: (carId: string, key: UpgradeKey, cost: number) => void;
  onExit: () => void;
}

type GarageTab = 'cars' | 'style' | 'performance';

export function GarageOverlay({
  saveState,
  previewCarId,
  onSelectPreview,
  onBuyCar,
  onSelectActiveCar,
  onChangeColor,
  onChangeRim,
  onChangeSpoiler,
  onUpgrade,
  onExit,
}: GarageOverlayProps) {
  const [tab, setTab] = useState<GarageTab>('cars');

  const idx = Math.max(0, CAR_CATALOG.findIndex((c) => c.id === previewCarId));
  const car = CAR_CATALOG[idx];
  const isOwned = saveState.ownedCars.includes(car.id);
  const isActive = saveState.activeCarId === car.id;
  const custom = saveState.customizations[car.id];

  const cycleCar = (delta: number) => {
    const next = (idx + delta + CAR_CATALOG.length) % CAR_CATALOG.length;
    onSelectPreview(CAR_CATALOG[next].id);
  };

  // Compute effective stats with upgrades for crisp horizontal bars
  const effSpeed = Math.round(car.topSpeedKmh * (1 + custom.upgrades.engine * 0.1));
  const effAccel = Math.min(100, Math.round((car.acceleration / 24) * 78 + custom.upgrades.engine * 7));
  const effBrake = Math.min(100, Math.round((car.braking / 32) * 78 + custom.upgrades.brakes * 7));
  const effGrip = Math.min(100, Math.round((car.grip / 16) * 78 + custom.upgrades.tires * 7));

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {/* Top minimal bar — keeps center 3D showroom car 100% unobstructed */}
      <div className="flex items-start justify-between gap-4 pointer-events-auto">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            className="hud-panel h-10 px-4 rounded-xl flex items-center gap-2 text-sm font-medium text-slate-100 hover:bg-white/10 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Drive</span>
          </button>
          <div className="hud-panel px-4 py-2 rounded-xl">
            <div className="font-display text-lg font-bold text-white leading-tight">{car.name}</div>
            <div className="text-[11px] text-slate-400 capitalize">
              {car.category} <span aria-hidden="true">·</span> <span className="font-mono-num">{effSpeed} km/h</span>
            </div>
          </div>
        </div>

        <div className="hud-panel px-4 py-2.5 rounded-xl text-right">
          <div className="text-[11px] text-slate-400">Balance</div>
          <div className="font-mono-num text-lg font-bold text-amber-400">${saveState.cash.toLocaleString()}</div>
        </div>
      </div>

      {/* Left/Right subtle car switcher arrows */}
      <div className="flex items-center justify-between px-1 sm:px-2">
        <button
          type="button"
          onClick={() => cycleCar(-1)}
          aria-label="Previous vehicle"
          className="pointer-events-auto hud-panel w-11 h-11 rounded-full flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/15 transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => cycleCar(1)}
          aria-label="Next vehicle"
          className="pointer-events-auto hud-panel w-11 h-11 rounded-full flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/15 transition-colors"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Unified Bottom Control Dock */}
      <div className="pointer-events-auto w-full max-w-[940px] mx-auto hud-panel rounded-2xl overflow-hidden">
        {/* Dock Tab Row + Primary Car Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10">
          <div className="flex items-center gap-1 p-1 bg-black/40 rounded-lg">
            {([
              ['cars', 'Collection'],
              ['style', 'Customize'],
              ['performance', 'Upgrades'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  tab === key ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            {isOwned ? (
              isActive ? (
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 px-3">
                  <Check className="w-4 h-4" />
                  <span>Selected</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectActiveCar(car.id)}
                  className="px-4 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  Select Vehicle
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={saveState.cash < car.price}
                onClick={() => onBuyCar(car.id)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap font-mono-num ${
                  saveState.cash >= car.price
                    ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'bg-white/10 text-slate-500 cursor-not-allowed'
                }`}
              >
                Buy · ${car.price.toLocaleString()}
              </button>
            )}
          </div>
        </div>

        {/* Dock Content */}
        <div className="p-4">
          {tab === 'cars' && (
            <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-5 items-center">
              <div className="flex gap-2 overflow-x-auto drive-scroll pb-1">
                {CAR_CATALOG.map((c) => {
                  const owned = saveState.ownedCars.includes(c.id);
                  const active = c.id === car.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectPreview(c.id)}
                      className={`shrink-0 text-left px-3.5 py-2.5 rounded-xl border transition-colors min-w-[132px] ${
                        active
                          ? 'bg-white/12 border-amber-400/70'
                          : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-white whitespace-nowrap">{c.name}</div>
                      <div className="text-[11px] text-slate-400 capitalize mt-0.5">
                        {c.category} ·{' '}
                        <span className={owned ? 'text-emerald-400' : 'text-amber-300 font-mono-num'}>
                          {owned ? 'Owned' : `$${(c.price / 1000).toFixed(0)}k`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="flex justify-between text-slate-400 mb-1">
                    <span>Accel</span>
                    <span className="font-mono-num text-slate-200">{effAccel}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-amber-400" style={{ width: `${effAccel}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-slate-400 mb-1">
                    <span>Brakes</span>
                    <span className="font-mono-num text-slate-200">{effBrake}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-cyan-400" style={{ width: `${effBrake}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-slate-400 mb-1">
                    <span>Grip</span>
                    <span className="font-mono-num text-slate-200">{effGrip}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-emerald-400" style={{ width: `${effGrip}%` }} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'style' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Paint Colors */}
              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Body Paint</div>
                <div className="flex flex-wrap gap-2">
                  {PAINT_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      disabled={!isOwned}
                      title={sw.name}
                      onClick={() => onChangeColor(car.id, sw.hex)}
                      style={{ backgroundColor: sw.hex }}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        custom.color.toLowerCase() === sw.hex.toLowerCase()
                          ? 'border-white scale-110'
                          : 'border-white/20 hover:scale-105'
                      } ${!isOwned ? 'opacity-40 cursor-not-allowed' : ''}`}
                    />
                  ))}
                </div>
              </div>

              {/* Rims */}
              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Wheel Rims</div>
                <div className="flex flex-wrap gap-1.5">
                  {RIM_OPTIONS.map((rim) => {
                    const active = custom.rimStyle === rim.id;
                    return (
                      <button
                        key={rim.id}
                        type="button"
                        disabled={!isOwned || (!active && saveState.cash < rim.cost)}
                        onClick={() => onChangeRim(car.id, rim.id, active ? 0 : rim.cost)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10 disabled:opacity-40'
                        }`}
                      >
                        {rim.name} {!active && rim.cost > 0 ? `· $${rim.cost}` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Spoilers */}
              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Rear Aero</div>
                <div className="flex flex-wrap gap-1.5">
                  {SPOILER_OPTIONS.map((sp) => {
                    const active = custom.spoiler === sp.id;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        disabled={!isOwned || (!active && saveState.cash < sp.cost)}
                        onClick={() => onChangeSpoiler(car.id, sp.id, active ? 0 : sp.cost)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10 disabled:opacity-40'
                        }`}
                      >
                        {sp.name} {!active && sp.cost > 0 ? `· $${sp.cost}` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'performance' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(Object.keys(UPGRADE_META) as UpgradeKey[]).map((key) => {
                const meta = UPGRADE_META[key];
                const lvl = custom.upgrades[key];
                const isMax = lvl >= 3;
                const cost = isMax ? 0 : meta.costs[lvl];
                const canAfford = isOwned && !isMax && saveState.cash >= cost;
                return (
                  <div key={key} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-2.5">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">{meta.label}</span>
                        <span className="font-mono-num text-[11px] text-slate-400">Lv {lvl}/3</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{meta.unit}</div>
                      <div className="flex gap-1 mt-2">
                        {[0, 1, 2].map((i) => (
                          <div
                            key={i}
                            className={`h-1.5 flex-1 rounded-full ${i < lvl ? 'bg-amber-400' : 'bg-white/10'}`}
                          />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onUpgrade(car.id, key, cost)}
                      className={`w-full py-1.5 rounded-lg text-xs font-semibold font-mono-num transition-colors ${
                        isMax
                          ? 'bg-emerald-500/15 text-emerald-300 cursor-default'
                          : canAfford
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'bg-white/10 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isMax ? 'Maxed' : !isOwned ? 'Own to Upgrade' : `Upgrade · $${cost.toLocaleString()}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
