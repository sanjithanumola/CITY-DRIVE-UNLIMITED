export type CarCategory = 'sports' | 'muscle' | 'suv' | 'supercar' | 'hypercar';

export type WeatherType = 'sunny' | 'cloudy' | 'rain' | 'fog';

export type CameraMode = 'chase' | 'cockpit' | 'hood' | 'orbit';

export type TransmissionMode = 'auto' | 'manual';

export type GameScreen = 'menu' | 'playing' | 'garage' | 'paused';

export type RimStyle = 'spoke' | 'mesh' | 'turbo';

export type SpoilerStyle = 'none' | 'lip' | 'gt' | 'wing';

export type UpgradeKey = 'engine' | 'brakes' | 'tires' | 'suspension';

export type MissionType = 'race' | 'time_trial' | 'checkpoint' | 'delivery';

export interface CarSpec {
  id: string;
  name: string;
  category: CarCategory;
  price: number;
  tagline: string;
  /** Dimensions in meters */
  length: number;
  width: number;
  bodyHeight: number;
  cabinHeight: number;
  wheelRadius: number;
  wheelWidth: number;
  wheelbase: number;
  trackWidth: number;
  groundClearance: number;
  /** Base physics stats */
  topSpeedKmh: number;
  acceleration: number; // m/s^2 base force factor
  braking: number;
  grip: number; // lateral grip factor
  handling: number; // steering responsiveness
  mass: number; // kg
  fuelCapacity: number;
  fuelBurnRate: number;
  defaultColor: string;
  defaultRim: RimStyle;
  defaultSpoiler: SpoilerStyle;
  enginePitch: number; // Web Audio base freq multiplier
  exhaustCount: 1 | 2 | 4;
}

export interface CarUpgrades {
  engine: number; // 0..3
  brakes: number; // 0..3
  tires: number; // 0..3
  suspension: number; // 0..3
}

export interface CarCustomization {
  color: string;
  rimStyle: RimStyle;
  spoiler: SpoilerStyle;
  upgrades: CarUpgrades;
}

export interface MissionCheckpoint {
  x: number;
  z: number;
  y?: number;
  radius?: number;
}

export interface MissionDefinition {
  id: string;
  title: string;
  type: MissionType;
  district: string;
  description: string;
  reward: number;
  parTimeSec: number;
  opponents?: number;
  startX: number;
  startZ: number;
  startHeading: number;
  checkpoints: MissionCheckpoint[];
  weather?: WeatherType;
  timeOfDay?: number;
}

export interface MissionResult {
  missionId: string;
  title: string;
  type: MissionType;
  success: boolean;
  timeSec: number;
  position?: number;
  totalRacers?: number;
  rewardEarned: number;
  isNewBest: boolean;
  reason?: string;
}

export interface GameSettings {
  weather: WeatherType;
  timeOfDay: number; // 0..24
  dynamicTime: boolean;
  timeSpeed: number; // real minutes multiplier
  transmission: TransmissionMode;
  engineVolume: number; // 0..1
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
  cameraSensitivity: number; // 0.5..2
  miniMapRotate: boolean;
  headlightsAuto: boolean;
  showControlsHint: boolean;
}

export interface SaveState {
  cash: number;
  ownedCars: string[];
  activeCarId: string;
  customizations: Record<string, CarCustomization>;
  fuel: number; // 0..100 percentage
  completedMissions: Record<string, { bestTime: number; wins: number }>;
  totalDistanceKm: number;
  settings: GameSettings;
}

export interface ActiveMissionState {
  id: string;
  title: string;
  type: MissionType;
  checkpointIndex: number;
  totalCheckpoints: number;
  elapsedSec: number;
  timeRemainingSec: number;
  distanceToNext: number;
  position?: number;
  totalRacers?: number;
  reward: number;
}

export interface HudSnapshot {
  speedKmh: number;
  rpm: number; // 0..1
  gear: number; // -1 = R, 0 = N, 1..6
  fuel: number; // 0..100
  nitro: number; // 0..100
  isNitroActive: boolean;
  isDrifting: boolean;
  isBraking: boolean;
  headlightsOn: boolean;
  cameraMode: CameraMode;
  weather: WeatherType;
  timeOfDay: number;
  cash: number;
  activeCarName: string;
  district: string;
  nearGasStation: string | null;
  nearGarage: boolean;
  nearMission: { id: string; title: string; reward: number; type: MissionType } | null;
  refuelCostPerPct: number;
  isRefueling: boolean;
  activeMission: ActiveMissionState | null;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  waypoint: { x: number; z: number; label: string } | null;
  totalDistanceKm: number;
  lowFuelWarning: boolean;
  roadBonusMeters: number;
}

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1 (negative = left, positive = right)
  handbrake: boolean;
  nitro: boolean;
}

export interface GasStationDef {
  id: string;
  name: string;
  x: number;
  z: number;
  rotation: number;
  padWidth: number;
  padDepth: number;
}

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind?: 'building' | 'wall' | 'water' | 'prop';
}

export interface TrafficLightNode {
  id: string;
  x: number;
  z: number;
  phaseOffset: number;
  /** 'ns' means north-south green when state === 0 */
  state: 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow';
}
