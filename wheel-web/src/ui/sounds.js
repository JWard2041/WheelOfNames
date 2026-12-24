import celebrationUrl from '../assets/audio/celebration.mp3';
import tickUrl from '../assets/audio/tick.wav';

const bytes = (dataUrl) => Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0)).buffer;

/** Shortest gap between ticks. With 300 names the pointer passes hundreds a second. */
const TICK_GAP = 0.042;

export class Sounds {
  enabled = true;
  #ctx;
  #tick;
  #party;
  #playing;
  #lastTick = 0;

  /** Browsers only allow sound after a click or key press, so call this from one. */
  async unlock() {
    try {
      this.#ctx ??= new AudioContext();
      if (this.#ctx.state === 'suspended') this.#ctx.resume();
      if (!this.#tick) {
        [this.#tick, this.#party] = await Promise.all([bytes(tickUrl), bytes(celebrationUrl)].map((b) => this.#ctx.decodeAudioData(b)));
      }
    } catch {
      // No audio device: carry on in silence.
    }
  }

  #play(buffer, volume, rate = 1) {
    if (!this.enabled || !buffer || this.#ctx.state !== 'running') return null;
    const source = this.#ctx.createBufferSource();
    const gain = this.#ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    gain.gain.value = volume;
    source.connect(gain).connect(this.#ctx.destination);
    source.start();
    return source;
  }

  tick() {
    const now = this.#ctx?.currentTime ?? 0;
    if (now - this.#lastTick < TICK_GAP) return;
    this.#lastTick = now;
    this.#play(this.#tick, 0.35, 0.96 + Math.random() * 0.08);
  }

  celebrate() {
    this.stop();
    this.#playing = this.#play(this.#party, 0.8);
  }

  stop() {
    this.#playing?.stop();
    this.#playing = null;
  }
}
