import * as THREE from 'three';
import { BiomeId, LandmarkWaypoint } from '../types/game';
import { ProceduralNoise } from './Noise';

export const WORLD_SIZE = 8192;
export const HALF_WORLD = WORLD_SIZE / 2;
export const GRID_RES = 512;
export const CELL_SIZE = WORLD_SIZE / (GRID_RES - 1);
export const MIN_HEIGHT = -95;
export const MAX_HEIGHT = 760;

export interface OutpostSite {
  id: string;
  name: string;
  englishName: string;
  x: number;
  z: number;
  y: number;
  radius: number;
  hasHelipad: boolean;
  hasTower: boolean;
  hasFences: boolean;
}

export interface WaterfallSite {
  id: string;
  topX: number;
  topY: number;
  topZ: number;
  bottomX: number;
  bottomY: number;
  bottomZ: number;
  width: number;
}

export interface SeaStackSite {
  x: number;
  z: number;
  y: number;
  radius: number;
  height: number;
  isArch: boolean;
  rotationY: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distSq2D(x1: number, z1: number, x2: number, z2: number): number {
  const dx = x1 - x2;
  const dz = z1 - z2;
  return dx * dx + dz * dz;
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): { dist: number; t: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
  const cx = ax + t * vx;
  const cz = az + t * vz;
  return { dist: Math.hypot(px - cx, pz - cz), t };
}

export class IslandData {
  public readonly heightField = new Float32Array(GRID_RES * GRID_RES);
  public readonly moistureField = new Float32Array(GRID_RES * GRID_RES);
  public readonly erosionField = new Float32Array(GRID_RES * GRID_RES);
  public readonly aoField = new Float32Array(GRID_RES * GRID_RES);
  public readonly terrainMapTexture: THREE.DataTexture;

  public readonly calderaCenter = new THREE.Vector2(180, -1620);
  public readonly lagoonCenter = new THREE.Vector2(1050, 1080);

  public readonly landmarks: LandmarkWaypoint[] = [];
  public readonly outposts: OutpostSite[] = [];
  public readonly waterfalls: WaterfallSite[] = [];
  public readonly seaStacks: SeaStackSite[] = [];

  private noise: ProceduralNoise;

  constructor() {
    this.noise = new ProceduralNoise(19930611);
    this.generateBaseGeology();
    this.runHydraulicErosion(18000);
    this.runThermalErosion(5);
    this.carveOutpostPads();
    this.computeAmbientOcclusionAndMoisture();
    this.populateLandmarksAndFeatures();
    this.terrainMapTexture = this.buildTerrainDataTexture();
  }

  private idx(gx: number, gz: number): number {
    return gz * GRID_RES + gx;
  }

  private worldToGrid(wx: number, wz: number): { gx: number; gz: number } {
    const gx = ((wx + HALF_WORLD) / WORLD_SIZE) * (GRID_RES - 1);
    const gz = ((wz + HALF_WORLD) / WORLD_SIZE) * (GRID_RES - 1);
    return { gx, gz };
  }

  private generateBaseGeology(): void {
    const calderaX = this.calderaCenter.x;
    const calderaZ = this.calderaCenter.y;
    const lagoonX = this.lagoonCenter.x;
    const lagoonZ = this.lagoonCenter.y;

    for (let gz = 0; gz < GRID_RES; gz++) {
      const wz = -HALF_WORLD + (gz / (GRID_RES - 1)) * WORLD_SIZE;
      for (let gx = 0; gx < GRID_RES; gx++) {
        const wx = -HALF_WORLD + (gx / (GRID_RES - 1)) * WORLD_SIZE;

        // Normalized coords for multi-scale noise
        const nx = wx / 1800;
        const nz = wz / 1800;

        // 1. Domain-warped organic island silhouette (elliptical + jagged headlands)
        const warpX = this.noise.fbm(nx * 0.85 + 2.1, nz * 0.85 + 5.7, 4) * 520;
        const warpZ = this.noise.fbm(nx * 0.85 + 9.4, nz * 0.85 + 1.3, 4) * 520;
        const dx = (wx + warpX) * 1.08;
        const dz = (wz + warpZ) * 0.86;
        const radial = Math.hypot(dx, dz);

        // Island radius ~ 2900m, drops smoothly into abyssal ocean beyond 3200m
        const coastMask = 1.0 - smoothstep(1900, 3250, radial);
        const shelfDrop = smoothstep(2850, 3850, radial);

        // Base continental ridge & plateau
        const warpDetail = this.noise.domainWarpedFbm(nx * 1.35, nz * 1.35, 0.55, 5);
        const ridged = this.noise.ridgedMultifractal(nx * 1.55 + 4.2, nz * 1.55 - 2.1, 5);

        let h = -78 * shelfDrop - 12 * (1 - coastMask);
        h += coastMask * (48 + warpDetail * 135 + ridged * 245);

        // Steep sea cliffs along northwest & west coastline
        const nwCliffMask = smoothstep(-200, -1800, wx) * smoothstep(600, -1400, wz);
        const cliffShelf = smoothstep(0.18, 0.42, coastMask);
        h += nwCliffMask * cliffShelf * 95;

        // 2. Zone 1: Active Caldera Peak (North)
        const cDist = Math.hypot(wx - calderaX, wz - calderaZ);
        if (cDist < 1350) {
          const coneT = 1.0 - smoothstep(180, 1280, cDist);
          const radialAngle = Math.atan2(wz - calderaZ, wx - calderaX);
          const radialFluting = this.noise.noise2D(Math.cos(radialAngle) * 3.5, Math.sin(radialAngle) * 3.5) * 34;
          const volcanoBody = Math.pow(coneT, 1.35) * (620 + radialFluting);
          h = Math.max(h, volcanoBody);

          // Crater rim & sunken caldera floor
          if (cDist < 340) {
            const craterFloor = smoothstep(330, 140, cDist);
            const rimNoise = this.noise.fbm(nx * 4.5, nz * 4.5, 3) * 26;
            h -= craterFloor * (310 + rimNoise);
          }
        }

        // 3. Zone 2: Basalt Canyons & Gorge (runs North-Central to South-Central)
        const canyonPath1 = distToSegment(wx, wz, 140, -1080, -80, -120);
        const canyonPath2 = distToSegment(wx, wz, -80, -120, 220, 560);
        const canyonMinDist = Math.min(canyonPath1.dist, canyonPath2.dist);
        const canyonMeander = this.noise.fbm(nx * 3.2, nz * 3.2, 3) * 95;
        const effectiveCanyonDist = Math.max(0, canyonMinDist + canyonMeander * 0.45);
        if (effectiveCanyonDist < 360) {
          const wallFactor = 1.0 - smoothstep(95, 340, effectiveCanyonDist);
          // Terraced basalt step profile
          const targetFloor = 38 + Math.max(0, (560 - wz) * 0.055);
          const carved = h * (1.0 - wallFactor * 0.86) + targetFloor * (wallFactor * 0.86);
          h = Math.min(h, carved);
        }

        // 4. Zone 3: Dense Canopy Jungle Basin (West-Central lush valley)
        const jungleDist = Math.hypot(wx + 880, wz - 120);
        if (jungleDist < 1100) {
          const jMask = 1.0 - smoothstep(250, 1100, jungleDist);
          const gentleFloor = 42 + this.noise.fbm(nx * 2.5, nz * 2.5, 4) * 44;
          h = THREE.MathUtils.lerp(h, Math.min(h, gentleFloor + 45), jMask * 0.55);
        }

        // 5. Zone 4: Inland Lagoon & Winding River Delta (South-East)
        // River channel from canyon exit (220, 560) -> (650, 820) -> Lagoon (1050, 1080) -> Sea (1950, 1750)
        const segA = distToSegment(wx, wz, 220, 560, 650, 820);
        const segB = distToSegment(wx, wz, 650, 820, lagoonX, lagoonZ);
        const segC = distToSegment(wx, wz, lagoonX, lagoonZ, 2150, 1920);
        const riverDist = Math.min(segA.dist, segB.dist, segC.dist);
        const riverWiggle = this.noise.fbm(nx * 5.0, nz * 5.0, 2) * 55;
        if (riverDist + riverWiggle * 0.35 < 240) {
          const rCut = 1.0 - smoothstep(65, 225, riverDist + riverWiggle * 0.35);
          h = THREE.MathUtils.lerp(h, -7.5, rCut * 0.92);
        }

        const lDist = Math.hypot(wx - lagoonX, wz - lagoonZ);
        if (lDist < 840) {
          const lagoonBowl = 1.0 - smoothstep(320, 820, lDist);
          const sandbarNoise = this.noise.fbm(nx * 6.5, nz * 6.5, 3);
          const lagoonDepth = -14.0 + Math.max(0, sandbarNoise) * 16.5;
          h = THREE.MathUtils.lerp(h, lagoonDepth, lagoonBowl * 0.94);
        }

        // Gently flatten southern golden beaches
        const southBeachMask = smoothstep(900, 2200, wz) * smoothstep(-1400, 600, wx);
        if (southBeachMask > 0 && h > -6 && h < 28) {
          h = THREE.MathUtils.lerp(h, 4.5 + this.noise.noise2D(nx * 8, nz * 8) * 3.5, southBeachMask * 0.45);
        }

        const i = this.idx(gx, gz);
        this.heightField[i] = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, h));
      }
    }
  }

  /**
   * Droplet-based Hydraulic Erosion to sculpt realistic dendritic gullies & alluvial fans
   */
  private runHydraulicErosion(dropletCount: number): void {
    const inertia = 0.14;
    const sedimentCapacityFactor = 4.2;
    const minSedimentCapacity = 0.01;
    const erodeSpeed = 0.28;
    const depositSpeed = 0.24;
    const evaporateSpeed = 0.018;
    const gravity = 4.0;
    const maxLifetime = 42;

    // Deterministic PRNG for repeatable island geology
    let seed = 424242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let d = 0; d < dropletCount; d++) {
      let posX = 48 + rand() * (GRID_RES - 96);
      let posY = 48 + rand() * (GRID_RES - 96);
      let dirX = 0;
      let dirY = 0;
      let speed = 1;
      let water = 1;
      let sediment = 0;

      for (let step = 0; step < maxLifetime; step++) {
        const nodeX = Math.floor(posX);
        const nodeY = Math.floor(posY);
        if (nodeX < 2 || nodeX >= GRID_RES - 3 || nodeY < 2 || nodeY >= GRID_RES - 3) break;

        const cellOffsetX = posX - nodeX;
        const cellOffsetY = posY - nodeY;
        const idx00 = nodeY * GRID_RES + nodeX;

        const h00 = this.heightField[idx00];
        const h10 = this.heightField[idx00 + 1];
        const h01 = this.heightField[idx00 + GRID_RES];
        const h11 = this.heightField[idx00 + GRID_RES + 1];

        // Don't erode underwater ocean floor
        if (h00 < 1.5) break;

        const gradX = (h10 - h00) * (1 - cellOffsetY) + (h11 - h01) * cellOffsetY;
        const gradY = (h01 - h00) * (1 - cellOffsetX) + (h11 - h10) * cellOffsetX;

        dirX = dirX * inertia - gradX * (1 - inertia);
        dirY = dirY * inertia - gradY * (1 - inertia);

        const len = Math.hypot(dirX, dirY);
        if (len < 1e-5) {
          const angle = rand() * Math.PI * 2;
          dirX = Math.cos(angle);
          dirY = Math.sin(angle);
        } else {
          dirX /= len;
          dirY /= len;
        }

        const newPosX = posX + dirX;
        const newPosY = posY + dirY;
        const nX = Math.floor(newPosX);
        const nY = Math.floor(newPosY);
        if (nX < 1 || nX >= GRID_RES - 2 || nY < 1 || nY >= GRID_RES - 2) break;

        const u = newPosX - nX;
        const v = newPosY - nY;
        const nIdx = nY * GRID_RES + nX;
        const newHeight =
          this.heightField[nIdx] * (1 - u) * (1 - v) +
          this.heightField[nIdx + 1] * u * (1 - v) +
          this.heightField[nIdx + GRID_RES] * (1 - u) * v +
          this.heightField[nIdx + GRID_RES + 1] * u * v;

        const oldHeight =
          h00 * (1 - cellOffsetX) * (1 - cellOffsetY) +
          h10 * cellOffsetX * (1 - cellOffsetY) +
          h01 * (1 - cellOffsetX) * cellOffsetY +
          h11 * cellOffsetX * cellOffsetY;

        const deltaHeight = newHeight - oldHeight;
        const capacity = Math.max(-deltaHeight * speed * water * sedimentCapacityFactor, minSedimentCapacity);

        if (sediment > capacity || deltaHeight > 0) {
          const amountToDeposit = deltaHeight > 0 ? Math.min(deltaHeight, sediment) : (sediment - capacity) * depositSpeed;
          sediment -= amountToDeposit;

          this.heightField[idx00] += amountToDeposit * (1 - cellOffsetX) * (1 - cellOffsetY);
          this.heightField[idx00 + 1] += amountToDeposit * cellOffsetX * (1 - cellOffsetY);
          this.heightField[idx00 + GRID_RES] += amountToDeposit * (1 - cellOffsetX) * cellOffsetY;
          this.heightField[idx00 + GRID_RES + 1] += amountToDeposit * cellOffsetX * cellOffsetY;
        } else {
          const amountToErode = Math.min((capacity - sediment) * erodeSpeed, -deltaHeight * 0.9 + 0.5);
          const w00 = (1 - cellOffsetX) * (1 - cellOffsetY);
          const w10 = cellOffsetX * (1 - cellOffsetY);
          const w01 = (1 - cellOffsetX) * cellOffsetY;
          const w11 = cellOffsetX * cellOffsetY;

          this.heightField[idx00] -= amountToErode * w00;
          this.heightField[idx00 + 1] -= amountToErode * w10;
          this.heightField[idx00 + GRID_RES] -= amountToErode * w01;
          this.heightField[idx00 + GRID_RES + 1] -= amountToErode * w11;

          this.erosionField[idx00] = Math.min(1.0, this.erosionField[idx00] + amountToErode * 0.08);
          sediment += amountToErode;
        }

        speed = Math.sqrt(Math.max(0.05, speed * speed + Math.max(0, -deltaHeight) * gravity));
        water *= 1 - evaporateSpeed;
        posX = newPosX;
        posY = newPosY;
      }
    }
  }

  /**
   * Thermal talus erosion to prevent jagged single-texel spikes while keeping basalt cliffs sharp
   */
  private runThermalErosion(iterations: number): void {
    const talus = 11.5;
    const rate = 0.22;
    const temp = new Float32Array(this.heightField.length);

    for (let iter = 0; iter < iterations; iter++) {
      temp.set(this.heightField);
      for (let gz = 1; gz < GRID_RES - 1; gz++) {
        for (let gx = 1; gx < GRID_RES - 1; gx++) {
          const i = gz * GRID_RES + gx;
          const h = temp[i];
          if (h < -2) continue;

          const neighbors = [i - 1, i + 1, i - GRID_RES, i + GRID_RES];
          let maxDiff = 0;
          let totalDiff = 0;
          for (let k = 0; k < 4; k++) {
            const diff = h - temp[neighbors[k]];
            if (diff > talus) {
              totalDiff += diff - talus;
              if (diff > maxDiff) maxDiff = diff;
            }
          }
          if (totalDiff > 0) {
            const move = rate * (maxDiff - talus);
            this.heightField[i] -= move;
            for (let k = 0; k < 4; k++) {
              const diff = h - temp[neighbors[k]];
              if (diff > talus) {
                this.heightField[neighbors[k]] += move * ((diff - talus) / totalDiff);
              }
            }
          }
        }
      }
    }
  }

  private carveOutpostPads(): void {
    const plannedOutposts = [
      {
        id: 'outpost-dock',
        name: '南岸科考起降平台',
        englishName: 'South Bio-Dock Helipad',
        x: -220,
        z: 1850,
        radius: 95,
        hasHelipad: true,
        hasTower: true,
        hasFences: true,
      },
      {
        id: 'outpost-canyon',
        name: '玄武岩峡谷观测哨',
        englishName: 'Basalt Canyon Watchpost',
        x: 280,
        z: -240,
        radius: 75,
        hasHelipad: true,
        hasTower: true,
        hasFences: true,
      },
      {
        id: 'outpost-caldera',
        name: '火山地热监测站',
        englishName: 'Caldera Geothermal Station',
        x: -440,
        z: -1240,
        radius: 72,
        hasHelipad: false,
        hasTower: true,
        hasFences: true,
      },
      {
        id: 'outpost-lagoon',
        name: '东湾泻湖生态站',
        englishName: 'East Lagoon Bio-Station',
        x: 1380,
        z: 680,
        radius: 78,
        hasHelipad: true,
        hasTower: false,
        hasFences: true,
      },
    ];

    for (const op of plannedOutposts) {
      let targetY = Math.max(12, this.sampleHeight(op.x, op.z));
      if (op.id === 'outpost-dock') targetY = 18;
      if (op.id === 'outpost-lagoon') targetY = 14;

      const { gx: cgx, gz: cgz } = this.worldToGrid(op.x, op.z);
      const cellR = Math.ceil((op.radius * 1.8) / CELL_SIZE);
      for (let dz = -cellR; dz <= cellR; dz++) {
        for (let dx = -cellR; dx <= cellR; dx++) {
          const gx = Math.round(cgx + dx);
          const gz = Math.round(cgz + dz);
          if (gx < 1 || gx >= GRID_RES - 1 || gz < 1 || gz >= GRID_RES - 1) continue;
          const wx = -HALF_WORLD + gx * CELL_SIZE;
          const wz = -HALF_WORLD + gz * CELL_SIZE;
          const dist = Math.hypot(wx - op.x, wz - op.z);
          if (dist < op.radius * 1.65) {
            const blend = 1.0 - smoothstep(op.radius * 0.65, op.radius * 1.65, dist);
            const idx = this.idx(gx, gz);
            this.heightField[idx] = THREE.MathUtils.lerp(this.heightField[idx], targetY, blend);
          }
        }
      }

      this.outposts.push({
        ...op,
        y: targetY,
      });
    }
  }

  private computeAmbientOcclusionAndMoisture(): void {
    for (let gz = 0; gz < GRID_RES; gz++) {
      const wz = -HALF_WORLD + (gz / (GRID_RES - 1)) * WORLD_SIZE;
      for (let gx = 0; gx < GRID_RES; gx++) {
        const wx = -HALF_WORLD + (gx / (GRID_RES - 1)) * WORLD_SIZE;
        const i = this.idx(gx, gz);
        const h = this.heightField[i];

        // Moisture: high near lagoon, canyon river, and jungle basin; low near caldera
        const cDist = Math.hypot(wx - this.calderaCenter.x, wz - this.calderaCenter.y);
        const lDist = Math.hypot(wx - this.lagoonCenter.x, wz - this.lagoonCenter.y);
        const jDist = Math.hypot(wx + 880, wz - 120);

        let m = 0.55 + this.noise.fbm(wx / 1100 + 3.1, wz / 1100 - 1.8, 3) * 0.25;
        m += (1.0 - smoothstep(150, 1200, lDist)) * 0.35;
        m += (1.0 - smoothstep(200, 1250, jDist)) * 0.3;
        m += this.erosionField[i] * 0.25;
        m -= (1.0 - smoothstep(200, 1050, cDist)) * 0.65;
        if (h > 360) m -= smoothstep(360, 560, h) * 0.35;
        this.moistureField[i] = Math.max(0, Math.min(1, m));

        // Horizon-based pseudo-AO from 4 cardinal neighbors at 2-cell stride
        const gx0 = Math.max(0, gx - 2);
        const gx1 = Math.min(GRID_RES - 1, gx + 2);
        const gz0 = Math.max(0, gz - 2);
        const gz1 = Math.min(GRID_RES - 1, gz + 2);
        const avgNeighbor =
          0.25 *
          (this.heightField[this.idx(gx0, gz)] +
            this.heightField[this.idx(gx1, gz)] +
            this.heightField[this.idx(gx, gz0)] +
            this.heightField[this.idx(gx, gz1)]);
        const concavity = Math.max(0, avgNeighbor - h);
        const ao = Math.max(0.28, Math.min(1.0, 1.0 - concavity * 0.014));
        this.aoField[i] = ao;
      }
    }
  }

  private populateLandmarksAndFeatures(): void {
    // 6 major named landmarks
    this.landmarks.push(
      {
        id: 'caldera',
        name: '西博峰活火山口',
        englishName: 'Mount Sibo Caldera',
        x: this.calderaCenter.x,
        y: 520,
        z: this.calderaCenter.y,
        biome: 'caldera',
      },
      {
        id: 'canyon',
        name: '玄武岩大峡谷与瀑布群',
        englishName: 'Basalt Gorge & Cascades',
        x: 60,
        y: 160,
        z: -320,
        biome: 'canyon',
      },
      {
        id: 'jungle',
        name: '巨型红杉雨林腹地',
        englishName: 'Primeval Redwood Canopy',
        x: -880,
        y: 95,
        z: 120,
        biome: 'jungle',
      },
      {
        id: 'lagoon',
        name: '翡翠内陆泻湖与三角洲',
        englishName: 'Emerald Lagoon & Delta',
        x: this.lagoonCenter.x,
        y: 18,
        z: this.lagoonCenter.y,
        biome: 'lagoon',
      },
      {
        id: 'seastacks',
        name: '海蚀拱门与玄武石柱',
        englishName: 'West Sea Arches & Stacks',
        x: -2580,
        y: 75,
        z: -480,
        biome: 'coast',
      },
      {
        id: 'outpost',
        name: '南岸科考前哨停机坪',
        englishName: 'South Bio-Dock Outpost',
        x: -220,
        y: 25,
        z: 1850,
        biome: 'outpost',
      },
    );

    // Multi-tiered waterfalls pouring into the Basalt Canyon
    const wfCandidates = [
      { id: 'wf-north', topX: -120, topZ: -780, botX: -15, botZ: -700, width: 48 },
      { id: 'wf-mid', topX: 195, topZ: -310, botX: 80, botZ: -250, width: 62 },
      { id: 'wf-south', topX: -180, topZ: 180, botX: -65, botZ: 240, width: 54 },
    ];
    for (const wf of wfCandidates) {
      const topY = Math.max(this.sampleHeight(wf.topX, wf.topZ), 115);
      const botY = Math.min(this.sampleHeight(wf.botX, wf.botZ), topY - 55);
      this.waterfalls.push({
        id: wf.id,
        topX: wf.topX,
        topY,
        topZ: wf.topZ,
        bottomX: wf.botX,
        bottomY: Math.max(4, botY),
        bottomZ: wf.botZ,
        width: wf.width,
      });
    }

    // Coastal Sea Stacks & Sea Arches along the West & North-East shores
    const stackSpecs = [
      { x: -2580, z: -480, radius: 58, height: 135, isArch: true, rot: 0.45 },
      { x: -2420, z: -860, radius: 44, height: 110, isArch: false, rot: 1.1 },
      { x: -2720, z: -180, radius: 52, height: 120, isArch: true, rot: -0.35 },
      { x: -2250, z: 680, radius: 40, height: 95, isArch: false, rot: 0.8 },
      { x: -1650, z: 1950, radius: 48, height: 98, isArch: true, rot: 1.75 },
      { x: 2150, z: -1350, radius: 54, height: 118, isArch: true, rot: 0.95 },
      { x: 2450, z: -650, radius: 42, height: 92, isArch: false, rot: 2.1 },
      { x: 2380, z: 120, radius: 46, height: 104, isArch: false, rot: -0.7 },
    ];
    for (const s of stackSpecs) {
      this.seaStacks.push({
        x: s.x,
        z: s.z,
        y: -12,
        radius: s.radius,
        height: s.height,
        isArch: s.isArch,
        rotationY: s.rot,
      });
    }
  }

  private buildTerrainDataTexture(): THREE.DataTexture {
    const data = new Uint8Array(GRID_RES * GRID_RES * 4);
    for (let i = 0; i < GRID_RES * GRID_RES; i++) {
      const hNorm = Math.max(0, Math.min(1, (this.heightField[i] - MIN_HEIGHT) / (MAX_HEIGHT - MIN_HEIGHT)));
      const mNorm = Math.max(0, Math.min(1, this.moistureField[i]));
      const eNorm = Math.max(0, Math.min(1, this.erosionField[i]));
      const aoNorm = Math.max(0, Math.min(1, this.aoField[i]));

      data[i * 4] = Math.round(hNorm * 255);
      data[i * 4 + 1] = Math.round(mNorm * 255);
      data[i * 4 + 2] = Math.round(eNorm * 255);
      data[i * 4 + 3] = Math.round(aoNorm * 255);
    }

    const tex = new THREE.DataTexture(data, GRID_RES, GRID_RES, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  public sampleHeight(wx: number, wz: number): number {
    const { gx, gz } = this.worldToGrid(wx, wz);
    const x0 = Math.max(0, Math.min(GRID_RES - 2, Math.floor(gx)));
    const z0 = Math.max(0, Math.min(GRID_RES - 2, Math.floor(gz)));
    const u = Math.max(0, Math.min(1, gx - x0));
    const v = Math.max(0, Math.min(1, gz - z0));

    const i00 = z0 * GRID_RES + x0;
    const h00 = this.heightField[i00];
    const h10 = this.heightField[i00 + 1];
    const h01 = this.heightField[i00 + GRID_RES];
    const h11 = this.heightField[i00 + GRID_RES + 1];

    return h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
  }

  public sampleMoisture(wx: number, wz: number): number {
    const { gx, gz } = this.worldToGrid(wx, wz);
    const x0 = Math.max(0, Math.min(GRID_RES - 1, Math.round(gx)));
    const z0 = Math.max(0, Math.min(GRID_RES - 1, Math.round(gz)));
    return this.moistureField[z0 * GRID_RES + x0];
  }

  public sampleSlope(wx: number, wz: number): number {
    const eps = 12;
    const hL = this.sampleHeight(wx - eps, wz);
    const hR = this.sampleHeight(wx + eps, wz);
    const hD = this.sampleHeight(wx, wz - eps);
    const hU = this.sampleHeight(wx, wz + eps);
    const dx = (hR - hL) / (2 * eps);
    const dz = (hU - hD) / (2 * eps);
    const normalY = 1.0 / Math.sqrt(dx * dx + 1.0 + dz * dz);
    return 1.0 - normalY; // 0 = flat, ~1 = vertical cliff
  }

  public sampleNormal(wx: number, wz: number, target: THREE.Vector3): THREE.Vector3 {
    const eps = 10;
    const hL = this.sampleHeight(wx - eps, wz);
    const hR = this.sampleHeight(wx + eps, wz);
    const hD = this.sampleHeight(wx, wz - eps);
    const hU = this.sampleHeight(wx, wz + eps);
    return target.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  public isNearOutpost(wx: number, wz: number, extraMargin = 18): boolean {
    for (const op of this.outposts) {
      if (distSq2D(wx, wz, op.x, op.z) < (op.radius + extraMargin) * (op.radius + extraMargin)) {
        return true;
      }
    }
    return false;
  }

  public getBiomeAt(wx: number, wz: number): { id: BiomeId; label: string } {
    const h = this.sampleHeight(wx, wz);
    if (h < -2.0 && Math.hypot(wx - this.lagoonCenter.x, wz - this.lagoonCenter.y) < 900) {
      return { id: 'lagoon', label: '翡翠内陆泻湖' };
    }
    if (h < -1.5) {
      return { id: 'ocean', label: '太平洋深海海域' };
    }
    if (this.isNearOutpost(wx, wz, 55)) {
      return { id: 'outpost', label: '废弃科研前哨' };
    }
    if (Math.hypot(wx - this.calderaCenter.x, wz - this.calderaCenter.y) < 1150) {
      return { id: 'caldera', label: '活火山破火山口' };
    }
    if (Math.abs(wx - 40) < 420 && wz > -1050 && wz < 580) {
      return { id: 'canyon', label: '玄武岩大峡谷' };
    }
    if (h < 12) {
      return { id: 'coast', label: '海蚀悬崖海岸带' };
    }
    if (h > 220) {
      return { id: 'meadow', label: '高海拔云雾草甸' };
    }
    return { id: 'jungle', label: '热带红杉雨林腹地' };
  }
}
