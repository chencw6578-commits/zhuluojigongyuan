import { AircraftType } from '../types/game';

/**
 * Procedural Web Audio synthesizer for aircraft turbines/wind, Bio-Scanner sonar, and T-Rex roars
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  public enabled = false;

  public toggle(): boolean {
    if (!this.ctx) {
      this.init();
    }
    this.enabled = !this.enabled;
    if (this.ctx && this.masterGain) {
      if (this.enabled && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(this.enabled ? 0.35 : 0.0, this.ctx.currentTime, 0.08);
    }
    return this.enabled;
  }

  private init(): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0;
    this.masterGain.connect(this.ctx.destination);

    // Turbine / Prop Low-Frequency Drone
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 68;

    const engineFilter = this.ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 210;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.14;

    this.engineOsc.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();

    // Aerodynamic Wind Rush (Filtered White Noise Buffer)
    const bufSize = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 0.9;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.08;

    noiseSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    noiseSrc.start();
  }

  public updateFlight(speed: number, aircraft: AircraftType): void {
    if (!this.ctx || !this.enabled || !this.engineOsc || !this.engineGain || !this.windFilter || !this.windGain) return;
    const now = this.ctx.currentTime;
    const normSpeed = Math.min(1.2, speed / 100);

    if (aircraft === 'glider') {
      this.engineGain.gain.setTargetAtTime(0.02, now, 0.1);
      this.windFilter.frequency.setTargetAtTime(240 + normSpeed * 750, now, 0.1);
      this.windGain.gain.setTargetAtTime(0.08 + normSpeed * 0.22, now, 0.1);
    } else if (aircraft === 'seaplane') {
      this.engineOsc.frequency.setTargetAtTime(52 + normSpeed * 55, now, 0.1);
      this.engineGain.gain.setTargetAtTime(0.16, now, 0.1);
      this.windFilter.frequency.setTargetAtTime(200 + normSpeed * 500, now, 0.1);
      this.windGain.gain.setTargetAtTime(0.06 + normSpeed * 0.15, now, 0.1);
    } else {
      // Tiltrotor deep twin-rotor hum
      this.engineOsc.frequency.setTargetAtTime(42 + normSpeed * 38, now, 0.1);
      this.engineGain.gain.setTargetAtTime(0.18, now, 0.1);
      this.windFilter.frequency.setTargetAtTime(180 + normSpeed * 420, now, 0.1);
      this.windGain.gain.setTargetAtTime(0.07 + normSpeed * 0.14, now, 0.1);
    }
  }

  public playBioScanPing(): void {
    if (!this.ctx || !this.enabled || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1240, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.65);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.72);
  }

  public playTRexRoar(distance: number): void {
    if (!this.ctx || !this.enabled || !this.masterGain) return;
    const atten = Math.max(0.08, 1 - distance / 1200);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 1.6);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 280;

    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.45 * atten, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.75);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.8);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
