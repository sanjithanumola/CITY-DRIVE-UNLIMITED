import * as THREE from 'three';
import type { CarCustomization, CarSpec, RimStyle, SpoilerStyle } from './types';

export interface PlayerCarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelPivots: [THREE.Group, THREE.Group]; // FL, FR steering pivots
  wheelMeshes: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]; // FL, FR, RL, RR spin groups
  steeringWheel: THREE.Group;
  paintMaterial: THREE.MeshPhysicalMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Group;
  nitroFlames: THREE.Group;
  spoilerGroup: THREE.Group;
  shadowPlane: THREE.Mesh;
  cockpitOffset: THREE.Vector3;
  hoodOffset: THREE.Vector3;
  setLights: (headlightsOn: boolean, braking: boolean, reversing: boolean) => void;
  setNitro: (active: boolean, t: number) => void;
  setRimStyle: (style: RimStyle) => void;
  setSpoiler: (style: SpoilerStyle) => void;
  setColor: (hex: string) => void;
}

function buildRimGroup(radius: number, width: number, style: RimStyle): THREE.Group {
  const rim = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: style === 'turbo' ? '#2f3640' : '#d8dde6',
    metalness: 0.92,
    roughness: style === 'turbo' ? 0.28 : 0.18,
  });
  const rimR = radius * 0.67;

  // Outer barrel ring
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(rimR, rimR * 0.09, 8, 22),
    metalMat
  );
  ring.rotation.y = Math.PI / 2;
  rim.add(ring);

  // Center hub
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.24, rimR * 0.24, width * 0.88, 12),
    metalMat
  );
  hub.rotation.z = Math.PI / 2;
  rim.add(hub);

  const spokeCount = style === 'spoke' ? 5 : style === 'mesh' ? 10 : 8;
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(
        width * 0.12,
        rimR * (style === 'mesh' ? 1.75 : 0.9),
        rimR * (style === 'turbo' ? 0.24 : style === 'spoke' ? 0.18 : 0.09)
      ),
      metalMat
    );
    const rOff = style === 'mesh' ? 0 : rimR * 0.45;
    spoke.position.set(width * 0.34, Math.sin(a) * rOff, Math.cos(a) * rOff);
    spoke.rotation.x = a + (style === 'turbo' ? 0.42 : 0);
    rim.add(spoke);
  }

  return rim;
}

function buildWheelUnit(radius: number, width: number, style: RimStyle): { spinGroup: THREE.Group; replaceRim: (s: RimStyle) => void } {
  const spinGroup = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#17191d',
    roughness: 0.88,
    metalness: 0.04,
  });

  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 24),
    tireMat
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  tire.receiveShadow = true;
  spinGroup.add(tire);

  // Subtle sidewall torus bevel
  const sidewallMat = new THREE.MeshStandardMaterial({ color: '#1f2329', roughness: 0.78 });
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.8, radius * 0.19, 8, 22),
      sidewallMat
    );
    wall.rotation.y = Math.PI / 2;
    wall.position.x = side * (width * 0.28);
    spinGroup.add(wall);
  }

  // Brake rotor disc inside wheel
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width * 0.16, 18),
    new THREE.MeshStandardMaterial({ color: '#6b7280', metalness: 0.85, roughness: 0.38 })
  );
  rotor.rotation.z = Math.PI / 2;
  spinGroup.add(rotor);

  let rimLeft = buildRimGroup(radius, width, style);
  rimLeft.position.x = -width * 0.05;
  let rimRight = buildRimGroup(radius, width, style);
  rimRight.rotation.y = Math.PI;
  rimRight.position.x = width * 0.05;
  spinGroup.add(rimLeft, rimRight);

  const replaceRim = (newStyle: RimStyle) => {
    spinGroup.remove(rimLeft, rimRight);
    rimLeft = buildRimGroup(radius, width, newStyle);
    rimLeft.position.x = -width * 0.05;
    rimRight = buildRimGroup(radius, width, newStyle);
    rimRight.rotation.y = Math.PI;
    rimRight.position.x = width * 0.05;
    spinGroup.add(rimLeft, rimRight);
  };

  return { spinGroup, replaceRim };
}

function buildSpoilerMesh(style: SpoilerStyle, spec: CarSpec, paintMat: THREE.Material, carbonMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  if (style === 'none') return g;

  const rearZ = spec.length * 0.45;
  const deckY = spec.groundClearance + spec.bodyHeight * 0.96;

  if (style === 'lip') {
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.82, 0.09, 0.22),
      paintMat
    );
    lip.position.set(0, deckY + 0.04, rearZ);
    lip.rotation.x = -0.35;
    lip.castShadow = true;
    g.add(lip);
  } else if (style === 'gt') {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.92, 0.06, 0.34),
      carbonMat
    );
    blade.position.set(0, deckY + 0.28, rearZ + 0.06);
    blade.rotation.x = -0.1;
    blade.castShadow = true;
    g.add(blade);
    for (const sx of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.18), carbonMat);
      pylon.position.set(sx * spec.width * 0.28, deckY + 0.14, rearZ + 0.02);
      g.add(pylon);
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.4), paintMat);
      endplate.position.set(sx * spec.width * 0.46, deckY + 0.28, rearZ + 0.06);
      g.add(endplate);
    }
  } else if (style === 'wing') {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 1.04, 0.07, 0.44),
      carbonMat
    );
    blade.position.set(0, deckY + 0.42, rearZ + 0.14);
    blade.rotation.x = -0.14;
    blade.castShadow = true;
    g.add(blade);
    for (const sx of [-1, 1]) {
      const swan = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.45, 0.22), carbonMat);
      swan.position.set(sx * spec.width * 0.32, deckY + 0.21, rearZ + 0.06);
      swan.rotation.x = 0.2;
      g.add(swan);
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.56), paintMat);
      endplate.position.set(sx * spec.width * 0.52, deckY + 0.42, rearZ + 0.14);
      g.add(endplate);
    }
  }
  return g;
}

/**
 * Generates a side-profile silhouette shape extruded along X for crisp automotive bodywork.
 * Local X of Shape maps to car Z (front is -halfL, rear is +halfL after rotateY).
 */
function createCarBodyGeometry(spec: CarSpec): THREE.ExtrudeGeometry {
  const halfL = spec.length / 2;
  const bh = spec.bodyHeight;
  const shape = new THREE.Shape();

  if (spec.category === 'suv') {
    shape.moveTo(-halfL, 0.02);
    shape.lineTo(halfL, 0.02);
    shape.lineTo(halfL, bh * 0.88);
    shape.lineTo(halfL - 0.14, bh * 0.96);
    shape.lineTo(-halfL * 0.44, bh);
    shape.lineTo(-halfL + 0.2, bh * 0.86);
    shape.lineTo(-halfL, bh * 0.52);
    shape.closePath();
  } else if (spec.category === 'muscle') {
    shape.moveTo(-halfL, 0.02);
    shape.lineTo(halfL, 0.02);
    shape.lineTo(halfL, bh * 0.88);
    shape.lineTo(halfL - 0.22, bh);
    shape.lineTo(-halfL * 0.36, bh * 0.98);
    shape.lineTo(-halfL + 0.18, bh * 0.84);
    shape.lineTo(-halfL, bh * 0.42);
    shape.closePath();
  } else if (spec.category === 'supercar' || spec.category === 'hypercar') {
    shape.moveTo(-halfL, 0.0);
    shape.lineTo(halfL, 0.04);
    shape.lineTo(halfL, bh * 0.92);
    shape.lineTo(halfL - 0.28, bh * 1.04);
    shape.lineTo(-halfL * 0.22, bh * 0.98);
    shape.lineTo(-halfL + 0.45, bh * 0.68);
    shape.lineTo(-halfL, bh * 0.28);
    shape.closePath();
  } else {
    // Sports coupe
    shape.moveTo(-halfL, 0.01);
    shape.lineTo(halfL, 0.03);
    shape.lineTo(halfL, bh * 0.9);
    shape.lineTo(halfL - 0.24, bh * 0.98);
    shape.lineTo(-halfL * 0.34, bh * 0.96);
    shape.lineTo(-halfL + 0.28, bh * 0.78);
    shape.lineTo(-halfL, bh * 0.34);
    shape.closePath();
  }

  const bevel = 0.09;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: spec.width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 3,
    curveSegments: 8,
  });
  // Rotate so shape X runs along +Z (wait: -halfL becomes -Z front after -PI/2 around Y)
  geo.center();
  geo.rotateY(Math.PI / 2);
  // Ensure front nose is at -Z (rotateY(PI/2) maps +X -> -Z, so flip sign using -PI/2!)
  geo.rotateY(Math.PI);
  return geo;
}

function createCabinGeometry(spec: CarSpec): THREE.ExtrudeGeometry {
  const halfL = spec.length / 2;
  const ch = spec.cabinHeight;
  const shape = new THREE.Shape();

  if (spec.category === 'suv') {
    shape.moveTo(-halfL * 0.42, 0);
    shape.lineTo(halfL * 0.9, 0);
    shape.lineTo(halfL * 0.84, ch * 0.96);
    shape.lineTo(-halfL * 0.22, ch);
    shape.closePath();
  } else if (spec.category === 'muscle') {
    shape.moveTo(-halfL * 0.3, 0);
    shape.lineTo(halfL * 0.76, 0);
    shape.lineTo(halfL * 0.44, ch * 0.94);
    shape.lineTo(-halfL * 0.05, ch);
    shape.closePath();
  } else if (spec.category === 'supercar' || spec.category === 'hypercar') {
    shape.moveTo(-halfL * 0.56, 0);
    shape.lineTo(halfL * 0.56, 0);
    shape.lineTo(halfL * 0.22, ch * 0.95);
    shape.lineTo(-halfL * 0.24, ch);
    shape.closePath();
  } else {
    shape.moveTo(-halfL * 0.42, 0);
    shape.lineTo(halfL * 0.68, 0);
    shape.lineTo(halfL * 0.34, ch * 0.96);
    shape.lineTo(-halfL * 0.14, ch);
    shape.closePath();
  }

  const bevel = 0.07;
  const cabWidth = spec.width * (spec.category === 'suv' ? 0.84 : 0.76);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: cabWidth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.65,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateY(-Math.PI / 2);
  return geo;
}

export function buildPlayerCar(
  spec: CarSpec,
  customization: CarCustomization,
  shadowTex: THREE.Texture
): PlayerCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(customization.color),
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0e1726',
    metalness: 0.1,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.78,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: '#1b1f26',
    roughness: 0.42,
    metalness: 0.38,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: '#12151b',
    roughness: 0.7,
    metalness: 0.15,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.96,
    roughness: 0.12,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    roughness: 0.35,
    metalness: 0.45,
  });

  // 1. Primary sculpted body shell
  const bodyGeo = createCarBodyGeometry(spec);
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMaterial);
  bodyMesh.position.y = spec.groundClearance + spec.bodyHeight * 0.5;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);

  // 2. Front splitter & side skirts (accent lower trim)
  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.98, 0.08, 0.42),
    carbonMat
  );
  splitter.position.set(0, spec.groundClearance + 0.04, -spec.length * 0.46);
  bodyGroup.add(splitter);

  for (const sx of [-1, 1]) {
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.12, spec.wheelbase * 0.72),
      carbonMat
    );
    skirt.position.set(sx * (spec.width * 0.47), spec.groundClearance + 0.06, 0);
    bodyGroup.add(skirt);
  }

  // 3. Rear diffuser
  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.84, 0.2, 0.34),
    trimMat
  );
  diffuser.position.set(0, spec.groundClearance + 0.14, spec.length * 0.47);
  bodyGroup.add(diffuser);

  // 4. Front grille intake
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.56, spec.bodyHeight * 0.28, 0.1),
    trimMat
  );
  grille.position.set(0, spec.groundClearance + spec.bodyHeight * 0.3, -spec.length * 0.495);
  bodyGroup.add(grille);

  // 5. Cabin canopy glass
  const cabGeo = createCabinGeometry(spec);
  const cabMesh = new THREE.Mesh(cabGeo, glassMat);
  const cabZ = spec.category === 'suv' ? 0.28 : spec.category === 'muscle' ? 0.24 : 0.12;
  cabMesh.position.set(0, spec.groundClearance + spec.bodyHeight + spec.cabinHeight * 0.42, cabZ);
  cabMesh.castShadow = true;
  bodyGroup.add(cabMesh);

  // Roof cap painted for realistic contrast against windshield
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(
      spec.width * (spec.category === 'suv' ? 0.78 : 0.66),
      0.06,
      spec.length * (spec.category === 'suv' ? 0.44 : 0.24)
    ),
    spec.category === 'hypercar' ? carbonMat : paintMaterial
  );
  roofCap.position.set(
    0,
    spec.groundClearance + spec.bodyHeight + spec.cabinHeight * 0.9,
    cabZ + (spec.category === 'suv' ? 0.25 : 0.1)
  );
  bodyGroup.add(roofCap);

  // 6. Side mirrors
  for (const sx of [-1, 1]) {
    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.08), trimMat);
    mirrorStem.position.set(sx * (spec.width * 0.46), spec.groundClearance + spec.bodyHeight + 0.08, -spec.length * 0.16);
    bodyGroup.add(mirrorStem);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.14), paintMaterial);
    mirrorCap.position.set(sx * (spec.width * 0.54), spec.groundClearance + spec.bodyHeight + 0.11, -spec.length * 0.15);
    bodyGroup.add(mirrorCap);
  }

  // 7. Interior Cockpit (visible in first-person cockpit cam)
  const dash = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.72, 0.28, 0.42),
    trimMat
  );
  dash.position.set(0, spec.groundClearance + spec.bodyHeight + 0.06, -spec.length * 0.12);
  bodyGroup.add(dash);

  const gaugeScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.1),
    new THREE.MeshBasicMaterial({ color: '#0ea5e9' })
  );
  gaugeScreen.position.set(-0.34, spec.groundClearance + spec.bodyHeight + 0.15, -spec.length * 0.06);
  bodyGroup.add(gaugeScreen);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.34, spec.groundClearance + spec.bodyHeight + 0.14, 0.05);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 20), carbonMat);
  const wheelSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.02), chromeMat);
  steeringWheel.add(wheelRim, wheelSpoke);
  bodyGroup.add(steeringWheel);

  // 8. Headlights + volumetric night cones
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fff4d4',
    emissiveIntensity: 0.4,
    roughness: 0.1,
  });
  const headlightBeams = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff2cf',
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.1, 0.1),
      headlightMat
    );
    hl.position.set(
      sx * (spec.width * 0.34),
      spec.groundClearance + spec.bodyHeight * 0.62,
      -spec.length * 0.48
    );
    bodyGroup.add(hl);

    // Light cone forward along -Z
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.8, 16, 12, 1, true), beamMat);
    cone.rotation.x = Math.PI / 2 - 0.08;
    cone.position.set(
      sx * (spec.width * 0.34),
      spec.groundClearance + spec.bodyHeight * 0.55 - 0.5,
      -spec.length * 0.5 - 8.0
    );
    headlightBeams.add(cone);
  }
  headlightBeams.visible = false;
  bodyGroup.add(headlightBeams);

  // 9. Brake / Taillights & Reverse lights
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#7f1d1d',
    emissive: '#ef4444',
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: '#d1d5db',
    emissive: '#ffffff',
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  const tailBar = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.84, 0.09, 0.08),
    brakeLightMat
  );
  tailBar.position.set(0, spec.groundClearance + spec.bodyHeight * 0.7, spec.length * 0.485);
  bodyGroup.add(tailBar);

  for (const sx of [-1, 1]) {
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.08), reverseLightMat);
    rev.position.set(sx * spec.width * 0.22, spec.groundClearance + spec.bodyHeight * 0.56, spec.length * 0.49);
    bodyGroup.add(rev);
  }

  // 10. Exhaust pipes & Nitro flames
  const nitroFlames = new THREE.Group();
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const exhaustXs =
    spec.exhaustCount === 4
      ? [-0.52, -0.36, 0.36, 0.52]
      : spec.exhaustCount === 2
        ? [-0.46, 0.46]
        : [0.35];
  for (const ex of exhaustXs) {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.06, 0.28, 10),
      chromeMat
    );
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, spec.groundClearance + 0.14, spec.length * 0.5);
    bodyGroup.add(pipe);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.09, 1.35, 10), flameMat);
    flame.rotation.x = Math.PI / 2;
    flame.position.set(ex, spec.groundClearance + 0.14, spec.length * 0.5 + 0.7);
    nitroFlames.add(flame);
  }
  nitroFlames.visible = false;
  bodyGroup.add(nitroFlames);

  // 11. Spoiler
  let spoilerGroup = buildSpoilerMesh(customization.spoiler, spec, paintMaterial, carbonMat);
  bodyGroup.add(spoilerGroup);

  // 12. Wheels & Steering Pivots (grounded flush at y = wheelRadius)
  const frontZ = -spec.wheelbase * 0.5;
  const rearZ = spec.wheelbase * 0.5;
  const halfTrack = spec.trackWidth * 0.5;

  const flUnit = buildWheelUnit(spec.wheelRadius, spec.wheelWidth, customization.rimStyle);
  const frUnit = buildWheelUnit(spec.wheelRadius, spec.wheelWidth, customization.rimStyle);
  const rlUnit = buildWheelUnit(spec.wheelRadius, spec.wheelWidth, customization.rimStyle);
  const rrUnit = buildWheelUnit(spec.wheelRadius, spec.wheelWidth, customization.rimStyle);

  const flPivot = new THREE.Group();
  flPivot.position.set(-halfTrack, spec.wheelRadius, frontZ);
  flPivot.add(flUnit.spinGroup);

  const frPivot = new THREE.Group();
  frPivot.position.set(halfTrack, spec.wheelRadius, frontZ);
  frUnit.spinGroup.rotation.y = Math.PI;
  frPivot.add(frUnit.spinGroup);

  const rlGroup = rlUnit.spinGroup;
  rlGroup.position.set(-halfTrack, spec.wheelRadius, rearZ);

  const rrGroup = rrUnit.spinGroup;
  rrGroup.rotation.y = Math.PI;
  rrGroup.position.set(halfTrack, spec.wheelRadius, rearZ);

  // Brake calipers attached non-spinning
  for (const [px, pz, side] of [
    [-halfTrack, frontZ, -1],
    [halfTrack, frontZ, 1],
    [-halfTrack, rearZ, -1],
    [halfTrack, rearZ, 1],
  ] as const) {
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, spec.wheelRadius * 0.45, 0.16),
      caliperMat
    );
    caliper.position.set(px + side * 0.02, spec.wheelRadius + 0.02, pz + spec.wheelRadius * 0.34);
    bodyGroup.add(caliper);
  }

  root.add(flPivot, frPivot, rlGroup, rrGroup);

  // Contact shadow grounding plane
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.width * 1.48, spec.length * 1.32),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.04;
  root.add(shadowPlane);

  const cockpitOffset = new THREE.Vector3(
    -0.34,
    spec.groundClearance + spec.bodyHeight + spec.cabinHeight * 0.56,
    cabZ + 0.18
  );
  const hoodOffset = new THREE.Vector3(
    0,
    spec.groundClearance + spec.bodyHeight + 0.34,
    -spec.length * 0.14
  );

  return {
    root,
    bodyGroup,
    wheelPivots: [flPivot, frPivot],
    wheelMeshes: [flUnit.spinGroup, frUnit.spinGroup, rlGroup, rrGroup],
    steeringWheel,
    paintMaterial,
    headlightMat,
    brakeLightMat,
    reverseLightMat,
    headlightBeams,
    nitroFlames,
    spoilerGroup,
    shadowPlane,
    cockpitOffset,
    hoodOffset,
    setLights: (headlightsOn, braking, reversing) => {
      headlightMat.emissiveIntensity = headlightsOn ? 2.6 : 0.3;
      headlightBeams.visible = headlightsOn;
      brakeLightMat.emissiveIntensity = braking ? 3.2 : headlightsOn ? 1.1 : 0.35;
      reverseLightMat.emissiveIntensity = reversing ? 2.2 : 0;
    },
    setNitro: (active, t) => {
      nitroFlames.visible = active;
      if (active) {
        const s = 0.85 + Math.sin(t * 58) * 0.25;
        nitroFlames.children.forEach((child) => {
          child.scale.set(0.95, s, 0.95);
        });
      }
    },
    setRimStyle: (style) => {
      flUnit.replaceRim(style);
      frUnit.replaceRim(style);
      rlUnit.replaceRim(style);
      rrUnit.replaceRim(style);
    },
    setSpoiler: (style) => {
      bodyGroup.remove(spoilerGroup);
      spoilerGroup = buildSpoilerMesh(style, spec, paintMaterial, carbonMat);
      bodyGroup.add(spoilerGroup);
    },
    setColor: (hex) => {
      paintMaterial.color.set(hex);
    },
  };
}

/**
 * Simplified multi-part vehicle builder for AI Traffic & Race Rivals.
 */
export function buildTrafficVehicle(
  kind: 'sedan' | 'hatchback' | 'van' | 'taxi' | 'racer',
  colorHex: string,
  shadowTex: THREE.Texture
): { group: THREE.Group; headlights: THREE.MeshStandardMaterial; brakeLights: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const isVan = kind === 'van';
  const isHatch = kind === 'hatchback';
  const isRacer = kind === 'racer';
  const w = isVan ? 2.02 : isRacer ? 2.04 : 1.86;
  const l = isVan ? 4.9 : isHatch ? 3.9 : isRacer ? 4.5 : 4.35;
  const bh = isVan ? 1.35 : isRacer ? 0.58 : 0.68;
  const ch = isVan ? 0.55 : isRacer ? 0.46 : 0.56;
  const clear = 0.2;

  const paint = new THREE.MeshStandardMaterial({
    color: kind === 'taxi' ? '#eab308' : colorHex,
    metalness: isRacer ? 0.72 : 0.45,
    roughness: isRacer ? 0.22 : 0.38,
  });
  const glass = new THREE.MeshStandardMaterial({ color: '#172536', roughness: 0.12, metalness: 0.2 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#17191d', roughness: 0.9 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, bh, l), paint);
  body.position.y = clear + bh / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const cab = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.84, ch, isVan ? l * 0.78 : isHatch ? l * 0.62 : l * 0.52),
    glass
  );
  cab.position.set(0, clear + bh + ch / 2 - 0.04, isVan ? 0.2 : 0.15);
  group.add(cab);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.8, 0.08, isVan ? l * 0.75 : l * 0.42),
    paint
  );
  roof.position.set(0, clear + bh + ch - 0.04, isVan ? 0.2 : 0.15);
  group.add(roof);

  if (kind === 'taxi') {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.16, 0.22),
      new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#facc15', emissiveIntensity: 0.8 })
    );
    sign.position.set(0, clear + bh + ch + 0.08, 0.05);
    group.add(sign);
  }

  if (isRacer) {
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.96, 0.08, 0.34),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.35 })
    );
    wing.position.set(0, clear + bh + 0.32, l * 0.42);
    group.add(wing);
  }

  const wr = isVan ? 0.38 : 0.34;
  const wheelGeo = new THREE.CylinderGeometry(wr, wr, 0.26, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-w * 0.46, -l * 0.31],
    [w * 0.46, -l * 0.31],
    [-w * 0.46, l * 0.31],
    [w * 0.46, l * 0.31],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.position.set(wx, wr, wz);
    group.add(wheel);
  }

  const headlights = new THREE.MeshStandardMaterial({
    color: '#fff',
    emissive: '#fff3c4',
    emissiveIntensity: 0.3,
  });
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), headlights);
    hl.position.set(sx * w * 0.34, clear + bh * 0.62, -l * 0.5);
    group.add(hl);
  }

  const brakeLights = new THREE.MeshStandardMaterial({
    color: '#7f1d1d',
    emissive: '#ef4444',
    emissiveIntensity: 0.35,
  });
  const tl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.12, 0.08), brakeLights);
  tl.position.set(0, clear + bh * 0.65, l * 0.5);
  group.add(tl);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.4, l * 1.25),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.5 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  group.add(shadow);

  return { group, headlights, brakeLights };
}
