import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { TimeOfDay } from '../types/game';

interface PresetLighting {
  elevationDeg: number;
  azimuthDeg: number;
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
}

const TIME_PRESETS: Record<TimeOfDay, PresetLighting> = {
  dawn: {
    elevationDeg: 11,
    azimuthDeg: 112,
    turbidity: 6.5,
    rayleigh: 2.3,
    mieCoefficient: 0.006,
    mieDirectionalG: 0.82,
    sunColor: 0xffb37a,
    sunIntensity: 2.4,
    hemiSky: 0x8ea9d4,
    hemiGround: 0x3b3228,
    hemiIntensity: 0.8,
    fogColor: 0x9aa4b8,
    fogDensity: 0.00018,
    exposure: 0.95,
  },
  noon: {
    elevationDeg: 58,
    azimuthDeg: 155,
    turbidity: 3.4,
    rayleigh: 1.15,
    mieCoefficient: 0.0035,
    mieDirectionalG: 0.78,
    sunColor: 0xfff8ea,
    sunIntensity: 3.1,
    hemiSky: 0x8cc6ff,
    hemiGround: 0x3d4d32,
    hemiIntensity: 0.95,
    fogColor: 0x9ec6e0,
    fogDensity: 0.00014,
    exposure: 1.05,
  },
  golden: {
    elevationDeg: 17,
    azimuthDeg: 225,
    turbidity: 5.8,
    rayleigh: 2.1,
    mieCoefficient: 0.0055,
    mieDirectionalG: 0.84,
    sunColor: 0xffcb8c,
    sunIntensity: 2.9,
    hemiSky: 0x9ab8dc,
    hemiGround: 0x453b2c,
    hemiIntensity: 0.85,
    fogColor: 0xc2b29e,
    fogDensity: 0.00016,
    exposure: 1.02,
  },
  dusk: {
    elevationDeg: 5.5,
    azimuthDeg: 252,
    turbidity: 8.5,
    rayleigh: 3.1,
    mieCoefficient: 0.008,
    mieDirectionalG: 0.86,
    sunColor: 0xff7b47,
    sunIntensity: 2.0,
    hemiSky: 0x6779a6,
    hemiGround: 0x262129,
    hemiIntensity: 0.72,
    fogColor: 0x7e6d7d,
    fogDensity: 0.00021,
    exposure: 0.92,
  },
};

export class AtmosphereSystem {
  public readonly sky: Sky;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.FogExp2;
  public readonly sunDirection = new THREE.Vector3();
  public readonly sunColor = new THREE.Color();
  public readonly skyColor = new THREE.Color();
  public readonly fogColor = new THREE.Color();
  public fogDensity = 0.00016;

  private readonly envTexture: THREE.Texture;
  private readonly cloudGroup = new THREE.Group();
  private cloudMesh: THREE.InstancedMesh | null = null;
  private cloudTexture: THREE.CanvasTexture | null = null;
  private cloudMaterial: THREE.MeshBasicMaterial | null = null;
  private cloudGeometry: THREE.PlaneGeometry | null = null;
  private cloudBaseData: Array<{ x: number; y: number; z: number; sx: number; sy: number; speed: number; rot: number }> = [];
  private readonly dummy = new THREE.Object3D();

  constructor(private readonly scene: THREE.Scene, private readonly renderer: THREE.WebGLRenderer) {
    // 1. Studio / Atmospheric Environment Map via PMREM + RoomEnvironment (Skill requirement)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = this.envTexture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 2. Physical Sky Shader
    this.sky = new Sky();
    this.sky.scale.setScalar(24000);
    scene.add(this.sky);

    // 3. Key Directional Sun Light + Tight Shadow Frustum Tracking
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.9);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 420;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 50;
    this.sunLight.shadow.camera.far = 2600;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 4. Cool/Warm Hemisphere Fill
    this.hemiLight = new THREE.HemisphereLight(0x9ab8dc, 0x453b2c, 0.85);
    scene.add(this.hemiLight);

    // 5. Horizon-matched Exponential Height/Distance Fog
    this.fog = new THREE.FogExp2(0xc2b29e, 0.00016);
    scene.fog = this.fog;

    scene.add(this.cloudGroup);
    this.buildCloudLayer(340);
    this.applyTimeOfDay('golden');
  }

  private createCloudPuffTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 256, 256);
    // Layered soft volumetric puffs
    const puffs = [
      { x: 128, y: 128, r: 105, a: 0.36 },
      { x: 90, y: 136, r: 78, a: 0.3 },
      { x: 168, y: 138, r: 74, a: 0.28 },
      { x: 125, y: 98, r: 72, a: 0.26 },
    ];
    for (const p of puffs) {
      const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r);
      grad.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
      grad.addColorStop(0.55, `rgba(242, 246, 252, ${p.a * 0.48})`);
      grad.addColorStop(1, 'rgba(242, 246, 252, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  public buildCloudLayer(count: number): void {
    if (this.cloudMesh) {
      this.cloudGroup.remove(this.cloudMesh);
      this.cloudMesh.dispose();
      this.cloudMesh = null;
    }
    if (!this.cloudTexture) this.cloudTexture = this.createCloudPuffTexture();
    if (!this.cloudGeometry) this.cloudGeometry = new THREE.PlaneGeometry(1, 1);
    if (!this.cloudMaterial) {
      this.cloudMaterial = new THREE.MeshBasicMaterial({
        map: this.cloudTexture,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true,
      });
    }

    const inst = new THREE.InstancedMesh(this.cloudGeometry, this.cloudMaterial, count);
    inst.frustumCulled = false;
    this.cloudBaseData = [];

    let seed = 918273;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Cluster puffs into ~45 natural cumulus banks across 9km sky
    const bankCount = Math.max(12, Math.floor(count / 7));
    const banks = Array.from({ length: bankCount }, () => ({
      cx: (rand() - 0.5) * 9000,
      cy: 460 + rand() * 340,
      cz: (rand() - 0.5) * 9000,
      speed: 6 + rand() * 9,
    }));

    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const b = banks[i % bankCount];
      const x = b.cx + (rand() - 0.5) * 520;
      const y = b.cy + (rand() - 0.5) * 55;
      const z = b.cz + (rand() - 0.5) * 520;
      const sx = 280 + rand() * 340;
      const sy = 120 + rand() * 140;
      const rot = rand() * Math.PI * 2;
      this.cloudBaseData.push({ x, y, z, sx, sy, speed: b.speed, rot });

      const shade = 0.86 + rand() * 0.14;
      color.setRGB(shade, shade * 0.99, shade * 0.98);
      inst.setColorAt(i, color);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

    this.cloudMesh = inst;
    this.cloudGroup.add(inst);
  }

  public applyTimeOfDay(presetKey: TimeOfDay): void {
    const p = TIME_PRESETS[presetKey];
    const phi = THREE.MathUtils.degToRad(90 - p.elevationDeg);
    const theta = THREE.MathUtils.degToRad(p.azimuthDeg);
    this.sunDirection.setFromSphericalCoords(1, phi, theta).normalize();

    const uniforms = this.sky.material.uniforms;
    uniforms['turbidity'].value = p.turbidity;
    uniforms['rayleigh'].value = p.rayleigh;
    uniforms['mieCoefficient'].value = p.mieCoefficient;
    uniforms['mieDirectionalG'].value = p.mieDirectionalG;
    uniforms['sunPosition'].value.copy(this.sunDirection);

    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.sunColor.copy(this.sunLight.color);

    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.skyColor.copy(this.hemiLight.color);

    this.fog.color.setHex(p.fogColor);
    this.fog.density = p.fogDensity;
    this.fogColor.copy(this.fog.color);
    this.fogDensity = p.fogDensity;

    if (this.cloudMaterial) {
      this.cloudMaterial.color.copy(this.sunColor).lerp(new THREE.Color(0xffffff), 0.55);
    }

    this.renderer.toneMappingExposure = p.exposure;
  }

  public setShadowConfig(enabled: boolean, mapSize: number): void {
    this.sunLight.castShadow = enabled;
    if (this.sunLight.shadow.mapSize.width !== mapSize) {
      this.sunLight.shadow.mapSize.set(mapSize, mapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  public update(time: number, playerPos: THREE.Vector3, cameraPos: THREE.Vector3): void {
    // Keep directional light shadow frustum centered around player aircraft
    const snap = 16;
    const sx = Math.round(playerPos.x / snap) * snap;
    const sz = Math.round(playerPos.z / snap) * snap;
    this.sunLight.target.position.set(sx, 80, sz);
    this.sunLight.position.set(
      sx + this.sunDirection.x * 1200,
      80 + this.sunDirection.y * 1200,
      sz + this.sunDirection.z * 1200,
    );

    // Billboard & gently drift volumetric-look cloud puffs
    if (this.cloudMesh) {
      for (let i = 0; i < this.cloudBaseData.length; i++) {
        const c = this.cloudBaseData[i];
        const driftedX = ((c.x + time * c.speed + 4500) % 9000) - 4500;
        this.dummy.position.set(driftedX, c.y, c.z);
        this.dummy.lookAt(cameraPos);
        this.dummy.scale.set(c.sx, c.sy, 1);
        this.dummy.updateMatrix();
        this.cloudMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.cloudMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.envTexture.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.cloudMesh?.dispose();
    this.cloudTexture?.dispose();
    this.cloudMaterial?.dispose();
    this.cloudGeometry?.dispose();
  }
}
