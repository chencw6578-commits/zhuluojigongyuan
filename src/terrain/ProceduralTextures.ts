import * as THREE from 'three';
import { ProceduralNoise } from './Noise';

export interface TerrainTexturePack {
  sandAlbedo: THREE.DataTexture;
  jungleAlbedo: THREE.DataTexture;
  basaltAlbedo: THREE.DataTexture;
  volcanicAlbedo: THREE.DataTexture;
  meadowAlbedo: THREE.DataTexture;
  detailNormal: THREE.DataTexture;
  dispose: () => void;
}

function tileableNoise(noise: ProceduralNoise, u: number, v: number, scale: number, seedOffset: number): number {
  // Periodic torus mapping in 2D slices approximates seamless tiling cleanly
  const a = u * Math.PI * 2;
  const b = v * Math.PI * 2;
  const x = Math.cos(a) * scale + Math.sin(b) * (scale * 0.35) + seedOffset;
  const y = Math.sin(a) * scale + Math.cos(b) * (scale * 0.35) + seedOffset * 0.7;
  return noise.fbm(x, y, 4);
}

function makeSeamlessTexture(
  size: number,
  maxAniso: number,
  isColor: boolean,
  sampler: (u: number, v: number, i: number, j: number) => [number, number, number, number],
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    const v = j / size;
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const [r, g, b, a] = sampler(u, v, i, j);
      const idx = (j * size + i) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

export function createTerrainTexturePack(maxAnisotropy: number): TerrainTexturePack {
  const size = 256;
  const noise = new ProceduralNoise(7731);
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Coastal Sand (warm golden + black volcanic mineral flecks)
  const sandAlbedo = makeSeamlessTexture(size, aniso, true, (u, v) => {
    const ripple = Math.sin(u * Math.PI * 16 + tileableNoise(noise, u, v, 2.2, 1) * 3.0) * 0.5 + 0.5;
    const grain = tileableNoise(noise, u, v, 7.5, 4.2);
    const fleck = noise.noise2D(u * 64, v * 64);
    const baseR = 204 + ripple * 16 + grain * 22 - (fleck > 0.25 ? 36 : 0);
    const baseG = 182 + ripple * 14 + grain * 18 - (fleck > 0.25 ? 34 : 0);
    const baseB = 136 + ripple * 10 + grain * 15 - (fleck > 0.25 ? 28 : 0);
    return [baseR, baseG, baseB, 255];
  });

  // 2. Jungle Humus & Moss
  const jungleAlbedo = makeSeamlessTexture(size, aniso, true, (u, v) => {
    const n1 = tileableNoise(noise, u, v, 3.4, 12.1);
    const n2 = tileableNoise(noise, u, v, 8.2, 23.4);
    const moss = Math.max(0, Math.min(1, 0.5 + n1 * 0.9));
    const r = 38 + moss * 24 + n2 * 18;
    const g = 68 + moss * 46 + n2 * 24;
    const b = 32 + moss * 14 + n2 * 12;
    return [r, g, b, 255];
  });

  // 3. Weathered Basalt Cliff (columnar strata + lichen streaks)
  const basaltAlbedo = makeSeamlessTexture(size, aniso, true, (u, v) => {
    const strata = Math.sin(v * Math.PI * 14 + tileableNoise(noise, u, v, 2.5, 31) * 2.4);
    const cracks = Math.abs(tileableNoise(noise, u, v, 6.0, 44));
    const shade = 74 + strata * 16 - cracks * 32;
    return [shade * 0.96, shade * 0.98, shade * 1.04, 255];
  });

  // 4. Volcanic Ash & Sulfur Crust
  const volcanicAlbedo = makeSeamlessTexture(size, aniso, true, (u, v) => {
    const ash = tileableNoise(noise, u, v, 4.5, 57);
    const sulfur = Math.max(0, tileableNoise(noise, u, v, 2.8, 71) - 0.12);
    const r = 46 + ash * 22 + sulfur * 145;
    const g = 42 + ash * 18 + sulfur * 122;
    const b = 40 + ash * 16 + sulfur * 18;
    return [r, g, b, 255];
  });

  // 5. Highland Meadow Grass
  const meadowAlbedo = makeSeamlessTexture(size, aniso, true, (u, v) => {
    const blade = tileableNoise(noise, u, v, 6.8, 88);
    const patch = tileableNoise(noise, u, v, 2.4, 96);
    const r = 74 + patch * 28 + blade * 16;
    const g = 108 + patch * 32 + blade * 24;
    const b = 48 + patch * 14 + blade * 12;
    return [r, g, b, 255];
  });

  // 6. Linear Data Normal Map (for micro rock/soil relief)
  const heights = new Float32Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      heights[j * size + i] =
        tileableNoise(noise, u, v, 5.5, 105) * 0.65 +
        tileableNoise(noise, u, v, 11.0, 120) * 0.35;
    }
  }
  const detailNormal = makeSeamlessTexture(size, aniso, false, (_u, _v, i, j) => {
    const iL = (i - 1 + size) % size;
    const iR = (i + 1) % size;
    const jD = (j - 1 + size) % size;
    const jU = (j + 1) % size;
    const dx = (heights[j * size + iR] - heights[j * size + iL]) * 3.4;
    const dy = (heights[jU * size + i] - heights[jD * size + i]) * 3.4;
    const len = Math.hypot(dx, dy, 1.0);
    const nx = (-dx / len) * 0.5 + 0.5;
    const ny = (-dy / len) * 0.5 + 0.5;
    const nz = (1.0 / len) * 0.5 + 0.5;
    return [nx * 255, ny * 255, nz * 255, 255];
  });

  return {
    sandAlbedo,
    jungleAlbedo,
    basaltAlbedo,
    volcanicAlbedo,
    meadowAlbedo,
    detailNormal,
    dispose: () => {
      sandAlbedo.dispose();
      jungleAlbedo.dispose();
      basaltAlbedo.dispose();
      volcanicAlbedo.dispose();
      meadowAlbedo.dispose();
      detailNormal.dispose();
    },
  };
}
