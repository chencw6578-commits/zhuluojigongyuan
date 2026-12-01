import * as THREE from 'three';
import { DinosaurSpecies } from '../types/game';

export interface DinosaurRig {
  root: THREE.Group;
  body: THREE.Object3D;
  neck?: THREE.Object3D;
  head?: THREE.Object3D;
  jaw?: THREE.Object3D;
  tail?: THREE.Object3D;
  legs: THREE.Object3D[];
  leftWing?: THREE.Object3D;
  rightWing?: THREE.Object3D;
  meshes: THREE.Mesh[];
  materials: THREE.MeshStandardMaterial[];
}

function makeDinoMat(color: number, roughness = 0.72, metalness = 0.04): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
  });
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.MeshStandardMaterial,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
  meshes?: THREE.Mesh[],
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  if (meshes) meshes.push(m);
  return m;
}

export function createDinosaurRig(species: DinosaurSpecies): DinosaurRig {
  const root = new THREE.Group();
  const meshes: THREE.Mesh[] = [];
  const materials: THREE.MeshStandardMaterial[] = [];
  const legs: THREE.Object3D[] = [];

  if (species === 'Brachiosaurus') {
    const hideMat = makeDinoMat(0x5b6c4a, 0.78);
    const bellyMat = makeDinoMat(0x889171, 0.85);
    const ridgeMat = makeDinoMat(0x3f4c34, 0.65);
    materials.push(hideMat, bellyMat, ridgeMat);

    const body = new THREE.Group();
    body.position.set(0, 8.2, 0);
    root.add(body);

    // Barrel torso + chest + rump
    addPart(body, new THREE.SphereGeometry(3.4, 12, 10), hideMat, [0, 0.4, 0.5], [0.18, 0, 0], [0.88, 1.05, 1.55], meshes);
    addPart(body, new THREE.SphereGeometry(2.7, 10, 8), bellyMat, [0, -0.5, 0.3], [0.18, 0, 0], [0.82, 0.88, 1.35], meshes);

    // 4 Pillar Legs (pivoted at hip/shoulder)
    const legGeo = new THREE.CylinderGeometry(0.82, 0.65, 8.4, 8);
    const footGeo = new THREE.CylinderGeometry(0.85, 0.98, 1.1, 8);
    const legOffsets: Array<[number, number, number, number]> = [
      [-2.1, 0.6, 3.2, 1.1],
      [2.1, 0.6, 3.2, 1.1],
      [-2.0, -0.4, -3.1, 0.9],
      [2.0, -0.4, -3.1, 0.9],
    ];
    for (const [lx, ly, lz, scaleY] of legOffsets) {
      const hip = new THREE.Group();
      hip.position.set(lx, ly, lz);
      addPart(hip, legGeo, hideMat, [0, -4.1 * scaleY, 0], [0, 0, 0], [1, scaleY, 1], meshes);
      addPart(hip, footGeo, ridgeMat, [0, -7.8 * scaleY, 0.15], [0, 0, 0], [1, 1, 1], meshes);
      body.add(hip);
      legs.push(hip);
    }

    // Long Articulated Neck + Crest Head
    const neck = new THREE.Group();
    neck.position.set(0, 2.2, 3.8);
    neck.rotation.x = -0.42;
    body.add(neck);
    addPart(neck, new THREE.CylinderGeometry(1.1, 1.75, 10.5, 8), hideMat, [0, 5.0, 0], [0, 0, 0], [1, 1, 1], meshes);
    addPart(neck, new THREE.CylinderGeometry(0.78, 1.12, 8.5, 8), hideMat, [0, 13.5, -0.4], [-0.15, 0, 0], [1, 1, 1], meshes);

    const head = new THREE.Group();
    head.position.set(0, 17.6, -0.7);
    neck.add(head);
    addPart(head, new THREE.BoxGeometry(1.5, 1.25, 2.8), hideMat, [0, 0, 1.0], [0.1, 0, 0], [1, 1, 1], meshes);
    addPart(head, new THREE.SphereGeometry(0.75, 8, 8), ridgeMat, [0, 0.85, 0.4], [0, 0, 0], [0.7, 1.1, 1.2], meshes);

    // Sweeping Tail
    const tail = new THREE.Group();
    tail.position.set(0, -0.3, -4.2);
    body.add(tail);
    addPart(tail, new THREE.ConeGeometry(1.3, 12.5, 8), hideMat, [0, -1.2, -5.8], [-Math.PI * 0.56, 0, 0], [1, 1, 1], meshes);

    return { root, body, neck, head, tail, legs, meshes, materials };
  }

  if (species === 'TyrannosaurusRex') {
    const hideMat = makeDinoMat(0x5c3626, 0.7);
    const stripeMat = makeDinoMat(0x2e1e18, 0.62);
    const toothMat = makeDinoMat(0xe8dfc8, 0.35);
    materials.push(hideMat, stripeMat, toothMat);

    const body = new THREE.Group();
    body.position.set(0, 4.9, 0);
    root.add(body);

    // Heavy horizontal theropod torso + dorsal stripes
    addPart(body, new THREE.SphereGeometry(2.1, 10, 8), hideMat, [0, 0.2, 0.2], [0.12, 0, 0], [0.85, 0.98, 1.65], meshes);
    addPart(body, new THREE.BoxGeometry(1.3, 0.6, 4.8), stripeMat, [0, 1.5, 0.2], [0.1, 0, 0], [1, 1, 1], meshes);

    // Tiny iconic forelimbs
    addPart(body, new THREE.CylinderGeometry(0.18, 0.14, 1.5, 6), hideMat, [-1.25, -0.4, 2.5], [0.7, 0, 0.2], [1, 1, 1], meshes);
    addPart(body, new THREE.CylinderGeometry(0.18, 0.14, 1.5, 6), hideMat, [1.25, -0.4, 2.5], [0.7, 0, -0.2], [1, 1, 1], meshes);

    // Muscular Hind Legs
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 1.45, -0.2, -0.3);
      addPart(hip, new THREE.CylinderGeometry(0.75, 0.5, 2.8, 7), hideMat, [0, -1.2, 0.2], [0.35, 0, 0], [1, 1, 1.25], meshes);
      addPart(hip, new THREE.CylinderGeometry(0.45, 0.35, 2.9, 7), hideMat, [0, -3.2, -0.15], [-0.25, 0, 0], [1, 1, 1], meshes);
      addPart(hip, new THREE.BoxGeometry(1.1, 0.45, 1.8), stripeMat, [0, -4.55, 0.5], [0, 0, 0], [1, 1, 1], meshes);
      body.add(hip);
      legs.push(hip);
    }

    // Thick Neck + Massive Skull + Hinged Jaw
    const neck = new THREE.Group();
    neck.position.set(0, 0.9, 3.0);
    body.add(neck);
    addPart(neck, new THREE.CylinderGeometry(1.05, 1.45, 2.8, 8), hideMat, [0, 0.7, 0.8], [0.78, 0, 0], [1, 1, 1], meshes);

    const head = new THREE.Group();
    head.position.set(0, 1.5, 2.0);
    neck.add(head);
    addPart(head, new THREE.BoxGeometry(1.8, 1.25, 3.4), hideMat, [0, 0.45, 1.2], [0, 0, 0], [1, 1, 1], meshes);
    addPart(head, new THREE.BoxGeometry(1.6, 0.3, 2.9), toothMat, [0, -0.15, 1.25], [0, 0, 0], [1, 1, 1], meshes);

    const jaw = new THREE.Group();
    jaw.position.set(0, -0.25, 0.2);
    head.add(jaw);
    addPart(jaw, new THREE.BoxGeometry(1.45, 0.6, 2.9), stripeMat, [0, -0.25, 1.2], [0, 0, 0], [1, 1, 1], meshes);

    // Counter-balanced Tail
    const tail = new THREE.Group();
    tail.position.set(0, 0.3, -2.6);
    body.add(tail);
    addPart(tail, new THREE.ConeGeometry(1.25, 9.2, 8), hideMat, [0, 0.1, -4.4], [-Math.PI * 0.5, 0, 0], [0.85, 1, 0.9], meshes);

    return { root, body, neck, head, jaw, tail, legs, meshes, materials };
  }

  if (species === 'Triceratops') {
    const hideMat = makeDinoMat(0x6e604e, 0.8);
    const frillMat = makeDinoMat(0x875c43, 0.68);
    const hornMat = makeDinoMat(0xebe3cf, 0.35);
    materials.push(hideMat, frillMat, hornMat);

    const body = new THREE.Group();
    body.position.set(0, 2.4, 0);
    root.add(body);

    addPart(body, new THREE.SphereGeometry(1.75, 10, 8), hideMat, [0, 0.2, 0], [0, 0, 0], [0.95, 0.9, 1.45], meshes);

    const legGeo = new THREE.CylinderGeometry(0.45, 0.38, 2.5, 7);
    const offsets: Array<[number, number, number]> = [
      [-1.1, -0.2, 1.4],
      [1.1, -0.2, 1.4],
      [-1.1, -0.2, -1.4],
      [1.1, -0.2, -1.4],
    ];
    for (const [lx, ly, lz] of offsets) {
      const hip = new THREE.Group();
      hip.position.set(lx, ly, lz);
      addPart(hip, legGeo, hideMat, [0, -1.1, 0], [0, 0, 0], [1, 1, 1], meshes);
      body.add(hip);
      legs.push(hip);
    }

    const head = new THREE.Group();
    head.position.set(0, 0.4, 2.3);
    body.add(head);
    addPart(head, new THREE.BoxGeometry(1.3, 1.15, 2.1), hideMat, [0, -0.1, 0.9], [0.15, 0, 0], [1, 1, 1], meshes);
    // Iconic Bone Frill
    addPart(head, new THREE.CylinderGeometry(1.75, 1.5, 0.35, 10), frillMat, [0, 0.8, 0.1], [Math.PI * 0.35, 0, 0], [1.1, 1, 0.85], meshes);
    // 3 Horns
    const browGeo = new THREE.ConeGeometry(0.18, 2.1, 6);
    addPart(head, browGeo, hornMat, [-0.55, 0.55, 1.9], [Math.PI * 0.42, 0, 0.12], [1, 1, 1], meshes);
    addPart(head, browGeo, hornMat, [0.55, 0.55, 1.9], [Math.PI * 0.42, 0, -0.12], [1, 1, 1], meshes);
    addPart(head, new THREE.ConeGeometry(0.16, 0.95, 6), hornMat, [0, 0.25, 2.05], [Math.PI * 0.28, 0, 0], [1, 1, 1], meshes);

    const tail = new THREE.Group();
    tail.position.set(0, 0, -2.2);
    body.add(tail);
    addPart(tail, new THREE.ConeGeometry(0.65, 3.8, 7), hideMat, [0, -0.2, -1.8], [-Math.PI * 0.55, 0, 0], [1, 1, 1], meshes);

    return { root, body, head, tail, legs, meshes, materials };
  }

  if (species === 'Ankylosaurus') {
    const shellMat = makeDinoMat(0x575243, 0.85);
    const spikeMat = makeDinoMat(0x8d836b, 0.55);
    materials.push(shellMat, spikeMat);

    const body = new THREE.Group();
    body.position.set(0, 1.65, 0);
    root.add(body);

    addPart(body, new THREE.SphereGeometry(1.85, 10, 8), shellMat, [0, 0.1, 0], [0, 0, 0], [1.15, 0.62, 1.55], meshes);
    // Dorsal Osteoderm Plates
    for (let s = -1; s <= 1; s += 2) {
      for (let z = -1.5; z <= 1.5; z += 1.0) {
        addPart(body, new THREE.ConeGeometry(0.32, 0.75, 5), spikeMat, [s * 1.45, 0.35, z], [0, 0, -s * 0.6], [1, 1, 1], meshes);
      }
    }

    const legGeo = new THREE.CylinderGeometry(0.38, 0.34, 1.6, 6);
    for (const [lx, lz] of [[-1.1, 1.3], [1.1, 1.3], [-1.1, -1.3], [1.1, -1.3]]) {
      const hip = new THREE.Group();
      hip.position.set(lx, -0.2, lz);
      addPart(hip, legGeo, shellMat, [0, -0.75, 0], [0, 0, 0], [1, 1, 1], meshes);
      body.add(hip);
      legs.push(hip);
    }

    const head = new THREE.Group();
    head.position.set(0, 0.1, 2.6);
    body.add(head);
    addPart(head, new THREE.BoxGeometry(1.25, 0.75, 1.4), shellMat, [0, 0, 0.5], [0, 0, 0], [1, 1, 1], meshes);

    const tail = new THREE.Group();
    tail.position.set(0, 0.1, -2.3);
    body.add(tail);
    addPart(tail, new THREE.CylinderGeometry(0.22, 0.45, 3.8, 6), shellMat, [0, 0, -1.8], [Math.PI * 0.5, 0, 0], [1, 1, 1], meshes);
    addPart(tail, new THREE.DodecahedronGeometry(0.72, 0), spikeMat, [0, 0, -3.7], [0, 0, 0], [1.2, 0.85, 1.1], meshes);

    return { root, body, head, tail, legs, meshes, materials };
  }

  if (species === 'Velociraptor') {
    const hideMat = makeDinoMat(0x7c5938, 0.72);
    const stripeMat = makeDinoMat(0x2a231c, 0.65);
    materials.push(hideMat, stripeMat);

    const body = new THREE.Group();
    body.position.set(0, 1.55, 0);
    root.add(body);

    addPart(body, new THREE.SphereGeometry(0.62, 8, 7), hideMat, [0, 0.1, 0], [0.1, 0, 0], [0.72, 0.78, 1.65], meshes);
    addPart(body, new THREE.BoxGeometry(0.32, 0.2, 1.6), stripeMat, [0, 0.5, 0], [0, 0, 0], [1, 1, 1], meshes);

    for (const s of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(s * 0.45, -0.1, -0.1);
      addPart(hip, new THREE.CylinderGeometry(0.2, 0.14, 1.45, 6), hideMat, [0, -0.7, 0], [0.2, 0, 0], [1, 1, 1], meshes);
      body.add(hip);
      legs.push(hip);
    }

    const neck = new THREE.Group();
    neck.position.set(0, 0.3, 0.9);
    body.add(neck);
    addPart(neck, new THREE.CylinderGeometry(0.24, 0.34, 1.25, 6), hideMat, [0, 0.45, 0.35], [0.7, 0, 0], [1, 1, 1], meshes);

    const head = new THREE.Group();
    head.position.set(0, 0.85, 0.85);
    neck.add(head);
    addPart(head, new THREE.BoxGeometry(0.45, 0.42, 1.25), hideMat, [0, 0, 0.5], [0, 0, 0], [1, 1, 1], meshes);

    const tail = new THREE.Group();
    tail.position.set(0, 0.1, -0.95);
    body.add(tail);
    addPart(tail, new THREE.ConeGeometry(0.3, 3.6, 6), stripeMat, [0, 0.05, -1.75], [-Math.PI * 0.5, 0, 0], [1, 1, 1], meshes);

    return { root, body, neck, head, tail, legs, meshes, materials };
  }

  if (species === 'Quetzalcoatlus' || species === 'Pteranodon') {
    const isQuetzal = species === 'Quetzalcoatlus';
    const wingSpan = isQuetzal ? 6.5 : 4.2;
    const bodyMat = makeDinoMat(isQuetzal ? 0x695a4b : 0x5c6870, 0.72);
    const wingMat = makeDinoMat(isQuetzal ? 0x9b8262 : 0x7c8675, 0.82);
    wingMat.side = THREE.DoubleSide;
    materials.push(bodyMat, wingMat);

    const body = new THREE.Group();
    root.add(body);

    addPart(body, new THREE.ConeGeometry(0.45, 2.2, 7), bodyMat, [0, 0, 0], [Math.PI * 0.5, 0, 0], [0.9, 1, 0.75], meshes);
    // Long pointed beak & cranial crest
    addPart(body, new THREE.ConeGeometry(0.18, 2.1, 6), bodyMat, [0, 0.15, 2.1], [Math.PI * 0.5, 0, 0], [0.6, 1, 1], meshes);
    addPart(body, new THREE.ConeGeometry(0.22, 1.4, 5), bodyMat, [0, 0.45, 0.6], [-Math.PI * 0.35, 0, 0], [0.35, 1, 0.9], meshes);

    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          0, 0, 0.7,
          wingSpan, 0.15, -0.1,
          0, 0, -0.9,
          0, 0, -0.9,
          wingSpan, 0.15, -0.1,
          wingSpan * 0.55, 0.05, -1.1,
        ]),
        3,
      ),
    );
    wingGeo.computeVertexNormals();

    const leftWing = new THREE.Group();
    addPart(leftWing, wingGeo, wingMat, [0, 0, 0], [0, 0, 0], [-1, 1, 1], meshes);
    body.add(leftWing);

    const rightWing = new THREE.Group();
    addPart(rightWing, wingGeo.clone(), wingMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], meshes);
    body.add(rightWing);

    return { root, body, leftWing, rightWing, legs, meshes, materials };
  }

  // Mosasaurus (Marine Leviathan)
  const backMat = makeDinoMat(0x1f3a47, 0.35, 0.08);
  const bellyMat = makeDinoMat(0x6e858c, 0.45, 0.05);
  materials.push(backMat, bellyMat);

  const body = new THREE.Group();
  root.add(body);
  addPart(body, new THREE.SphereGeometry(2.2, 10, 8), backMat, [0, 0, 0], [0, 0, 0], [0.85, 0.78, 3.6], meshes);
  addPart(body, new THREE.SphereGeometry(1.9, 10, 8), bellyMat, [0, -0.4, 0], [0, 0, 0], [0.75, 0.6, 3.2], meshes);

  const head = new THREE.Group();
  head.position.set(0, 0, 6.8);
  body.add(head);
  addPart(head, new THREE.ConeGeometry(1.25, 4.8, 7), backMat, [0, 0.25, 1.8], [Math.PI * 0.5, 0, 0], [0.85, 1, 0.65], meshes);

  // 4 Paddles
  const paddleGeo = new THREE.ConeGeometry(0.85, 3.8, 4);
  for (const [px, pz, rotZ] of [
    [-1.8, 3.5, 1.2],
    [1.8, 3.5, -1.2],
    [-1.4, -2.5, 1.1],
    [1.4, -2.5, -1.1],
  ]) {
    addPart(body, paddleGeo, backMat, [px, -0.5, pz], [0.2, 0, rotZ], [0.4, 1, 1], meshes);
  }

  const tail = new THREE.Group();
  tail.position.set(0, 0, -6.5);
  body.add(tail);
  addPart(tail, new THREE.ConeGeometry(1.15, 8.5, 7), backMat, [0, 0, -4.0], [-Math.PI * 0.5, 0, 0], [0.7, 1, 1], meshes);
  addPart(tail, new THREE.BoxGeometry(0.35, 3.6, 2.2), backMat, [0, 0.8, -7.8], [-0.35, 0, 0], [1, 1, 1], meshes);

  return { root, body, head, tail, legs, meshes, materials };
}
