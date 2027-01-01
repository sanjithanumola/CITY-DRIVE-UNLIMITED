import { CAR_CATALOG, createInitialSaveState, DEFAULT_SETTINGS, getDefaultCustomization } from './data';
import type { SaveState } from './types';

const STORAGE_KEY = 'city_drive_unlimited_save_v1';

export function loadSaveState(): SaveState {
  const fallback = createInitialSaveState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    const customizations = { ...fallback.customizations };
    if (parsed.customizations && typeof parsed.customizations === 'object') {
      for (const car of CAR_CATALOG) {
        const saved = parsed.customizations[car.id];
        const def = getDefaultCustomization(car);
        if (saved) {
          customizations[car.id] = {
            color: typeof saved.color === 'string' ? saved.color : def.color,
            rimStyle: saved.rimStyle ?? def.rimStyle,
            spoiler: saved.spoiler ?? def.spoiler,
            upgrades: {
              engine: Math.min(3, Math.max(0, Number(saved.upgrades?.engine ?? 0))),
              brakes: Math.min(3, Math.max(0, Number(saved.upgrades?.brakes ?? 0))),
              tires: Math.min(3, Math.max(0, Number(saved.upgrades?.tires ?? 0))),
              suspension: Math.min(3, Math.max(0, Number(saved.upgrades?.suspension ?? 0))),
            },
          };
        }
      }
    }

    const ownedCars = Array.isArray(parsed.ownedCars) && parsed.ownedCars.length > 0
      ? Array.from(new Set(['veloce-gt', ...parsed.ownedCars.filter((id) => CAR_CATALOG.some((c) => c.id === id))]))
      : ['veloce-gt'];

    const activeCarId = typeof parsed.activeCarId === 'string' && ownedCars.includes(parsed.activeCarId)
      ? parsed.activeCarId
      : ownedCars[0];

    return {
      cash: typeof parsed.cash === 'number' && Number.isFinite(parsed.cash) ? Math.max(0, Math.round(parsed.cash)) : fallback.cash,
      ownedCars,
      activeCarId,
      customizations,
      fuel: typeof parsed.fuel === 'number' && Number.isFinite(parsed.fuel) ? Math.min(100, Math.max(4, parsed.fuel)) : 92,
      completedMissions: parsed.completedMissions && typeof parsed.completedMissions === 'object' ? parsed.completedMissions : {},
      totalDistanceKm: typeof parsed.totalDistanceKm === 'number' && Number.isFinite(parsed.totalDistanceKm) ? Math.max(0, parsed.totalDistanceKm) : 0,
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return fallback;
  }
}

export function persistSaveState(state: SaveState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetSaveState(): SaveState {
  const fresh = createInitialSaveState();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // Ignore
  }
  return fresh;
}
