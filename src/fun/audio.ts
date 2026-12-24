/**
 * Tiny synthesizer: every sound is generated with the Web Audio API, so there are no audio files to ship.
 * Nothing makes noise until the first click or key press (browsers require that), and everything respects the mute setting.
 */
const SCALE = [0, 2, 4, 7, 9]; // major pentatonic: any run of marks sounds pleasant

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.4;
  private lastStep = 0;
  /** how many times each sound was triggered (used by tests and the debug overlay) */
  played: Record<string, number> = {};

  configure(enabled: boolean, volume: number) {
    this.enabled = enabled; this.volume = Math.max(0, Math.min(1, volume));
    if (this.master) this.master.gain.value = this.enabled ? this.volume : 0;
  }
  /** Call from a user gesture. Safe to call repeatedly. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
          ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? this.volume : 0;
        this.master.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 0.5);
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch { /* audio is optional */ }
  }
  private ok(name: string): boolean {
    // a key press may reach us before the unlock listener does: start the audio right away if the browser says the user just interacted
    if (!this.ctx && (globalThis as unknown as { navigator?: { userActivation?: { isActive: boolean } } }).navigator?.userActivation?.isActive) this.unlock();
    if (!this.ctx || !this.master || !this.enabled || this.volume <= 0) return false;
    this.played[name] = (this.played[name] ?? 0) + 1;
    return true;
  }
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t); o.stop(t + dur + 0.02);
  }
  private burst(filter: BiquadFilterType, f0: number, f1: number, q: number, dur: number, gain: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = filter; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master!);
    s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.02);
  }

  /** soft pitter-patter; throttled so eight legs do not become a buzz */
  step(strength: number) {
    const now = performance.now();
    if (strength < 0.08 || now - this.lastStep < 42 || !this.ok('step')) return;
    this.lastStep = now;
    this.burst('highpass', 2600 + Math.random() * 2600, 2600, 0.7, 0.014, 0.05 + 0.1 * strength);
  }
  thwip() {
    if (!this.ok('thwip')) return;
    this.burst('bandpass', 2800, 500, 4, 0.17, 0.5);
    this.tone('sine', 900, 260, 0.12, 0.12);
  }
  /** marker squeak that climbs a pentatonic scale as the combo grows */
  mark(combo: number) {
    if (!this.ok('mark')) return;
    const step = Math.max(0, combo - 1);
    const semis = SCALE[step % 5] + 12 * Math.min(2, Math.floor(step / 5));
    this.tone('triangle', 523.25 * Math.pow(2, semis / 12), 523.25 * Math.pow(2, (semis + 0.4) / 12), 0.07, 0.11);
    if (step % 2 === 0) this.burst('bandpass', 3200, 2400, 6, 0.05, 0.05);
  }
  combo(tier: number) {
    if (!this.ok('combo')) return;
    const base = 523.25 * (tier > 1 ? 1.26 : 1);
    [0, 4, 7, 12].forEach((s, i) => this.tone('square', base * Math.pow(2, s / 12), base * Math.pow(2, s / 12), 0.12, 0.07, i * 0.06));
  }
  levelUp() {
    if (!this.ok('levelUp')) return;
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone('triangle', 392 * Math.pow(2, s / 12), 392 * Math.pow(2, s / 12), 0.2, 0.16, i * 0.09));
  }
  badge() {
    if (!this.ok('badge')) return;
    this.tone('sine', 880, 880, 0.18, 0.14); this.tone('sine', 1320, 1320, 0.3, 0.12, 0.1);
  }
  chomp() {
    if (!this.ok('chomp')) return;
    this.tone('square', 320, 180, 0.07, 0.12); this.tone('square', 420, 240, 0.07, 0.12, 0.09);
    this.tone('sine', 600, 1100, 0.12, 0.1, 0.2);
  }
  boom() {
    if (!this.ok('boom')) return;
    this.tone('sine', 150, 34, 0.55, 0.7); this.burst('lowpass', 1200, 90, 0.8, 0.5, 0.6);
  }
  startle() {
    if (!this.ok('startle')) return;
    this.tone('sine', 700, 1700, 0.07, 0.16); this.tone('sine', 1700, 600, 0.1, 0.1, 0.08);
  }
  whee() {
    if (!this.ok('whee')) return;
    this.tone('sine', 400, 1500, 0.5, 0.14);
  }
  undo() {
    if (!this.ok('undo')) return;
    this.tone('triangle', 660, 330, 0.12, 0.1);
  }
  swarm() {
    if (!this.ok('swarm')) return;
    for (let i = 0; i < 9; i++) this.burst('bandpass', 3000 + Math.random() * 1500, 2000, 3, 0.05, 0.07, i * 0.06 + Math.random() * 0.03);
    [0, 3, 7, 10, 12, 15].forEach((s, i) => this.tone('square', 330 * Math.pow(2, s / 12), 330 * Math.pow(2, s / 12), 0.1, 0.06, i * 0.07));
  }
}
export const sfx = new Sfx();
