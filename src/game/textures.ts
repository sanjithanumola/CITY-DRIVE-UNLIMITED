import * as THREE from 'three';

export interface FacadeTextureSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface ProceduralTextureLibrary {
  asphalt: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  garageFloor: THREE.CanvasTexture;
  facades: {
    skyscraper: FacadeTextureSet;
    tower: FacadeTextureSet;
    commercial: FacadeTextureSet;
    residential: FacadeTextureSet;
  };
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(tex: THREE.CanvasTexture, isColor: boolean, maxAniso: number, repeatX = 1, repeatY = 1) {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltTextures(maxAniso: number) {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const [r, rctx] = makeCanvas(size, size);

  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, size, size);

  // Subtle aggregate grain
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 30 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
    const rv = 155 + Math.floor(Math.random() * 80);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);
  }

  // Slight darker tire wear tracks in the two lanes
  ctx.fillStyle = 'rgba(12,14,18,0.28)';
  ctx.fillRect(size * 0.18, 0, size * 0.18, size);
  ctx.fillRect(size * 0.64, 0, size * 0.18, size);
  rctx.fillStyle = 'rgba(120,120,120,0.45)';
  rctx.fillRect(size * 0.18, 0, size * 0.18, size);
  rctx.fillRect(size * 0.64, 0, size * 0.18, size);

  // Solid edge lines (white)
  ctx.fillStyle = 'rgba(225,230,235,0.85)';
  ctx.fillRect(14, 0, 7, size);
  ctx.fillRect(size - 21, 0, 7, size);

  // Double amber center line
  ctx.fillStyle = 'rgba(235,176,54,0.88)';
  ctx.fillRect(size / 2 - 8, 0, 5, size);
  ctx.fillRect(size / 2 + 3, 0, 5, size);

  // Dashed lane divider (if 4-lane visual feel)
  ctx.fillStyle = 'rgba(225,230,235,0.5)';
  for (let y = 18; y < size; y += 96) {
    ctx.fillRect(size * 0.27, y, 4, 46);
    ctx.fillRect(size * 0.73, y, 4, 46);
  }

  return {
    asphalt: configureTex(new THREE.CanvasTexture(c), true, maxAniso),
    asphaltRoughness: configureTex(new THREE.CanvasTexture(r), false, maxAniso),
  };
}

function createSidewalkTexture(maxAniso: number) {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#969da6';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) {
    const v = 135 + Math.floor(Math.random() * 35);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  ctx.strokeStyle = 'rgba(55,62,72,0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    const p = (i * size) / 4;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }
  return configureTex(new THREE.CanvasTexture(c), true, maxAniso, 1, 1);
}

function createGrassTexture(maxAniso: number) {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#3d5e37';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const g = 78 + Math.floor(Math.random() * 44);
    const r = Math.floor(g * 0.62 + Math.random() * 14);
    const b = Math.floor(g * 0.48 + Math.random() * 10);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 3, 3);
  }
  return configureTex(new THREE.CanvasTexture(c), true, maxAniso, 28, 28);
}

function createContactShadowTexture() {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(0,0,0,0.78)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.38)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGarageFloorTexture(maxAniso: number) {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#1b2029';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const v = 22 + Math.floor(Math.random() * 16);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const p = (i * size) / 4;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }
  return configureTex(new THREE.CanvasTexture(c), true, maxAniso, 6, 6);
}

function createFacadeSet(
  maxAniso: number,
  style: 'skyscraper' | 'tower' | 'commercial' | 'residential'
): FacadeTextureSet {
  const w = 256;
  const h = 512;
  const [dc, dctx] = makeCanvas(w, h);
  const [ec, ectx] = makeCanvas(w, h);
  const [rc, rctx] = makeCanvas(w, h);

  // Base wall color
  dctx.fillStyle =
    style === 'skyscraper'
      ? '#4a5568'
      : style === 'tower'
        ? '#5b6778'
        : style === 'commercial'
          ? '#a8aeb8'
          : '#d1c8bc';
  dctx.fillRect(0, 0, w, h);

  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  rctx.fillStyle = style === 'skyscraper' || style === 'tower' ? '#a0a0a0' : '#d8d8d8';
  rctx.fillRect(0, 0, w, h);

  const cols = style === 'skyscraper' ? 8 : style === 'tower' ? 6 : style === 'commercial' ? 5 : 4;
  const rows = style === 'skyscraper' ? 20 : style === 'tower' ? 16 : style === 'commercial' ? 8 : 6;
  const cellW = w / cols;
  const cellH = h / rows;

  const padX = style === 'skyscraper' ? 3 : style === 'tower' ? 5 : 7;
  const padY = style === 'skyscraper' ? 4 : style === 'tower' ? 6 : 10;

  let seed = style.length * 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let row = 0; row < rows; row++) {
    // Subtle floor band
    dctx.fillStyle = 'rgba(0,0,0,0.14)';
    dctx.fillRect(0, row * cellH, w, 2);

    const floorLitChance = style === 'commercial' && row === rows - 1 ? 0.8 : 0.34;

    for (let col = 0; col < cols; col++) {
      const wx = col * cellW + padX;
      const wy = row * cellH + padY;
      const ww = cellW - padX * 2;
      const wh = cellH - padY * 2;

      const lit = rand() < floorLitChance;
      const warm = rand() > 0.3;

      // Reflective dark window glass
      if (style === 'skyscraper' || style === 'tower') {
        const g = dctx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, '#1e334a');
        g.addColorStop(0.55, '#2b4764');
        g.addColorStop(1, '#142233');
        dctx.fillStyle = g;
      } else {
        dctx.fillStyle = '#243242';
      }
      dctx.fillRect(wx, wy, ww, wh);

      // Glossy glass roughness
      rctx.fillStyle = '#222222';
      rctx.fillRect(wx, wy, ww, wh);

      // Emissive window light for dusk/night
      if (lit) {
        ectx.fillStyle = warm ? (rand() > 0.5 ? '#ffd48a' : '#f7ba63') : '#b8e1ff';
        ectx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
      }
    }
  }

  return {
    map: configureTex(new THREE.CanvasTexture(dc), true, maxAniso),
    emissiveMap: configureTex(new THREE.CanvasTexture(ec), true, maxAniso),
    roughnessMap: configureTex(new THREE.CanvasTexture(rc), false, maxAniso),
  };
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureLibrary {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const { asphalt, asphaltRoughness } = createAsphaltTextures(maxAniso);
  const sidewalk = createSidewalkTexture(maxAniso);
  const grass = createGrassTexture(maxAniso);
  const contactShadow = createContactShadowTexture();
  const garageFloor = createGarageFloorTexture(maxAniso);

  const facades = {
    skyscraper: createFacadeSet(maxAniso, 'skyscraper'),
    tower: createFacadeSet(maxAniso, 'tower'),
    commercial: createFacadeSet(maxAniso, 'commercial'),
    residential: createFacadeSet(maxAniso, 'residential'),
  };

  return {
    asphalt,
    asphaltRoughness,
    sidewalk,
    grass,
    contactShadow,
    garageFloor,
    facades,
    dispose: () => {
      asphalt.dispose();
      asphaltRoughness.dispose();
      sidewalk.dispose();
      grass.dispose();
      contactShadow.dispose();
      garageFloor.dispose();
      Object.values(facades).forEach((f) => {
        f.map.dispose();
        f.emissiveMap.dispose();
        f.roughnessMap.dispose();
      });
    },
  };
}
