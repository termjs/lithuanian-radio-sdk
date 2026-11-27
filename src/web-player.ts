import { resolveStation, type StationRef } from "./catalog";
import { Emitter } from "./emitter";
import { proxyUrl } from "./proxy";
import { DEFAULT_FORMATS, isSecureUrl, orderStreams } from "./streams";
import type { HlsInstance, PlayerEvents, PlayerOptions, RadioStation, StationStream, StreamFormat } from "./types";

const HLS_MIME = "application/vnd.apple.mpegurl";

function isAbort(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export class WebPlayer extends Emitter<PlayerEvents> {
  private readonly audio: HTMLAudioElement;
  private readonly options: PlayerOptions;
  private station: RadioStation | null = null;
  private stream: StationStream | null = null;
  private hls: HlsInstance | null = null;
  private attempt = 0;
  private loading = false;

  constructor(options: PlayerOptions = {}) {
    super();
    if (!options.audio && typeof Audio === "undefined") {
      throw new Error("WebPlayer requires a browser environment. Use the \"lithuanian-radio-sdk/node\" entry on the server.");
    }
    this.options = options;
    this.audio = options.audio ?? new Audio();
    this.audio.preload = options.preload ? "auto" : "none";
    this.audio.volume = clamp(options.volume ?? 0.7);
    this.bindEvents();
  }

  private bindEvents(): void {
    this.audio.addEventListener("play", () => this.emit("play"));
    this.audio.addEventListener("pause", () => this.emit("pause"));
    this.audio.addEventListener("playing", () => this.station && this.emit("playing", this.station));
    this.audio.addEventListener("volumechange", () => this.emit("volumeChange", this.audio.volume));
    this.audio.addEventListener("error", () => {
      if (this.loading || !this.stream) return;
      this.emit("error", new Error(`Stream error: ${this.audio.error?.message || "playback failed"}`));
    });
  }

  private get formats(): StreamFormat[] {
    const wanted = this.options.formats ?? [...DEFAULT_FORMATS];
    return wanted.filter((f) => f !== "hls" || this.canPlayHls());
  }

  private get secureOnly(): boolean {
    if (this.options.secureOnly !== undefined) return this.options.secureOnly;
    return typeof location !== "undefined" && location.protocol === "https:";
  }

  private canPlayHls(): boolean {
    return this.audio.canPlayType(HLS_MIME) !== "" || Boolean(this.options.hls?.isSupported());
  }

  playableStreams(station: RadioStation): StationStream[] {
    const all = orderStreams(station, { formats: this.formats });
    if (!this.secureOnly) return all;
    const secure = all.filter((s) => isSecureUrl(s.url));
    const proxy = this.options.proxy;
    if (!proxy) return secure;
    const proxied = all
      .filter((s) => !isSecureUrl(s.url) && s.format !== "hls")
      .map((s) => ({ ...s, url: proxyUrl(proxy, s.url) }));
    return [...secure, ...proxied];
  }

  async play(station?: StationRef): Promise<void> {
    const target = station === undefined ? this.station : resolveStation(station, this.options.catalog);
    if (!target) throw new Error("No station selected");

    const attempt = ++this.attempt;
    const candidates = this.playableStreams(target);
    if (candidates.length === 0) {
      const error = new Error(`Station "${target.id}" has no stream this browser can play`);
      this.emit("error", error);
      throw error;
    }

    if (this.station?.id !== target.id) {
      this.station = target;
      this.emit("stationChange", target);
    }
    this.emit("loading", target);

    let lastError: unknown;
    this.loading = true;
    try {
      for (const stream of candidates) {
        if (attempt !== this.attempt) return;
        try {
          this.load(stream);
          await this.audio.play();
          if (attempt === this.attempt) this.stream = stream;
          return;
        } catch (err) {
          if (attempt !== this.attempt || isAbort(err)) return;
          lastError = err;
        }
      }
    } finally {
      if (attempt === this.attempt) this.loading = false;
    }

    this.reset();
    const reason = lastError instanceof Error ? lastError.message : String(lastError);
    const error = new Error(`Failed to play "${target.name}": ${reason}`);
    this.emit("error", error);
    throw error;
  }

  private load(stream: StationStream): void {
    this.destroyHls();
    if (stream.format === "hls" && this.audio.canPlayType(HLS_MIME) === "" && this.options.hls) {
      this.audio.removeAttribute("src");
      this.hls = new this.options.hls();
      this.hls.attachMedia(this.audio);
      this.hls.loadSource(stream.url);
      return;
    }
    this.audio.src = stream.url;
  }

  pause(): void {
    this.audio.pause();
  }

  async resume(): Promise<void> {
    await this.play();
  }

  async toggle(): Promise<void> {
    if (this.isPlaying()) this.pause();
    else await this.play();
  }

  stop(): void {
    this.attempt++;
    this.reset();
    this.station = null;
    this.emit("stop");
  }

  private reset(): void {
    this.audio.pause();
    this.destroyHls();
    this.audio.removeAttribute("src");
    this.audio.load();
    this.stream = null;
  }

  private destroyHls(): void {
    this.hls?.destroy();
    this.hls = null;
  }

  setVolume(volume: number): void {
    this.audio.volume = clamp(volume);
  }

  getVolume(): number {
    return this.audio.volume;
  }

  setMuted(muted: boolean): void {
    this.audio.muted = muted;
  }

  isMuted(): boolean {
    return this.audio.muted;
  }

  isPlaying(): boolean {
    return !this.audio.paused;
  }

  getCurrentStation(): RadioStation | null {
    return this.station;
  }

  getCurrentStream(): StationStream | null {
    return this.stream;
  }

  getAudioElement(): HTMLAudioElement {
    return this.audio;
  }

  destroy(): void {
    this.stop();
    this.removeAllListeners();
  }
}

function clamp(volume: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0));
}
