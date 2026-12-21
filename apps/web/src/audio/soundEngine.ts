/**
 * Zero-dependency Web Audio API synthesizer for tabletop SFX.
 * Keeps all assets 100% self-contained without external CDN audio files.
 *
 * Phase 3 stability upgrades:
 * - Persists mute preference in localStorage.
 * - Lazily initializes AudioContext strictly after the first user gesture
 *   to avoid browser autoplay warnings and initial AudioContext startup pops.
 * - Routes all oscillators through a master GainNode + DynamicsCompressorNode
 *   with voice capping to prevent clipping during fast AI bursts.
 */
const MUTE_STORAGE_KEY = 'cataclysm_sfx_muted';
const MASTER_GAIN_LEVEL = 0.82;
const MAX_CONCURRENT_VOICES = 16;

function loadMutedPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMutedPreference(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage errors in restricted environments
  }
}

class TabletopSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private muted: boolean;
  private gestureUnlocked = false;
  private activeVoices = 0;

  constructor() {
    this.muted = loadMutedPreference();
    this.registerGestureUnlock();
  }

  private registerGestureUnlock(): void {
    if (typeof window === 'undefined' || this.gestureUnlocked) return;
    const onGesture = () => {
      this.gestureUnlocked = true;
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
      window.removeEventListener('touchstart', onGesture, true);
      window.removeEventListener('click', onGesture, true);
      if (!this.muted) {
        this.ensureOutputChain();
      }
    };
    window.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onGesture, { capture: true, passive: true });
    window.addEventListener('click', onGesture, { capture: true, passive: true });
  }

  private ensureOutputChain(): { ctx: AudioContext; input: GainNode } | null {
    if (this.muted || !this.gestureUnlocked || typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        const ctx = new AudioCtx();
        const masterGain = ctx.createGain();
        const compressor = ctx.createDynamicsCompressor();

        // Smooth limiting prevents harsh clipping when rapid AI turns overlap SFX
        compressor.threshold.setValueAtTime(-16, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(8, ctx.currentTime);
        compressor.attack.setValueAtTime(0.004, ctx.currentTime);
        compressor.release.setValueAtTime(0.14, ctx.currentTime);

        masterGain.gain.setValueAtTime(this.muted ? 0 : MASTER_GAIN_LEVEL, ctx.currentTime);
        masterGain.connect(compressor);
        compressor.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = masterGain;
        this.compressor = compressor;
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
      // Skip queuing notes while suspended so they do not stack and pop simultaneously upon resume
      return null;
    }

    if (this.ctx.state !== 'running' || !this.masterGain) return null;
    return { ctx: this.ctx, input: this.masterGain };
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(nextMuted: boolean): boolean {
    this.muted = nextMuted;
    saveMutedPreference(this.muted);
    if (!this.muted) {
      // Explicit user unmute action counts as a user gesture
      this.gestureUnlocked = true;
      this.ensureOutputChain();
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : MASTER_GAIN_LEVEL, now, 0.015);
    }
    return this.muted;
  }

  public toggleMute(): boolean {
    return this.setMuted(!this.muted);
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.14,
    delay = 0,
    endFreq?: number,
  ): void {
    const chain = this.ensureOutputChain();
    if (!chain) return;
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return;

    const { ctx, input } = chain;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    const safeGain = Math.min(0.24, Math.max(0.002, gainVal));
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(safeGain, now + Math.min(0.015, duration * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain);
    gain.connect(input);
    this.activeVoices += 1;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore disconnect errors
      }
    };

    osc.start(now);
    osc.stop(now + duration + 0.025);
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
