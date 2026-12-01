import { QualitySettings, QualityTier } from '../types/game';

export const QUALITY_PRESETS: Record<QualityTier, QualitySettings> = {
  low: {
    tier: 'low',
    label: '低画质',
    pixelRatioMax: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 1024,
    postProcessing: false,
    bloomEnabled: false,
    chunkHighDist: 1400,
    chunkMedDist: 2800,
    vegetationMultiplier: 0.35,
    cloudCount: 140,
    waterWaveCount: 2,
  },
  medium: {
    tier: 'medium',
    label: '中画质',
    pixelRatioMax: 1.25,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    postProcessing: true,
    bloomEnabled: true,
    chunkHighDist: 1900,
    chunkMedDist: 3600,
    vegetationMultiplier: 0.6,
    cloudCount: 240,
    waterWaveCount: 3,
  },
  high: {
    tier: 'high',
    label: '高画质',
    pixelRatioMax: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    postProcessing: true,
    bloomEnabled: true,
    chunkHighDist: 2500,
    chunkMedDist: 4500,
    vegetationMultiplier: 0.85,
    cloudCount: 340,
    waterWaveCount: 4,
  },
  cinematic: {
    tier: 'cinematic',
    label: '电影级',
    pixelRatioMax: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 4096,
    postProcessing: true,
    bloomEnabled: true,
    chunkHighDist: 3200,
    chunkMedDist: 5600,
    vegetationMultiplier: 1.0,
    cloudCount: 440,
    waterWaveCount: 4,
  },
};

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}
