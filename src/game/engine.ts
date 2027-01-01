import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AudioEngine } from './audio';
import { buildPlayerCar, buildTrafficVehicle, type PlayerCarRig } from './carBuilder';
import {
  BRIDGE_DECK_HEIGHT,
  BRIDGE_RAMP_OUTER,
  BRIDGE_Z,
  bridgeDeckHeightAt,
  GARAGE_POS,
  GAS_STATIONS,
  getCityLayout,
  getDistrictName,
  getGroundHeight,
  isInBayWater,
  isOnRoad,
  LANE_OFFSET,
  ROAD_COORDS,
  ROAD_HALF_WIDTH,
  SIDEWALK_WIDTH,
  TUNNEL_HALF_LEN,
  TUNNEL_Z,
  WORLD_BOUND,
} from './cityLayout';
import { getCarSpec, MISSIONS } from './data';
import { createProceduralTextures, type ProceduralTextureLibrary } from './textures';
import type {
  ActiveMissionState,
  CameraMode,
  CarCustomization,
  CarSpec,
  ControlInput,
  GameScreen,
  GameSettings,
  HudSnapshot,
  MissionDefinition,
  MissionResult,
  SaveState,
  WeatherType,
} from './types';
import { buildCityWorld, buildGarageShowroom, type WorldRefs } from './worldBuilder';

const _vec3 = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _lookAtPos = new THREE.Vector3();
const _skyDay = new THREE.Color('#6fb1e8');
const _skySunset = new THREE.Color('#e2844c');
const _skyNight = new THREE.Color('#0c1426');
const _skyCloudy = new THREE.Color('#6b7785');
const _skyFog = new THREE.Color('#8e9ca8');
const _skyRain = new THREE.Color('#3c4856');
const _curSky = new THREE.Color('#6fb1e8');
const _sunWarm = new THREE.Color('#fff2d4');
const _sunSunset = new THREE.Color('#ff9d5c');
const _moonCool = new THREE.Color('#9ec5ff');
const _curSun = new THREE.Color('#fff2d4');
const _hemiSkyDay = new THREE.Color('#9bd0ff');
const _hemiGroundDay = new THREE.Color('#3b4a36');
const _hemiSkyNight = new THREE.Color('#1f3154');
const _hemiGroundNight = new THREE.Color('#14171f');

interface TrafficCar {
  group: THREE.Group;
  headlights: THREE.MeshStandardMaterial;
  brakeLights: THREE.MeshStandardMaterial;
  x: number;
  z: number;
  y: number;
  heading: number;
  axis: 'ns' | 'ew';
  dir: 1 | -1; // +1 = increasing coord, -1 = decreasing coord
  roadCoord: number; // fixed road coordinate along perpendicular axis
  speed: number;
  baseSpeed: number;
  turnCooldown: number;
}

interface Pedestrian {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  x: number;
  z: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  minCoord: number;
  maxCoord: number;
  speed: number;
  phase: number;
}

interface RivalRacer {
  group: THREE.Group;
  headlights: THREE.MeshStandardMaterial;
  brakeLights: THREE.MeshStandardMaterial;
  x: number;
  z: number;
  y: number;
  heading: number;
  speed: number;
  baseMaxSpeed: number;
  cpIndex: number;
  finished: boolean;
  finishTime: number;
  laneOffset: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionComplete: (result: MissionResult) => void;
  onInteract: (kind: 'garage' | 'gas' | 'mission', id?: string) => void;
  onSaveChange: (save: SaveState) => void;
  onWebglError: (message: string) => void;
  onCashBonus?: (amount: number, label: string) => void;
}

const GEAR_RATIOS = [0, 0.2, 0.36, 0.54, 0.72, 0.88, 1.0];

export class CityDriveEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private worldScene!: THREE.Scene;
  private garageScene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTextureLibrary;
  private world!: WorldRefs;
  private audio = new AudioEngine();
  private isSoftwareGl = false;

  // Lighting
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private stars!: THREE.Points;
  private rainPoints!: THREE.Points;

  // Garage scene
  private garageTurntable!: THREE.Group;
  private garageCarRig: PlayerCarRig | null = null;
  private garageCarId = '';
  private garageOrbitYaw = 0.72;
  private garageOrbitPitch = 0.22;
  private garageDragging = false;
  private garageLastPointer = { x: 0, y: 0 };

  // World player car
  private playerCarRig!: PlayerCarRig;
  private carSpec: CarSpec;
  private saveState: SaveState;
  private screen: GameScreen = 'menu';

  // Physics state
  private px = 0;
  private pz = 165;
  private py = 0;
  private heading = 0; // 0 = North (-Z)
  private vx = 0;
  private vz = 0;
  private yawRate = 0;
  private steerAngle = 0;
  private wheelSpin = 0;
  private pitch = 0;
  private roll = 0;
  private suspBounce = 0;
  private gear = 1; // -1 = R, 1..6
  private rpm = 0.18;
  private nitro = 100;
  private isNitroActive = false;
  private isDrifting = false;
  private isBraking = false;
  private manualHeadlights = false;
  private currentRefuelActive = false;

  // Camera state
  private cameraMode: CameraMode = 'chase';
  private orbitYaw = 0.45;
  private orbitPitch = 0.28;
  private freeOrbitDragging = false;
  private menuOrbitAngle = 0.3;
  private camInitialized = false;

  // Controls
  private keys = new Set<string>();
  private touchInput: ControlInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };

  // AI & Living world
  private traffic: TrafficCar[] = [];
  private pedestrians: Pedestrian[] = [];
  private layout = getCityLayout();
  private lightCycleTime = 0;

  // Missions & Navigation
  private activeMissionDef: MissionDefinition | null = null;
  private missionCpIndex = 0;
  private missionElapsed = 0;
  private rivals: RivalRacer[] = [];
  private checkpointRingMesh!: THREE.Group;
  private nextCheckpointMarker!: THREE.Mesh;
  private missionStartMarkers: { id: string; group: THREE.Group }[] = [];
  private waypoint: { x: number; z: number; label: string } | null = null;

  // Loop & timing
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private simTime = 0;
  private hudTimer = 0;
  private saveTimer = 0;
  private distAccumM = 0;
  private roadRewardDistM = 0;
  private driftDurationSec = 0;
  private driftGraceSec = 0;
  private shiftCooldown = 0;
  private collisionSoundCooldown = 0;

  // Bound event listeners
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(container: HTMLElement, initialSave: SaveState, callbacks: EngineCallbacks) {
    this.container = container;
    this.saveState = structuredClone(initialSave);
    this.callbacks = callbacks;
    this.carSpec = getCarSpec(this.saveState.activeCarId);

    this.onResizeBound = this.handleResize.bind(this);
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onContextLostBound = this.handleContextLost.bind(this);
    this.onContextRestoredBound = this.handleContextRestored.bind(this);

    try {
      this.init();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to initialize 3D WebGL renderer.';
      this.callbacks.onWebglError(msg);
    }
  }

  private detectSoftwareGl(): boolean {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private init() {
    this.isSoftwareGl = this.detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Camera
    this.camera = new THREE.PerspectiveCamera(
      62,
      (this.container.clientWidth || window.innerWidth) / (this.container.clientHeight || window.innerHeight),
      0.2,
      1100
    );

    // Procedural Textures
    this.textures = createProceduralTextures(this.renderer);

    // Zero-dependency Studio Environment Reflection Map for crisp paint & chrome
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // World Scene
    this.worldScene = new THREE.Scene();
    this.worldScene.background = new THREE.Color('#6fb1e8');
    this.worldScene.fog = new THREE.FogExp2('#6fb1e8', 0.00145);
    this.worldScene.environment = envTex;

    this.hemiLight = new THREE.HemisphereLight(_hemiSkyDay, _hemiGroundDay, 0.9);
    this.worldScene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(_sunWarm, 2.2);
    this.sunLight.position.set(90, 140, 80);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 20;
      this.sunLight.shadow.camera.far = 380;
      const d = 110;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.025;
    }
    this.worldScene.add(this.sunLight);
    this.worldScene.add(this.sunLight.target);

    // Build city world
    this.world = buildCityWorld(this.textures);
    this.worldScene.add(this.world.group);

    // Build stars & rain particles
    this.stars = this.createStars();
    this.worldScene.add(this.stars);
    this.rainPoints = this.createRain();
    this.worldScene.add(this.rainPoints);

    // Build mission checkpoint beacons & free-roam start markers
    this.checkpointRingMesh = this.createCheckpointBeacon();
    this.checkpointRingMesh.visible = false;
    this.worldScene.add(this.checkpointRingMesh);

    this.nextCheckpointMarker = new THREE.Mesh(
      new THREE.CylinderGeometry(5.5, 5.5, 0.4, 24),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.35 })
    );
    this.nextCheckpointMarker.visible = false;
    this.worldScene.add(this.nextCheckpointMarker);

    this.buildMissionStartMarkers();

    // Build Garage Showroom Scene
    this.garageScene = new THREE.Scene();
    this.garageScene.background = new THREE.Color('#0d1118');
    this.garageScene.fog = new THREE.Fog('#0d1118', 18, 42);
    this.garageScene.environment = envTex;
    const showroom = buildGarageShowroom(this.textures);
    this.garageTurntable = showroom.turntable;
    this.garageScene.add(showroom.sceneGroup);

    // Spawn player car in world
    this.rebuildPlayerCar();
    this.spawnTraffic(22);
    this.spawnPedestrians(32);

    this.audio.setVolumes(
      this.saveState.settings.engineVolume,
      this.saveState.settings.sfxVolume,
      this.saveState.settings.musicVolume
    );

    // Apply initial atmosphere
    this.updateAtmosphere(0);

    // Pre-compile shaders on real GPU (skip on software WebGL per Three.js guidelines)
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.worldScene, this.camera);
    }

    // Bind events
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.lastTimeMs = performance.now();
    this.emitHud();
    this.startLoop();
  }

  private createStars(): THREE.Points {
    const count = 700;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 680;
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.cos(phi) * r + 40;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: '#f8fafc', size: 1.6, transparent: true, opacity: 0, depthWrite: false });
    return new THREE.Points(geo, mat);
  }

  private createRain(): THREE.Points {
    const count = 1400;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 44;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#cbd5e1',
      size: 0.35,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    pts.frustumCulled = false;
    return pts;
  }

  private createCheckpointBeacon(): THREE.Group {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6.8, 0.38, 12, 36),
      new THREE.MeshBasicMaterial({ color: '#f59e0b' })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.5;
    g.add(ring);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(6.4, 6.4, 65, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#f59e0b',
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = 32.5;
    g.add(beam);
    return g;
  }

  private buildMissionStartMarkers() {
    for (const m of MISSIONS) {
      const g = new THREE.Group();
      const color =
        m.type === 'race' ? '#ef4444' : m.type === 'time_trial' ? '#22d3ee' : m.type === 'delivery' ? '#10b981' : '#f59e0b';
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(4.6, 5.4, 32),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      g.add(ring);

      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 14, 10),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45 })
      );
      pillar.position.y = 7;
      g.add(pillar);

      g.position.set(m.startX, getGroundHeight(m.startX, m.startZ), m.startZ);
      this.worldScene.add(g);
      this.missionStartMarkers.push({ id: m.id, group: g });
    }
  }

  private rebuildPlayerCar() {
    if (this.playerCarRig) {
      this.worldScene.remove(this.playerCarRig.root);
    }
    this.carSpec = getCarSpec(this.saveState.activeCarId);
    const custom = this.saveState.customizations[this.carSpec.id];
    this.playerCarRig = buildPlayerCar(this.carSpec, custom, this.textures.contactShadow);
    this.playerCarRig.root.position.set(this.px, this.py, this.pz);
    this.playerCarRig.root.rotation.y = this.heading;
    this.worldScene.add(this.playerCarRig.root);
  }

  public showGarageCar(carId: string, customOverride?: CarCustomization) {
    const spec = getCarSpec(carId);
    const custom = customOverride ?? this.saveState.customizations[carId];
    if (this.garageCarRig && this.garageCarId === carId) {
      this.garageCarRig.setColor(custom.color);
      this.garageCarRig.setRimStyle(custom.rimStyle);
      this.garageCarRig.setSpoiler(custom.spoiler);
      return;
    }
    if (this.garageCarRig) {
      this.garageTurntable.remove(this.garageCarRig.root);
    }
    this.garageCarId = carId;
    this.garageCarRig = buildPlayerCar(spec, custom, this.textures.contactShadow);
    this.garageCarRig.root.position.set(0, 0.14, 0);
    this.garageCarRig.root.rotation.y = 0;
    this.garageCarRig.setLights(true, false, false);
    this.garageTurntable.add(this.garageCarRig.root);
  }

  private spawnTraffic(count: number) {
    const colors = ['#d1d5db', '#475569', '#991b1b', '#1d4ed8', '#0f766e', '#a16207', '#334155', '#f8fafc'];
    const kinds: ('sedan' | 'hatchback' | 'van' | 'taxi')[] = ['sedan', 'hatchback', 'sedan', 'taxi', 'van'];

    for (let i = 0; i < count; i++) {
      const axis: 'ns' | 'ew' = i % 2 === 0 ? 'ns' : 'ew';
      const dir: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
      const roadCoord = ROAD_COORDS[Math.floor(Math.random() * ROAD_COORDS.length)];
      const kind = kinds[i % kinds.length];
      const color = colors[i % colors.length];
      const meshData = buildTrafficVehicle(kind, color, this.textures.contactShadow);

      let x = 0;
      let z = 0;
      let heading = 0;
      const along = -300 + (i / count) * 600 + (Math.random() - 0.5) * 30;
      if (axis === 'ns') {
        // Northbound (-Z, dir=-1) uses right-hand lane (+LANE_OFFSET)
        // Southbound (+Z, dir=+1) uses left-hand lane (-LANE_OFFSET)
        x = roadCoord + (dir === -1 ? LANE_OFFSET : -LANE_OFFSET);
        z = Math.max(-340, Math.min(340, along));
        heading = dir === -1 ? 0 : Math.PI;
      } else {
        // Eastbound (+X, dir=+1) uses +LANE_OFFSET (south side)
        // Westbound (-X, dir=-1) uses -LANE_OFFSET (north side)
        z = roadCoord + (dir === 1 ? LANE_OFFSET : -LANE_OFFSET);
        x = Math.max(-340, Math.min(340, along));
        heading = dir === 1 ? -Math.PI / 2 : Math.PI / 2;
      }

      // Skip spawning right on top of player
      if (Math.hypot(x - this.px, z - this.pz) < 35) {
        z += 55;
      }

      const y = getGroundHeight(x, z);
      meshData.group.position.set(x, y, z);
      meshData.group.rotation.y = heading;
      this.worldScene.add(meshData.group);

      this.traffic.push({
        group: meshData.group,
        headlights: meshData.headlights,
        brakeLights: meshData.brakeLights,
        x,
        z,
        y,
        heading,
        axis,
        dir,
        roadCoord,
        speed: 10,
        baseSpeed: 11 + Math.random() * 6,
        turnCooldown: 0,
      });
    }
  }

  private spawnPedestrians(count: number) {
    const shirtColors = ['#dc2626', '#2563eb', '#059669', '#d97706', '#e2e8f0', '#4f46e5', '#be185d'];
    const skinMat = new THREE.MeshStandardMaterial({ color: '#d8a684', roughness: 0.75 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });

    const sideRoads = [-240, -120, 0, 120, 240];
    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const shirt = new THREE.MeshStandardMaterial({ color: shirtColors[i % shirtColors.length], roughness: 0.8 });

      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), shirt);
      torso.position.y = 1.12;
      torso.castShadow = true;
      group.add(torso);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skinMat);
      head.position.y = 1.56;
      group.add(head);

      const legGeo = new THREE.BoxGeometry(0.15, 0.72, 0.16);
      legGeo.translate(0, -0.36, 0);
      const leftLeg = new THREE.Mesh(legGeo, pantsMat);
      leftLeg.position.set(-0.1, 0.84, 0);
      const rightLeg = new THREE.Mesh(legGeo, pantsMat);
      rightLeg.position.set(0.1, 0.84, 0);
      group.add(leftLeg, rightLeg);

      const armGeo = new THREE.BoxGeometry(0.12, 0.54, 0.12);
      armGeo.translate(0, -0.24, 0);
      const leftArm = new THREE.Mesh(armGeo, shirt);
      leftArm.position.set(-0.27, 1.34, 0);
      const rightArm = new THREE.Mesh(armGeo, shirt);
      rightArm.position.set(0.27, 1.34, 0);
      group.add(leftArm, rightArm);

      const axis: 'x' | 'z' = i % 2 === 0 ? 'x' : 'z';
      const road = sideRoads[i % sideRoads.length];
      const sideSign = i % 4 < 2 ? 1 : -1;
      const offset = ROAD_HALF_WIDTH + SIDEWALK_WIDTH * 0.5;
      const blockMin = -205 + ((i * 3) % 4) * 120;
      const blockMax = blockMin + 72;
      const along = blockMin + Math.random() * 68;
      const x = axis === 'x' ? along : road + sideSign * offset;
      const z = axis === 'z' ? along : road + sideSign * offset;

      group.position.set(x, 0.2, z);
      this.worldScene.add(group);

      this.pedestrians.push({
        group,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        x,
        z,
        axis,
        dir: Math.random() > 0.5 ? 1 : -1,
        minCoord: blockMin,
        maxCoord: blockMax,
        speed: 1.4 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimeMs) / 1000;
      this.lastTimeMs = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.step(dt);

      if (this.screen === 'garage') {
        this.renderer.render(this.garageScene, this.camera);
      } else {
        this.renderer.render(this.worldScene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private step(dt: number) {
    this.simTime += dt;

    if (this.screen === 'garage') {
      if (!this.garageDragging) {
        this.garageTurntable.rotation.y += dt * 0.28;
      }
      const dist = 6.9;
      const cx = Math.sin(this.garageOrbitYaw) * Math.cos(this.garageOrbitPitch) * dist;
      const cy = Math.sin(this.garageOrbitPitch) * dist + 1.15;
      const cz = Math.cos(this.garageOrbitYaw) * Math.cos(this.garageOrbitPitch) * dist;
      this.camera.position.set(cx, Math.max(0.8, cy), cz);
      this.camera.lookAt(0, 0.88, 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 44, 6, dt);
      this.camera.updateProjectionMatrix();
      this.audio.update({
        active: false,
        rpm: 0,
        throttle: 0,
        pitchMult: 1,
        driftIntensity: 0,
        nitroActive: false,
        rainIntensity: 0,
      });
      return;
    }

    // Dynamic time cycle
    if (this.screen === 'playing' && this.saveState.settings.dynamicTime) {
      // Full 24h cycle in ~24 minutes at 1x speed
      this.saveState.settings.timeOfDay = (this.saveState.settings.timeOfDay + dt * (1 / 60) * this.saveState.settings.timeSpeed) % 24;
    }

    this.updateAtmosphere(dt);
    this.updateTrafficLights(dt);
    this.updateTraffic(dt);
    this.updatePedestrians(dt);

    if (this.screen === 'playing') {
      this.updatePlayerPhysics(dt);
      this.updateMission(dt);
      this.updateCamera(dt);
      this.updateRainParticles(dt);

      const rainIntensity = this.saveState.settings.weather === 'rain' ? 1 : 0;
      const speedKmh = Math.hypot(this.vx, this.vz) * 3.6;
      const control = this.readControlInput();
      this.audio.update({
        active: true,
        rpm: this.rpm,
        throttle: control.throttle,
        pitchMult: this.carSpec.enginePitch,
        driftIntensity: this.isDrifting ? Math.min(1, speedKmh / 90) : 0,
        nitroActive: this.isNitroActive,
        rainIntensity,
      });

      this.saveTimer += dt;
      if (this.saveTimer > 8) {
        this.saveTimer = 0;
        this.callbacks.onSaveChange(structuredClone(this.saveState));
      }
    } else if (this.screen === 'menu') {
      // Live animated city orbit around the hero car
      this.menuOrbitAngle += dt * 0.14;
      const dist = 12.5;
      const mx = this.px + Math.sin(this.menuOrbitAngle) * dist;
      const mz = this.pz + Math.cos(this.menuOrbitAngle) * dist;
      this.camera.position.set(mx, this.py + 4.4, mz);
      this.camera.lookAt(this.px, this.py + 1.2, this.pz - 1);
      this.camera.fov = 54;
      this.camera.updateProjectionMatrix();
      this.audio.update({
        active: false,
        rpm: 0,
        throttle: 0,
        pitchMult: 1,
        driftIntensity: 0,
        nitroActive: false,
        rainIntensity: this.saveState.settings.weather === 'rain' ? 0.5 : 0,
      });
    } else {
      // Paused
      this.audio.update({
        active: false,
        rpm: 0,
        throttle: 0,
        pitchMult: 1,
        driftIntensity: 0,
        nitroActive: false,
        rainIntensity: 0,
      });
    }

    // Pulse mission start markers subtly via vertical rotation/height
    for (const marker of this.missionStartMarkers) {
      marker.group.visible = !this.activeMissionDef;
      marker.group.rotation.y += dt * 0.6;
    }

    // Refuel animation when actively refueling
    if (this.currentRefuelActive && this.screen === 'playing') {
      const rate = 22 * dt;
      const costPerPct = 1.6;
      const needed = Math.min(rate, 100 - this.saveState.fuel);
      const cost = needed * costPerPct;
      if (needed > 0.01 && this.saveState.cash >= cost) {
        this.saveState.fuel += needed;
        this.saveState.cash = Math.max(0, this.saveState.cash - cost);
        if (this.saveState.fuel >= 99.9) {
          this.saveState.fuel = 100;
          this.currentRefuelActive = false;
          this.audio.playCash();
          this.callbacks.onSaveChange(structuredClone(this.saveState));
        }
      } else {
        this.currentRefuelActive = false;
      }
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.06) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private isNightTime(): boolean {
    const h = this.saveState.settings.timeOfDay;
    return h < 6.4 || h > 19.2;
  }

  private updateAtmosphere(dt: number) {
    const h = this.saveState.settings.timeOfDay;
    const weather = this.saveState.settings.weather;
    // Sun angle: sunrise at 6, zenith at 12, sunset at 18
    const sunElev = Math.sin(((h - 6) / 12) * Math.PI);
    const sunAz = ((h - 6) / 12) * Math.PI;
    const sunDist = 180;
    const sunX = Math.cos(sunAz) * sunDist;
    const sunY = Math.max(18, sunElev * 165);
    const sunZ = 75;

    this.sunLight.position.set(this.px + sunX * 0.65, sunY, this.pz + sunZ * 0.65);
    this.sunLight.target.position.set(this.px, this.py, this.pz);

    const dayFactor = THREE.MathUtils.clamp((sunElev + 0.12) / 0.55, 0, 1);
    const sunsetBand = Math.exp(-Math.pow((sunElev - 0.1) / 0.2, 2));

    _curSky.copy(_skyNight).lerp(_skyDay, dayFactor);
    _curSky.lerp(_skySunset, sunsetBand * 0.62);
    if (weather === 'cloudy') _curSky.lerp(_skyCloudy, 0.58);
    if (weather === 'rain') _curSky.lerp(_skyRain, 0.72);
    if (weather === 'fog') _curSky.lerp(_skyFog, 0.75);

    (this.worldScene.background as THREE.Color).copy(_curSky);
    const fog = this.worldScene.fog as THREE.FogExp2;
    fog.color.copy(_curSky);
    const targetFog =
      weather === 'fog' ? 0.0095 : weather === 'rain' ? 0.0046 : weather === 'cloudy' ? 0.0024 : 0.00145;
    fog.density = THREE.MathUtils.damp(fog.density, targetFog, 2.2, dt || 0.1);

    _curSun.copy(_moonCool).lerp(_sunWarm, dayFactor).lerp(_sunSunset, sunsetBand * 0.55);
    this.sunLight.color.copy(_curSun);
    const baseIntensity =
      weather === 'rain' ? 0.9 : weather === 'cloudy' ? 1.25 : weather === 'fog' ? 1.1 : 2.35;
    this.sunLight.intensity = THREE.MathUtils.lerp(0.55, baseIntensity, dayFactor);

    this.hemiLight.color.copy(_hemiSkyNight).lerp(_hemiSkyDay, dayFactor);
    this.hemiLight.groundColor.copy(_hemiGroundNight).lerp(_hemiGroundDay, dayFactor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.45, weather === 'rain' ? 0.75 : 1.05, dayFactor);

    // Night emissive response (windows, streetlights, stars)
    const nightAmt = 1 - dayFactor;
    const starMat = this.stars.material as THREE.PointsMaterial;
    starMat.opacity = weather === 'sunny' ? THREE.MathUtils.clamp((nightAmt - 0.35) * 1.4, 0, 0.95) : 0;

    const winIntensity = THREE.MathUtils.lerp(0.08, 1.35, nightAmt);
    for (const m of this.world.windowEmissiveMaterials) {
      m.emissiveIntensity = winIntensity;
    }

    const lampsOn = nightAmt > 0.35 || weather === 'rain' || weather === 'fog';
    this.world.streetLampBulbMat.emissiveIntensity = lampsOn ? 2.4 : 0.15;
    this.world.streetLampHaloMat.opacity = lampsOn ? 0.24 * Math.max(nightAmt, 0.45) : 0;
    for (const halo of this.world.streetLampHalos) {
      halo.visible = lampsOn;
    }

    // Wet road glossy reflections in rain!
    const targetRough = weather === 'rain' ? 0.18 : 0.78;
    const targetMetal = weather === 'rain' ? 0.42 : 0.08;
    this.world.asphaltMaterial.roughness = THREE.MathUtils.damp(this.world.asphaltMaterial.roughness, targetRough, 1.5, dt || 0.1);
    this.world.asphaltMaterial.metalness = THREE.MathUtils.damp(this.world.asphaltMaterial.metalness, targetMetal, 1.5, dt || 0.1);

    // Slight water shimmer
    this.world.waterMesh.position.y = -1.25 + Math.sin(this.simTime * 1.4) * 0.05;
  }

  private updateRainParticles(dt: number) {
    const isRain = this.saveState.settings.weather === 'rain';
    this.rainPoints.visible = isRain;
    if (!isRain) return;

    this.rainPoints.position.set(this.px, this.py, this.pz);
    const pos = this.rainPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - 38 * dt;
      if (y < -2) y = 42;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }

  private updateTrafficLights(dt: number) {
    this.lightCycleTime += dt;
    const period = 16; // 6s NS green, 2s NS yellow, 6s EW green, 2s EW yellow
    for (const tl of this.layout.trafficLights) {
      const t = (this.lightCycleTime + tl.phaseOffset) % period;
      if (t < 6) tl.state = 'ns_green';
      else if (t < 8) tl.state = 'ns_yellow';
      else if (t < 14) tl.state = 'ew_green';
      else tl.state = 'ew_yellow';

      const vis = this.world.trafficLightVisuals.get(tl.id);
      if (!vis) continue;
      vis.nsRed.color.set(tl.state === 'ew_green' || tl.state === 'ew_yellow' ? '#ef4444' : '#450a0a');
      vis.nsYellow.color.set(tl.state === 'ns_yellow' ? '#facc15' : '#422006');
      vis.nsGreen.color.set(tl.state === 'ns_green' ? '#22c55e' : '#052e16');

      vis.ewRed.color.set(tl.state === 'ns_green' || tl.state === 'ns_yellow' ? '#ef4444' : '#450a0a');
      vis.ewYellow.color.set(tl.state === 'ew_yellow' ? '#facc15' : '#422006');
      vis.ewGreen.color.set(tl.state === 'ew_green' ? '#22c55e' : '#052e16');
    }
  }

  private updateTraffic(dt: number) {
    const lampsOn = this.isNightTime() || this.saveState.settings.weather === 'rain';
    for (let i = 0; i < this.traffic.length; i++) {
      const car = this.traffic[i];
      car.turnCooldown = Math.max(0, car.turnCooldown - dt);

      const fx = -Math.sin(car.heading);
      const fz = -Math.cos(car.heading);

      let mustStop = false;

      // Check traffic light ahead
      for (const tl of this.layout.trafficLights) {
        const dx = tl.x - car.x;
        const dz = tl.z - car.z;
        const ahead = dx * fx + dz * fz;
        const lat = Math.abs(dx * fz - dz * fx);
        if (ahead > 12 && ahead < 22 && lat < 8) {
          if (car.axis === 'ns' && (tl.state === 'ew_green' || tl.state === 'ew_yellow')) mustStop = true;
          if (car.axis === 'ew' && (tl.state === 'ns_green' || tl.state === 'ns_yellow')) mustStop = true;
        }
      }

      // Check player car ahead (avoid ramming player!)
      const pdx = this.px - car.x;
      const pdz = this.pz - car.z;
      const pAhead = pdx * fx + pdz * fz;
      const pLat = Math.abs(pdx * fz - pdz * fx);
      if (pAhead > 2 && pAhead < 14 && pLat < 3.6) {
        mustStop = true;
      }

      // Check other traffic ahead
      if (!mustStop) {
        for (let j = 0; j < this.traffic.length; j++) {
          if (i === j) continue;
          const other = this.traffic[j];
          const odx = other.x - car.x;
          const odz = other.z - car.z;
          const oAhead = odx * fx + odz * fz;
          const oLat = Math.abs(odx * fz - odz * fx);
          if (oAhead > 2 && oAhead < 13 && oLat < 3.2) {
            mustStop = true;
            break;
          }
        }
      }

      const targetSpeed = mustStop ? 0 : car.baseSpeed;
      car.speed = THREE.MathUtils.damp(car.speed, targetSpeed, mustStop ? 6.5 : 2.6, dt);

      car.x += fx * car.speed * dt;
      car.z += fz * car.speed * dt;

      // Turn smoothly at outer boundary or randomly at intersections
      if (car.turnCooldown <= 0) {
        for (const r of ROAD_COORDS) {
          const nearCross = car.axis === 'ns' ? Math.abs(car.z - r) < 2.2 : Math.abs(car.x - r) < 2.2;
          if (nearCross) {
            const atEdge = Math.abs(car.x) > 356 || Math.abs(car.z) > 356;
            const shouldTurn = atEdge || Math.random() < 0.22;
            if (shouldTurn) {
              const newAxis: 'ns' | 'ew' = car.axis === 'ns' ? 'ew' : 'ns';
              // Pick direction keeping car inside the grid
              let newDir: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
              if (newAxis === 'ew') {
                if (car.x > 340) newDir = -1;
                if (car.x < -340) newDir = 1;
              } else {
                if (car.z > 340) newDir = -1;
                if (car.z < -340) newDir = 1;
              }
              car.axis = newAxis;
              car.dir = newDir;
              car.roadCoord = r;
              if (newAxis === 'ns') {
                car.x = r + (newDir === -1 ? LANE_OFFSET : -LANE_OFFSET);
                car.heading = newDir === -1 ? 0 : Math.PI;
              } else {
                car.z = r + (newDir === 1 ? LANE_OFFSET : -LANE_OFFSET);
                car.heading = newDir === 1 ? -Math.PI / 2 : Math.PI / 2;
              }
              car.turnCooldown = 3.0;
              break;
            }
          }
        }
      }

      // Clamp safety loop wrap
      if (Math.abs(car.x) > 372 || Math.abs(car.z) > 372) {
        car.dir = (car.dir * -1) as 1 | -1;
        if (car.axis === 'ns') {
          car.z = Math.sign(car.z) * 355;
          car.x = car.roadCoord + (car.dir === -1 ? LANE_OFFSET : -LANE_OFFSET);
          car.heading = car.dir === -1 ? 0 : Math.PI;
        } else {
          car.x = Math.sign(car.x) * 355;
          car.z = car.roadCoord + (car.dir === 1 ? LANE_OFFSET : -LANE_OFFSET);
          car.heading = car.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
        }
        car.turnCooldown = 2.0;
      }

      car.y = getGroundHeight(car.x, car.z);
      car.group.position.set(car.x, car.y, car.z);
      car.group.rotation.y = car.heading;
      // Pitch along bridge ramps
      if (Math.abs(car.z - BRIDGE_Z) < 15 && Math.abs(car.x) <= BRIDGE_RAMP_OUTER) {
        const yF = bridgeDeckHeightAt(car.x + fx * 1.6);
        const yB = bridgeDeckHeightAt(car.x - fx * 1.6);
        car.group.rotation.x = Math.atan2(yF - yB, 3.2);
      } else {
        car.group.rotation.x = 0;
      }
      car.headlights.emissiveIntensity = lampsOn ? 2.2 : 0.25;
      car.brakeLights.emissiveIntensity = mustStop ? 2.8 : lampsOn ? 0.9 : 0.3;
    }
  }

  private updatePedestrians(dt: number) {
    for (const p of this.pedestrians) {
      p.phase += dt * 7.2 * (p.speed / 1.5);
      if (p.axis === 'x') {
        p.x += p.dir * p.speed * dt;
        if (p.x > p.maxCoord) p.dir = -1;
        if (p.x < p.minCoord) p.dir = 1;
        p.group.rotation.y = p.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        p.z += p.dir * p.speed * dt;
        if (p.z > p.maxCoord) p.dir = -1;
        if (p.z < p.minCoord) p.dir = 1;
        p.group.rotation.y = p.dir === 1 ? 0 : Math.PI;
      }

      // Safe sidestep away if player drives onto sidewalk nearby
      const dx = p.x - this.px;
      const dz = p.z - this.pz;
      const dist = Math.hypot(dx, dz);
      if (dist < 4.5 && dist > 0.1) {
        const push = (4.5 - dist) * dt * 4;
        p.x += (dx / dist) * push;
        p.z += (dz / dist) * push;
      }

      const swing = Math.sin(p.phase) * 0.45;
      p.leftLeg.rotation.x = swing;
      p.rightLeg.rotation.x = -swing;
      p.leftArm.rotation.x = -swing * 0.8;
      p.rightArm.rotation.x = swing * 0.8;
      p.group.position.set(p.x, 0.2 + Math.abs(Math.sin(p.phase)) * 0.04, p.z);
    }
  }

  private readControlInput(): ControlInput {
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const handbrake = this.keys.has('Space') || this.touchInput.handbrake;
    const nitro = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.nitro;

    let throttle = up ? 1 : this.touchInput.throttle;
    let brake = down ? 1 : this.touchInput.brake;
    let steer = 0;
    if (left) steer -= 1;
    if (right) steer += 1;
    if (Math.abs(this.touchInput.steer) > 0.01) steer = this.touchInput.steer;

    return { throttle, brake, steer, handbrake, nitro };
  }

  private updatePlayerPhysics(dt: number) {
    const input = this.readControlInput();
    const spec = this.carSpec;
    const upg = this.saveState.customizations[spec.id].upgrades;

    // Upgrade multipliers
    const engMult = 1 + upg.engine * 0.1;
    const brkMult = 1 + upg.brakes * 0.12;
    const gripMult = 1 + upg.tires * 0.12;
    const suspMult = 1 + upg.suspension * 0.12;

    const maxSpeed = (spec.topSpeedKmh / 3.6) * engMult;
    const outOfFuel = this.saveState.fuel <= 0.1;
    const isRain = this.saveState.settings.weather === 'rain';
    const rainGripFactor = isRain ? 0.72 : 1.0;

    // Heading basis vectors (-Z forward)
    const fx = -Math.sin(this.heading);
    const fz = -Math.cos(this.heading);
    const rx = Math.cos(this.heading);
    const rz = -Math.sin(this.heading);

    // Local longitudinal (forward) and lateral (right) speed
    let vLong = this.vx * fx + this.vz * fz;
    let vLat = this.vx * rx + this.vz * rz;

    // Nitro logic
    const canNitro = input.nitro && this.nitro > 4 && !outOfFuel && input.throttle > 0.1;
    this.isNitroActive = canNitro;
    if (canNitro) {
      this.nitro = Math.max(0, this.nitro - 26 * dt);
    } else {
      this.nitro = Math.min(100, this.nitro + 8.5 * dt);
    }

    // Steering response with realistic speed-sensitive angle
    const speedAbs = Math.abs(vLong);
    const maxSteer = THREE.MathUtils.lerp(0.62, 0.28, THREE.MathUtils.clamp(speedAbs / 55, 0, 1));
    const targetSteer = input.steer * maxSteer;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, 9.5, dt);

    // Gear & Transmission
    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);
    const speedRatio = THREE.MathUtils.clamp(speedAbs / maxSpeed, 0, 1.15);

    if (this.saveState.settings.transmission === 'auto') {
      if (vLong < -0.6) {
        this.gear = -1;
      } else {
        let desiredGear = 1;
        for (let g = 1; g <= 6; g++) {
          if (speedRatio > GEAR_RATIOS[g] * 0.86) desiredGear = Math.min(6, g + 1);
        }
        if (desiredGear !== this.gear && this.shiftCooldown <= 0) {
          if (this.gear > 0 && desiredGear > this.gear) this.audio.playGearShift();
          this.gear = desiredGear;
          this.shiftCooldown = 0.25;
        }
      }
    }

    // Torque scaling from current gear
    const activeMaxGearSpeed = this.gear === -1 ? 18 : maxSpeed * GEAR_RATIOS[Math.max(1, this.gear)] * 1.18;
    const prevGearRatio = this.gear <= 1 ? 0 : GEAR_RATIOS[this.gear - 1];
    const rpmRaw = this.gear === -1
      ? THREE.MathUtils.clamp(Math.abs(vLong) / 14, 0.16, 1)
      : THREE.MathUtils.clamp((speedRatio - prevGearRatio * 0.72) / Math.max(0.18, GEAR_RATIOS[Math.max(1, this.gear)] - prevGearRatio * 0.72), 0.14, 1);
    this.rpm = THREE.MathUtils.damp(this.rpm, Math.min(1, rpmRaw + (input.throttle * 0.14)), 9, dt);

    // Longitudinal forces
    let longAccel = 0;
    this.isBraking = false;

    if (outOfFuel) {
      longAccel = -Math.sign(vLong) * 3.8; // coast to stop when empty
    } else if (input.throttle > 0) {
      if (vLong < -1.0) {
        // Braking from reverse
        longAccel = spec.braking * brkMult * input.throttle;
        this.isBraking = true;
      } else {
        const gearTorque = this.gear === 1 ? 1.15 : this.gear === 2 ? 1.0 : this.gear === 3 ? 0.88 : this.gear === 4 ? 0.74 : this.gear === 5 ? 0.62 : 0.52;
        const speedLimitPenalty = vLong > activeMaxGearSpeed && this.saveState.settings.transmission === 'manual' ? 0.12 : 1.0;
        const effectiveMax = canNitro ? maxSpeed * 1.24 : maxSpeed;
        const topCap = vLong < effectiveMax ? 1 : 0;
        longAccel = spec.acceleration * engMult * gearTorque * speedLimitPenalty * topCap * input.throttle;
        if (canNitro) longAccel += 13.5;
      }
    }

    if (input.brake > 0) {
      if (vLong > 0.8) {
        longAccel -= spec.braking * brkMult * input.brake;
        this.isBraking = true;
      } else if (!outOfFuel) {
        // Reverse gear
        const revCap = vLong > -16 ? 1 : 0;
        longAccel -= spec.acceleration * 0.52 * revCap * input.brake;
        this.gear = -1;
      }
    }

    if (input.handbrake) {
      longAccel -= Math.sign(vLong) * Math.min(Math.abs(vLong) * 5, 16.5);
      this.isBraking = true;
    }

    // Aerodynamic drag + rolling resistance
    const drag = 0.0042 * vLong * Math.abs(vLong);
    const rolling = 0.85 * Math.sign(vLong) * (Math.abs(vLong) > 0.2 ? 1 : 0);
    vLong += (longAccel - drag - rolling) * dt;
    if (Math.abs(vLong) < 0.08 && input.throttle === 0 && input.brake === 0) {
      vLong = 0;
    }

    // Fuel consumption proportional to throttle & nitro
    if (!outOfFuel && (input.throttle > 0.05 || input.brake > 0.05)) {
      const burn = (0.045 + input.throttle * 0.14 + (canNitro ? 0.18 : 0)) * spec.fuelBurnRate * dt;
      this.saveState.fuel = Math.max(0, this.saveState.fuel - burn);
    }

    // Turning & Drift Physics (Pacejka-inspired lateral friction)
    const speedFactor = THREE.MathUtils.clamp(speedAbs / 5.5, 0, 1);
    const dirSign = vLong >= -0.3 ? 1 : -1;
    const baseTurnRate = -this.steerAngle * spec.handling * (input.handbrake ? 1.48 : 1.0) * suspMult * speedFactor * dirSign;
    this.yawRate = THREE.MathUtils.damp(this.yawRate, baseTurnRate, input.handbrake ? 5.2 : 8.5, dt);
    this.heading += this.yawRate * dt;

    // Lateral tire grip (drifting lowers lateral damping smoothly so the tail steps out cleanly!)
    const lateralGrip = spec.grip * gripMult * rainGripFactor * (input.handbrake ? 0.22 : 1.0);
    vLat = THREE.MathUtils.damp(vLat, 0, lateralGrip, dt);

    this.isDrifting = speedAbs > 6.5 && (Math.abs(vLat) > 2.6 || (input.handbrake && Math.abs(this.steerAngle) > 0.15));

    // Track completed drifts and award +$500 per drift
    if (this.isDrifting) {
      this.driftDurationSec += dt;
      this.driftGraceSec = 0.45;
    } else if (this.driftGraceSec > 0) {
      this.driftGraceSec -= dt;
    } else if (this.driftDurationSec > 0) {
      if (this.driftDurationSec >= 0.65) {
        this.saveState.cash += 500;
        this.audio.playCash();
        this.callbacks.onSaveChange(structuredClone(this.saveState));
        this.callbacks.onCashBonus?.(500, 'Drift bonus');
      }
      this.driftDurationSec = 0;
    }

    // Recombine into world velocity with updated heading
    const nfx = -Math.sin(this.heading);
    const nfz = -Math.cos(this.heading);
    const nrx = Math.cos(this.heading);
    const nrz = -Math.sin(this.heading);

    this.vx = nfx * vLong + nrx * vLat;
    this.vz = nfz * vLong + nrz * vLat;

    // Move & track distance
    const prevX = this.px;
    const prevZ = this.pz;
    this.px += this.vx * dt;
    this.pz += this.vz * dt;

    // Resolve collisions
    this.resolveCollisions(dt);

    // Track odometer & award +$50 for every 500 m driven on roads
    const moved = Math.hypot(this.px - prevX, this.pz - prevZ);
    this.distAccumM += moved;
    if (this.distAccumM > 50) {
      this.saveState.totalDistanceKm += this.distAccumM / 1000;
      this.distAccumM = 0;
    }
    if (moved > 0 && moved < 25 && isOnRoad(this.px, this.pz)) {
      this.roadRewardDistM += moved;
      if (this.roadRewardDistM >= 500) {
        this.roadRewardDistM -= 500;
        this.saveState.cash += 50;
        this.audio.playCash();
        this.callbacks.onSaveChange(structuredClone(this.saveState));
        this.callbacks.onCashBonus?.(50, '500 m road bonus');
      }
    }

    // Ground height & bridge/terrain pitch alignment
    const targetY = getGroundHeight(this.px, this.pz);
    const prevY = this.py;
    this.py = THREE.MathUtils.damp(this.py, targetY, 18, dt);

    // Slope pitch from bridge ramp or hills
    const yFront = getGroundHeight(this.px + nfx * 1.8, this.pz + nfz * 1.8);
    const yRear = getGroundHeight(this.px - nfx * 1.8, this.pz - nfz * 1.8);
    const groundPitch = Math.atan2(yFront - yRear, 3.6);

    // Dynamic suspension pitch & roll response
    const targetPitch = groundPitch + THREE.MathUtils.clamp((longAccel * 0.0022) / suspMult, -0.045, 0.045);
    const targetRoll = THREE.MathUtils.clamp((-this.yawRate * vLong * 0.0034) / suspMult, -0.085, 0.085);
    this.pitch = THREE.MathUtils.damp(this.pitch, targetPitch, 7.5, dt);
    this.roll = THREE.MathUtils.damp(this.roll, targetRoll, 8.2, dt);
    this.suspBounce = THREE.MathUtils.damp(this.suspBounce, (targetY - prevY) * 0.35, 10, dt);

    // Update car 3D rig
    this.playerCarRig.root.position.set(this.px, this.py, this.pz);
    this.playerCarRig.root.rotation.y = this.heading;
    this.playerCarRig.bodyGroup.rotation.x = this.pitch;
    this.playerCarRig.bodyGroup.rotation.z = this.roll;
    this.playerCarRig.bodyGroup.position.y = THREE.MathUtils.clamp(this.suspBounce, -0.06, 0.08);

    // Front wheel steering & all-wheel spin
    this.playerCarRig.wheelPivots[0].rotation.y = -this.steerAngle;
    this.playerCarRig.wheelPivots[1].rotation.y = -this.steerAngle;
    this.playerCarRig.steeringWheel.rotation.z = -this.steerAngle * 3.1;

    this.wheelSpin += (vLong / this.carSpec.wheelRadius) * dt;
    this.playerCarRig.wheelMeshes[0].rotation.x = -this.wheelSpin;
    this.playerCarRig.wheelMeshes[1].rotation.x = this.wheelSpin;
    this.playerCarRig.wheelMeshes[2].rotation.x = -this.wheelSpin;
    this.playerCarRig.wheelMeshes[3].rotation.x = this.wheelSpin;

    // Lights & Nitro visuals
    const autoHeadlights = this.saveState.settings.headlightsAuto && (this.isNightTime() || isRain || this.saveState.settings.weather === 'fog' || (Math.abs(this.pz - TUNNEL_Z) < 16 && Math.abs(this.px) < TUNNEL_HALF_LEN));
    const lightsOn = this.manualHeadlights || autoHeadlights;
    this.playerCarRig.setLights(lightsOn, this.isBraking, this.gear === -1);
    this.playerCarRig.setNitro(canNitro, this.simTime);
  }

  private resolveCollisions(dt: number) {
    this.collisionSoundCooldown = Math.max(0, this.collisionSoundCooldown - dt);
    const radius = Math.max(this.carSpec.width * 0.56, 1.15);

    // Building, bridge guardrail, tunnel wall AABBs
    for (const c of this.layout.colliders) {
      // Skip ground-level walls when elevated high above
      if (this.py > c.height + 1) continue;
      // Ignore bridge guardrails only when far off bridge ramp height (unlikely)
      const closestX = Math.max(c.minX, Math.min(this.px, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(this.pz, c.maxZ));
      const dx = this.px - closestX;
      const dz = this.pz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = radius - dist;
        this.px += nx * overlap;
        this.pz += nz * overlap;

        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          const impact = Math.abs(vn);
          this.vx -= 1.25 * vn * nx;
          this.vz -= 1.25 * vn * nz;
          this.vx *= 0.8;
          this.vz *= 0.8;
          if (impact > 4 && this.collisionSoundCooldown <= 0) {
            this.audio.playCollision(impact / 28);
            this.collisionSoundCooldown = 0.25;
          }
        }
      }
    }

    // Traffic car collisions (gentle bump & bounce)
    for (const tc of this.traffic) {
      const dx = this.px - tc.x;
      const dz = this.pz - tc.z;
      const dist = Math.hypot(dx, dz);
      const minDist = 2.6;
      if (dist < minDist && dist > 0.01 && Math.abs(this.py - tc.y) < 1.8) {
        const nx = dx / dist;
        const nz = dz / dist;
        this.px += nx * (minDist - dist) * 0.65;
        this.pz += nz * (minDist - dist) * 0.65;
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          this.vx -= 1.3 * vn * nx;
          this.vz -= 1.3 * vn * nz;
          this.vx *= 0.85;
          this.vz *= 0.85;
          tc.speed *= 0.35;
          if (Math.abs(vn) > 3.5 && this.collisionSoundCooldown <= 0) {
            this.audio.playCollision(Math.abs(vn) / 22);
            this.collisionSoundCooldown = 0.25;
          }
        }
      }
    }

    // Prevent driving deep into bay water (soft coastal barrier)
    if (isInBayWater(this.px, this.pz) && Math.abs(this.pz - BRIDGE_Z) > ROAD_HALF_WIDTH + 1.5 && this.py < 2) {
      this.pz = Math.max(this.pz - 1.5, 318);
      this.vz = Math.min(0, this.vz);
    }

    // Soft natural perimeter bound in far countryside hills
    if (Math.abs(this.px) > WORLD_BOUND) {
      this.px = Math.sign(this.px) * WORLD_BOUND;
      this.vx *= -0.35;
    }
    if (Math.abs(this.pz) > WORLD_BOUND) {
      this.pz = Math.sign(this.pz) * WORLD_BOUND;
      this.vz *= -0.35;
    }
  }

  private updateCamera(dt: number) {
    const speed = Math.hypot(this.vx, this.vz);
    const fx = -Math.sin(this.heading);
    const fz = -Math.cos(this.heading);

    // Dynamic FOV boost with speed & nitro
    const targetFov =
      this.cameraMode === 'cockpit'
        ? 68 + Math.min(10, speed * 0.14)
        : 60 + Math.min(18, speed * 0.22) + (this.isNitroActive ? 8 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, dt);
    this.camera.updateProjectionMatrix();

    if (this.cameraMode === 'chase') {
      const dist = 7.6 + Math.min(2.8, speed * 0.045);
      const height = 2.95 + Math.min(0.65, speed * 0.01);
      _targetPos.set(
        this.px - fx * dist,
        this.py + height,
        this.pz - fz * dist
      );
      _lookAtPos.set(
        this.px + fx * 6.0,
        this.py + 1.25,
        this.pz + fz * 6.0
      );
      if (!this.camInitialized) {
        this.camera.position.copy(_targetPos);
        this.camInitialized = true;
      } else {
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetPos.x, 8.5, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetPos.y, 7.5, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetPos.z, 8.5, dt);
      }
      this.camera.lookAt(_lookAtPos);
    } else if (this.cameraMode === 'cockpit') {
      _vec3.copy(this.playerCarRig.cockpitOffset);
      _vec3.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.heading);
      this.camera.position.set(this.px + _vec3.x, this.py + _vec3.y, this.pz + _vec3.z);
      _lookAtPos.set(this.px + fx * 30, this.py + _vec3.y - 0.15 + this.pitch * 10, this.pz + fz * 30);
      this.camera.lookAt(_lookAtPos);
    } else if (this.cameraMode === 'hood') {
      _vec3.copy(this.playerCarRig.hoodOffset);
      _vec3.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.heading);
      this.camera.position.set(this.px + _vec3.x, this.py + _vec3.y, this.pz + _vec3.z);
      _lookAtPos.set(this.px + fx * 36, this.py + _vec3.y - 0.25 + this.pitch * 12, this.pz + fz * 36);
      this.camera.lookAt(_lookAtPos);
    } else {
      // Free orbit cam around player car
      const dist = 9.5;
      const ox = Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * dist;
      const oy = Math.sin(this.orbitPitch) * dist + 1.5;
      const oz = Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * dist;
      this.camera.position.set(this.px + ox, Math.max(this.py + 0.8, this.py + oy), this.pz + oz);
      this.camera.lookAt(this.px, this.py + 1.2, this.pz);
    }
  }

  private updateMission(dt: number) {
    const def = this.activeMissionDef;
    if (!def) {
      this.checkpointRingMesh.visible = false;
      this.nextCheckpointMarker.visible = false;
      return;
    }

    this.missionElapsed += dt;
    const cp = def.checkpoints[this.missionCpIndex];
    const cpY = cp.y ?? getGroundHeight(cp.x, cp.z);
    const radius = cp.radius ?? 13;

    this.checkpointRingMesh.visible = true;
    this.checkpointRingMesh.position.set(cp.x, cpY, cp.z);
    this.checkpointRingMesh.rotation.y += dt * 1.4;

    if (this.missionCpIndex + 1 < def.checkpoints.length) {
      const next = def.checkpoints[this.missionCpIndex + 1];
      this.nextCheckpointMarker.visible = true;
      this.nextCheckpointMarker.position.set(next.x, (next.y ?? getGroundHeight(next.x, next.z)) + 0.2, next.z);
    } else {
      this.nextCheckpointMarker.visible = false;
    }

    // Update rival racers
    for (const r of this.rivals) {
      if (r.finished) continue;
      const rcp = def.checkpoints[r.cpIndex];
      const tx = rcp.x + r.laneOffset;
      const tz = rcp.z;
      const dx = tx - r.x;
      const dz = tz - r.z;
      const dist = Math.hypot(dx, dz);
      const desiredHeading = Math.atan2(-dx, -dz);
      let hDiff = desiredHeading - r.heading;
      while (hDiff > Math.PI) hDiff -= Math.PI * 2;
      while (hDiff < -Math.PI) hDiff += Math.PI * 2;
      r.heading += hDiff * Math.min(1, dt * 4.5);

      const turnSlow = Math.max(0.55, 1 - Math.abs(hDiff) * 0.65);
      r.speed = THREE.MathUtils.damp(r.speed, r.baseMaxSpeed * turnSlow, 2.5, dt);
      r.x += -Math.sin(r.heading) * r.speed * dt;
      r.z += -Math.cos(r.heading) * r.speed * dt;
      r.y = getGroundHeight(r.x, r.z);
      r.group.position.set(r.x, r.y, r.z);
      r.group.rotation.y = r.heading;

      if (dist < (rcp.radius ?? 13) + 2) {
        r.cpIndex++;
        if (r.cpIndex >= def.checkpoints.length) {
          r.finished = true;
          r.finishTime = this.missionElapsed;
        }
      }
    }

    // Check player checkpoint capture
    const dPlayer = Math.hypot(this.px - cp.x, this.pz - cp.z);
    if (dPlayer <= radius) {
      this.missionCpIndex++;
      if (this.missionCpIndex >= def.checkpoints.length) {
        this.finishMission(true);
      } else {
        this.audio.playCheckpoint();
      }
      return;
    }

    // Time limit expiration for timed events
    if (def.type !== 'race' && this.missionElapsed > def.parTimeSec) {
      this.finishMission(false, 'Time expired before reaching the finish.');
    }
  }

  private getRacePosition(): number {
    if (!this.activeMissionDef || this.rivals.length === 0) return 1;
    const cp = this.activeMissionDef.checkpoints[Math.min(this.missionCpIndex, this.activeMissionDef.checkpoints.length - 1)];
    const playerScore = this.missionCpIndex * 10000 - Math.hypot(this.px - cp.x, this.pz - cp.z);
    let rank = 1;
    for (const r of this.rivals) {
      if (r.finished) {
        rank++;
        continue;
      }
      const rcp = this.activeMissionDef.checkpoints[Math.min(r.cpIndex, this.activeMissionDef.checkpoints.length - 1)];
      const rScore = r.cpIndex * 10000 - Math.hypot(r.x - rcp.x, r.z - rcp.z);
      if (rScore > playerScore) rank++;
    }
    return rank;
  }

  private clearRivals() {
    for (const r of this.rivals) {
      this.worldScene.remove(r.group);
    }
    this.rivals = [];
  }

  private finishMission(success: boolean, reason?: string) {
    const def = this.activeMissionDef;
    if (!def) return;

    const position = def.type === 'race' ? this.getRacePosition() : undefined;
    const totalRacers = def.type === 'race' ? this.rivals.length + 1 : undefined;
    let rewardEarned = 0;
    let isNewBest = false;

    if (success) {
      if (def.type === 'race') {
        const mult = position === 1 ? 1.0 : position === 2 ? 0.65 : position === 3 ? 0.4 : 0.25;
        rewardEarned = Math.round(def.reward * mult);
      } else {
        const timeBonus = Math.max(0, Math.round((def.parTimeSec - this.missionElapsed) * 90));
        rewardEarned = def.reward + timeBonus;
      }
      this.saveState.cash += rewardEarned;
      const prev = this.saveState.completedMissions[def.id];
      if (!prev || this.missionElapsed < prev.bestTime) {
        isNewBest = true;
        this.saveState.completedMissions[def.id] = {
          bestTime: Number(this.missionElapsed.toFixed(2)),
          wins: (prev?.wins ?? 0) + 1,
        };
      } else {
        this.saveState.completedMissions[def.id] = {
          bestTime: prev.bestTime,
          wins: prev.wins + 1,
        };
      }
      this.audio.playMissionComplete();
    }

    const result: MissionResult = {
      missionId: def.id,
      title: def.title,
      type: def.type,
      success,
      timeSec: Number(this.missionElapsed.toFixed(2)),
      position,
      totalRacers,
      rewardEarned,
      isNewBest,
      reason,
    };

    this.activeMissionDef = null;
    this.checkpointRingMesh.visible = false;
    this.nextCheckpointMarker.visible = false;
    this.clearRivals();

    this.callbacks.onSaveChange(structuredClone(this.saveState));
    this.callbacks.onMissionComplete(result);
    this.emitHud();
  }

  public startMission(missionId: string) {
    const def = MISSIONS.find((m) => m.id === missionId);
    if (!def) return;
    this.audio.unlock();
    this.clearRivals();

    this.activeMissionDef = def;
    this.missionCpIndex = 0;
    this.missionElapsed = 0;
    this.waypoint = null;

    if (def.weather) this.saveState.settings.weather = def.weather;
    if (typeof def.timeOfDay === 'number') this.saveState.settings.timeOfDay = def.timeOfDay;

    this.teleportTo(def.startX, def.startZ, def.startHeading);
    this.nitro = 100;
    this.saveState.fuel = Math.max(this.saveState.fuel, 65);

    if (def.type === 'race' && def.opponents) {
      const rivalColors = ['#2563eb', '#e11d48', '#16a34a'];
      const fx = -Math.sin(def.startHeading);
      const fz = -Math.cos(def.startHeading);
      const rx = Math.cos(def.startHeading);
      const rz = -Math.sin(def.startHeading);
      for (let i = 0; i < def.opponents; i++) {
        const mesh = buildTrafficVehicle('racer', rivalColors[i % rivalColors.length], this.textures.contactShadow);
        const side = (i % 2 === 0 ? -1 : 1) * 3.8;
        const back = Math.floor(i / 2) * 6.5;
        const startX = def.startX + rx * side - fx * (back + 1.5);
        const startZ = def.startZ + rz * side - fz * (back + 1.5);
        const y = getGroundHeight(startX, startZ);
        mesh.group.position.set(startX, y, startZ);
        mesh.group.rotation.y = def.startHeading;
        this.worldScene.add(mesh.group);
        this.rivals.push({
          group: mesh.group,
          headlights: mesh.headlights,
          brakeLights: mesh.brakeLights,
          x: startX,
          z: startZ,
          y,
          heading: def.startHeading,
          speed: 0,
          baseMaxSpeed: 34 + i * 3.8,
          cpIndex: 0,
          finished: false,
          finishTime: 0,
          laneOffset: (i - 1) * 2.4,
        });
      }
    }

    this.screen = 'playing';
    this.emitHud();
  }

  public abortMission() {
    this.activeMissionDef = null;
    this.checkpointRingMesh.visible = false;
    this.nextCheckpointMarker.visible = false;
    this.clearRivals();
    this.emitHud();
  }

  public setScreen(screen: GameScreen) {
    this.screen = screen;
    if (screen === 'playing') {
      this.audio.unlock();
      this.camInitialized = false;
    } else if (screen === 'garage') {
      this.showGarageCar(this.saveState.activeCarId);
    }
    this.emitHud();
  }

  public syncSaveState(newSave: SaveState) {
    const carChanged = newSave.activeCarId !== this.saveState.activeCarId;
    const prevCustom = JSON.stringify(this.saveState.customizations[this.saveState.activeCarId]);
    const nextCustom = JSON.stringify(newSave.customizations[newSave.activeCarId]);
    this.saveState = structuredClone(newSave);
    this.audio.setVolumes(
      this.saveState.settings.engineVolume,
      this.saveState.settings.sfxVolume,
      this.saveState.settings.musicVolume
    );
    if (carChanged || prevCustom !== nextCustom) {
      this.rebuildPlayerCar();
      if (this.screen === 'garage') {
        this.showGarageCar(this.saveState.activeCarId);
      }
    }
    this.emitHud();
  }

  public updateSettings(patch: Partial<GameSettings>) {
    this.saveState.settings = { ...this.saveState.settings, ...patch };
    this.audio.setVolumes(
      this.saveState.settings.engineVolume,
      this.saveState.settings.sfxVolume,
      this.saveState.settings.musicVolume
    );
    this.callbacks.onSaveChange(structuredClone(this.saveState));
    this.emitHud();
  }

  public setWeather(w: WeatherType) {
    this.updateSettings({ weather: w });
  }

  public cycleCamera() {
    const order: CameraMode[] = ['chase', 'cockpit', 'hood', 'orbit'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.camInitialized = false;
    this.emitHud();
  }

  public toggleHeadlights() {
    this.manualHeadlights = !this.manualHeadlights;
    this.emitHud();
  }

  public setTouchInput(patch: Partial<ControlInput>) {
    this.audio.unlock();
    this.touchInput = { ...this.touchInput, ...patch };
  }

  public shiftGear(delta: 1 | -1) {
    if (this.saveState.settings.transmission !== 'manual') return;
    const next = Math.max(-1, Math.min(6, this.gear + delta));
    if (next === 0) {
      this.gear = delta > 0 ? 1 : -1;
    } else if (next !== this.gear) {
      this.gear = next;
      this.audio.playGearShift();
    }
  }

  public teleportTo(x: number, z: number, heading = 0) {
    this.px = x;
    this.pz = z;
    this.py = getGroundHeight(x, z);
    this.heading = heading;
    this.vx = 0;
    this.vz = 0;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.pitch = 0;
    this.roll = 0;
    this.gear = 1;
    this.camInitialized = false;
    if (this.playerCarRig) {
      this.playerCarRig.root.position.set(this.px, this.py, this.pz);
      this.playerCarRig.root.rotation.y = this.heading;
    }
    this.emitHud();
  }

  public getActiveCarId(): string {
    return this.saveState.activeCarId;
  }

  public resetCarOnRoad() {
    // Snap to closest road centerline
    let bestX: number = ROAD_COORDS[3];
    let bestZ: number = ROAD_COORDS[3];
    let bestDist = Infinity;
    for (const r of ROAD_COORDS) {
      const dX = Math.abs(this.px - r);
      if (dX < bestDist) {
        bestDist = dX;
        bestX = r;
        bestZ = this.pz;
      }
      const dZ = Math.abs(this.pz - r);
      if (dZ < bestDist) {
        bestDist = dZ;
        bestX = this.px;
        bestZ = r;
      }
    }
    this.teleportTo(bestX, bestZ, this.heading);
  }

  public setWaypoint(wp: { x: number; z: number; label: string } | null) {
    this.waypoint = wp;
    this.emitHud();
  }

  public triggerRefuel() {
    this.audio.unlock();
    if (this.saveState.fuel >= 99.5) return;
    this.currentRefuelActive = true;
  }

  public instantRefuelFill() {
    const cost = Math.round((100 - this.saveState.fuel) * 1.6);
    if (cost <= 0) return;
    if (this.saveState.cash >= cost) {
      this.saveState.cash -= cost;
      this.saveState.fuel = 100;
      this.audio.playCash();
      this.callbacks.onSaveChange(structuredClone(this.saveState));
      this.emitHud();
    } else if (this.saveState.cash > 0) {
      const pct = this.saveState.cash / 1.6;
      this.saveState.fuel = Math.min(100, this.saveState.fuel + pct);
      this.saveState.cash = 0;
      this.audio.playCash();
      this.callbacks.onSaveChange(structuredClone(this.saveState));
      this.emitHud();
    }
  }

  private getProximityInfo() {
    let nearGasStation: string | null = null;
    for (const gs of GAS_STATIONS) {
      if (Math.hypot(this.px - gs.x, this.pz - gs.z) < 15) {
        nearGasStation = gs.name;
        break;
      }
    }
    const nearGarage = Math.hypot(this.px - GARAGE_POS.x, this.pz - GARAGE_POS.z) < GARAGE_POS.padRadius;
    let nearMission: HudSnapshot['nearMission'] = null;
    if (!this.activeMissionDef) {
      for (const m of MISSIONS) {
        if (Math.hypot(this.px - m.startX, this.pz - m.startZ) < 12) {
          nearMission = { id: m.id, title: m.title, reward: m.reward, type: m.type };
          break;
        }
      }
    }
    return { nearGasStation, nearGarage, nearMission };
  }

  private emitHud() {
    const speedKmh = Math.round(Math.hypot(this.vx, this.vz) * 3.6);
    const { nearGasStation, nearGarage, nearMission } = this.getProximityInfo();
    const autoLights =
      this.saveState.settings.headlightsAuto &&
      (this.isNightTime() || this.saveState.settings.weather === 'rain' || this.saveState.settings.weather === 'fog');

    let activeMission: ActiveMissionState | null = null;
    if (this.activeMissionDef) {
      const cp = this.activeMissionDef.checkpoints[Math.min(this.missionCpIndex, this.activeMissionDef.checkpoints.length - 1)];
      activeMission = {
        id: this.activeMissionDef.id,
        title: this.activeMissionDef.title,
        type: this.activeMissionDef.type,
        checkpointIndex: this.missionCpIndex,
        totalCheckpoints: this.activeMissionDef.checkpoints.length,
        elapsedSec: this.missionElapsed,
        timeRemainingSec: Math.max(0, this.activeMissionDef.parTimeSec - this.missionElapsed),
        distanceToNext: Math.round(Math.hypot(this.px - cp.x, this.pz - cp.z)),
        position: this.activeMissionDef.type === 'race' ? this.getRacePosition() : undefined,
        totalRacers: this.activeMissionDef.type === 'race' ? this.rivals.length + 1 : undefined,
        reward: this.activeMissionDef.reward,
      };
    }

    this.callbacks.onHudUpdate({
      speedKmh,
      rpm: this.rpm,
      gear: this.gear,
      fuel: this.saveState.fuel,
      nitro: this.nitro,
      isNitroActive: this.isNitroActive,
      isDrifting: this.isDrifting,
      isBraking: this.isBraking,
      headlightsOn: this.manualHeadlights || autoLights,
      cameraMode: this.cameraMode,
      weather: this.saveState.settings.weather,
      timeOfDay: this.saveState.settings.timeOfDay,
      cash: this.saveState.cash,
      activeCarName: this.carSpec.name,
      district: getDistrictName(this.px, this.pz),
      nearGasStation,
      nearGarage,
      nearMission,
      refuelCostPerPct: 1.6,
      isRefueling: this.currentRefuelActive,
      activeMission,
      playerX: this.px,
      playerZ: this.pz,
      playerHeading: this.heading,
      waypoint: this.waypoint,
      totalDistanceKm: this.saveState.totalDistanceKm,
      lowFuelWarning: this.saveState.fuel < 18,
      roadBonusMeters: Math.min(500, Math.round(this.roadRewardDistM)),
    });
  }

  /** High-DPI 2D mini-map renderer directly driven from engine state */
  public renderMiniMap(canvas: HTMLCanvasElement, rotate = true) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const scale = 0.56; // pixels per world meter

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0d141f';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h / 2);
    if (rotate) {
      ctx.rotate(this.heading);
    }
    ctx.scale(scale, scale);
    ctx.translate(-this.px, -this.pz);

    // Bay water
    ctx.fillStyle = '#164e63';
    ctx.fillRect(-105, 320, 210, 260);
    ctx.fillRect(-350, 410, 700, 180);

    // Central park green
    ctx.fillStyle = '#23422b';
    ctx.fillRect(-105, -105, 210, 90);

    // Building blocks (subtle silhouette)
    ctx.fillStyle = '#1f2937';
    for (const b of this.layout.buildings) {
      ctx.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
    }

    // Roads
    ctx.fillStyle = '#334155';
    for (const r of ROAD_COORDS) {
      ctx.fillRect(r - 11, -371, 22, 742);
      ctx.fillRect(-371, r - 11, 742, 22);
    }
    // Bridge highlight
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-150, BRIDGE_Z - 11, 300, 22);
    // Tunnel highlight
    ctx.fillStyle = '#475569';
    ctx.fillRect(-TUNNEL_HALF_LEN, TUNNEL_Z - 12, TUNNEL_HALF_LEN * 2, 24);

    // Gas stations (emerald)
    for (const gs of GAS_STATIONS) {
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(gs.x, gs.z, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    // Garage (amber square)
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(GARAGE_POS.x - 10, GARAGE_POS.z - 10, 20, 20);

    // Traffic dots
    ctx.fillStyle = 'rgba(226,232,240,0.6)';
    for (const tc of this.traffic) {
      ctx.fillRect(tc.x - 3, tc.z - 3, 6, 6);
    }

    // Active mission route & checkpoint
    if (this.activeMissionDef) {
      ctx.strokeStyle = 'rgba(245,158,11,0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(this.px, this.pz);
      for (let i = this.missionCpIndex; i < this.activeMissionDef.checkpoints.length; i++) {
        const cp = this.activeMissionDef.checkpoints[i];
        ctx.lineTo(cp.x, cp.z);
      }
      ctx.stroke();

      const nextCp = this.activeMissionDef.checkpoints[Math.min(this.missionCpIndex, this.activeMissionDef.checkpoints.length - 1)];
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(nextCp.x, nextCp.z, 14, 0, Math.PI * 2);
      ctx.fill();

      // Rivals
      ctx.fillStyle = '#ef4444';
      for (const r of this.rivals) {
        ctx.beginPath();
        ctx.arc(r.x, r.z, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (this.waypoint) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(this.px, this.pz);
      ctx.lineTo(this.waypoint.x, this.waypoint.z);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(this.waypoint.x, this.waypoint.z, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Player chevron arrow
    ctx.save();
    ctx.translate(w / 2, h / 2);
    if (!rotate) {
      ctx.rotate(-this.heading);
    }
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private handleResize() {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (e.repeat && ['KeyC', 'Escape', 'KeyE', 'KeyF', 'KeyR', 'KeyQ', 'KeyX'].includes(e.code)) return;
    this.keys.add(e.code);

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && this.screen === 'playing') {
      e.preventDefault();
    }

    if (this.screen === 'playing') {
      if (e.code === 'KeyC') this.cycleCamera();
      else if (e.code === 'KeyL' || e.code === 'KeyF') {
        const { nearGasStation } = this.getProximityInfo();
        if (e.code === 'KeyF' && nearGasStation) {
          this.triggerRefuel();
        } else {
          this.toggleHeadlights();
        }
      } else if (e.code === 'KeyR') {
        this.resetCarOnRoad();
      } else if (e.code === 'KeyQ') {
        this.shiftGear(-1);
      } else if (e.code === 'KeyX') {
        this.shiftGear(1);
      } else if (e.code === 'KeyE') {
        const info = this.getProximityInfo();
        if (info.nearGarage) this.callbacks.onInteract('garage');
        else if (info.nearGasStation) this.callbacks.onInteract('gas', info.nearGasStation);
        else if (info.nearMission) this.callbacks.onInteract('mission', info.nearMission.id);
      } else if (e.code === 'Escape') {
        this.setScreen('paused');
      }
    } else if (this.screen === 'paused' && e.code === 'Escape') {
      this.setScreen('playing');
    }
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.code);
  }

  private handlePointerDown(e: PointerEvent) {
    if (this.screen === 'garage') {
      this.garageDragging = true;
      this.garageLastPointer = { x: e.clientX, y: e.clientY };
    } else if (this.screen === 'playing' && this.cameraMode === 'orbit') {
      this.freeOrbitDragging = true;
      this.garageLastPointer = { x: e.clientX, y: e.clientY };
    }
  }

  private handlePointerMove(e: PointerEvent) {
    const sens = this.saveState.settings.cameraSensitivity;
    if (this.garageDragging) {
      const dx = e.clientX - this.garageLastPointer.x;
      const dy = e.clientY - this.garageLastPointer.y;
      this.garageLastPointer = { x: e.clientX, y: e.clientY };
      this.garageOrbitYaw -= dx * 0.008 * sens;
      this.garageOrbitPitch = THREE.MathUtils.clamp(this.garageOrbitPitch + dy * 0.005 * sens, 0.08, 0.65);
    } else if (this.freeOrbitDragging) {
      const dx = e.clientX - this.garageLastPointer.x;
      const dy = e.clientY - this.garageLastPointer.y;
      this.garageLastPointer = { x: e.clientX, y: e.clientY };
      this.orbitYaw -= dx * 0.008 * sens;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.006 * sens, 0.08, 1.0);
    }
  }

  private handlePointerUp() {
    this.garageDragging = false;
    this.freeOrbitDragging = false;
  }

  private handleContextLost(e: Event) {
    e.preventDefault();
    this.callbacks.onWebglError('WebGL rendering context was lost. Please reload or restore graphics acceleration.');
  }

  private handleContextRestored() {
    this.callbacks.onWebglError('');
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.renderer?.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.renderer?.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer?.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.audio.dispose();
    this.textures?.dispose();
    this.renderer?.dispose();
  }
}
