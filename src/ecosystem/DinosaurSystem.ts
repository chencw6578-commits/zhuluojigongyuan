import * as THREE from 'three';
import { IslandData } from '../terrain/IslandGenerator';
import { DinosaurDossier, DinosaurSpecies } from '../types/game';
import { createDinosaurRig, DinosaurRig } from './DinosaurModels';

interface DinosaurActor {
  id: string;
  species: DinosaurSpecies;
  rig: DinosaurRig;
  position: THREE.Vector3;
  heading: number;
  speed: number;
  baseSpeed: number;
  homeCenter: THREE.Vector2;
  patrolRadius: number;
  targetAngle: number;
  phaseOffset: number;
  stateTimer: number;
  isRoaring: boolean;
  isFlying: boolean;
  isMarine: boolean;
  cruiseAltitude: number;
  breachPhase: number;
  scale: number;
  thermalGlow: number;
}

const SPECIES_META: Record<
  DinosaurSpecies,
  {
    chineseName: string;
    scientificName: string;
    diet: string;
    lengthMeters: string;
    threatLevel: string;
    description: string;
  }
> = {
  Brachiosaurus: {
    chineseName: '腕龙',
    scientificName: 'Brachiosaurus altithorax',
    diet: '植食性 · 高层树冠啃食',
    lengthMeters: '23.0 m',
    threatLevel: '温顺（大型群体）',
    description: '栖息于翡翠内陆泻湖浅滩与高大红杉林缘，依靠超长颈部触及 18 米以上的树冠嫩叶。',
  },
  TyrannosaurusRex: {
    chineseName: '霸王龙',
    scientificName: 'Tyrannosaurus rex',
    diet: '肉食性 · 顶级掠食者',
    lengthMeters: '12.8 m',
    threatLevel: '极高危（领地意识极强）',
    description: '盘踞于西博峰火山脚下的玄武岩黑岩领地，领地巡逻期间会发出震慑山谷的低频咆哮。',
  },
  Triceratops: {
    chineseName: '三角龙',
    scientificName: 'Triceratops horridus',
    diet: '植食性 · 集群迁徙',
    lengthMeters: '9.0 m',
    threatLevel: '中度警戒（护群防御）',
    description: '以坚实骨质颈盾与三根长角著称，成群沿河谷草甸与三角洲冲积扇缓慢迁徙。',
  },
  Ankylosaurus: {
    chineseName: '甲龙',
    scientificName: 'Ankylosaurus magniventris',
    diet: '植食性 · 低矮蕨类',
    lengthMeters: '7.5 m',
    threatLevel: '防御型装甲巨兽',
    description: '全身覆满骨质甲板与尖刺，尾端生有重型尾锤，常与三角龙群混居于开阔河岸。',
  },
  Velociraptor: {
    chineseName: '迅猛龙',
    scientificName: 'Velociraptor nublarensis',
    diet: '肉食性 · 协同伏击猎群',
    lengthMeters: '3.8 m',
    threatLevel: '高危（高速群猎）',
    description: '高智商群居掠食者，常成群穿梭于热带雨林边缘与废弃科考前哨残骸之间。',
  },
  Quetzalcoatlus: {
    chineseName: '风神翼龙',
    scientificName: 'Quetzalcoatlus northropi',
    diet: '肉食性 / 滑翔巡天者',
    lengthMeters: '翼展 11.2 m',
    threatLevel: '空中警戒',
    description: '利用火山与海蚀崖热上升气流滑翔的巨型翼龙，遭遇高速飞行器接近时会侧倾规避。',
  },
  Pteranodon: {
    chineseName: '无齿翼龙',
    scientificName: 'Pteranodon longiceps',
    diet: '食鱼性 · 海岸悬崖筑巢',
    lengthMeters: '翼展 6.4 m',
    threatLevel: '低危（群体伴飞）',
    description: '栖息于西岸海蚀拱门与玄武石柱之上，常在低空飞行器侧翼编队伴飞。',
  },
  Mosasaurus: {
    chineseName: '沧龙',
    scientificName: 'Mosasaurus maximus',
    diet: '肉食性 · 海洋顶级巨兽',
    lengthMeters: '18.5 m',
    threatLevel: '深海霸主',
    description: '游弋在努布拉岛外海深水区的史前海洋巨兽，周期性跃出海面掀起巨大浪环。',
  },
};

export class DinosaurSystem {
  public readonly group = new THREE.Group();
  private readonly actors: DinosaurActor[] = [];
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpNormal = new THREE.Vector3();

  public onTRexRoar: ((distance: number) => void) | null = null;
  public onMosasaurusBreach: ((x: number, z: number) => void) | null = null;

  constructor(private readonly island: IslandData) {
    this.spawnEcosystem();
  }

  private addActor(
    id: string,
    species: DinosaurSpecies,
    x: number,
    z: number,
    patrolRadius: number,
    scale: number,
    speed: number,
    options?: { isFlying?: boolean; isMarine?: boolean; cruiseAltitude?: number; breachOffset?: number },
  ): void {
    const rig = createDinosaurRig(species);
    rig.root.scale.setScalar(scale);

    const isFlying = options?.isFlying ?? false;
    const isMarine = options?.isMarine ?? false;
    const cruiseAltitude = options?.cruiseAltitude ?? 180;
    const y = isFlying ? cruiseAltitude : isMarine ? -12 : this.island.sampleHeight(x, z);

    rig.root.position.set(x, y, z);
    this.group.add(rig.root);

    const heading = Math.random() * Math.PI * 2;
    this.actors.push({
      id,
      species,
      rig,
      position: new THREE.Vector3(x, y, z),
      heading,
      speed,
      baseSpeed: speed,
      homeCenter: new THREE.Vector2(x, z),
      patrolRadius,
      targetAngle: heading,
      phaseOffset: Math.random() * 100,
      stateTimer: 4 + Math.random() * 12,
      isRoaring: false,
      isFlying,
      isMarine,
      cruiseAltitude,
      breachPhase: options?.breachOffset ?? Math.random() * 14,
      scale,
      thermalGlow: 0,
    });
  }

  private spawnEcosystem(): void {
    // 1. Brachiosaurus Herd (Inland Lagoon & Jungle Edge)
    const brachSites: Array<[number, number, number]> = [
      [880, 960, 1.05],
      [960, 1140, 0.95],
      [760, 1080, 1.12],
      [-520, 320, 1.0],
      [-640, 210, 0.92],
    ];
    brachSites.forEach(([x, z, sc], idx) => {
      this.addActor(`brach-${idx}`, 'Brachiosaurus', x, z, 190, sc, 4.2);
    });

    // 2. Tyrannosaurus Rex (Volcanic Foothills & Canyon Approach)
    this.addActor('trex-alpha', 'TyrannosaurusRex', -260, -820, 260, 1.15, 7.2);
    this.addActor('trex-beta', 'TyrannosaurusRex', 540, -1080, 220, 1.05, 6.8);

    // 3. Triceratops & Ankylosaurus Herds (Meadows & River Delta)
    const trikeSites: Array<[number, number]> = [
      [520, 680],
      [610, 740],
      [480, 790],
      [-420, 860],
      [-310, 920],
      [790, 240],
    ];
    trikeSites.forEach(([x, z], idx) => {
      this.addActor(`trike-${idx}`, 'Triceratops', x, z, 210, 1.05 + (idx % 2) * 0.12, 5.2);
    });

    const ankySites: Array<[number, number]> = [
      [390, 590],
      [450, 520],
      [-540, 760],
      [860, 180],
    ];
    ankySites.forEach(([x, z], idx) => {
      this.addActor(`anky-${idx}`, 'Ankylosaurus', x, z, 160, 1.0, 3.8);
    });

    // 4. Velociraptor Pack (Bio-Outpost Perimeter & Jungle Edge)
    const raptorSites: Array<[number, number]> = [
      [-140, 1680],
      [-175, 1710],
      [-110, 1650],
      [220, -120],
      [255, -145],
      [-740, 140],
      [-790, 180],
    ];
    raptorSites.forEach(([x, z], idx) => {
      this.addActor(`raptor-${idx}`, 'Velociraptor', x, z, 220, 1.1, 13.5);
    });

    // 5. Quetzalcoatlus & Pteranodon (Sea Cliffs, Basalt Canyon, Caldera Thermals)
    const flyerSpecs: Array<[DinosaurSpecies, number, number, number, number]> = [
      ['Quetzalcoatlus', -2450, -450, 260, 175],
      ['Quetzalcoatlus', 160, -1520, 320, 560],
      ['Quetzalcoatlus', 40, -260, 280, 240],
      ['Quetzalcoatlus', 980, 950, 350, 210],
      ['Pteranodon', -2520, -520, 220, 145],
      ['Pteranodon', -2320, -820, 200, 135],
      ['Pteranodon', -1600, 1880, 210, 120],
      ['Pteranodon', 2120, -1320, 240, 155],
      ['Pteranodon', 80, -520, 240, 220],
      ['Pteranodon', -120, 1420, 280, 130],
    ];
    flyerSpecs.forEach(([sp, x, z, rad, alt], idx) => {
      this.addActor(`flyer-${idx}`, sp, x, z, rad, 1.35, sp === 'Quetzalcoatlus' ? 28 : 24, {
        isFlying: true,
        cruiseAltitude: alt,
      });
    });

    // 6. Mosasaurus (Deep Ocean Offshore Breachers)
    this.addActor('mosa-south', 'Mosasaurus', 1950, 2150, 480, 1.5, 22, {
      isMarine: true,
      breachOffset: 2.5,
    });
    this.addActor('mosa-west', 'Mosasaurus', -2950, 950, 460, 1.45, 20, {
      isMarine: true,
      breachOffset: 9.0,
    });
  }

  public update(
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    scanActive: boolean,
    scanOrigin: THREE.Vector3,
    scanRadius: number,
  ): void {
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      const t = time + a.phaseOffset;

      // Update thermal Bio-Scanner glow if pulse ring swept over actor
      if (scanActive) {
        const dScan = Math.hypot(a.position.x - scanOrigin.x, a.position.z - scanOrigin.z);
        if (dScan <= scanRadius + 35) {
          a.thermalGlow = Math.min(1.0, a.thermalGlow + dt * 4.5);
        }
      } else {
        a.thermalGlow = Math.max(0.0, a.thermalGlow - dt * 0.45);
      }

      if (a.thermalGlow > 0.01) {
        for (const mat of a.rig.materials) {
          mat.emissive.setRGB(0.95, 0.36, 0.06);
          mat.emissiveIntensity = a.thermalGlow * 1.35;
        }
      } else if (a.rig.materials[0]?.emissiveIntensity > 0) {
        for (const mat of a.rig.materials) {
          mat.emissiveIntensity = 0;
        }
      }

      // Marine Leviathan (Mosasaurus) swimming & periodic dramatic ocean breach
      if (a.isMarine) {
        a.breachPhase += dt;
        const cycle = 15.0;
        const localT = a.breachPhase % cycle;
        const prevLocalT = (a.breachPhase - dt + cycle) % cycle;

        // Orbit around home deep-water patrol point
        const orbitAng = time * 0.08 + a.phaseOffset;
        a.position.x = a.homeCenter.x + Math.cos(orbitAng) * a.patrolRadius;
        a.position.z = a.homeCenter.y + Math.sin(orbitAng) * a.patrolRadius;
        a.heading = -orbitAng;

        let pitch = 0;
        if (localT < 3.6) {
          // Parabolic breach arc out of the ocean!
          const u = localT / 3.6; // 0..1
          const arcY = -12 + Math.sin(u * Math.PI) * 34;
          a.position.y = arcY;
          pitch = Math.cos(u * Math.PI) * 0.85;

          if (prevLocalT > 3.6 || (prevLocalT < 0.7 && localT >= 0.7)) {
            this.onMosasaurusBreach?.(a.position.x, a.position.z);
          }
        } else {
          a.position.y = -7.5 + Math.sin(t * 1.4) * 1.5;
        }

        a.rig.root.position.copy(a.position);
        a.rig.root.rotation.set(-pitch, a.heading, 0, 'YXZ');
        if (a.rig.tail) a.rig.tail.rotation.y = Math.sin(t * 4.5) * 0.35;
        continue;
      }

      // Soaring Pterosaurs (Quetzalcoatlus & Pteranodon)
      if (a.isFlying) {
        const distToPlayer = a.position.distanceTo(playerPos);
        if (distToPlayer < 160) {
          // Evasive banking away from player aircraft
          const awayAngle = Math.atan2(a.position.x - playerPos.x, a.position.z - playerPos.z);
          a.targetAngle = awayAngle;
          a.speed = a.baseSpeed * 1.45;
        } else {
          const orbitAng = time * 0.14 + a.phaseOffset;
          const desiredX = a.homeCenter.x + Math.cos(orbitAng) * a.patrolRadius;
          const desiredZ = a.homeCenter.y + Math.sin(orbitAng) * a.patrolRadius;
          a.targetAngle = Math.atan2(desiredX - a.position.x, desiredZ - a.position.z);
          a.speed = THREE.MathUtils.lerp(a.speed, a.baseSpeed, dt * 2.0);
        }

        const angleDiff = Math.atan2(Math.sin(a.targetAngle - a.heading), Math.cos(a.targetAngle - a.heading));
        a.heading += angleDiff * Math.min(1, dt * 2.2);

        a.position.x += Math.sin(a.heading) * a.speed * dt;
        a.position.z += Math.cos(a.heading) * a.speed * dt;
        const groundH = this.island.sampleHeight(a.position.x, a.position.z);
        a.position.y = Math.max(groundH + 45, a.cruiseAltitude + Math.sin(t * 0.8) * 12);

        a.rig.root.position.copy(a.position);
        const bankRoll = THREE.MathUtils.clamp(-angleDiff * 0.9, -0.55, 0.55);
        a.rig.root.rotation.set(0, a.heading, bankRoll, 'YXZ');

        // Periodic flap + thermal glide
        const flapCycle = Math.sin(t * 0.65) > 0.25 ? Math.sin(t * 5.8) * 0.42 : Math.sin(t * 1.2) * 0.06;
        if (a.rig.leftWing) a.rig.leftWing.rotation.z = flapCycle;
        if (a.rig.rightWing) a.rig.rightWing.rotation.z = -flapCycle;
        continue;
      }

      // Terrestrial Dinosaurs (Patrol AI, Roar state, Ground-hugging & Procedural Gait)
      a.stateTimer -= dt;
      if (a.stateTimer <= 0) {
        if (a.species === 'TyrannosaurusRex' && !a.isRoaring) {
          a.isRoaring = true;
          a.stateTimer = 3.2;
          const dPlayer = a.position.distanceTo(playerPos);
          if (dPlayer < 1200) {
            this.onTRexRoar?.(dPlayer);
          }
        } else {
          a.isRoaring = false;
          a.stateTimer = 6 + Math.random() * 9;
          const distHome = Math.hypot(a.position.x - a.homeCenter.x, a.position.z - a.homeCenter.y);
          if (distHome > a.patrolRadius) {
            a.targetAngle = Math.atan2(a.homeCenter.x - a.position.x, a.homeCenter.y - a.position.z);
          } else {
            a.targetAngle = a.heading + (Math.random() - 0.5) * 1.8;
          }
        }
      }

      const activeSpeed = a.isRoaring ? 0 : a.speed;
      const diff = Math.atan2(Math.sin(a.targetAngle - a.heading), Math.cos(a.targetAngle - a.heading));
      a.heading += diff * Math.min(1, dt * 1.6);

      const nextX = a.position.x + Math.sin(a.heading) * activeSpeed * dt;
      const nextZ = a.position.z + Math.cos(a.heading) * activeSpeed * dt;
      const nextH = this.island.sampleHeight(nextX, nextZ);

      // Keep terrestrial dinosaurs out of deep water (except Brachiosaurus wading in shallow lagoon)
      const minAllowH = a.species === 'Brachiosaurus' ? -6.5 : 0.8;
      if (nextH < minAllowH || this.island.sampleSlope(nextX, nextZ) > 0.42) {
        a.targetAngle = a.heading + Math.PI * 0.75;
      } else {
        a.position.x = nextX;
        a.position.z = nextZ;
        a.position.y = nextH;
      }

      // Ground-aligned orientation
      a.rig.root.position.copy(a.position);
      this.island.sampleNormal(a.position.x, a.position.z, this.tmpNormal);
      a.rig.root.rotation.set(0, a.heading, 0);

      // Procedural Multi-Joint Animation
      const strideRate = activeSpeed > 0.1 ? activeSpeed * 0.55 : 0;
      const stride = Math.sin(t * strideRate);

      for (let l = 0; l < a.rig.legs.length; l++) {
        const phase = l % 2 === 0 ? stride : -stride;
        const mirror = l >= 2 ? -1 : 1;
        a.rig.legs[l].rotation.x = phase * 0.34 * mirror;
      }

      if (a.rig.tail) {
        a.rig.tail.rotation.y = Math.sin(t * (activeSpeed > 0 ? 2.4 : 1.1)) * 0.16;
      }
      if (a.rig.neck) {
        if (a.isRoaring) {
          a.rig.neck.rotation.x = THREE.MathUtils.lerp(a.rig.neck.rotation.x, -0.45, dt * 4);
        } else if (a.species === 'Brachiosaurus') {
          a.rig.neck.rotation.x = -0.35 + Math.sin(t * 0.7) * 0.14;
        } else {
          a.rig.neck.rotation.x = Math.sin(t * 2.2) * 0.08;
        }
      }
      if (a.rig.jaw) {
        a.rig.jaw.rotation.x = a.isRoaring ? 0.52 + Math.sin(t * 16) * 0.08 : 0.04;
      }
      // Subtle breathing heave
      a.rig.body.scale.y = 1 + Math.sin(t * 1.8) * 0.015;
    }
  }

  public findBestScanTarget(origin: THREE.Vector3, forward: THREE.Vector3): {
    actor: DinosaurActor;
    dossier: DinosaurDossier;
  } | null {
    let best: DinosaurActor | null = null;
    let bestScore = Infinity;

    for (const a of this.actors) {
      const dist = a.position.distanceTo(origin);
      if (dist > 2600) continue;
      this.tmpVec.copy(a.position).sub(origin).normalize();
      const align = forward.dot(this.tmpVec);
      const score = dist * (1.35 - align * 0.6);
      if (score < bestScore) {
        bestScore = score;
        best = a;
      }
    }

    if (!best) return null;
    return {
      actor: best,
      dossier: this.buildDossier(best, origin),
    };
  }

  public getActorDossier(id: string, observerPos: THREE.Vector3): DinosaurDossier | null {
    const actor = this.actors.find((a) => a.id === id);
    if (!actor) return null;
    return this.buildDossier(actor, observerPos);
  }

  public getActorWorldPosition(id: string, target: THREE.Vector3): boolean {
    const actor = this.actors.find((a) => a.id === id);
    if (!actor) return false;
    target.copy(actor.position);
    target.y += actor.species === 'Brachiosaurus' ? 8.5 : 3.2;
    return true;
  }

  private buildDossier(actor: DinosaurActor, observerPos: THREE.Vector3): DinosaurDossier {
    const meta = SPECIES_META[actor.species];
    const biome = this.island.getBiomeAt(actor.position.x, actor.position.z);
    let behavior = '巡游觅食中';
    if (actor.isRoaring) behavior = '领地宣示 · 仰天咆哮';
    else if (actor.isFlying) behavior = '热气流盘旋滑翔';
    else if (actor.isMarine) behavior = '深海巡弋 / 跃水捕猎';
    else if (actor.species === 'Velociraptor') behavior = '群体高速潜行搜寻';

    return {
      id: actor.id,
      species: actor.species,
      chineseName: meta.chineseName,
      scientificName: meta.scientificName,
      diet: meta.diet,
      lengthMeters: meta.lengthMeters,
      behavior,
      biome: biome.label,
      threatLevel: meta.threatLevel,
      description: meta.description,
      distanceMeters: Math.round(actor.position.distanceTo(observerPos)),
    };
  }

  public dispose(): void {
    for (const a of this.actors) {
      a.rig.meshes.forEach((m) => m.geometry.dispose());
      a.rig.materials.forEach((m) => m.dispose());
    }
  }
}
