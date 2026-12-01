import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { DinosaurSystem } from '../ecosystem/DinosaurSystem';
import { VegetationSystem } from '../ecosystem/VegetationSystem';
import { IslandData } from '../terrain/IslandGenerator';
import { TerrainSystem } from '../terrain/TerrainSystem';
import { createWaterSystem, WaterSystem } from '../terrain/WaterSystem';
import {
  AircraftType,
  CameraMode,
  DinosaurDossier,
  FlightMode,
  HUDTelemetry,
  LandmarkWaypoint,
  QualityTier,
  TimeOfDay,
} from '../types/game';
import { FlightController, FlightInputState } from '../vehicles/FlightPhysics';
import { AtmosphereSystem } from './AtmosphereSystem';
import { AudioEngine } from './AudioEngine';
import { detectSoftwareWebGL, QUALITY_PRESETS } from './QualityConfig';

const SpeedVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSpeedBlur: { value: 0 },
    uVignette: { value: 0.28 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSpeedBlur;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);

      vec4 col = texture2D(tDiffuse, vUv);
      if (uSpeedBlur > 0.005) {
        float radial = smoothstep(0.18, 0.72, dist) * uSpeedBlur;
        vec2 offset = dir * radial * 0.022;
        float r = texture2D(tDiffuse, vUv - offset).r;
        float b = texture2D(tDiffuse, vUv + offset).b;
        vec4 blur1 = texture2D(tDiffuse, vUv - offset * 0.5);
        col.rgb = mix(col.rgb, vec3(r, (col.g + blur1.g) * 0.5, b), 0.72);
      }

      float vig = smoothstep(0.38, 0.96, dist) * uVignette;
      col.rgb *= (1.0 - vig);
      gl_FragColor = col;
    }
  `,
};

export interface EngineCallbacks {
  onTelemetry: (telemetry: HUDTelemetry) => void;
  onContextLost: (lost: boolean) => void;
}

export class GameEngine {
  public readonly isSoftwareGl: boolean;
  public readonly island: IslandData;
  public readonly landmarks: LandmarkWaypoint[];

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer | null = null;
  private readonly bloomPass: UnrealBloomPass | null = null;
  private readonly speedPass: ShaderPass | null = null;

  private readonly atmosphere: AtmosphereSystem;
  private readonly terrain: TerrainSystem;
  private readonly water: WaterSystem;
  private readonly vegetation: VegetationSystem;
  private readonly dinosaurs: DinosaurSystem;
  private readonly flight: FlightController;
  public readonly audio = new AudioEngine();

  private qualityTier: QualityTier;
  private currentTimeOfDay: TimeOfDay = 'golden';

  // Bio-Scanner & Documentary Lock-On State
  private scanActive = false;
  private scanRadius = 0;
  private scanIntensity = 0;
  private readonly scanOrigin = new THREE.Vector3();
  private lockedDinoId: string | null = null;

  // Mosasaurus Splash Particle Burst
  private readonly splashPoints: THREE.Points;
  private readonly splashVel: Float32Array;
  private splashAge = 99;

  // Input & Loop
  private readonly input: FlightInputState = {
    pitchUp: false,
    pitchDown: false,
    rollLeft: false,
    rollRight: false,
    yawLeft: false,
    yawRight: false,
    throttleUp: false,
    throttleDown: false,
    boost: false,
  };

  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private hudTimer = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;

  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpDinoPos = new THREE.Vector3();

  constructor(
    private readonly mountEl: HTMLElement,
    private readonly callbacks: EngineCallbacks,
    initialQuality: QualityTier = 'high',
  ) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.qualityTier = initialQuality;
    const preset = QUALITY_PRESETS[initialQuality];

    // 1. WebGLRenderer setup with Software-WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, preset.pixelRatioMax),
    );
    this.renderer.setSize(mountEl.clientWidth || window.innerWidth, mountEl.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && preset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mountEl.appendChild(this.renderer.domElement);

    // WebGL context loss safety
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    // 2. Scene & Camera (12km far plane for 8km island + ocean horizon)
    this.scene = new THREE.Scene();
    const aspect = (mountEl.clientWidth || window.innerWidth) / Math.max(1, mountEl.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.8, 18000);

    // 3. World Generation & Systems
    this.island = new IslandData();
    this.landmarks = this.island.landmarks;

    this.atmosphere = new AtmosphereSystem(this.scene, this.renderer);
    this.terrain = new TerrainSystem(this.island, this.renderer.capabilities.getMaxAnisotropy());
    this.scene.add(this.terrain.group);

    this.water = createWaterSystem(this.island.terrainMapTexture);
    this.scene.add(this.water.mesh);

    this.vegetation = new VegetationSystem(this.island);
    this.scene.add(this.vegetation.group);

    this.dinosaurs = new DinosaurSystem(this.island);
    this.scene.add(this.dinosaurs.group);

    this.flight = new FlightController(this.island, this.isSoftwareGl);
    this.scene.add(this.flight.container);
    this.scene.add(this.flight.getTrailObject());

    // Mosasaurus Ocean Breach Splash Burst
    const splashCount = 80;
    const splashPos = new Float32Array(splashCount * 3);
    this.splashVel = new Float32Array(splashCount * 3);
    const splashGeo = new THREE.BufferGeometry();
    splashGeo.setAttribute('position', new THREE.BufferAttribute(splashPos, 3));
    const splashMat = new THREE.PointsMaterial({
      color: 0xeef8fc,
      size: 6.5,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.splashPoints = new THREE.Points(splashGeo, splashMat);
    this.splashPoints.visible = false;
    this.splashPoints.frustumCulled = false;
    this.scene.add(this.splashPoints);

    this.dinosaurs.onTRexRoar = (dist) => {
      this.audio.playTRexRoar(dist);
      if (dist < 420) {
        this.flight.triggerShake((1 - dist / 420) * 1.1);
      }
    };

    this.dinosaurs.onMosasaurusBreach = (x, z) => {
      this.water.triggerBreach(x, z);
      this.spawnSplash(x, z);
    };

    // 4. Post-Processing Pipeline (skipped on Software WebGL per directive)
    if (!this.isSoftwareGl) {
      const w = mountEl.clientWidth || window.innerWidth;
      const h = mountEl.clientHeight || window.innerHeight;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.4, 0.55, 0.92);
      this.composer.addPass(this.bloomPass);

      this.speedPass = new ShaderPass(SpeedVignetteShader);
      this.composer.addPass(this.speedPass);

      this.composer.addPass(new OutputPass());
    }

    this.applyQualityPreset(initialQuality);

    // Pre-compile shaders on hardware GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    // Aim initial flight approach straight toward South Bio-Dock & Emerald Lagoon
    this.flight.teleportTo(-320, 215, 2550, Math.PI * 0.98);
    this.tick();
  }

  private spawnSplash(x: number, z: number): void {
    this.splashAge = 0;
    this.splashPoints.visible = true;
    const pos = this.splashPoints.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < 80; i++) {
      arr[i * 3] = x + (Math.random() - 0.5) * 18;
      arr[i * 3 + 1] = 1 + Math.random() * 4;
      arr[i * 3 + 2] = z + (Math.random() - 0.5) * 18;

      const ang = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 24;
      this.splashVel[i * 3] = Math.cos(ang) * spd;
      this.splashVel[i * 3 + 1] = 18 + Math.random() * 26;
      this.splashVel[i * 3 + 2] = Math.sin(ang) * spd;
    }
    pos.needsUpdate = true;
  }

  public applyQualityPreset(tier: QualityTier): void {
    this.qualityTier = tier;
    const preset = QUALITY_PRESETS[tier];
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, preset.pixelRatioMax),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && preset.shadowsEnabled;
    this.atmosphere.setShadowConfig(!this.isSoftwareGl && preset.shadowsEnabled, preset.shadowMapSize);
    this.vegetation.setDensityMultiplier(preset.vegetationMultiplier);
    this.atmosphere.buildCloudLayer(preset.cloudCount);
    this.water.setWaveCount(preset.waterWaveCount);

    if (this.bloomPass) {
      this.bloomPass.enabled = preset.postProcessing && preset.bloomEnabled;
    }
    if (this.speedPass) {
      this.speedPass.enabled = preset.postProcessing;
    }
  }

  public setTimeOfDay(tod: TimeOfDay): void {
    this.currentTimeOfDay = tod;
    this.atmosphere.applyTimeOfDay(tod);
  }

  public setAircraft(type: AircraftType): void {
    this.flight.switchAircraft(type);
  }

  public setFlightMode(mode: FlightMode): void {
    this.flight.flightMode = mode;
  }

  public setCameraMode(mode: CameraMode): void {
    this.flight.cameraMode = mode;
  }

  public flyToLandmark(id: string): void {
    const lm = this.landmarks.find((l) => l.id === id);
    if (!lm) return;
    this.unlockDinosaur();
    const headingToCenter = Math.atan2(-lm.x, -lm.z);
    this.flight.teleportTo(
      lm.x - Math.sin(headingToCenter) * 320,
      Math.max(lm.y + 110, 145),
      lm.z - Math.cos(headingToCenter) * 320,
      headingToCenter,
    );
  }

  public triggerBioScan(): void {
    this.scanActive = true;
    this.scanRadius = 20;
    this.scanIntensity = 1.0;
    this.scanOrigin.copy(this.flight.position);
    this.audio.playBioScanPing();
  }

  public toggleDocumentaryLock(): DinosaurDossier | null {
    if (this.lockedDinoId) {
      this.unlockDinosaur();
      return null;
    }
    if (!this.scanActive) {
      this.triggerBioScan();
    }
    this.tmpForward.set(0, 0, 1).applyEuler(this.flight.euler).normalize();
    const target = this.dinosaurs.findBestScanTarget(this.flight.position, this.tmpForward);
    if (target) {
      this.lockedDinoId = target.actor.id;
      return target.dossier;
    }
    return null;
  }

  public unlockDinosaur(): void {
    this.lockedDinoId = null;
    this.flight.lockedTargetPos = null;
  }

  public setTouchControl(key: keyof FlightInputState, active: boolean): void {
    this.input[key] = active;
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextLost(false);
  };

  private handleResize = (): void => {
    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.pitchDown = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.pitchUp = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.rollLeft = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.rollRight = true;
        break;
      case 'KeyQ':
        this.input.yawLeft = true;
        break;
      case 'KeyE':
        this.input.yawRight = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
      case 'KeyR':
        this.input.throttleUp = true;
        break;
      case 'ControlLeft':
      case 'KeyF':
        this.input.throttleDown = true;
        break;
      case 'Space':
        this.input.boost = true;
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.pitchDown = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.pitchUp = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.rollLeft = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.rollRight = false;
        break;
      case 'KeyQ':
        this.input.yawLeft = false;
        break;
      case 'KeyE':
        this.input.yawRight = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
      case 'KeyR':
        this.input.throttleUp = false;
        break;
      case 'ControlLeft':
      case 'KeyF':
        this.input.throttleDown = false;
        break;
      case 'Space':
        this.input.boost = false;
        break;
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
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

  private tick = (): void => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // 1. Update Bio-Scanner wave
    if (this.scanActive) {
      this.scanRadius += dt * 760;
      this.scanIntensity = Math.max(0, 1.0 - this.scanRadius / 2800);
      if (this.scanRadius >= 2800) {
        this.scanActive = false;
        this.scanIntensity = 0;
      }
    }
    this.terrain.uniforms.uScanOrigin.value.copy(this.scanOrigin);
    this.terrain.uniforms.uScanRadius.value = this.scanRadius;
    this.terrain.uniforms.uScanIntensity.value = this.scanIntensity;

    // 2. Documentary Lock-On tracking
    let lockedDossier: DinosaurDossier | null = null;
    if (this.lockedDinoId) {
      if (this.dinosaurs.getActorWorldPosition(this.lockedDinoId, this.tmpDinoPos)) {
        this.flight.lockedTargetPos = this.tmpDinoPos;
        lockedDossier = this.dinosaurs.getActorDossier(this.lockedDinoId, this.flight.position);
      } else {
        this.unlockDinosaur();
      }
    }

    // 3. Update Flight, Dinosaurs, Terrain LOD, Water, Atmosphere, Vegetation & Audio
    this.flight.update(dt, elapsed, this.input, this.camera);
    this.dinosaurs.update(dt, elapsed, this.flight.position, this.scanActive, this.scanOrigin, this.scanRadius);

    const qPreset = QUALITY_PRESETS[this.qualityTier];
    this.terrain.update(elapsed, this.camera.position, qPreset.chunkHighDist, qPreset.chunkMedDist);
    this.atmosphere.update(elapsed, this.flight.position, this.camera.position);
    this.water.update(
      elapsed,
      this.atmosphere.sunDirection,
      this.atmosphere.sunColor,
      this.atmosphere.skyColor,
      this.atmosphere.fogColor,
      this.atmosphere.fogDensity,
    );
    this.vegetation.update(elapsed, this.atmosphere.sunColor);
    this.audio.updateFlight(this.flight.speed, this.flight.aircraftType);

    // 4. Update Ocean Splash Burst
    if (this.splashAge < 2.8) {
      this.splashAge += dt;
      const pos = this.splashPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < 80; i++) {
        arr[i * 3] += this.splashVel[i * 3] * dt;
        arr[i * 3 + 1] += this.splashVel[i * 3 + 1] * dt;
        arr[i * 3 + 2] += this.splashVel[i * 3 + 2] * dt;
        this.splashVel[i * 3 + 1] -= 28 * dt;
      }
      pos.needsUpdate = true;
      (this.splashPoints.material as THREE.PointsMaterial).opacity = Math.max(0, 0.85 * (1 - this.splashAge / 2.8));
      if (this.splashAge >= 2.8) this.splashPoints.visible = false;
    }

    // 5. Speed-reactive postprocessing blur
    if (this.speedPass) {
      const speedNorm = THREE.MathUtils.clamp((this.flight.speed - 75) / 48, 0, 1);
      this.speedPass.uniforms['uSpeedBlur'].value = speedNorm * 0.85;
    }

    // 6. Render frame
    if (this.isSoftwareGl || !this.composer || !qPreset.postProcessing) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    // 7. Throttled HUD Telemetry callback (10Hz)
    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this.emitTelemetry(lockedDossier);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private emitTelemetry(lockedDossier: DinosaurDossier | null): void {
    const pos = this.flight.position;
    const biome = this.island.getBiomeAt(pos.x, pos.z);

    let nearest = this.landmarks[0];
    let nearestDist = Infinity;
    for (const lm of this.landmarks) {
      const d = Math.hypot(pos.x - lm.x, pos.z - lm.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = lm;
      }
    }

    const headingDeg = ((THREE.MathUtils.radToDeg(-this.flight.euler.y) % 360) + 360) % 360;

    this.callbacks.onTelemetry({
      speedKmh: Math.round(this.flight.speed * 3.6),
      altitudeMeters: Math.max(0, Math.round(pos.y)),
      headingDeg: Math.round(headingDeg),
      pitchDeg: Math.round(THREE.MathUtils.radToDeg(-this.flight.euler.x)),
      rollDeg: Math.round(THREE.MathUtils.radToDeg(this.flight.euler.z)),
      throttlePct: Math.round(this.flight.throttle * 100),
      nacelleDeg: Math.round(THREE.MathUtils.radToDeg(this.flight.nacelleAngleRad)),
      currentBiome: biome.label,
      nearestLandmark: nearest.name,
      nearestLandmarkDist: Math.round(nearestDist),
      aircraftType: this.flight.aircraftType,
      flightMode: this.flight.flightMode,
      cameraMode: this.flight.cameraMode,
      scanActive: this.scanActive,
      lockedDinosaur: lockedDossier,
      fps: this.currentFps,
      isOnWater: this.flight.isOnWater,
      stallWarning: this.flight.stallWarning,
    });
  }

  public getTimeOfDay(): TimeOfDay {
    return this.currentTimeOfDay;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.terrain.dispose();
    this.water.dispose();
    this.vegetation.dispose();
    this.dinosaurs.dispose();
    this.flight.dispose();
    this.atmosphere.dispose();
    this.audio.dispose();
    this.splashPoints.geometry.dispose();
    (this.splashPoints.material as THREE.Material).dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
