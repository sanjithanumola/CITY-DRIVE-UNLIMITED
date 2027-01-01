import type { BuildingCollider, GasStationDef, TrafficLightNode } from './types';

/**
 * Single source of truth for the CITY DRIVE: UNLIMITED open world.
 * Road center coordinates form a connected drivable grid plus an outer highway ring.
 */
export const ROAD_COORDS = [-360, -240, -120, 0, 120, 240, 360] as const;
export const CITY_GRID_MIN = -360;
export const CITY_GRID_MAX = 360;
export const ROAD_WIDTH = 22;
export const ROAD_HALF_WIDTH = ROAD_WIDTH / 2;
export const LANE_OFFSET = 5.4;
export const SIDEWALK_WIDTH = 4.6;
export const BLOCK_SIZE = 120;
export const WORLD_BOUND = 470;

export const BRIDGE_Z = 360;
export const BRIDGE_RAMP_OUTER = 160;
export const BRIDGE_DECK_HALF_SPAN = 92;
export const BRIDGE_DECK_HEIGHT = 9.5;

export const TUNNEL_Z = -360;
export const TUNNEL_HALF_LEN = 76;
export const TUNNEL_HALF_WIDTH = 14.5;
export const TUNNEL_CEILING_HEIGHT = 10.5;

export const GARAGE_POS = { x: -178, z: 62, heading: 0, padRadius: 14 };

export const GAS_STATIONS: GasStationDef[] = [
  { id: 'gas-central', name: 'Midtown Fuel Plaza', x: 64, z: 176, rotation: 0, padWidth: 20, padDepth: 16 },
  { id: 'gas-west', name: 'Westgate Energy', x: -296, z: -64, rotation: Math.PI / 2, padWidth: 20, padDepth: 16 },
  { id: 'gas-east', name: 'Eastside Express Fuel', x: 296, z: 176, rotation: 0, padWidth: 20, padDepth: 16 },
];

export type BlockKind =
  | 'downtown'
  | 'park'
  | 'commercial'
  | 'residential'
  | 'parking'
  | 'garage'
  | 'gas_hub'
  | 'bay';

export interface CityBlockDef {
  bx: number; // grid cell index 0..5
  bz: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  kind: BlockKind;
}

export interface BuildingFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  style: 'skyscraper' | 'commercial' | 'residential' | 'tower' | 'garage_main';
  tint: string;
  hasCrown?: boolean;
  hasAwning?: boolean;
}

export interface ParkingLotDef {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface TreeSpot {
  x: number;
  z: number;
  y: number;
  scale: number;
  tint: number;
}

export function bridgeDeckHeightAt(x: number): number {
  const ax = Math.abs(x);
  if (ax >= BRIDGE_RAMP_OUTER) return 0;
  if (ax <= BRIDGE_DECK_HALF_SPAN) return BRIDGE_DECK_HEIGHT;
  const t = (BRIDGE_RAMP_OUTER - ax) / (BRIDGE_RAMP_OUTER - BRIDGE_DECK_HALF_SPAN);
  // Smooth cosine ramp for natural suspension transition
  return BRIDGE_DECK_HEIGHT * (0.5 - 0.5 * Math.cos(t * Math.PI));
}

export function isOnBridgeRoad(x: number, z: number): boolean {
  return Math.abs(z - BRIDGE_Z) <= ROAD_HALF_WIDTH + 1.5 && Math.abs(x) <= BRIDGE_RAMP_OUTER;
}

export function isInBayWater(x: number, z: number): boolean {
  return Math.abs(x) < 104 && z > 320 && z < 560;
}

export function isInsideTunnel(x: number, z: number): boolean {
  return Math.abs(z - TUNNEL_Z) <= TUNNEL_HALF_WIDTH && Math.abs(x) <= TUNNEL_HALF_LEN + 2;
}

export function getGroundHeight(x: number, z: number): number {
  // Elevated highway bridge deck
  if (isOnBridgeRoad(x, z)) {
    return bridgeDeckHeightAt(x);
  }
  // Keep tunnel roadway flat
  if (Math.abs(z - TUNNEL_Z) <= TUNNEL_HALF_WIDTH + 4 && Math.abs(x) <= TUNNEL_HALF_LEN + 18) {
    return 0;
  }
  // Bay depression beneath the bridge
  if (isInBayWater(x, z)) {
    return -2.4;
  }
  // Flat drivable city grid and outer highway apron
  const maxAbs = Math.max(Math.abs(x), Math.abs(z));
  if (maxAbs <= 392) {
    return 0;
  }
  // Gentle rolling countryside perimeter outside the highway ring
  const distOut = maxAbs - 392;
  const ridge = Math.min(1, distOut / 110);
  const wave =
    Math.sin(x * 0.011) * Math.cos(z * 0.011) * 14 +
    Math.sin(x * 0.024 + 1.2) * 5 +
    Math.cos(z * 0.019 - 0.8) * 6;
  // South coastal opening stays low water level
  if (z > 400 && Math.abs(x) < 220) {
    return -1.5;
  }
  return Math.max(0, ridge * ridge * (26 + wave));
}

export function getDistrictName(x: number, z: number): string {
  if (Math.abs(z - BRIDGE_Z) < 24 && Math.abs(x) < 150) return 'Bay Bridge';
  if (Math.abs(z - TUNNEL_Z) < 24 && Math.abs(x) < 90) return 'North Mountain Tunnel';
  if (Math.max(Math.abs(x), Math.abs(z)) > 325) return 'Outer Highway Ring';
  if (x >= -120 && x <= 120 && z >= -120 && z <= 0) return 'Central Park';
  if (x >= -120 && x <= 120 && z > 0 && z <= 120) return 'Downtown Core';
  if (x < -120 && z > 0 && z <= 120) return 'Garage District';
  if (x < -120 && z <= 0) return 'Northside Residential';
  if (x > 120 && z <= 120) return 'Eastside Financial';
  if (z > 120) return 'Harbor Commercial';
  return 'Midtown';
}

export function isOnRoad(x: number, z: number): boolean {
  for (const r of ROAD_COORDS) {
    if (Math.abs(x - r) <= ROAD_HALF_WIDTH || Math.abs(z - r) <= ROAD_HALF_WIDTH) {
      if (Math.abs(x) <= 372 && Math.abs(z) <= 372) return true;
    }
  }
  return false;
}

// Deterministic PRNG for consistent city generation across reloads
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CityLayoutData {
  blocks: CityBlockDef[];
  buildings: BuildingFootprint[];
  colliders: BuildingCollider[];
  parkingLots: ParkingLotDef[];
  trees: TreeSpot[];
  trafficLights: TrafficLightNode[];
  streetLightPositions: { x: number; z: number; rotY: number; y: number }[];
}

let cachedLayout: CityLayoutData | null = null;

export function getCityLayout(): CityLayoutData {
  if (cachedLayout) return cachedLayout;

  const rng = mulberry32(42027);
  const blocks: CityBlockDef[] = [];
  const buildings: BuildingFootprint[] = [];
  const colliders: BuildingCollider[] = [];
  const parkingLots: ParkingLotDef[] = [];
  const trees: TreeSpot[] = [];

  const innerOffset = ROAD_HALF_WIDTH + SIDEWALK_WIDTH;

  for (let bz = 0; bz < ROAD_COORDS.length - 1; bz++) {
    for (let bx = 0; bx < ROAD_COORDS.length - 1; bx++) {
      const roadMinX = ROAD_COORDS[bx];
      const roadMaxX = ROAD_COORDS[bx + 1];
      const roadMinZ = ROAD_COORDS[bz];
      const roadMaxZ = ROAD_COORDS[bz + 1];
      const minX = roadMinX + innerOffset;
      const maxX = roadMaxX - innerOffset;
      const minZ = roadMinZ + innerOffset;
      const maxZ = roadMaxZ - innerOffset;
      const centerX = (minX + maxX) / 2;
      const centerZ = (minZ + maxZ) / 2;

      let kind: BlockKind = 'commercial';
      // Determine block district identity
      if ((bx === 2 || bx === 3) && bz === 2) {
        kind = 'park';
      } else if (bx === 1 && bz === 3) {
        kind = 'garage';
      } else if (bx === 3 && bz === 4) {
        kind = 'gas_hub';
      } else if (bx === 0 && bz === 2) {
        kind = 'gas_hub';
      } else if (bx === 5 && bz === 4) {
        kind = 'gas_hub';
      } else if (bz === 5 && (bx === 2 || bx === 3)) {
        kind = 'bay';
      } else if ((bx === 2 || bx === 3) && bz === 3) {
        kind = 'downtown';
      } else if (bx === 4 && (bz === 2 || bz === 3)) {
        kind = 'downtown';
      } else if ((bx === 1 && bz === 1) || (bx === 0 && bz === 1) || (bx === 2 && bz === 1) || (bx === 3 && bz === 1) || (bx === 0 && bz === 0) || (bx === 1 && bz === 0)) {
        kind = 'residential';
      } else if ((bx === 1 && bz === 4) || (bx === 4 && bz === 4)) {
        kind = 'parking';
      } else if ((bx === 4 && bz === 0) || (bx === 5 && bz === 1)) {
        kind = 'park';
      } else {
        kind = 'commercial';
      }

      blocks.push({ bx, bz, minX, maxX, minZ, maxZ, centerX, centerZ, kind });

      const usableW = maxX - minX;
      const usableD = maxZ - minZ;

      if (kind === 'park') {
        // Scatter trees around park perimeter and walking paths, leave central fountain plaza open
        for (let i = 0; i < 20; i++) {
          const tx = minX + 6 + rng() * (usableW - 12);
          const tz = minZ + 6 + rng() * (usableD - 12);
          if (Math.hypot(tx - centerX, tz - centerZ) < 19) continue;
          trees.push({
            x: tx,
            z: tz,
            y: 0,
            scale: 0.85 + rng() * 0.65,
            tint: rng(),
          });
        }
      } else if (kind === 'garage') {
        // Leave south side open as the drive-in garage apron
        const gx = GARAGE_POS.x;
        const gz = GARAGE_POS.z - 22;
        buildings.push({
          x: gx,
          z: gz,
          w: 36,
          d: 26,
          h: 11,
          style: 'garage_main',
          tint: '#2c3545',
        });
        colliders.push({
          minX: gx - 18,
          maxX: gx + 18,
          minZ: gz - 13,
          maxZ: gz + 13,
          height: 11,
          kind: 'building',
        });
        // Add corner trees & parking strip
        parkingLots.push({ x: gx, z: GARAGE_POS.z + 18, w: 54, d: 24 });
        trees.push({ x: minX + 7, z: maxZ - 7, y: 0, scale: 1.0, tint: 0.4 });
        trees.push({ x: maxX - 7, z: maxZ - 7, y: 0, scale: 1.1, tint: 0.7 });
      } else if (kind === 'gas_hub') {
        // Gas station sits openly on one half, small convenience shop on opposite corner
        const shopX = centerX < 0 ? centerX + 18 : centerX - 18;
        const shopZ = minZ + 18;
        const w = 22;
        const d = 16;
        buildings.push({
          x: shopX,
          z: shopZ,
          w,
          d,
          h: 7.5,
          style: 'commercial',
          tint: '#cbd5e1',
          hasAwning: true,
        });
        colliders.push({
          minX: shopX - w / 2,
          maxX: shopX + w / 2,
          minZ: shopZ - d / 2,
          maxZ: shopZ + d / 2,
          height: 7.5,
          kind: 'building',
        });
        trees.push({ x: minX + 6, z: minZ + 6, y: 0, scale: 0.95, tint: 0.25 });
        trees.push({ x: maxX - 6, z: maxZ - 6, y: 0, scale: 1.05, tint: 0.6 });
      } else if (kind === 'bay') {
        // Shoreline promenade — keep bridge approaches completely open
        trees.push({ x: minX + 8, z: minZ + 8, y: 0, scale: 0.9, tint: 0.2 });
        trees.push({ x: maxX - 8, z: minZ + 8, y: 0, scale: 1.0, tint: 0.8 });
      } else if (kind === 'parking') {
        parkingLots.push({ x: centerX, z: centerZ + 8, w: usableW - 14, d: usableD - 28 });
        // Low corner retail building
        const rw = 28;
        const rd = 16;
        const rx = centerX;
        const rz = minZ + 14;
        buildings.push({
          x: rx,
          z: rz,
          w: rw,
          d: rd,
          h: 9,
          style: 'commercial',
          tint: '#94a3b8',
          hasAwning: true,
        });
        colliders.push({
          minX: rx - rw / 2,
          maxX: rx + rw / 2,
          minZ: rz - rd / 2,
          maxZ: rz + rd / 2,
          height: 9,
          kind: 'building',
        });
      } else if (kind === 'downtown') {
        // 2x2 dramatic high-rise skyscrapers with clear central plaza gap
        const subX = [-1, 1];
        const subZ = [-1, 1];
        const skyTints = ['#334155', '#3b4a5f', '#273449', '#475569', '#1e293b', '#3f4e63'];
        for (const sx of subX) {
          for (const sz of subZ) {
            const w = 23 + rng() * 9;
            const d = 23 + rng() * 9;
            const h = 42 + rng() * 68;
            const x = centerX + sx * 21;
            const z = centerZ + sz * 21;
            buildings.push({
              x,
              z,
              w,
              d,
              h,
              style: rng() > 0.45 ? 'skyscraper' : 'tower',
              tint: skyTints[Math.floor(rng() * skyTints.length)],
              hasCrown: rng() > 0.4,
            });
            colliders.push({
              minX: x - w / 2,
              maxX: x + w / 2,
              minZ: z - d / 2,
              maxZ: z + d / 2,
              height: h,
              kind: 'building',
            });
          }
        }
      } else if (kind === 'commercial') {
        // 2-3 mid-rise shops & offices with awnings
        const comTints = ['#64748b', '#94a3b8', '#7c6f64', '#5c6b73', '#8c7a6b'];
        const layouts = [
          { ox: -18, oz: -16, w: 28, d: 24, h: 16 + rng() * 14 },
          { ox: 18, oz: -15, w: 24, d: 22, h: 14 + rng() * 18 },
          { ox: 0, oz: 18, w: 46, d: 22, h: 11 + rng() * 10 },
        ];
        for (const b of layouts) {
          const x = centerX + b.ox;
          const z = centerZ + b.oz;
          buildings.push({
            x,
            z,
            w: b.w,
            d: b.d,
            h: b.h,
            style: 'commercial',
            tint: comTints[Math.floor(rng() * comTints.length)],
            hasAwning: b.h < 22,
          });
          colliders.push({
            minX: x - b.w / 2,
            maxX: x + b.w / 2,
            minZ: z - b.d / 2,
            maxZ: z + b.d / 2,
            height: b.h,
            kind: 'building',
          });
        }
        trees.push({ x: minX + 5, z: centerZ, y: 0, scale: 0.85, tint: rng() });
        trees.push({ x: maxX - 5, z: centerZ, y: 0, scale: 0.9, tint: rng() });
      } else if (kind === 'residential') {
        const resTints = ['#d6c7b2', '#c8b8a6', '#b8c4cc', '#d4d0c5', '#c5b4a0'];
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const w = 20 + rng() * 6;
            const d = 18 + rng() * 6;
            const h = 9 + rng() * 10;
            const x = centerX + sx * 20;
            const z = centerZ + sz * 19;
            buildings.push({
              x,
              z,
              w,
              d,
              h,
              style: 'residential',
              tint: resTints[Math.floor(rng() * resTints.length)],
            });
            colliders.push({
              minX: x - w / 2,
              maxX: x + w / 2,
              minZ: z - d / 2,
              maxZ: z + d / 2,
              height: h,
              kind: 'building',
            });
          }
        }
        // Neighborhood trees
        trees.push({ x: centerX, z: centerZ, y: 0, scale: 1.05, tint: rng() });
        trees.push({ x: centerX - 18, z: centerZ, y: 0, scale: 0.9, tint: rng() });
        trees.push({ x: centerX + 18, z: centerZ, y: 0, scale: 0.95, tint: rng() });
      }
    }
  }

  // Countryside trees outside the outer highway ring (skip bay water & tunnel mouth)
  for (let i = 0; i < 240; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = 408 + rng() * 190;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    if (tz > 370 && Math.abs(tx) < 230) continue; // bay opening
    if (Math.abs(tz - TUNNEL_Z) < 26 && Math.abs(tx) < 120) continue; // tunnel road
    const ty = getGroundHeight(tx, tz);
    if (ty < -0.2) continue;
    trees.push({
      x: tx,
      z: tz,
      y: ty,
      scale: 0.9 + rng() * 1.15,
      tint: rng(),
    });
  }

  // Bridge guardrails so cars don't casually fall off the elevated span
  colliders.push(
    {
      minX: -BRIDGE_RAMP_OUTER,
      maxX: BRIDGE_RAMP_OUTER,
      minZ: BRIDGE_Z - ROAD_HALF_WIDTH - 2.4,
      maxZ: BRIDGE_Z - ROAD_HALF_WIDTH - 0.6,
      height: 18,
      kind: 'wall',
    },
    {
      minX: -BRIDGE_RAMP_OUTER,
      maxX: BRIDGE_RAMP_OUTER,
      minZ: BRIDGE_Z + ROAD_HALF_WIDTH + 0.6,
      maxZ: BRIDGE_Z + ROAD_HALF_WIDTH + 2.4,
      height: 18,
      kind: 'wall',
    }
  );

  // North Mountain Tunnel side walls
  colliders.push(
    {
      minX: -TUNNEL_HALF_LEN,
      maxX: TUNNEL_HALF_LEN,
      minZ: TUNNEL_Z - TUNNEL_HALF_WIDTH - 2,
      maxZ: TUNNEL_Z - ROAD_HALF_WIDTH - 0.5,
      height: 16,
      kind: 'wall',
    },
    {
      minX: -TUNNEL_HALF_LEN,
      maxX: TUNNEL_HALF_LEN,
      minZ: TUNNEL_Z + ROAD_HALF_WIDTH + 0.5,
      maxZ: TUNNEL_Z + TUNNEL_HALF_WIDTH + 2,
      height: 16,
      kind: 'wall',
    }
  );

  // Traffic lights at the 9 central city intersections
  const trafficLights: TrafficLightNode[] = [];
  const tlCoords = [-120, 0, 120, 240, -240];
  let idx = 0;
  for (const x of tlCoords) {
    for (const z of tlCoords) {
      if (Math.abs(x) === 240 && Math.abs(z) === 240) continue;
      trafficLights.push({
        id: `tl-${x}-${z}`,
        x,
        z,
        phaseOffset: (idx % 2) * 8,
        state: 'ns_green',
      });
      idx++;
    }
  }

  // Streetlights spaced along major roads
  const streetLightPositions: { x: number; z: number; rotY: number; y: number }[] = [];
  for (const rx of ROAD_COORDS) {
    for (let z = -320; z <= 320; z += 60) {
      if (ROAD_COORDS.some((rc) => Math.abs(z - rc) < 20)) continue;
      streetLightPositions.push({ x: rx + ROAD_HALF_WIDTH + 1.8, z, rotY: Math.PI, y: 0 });
      streetLightPositions.push({ x: rx - ROAD_HALF_WIDTH - 1.8, z, rotY: 0, y: 0 });
    }
  }
  for (const rz of ROAD_COORDS) {
    for (let x = -320; x <= 320; x += 60) {
      if (ROAD_COORDS.some((rc) => Math.abs(x - rc) < 20)) continue;
      if (rz === TUNNEL_Z && Math.abs(x) < TUNNEL_HALF_LEN + 10) continue;
      const y = rz === BRIDGE_Z ? bridgeDeckHeightAt(x) : 0;
      streetLightPositions.push({ x, z: rz + ROAD_HALF_WIDTH + 1.8, rotY: -Math.PI / 2, y });
      streetLightPositions.push({ x, z: rz - ROAD_HALF_WIDTH - 1.8, rotY: Math.PI / 2, y });
    }
  }

  cachedLayout = {
    blocks,
    buildings,
    colliders,
    parkingLots,
    trees,
    trafficLights,
    streetLightPositions,
  };
  return cachedLayout;
}
