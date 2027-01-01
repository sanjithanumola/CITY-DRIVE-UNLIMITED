import {
  Cloud,
  CloudFog,
  CloudRain,
  Flag,
  Fuel,
  Lightbulb,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Smartphone,
  Sun,
  Trophy,
  Video,
  Warehouse,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GarageOverlay } from './components/GarageOverlay';
import { MiniMap } from './components/MiniMap';
import { MobileControls } from './components/MobileControls';
import { MissionsModal } from './components/MissionsModal';
import { SettingsModal } from './components/SettingsModal';
import { WorldMapModal } from './components/WorldMapModal';
import { getCarSpec } from './game/data';
import { CityDriveEngine } from './game/engine';
import { loadSaveState, persistSaveState, resetSaveState } from './game/storage';
import type {
  GameScreen,
  GameSettings,
  HudSnapshot,
  MissionResult,
  RimStyle,
  SaveState,
  SpoilerStyle,
  UpgradeKey,
  WeatherType,
} from './game/types';

function formatClock(h: number): string {
  const hr = Math.floor(h) % 24;
  const min = Math.floor((h - Math.floor(h)) * 60);
  return `${hr.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
}

function WeatherGlyph({ weather }: { weather: WeatherType }) {
  if (weather === 'rain') return <CloudRain className="w-3.5 h-3.5 text-cyan-300" />;
  if (weather === 'cloudy') return <Cloud className="w-3.5 h-3.5 text-slate-300" />;
  if (weather === 'fog') return <CloudFog className="w-3.5 h-3.5 text-slate-300" />;
  return <Sun className="w-3.5 h-3.5 text-amber-300" />;
}

const CAMERA_LABEL: Record<HudSnapshot['cameraMode'], string> = {
  chase: 'Chase',
  cockpit: 'Cockpit',
  hood: 'Hood',
  orbit: 'Orbit',
};

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpm: 0.18,
  gear: 1,
  fuel: 94,
  nitro: 100,
  isNitroActive: false,
  isDrifting: false,
  isBraking: false,
  headlightsOn: false,
  cameraMode: 'chase',
  weather: 'sunny',
  timeOfDay: 16.5,
  cash: 25000,
  activeCarName: 'Veloce GT-S',
  district: 'Downtown Core',
  nearGasStation: null,
  nearGarage: false,
  nearMission: null,
  refuelCostPerPct: 1.6,
  isRefueling: false,
  activeMission: null,
  playerX: 0,
  playerZ: 165,
  playerHeading: 0,
  waypoint: null,
  totalDistanceKm: 0,
  lowFuelWarning: false,
  roadBonusMeters: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CityDriveEngine | null>(null);

  const [saveState, setSaveState] = useState<SaveState>(() => loadSaveState());
  const [screen, setScreen] = useState<GameScreen>('menu');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [showMap, setShowMap] = useState(false);
  const [showMissions, setShowMissions] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [garagePreviewId, setGaragePreviewId] = useState<string>(saveState.activeCarId);
  const [missionResult, setMissionResult] = useState<MissionResult | null>(null);
  const [webglError, setWebglError] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [showHints, setShowHints] = useState(true);
  const [showMobileControls, setShowMobileControls] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  const commitSave = useCallback((next: SaveState) => {
    setSaveState(next);
    persistSaveState(next);
    engineRef.current?.syncSaveState(next);
  }, []);

  // Initialize Three.js Engine once
  useEffect(() => {
    if (!mountRef.current) return;
    const initial = loadSaveState();
    setSaveState(initial);
    setGaragePreviewId(initial.activeCarId);

    const engine = new CityDriveEngine(mountRef.current, initial, {
      onHudUpdate: (snap) => setHud(snap),
      onMissionComplete: (res) => setMissionResult(res),
      onInteract: (kind, id) => {
        if (kind === 'garage') {
          const activeId = engine.getActiveCarId();
          setGaragePreviewId(activeId);
          engine.setScreen('garage');
          engine.showGarageCar(activeId);
          setScreen('garage');
        } else if (kind === 'gas') {
          engine.triggerRefuel();
        } else if (kind === 'mission' && id) {
          engine.startMission(id);
          setScreen('playing');
        }
      },
      onSaveChange: (updated) => {
        setSaveState(updated);
        persistSaveState(updated);
      },
      onWebglError: (msg) => setWebglError(msg),
      onCashBonus: (amount, label) => showToast(`+$${amount} · ${label}`),
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keep engine screen state synchronized on Escape/pause transitions triggered inside engine
  const changeScreen = useCallback((next: GameScreen) => {
    setScreen(next);
    engineRef.current?.setScreen(next);
    if (next === 'garage') {
      setGaragePreviewId(saveState.activeCarId);
      engineRef.current?.showGarageCar(saveState.activeCarId);
    }
  }, [saveState.activeCarId]);

  const handleOpenGarage = useCallback(() => {
    setShowMap(false);
    setShowMissions(false);
    setShowSettings(false);
    setGaragePreviewId(saveState.activeCarId);
    setScreen('garage');
    engineRef.current?.setScreen('garage');
    engineRef.current?.showGarageCar(saveState.activeCarId);
  }, [saveState.activeCarId]);

  const handlePreviewCar = useCallback((carId: string) => {
    setGaragePreviewId(carId);
    engineRef.current?.showGarageCar(carId);
  }, []);

  const handleBuyCar = useCallback((carId: string) => {
    const spec = getCarSpec(carId);
    if (saveState.ownedCars.includes(carId) || saveState.cash < spec.price) return;
    const next: SaveState = {
      ...saveState,
      cash: saveState.cash - spec.price,
      ownedCars: [...saveState.ownedCars, carId],
      activeCarId: carId,
    };
    commitSave(next);
    showToast(`Purchased ${spec.name}`);
  }, [saveState, commitSave, showToast]);

  const handleSelectActiveCar = useCallback((carId: string) => {
    if (!saveState.ownedCars.includes(carId)) return;
    const next: SaveState = { ...saveState, activeCarId: carId };
    commitSave(next);
    showToast(`${getCarSpec(carId).name} selected`);
  }, [saveState, commitSave, showToast]);

  const handleChangeColor = useCallback((carId: string, hex: string) => {
    const next: SaveState = {
      ...saveState,
      customizations: {
        ...saveState.customizations,
        [carId]: { ...saveState.customizations[carId], color: hex },
      },
    };
    commitSave(next);
    engineRef.current?.showGarageCar(carId, next.customizations[carId]);
  }, [saveState, commitSave]);

  const handleChangeRim = useCallback((carId: string, rim: RimStyle, cost: number) => {
    if (saveState.cash < cost) return;
    const next: SaveState = {
      ...saveState,
      cash: saveState.cash - cost,
      customizations: {
        ...saveState.customizations,
        [carId]: { ...saveState.customizations[carId], rimStyle: rim },
      },
    };
    commitSave(next);
    engineRef.current?.showGarageCar(carId, next.customizations[carId]);
    if (cost > 0) showToast(`Fitted new wheel rims`);
  }, [saveState, commitSave, showToast]);

  const handleChangeSpoiler = useCallback((carId: string, spoiler: SpoilerStyle, cost: number) => {
    if (saveState.cash < cost) return;
    const next: SaveState = {
      ...saveState,
      cash: saveState.cash - cost,
      customizations: {
        ...saveState.customizations,
        [carId]: { ...saveState.customizations[carId], spoiler },
      },
    };
    commitSave(next);
    engineRef.current?.showGarageCar(carId, next.customizations[carId]);
    if (cost > 0) showToast(`Aero kit installed`);
  }, [saveState, commitSave, showToast]);

  const handleUpgrade = useCallback((carId: string, key: UpgradeKey, cost: number) => {
    const current = saveState.customizations[carId];
    const lvl = current.upgrades[key];
    if (lvl >= 3 || saveState.cash < cost) return;
    const next: SaveState = {
      ...saveState,
      cash: saveState.cash - cost,
      customizations: {
        ...saveState.customizations,
        [carId]: {
          ...current,
          upgrades: { ...current.upgrades, [key]: lvl + 1 },
        },
      },
    };
    commitSave(next);
    showToast(`${key.charAt(0).toUpperCase() + key.slice(1)} upgraded to Level ${lvl + 1}`);
  }, [saveState, commitSave, showToast]);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    const next: SaveState = {
      ...saveState,
      settings: { ...saveState.settings, ...patch },
    };
    commitSave(next);
    engineRef.current?.updateSettings(patch);
  }, [saveState, commitSave]);

  const handleResetProgress = useCallback(() => {
    const fresh = resetSaveState();
    commitSave(fresh);
    setGaragePreviewId(fresh.activeCarId);
    engineRef.current?.abortMission();
    engineRef.current?.teleportTo(0, 165, 0);
    setShowSettings(false);
    showToast('Progress reset');
  }, [commitSave, showToast]);

  const handleStartMission = useCallback((missionId: string) => {
    setMissionResult(null);
    setShowMissions(false);
    setShowMap(false);
    engineRef.current?.startMission(missionId);
    setScreen('playing');
  }, []);

  // Listen for Esc toggling pause cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (showMap) {
          setShowMap(false);
        } else if (showMissions) {
          setShowMissions(false);
        } else if (showSettings) {
          setShowSettings(false);
        } else if (screen === 'playing') {
          setScreen('paused');
        } else if (screen === 'paused') {
          setScreen('playing');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, showMap, showMissions, showSettings]);

  // SVG Speedometer arc values
  const rpmArcCircumference = 2 * Math.PI * 52 * 0.75; // 270 degree gauge
  const rpmDashOffset = rpmArcCircumference * (1 - Math.min(1, Math.max(0, hud.rpm)));
  const anyModalOpen = showMap || showMissions || showSettings || Boolean(missionResult);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090b10]">
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full z-0" />

      {/* WebGL Error Fallback */}
      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090b10] p-6">
          <div className="hud-panel-solid rounded-2xl max-w-md p-6 text-center space-y-3">
            <h1 className="font-display text-2xl font-bold text-white">Graphics Unavailable</h1>
            <p className="text-sm text-slate-300">{webglError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm"
            >
              Reload Game
            </button>
          </div>
        </div>
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
          <div className="hud-panel-solid px-4 py-2 rounded-lg text-xs font-semibold text-amber-300 shadow-lg">
            {toast}
          </div>
        </div>
      )}

      {/* MAIN MENU OVERLAY (over live orbiting 3D city!) */}
      {screen === 'menu' && !webglError && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-r from-black/75 via-black/30 to-transparent pointer-events-none">
          <div className="flex items-start justify-between">
            <div className="pointer-events-auto">
              <div className="text-xs font-medium text-amber-400 tracking-wider mb-1">Open World Driving Simulator</div>
              <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-white leading-none">
                CITY DRIVE: UNLIMITED
              </h1>
            </div>
            <div className="hud-panel px-4 py-2 rounded-xl text-right pointer-events-auto hidden sm:block">
              <div className="text-[11px] text-slate-400">{hud.activeCarName}</div>
              <div className="font-mono-num text-base font-bold text-amber-400">${saveState.cash.toLocaleString()}</div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <nav className="flex flex-col items-start gap-2.5 w-full max-w-xs pointer-events-auto">
              <button
                type="button"
                onClick={() => changeScreen('playing')}
                className="w-full py-3.5 px-6 rounded-xl bg-amber-500 text-slate-950 font-display font-bold text-lg tracking-wide flex items-center justify-between hover:bg-amber-400 active:scale-[0.99] transition-all"
              >
                <span>PLAY</span>
                <Play className="w-5 h-5 fill-current" />
              </button>
              <div className="grid grid-cols-2 gap-2 w-full">
                <button
                  type="button"
                  onClick={handleOpenGarage}
                  className="hud-panel py-2.5 px-4 rounded-xl text-sm font-semibold text-white flex items-center gap-2 hover:bg-white/15 transition-colors"
                >
                  <Warehouse className="w-4 h-4 text-amber-400" />
                  <span>Garage</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowMap(true)}
                  className="hud-panel py-2.5 px-4 rounded-xl text-sm font-semibold text-white flex items-center gap-2 hover:bg-white/15 transition-colors"
                >
                  <MapIcon className="w-4 h-4 text-cyan-400" />
                  <span>Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowMissions(true)}
                  className="hud-panel py-2.5 px-4 rounded-xl text-sm font-semibold text-white flex items-center gap-2 hover:bg-white/15 transition-colors"
                >
                  <Flag className="w-4 h-4 text-rose-400" />
                  <span>Missions</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="hud-panel py-2.5 px-4 rounded-xl text-sm font-semibold text-white flex items-center gap-2 hover:bg-white/15 transition-colors"
                >
                  <Settings className="w-4 h-4 text-slate-300" />
                  <span>Settings</span>
                </button>
              </div>
            </nav>

            <div className="text-xs text-slate-300/80 max-w-xs leading-relaxed hidden md:block">
              Drive freely across the downtown grid, elevated Bay Bridge, northern mountain tunnel, parks, and outer highway ring. Earn cash from street races and time trials to unlock supercars.
            </div>
          </div>
        </div>
      )}

      {/* IN-GAME HUD */}
      {screen === 'playing' && !webglError && (
        <>
          {/* Top Bar Row (Left Mini-Map, Center Mission Tracker, Right Status & Actions) */}
          <div className="fixed inset-x-0 top-0 z-20 p-3 sm:p-4 flex items-start justify-between gap-3 pointer-events-none">
            <div className="pointer-events-auto">
              <MiniMap
                engineRef={engineRef}
                rotate={saveState.settings.miniMapRotate}
                district={hud.district}
                onOpenFullMap={() => setShowMap(true)}
              />
            </div>

            {/* Active Mission Objective */}
            {hud.activeMission && (
              <div className="hud-panel rounded-xl px-4 py-2.5 flex items-center gap-5 pointer-events-auto">
                <div>
                  <div className="text-[10px] text-amber-400 font-semibold tracking-wider uppercase">{hud.activeMission.title}</div>
                  <div className="flex items-center gap-3 text-sm font-mono-num text-white font-bold">
                    <span>
                      {hud.activeMission.checkpointIndex + 1}/{hud.activeMission.totalCheckpoints}
                    </span>
                    <span className="text-slate-400 font-normal text-xs">{hud.activeMission.distanceToNext}m</span>
                    {hud.activeMission.position && (
                      <span className="text-amber-300">
                        P{hud.activeMission.position}/{hud.activeMission.totalRacers}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400">{hud.activeMission.type === 'race' ? 'Time' : 'Remaining'}</div>
                  <div className="font-mono-num text-sm font-bold text-white">
                    {hud.activeMission.type === 'race'
                      ? `${hud.activeMission.elapsedSec.toFixed(1)}s`
                      : `${hud.activeMission.timeRemainingSec.toFixed(1)}s`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => engineRef.current?.abortMission()}
                  className="text-[11px] font-medium text-rose-300 hover:text-rose-200 px-2 py-1 rounded border border-rose-500/30"
                >
                  Exit
                </button>
              </div>
            )}

            {/* Right Balance, Weather/Time & Quick Actions */}
            <div className="flex flex-col items-end gap-2 pointer-events-auto">
              <div className="hud-panel rounded-xl px-3.5 py-2 flex flex-col gap-1.5 min-w-[168px]">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-1.5 text-xs text-slate-200 font-mono-num">
                    <WeatherGlyph weather={hud.weather} />
                    <span>{formatClock(hud.timeOfDay)}</span>
                  </div>
                  <div className="w-px h-4 bg-white/15" />
                  <div className="font-mono-num text-sm font-bold text-amber-400">${hud.cash.toLocaleString()}</div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-150"
                      style={{ width: `${Math.min(100, (hud.roadBonusMeters / 500) * 100)}%` }}
                    />
                  </div>
                  <span className="font-mono-num text-[10px] text-slate-400 whitespace-nowrap">
                    {hud.roadBonusMeters}/500m · +$50
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleOpenGarage}
                  title="Garage"
                  className="hud-panel w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-amber-300 hover:bg-white/15 transition-colors"
                >
                  <Warehouse className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowMissions(true)}
                  title="Missions & Races"
                  className="hud-panel w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-rose-300 hover:bg-white/15 transition-colors"
                >
                  <Flag className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.cycleCamera()}
                  title={`Camera: ${CAMERA_LABEL[hud.cameraMode]} (C)`}
                  className="hud-panel h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/15 transition-colors"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{CAMERA_LABEL[hud.cameraMode]}</span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleHeadlights()}
                  title="Toggle headlights (L)"
                  className={`hud-panel w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                    hud.headlightsOn ? 'text-amber-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Lightbulb className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowMobileControls((v) => !v)}
                  title={showMobileControls ? 'Hide mobile controls' : 'Show mobile controls'}
                  className={`hud-panel w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                    showMobileControls ? 'text-amber-300 bg-white/15' : 'text-slate-300 hover:text-white hover:bg-white/15'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  title="Settings"
                  className="hud-panel w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/15 transition-colors"
                >
                  <Settings className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => changeScreen('paused')}
                  title="Pause (Esc)"
                  className="hud-panel w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/15 transition-colors"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Contextual Proximity Prompts (Gas Station, Garage, Mission Start) */}
          {!anyModalOpen && (hud.nearGarage || hud.nearGasStation || hud.nearMission) && (
            <div className="fixed bottom-24 lg:bottom-14 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 pointer-events-auto">
              {hud.nearGarage && (
                <button
                  type="button"
                  onClick={handleOpenGarage}
                  className="hud-panel-solid px-5 py-2.5 rounded-xl flex items-center gap-2.5 text-sm font-semibold text-amber-300 border border-amber-400/50 hover:bg-amber-500/20 transition-colors"
                >
                  <Warehouse className="w-4 h-4" />
                  <span>Enter Velocity Garage (E)</span>
                </button>
              )}
              {hud.nearGasStation && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.instantRefuelFill()}
                  className="hud-panel-solid px-5 py-2.5 rounded-xl flex items-center gap-2.5 text-sm font-semibold text-emerald-300 border border-emerald-400/50 hover:bg-emerald-500/20 transition-colors"
                >
                  <Fuel className="w-4 h-4" />
                  <span>
                    {hud.fuel >= 99.5
                      ? `${hud.nearGasStation} · Tank Full`
                      : `Refuel at ${hud.nearGasStation} · $${Math.round((100 - hud.fuel) * hud.refuelCostPerPct)}`}
                  </span>
                </button>
              )}
              {hud.nearMission && (
                <button
                  type="button"
                  onClick={() => handleStartMission(hud.nearMission!.id)}
                  className="hud-panel-solid px-5 py-2.5 rounded-xl flex items-center gap-2.5 text-sm font-semibold text-rose-200 border border-rose-400/50 hover:bg-rose-500/25 transition-colors"
                >
                  <Flag className="w-4 h-4 text-rose-400" />
                  <span>
                    Start {hud.nearMission.title} · ${hud.nearMission.reward.toLocaleString()} (E)
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Bottom-Right Digital Speedometer & Vehicle Gauges */}
          <div className={`fixed bottom-4 right-4 z-20 hidden lg:flex flex-col items-end gap-2 pointer-events-none transition-transform ${showMobileControls ? '-translate-y-44' : ''}`}>
            {hud.isDrifting && (
              <div className="hud-panel-solid px-3.5 py-1.5 rounded-lg border border-amber-400/60 font-display text-xs font-bold tracking-wider text-amber-300">
                DRIFTING · +$500
              </div>
            )}
            <div className="flex items-end gap-3">
              {/* Fuel + Nitro stack */}
              <div className="hud-panel rounded-xl px-3.5 py-2.5 w-36 space-y-2">
                <div>
                  <div className="flex items-center justify-between text-[10px] mb-1">
                    <span className={hud.lowFuelWarning ? 'text-rose-400 font-semibold' : 'text-slate-400'}>Fuel</span>
                    <span className="font-mono-num text-slate-200">{Math.round(hud.fuel)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-all ${hud.lowFuelWarning ? 'bg-rose-500' : 'bg-emerald-400'}`}
                      style={{ width: `${Math.max(0, Math.min(100, hud.fuel))}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-[10px] mb-1">
                    <span className="text-slate-400">Nitro</span>
                    <span className="font-mono-num text-cyan-300">{Math.round(hud.nitro)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-all ${hud.isNitroActive ? 'bg-white' : 'bg-cyan-400'}`}
                      style={{ width: `${Math.max(0, Math.min(100, hud.nitro))}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Circular RPM + Large KM/H + Gear */}
              <div className="hud-panel rounded-2xl w-[148px] h-[148px] relative flex flex-col items-center justify-center">
                <svg className="w-[126px] h-[126px] absolute" viewBox="0 0 120 120">
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    fill="none"
                    stroke="rgba(255,255,255,0.1)"
                    strokeWidth="6"
                    strokeDasharray={`${rpmArcCircumference} ${2 * Math.PI * 52}`}
                    strokeLinecap="round"
                    transform="rotate(135 60 60)"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    fill="none"
                    stroke={hud.isNitroActive ? '#22d3ee' : hud.rpm > 0.86 ? '#ef4444' : '#f59e0b'}
                    strokeWidth="6"
                    strokeDasharray={`${rpmArcCircumference} ${2 * Math.PI * 52}`}
                    strokeDashoffset={rpmDashOffset}
                    strokeLinecap="round"
                    transform="rotate(135 60 60)"
                  />
                </svg>
                <div className="relative text-center mt-1">
                  <div className="font-display text-4xl font-bold text-white leading-none font-mono-num">
                    {hud.speedKmh}
                  </div>
                  <div className="text-[10px] text-slate-400 font-medium tracking-wider mt-0.5">KM/H</div>
                  <div className="mt-1.5 inline-flex items-center justify-center px-2 py-0.5 rounded bg-white/10 font-mono-num text-xs font-bold text-amber-300">
                    {hud.gear === -1 ? 'R' : hud.gear}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Compact Mobile Speed Readout (top-right below buttons) */}
          <div className="fixed top-[108px] right-3 z-20 lg:hidden flex flex-col items-end gap-1.5 pointer-events-none">
            <div className="hud-panel rounded-xl px-3 py-1.5 text-right">
              <div className="font-display text-xl font-bold text-white font-mono-num leading-none">{hud.speedKmh}</div>
              <div className="text-[9px] text-slate-400 font-mono-num">
                KM/H · {hud.gear === -1 ? 'R' : `G${hud.gear}`} · {Math.round(hud.fuel)}%
              </div>
            </div>
            {hud.isDrifting && (
              <div className="hud-panel-solid px-2.5 py-1 rounded-lg border border-amber-400/60 font-display text-[10px] font-bold tracking-wider text-amber-300">
                DRIFT +$500
              </div>
            )}
          </div>

          {/* Subtle collapsible desktop controls line */}
          {!showMobileControls && (
            <div className="fixed bottom-4 left-4 z-20 hidden lg:flex items-center gap-2 pointer-events-auto">
              {showHints ? (
                <div className="hud-panel px-3 py-1.5 rounded-lg text-[11px] text-slate-300 flex items-center gap-3">
                  <span><strong className="text-white">WASD</strong> Drive</span>
                  <span><strong className="text-white">Space</strong> Drift (+$500)</span>
                  <span><strong className="text-white">Shift</strong> Nitro</span>
                  <span><strong className="text-white">C</strong> Cam</span>
                  <span><strong className="text-white">R</strong> Road</span>
                  <button
                    type="button"
                    onClick={() => setShowHints(false)}
                    className="text-slate-500 hover:text-slate-300 ml-1"
                  >
                    Hide
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowHints(true)}
                  className="hud-panel px-2.5 py-1 rounded-lg text-[11px] text-slate-400 hover:text-white"
                >
                  Controls
                </button>
              )}
            </div>
          )}

          {/* Touch Controls (toggled via HUD button or auto-enabled on narrow/mobile screens) */}
          {!anyModalOpen && showMobileControls && (
            <MobileControls
              isDrifting={hud.isDrifting}
              onInput={(p) => engineRef.current?.setTouchInput(p)}
              onCycleCamera={() => engineRef.current?.cycleCamera()}
            />
          )}
        </>
      )}

      {/* 3D GARAGE OVERLAY */}
      {screen === 'garage' && !webglError && (
        <GarageOverlay
          saveState={saveState}
          previewCarId={garagePreviewId}
          onSelectPreview={handlePreviewCar}
          onBuyCar={handleBuyCar}
          onSelectActiveCar={handleSelectActiveCar}
          onChangeColor={handleChangeColor}
          onChangeRim={handleChangeRim}
          onChangeSpoiler={handleChangeSpoiler}
          onUpgrade={handleUpgrade}
          onExit={() => changeScreen('playing')}
        />
      )}

      {/* PAUSE MENU */}
      {screen === 'paused' && !anyModalOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
          <div className="hud-panel-solid rounded-2xl w-full max-w-sm p-6 space-y-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-white tracking-tight">Paused</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {hud.activeCarName} · {hud.totalDistanceKm.toFixed(1)} km driven
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => changeScreen('playing')}
                className="w-full py-2.5 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
              >
                Resume Driving
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleOpenGarage}
                  className="py-2 rounded-xl bg-white/[0.06] hover:bg-white/15 text-sm font-medium text-white transition-colors"
                >
                  Garage
                </button>
                <button
                  type="button"
                  onClick={() => setShowMap(true)}
                  className="py-2 rounded-xl bg-white/[0.06] hover:bg-white/15 text-sm font-medium text-white transition-colors"
                >
                  Map
                </button>
                <button
                  type="button"
                  onClick={() => setShowMissions(true)}
                  className="py-2 rounded-xl bg-white/[0.06] hover:bg-white/15 text-sm font-medium text-white transition-colors"
                >
                  Missions
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="py-2 rounded-xl bg-white/[0.06] hover:bg-white/15 text-sm font-medium text-white transition-colors"
                >
                  Settings
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.resetCarOnRoad();
                  changeScreen('playing');
                }}
                className="w-full py-2 rounded-xl border border-white/10 text-xs font-medium text-slate-300 hover:bg-white/10 flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Recover Car to Nearest Road</span>
              </button>
              <button
                type="button"
                onClick={() => changeScreen('menu')}
                className="w-full py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white transition-colors"
              >
                Return to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MISSION RESULT MODAL */}
      {missionResult && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
          <div className="hud-panel-solid rounded-2xl w-full max-w-md p-6 text-center space-y-4">
            <div className="flex justify-center">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                  missionResult.success ? 'bg-amber-500/20 text-amber-400' : 'bg-rose-500/20 text-rose-400'
                }`}
              >
                <Trophy className="w-7 h-7" />
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-400">{missionResult.title}</div>
              <h2 className="font-display text-3xl font-bold text-white mt-1">
                {missionResult.success ? 'Event Complete' : 'Event Failed'}
              </h2>
              {missionResult.reason && <p className="text-xs text-rose-300 mt-1">{missionResult.reason}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-white/[0.04] border border-white/10 font-mono-num">
              <div>
                <div className="text-[11px] text-slate-400">Time</div>
                <div className="text-lg font-bold text-white">{missionResult.timeSec.toFixed(2)}s</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">
                  {missionResult.position ? 'Finish Place' : 'Reward'}
                </div>
                <div className="text-lg font-bold text-amber-400">
                  {missionResult.position
                    ? `P${missionResult.position} · $${missionResult.rewardEarned.toLocaleString()}`
                    : `+$${missionResult.rewardEarned.toLocaleString()}`}
                </div>
              </div>
            </div>

            {missionResult.isNewBest && (
              <div className="text-xs font-semibold text-emerald-400">New Personal Best Time</div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleStartMission(missionResult.missionId)}
                className="flex-1 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-semibold text-white transition-colors"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => setMissionResult(null)}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-sm font-semibold text-slate-950 transition-colors"
              >
                Free Roam
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      {showMap && (
        <WorldMapModal
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          waypoint={hud.waypoint}
          onClose={() => setShowMap(false)}
          onSetWaypoint={(wp) => {
            engineRef.current?.setWaypoint(wp);
            if (wp) showToast(`Waypoint set: ${wp.label}`);
          }}
          onTeleport={(x, z, h) => {
            engineRef.current?.teleportTo(x, z, h ?? 0);
            if (screen === 'menu') changeScreen('playing');
          }}
          onStartMission={handleStartMission}
        />
      )}

      {showMissions && (
        <MissionsModal
          saveState={saveState}
          onStartMission={handleStartMission}
          onClose={() => setShowMissions(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={saveState.settings}
          onUpdate={handleUpdateSettings}
          onResetProgress={handleResetProgress}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
