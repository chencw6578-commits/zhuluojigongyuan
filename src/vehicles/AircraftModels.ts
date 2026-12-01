import * as THREE from 'three';
import { AircraftType } from '../types/game';

export interface AircraftRig {
  type: AircraftType;
  root: THREE.Group;
  nacelles: THREE.Object3D[];
  rotors: THREE.Object3D[];
  blurDiscs: THREE.Mesh[];
  wingtipAnchors: [THREE.Object3D, THREE.Object3D];
  floatAnchors: THREE.Object3D[];
  dispose: () => void;
}

function createRivetHullTexture(baseHex: string, stripeHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Panel seams
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.lineWidth = 2;
  for (let p = 32; p < 256; p += 64) {
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(256, p);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 256);
    ctx.stroke();
  }

  // Expedition stripe
  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 112, 256, 28);

  // Metallic rivets along seams
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (let y = 36; y < 256; y += 64) {
    for (let x = 8; x < 256; x += 16) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createAircraftRig(type: AircraftType, isSoftwareGl = false): AircraftRig {
  const root = new THREE.Group();
  const nacelles: THREE.Object3D[] = [];
  const rotors: THREE.Object3D[] = [];
  const blurDiscs: THREE.Mesh[] = [];
  const floatAnchors: THREE.Object3D[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const canopyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x102838,
      metalness: 0.1,
      roughness: 0.08,
      transmission: isSoftwareGl ? 0 : 0.6,
      transparent: true,
      opacity: isSoftwareGl ? 0.65 : 0.92,
      ior: 1.5,
      clearcoat: 1.0,
    }),
  );

  const darkMetalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x22262b, metalness: 0.82, roughness: 0.32 }));
  const redLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2222, emissiveIntensity: 3.0 }));
  const greenLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x22ff66, emissive: 0x22ff66, emissiveIntensity: 3.0 }));
  const blurMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const leftTip = new THREE.Object3D();
  const rightTip = new THREE.Object3D();
  root.add(leftTip, rightTip);

  if (type === 'tiltrotor') {
    const hullTex = createRivetHullTexture('#3d464d', '#f59e0b');
    textures.push(hullTex);
    const hullMat = trackMat(new THREE.MeshStandardMaterial({ map: hullTex, metalness: 0.52, roughness: 0.38 }));
    const accentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.35, roughness: 0.45 }));

    // 1. Main Fuselage + Nose + Sponsons
    const fuse = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 2.2, 9.6)), hullMat);
    fuse.castShadow = true;
    root.add(fuse);

    const nose = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.55, 3.2, 6)), hullMat);
    nose.rotation.x = Math.PI * 0.5;
    nose.position.set(0, -0.15, 6.2);
    nose.castShadow = true;
    root.add(nose);

    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 1.15, 2.6)), canopyMat);
    canopy.position.set(0, 0.72, 4.4);
    canopy.rotation.x = 0.28;
    root.add(canopy);

    // Side Landing Gear Sponsons + Skids
    for (const s of [-1, 1]) {
      const sponson = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.9, 5.2)), darkMetalMat);
      sponson.position.set(s * 1.45, -0.7, -0.2);
      root.add(sponson);

      const skid = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.12, 5.4, 6)), darkMetalMat);
      skid.rotation.x = Math.PI * 0.5;
      skid.position.set(s * 1.45, -1.65, 0.2);
      root.add(skid);
    }

    // 2. High-Mounted Main Wing + Twin Vertical Tail Stabilizers
    const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.2, 0.38, 2.1)), hullMat);
    wing.position.set(0, 1.15, 0.6);
    wing.castShadow = true;
    root.add(wing);

    const hTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 0.24, 1.4)), hullMat);
    hTail.position.set(0, 0.7, -4.6);
    root.add(hTail);

    for (const s of [-1, 1]) {
      const vTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 2.3, 1.6)), accentMat);
      vTail.position.set(s * 2.65, 1.65, -4.7);
      root.add(vTail);
    }

    // 3. Twin Tilting Engine Nacelles + 3-Blade Rotors + Blur Discs
    for (const s of [-1, 1]) {
      const nacelle = new THREE.Group();
      nacelle.position.set(s * 6.2, 1.15, 0.6);
      root.add(nacelle);
      nacelles.push(nacelle);

      const pod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.72, 0.65, 3.2, 10)), darkMetalMat);
      pod.rotation.x = Math.PI * 0.5;
      pod.castShadow = true;
      nacelle.add(pod);

      const intake = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.76, 0.76, 0.45, 10)), accentMat);
      intake.rotation.x = Math.PI * 0.5;
      intake.position.z = 1.45;
      nacelle.add(intake);

      const rotorHub = new THREE.Group();
      rotorHub.position.set(0, 0, 1.85);
      nacelle.add(rotorHub);
      rotors.push(rotorHub);

      const spinner = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.32, 0.85, 8)), accentMat);
      spinner.rotation.x = Math.PI * 0.5;
      rotorHub.add(spinner);

      const bladeGeo = trackGeo(new THREE.BoxGeometry(0.26, 3.3, 0.06));
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(bladeGeo, darkMetalMat);
        blade.rotation.z = (b / 3) * Math.PI * 2;
        blade.position.set(Math.cos(blade.rotation.z + Math.PI / 2) * 1.6, Math.sin(blade.rotation.z + Math.PI / 2) * 1.6, 0);
        rotorHub.add(blade);
      }

      const disc = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.45, 3.35, 24)), blurMat);
      rotorHub.add(disc);
      blurDiscs.push(disc);
    }

    // Wingtip Nav Lights + Anchors
    leftTip.position.set(-6.2, 1.25, -0.2);
    rightTip.position.set(6.2, 1.25, -0.2);
    const lNav = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 6, 6)), redLightMat);
    const rNav = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 6, 6)), greenLightMat);
    leftTip.add(lNav);
    rightTip.add(rNav);
  } else if (type === 'seaplane') {
    const hullTex = createRivetHullTexture('#d9d2be', '#b91c1c');
    textures.push(hullTex);
    const creamMat = trackMat(new THREE.MeshStandardMaterial({ map: hullTex, metalness: 0.25, roughness: 0.45 }));
    const oliveMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4a33, metalness: 0.35, roughness: 0.52 }));
    const stripeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.3, roughness: 0.42 }));

    // 1. Classic Seaplane Fuselage + Radial Engine Cowling
    const fuse = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 0.55, 7.8, 10)), creamMat);
    fuse.rotation.x = Math.PI * 0.5;
    fuse.castShadow = true;
    root.add(fuse);

    const cowl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.92, 1.0, 1.4, 12)), oliveMat);
    cowl.rotation.x = Math.PI * 0.5;
    cowl.position.z = 4.3;
    root.add(cowl);

    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.35, 0.9, 2.4)), canopyMat);
    canopy.position.set(0, 0.85, 1.2);
    root.add(canopy);

    // 2. Twin Biplane-Style Wings + Struts
    const topWing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.4, 0.24, 1.85)), creamMat);
    topWing.position.set(0, 1.45, 1.0);
    topWing.castShadow = true;
    root.add(topWing);

    const botWing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 0.22, 1.55)), oliveMat);
    botWing.position.set(0, -0.25, 0.8);
    botWing.castShadow = true;
    root.add(botWing);

    for (const s of [-1, 1]) {
      const strut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 1.8, 5)), darkMetalMat);
      strut.position.set(s * 3.4, 0.6, 0.9);
      root.add(strut);
    }

    // Tail Empennage
    const hTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.0, 0.16, 1.1)), stripeMat);
    hTail.position.set(0, 0.25, -3.5);
    root.add(hTail);
    const vTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 1.65, 1.3)), stripeMat);
    vTail.position.set(0, 0.95, -3.5);
    root.add(vTail);

    // 3. Twin Hydro-Pontoons (Floats) + Struts
    for (const s of [-1, 1]) {
      const pontoon = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.38, 0.28, 6.2, 8)), oliveMat);
      pontoon.rotation.x = Math.PI * 0.5;
      pontoon.position.set(s * 1.45, -1.75, 0.7);
      pontoon.castShadow = true;
      root.add(pontoon);

      const fStrut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 1.75, 5)), darkMetalMat);
      fStrut.position.set(s * 1.25, -0.95, 1.4);
      fStrut.rotation.z = s * 0.2;
      root.add(fStrut);

      const anchor = new THREE.Object3D();
      anchor.position.set(s * 1.45, -1.85, -1.5);
      root.add(anchor);
      floatAnchors.push(anchor);
    }

    // 4. Nose Propeller + Blur Disc
    const propHub = new THREE.Group();
    propHub.position.set(0, 0, 5.1);
    root.add(propHub);
    rotors.push(propHub);

    const spinner = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 0.7, 8)), stripeMat);
    spinner.rotation.x = Math.PI * 0.5;
    propHub.add(spinner);

    const propBlade = trackGeo(new THREE.BoxGeometry(0.22, 3.2, 0.05));
    const b1 = new THREE.Mesh(propBlade, darkMetalMat);
    const b2 = new THREE.Mesh(propBlade, darkMetalMat);
    b2.rotation.z = Math.PI * 0.5;
    propHub.add(b1, b2);

    const disc = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.65, 20)), blurMat);
    propHub.add(disc);
    blurDiscs.push(disc);

    leftTip.position.set(-5.7, 1.45, 0.4);
    rightTip.position.set(5.7, 1.45, 0.4);
    leftTip.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 6, 6)), redLightMat));
    rightTip.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 6, 6)), greenLightMat));
  } else {
    // Stealth Carbon Glider
    const carbonMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x181c22,
        metalness: 0.72,
        roughness: 0.24,
        clearcoat: 0.88,
        clearcoatRoughness: 0.12,
      }),
    );
    const cyanGlowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 2.5 }));

    const body = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.68, 7.6, 8)), carbonMat);
    body.rotation.x = Math.PI * 0.5;
    body.scale.set(1.25, 1.0, 0.72);
    body.castShadow = true;
    root.add(body);

    const canopy = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.62, 12, 8)), canopyMat);
    canopy.scale.set(0.95, 0.65, 2.3);
    canopy.position.set(0, 0.34, 1.3);
    root.add(canopy);

    // Swept Aero Wings
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.14, 1.55)), carbonMat);
      wing.position.set(s * 3.55, 0.08, -0.35);
      wing.rotation.y = s * -0.24;
      wing.rotation.z = s * 0.05;
      wing.castShadow = true;
      root.add(wing);

      // V-Tail
      const vTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.12, 0.85)), carbonMat);
      vTail.position.set(s * 0.85, 0.58, -3.2);
      vTail.rotation.z = s * 0.58;
      root.add(vTail);

      // Subtle Cyan Ion Accent Strip
      const ion = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.12, 1.1)), cyanGlowMat);
      ion.position.set(s * 0.55, -0.05, -2.9);
      root.add(ion);
    }

    leftTip.position.set(-7.0, 0.25, -1.2);
    rightTip.position.set(7.0, 0.25, -1.2);
    leftTip.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 6, 6)), redLightMat));
    rightTip.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 6, 6)), greenLightMat));
  }

  return {
    type,
    root,
    nacelles,
    rotors,
    blurDiscs,
    wingtipAnchors: [leftTip, rightTip],
    floatAnchors,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
