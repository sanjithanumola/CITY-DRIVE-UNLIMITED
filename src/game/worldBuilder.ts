import * as THREE from 'three';
import {
  BRIDGE_DECK_HALF_SPAN,
  BRIDGE_DECK_HEIGHT,
  BRIDGE_RAMP_OUTER,
  BRIDGE_Z,
  bridgeDeckHeightAt,
  GARAGE_POS,
  GAS_STATIONS,
  getCityLayout,
  getGroundHeight,
  ROAD_COORDS,
  ROAD_HALF_WIDTH,
  ROAD_WIDTH,
  SIDEWALK_WIDTH,
  TUNNEL_CEILING_HEIGHT,
  TUNNEL_HALF_LEN,
  TUNNEL_HALF_WIDTH,
  TUNNEL_Z,
} from './cityLayout';
import type { ProceduralTextureLibrary } from './textures';

export interface TrafficLightVisual {
  id: string;
  nsRed: THREE.MeshBasicMaterial;
  nsYellow: THREE.MeshBasicMaterial;
  nsGreen: THREE.MeshBasicMaterial;
  ewRed: THREE.MeshBasicMaterial;
  ewYellow: THREE.MeshBasicMaterial;
  ewGreen: THREE.MeshBasicMaterial;
}

export interface WorldRefs {
  group: THREE.Group;
  asphaltMaterial: THREE.MeshStandardMaterial;
  windowEmissiveMaterials: THREE.MeshStandardMaterial[];
  streetLampBulbMat: THREE.MeshStandardMaterial;
  streetLampHaloMat: THREE.MeshBasicMaterial;
  streetLampHalos: THREE.Mesh[];
  trafficLightVisuals: Map<string, TrafficLightVisual>;
  garageRingMat: THREE.MeshBasicMaterial;
  waterMesh: THREE.Mesh;
  tunnelLightMat: THREE.MeshBasicMaterial;
}

function createSignCanvasTexture(text: string, subText: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = fg;
  ctx.font = 'bold 48px Oxanium, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 52);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 22px Plus Jakarta Sans, sans-serif';
  ctx.fillText(subText, 256, 94);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildCityWorld(textures: ProceduralTextureLibrary): WorldRefs {
  const group = new THREE.Group();
  const layout = getCityLayout();
  const windowEmissiveMaterials: THREE.MeshStandardMaterial[] = [];

  // Shared road material (dynamically adjusted for rain wetness!)
  const asphaltMaterial = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.78,
    metalness: 0.08,
  });
  const intersectionMat = new THREE.MeshStandardMaterial({
    color: '#252a32',
    roughness: 0.82,
    metalness: 0.05,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    roughness: 0.88,
    metalness: 0.02,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#8892a0',
    roughness: 0.85,
    metalness: 0.08,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    metalness: 0.82,
    roughness: 0.3,
  });

  // 1. Continuous Countryside Terrain extending far past horizon fog
  const terrainGeo = new THREE.PlaneGeometry(1560, 1560, 96, 96);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    // Keep terrain just below flat roads so zero Z-fighting
    let y = getGroundHeight(x, z);
    if (Math.abs(x) <= 390 && Math.abs(z) <= 390 && !(Math.abs(x) < 104 && z > 320)) {
      y = -0.14;
    } else if (Math.abs(x) < 104 && z > 320) {
      y = -3.4;
    }
    // Keep north tunnel road opening low, hills rise strictly over tunnel ceiling
    if (Math.abs(z - TUNNEL_Z) < 22 && Math.abs(x) < TUNNEL_HALF_LEN + 20) {
      y = -0.14;
    }
    posAttr.setY(i, y);
  }
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // 2. Coastal Bay Water beneath the Bay Bridge
  const waterGeo = new THREE.PlaneGeometry(680, 420);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#164e63',
    roughness: 0.14,
    metalness: 0.18,
    clearcoat: 0.8,
    clearcoatRoughness: 0.12,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(0, -1.25, 532);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Bay channel inlet extending north to z = 324
  const inletGeo = new THREE.PlaneGeometry(216, 120);
  inletGeo.rotateX(-Math.PI / 2);
  const inletMesh = new THREE.Mesh(inletGeo, waterMat);
  inletMesh.position.set(0, -1.24, 376);
  group.add(inletMesh);

  // Concrete seawall embankments lining the bay under the bridge
  for (const sx of [-106, 106]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 3.8, 120), concreteMat);
    wall.position.set(sx, -0.4, 376);
    wall.receiveShadow = true;
    group.add(wall);
  }

  // 3. Connected Road Grid Segments (skip bridge ramp area which gets elevated deck!)
  const gridSpan = 720;
  for (let i = 0; i < ROAD_COORDS.length; i++) {
    const r = ROAD_COORDS[i];
    // North-South roads (along Z)
    for (let j = 0; j < ROAD_COORDS.length - 1; j++) {
      const z0 = ROAD_COORDS[j] + ROAD_HALF_WIDTH;
      const z1 = ROAD_COORDS[j + 1] - ROAD_HALF_WIDTH;
      const segLen = z1 - z0;
      const segGeo = new THREE.PlaneGeometry(ROAD_WIDTH, segLen);
      segGeo.rotateX(-Math.PI / 2);
      const uv = segGeo.attributes.uv;
      for (let k = 0; k < uv.count; k++) {
        uv.setY(k, uv.getY(k) * (segLen / 24));
      }
      const seg = new THREE.Mesh(segGeo, asphaltMaterial);
      seg.position.set(r, 0.01, (z0 + z1) / 2);
      seg.receiveShadow = true;
      group.add(seg);
    }

    // East-West roads (along X)
    for (let j = 0; j < ROAD_COORDS.length - 1; j++) {
      const x0 = ROAD_COORDS[j] + ROAD_HALF_WIDTH;
      const x1 = ROAD_COORDS[j + 1] - ROAD_HALF_WIDTH;
      const midX = (x0 + x1) / 2;
      // Leave space for the elevated bridge on z = 360 between x = -160 and +160
      if (r === BRIDGE_Z && Math.abs(midX) < BRIDGE_RAMP_OUTER) {
        continue;
      }
      const segLen = x1 - x0;
      const segGeo = new THREE.PlaneGeometry(ROAD_WIDTH, segLen);
      segGeo.rotateX(-Math.PI / 2);
      segGeo.rotateY(Math.PI / 2);
      const uv = segGeo.attributes.uv;
      for (let k = 0; k < uv.count; k++) {
        uv.setY(k, uv.getY(k) * (segLen / 24));
      }
      const seg = new THREE.Mesh(segGeo, asphaltMaterial);
      seg.position.set(midX, 0.01, r);
      seg.receiveShadow = true;
      group.add(seg);
    }
  }

  // Intersections with painted crosswalk stripes
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
  for (const rx of ROAD_COORDS) {
    for (const rz of ROAD_COORDS) {
      if (rz === BRIDGE_Z && rx === 0) continue; // elevated bridge passes over bay, no ground intersection at x=0,z=360
      const box = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, ROAD_WIDTH), intersectionMat);
      box.rotation.x = -Math.PI / 2;
      box.position.set(rx, 0.015, rz);
      box.receiveShadow = true;
      group.add(box);

      // Crosswalk bars on outer city intersections
      if (Math.abs(rx) < 360 && Math.abs(rz) < 360) {
        for (let s = -7; s <= 7; s += 3.5) {
          const barN = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.2), stripeMat);
          barN.rotation.x = -Math.PI / 2;
          barN.position.set(rx + s, 0.025, rz - ROAD_HALF_WIDTH + 1.8);
          group.add(barN);
          const barS = barN.clone();
          barS.position.set(rx + s, 0.025, rz + ROAD_HALF_WIDTH - 1.8);
          group.add(barS);
          const barW = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.4), stripeMat);
          barW.rotation.x = -Math.PI / 2;
          barW.position.set(rx - ROAD_HALF_WIDTH + 1.8, 0.025, rz + s);
          group.add(barW);
          const barE = barW.clone();
          barE.position.set(rx + ROAD_HALF_WIDTH - 1.8, 0.025, rz + s);
          group.add(barE);
        }
      }
    }
  }

  // 4. Elevated Bay Bridge (curved smooth ramp + steel arch spans + piers)
  const bridgeSegments = 36;
  const spanMin = -BRIDGE_RAMP_OUTER;
  const spanMax = BRIDGE_RAMP_OUTER;
  const stepX = (spanMax - spanMin) / bridgeSegments;
  for (let i = 0; i < bridgeSegments; i++) {
    const x0 = spanMin + i * stepX;
    const x1 = x0 + stepX;
    const y0 = bridgeDeckHeightAt(x0);
    const y1 = bridgeDeckHeightAt(x1);
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) + 0.12;
    const slope = Math.atan2(dy, dx);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 1.1, ROAD_WIDTH + 2.4), concreteMat);
    deck.position.set(mx, my - 0.55, BRIDGE_Z);
    deck.rotation.z = slope;
    deck.receiveShadow = true;
    deck.castShadow = true;
    group.add(deck);

    const roadCap = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, len), asphaltMaterial);
    roadCap.rotation.x = -Math.PI / 2;
    roadCap.rotation.z = Math.PI / 2;
    roadCap.position.set(mx, my + 0.03, BRIDGE_Z);
    // Align pitch with deck slope
    const wrap = new THREE.Group();
    wrap.position.set(mx, my + 0.03, BRIDGE_Z);
    wrap.rotation.z = slope;
    roadCap.position.set(0, 0, 0);
    wrap.add(roadCap);
    group.add(wrap);

    // Side guardrails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 1.15, 0.75), steelMat);
      rail.position.set(mx, my + 0.55, BRIDGE_Z + side * (ROAD_HALF_WIDTH + 0.95));
      rail.rotation.z = slope;
      rail.castShadow = true;
      group.add(rail);
    }
  }

  // Twin steel suspension arches over the bay
  for (const side of [-1, 1]) {
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-BRIDGE_DECK_HALF_SPAN, BRIDGE_DECK_HEIGHT - 0.5, BRIDGE_Z + side * (ROAD_HALF_WIDTH + 1.1)),
      new THREE.Vector3(-48, BRIDGE_DECK_HEIGHT + 22, BRIDGE_Z + side * (ROAD_HALF_WIDTH + 1.1)),
      new THREE.Vector3(0, BRIDGE_DECK_HEIGHT + 30, BRIDGE_Z + side * (ROAD_HALF_WIDTH + 1.1)),
      new THREE.Vector3(48, BRIDGE_DECK_HEIGHT + 22, BRIDGE_Z + side * (ROAD_HALF_WIDTH + 1.1)),
      new THREE.Vector3(BRIDGE_DECK_HALF_SPAN, BRIDGE_DECK_HEIGHT - 0.5, BRIDGE_Z + side * (ROAD_HALF_WIDTH + 1.1)),
    ]);
    const archMesh = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 32, 0.95, 8, false), steelMat);
    archMesh.castShadow = true;
    group.add(archMesh);

    // Vertical suspender cables
    for (let cx = -72; cx <= 72; cx += 18) {
      const t = (cx + BRIDGE_DECK_HALF_SPAN) / (BRIDGE_DECK_HALF_SPAN * 2);
      const archPt = archCurve.getPoint(t);
      const cableH = archPt.y - BRIDGE_DECK_HEIGHT;
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, cableH, 6), steelMat);
      cable.position.set(cx, BRIDGE_DECK_HEIGHT + cableH / 2, BRIDGE_Z + side * (ROAD_HALF_WIDTH + 1.1));
      group.add(cable);
    }
  }

  // Support piers down into the bay water
  for (const px of [-92, -46, 46, 92]) {
    const py = bridgeDeckHeightAt(px);
    for (const side of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(4.2, py + 4, 3.6), concreteMat);
      pier.position.set(px, (py - 4) / 2, BRIDGE_Z + side * (ROAD_HALF_WIDTH - 2));
      pier.castShadow = true;
      group.add(pier);
    }
  }

  // 5. North Mountain Tunnel (dramatic mountain ridge arching over flat road!)
  const tunnelLightMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
  const tunnelWallMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.9 });
  const rockMat = new THREE.MeshStandardMaterial({ color: '#475544', roughness: 0.96 });
  // Side walls
  for (const side of [-1, 1]) {
    const tw = new THREE.Mesh(
      new THREE.BoxGeometry(TUNNEL_HALF_LEN * 2, TUNNEL_CEILING_HEIGHT, 2.2),
      tunnelWallMat
    );
    tw.position.set(0, TUNNEL_CEILING_HEIGHT / 2, TUNNEL_Z + side * (TUNNEL_HALF_WIDTH - 0.5));
    tw.receiveShadow = true;
    group.add(tw);
  }
  // Tunnel ceiling slab
  const ceil = new THREE.Mesh(
    new THREE.BoxGeometry(TUNNEL_HALF_LEN * 2, 2.4, TUNNEL_HALF_WIDTH * 2 + 2),
    tunnelWallMat
  );
  ceil.position.set(0, TUNNEL_CEILING_HEIGHT + 1.2, TUNNEL_Z);
  group.add(ceil);

  // Portals (concrete arches framing entrance/exit)
  for (const side of [-1, 1]) {
    const portal = new THREE.Mesh(new THREE.BoxGeometry(3.2, TUNNEL_CEILING_HEIGHT + 4.5, 4), concreteMat);
    portal.position.set(side * (TUNNEL_HALF_LEN + 0.5), (TUNNEL_CEILING_HEIGHT + 4.5) / 2, TUNNEL_Z - TUNNEL_HALF_WIDTH);
    group.add(portal);
    const portal2 = portal.clone();
    portal2.position.z = TUNNEL_Z + TUNNEL_HALF_WIDTH;
    group.add(portal2);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.6, TUNNEL_HALF_WIDTH * 2 + 4), concreteMat);
    lintel.position.set(side * (TUNNEL_HALF_LEN + 0.5), TUNNEL_CEILING_HEIGHT + 1.8, TUNNEL_Z);
    group.add(lintel);
  }

  // Interior ceiling lights inside the tunnel
  for (let lx = -TUNNEL_HALF_LEN + 10; lx <= TUNNEL_HALF_LEN - 10; lx += 16) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.25, 2.8), tunnelLightMat);
    strip.position.set(lx, TUNNEL_CEILING_HEIGHT - 0.15, TUNNEL_Z);
    group.add(strip);
  }

  // Mountain ridge sculpted cleanly OVER the tunnel roof (leaving the tunnel hollow!)
  for (const [ox, oz, r, sy] of [
    [0, TUNNEL_Z, 52, 0.52],
    [-42, TUNNEL_Z - 6, 40, 0.48],
    [42, TUNNEL_Z + 4, 42, 0.46],
    [-20, TUNNEL_Z - 32, 34, 0.65],
    [24, TUNNEL_Z - 34, 38, 0.6],
  ]) {
    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), rockMat);
    mound.scale.set(1.2, sy, 0.85);
    mound.position.set(ox, TUNNEL_CEILING_HEIGHT + r * sy * 0.55 + 2.5, oz);
    mound.receiveShadow = true;
    group.add(mound);
  }

  // 6. City Blocks: Sidewalks, Parks, Parking Lots & Buildings
  const facadeMaterials: Record<string, THREE.MeshStandardMaterial> = {};
  for (const [style, set] of Object.entries(textures.facades)) {
    const m = new THREE.MeshStandardMaterial({
      map: set.map,
      roughnessMap: set.roughnessMap,
      emissiveMap: set.emissiveMap,
      emissive: new THREE.Color('#ffd49e'),
      emissiveIntensity: 0.1,
      roughness: 0.65,
      metalness: style === 'skyscraper' || style === 'tower' ? 0.45 : 0.1,
    });
    facadeMaterials[style] = m;
    windowEmissiveMaterials.push(m);
  }

  const roofMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });
  const awningColors = ['#b91c1c', '#1d4ed8', '#047857', '#d97706'];
  const parkingLineMat = new THREE.MeshBasicMaterial({ color: '#cbd5e1' });

  for (const block of layout.blocks) {
    if (block.kind === 'bay') continue;
    const sw = block.maxX - block.minX + SIDEWALK_WIDTH * 2;
    const sd = block.maxZ - block.minZ + SIDEWALK_WIDTH * 2;
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(sw, 0.24, sd),
      block.kind === 'park' ? terrainMat : sidewalkMat
    );
    pad.position.set(block.centerX, 0.08, block.centerZ);
    pad.receiveShadow = true;
    group.add(pad);

    // Park border sidewalks + fountain plaza & pond
    if (block.kind === 'park') {
      const plaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 16.5, 0.18, 24), sidewalkMat);
      plaza.position.set(block.centerX, 0.16, block.centerZ);
      plaza.receiveShadow = true;
      group.add(plaza);

      const pond = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 0.24, 24), waterMat);
      pond.position.set(block.centerX, 0.19, block.centerZ);
      group.add(pond);

      const fountain = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 3.2, 12), concreteMat);
      fountain.position.set(block.centerX, 1.6, block.centerZ);
      fountain.castShadow = true;
      group.add(fountain);
    }
  }

  // Parking lots with painted stalls
  for (const lot of layout.parkingLots) {
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(lot.w, lot.d),
      intersectionMat
    );
    surface.rotation.x = -Math.PI / 2;
    surface.position.set(lot.x, 0.21, lot.z);
    surface.receiveShadow = true;
    group.add(surface);

    const cols = Math.floor(lot.w / 6);
    for (let c = 0; c <= cols; c++) {
      const lx = lot.x - lot.w / 2 + c * (lot.w / cols);
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.18, lot.d * 0.36), parkingLineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(lx, 0.225, lot.z - lot.d * 0.28);
      group.add(line);
      const line2 = line.clone();
      line2.position.z = lot.z + lot.d * 0.28;
      group.add(line2);
    }
  }

  // Buildings with multi-part silhouettes (base, facade body, roof parapet, crowns, awnings)
  for (const b of layout.buildings) {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0.2, b.z);

    if (b.style === 'garage_main') {
      const shell = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.55, metalness: 0.35 })
      );
      shell.position.y = b.h / 2;
      shell.castShadow = true;
      shell.receiveShadow = true;
      bGroup.add(shell);

      // Glowing open bay door
      const bayDoor = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 6.2),
        new THREE.MeshBasicMaterial({ color: '#f59e0b' })
      );
      bayDoor.position.set(0, 3.1, b.d / 2 + 0.08);
      bGroup.add(bayDoor);

      const signTex = createSignCanvasTexture('VELOCITY GARAGE', 'BUY · TUNE · CUSTOMIZE', '#0f172a', '#f59e0b');
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(20, 4.4),
        new THREE.MeshBasicMaterial({ map: signTex })
      );
      sign.position.set(0, 8.6, b.d / 2 + 0.14);
      bGroup.add(sign);
      group.add(bGroup);
      continue;
    }

    const baseMat = facadeMaterials[b.style] ?? facadeMaterials.commercial;
    const tinted = baseMat.clone();
    tinted.color = new THREE.Color(b.tint);
    windowEmissiveMaterials.push(tinted);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(b.w, b.h, b.d),
      [tinted, tinted, roofMat, roofMat, tinted, tinted]
    );
    body.position.y = b.h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    // Rooftop setback crown or HVAC penthouse for skyline realism
    if (b.hasCrown && b.h > 36) {
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.68, 7.5, b.d * 0.68),
        steelMat
      );
      crown.position.y = b.h + 3.75;
      crown.castShadow = true;
      bGroup.add(crown);

      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.55, 14, 8),
        steelMat
      );
      spire.position.y = b.h + 14;
      bGroup.add(spire);
    } else {
      const hvac = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.3, 1.8, b.d * 0.3),
        concreteMat
      );
      hvac.position.set(b.w * 0.12, b.h + 0.9, -b.d * 0.12);
      bGroup.add(hvac);
    }

    // Shopfront awning on commercial mid-rises
    if (b.hasAwning) {
      const awColor = awningColors[Math.abs(Math.floor(b.x + b.z)) % awningColors.length];
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.86, 0.45, 2.2),
        new THREE.MeshStandardMaterial({ color: awColor, roughness: 0.72 })
      );
      awning.position.set(0, 3.8, b.d / 2 + 1.0);
      awning.rotation.x = 0.25;
      bGroup.add(awning);
    }

    group.add(bGroup);
  }

  // Interactive Garage entry ground ring
  const garageRingMat = new THREE.MeshBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const garageRing = new THREE.Mesh(new THREE.RingGeometry(5.6, 6.6, 36), garageRingMat);
  garageRing.rotation.x = -Math.PI / 2;
  garageRing.position.set(GARAGE_POS.x, 0.24, GARAGE_POS.z);
  group.add(garageRing);

  // 7. Gas Stations (3 clearly marked illuminated stations)
  const fuelSignTex = createSignCanvasTexture('FUEL STATION', 'DRIVE IN & REFUEL', '#064e3b', '#34d399');
  for (const gs of GAS_STATIONS) {
    const g = new THREE.Group();
    g.position.set(gs.x, 0.2, gs.z);
    g.rotation.y = gs.rotation;

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(18, 1.1, 12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, metalness: 0.2 })
    );
    canopy.position.y = 5.4;
    canopy.castShadow = true;
    g.add(canopy);

    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(18.2, 0.7, 12.2),
      new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#059669', emissiveIntensity: 0.65 })
    );
    fascia.position.y = 5.75;
    g.add(fascia);

    for (const [px, pz] of [
      [-6.5, -4],
      [6.5, -4],
      [-6.5, 4],
      [6.5, 4],
    ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.4, 0.6), concreteMat);
      col.position.set(px, 2.7, pz);
      col.castShadow = true;
      g.add(col);
    }

    // Pump islands
    for (const ix of [-3.5, 3.5]) {
      const pump = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 2.1, 0.65),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45 })
      );
      pump.position.set(ix, 1.05, 0);
      g.add(pump);
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.35, 0.7),
        new THREE.MeshBasicMaterial({ color: '#10b981' })
      );
      top.position.set(ix, 2.1, 0);
      g.add(top);
    }

    // Sign billboard
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(8.5, 2.1),
      new THREE.MeshBasicMaterial({ map: fuelSignTex, side: THREE.DoubleSide })
    );
    signBoard.position.set(0, 7.1, 5.9);
    g.add(signBoard);

    // Refuel pad ring on ground
    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(6.8, 7.6, 36),
      new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.y = 0.04;
    g.add(padRing);

    group.add(g);
  }

  // 8. Instanced Multi-Part Trees (trunks + layered conical/faceted canopies with tint variation!)
  const treeCount = layout.trees.length;
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 3.8, 7);
  trunkGeo.translate(0, 1.9, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);

  const canopyGeo = new THREE.IcosahedronGeometry(2.6, 1);
  canopyGeo.translate(0, 5.2, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84 });
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);

  const canopyGeo2 = new THREE.IcosahedronGeometry(1.9, 1);
  canopyGeo2.translate(0.4, 7.1, -0.2);
  const canopiesTop = new THREE.InstancedMesh(canopyGeo2, canopyMat, treeCount);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < treeCount; i++) {
    const t = layout.trees[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.tint * Math.PI * 2, 0);
    dummy.scale.set(t.scale, t.scale * (0.9 + t.tint * 0.25), t.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    canopies.setMatrixAt(i, dummy.matrix);
    canopiesTop.setMatrixAt(i, dummy.matrix);

    color.setHSL(0.28 + (t.tint - 0.5) * 0.08, 0.36 + t.tint * 0.12, 0.26 + t.tint * 0.12);
    canopies.setColorAt(i, color);
    color.offsetHSL(0.01, 0.02, 0.06);
    canopiesTop.setColorAt(i, color);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  canopiesTop.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  if (canopiesTop.instanceColor) canopiesTop.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  canopiesTop.computeBoundingSphere();
  trunks.castShadow = true;
  canopies.castShadow = true;
  group.add(trunks, canopies, canopiesTop);

  // 9. Instanced Streetlights + Emissive Bulbs & Night Halos
  const slCount = layout.streetLightPositions.length;
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.2, 8.2, 6);
  poleGeo.translate(0, 4.1, 0);
  const armGeo = new THREE.BoxGeometry(2.6, 0.18, 0.2);
  armGeo.translate(1.2, 8.1, 0);
  const bulbGeo = new THREE.BoxGeometry(0.95, 0.22, 0.45);
  bulbGeo.translate(2.2, 7.95, 0);

  const poles = new THREE.InstancedMesh(poleGeo, steelMat, slCount);
  const arms = new THREE.InstancedMesh(armGeo, steelMat, slCount);
  const streetLampBulbMat = new THREE.MeshStandardMaterial({
    color: '#fff7ed',
    emissive: '#fbbf24',
    emissiveIntensity: 0.2,
  });
  const bulbs = new THREE.InstancedMesh(bulbGeo, streetLampBulbMat, slCount);

  const streetLampHaloMat = new THREE.MeshBasicMaterial({
    color: '#fde68a',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const haloGeo = new THREE.PlaneGeometry(5.5, 5.5);
  const streetLampHalos: THREE.Mesh[] = [];

  for (let i = 0; i < slCount; i++) {
    const sl = layout.streetLightPositions[i];
    dummy.position.set(sl.x, sl.y, sl.z);
    dummy.rotation.set(0, sl.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    arms.setMatrixAt(i, dummy.matrix);
    bulbs.setMatrixAt(i, dummy.matrix);

    if (i % 2 === 0) {
      const halo = new THREE.Mesh(haloGeo, streetLampHaloMat);
      halo.rotation.x = -Math.PI / 2;
      const hx = sl.x + Math.cos(sl.rotY) * 2.2;
      const hz = sl.z - Math.sin(sl.rotY) * 2.2;
      halo.position.set(hx, sl.y + 0.08, hz);
      halo.visible = false;
      streetLampHalos.push(halo);
      group.add(halo);
    }
  }
  poles.instanceMatrix.needsUpdate = true;
  arms.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  poles.computeBoundingSphere();
  arms.computeBoundingSphere();
  bulbs.computeBoundingSphere();
  group.add(poles, arms, bulbs);

  // 10. Working Traffic Lights at Major Intersections
  const trafficLightVisuals = new Map<string, TrafficLightVisual>();
  for (const tl of layout.trafficLights) {
    const nsRed = new THREE.MeshBasicMaterial({ color: '#450a0a' });
    const nsYellow = new THREE.MeshBasicMaterial({ color: '#422006' });
    const nsGreen = new THREE.MeshBasicMaterial({ color: '#22c55e' });
    const ewRed = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const ewYellow = new THREE.MeshBasicMaterial({ color: '#422006' });
    const ewGreen = new THREE.MeshBasicMaterial({ color: '#052e16' });

    const poleOffset = ROAD_HALF_WIDTH + 1.4;
    const poleCoords = [
      { x: tl.x - poleOffset, z: tl.z - poleOffset, dir: 'ns' as const },
      { x: tl.x + poleOffset, z: tl.z + poleOffset, dir: 'ns' as const },
      { x: tl.x + poleOffset, z: tl.z - poleOffset, dir: 'ew' as const },
      { x: tl.x - poleOffset, z: tl.z + poleOffset, dir: 'ew' as const },
    ];
    for (const pc of poleCoords) {
      const pGroup = new THREE.Group();
      pGroup.position.set(pc.x, 0, pc.z);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 6.4, 6), steelMat);
      p.position.y = 3.2;
      pGroup.add(p);

      const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.8, 0.6), new THREE.MeshStandardMaterial({ color: '#111827' }));
      box.position.y = 6.2;
      pGroup.add(box);

      const mR = pc.dir === 'ns' ? nsRed : ewRed;
      const mY = pc.dir === 'ns' ? nsYellow : ewYellow;
      const mG = pc.dir === 'ns' ? nsGreen : ewGreen;

      for (const side of [-0.32, 0.32]) {
        const rLens = new THREE.Mesh(new THREE.CircleGeometry(0.2, 10), mR);
        rLens.position.set(pc.dir === 'ew' ? side : 0, 6.72, pc.dir === 'ns' ? side : 0);
        rLens.rotation.y = pc.dir === 'ew' ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : side > 0 ? 0 : Math.PI;
        pGroup.add(rLens);

        const yLens = new THREE.Mesh(new THREE.CircleGeometry(0.2, 10), mY);
        yLens.position.set(pc.dir === 'ew' ? side : 0, 6.2, pc.dir === 'ns' ? side : 0);
        yLens.rotation.y = rLens.rotation.y;
        pGroup.add(yLens);

        const gLens = new THREE.Mesh(new THREE.CircleGeometry(0.2, 10), mG);
        gLens.position.set(pc.dir === 'ew' ? side : 0, 5.68, pc.dir === 'ns' ? side : 0);
        gLens.rotation.y = rLens.rotation.y;
        pGroup.add(gLens);
      }

      group.add(pGroup);
    }

    trafficLightVisuals.set(tl.id, {
      id: tl.id,
      nsRed,
      nsYellow,
      nsGreen,
      ewRed,
      ewYellow,
      ewGreen,
    });
  }

  return {
    group,
    asphaltMaterial,
    windowEmissiveMaterials,
    streetLampBulbMat,
    streetLampHaloMat,
    streetLampHalos,
    trafficLightVisuals,
    garageRingMat,
    waterMesh,
    tunnelLightMat,
  };
}

/**
 * Builds the sleek automotive 3D Garage Showroom scene for vehicle preview, purchasing, and customization.
 */
export function buildGarageShowroom(textures: ProceduralTextureLibrary): {
  sceneGroup: THREE.Group;
  turntable: THREE.Group;
} {
  const sceneGroup = new THREE.Group();

  // Polished concrete showroom floor
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(24, 48),
    new THREE.MeshStandardMaterial({
      map: textures.garageFloor,
      roughness: 0.24,
      metalness: 0.22,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  sceneGroup.add(floor);

  // Curved matte obsidian enclosure walls
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#11161f',
    roughness: 0.72,
    metalness: 0.12,
    side: THREE.BackSide,
  });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(23.5, 23.5, 11, 48, 1, true), wallMat);
  wall.position.y = 5.5;
  sceneGroup.add(wall);

  // Subtle architectural ribs around perimeter
  const ribMat = new THREE.MeshStandardMaterial({ color: '#1e2633', roughness: 0.5, metalness: 0.4 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.45, 11, 0.8), ribMat);
    rib.position.set(Math.cos(a) * 22.8, 5.5, Math.sin(a) * 22.8);
    rib.rotation.y = -a + Math.PI / 2;
    sceneGroup.add(rib);
  }

  // Overhead softbox LED ceiling rings
  const ledMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.12, 8, 64), ledMat);
  outerRing.rotation.x = Math.PI / 2;
  outerRing.position.y = 7.4;
  sceneGroup.add(outerRing);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.08, 8, 48), ledMat);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 7.4;
  sceneGroup.add(innerRing);

  // Rotating turntable platform
  const turntable = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(3.8, 4.1, 0.14, 48),
    new THREE.MeshStandardMaterial({
      color: '#1b222c',
      roughness: 0.22,
      metalness: 0.55,
    })
  );
  disc.position.y = 0.07;
  disc.receiveShadow = true;
  turntable.add(disc);

  const rimGlow = new THREE.Mesh(
    new THREE.TorusGeometry(3.82, 0.04, 8, 64),
    new THREE.MeshBasicMaterial({ color: '#f59e0b' })
  );
  rimGlow.rotation.x = Math.PI / 2;
  rimGlow.position.y = 0.14;
  turntable.add(rimGlow);

  sceneGroup.add(turntable);

  // Dedicated showroom lights
  const key = new THREE.DirectionalLight(0xfff4e0, 2.2);
  key.position.set(8, 12, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 35;
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 8;
  key.shadow.camera.bottom = -8;
  sceneGroup.add(key);

  const rim = new THREE.DirectionalLight(0x8ec5fc, 1.3);
  rim.position.set(-9, 6, -8);
  sceneGroup.add(rim);

  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
  sceneGroup.add(hemi);

  return { sceneGroup, turntable };
}
