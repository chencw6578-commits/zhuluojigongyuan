import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { IslandData } from '../terrain/IslandGenerator';

function createWindMaterial(baseColor: number, roughness: number, swayStrength: number, sharedUniforms: { uTime: { value: number } }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness,
    metalness: 0.02,
    vertexColors: true,
    flatShading: true,
  });

  if (swayStrength > 0) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sharedUniforms.uTime;
      shader.vertexShader =
        `
        uniform float uTime;
        ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 instWorld = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float heightWeight = clamp(transformed.y * 0.08, 0.0, 1.8);
            float phase = instWorld.x * 0.015 + instWorld.z * 0.012 + uTime * 1.45;
            transformed.x += sin(phase) * ${swayStrength.toFixed(3)} * heightWeight;
            transformed.z += cos(phase * 0.85) * ${(swayStrength * 0.7).toFixed(3)} * heightWeight;
          #endif
          `,
        );
    };
    mat.customProgramCacheKey = () => `nublar-wind-${swayStrength.toFixed(2)}`;
  }

  return mat;
}

function colorizeGeometry(geom: THREE.BufferGeometry, hexColor: number): THREE.BufferGeometry {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color(hexColor);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Ensure consistent attributes for merging
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

function buildRedwoodGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.65, 1.55, 22, 6);
  trunk.translate(0, 11, 0);
  parts.push(colorizeGeometry(trunk, 0x5c3c28));
  trunk.dispose();

  const tiers = [
    { y: 15, r: 5.8, h: 9.5, col: 0x244f26 },
    { y: 21, r: 4.7, h: 8.5, col: 0x2c5c2d },
    { y: 26.5, r: 3.6, h: 7.5, col: 0x356b34 },
    { y: 31, r: 2.3, h: 6.0, col: 0x3f783b },
  ];
  for (const t of tiers) {
    const cone = new THREE.ConeGeometry(t.r, t.h, 7);
    cone.translate(0, t.y, 0);
    parts.push(colorizeGeometry(cone, t.col));
    cone.dispose();
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function buildPalmGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const segs = 4;
  let curX = 0;
  let curY = 0;
  for (let i = 0; i < segs; i++) {
    const seg = new THREE.CylinderGeometry(0.45 - i * 0.05, 0.56 - i * 0.05, 4.2, 6);
    seg.rotateZ(-0.08 * (i + 1));
    curX += Math.sin(0.08 * (i + 1)) * 3.8;
    curY += 3.9;
    seg.translate(curX, curY - 1.9, 0);
    parts.push(colorizeGeometry(seg, 0x73593e));
    seg.dispose();
  }

  const frondCount = 7;
  for (let f = 0; f < frondCount; f++) {
    const ang = (f / frondCount) * Math.PI * 2;
    const frond = new THREE.ConeGeometry(1.4, 7.2, 4);
    frond.scale(1.0, 1.0, 0.22);
    frond.rotateX(Math.PI * 0.42);
    frond.translate(0, 0, 3.3);
    frond.rotateY(ang);
    frond.translate(curX, curY + 0.3, 0);
    parts.push(colorizeGeometry(frond, f % 2 === 0 ? 0x3f7d32 : 0x4c8c38));
    frond.dispose();
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function buildBroadleafGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.7, 1.3, 12, 6);
  trunk.translate(0, 6, 0);
  parts.push(colorizeGeometry(trunk, 0x544031));
  trunk.dispose();

  const blobs = [
    { x: 0, y: 14, z: 0, r: 5.5, col: 0x2f632b },
    { x: 3.1, y: 12.2, z: 1.8, r: 4.1, col: 0x3a7332 },
    { x: -2.8, y: 12.6, z: -1.9, r: 4.3, col: 0x285725 },
    { x: 0.4, y: 16.5, z: -1.4, r: 3.8, col: 0x46803b },
  ];
  for (const b of blobs) {
    const d = new THREE.DodecahedronGeometry(b.r, 1);
    d.scale(1.15, 0.78, 1.15);
    d.translate(b.x, b.y, b.z);
    parts.push(colorizeGeometry(d, b.col));
    d.dispose();
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function buildCycadFernGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.CylinderGeometry(0.42, 0.58, 2.6, 5);
  base.translate(0, 1.3, 0);
  parts.push(colorizeGeometry(base, 0x4a3b27));
  base.dispose();

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const leaf = new THREE.ConeGeometry(0.95, 4.4, 3);
    leaf.scale(1.0, 1.0, 0.18);
    leaf.rotateX(Math.PI * 0.34);
    leaf.translate(0, 0, 2.0);
    leaf.rotateY(ang);
    leaf.translate(0, 2.5, 0);
    parts.push(colorizeGeometry(leaf, i % 2 === 0 ? 0x437c34 : 0x54913c));
    leaf.dispose();
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function buildBoulderGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const main = new THREE.DodecahedronGeometry(2.6, 1);
  main.scale(1.25, 0.75, 1.05);
  main.translate(0, 1.2, 0);
  parts.push(colorizeGeometry(main, 0x575b61));
  main.dispose();

  const side = new THREE.DodecahedronGeometry(1.5, 0);
  side.translate(1.8, 0.8, 0.7);
  parts.push(colorizeGeometry(side, 0x494d52));
  side.dispose();

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

interface ScatterSlot {
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
  tint: THREE.Color;
}

export class VegetationSystem {
  public readonly group = new THREE.Group();
  private readonly sharedUniforms = { uTime: { value: 0 } };

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly instancedMeshes: Array<{ mesh: THREE.InstancedMesh; maxCount: number }> = [];
  private readonly godRayMeshes: THREE.Mesh[] = [];

  constructor(private readonly island: IslandData) {
    this.buildInstancedFoliage();
    this.buildJungleGodRays();
  }

  private buildInstancedFoliage(): void {
    const redwoodGeo = buildRedwoodGeometry();
    const palmGeo = buildPalmGeometry();
    const broadleafGeo = buildBroadleafGeometry();
    const fernGeo = buildCycadFernGeometry();
    const boulderGeo = buildBoulderGeometry();
    this.geometries.push(redwoodGeo, palmGeo, broadleafGeo, fernGeo, boulderGeo);

    const redwoodMat = createWindMaterial(0xffffff, 0.88, 0.32, this.sharedUniforms);
    const palmMat = createWindMaterial(0xffffff, 0.84, 0.52, this.sharedUniforms);
    const broadleafMat = createWindMaterial(0xffffff, 0.86, 0.38, this.sharedUniforms);
    const fernMat = createWindMaterial(0xffffff, 0.85, 0.45, this.sharedUniforms);
    const boulderMat = createWindMaterial(0xffffff, 0.94, 0.0, this.sharedUniforms);
    this.materials.push(redwoodMat, palmMat, broadleafMat, fernMat, boulderMat);

    const redwoodSlots: ScatterSlot[] = [];
    const palmSlots: ScatterSlot[] = [];
    const broadleafSlots: ScatterSlot[] = [];
    const fernSlots: ScatterSlot[] = [];
    const boulderSlots: ScatterSlot[] = [];

    let seed = 31415926;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const calderaX = this.island.calderaCenter.x;
    const calderaZ = this.island.calderaCenter.y;

    // Sample candidate points across the 6.6km island interior
    for (let attempt = 0; attempt < 46000; attempt++) {
      const wx = (rand() - 0.5) * 6400;
      const wz = (rand() - 0.5) * 6400;
      const h = this.island.sampleHeight(wx, wz);

      // Strict underwater & high summit filter
      if (h < 2.2 || h > 365) continue;

      // Exclude caldera volcanic core
      const cDist = Math.hypot(wx - calderaX, wz - calderaZ);
      if (cDist < 620) continue;

      // Exclude Bio-Outposts
      if (this.island.isNearOutpost(wx, wz, 14)) continue;

      const slope = this.island.sampleSlope(wx, wz);
      const moisture = this.island.sampleMoisture(wx, wz);

      // Strict slope filter: no trees on vertical basalt cliffs!
      if (slope > 0.34) {
        if (slope < 0.55 && boulderSlots.length < 1800 && rand() < 0.2) {
          boulderSlots.push({
            x: wx,
            y: h - 0.4,
            z: wz,
            rot: rand() * Math.PI * 2,
            scale: 0.7 + rand() * 1.4,
            tint: new THREE.Color().setHSL(0.08, 0.08, 0.75 + rand() * 0.3),
          });
        }
        continue;
      }

      const tint = new THREE.Color().setHSL(0.24 + (rand() - 0.5) * 0.06, 0.25 + rand() * 0.2, 0.78 + rand() * 0.32);

      // Coastal & Lagoon zone -> Tropical Palms + Cycads
      if (h < 24 && palmSlots.length < 3200) {
        palmSlots.push({
          x: wx,
          y: h - 0.3,
          z: wz,
          rot: rand() * Math.PI * 2,
          scale: 0.85 + rand() * 0.55,
          tint,
        });
        if (rand() < 0.45 && fernSlots.length < 4800) {
          fernSlots.push({
            x: wx + (rand() - 0.5) * 14,
            y: h - 0.2,
            z: wz + (rand() - 0.5) * 14,
            rot: rand() * Math.PI * 2,
            scale: 0.85 + rand() * 0.4,
            tint,
          });
        }
        continue;
      }

      // Humid Jungle Basin & Highlands
      if (moisture > 0.5 && h > 18 && h < 230 && redwoodSlots.length < 4200 && rand() < 0.48) {
        redwoodSlots.push({
          x: wx,
          y: h - 0.4,
          z: wz,
          rot: rand() * Math.PI * 2,
          scale: 0.95 + rand() * 0.75,
          tint,
        });
      } else if (moisture > 0.4 && h >= 14 && h < 260 && broadleafSlots.length < 3800 && rand() < 0.55) {
        broadleafSlots.push({
          x: wx,
          y: h - 0.3,
          z: wz,
          rot: rand() * Math.PI * 2,
          scale: 0.85 + rand() * 0.55,
          tint,
        });
      } else if (fernSlots.length < 4800 && rand() < 0.65) {
        fernSlots.push({
          x: wx,
          y: h - 0.2,
          z: wz,
          rot: rand() * Math.PI * 2,
          scale: 0.85 + rand() * 0.5,
          tint,
        });
      } else if (boulderSlots.length < 1800 && rand() < 0.25) {
        boulderSlots.push({
          x: wx,
          y: h - 0.3,
          z: wz,
          rot: rand() * Math.PI * 2,
          scale: 0.6 + rand() * 1.1,
          tint: new THREE.Color().setHSL(0.08, 0.06, 0.7 + rand() * 0.3),
        });
      }
    }

    const createInstanced = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      slots: ScatterSlot[],
      castShadow: boolean,
    ) => {
      if (slots.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, slots.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = true;

      const dummy = new THREE.Object3D();
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.rot, 0);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        inst.setColorAt(i, s.tint);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();

      this.group.add(inst);
      this.instancedMeshes.push({ mesh: inst, maxCount: slots.length });
    };

    createInstanced(redwoodGeo, redwoodMat, redwoodSlots, true);
    createInstanced(palmGeo, palmMat, palmSlots, true);
    createInstanced(broadleafGeo, broadleafMat, broadleafSlots, true);
    createInstanced(fernGeo, fernMat, fernSlots, false);
    createInstanced(boulderGeo, boulderMat, boulderSlots, false);
  }

  /**
   * Soft Volumetric-Style God Ray Shafts filtering through the Redwood Canopy
   */
  private buildJungleGodRays(): void {
    const rayGeo = new THREE.ConeGeometry(42, 230, 12, 1, true);
    this.geometries.push(rayGeo);

    const rayMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(0xffe4b3) },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = mv.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vec3 V = normalize(-vViewPos);
          float edgeSoft = pow(abs(dot(vNormalView, V)), 1.7);
          float vertFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.2, vUv.y);
          float alpha = edgeSoft * vertFade * 0.075;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    this.materials.push(rayMat);

    const rayCoords = [
      { x: -860, z: 90 },
      { x: -1020, z: 240 },
      { x: -720, z: -90 },
      { x: -1150, z: -60 },
      { x: -640, z: 310 },
      { x: 60, z: -260 },
    ];
    for (const rc of rayCoords) {
      const h = this.island.sampleHeight(rc.x, rc.z);
      const ray = new THREE.Mesh(rayGeo, rayMat);
      ray.position.set(rc.x, h + 100, rc.z);
      ray.rotation.set(0.22, 0.3, -0.18);
      ray.renderOrder = 6;
      this.group.add(ray);
      this.godRayMeshes.push(ray);
    }
  }

  public setDensityMultiplier(mult: number): void {
    const m = Math.max(0.15, Math.min(1.0, mult));
    for (const item of this.instancedMeshes) {
      item.mesh.count = Math.max(1, Math.floor(item.maxCount * m));
    }
  }

  public update(time: number, sunColor: THREE.Color): void {
    this.sharedUniforms.uTime.value = time;
    if (this.godRayMeshes.length > 0) {
      const mat = this.godRayMeshes[0].material as THREE.ShaderMaterial;
      mat.uniforms.uColor.value.copy(sunColor);
    }
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
