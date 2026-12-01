export type QualityTier = 'low' | 'medium' | 'high' | 'cinematic';

export type TimeOfDay = 'dawn' | 'noon' | 'golden' | 'dusk';

export type AircraftType = 'tiltrotor' | 'seaplane' | 'glider';

export type FlightMode = 'arcade' | 'sim';

export type CameraMode = 'chase' | 'cockpit' | 'cinema';

export type BiomeId =
  | 'ocean'
  | 'coast'
  | 'lagoon'
  | 'jungle'
  | 'canyon'
  | 'caldera'
  | 'meadow'
  | 'outpost';

export type DinosaurSpecies =
  | 'Brachiosaurus'
  | 'TyrannosaurusRex'
  | 'Triceratops'
  | 'Ankylosaurus'
  | 'Velociraptor'
  | 'Quetzalcoatlus'
  | 'Pteranodon'
  | 'Mosasaurus';

export interface DinosaurDossier {
  id: string;
  species: DinosaurSpecies;
  chineseName: string;
  scientificName: string;
  diet: string;
  lengthMeters: string;
  behavior: string;
  biome: string;
  threatLevel: string;
  description: string;
  distanceMeters: number;
}

export interface LandmarkWaypoint {
  id: string;
  name: string;
  englishName: string;
  x: number;
  y: number;
  z: number;
  biome: BiomeId;
}

export interface HUDTelemetry {
  speedKmh: number;
  altitudeMeters: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  throttlePct: number;
  nacelleDeg: number;
  currentBiome: string;
  nearestLandmark: string;
  nearestLandmarkDist: number;
  aircraftType: AircraftType;
  flightMode: FlightMode;
  cameraMode: CameraMode;
  scanActive: boolean;
  lockedDinosaur: DinosaurDossier | null;
  fps: number;
  isOnWater: boolean;
  stallWarning: boolean;
}

export interface QualitySettings {
  tier: QualityTier;
  label: string;
  pixelRatioMax: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  postProcessing: boolean;
  bloomEnabled: boolean;
  chunkHighDist: number;
  chunkMedDist: number;
  vegetationMultiplier: number;
  cloudCount: number;
  waterWaveCount: number;
}
