/**
 * Zero-dependency Web Audio API synthesizer for tabletop SFX.
 * Keeps all assets 100% self-contained without external CDN audio files.
 */
class TabletopSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.14,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playDice(): void {
    // Crisp multi-bounce wooden coffee table clatter
    const freqs = [320, 480, 390, 560];
    freqs.forEach((f, i) => {
      this.playTone(f, 0.06, 'triangle', 0.12, i * 0.055, f * 0.6);
    });
  }

  public playCrit(): void {
    // Heroic 20-point crit fanfare!
    this.playTone(523.25, 0.14, 'triangle', 0.16, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.16, 0.1);
    this.playTone(783.99, 0.16, 'triangle', 0.18, 0.2);
    this.playTone(1046.5, 0.35, 'sawtooth', 0.12, 0.3);
  }

  public playAlarm(): void {
    // Iconic "WHY?" Red Siren alternating beeps
    for (let i = 0; i < 4; i++) {
      this.playTone(i % 2 === 0 ? 880 : 620, 0.16, 'sawtooth', 0.12, i * 0.17);
    }
  }

  public playGold(): void {
    this.playTone(1174.66, 0.09, 'sine', 0.12, 0);
    this.playTone(1567.98, 0.2, 'sine', 0.14, 0.08);
  }

  public playCard(): void {
    this.playTone(260, 0.07, 'triangle', 0.09, 0, 140);
  }

  public playCardLift(): void {
    this.playTone(340, 0.055, 'triangle', 0.055, 0, 480);
  }

  public playTargetLock(): void {
    this.playTone(720, 0.045, 'sine', 0.045, 0, 960);
  }

  public playCardAction(vfx: string, blockedBy?: 'shield' | 'pact_reflect'): void {
    switch (vfx) {
      case 'poker_slash':
      case 'borrow_knife':
        this.playTone(580, 0.14, 'sawtooth', 0.09, 0, 180);
        this.playTone(240, 0.2, 'triangle', 0.14, 0.34, 85);
        break;
      case 'uno_bomb':
      case 'cataclysm':
        this.playTone(420, 0.28, 'sine', 0.09, 0, 740);
        this.playTone(150, 0.36, 'sawtooth', 0.15, 0.36, 46);
        this.playTone(95, 0.4, 'triangle', 0.14, 0.38, 42);
        break;
      case 'snatch':
      case 'treasure':
      case 'gold_dare':
        this.playTone(660, 0.1, 'triangle', 0.11, 0, 990);
        this.playTone(987.77, 0.12, 'sine', 0.11, 0.16);
        this.playTone(1318.5, 0.24, 'sine', 0.12, 0.32);
        break;
      case 'nullify':
      case 'deceive':
      case 'uno_wild':
        this.playTone(440, 0.2, 'sine', 0.09, 0);
        this.playTone(554.37, 0.22, 'sine', 0.09, 0.09);
        this.playTone(659.25, 0.32, 'triangle', 0.11, 0.18);
        break;
      case 'uno_reverse':
      case 'swap':
      case 'cash_power':
        this.playTone(320, 0.18, 'triangle', 0.11, 0, 880);
        this.playTone(880, 0.2, 'triangle', 0.11, 0.16, 360);
        break;
      case 'maze_drop':
        this.playTone(520, 0.26, 'sine', 0.09, 0, 180);
        this.playTone(130, 0.28, 'square', 0.09, 0.34, 52);
        break;
      case 'why_alarm':
        this.playTone(820, 0.11, 'sawtooth', 0.09, 0);
        this.playTone(600, 0.11, 'sawtooth', 0.09, 0.13);
        this.playTone(920, 0.16, 'sawtooth', 0.1, 0.26);
        break;
      case 'lure':
      case 'uno_skip':
        this.playTone(480, 0.12, 'triangle', 0.1, 0, 240);
        this.playTone(300, 0.18, 'square', 0.06, 0.28, 160);
        break;
      default:
        this.playCard();
        this.playTone(380, 0.16, 'triangle', 0.09, 0.12, 540);
        break;
    }

    if (blockedBy === 'shield') {
      this.playTone(1046.5, 0.16, 'sine', 0.12, 0.42, 783.99);
      this.playTone(1396.9, 0.24, 'triangle', 0.1, 0.46, 1567.98);
    } else if (blockedBy === 'pact_reflect') {
      this.playTone(220, 0.18, 'sawtooth', 0.12, 0.4, 880);
      this.playTone(160, 0.28, 'sawtooth', 0.14, 0.56, 60);
    }
  }

  public playDamage(): void {
    // Distinct low impact thud when losing HP
    this.playTone(170, 0.22, 'sawtooth', 0.14, 0, 62);
    this.playTone(120, 0.25, 'triangle', 0.12, 0.05, 48);
  }

  public playNight(): void {
    // Power outage low hum drop
    this.playTone(220, 0.45, 'sine', 0.14, 0, 75);
  }

  public playDay(): void {
    this.playTone(440, 0.14, 'sine', 0.11, 0);
    this.playTone(659.25, 0.22, 'sine', 0.12, 0.11);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => {
      this.playTone(n, i === 4 ? 0.55 : 0.15, 'triangle', 0.15, i * 0.11);
    });
  }
}

export const soundEngine = new TabletopSoundEngine();
