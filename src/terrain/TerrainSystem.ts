import * as THREE from 'three';
import {
  HALF_WORLD,
  IslandData,
  OutpostSite,
  SeaStackSite,
  WORLD_SIZE,
  WaterfallSite,
} from './IslandGenerator';
import { createTerrainTexturePack, TerrainTexturePack } from './ProceduralTextures';
import { createTerrainMaterial, TerrainUniforms } from './TerrainMaterial';

const CHUNK_GRID = 8;
const CHUNK_SIZE = WORLD_SIZE / CHUNK_GRID; // 1024m

interface TerrainChunk {
  cx: number;
  cz: number;
  center: THREE.Vector3;
  lodMeshes: [THREE.Mesh, THREE.Mesh, THREE.Mesh]; // High (64), Med (32), Low (16)
  activeLod: number;
}

export class TerrainSystem {
  public readonly group = new THREE.Group();
  public readonly material: THREE.MeshStandardMaterial;
  public readonly uniforms: TerrainUniforms;

  private readonly chunks: TerrainChunk[] = [];
  private readonly texturePack: TerrainTexturePack;
  private readonly waterfallUniforms: Array<{ uTime: { value: number } }> = [];
  private readonly mistSystems: Array<{ points: THREE.Points; basePositions: Float32Array; speeds: Float32Array; origin: THREE.Vector3; radius: number }> = [];
  private readonly steamSystems: Array<{ points: THREE.Points; basePositions: Float32Array; speeds: Float32Array; origin: THREE.Vector3 }> = [];
  private readonly beaconLights: THREE.Mesh[] = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  constructor(private readonly island: IslandData, maxAnisotropy: number) {
    this.texturePack = createTerrainTexturePack(maxAnisotropy);
    const { material, uniforms } = createTerrainMaterial(
      island.terrainMapTexture,
      this.texturePack,
      island.calderaCenter,
    );
    this.material = material;
    this.uniforms = uniforms;

    this.buildChunks();
    this.buildSeaStacks();
    this.buildWaterfalls();
    this.buildCalderaSteam();
    this.buildBioOutposts();
  }

  private buildChunkGeometry(startX: number, startZ: number, segments: number): THREE.BufferGeometry {
    const vertsPerSide = segments + 1;
    const mainVertCount = vertsPerSide * vertsPerSide;
    // Add 4 border skirts (vertsPerSide vertices per edge) to prevent LOD cracks
    const skirtVertCount = vertsPerSide * 4;
    const totalVerts = mainVertCount + skirtVertCount;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);

    const tmpNormal = new THREE.Vector3();
    for (let j = 0; j < vertsPerSide; j++) {
      const v = j / segments;
      const wz = startZ + v * CHUNK_SIZE;
      for (let i = 0; i < vertsPerSide; i++) {
        const u = i / segments;
        const wx = startX + u * CHUNK_SIZE;
        const wy = this.island.sampleHeight(wx, wz);
        this.island.sampleNormal(wx, wz, tmpNormal);

        const idx = j * vertsPerSide + i;
        positions[idx * 3] = wx;
        positions[idx * 3 + 1] = wy;
        positions[idx * 3 + 2] = wz;

        normals[idx * 3] = tmpNormal.x;
        normals[idx * 3 + 1] = tmpNormal.y;
        normals[idx * 3 + 2] = tmpNormal.z;

        uvs[idx * 2] = (wx + HALF_WORLD) / WORLD_SIZE;
        uvs[idx * 2 + 1] = (wz + HALF_WORLD) / WORLD_SIZE;
      }
    }

    const indices: number[] = [];
    for (let j = 0; j < segments; j++) {
      for (let i = 0; i < segments; i++) {
        const a = j * vertsPerSide + i;
        const b = a + 1;
        const c = (j + 1) * vertsPerSide + i;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    // Build border skirts dropping 22m downward
    const skirtDrop = 22;
    let sOffset = mainVertCount;
    const addSkirtEdge = (edgeIndices: number[], reverse: boolean) => {
      const startSkirt = sOffset;
      for (let k = 0; k < edgeIndices.length; k++) {
        const src = edgeIndices[k];
        positions[sOffset * 3] = positions[src * 3];
        positions[sOffset * 3 + 1] = positions[src * 3 + 1] - skirtDrop;
        positions[sOffset * 3 + 2] = positions[src * 3 + 2];
        normals[sOffset * 3] = normals[src * 3];
        normals[sOffset * 3 + 1] = normals[src * 3 + 1];
        normals[sOffset * 3 + 2] = normals[src * 3 + 2];
        uvs[sOffset * 2] = uvs[src * 2];
        uvs[sOffset * 2 + 1] = uvs[src * 2 + 1];
        sOffset++;
      }
      for (let k = 0; k < edgeIndices.length - 1; k++) {
        const top0 = edgeIndices[k];
        const top1 = edgeIndices[k + 1];
        const bot0 = startSkirt + k;
        const bot1 = startSkirt + k + 1;
        if (reverse) {
          indices.push(top0, top1, bot0);
          indices.push(top1, bot1, bot0);
        } else {
          indices.push(top0, bot0, top1);
          indices.push(top1, bot0, bot1);
        }
      }
    };

    const topEdge: number[] = [];
    const bottomEdge: number[] = [];
    const leftEdge: number[] = [];
    const rightEdge: number[] = [];
    for (let k = 0; k < vertsPerSide; k++) {
      topEdge.push(k);
      bottomEdge.push(segments * vertsPerSide + k);
      leftEdge.push(k * vertsPerSide);
      rightEdge.push(k * vertsPerSide + segments);
    }
    addSkirtEdge(topEdge, false);
    addSkirtEdge(bottomEdge, true);
    addSkirtEdge(leftEdge, true);
    addSkirtEdge(rightEdge, false);

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    this.disposableGeometries.push(geom);
    return geom;
  }

  private buildChunks(): void {
    const lodRes: [number, number, number] = [64, 32, 16];

    for (let cz = 0; cz < CHUNK_GRID; cz++) {
      const startZ = -HALF_WORLD + cz * CHUNK_SIZE;
      for (let cx = 0; cx < CHUNK_GRID; cx++) {
        const startX = -HALF_WORLD + cx * CHUNK_SIZE;
        const center = new THREE.Vector3(startX + CHUNK_SIZE * 0.5, 40, startZ + CHUNK_SIZE * 0.5);

        const createLodMesh = (seg: number, lodIdx: number): THREE.Mesh => {
          const geom = this.buildChunkGeometry(startX, startZ, seg);
          const mesh = new THREE.Mesh(geom, this.material);
          mesh.receiveShadow = true;
          mesh.castShadow = lodIdx === 0;
          mesh.visible = lodIdx === 2;
          this.group.add(mesh);
          return mesh;
        };

        const meshes: [THREE.Mesh, THREE.Mesh, THREE.Mesh] = [
          createLodMesh(lodRes[0], 0),
          createLodMesh(lodRes[1], 1),
          createLodMesh(lodRes[2], 2),
        ];

        this.chunks.push({
          cx,
          cz,
          center,
          lodMeshes: meshes,
          activeLod: 2,
        });
      }
    }
  }

  private buildSeaStacks(): void {
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x3b3f46,
      roughness: 0.92,
      metalness: 0.05,
      flatShading: true,
    });
    const mossCapMat = new THREE.MeshStandardMaterial({
      color: 0x36542b,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    });
    this.disposableMaterials.push(rockMat, mossCapMat);

    this.island.seaStacks.forEach((site: SeaStackSite) => {
      const stackGroup = new THREE.Group();
      stackGroup.position.set(site.x, site.y, site.z);
      stackGroup.rotation.y = site.rotationY;

      if (site.isArch) {
        // Twin basalt pillars + rugged rock arch bridge
        const pillarGeo = new THREE.CylinderGeometry(site.radius * 0.34, site.radius * 0.52, site.height * 0.85, 7, 3);
        this.perturbGeometry(pillarGeo, 4.5);
        this.disposableGeometries.push(pillarGeo);

        const leftPillar = new THREE.Mesh(pillarGeo, rockMat);
        leftPillar.position.set(-site.radius * 0.72, site.height * 0.42, 0);
        leftPillar.castShadow = true;
        leftPillar.receiveShadow = true;
        stackGroup.add(leftPillar);

        const rightPillar = new THREE.Mesh(pillarGeo, rockMat);
        rightPillar.position.set(site.radius * 0.68, site.height * 0.38, 4);
        rightPillar.scale.set(0.85, 0.9, 0.92);
        rightPillar.castShadow = true;
        rightPillar.receiveShadow = true;
        stackGroup.add(rightPillar);

        const archGeo = new THREE.TorusGeometry(site.radius * 0.72, site.radius * 0.28, 6, 10, Math.PI);
        this.perturbGeometry(archGeo, 3.2);
        this.disposableGeometries.push(archGeo);
        const archMesh = new THREE.Mesh(archGeo, rockMat);
        archMesh.position.set(0, site.height * 0.55, 0);
        archMesh.scale.set(1.05, 0.72, 1.15);
        archMesh.castShadow = true;
        archMesh.receiveShadow = true;
        stackGroup.add(archMesh);

        const capGeo = new THREE.DodecahedronGeometry(site.radius * 0.45, 1);
        this.disposableGeometries.push(capGeo);
        const cap = new THREE.Mesh(capGeo, mossCapMat);
        cap.position.set(0, site.height * 0.92, 0);
        cap.scale.set(1.8, 0.35, 0.9);
        stackGroup.add(cap);
      } else {
        // Towering stratified sea stack + weathered shoulder + moss crown
        const mainGeo = new THREE.CylinderGeometry(site.radius * 0.4, site.radius * 0.72, site.height, 8, 4);
        this.perturbGeometry(mainGeo, 5.0);
        this.disposableGeometries.push(mainGeo);

        const mainMesh = new THREE.Mesh(mainGeo, rockMat);
        mainMesh.position.y = site.height * 0.5;
        mainMesh.castShadow = true;
        mainMesh.receiveShadow = true;
        stackGroup.add(mainMesh);

        const shoulderGeo = new THREE.DodecahedronGeometry(site.radius * 0.52, 1);
        this.disposableGeometries.push(shoulderGeo);
        const shoulder = new THREE.Mesh(shoulderGeo, rockMat);
        shoulder.position.set(site.radius * 0.42, site.height * 0.24, -site.radius * 0.2);
        shoulder.scale.set(0.9, 1.4, 0.85);
        shoulder.castShadow = true;
        stackGroup.add(shoulder);

        const crownGeo = new THREE.DodecahedronGeometry(site.radius * 0.42, 1);
        this.disposableGeometries.push(crownGeo);
        const crown = new THREE.Mesh(crownGeo, mossCapMat);
        crown.position.y = site.height * 0.98;
        crown.scale.set(1.15, 0.4, 1.1);
        stackGroup.add(crown);
      }

      this.group.add(stackGroup);
    });
  }

  private perturbGeometry(geom: THREE.BufferGeometry, amp: number): void {
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const offset = Math.sin(x * 0.14 + y * 0.08) * Math.cos(z * 0.14) * amp;
      pos.setXYZ(i, x + offset, y + offset * 0.35, z - offset);
    }
    geom.computeVertexNormals();
  }

  private buildWaterfalls(): void {
    this.island.waterfalls.forEach((wf: WaterfallSite) => {
      const dx = wf.bottomX - wf.topX;
      const dy = wf.topY - wf.bottomY;
      const dz = wf.bottomZ - wf.topZ;
      const horizDist = Math.hypot(dx, dz);
      const length = Math.hypot(horizDist, dy);

      const geom = new THREE.PlaneGeometry(wf.width, length, 8, 20);
      this.disposableGeometries.push(geom);

      const uTime = { value: 0 };
      this.waterfallUniforms.push({ uTime });

      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            vUv = uv;
            vec3 pos = position;
            pos.z += sin(uv.y * 14.0 + uTime * 7.0) * 1.4 * (1.0 - uv.y);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            float flow = fract(vUv.y * 3.5 + uTime * 1.8);
            float streak1 = sin(vUv.x * 26.0 + sin(vUv.y * 12.0 + uTime * 5.0) * 2.0) * 0.5 + 0.5;
            float streak2 = sin(vUv.x * 48.0 - uTime * 2.5 + vUv.y * 18.0) * 0.5 + 0.5;
            float foam = smoothstep(0.25, 0.9, streak1 * 0.65 + streak2 * 0.35);
            float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
            float baseSplash = smoothstep(0.32, 0.0, vUv.y) * 0.55;
            vec3 waterCol = mix(vec3(0.45, 0.78, 0.88), vec3(0.94, 0.98, 1.0), clamp(foam + baseSplash + flow * 0.12, 0.0, 1.0));
            float alpha = edgeFade * (0.45 + foam * 0.45 + baseSplash * 0.3);
            gl_FragColor = vec4(waterCol, clamp(alpha, 0.0, 0.92));
          }
        `,
      });
      this.disposableMaterials.push(mat);

      const mesh = new THREE.Mesh(geom, mat);
      const mid = new THREE.Vector3(
        (wf.topX + wf.bottomX) * 0.5,
        (wf.topY + wf.bottomY) * 0.5,
        (wf.topZ + wf.bottomZ) * 0.5,
      );
      mesh.position.copy(mid);
      const target = new THREE.Vector3(wf.bottomX, wf.bottomY, wf.bottomZ);
      mesh.lookAt(target);
      mesh.rotateX(Math.PI * 0.5);
      mesh.renderOrder = 4;
      this.group.add(mesh);

      // Mist cloud particles at waterfall base
      const count = 90;
      const basePos = new Float32Array(count * 3);
      const speeds = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const r = Math.random() * wf.width * 0.75;
        basePos[i * 3] = Math.cos(angle) * r;
        basePos[i * 3 + 1] = Math.random() * 26;
        basePos[i * 3 + 2] = Math.sin(angle) * r;
        speeds[i] = 0.6 + Math.random() * 0.9;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(basePos.slice(), 3));
      this.disposableGeometries.push(pGeo);

      const pMat = new THREE.PointsMaterial({
        color: 0xe6f4f8,
        size: 16,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      this.disposableMaterials.push(pMat);

      const points = new THREE.Points(pGeo, pMat);
      points.position.set(wf.bottomX, wf.bottomY + 2, wf.bottomZ);
      points.frustumCulled = false;
      this.group.add(points);

      this.mistSystems.push({
        points,
        basePositions: basePos,
        speeds,
        origin: new THREE.Vector3(wf.bottomX, wf.bottomY + 2, wf.bottomZ),
        radius: wf.width * 0.85,
      });
    });
  }

  private buildCalderaSteam(): void {
    const count = 110;
    const basePos = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random() * 140;
      basePos[i * 3] = Math.cos(ang) * rad;
      basePos[i * 3 + 1] = Math.random() * 170;
      basePos[i * 3 + 2] = Math.sin(ang) * rad;
      speeds[i] = 0.5 + Math.random() * 0.8;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(basePos.slice(), 3));
    this.disposableGeometries.push(pGeo);

    const pMat = new THREE.PointsMaterial({
      color: 0xc9b9a8,
      size: 36,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.disposableMaterials.push(pMat);

    const cx = this.island.calderaCenter.x;
    const cz = this.island.calderaCenter.y;
    const cy = this.island.sampleHeight(cx, cz);

    const points = new THREE.Points(pGeo, pMat);
    points.position.set(cx, cy + 8, cz);
    points.frustumCulled = false;
    this.group.add(points);

    this.steamSystems.push({
      points,
      basePositions: basePos,
      speeds,
      origin: new THREE.Vector3(cx, cy + 8, cz),
    });
  }

  private buildBioOutposts(): void {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x676b6e, roughness: 0.88, metalness: 0.08 });
    const rustedSteelMat = new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.72, metalness: 0.55 });
    const shelterMat = new THREE.MeshStandardMaterial({ color: 0x9aa395, roughness: 0.65, metalness: 0.25 });
    const markingMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x78350f,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff6b00,
      emissive: 0xff5500,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    this.disposableMaterials.push(concreteMat, rustedSteelMat, shelterMat, markingMat, beaconMat);

    this.island.outposts.forEach((op: OutpostSite) => {
      const outpostGroup = new THREE.Group();
      outpostGroup.position.set(op.x, op.y, op.z);

      // 1. Concrete Foundation & Helipad
      if (op.hasHelipad) {
        const padGeo = new THREE.CylinderGeometry(24, 26, 2.2, 8);
        this.disposableGeometries.push(padGeo);
        const pad = new THREE.Mesh(padGeo, concreteMat);
        pad.position.y = 1.0;
        pad.receiveShadow = true;
        pad.castShadow = true;
        outpostGroup.add(pad);

        // Helipad Ring + H emblem
        const ringGeo = new THREE.RingGeometry(15.5, 17.5, 24);
        ringGeo.rotateX(-Math.PI / 2);
        this.disposableGeometries.push(ringGeo);
        const ring = new THREE.Mesh(ringGeo, markingMat);
        ring.position.y = 2.15;
        outpostGroup.add(ring);

        const barGeo = new THREE.BoxGeometry(2.2, 0.15, 13);
        const crossGeo = new THREE.BoxGeometry(8, 0.15, 2.2);
        this.disposableGeometries.push(barGeo, crossGeo);
        const hLeft = new THREE.Mesh(barGeo, markingMat);
        hLeft.position.set(-4, 2.15, 0);
        const hRight = new THREE.Mesh(barGeo, markingMat);
        hRight.position.set(4, 2.15, 0);
        const hMid = new THREE.Mesh(crossGeo, markingMat);
        hMid.position.set(0, 2.15, 0);
        outpostGroup.add(hLeft, hRight, hMid);
      }

      // 2. Bio-Research Shelter Block + Roof AC Unit
      const shelterGeo = new THREE.BoxGeometry(16, 6.5, 10);
      const roofTrimGeo = new THREE.BoxGeometry(17, 1.1, 11);
      const acGeo = new THREE.BoxGeometry(4, 1.8, 3);
      this.disposableGeometries.push(shelterGeo, roofTrimGeo, acGeo);

      const shelter = new THREE.Mesh(shelterGeo, shelterMat);
      shelter.position.set(-28, 3.25, -14);
      shelter.castShadow = true;
      shelter.receiveShadow = true;
      outpostGroup.add(shelter);

      const roofTrim = new THREE.Mesh(roofTrimGeo, rustedSteelMat);
      roofTrim.position.set(-28, 6.8, -14);
      outpostGroup.add(roofTrim);

      const acUnit = new THREE.Mesh(acGeo, rustedSteelMat);
      acUnit.position.set(-26, 8.1, -14);
      outpostGroup.add(acUnit);

      // 3. Communications & Radar Tower
      if (op.hasTower) {
        const mastGeo = new THREE.CylinderGeometry(1.1, 2.4, 28, 6);
        const dishGeo = new THREE.ConeGeometry(4.6, 2.4, 12, 1, true);
        const beaconGeo = new THREE.SphereGeometry(0.95, 8, 8);
        this.disposableGeometries.push(mastGeo, dishGeo, beaconGeo);

        const mast = new THREE.Mesh(mastGeo, rustedSteelMat);
        mast.position.set(24, 14, -20);
        mast.castShadow = true;
        outpostGroup.add(mast);

        const dish = new THREE.Mesh(dishGeo, shelterMat);
        dish.position.set(24, 23, -18);
        dish.rotation.x = Math.PI * 0.35;
        outpostGroup.add(dish);

        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.set(24, 28.6, -20);
        outpostGroup.add(beacon);
        this.beaconLights.push(beacon);
      }

      // 4. High-Voltage Perimeter Fence Pylons
      if (op.hasFences) {
        const pylonGeo = new THREE.BoxGeometry(1.2, 11, 1.2);
        const crossbarGeo = new THREE.BoxGeometry(18, 0.35, 0.35);
        this.disposableGeometries.push(pylonGeo, crossbarGeo);

        const pylonCount = 8;
        for (let i = 0; i < pylonCount; i++) {
          const ang = (i / pylonCount) * Math.PI * 2;
          const px = Math.cos(ang) * (op.radius * 0.72);
          const pz = Math.sin(ang) * (op.radius * 0.72);
          const py = this.island.sampleHeight(op.x + px, op.z + pz) - op.y;

          const pylon = new THREE.Mesh(pylonGeo, rustedSteelMat);
          pylon.position.set(px, py + 5.2, pz);
          pylon.rotation.y = -ang;
          pylon.castShadow = true;
          outpostGroup.add(pylon);

          if (i % 2 === 0) {
            const rail = new THREE.Mesh(crossbarGeo, rustedSteelMat);
            rail.position.set(px, py + 8.5, pz);
            rail.rotation.y = -ang + Math.PI * 0.5;
            outpostGroup.add(rail);
          }
        }
      }

      this.group.add(outpostGroup);
    });
  }

  public update(time: number, cameraPos: THREE.Vector3, highDist: number, medDist: number): void {
    this.uniforms.uTime.value = time;

    // Update terrain chunk LODs based on camera distance
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      const dist = chunk.center.distanceTo(cameraPos);
      const targetLod = dist < highDist ? 0 : dist < medDist ? 1 : 2;
      if (targetLod !== chunk.activeLod) {
        chunk.lodMeshes[chunk.activeLod].visible = false;
        chunk.lodMeshes[targetLod].visible = true;
        chunk.activeLod = targetLod;
      }
    }

    // Animate waterfall shaders
    for (let i = 0; i < this.waterfallUniforms.length; i++) {
      this.waterfallUniforms[i].uTime.value = time;
    }

    // Animate waterfall mist particles
    for (let m = 0; m < this.mistSystems.length; m++) {
      const sys = this.mistSystems[m];
      const posAttr = sys.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < sys.speeds.length; i++) {
        const y = (sys.basePositions[i * 3 + 1] + time * sys.speeds[i] * 14) % 28;
        const spread = 1 + (y / 28) * 0.75;
        arr[i * 3] = sys.basePositions[i * 3] * spread;
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = sys.basePositions[i * 3 + 2] * spread;
      }
      posAttr.needsUpdate = true;
    }

    // Animate caldera steam plumes
    for (let s = 0; s < this.steamSystems.length; s++) {
      const sys = this.steamSystems[s];
      const posAttr = sys.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < sys.speeds.length; i++) {
        const y = (sys.basePositions[i * 3 + 1] + time * sys.speeds[i] * 18) % 190;
        const drift = Math.sin(time * 0.35 + i) * 14;
        arr[i * 3] = sys.basePositions[i * 3] + drift;
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = sys.basePositions[i * 3 + 2] + Math.cos(time * 0.25 + i) * 10;
      }
      posAttr.needsUpdate = true;
    }

    // Pulse outpost warning beacons cleanly
    const pulseScale = 0.85 + 0.35 * (0.5 + 0.5 * Math.sin(time * 3.4));
    for (let i = 0; i < this.beaconLights.length; i++) {
      this.beaconLights[i].scale.setScalar(pulseScale);
    }
  }

  public dispose(): void {
    this.texturePack.dispose();
    this.material.dispose();
    this.disposableGeometries.forEach((g) => g.dispose());
    this.disposableMaterials.forEach((m) => m.dispose());
  }
}
