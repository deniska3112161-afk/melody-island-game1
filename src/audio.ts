import type { CreatureData, CreatureKind } from './types';

const PATTERNS: Record<CreatureKind, number[]> = {
  bell:  [72, -1, 76, -1, 79, -1, 76, -1, 74, -1, 77, -1, 81, -1, 77, -1],
  hum:   [48, -1, -1, 55, -1, -1, 53, -1, 50, -1, -1, 57, -1, -1, 53, -1],
  pluck: [60, -1, 64, 67, -1, 64, -1, 69, 60, -1, 64, 67, -1, 71, -1, 67],
  drum:  [36, -1, 36, -1, 43, -1, 36, -1, 36, -1, 36, -1, 43, -1, 36, -1],
  sprout:[67, -1, 71, -1, 74, -1, 71, -1, 69, -1, 72, -1, 76, -1, 72, -1]
};

const WAVEFORMS: Record<CreatureKind, OscillatorType> = {
  bell: 'sine',
  hum: 'triangle',
  pluck: 'triangle',
  drum: 'sawtooth',
  sprout: 'sine'
};

export class MusicEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private active = false;
  private creatures: CreatureData[] = [];

  get isPlaying(): boolean {
    return this.active;
  }

  async start(creatures: CreatureData[]): Promise<void> {
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) {
      throw new Error('Web Audio API is not supported in this browser');
    }
    if (!this.context) {
      this.context = new AudioContextConstructor();
      this.master = this.context.createGain();
      this.master.gain.value = 0.34;
      this.master.connect(this.context.destination);
    }
    await this.context.resume();
    this.creatures = creatures;
    this.step = 0;
    this.active = true;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.playStep();
    this.timer = window.setInterval(() => this.playStep(), 150);
  }

  sync(creatures: CreatureData[]): void {
    this.creatures = creatures;
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.active = false;
  }

  setVolume(value: number): void {
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), this.context.currentTime, 0.04);
    }
  }

  playChime(frequency = 660): void {
    if (!this.context || !this.master) return;
    this.note(frequency, 'sine', 0.16, 0.16);
  }

  private playStep(): void {
    if (!this.context) return;
    const time = this.context.currentTime + 0.025;
    for (const creature of this.creatures) {
      if (creature.muted) continue;
      const pattern = PATTERNS[creature.kind];
      const midi = pattern[this.step % pattern.length];
      if (midi < 0) continue;
      const frequency = 440 * Math.pow(2, (midi - 69) / 12);
      const duration = creature.kind === 'bell' ? 0.42 : creature.kind === 'hum' ? 0.28 : 0.16;
      const volume = creature.kind === 'drum' ? 0.10 : 0.075;
      this.note(frequency, WAVEFORMS[creature.kind], duration, volume, time, creature.kind);
    }
    this.step = (this.step + 1) % 16;
  }

  private note(
    frequency: number,
    waveform: OscillatorType,
    duration: number,
    volume: number,
    startAt?: number,
    kind?: CreatureKind
  ): void {
    if (!this.context || !this.master) return;
    const time = startAt ?? this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const filter = this.context.createBiquadFilter();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, time);
    if (kind === 'drum') {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(45, frequency * 0.42), time + duration);
      filter.type = 'lowpass';
      filter.frequency.value = 700;
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = kind === 'bell' ? 4200 : 2400;
    }
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), time + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.03);
  }
}