import { saveStore } from '../meta/save';

/**
 * 程序化 WebAudio 音效（spec §7 音频非重点 → 合成器方案：零素材、零版权、零体积）。
 * 首次用户手势后可用；所有播放前检查 context 状态。
 */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private lastPlay = new Map<string, number>();
  private pickupCombo = 0;
  private pickupComboAt = 0;
  private ambientNodes: AudioNode[] = [];

  private ensure(): boolean {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
      } catch {
        return false;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.master!.gain.value = saveStore.load().settings.volume * 0.5;
    return this.ctx.state === 'running';
  }

  /** 节流：同名音效最小间隔（毫秒） */
  private gate(key: string, ms: number): boolean {
    const now = performance.now();
    if (now - (this.lastPlay.get(key) ?? 0) < ms) return false;
    this.lastPlay.set(key, now);
    return true;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number) {
    if (!this.ensure()) return;
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain).connect(this.master!);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.05);
  }

  private noise(dur: number, vol: number, lowpass = 800) {
    if (!this.ensure()) return;
    const ctx = this.ctx!;
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master!);
    src.start();
  }

  sweep() {
    if (!this.gate('sweep', 180)) return;
    this.noise(0.12, 0.12, 2400);
  }

  hit() {
    if (!this.gate('hit', 90)) return;
    this.noise(0.06, 0.08, 1200);
  }

  pickup() {
    if (!this.gate('pickup', 50)) return;
    const now = performance.now();
    if (now - this.pickupComboAt > 900) this.pickupCombo = 0;
    this.pickupComboAt = now;
    this.pickupCombo = Math.min(12, this.pickupCombo + 1);
    this.tone(500 + this.pickupCombo * 45, 0.1, 'sine', 0.1);
  }

  levelUp() {
    this.tone(392, 0.35, 'triangle', 0.16);
    setTimeout(() => this.tone(494, 0.35, 'triangle', 0.16), 110);
    setTimeout(() => this.tone(587, 0.5, 'triangle', 0.18), 220);
  }

  bell() {
    // 深沉钟声：基频 + 非谐泛音
    this.tone(98, 2.4, 'sine', 0.3);
    this.tone(196.5, 2.0, 'sine', 0.12);
    this.tone(261, 1.4, 'sine', 0.06);
  }

  hurt() {
    if (!this.gate('hurt', 250)) return;
    this.tone(120, 0.18, 'square', 0.14, 60);
  }

  execute() {
    if (!this.gate('execute', 150)) return;
    this.tone(880, 0.22, 'sawtooth', 0.07, 110);
    this.noise(0.18, 0.1, 600);
  }

  bossRoar() {
    this.tone(65, 1.2, 'sawtooth', 0.22, 48);
    this.noise(0.9, 0.16, 300);
  }

  stinger(win: boolean) {
    if (win) {
      this.tone(523, 0.6, 'triangle', 0.18);
      setTimeout(() => this.tone(659, 0.6, 'triangle', 0.18), 180);
      setTimeout(() => this.tone(784, 1.0, 'triangle', 0.2), 360);
    } else {
      this.tone(220, 0.8, 'sawtooth', 0.14, 110);
      setTimeout(() => this.tone(147, 1.4, 'sawtooth', 0.14, 73), 300);
    }
  }

  /** 暗色氛围底噪（缓慢小调双音漂移） */
  startAmbient() {
    if (!this.ensure() || this.ambientNodes.length > 0) return;
    const ctx = this.ctx!;
    for (const [freq, vol] of [
      [55, 0.05],
      [82.4, 0.03],
      [110, 0.018],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.value = vol;
      lfo.frequency.value = 0.05 + Math.random() * 0.08;
      lfoGain.gain.value = vol * 0.5;
      lfo.connect(lfoGain).connect(gain.gain);
      osc.connect(gain).connect(this.master!);
      osc.start();
      lfo.start();
      this.ambientNodes.push(osc, lfo, gain);
    }
  }

  stopAmbient() {
    for (const n of this.ambientNodes) {
      try {
        (n as OscillatorNode).stop?.();
      } catch {
        /* already stopped */
      }
      n.disconnect();
    }
    this.ambientNodes = [];
  }

  setPaused(paused: boolean) {
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }
}

export const audio = new AudioSystem();
