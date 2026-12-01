import * as THREE from 'three';
import { IslandData } from '../terrain/IslandGenerator';
import { AircraftType, CameraMode, FlightMode } from '../types/game';
import { AircraftRig, createAircraftRig } from './AircraftModels';

export interface FlightInputState {
  pitchUp: boolean;
  pitchDown: boolean;
  rollLeft: boolean;
  rollRight: boolean;
  yawLeft: boolean;
  yawRight: boolean;
  throttleUp: boolean;
  throttleDown: boolean;
  boost: boolean;
}

export class FlightController {
  public readonly container = new THREE.Group();
  public activeRig: AircraftRig;

  public readonly position = new THREE.Vector3(-420, 210, 2650);
  public readonly velocity = new THREE.Vector3(0, 0, -65);
  public readonly euler = new THREE.Euler(0.03, 0, 0, 'YXZ');

  public aircraftType: AircraftType = 'tiltrotor';
  public flightMode: FlightMode = 'arcade';
  public cameraMode: CameraMode = 'chase';

  public throttle = 0.62;
  public speed = 68; // m/s (~245 km/h)
  public nacelleAngleRad = 0; // 0 = forward cruise, PI/2 = vertical hover
  public isOnWater = false;
  public stallWarning = false;

  // Camera state (Spring-Damper + Documentary Lock-On)
  private readonly camPos = new THREE.Vector3(-420, 224, 2682);
  private readonly camLook = new THREE.Vector3(-420, 210, 2550);
  private shakeIntensity = 0;
  private docuBlend = 0;
  private docuOrbitAngle = 0;
  public lockedTargetPos: THREE.Vector3 | null = null;

  // Wingtip Vortex Ribbon / Particle Trail
  private readonly trailPoints: THREE.Points;
  private readonly trailPositions: Float32Array;
  private readonly trailMax = 120;
  private trailCursor = 0;

  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpTargetCamPos = new THREE.Vector3();
  private readonly tmpTargetLook = new THREE.Vector3();
  private readonly tmpTipWorld = new THREE.Vector3();

  constructor(private readonly island: IslandData, private readonly isSoftwareGl: boolean) {
    this.activeRig = createAircraftRig('tiltrotor', isSoftwareGl);
    this.container.add(this.activeRig.root);
    this.container.position.copy(this.position);

    // Wingtip & Water Wake Particle Trail
    this.trailPositions = new Float32Array(this.trailMax * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    const trailMat = new THREE.PointsMaterial({
      color: 0xe2eef7,
      size: 1.5,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.trailPoints = new THREE.Points(trailGeo, trailMat);
    this.trailPoints.frustumCulled = false;
  }

  public getTrailObject(): THREE.Points {
    return this.trailPoints;
  }

  public switchAircraft(type: AircraftType): void {
    if (this.aircraftType === type) return;
    this.aircraftType = type;
    this.container.remove(this.activeRig.root);
    this.activeRig.dispose();
    this.activeRig = createAircraftRig(type, this.isSoftwareGl);
    this.container.add(this.activeRig.root);
  }

  public teleportTo(x: number, y: number, z: number, headingRad = 0): void {
    this.position.set(x, y, z);
    this.euler.set(0, headingRad, 0, 'YXZ');
    this.speed = 65;
    this.throttle = 0.65;
    this.camPos.set(x - Math.sin(headingRad) * 26, y + 7, z - Math.cos(headingRad) * 26);
  }

  public triggerShake(amount: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, amount);
  }

  public update(dt: number, time: number, input: FlightInputState, camera: THREE.PerspectiveCamera): void {
    const safeDt = Math.min(dt, 0.05);

    // 1. Throttle
    if (input.throttleUp) this.throttle = Math.min(1, this.throttle + safeDt * 0.45);
    if (input.throttleDown) this.throttle = Math.max(0.05, this.throttle - safeDt * 0.45);
    const effectiveThrottle = input.boost ? Math.min(1.25, this.throttle + 0.3) : this.throttle;

    // 2. Aircraft-specific envelope
    const maxSpeed = this.aircraftType === 'glider' ? 128 : this.aircraftType === 'tiltrotor' ? 112 : 86;
    const minSpeed = this.aircraftType === 'tiltrotor' ? 6 : 22;
    const agility = this.aircraftType === 'glider' ? 1.35 : this.aircraftType === 'seaplane' ? 1.05 : 0.95;

    const pitchInput = (input.pitchUp ? 1 : 0) - (input.pitchDown ? 1 : 0);
    const rollInput = (input.rollLeft ? 1 : 0) - (input.rollRight ? 1 : 0);
    const yawInput = (input.yawLeft ? 1 : 0) - (input.yawRight ? 1 : 0);

    // 3. Angular Kinematics (Pitch, Roll, Bank-to-Turn Yaw Coupling)
    const targetPitchRate = pitchInput * 1.15 * agility;
    const targetRollRate = rollInput * 1.85 * agility;

    this.euler.x = THREE.MathUtils.clamp(this.euler.x + targetPitchRate * safeDt, -1.15, 1.15);
    this.euler.z = THREE.MathUtils.clamp(this.euler.z + targetRollRate * safeDt, -1.25, 1.25);

    // Gentle auto-leveling in Arcade mode when no roll/pitch input
    if (this.flightMode === 'arcade') {
      if (rollInput === 0) this.euler.z = THREE.MathUtils.damp(this.euler.z, 0, 3.2, safeDt);
      if (pitchInput === 0) this.euler.x = THREE.MathUtils.damp(this.euler.x, 0.02, 2.2, safeDt);
    }

    // Bank-to-turn aerodynamic coupling + explicit rudder
    const bankTurnRate = Math.sin(this.euler.z) * 0.75 * agility;
    this.euler.y += (bankTurnRate + yawInput * 0.72) * safeDt;

    // 4. Speed, Gravity, Lift & Drag
    const targetCruiseSpeed = minSpeed + effectiveThrottle * (maxSpeed - minSpeed);
    const climbGravityDrag = -Math.sin(this.euler.x) * 26;
    const accel = (targetCruiseSpeed - this.speed) * 1.35 + climbGravityDrag;
    this.speed = THREE.MathUtils.clamp(this.speed + accel * safeDt, minSpeed, maxSpeed * 1.22);

    this.stallWarning = this.aircraftType !== 'tiltrotor' && this.speed < 28 && this.position.y > 10;

    // Compute world forward direction (Three.js +Z is nose in AircraftModels)
    this.tmpForward.set(0, 0, 1).applyEuler(this.euler).normalize();
    this.tmpRight.set(1, 0, 0).applyEuler(this.euler).normalize();
    this.tmpUp.set(0, 1, 0).applyEuler(this.euler).normalize();

    this.velocity.copy(this.tmpForward).multiplyScalar(this.speed);

    // Sim-mode slight sink if speed low or banking hard
    if (this.flightMode === 'sim') {
      const liftRatio = Math.min(1.0, this.speed / 42);
      const sink = (1.0 - liftRatio * Math.cos(this.euler.z * 0.7)) * 12.0;
      this.velocity.y -= sink;
    }

    this.position.addScaledVector(this.velocity, safeDt);

    // Keep within 9km world boundary softly
    if (Math.abs(this.position.x) > 4400 || Math.abs(this.position.z) > 4400) {
      const toOrigin = Math.atan2(-this.position.x, -this.position.z);
      const diff = Math.atan2(Math.sin(toOrigin - this.euler.y), Math.cos(toOrigin - this.euler.y));
      this.euler.y += diff * safeDt * 1.5;
    }

    // 5. Terrain & Water Collision / Seaplane Skimming
    const groundH = this.island.sampleHeight(this.position.x, this.position.z);
    const overWater = groundH < 0.0;
    const surfaceH = Math.max(0.0, groundH);
    const minClearance = this.aircraftType === 'seaplane' && overWater ? 2.0 : 4.5;

    this.isOnWater = this.aircraftType === 'seaplane' && overWater && this.position.y <= 3.6;

    if (this.position.y < surfaceH + minClearance) {
      this.position.y = surfaceH + minClearance;
      if (this.euler.x < 0) this.euler.x = THREE.MathUtils.damp(this.euler.x, 0.08, 8, safeDt);
      if (this.isOnWater) {
        this.euler.z = THREE.MathUtils.damp(this.euler.z, 0, 6, safeDt);
      }
    }
    this.position.y = Math.min(1350, this.position.y);

    // Apply transform to aircraft group
    this.container.position.copy(this.position);
    this.container.rotation.copy(this.euler);

    // 6. Animate Tiltrotor Nacelles & Spinning Rotors
    if (this.aircraftType === 'tiltrotor') {
      const targetNacelle = THREE.MathUtils.clamp(1.0 - (this.speed - 18) / 48, 0, 1) * (Math.PI * 0.48);
      this.nacelleAngleRad = THREE.MathUtils.damp(this.nacelleAngleRad, targetNacelle, 4.0, safeDt);
      for (const n of this.activeRig.nacelles) {
        // Tilt backward (-X) from forward flight (0) toward vertical hover (-PI/2)
        n.rotation.x = -this.nacelleAngleRad;
      }
    } else {
      this.nacelleAngleRad = 0;
    }

    const spinRate = 18 + this.speed * 0.45;
    for (let i = 0; i < this.activeRig.rotors.length; i++) {
      this.activeRig.rotors[i].rotation.z += spinRate * safeDt * (i % 2 === 0 ? 1 : -1);
    }

    // 7. Wingtip Vortex / Water Wake Trails
    if (this.speed > 48 || this.isOnWater) {
      const anchors = this.isOnWater && this.activeRig.floatAnchors.length > 0
        ? this.activeRig.floatAnchors
        : this.activeRig.wingtipAnchors;
      for (const anchor of anchors) {
        anchor.getWorldPosition(this.tmpTipWorld);
        const idx = this.trailCursor * 3;
        this.trailPositions[idx] = this.tmpTipWorld.x;
        this.trailPositions[idx + 1] = this.tmpTipWorld.y + (this.isOnWater ? 0.4 : 0);
        this.trailPositions[idx + 2] = this.tmpTipWorld.z;
        this.trailCursor = (this.trailCursor + 1) % this.trailMax;
      }
      this.trailPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 8. Low-Altitude Turbulence & Roar Micro-Shake
    const agl = this.position.y - surfaceH;
    if (agl < 32 && this.speed > 45) {
      this.shakeIntensity = Math.max(this.shakeIntensity, (1 - agl / 32) * 0.35);
    }
    this.shakeIntensity = Math.max(0, this.shakeIntensity - safeDt * 1.4);

    // 9. Cinematic Camera + Documentary Lock-On Interpolation
    if (this.lockedTargetPos) {
      this.docuBlend = THREE.MathUtils.damp(this.docuBlend, 1, 3.2, safeDt);
      this.docuOrbitAngle += safeDt * 0.38;
    } else {
      this.docuBlend = THREE.MathUtils.damp(this.docuBlend, 0, 4.0, safeDt);
    }

    // Standard Flight Camera
    if (this.cameraMode === 'cockpit') {
      this.tmpTargetCamPos.copy(this.position).addScaledVector(this.tmpForward, 3.2).addScaledVector(this.tmpUp, 1.55);
      this.tmpTargetLook.copy(this.position).addScaledVector(this.tmpForward, 140);
      this.camPos.copy(this.tmpTargetCamPos);
      this.camLook.lerp(this.tmpTargetLook, 1 - Math.exp(-16 * safeDt));
      this.activeRig.root.visible = false;
    } else {
      this.activeRig.root.visible = true;
      if (this.cameraMode === 'cinema') {
        const orbitAng = time * 0.28;
        this.tmpTargetCamPos.set(
          this.position.x + Math.cos(orbitAng) * 30,
          this.position.y + 8.5,
          this.position.z + Math.sin(orbitAng) * 30,
        );
        this.tmpTargetLook.copy(this.position);
      } else {
        // Chase Spring-Damper Camera
        const chaseDist = 23 + (this.speed / maxSpeed) * 6.5;
        this.tmpTargetCamPos
          .copy(this.position)
          .addScaledVector(this.tmpForward, -chaseDist)
          .addScaledVector(this.tmpUp, 6.2);
        this.tmpTargetLook.copy(this.position).addScaledVector(this.tmpForward, 36);
      }

      // Clamp camera above terrain & ocean
      const camGround = Math.max(1.5, this.island.sampleHeight(this.tmpTargetCamPos.x, this.tmpTargetCamPos.z) + 3.0);
      if (this.tmpTargetCamPos.y < camGround) this.tmpTargetCamPos.y = camGround;

      const posLerp = 1 - Math.exp(-7.5 * safeDt);
      const lookLerp = 1 - Math.exp(-10.5 * safeDt);
      this.camPos.lerp(this.tmpTargetCamPos, posLerp);
      this.camLook.lerp(this.tmpTargetLook, lookLerp);
    }

    // Blend smoothly toward National Geographic Documentary Camera if locked onto a scanned dinosaur
    if (this.docuBlend > 0.01 && this.lockedTargetPos) {
      this.activeRig.root.visible = true;
      const docuCamX = this.lockedTargetPos.x + Math.cos(this.docuOrbitAngle) * 36;
      const docuCamZ = this.lockedTargetPos.z + Math.sin(this.docuOrbitAngle) * 36;
      const docuGround = Math.max(2, this.island.sampleHeight(docuCamX, docuCamZ) + 4);
      const docuCam = new THREE.Vector3(docuCamX, Math.max(docuGround, this.lockedTargetPos.y + 11), docuCamZ);

      camera.position.lerpVectors(this.camPos, docuCam, this.docuBlend);
      const blendedLook = new THREE.Vector3().lerpVectors(this.camLook, this.lockedTargetPos, this.docuBlend);
      camera.lookAt(blendedLook);
    } else {
      camera.position.copy(this.camPos);
      if (this.shakeIntensity > 0.01) {
        camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
        camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      }
      camera.lookAt(this.camLook);
    }

    // Speed-Reactive Dynamic FOV
    const targetFov = this.docuBlend > 0.5 ? 46 : 56 + THREE.MathUtils.clamp((this.speed - 35) / 85, 0, 1) * 18;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4.5, safeDt);
      camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    this.activeRig.dispose();
    this.trailPoints.geometry.dispose();
    (this.trailPoints.material as THREE.Material).dispose();
  }
}
