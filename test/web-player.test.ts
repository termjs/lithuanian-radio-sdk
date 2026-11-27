import { describe, expect, it, vi } from "vitest";
import { defineStation, WebPlayer } from "../src/index";

class FakeAudio extends EventTarget {
  src = "";
  paused = true;
  volume = 1;
  muted = false;
  preload = "";
  error: { message: string } | null = null;
  failing = new Set<string>();
  hlsNative = false;
  canPlayType(type: string) {
    return type.includes("mpegurl") && this.hlsNative ? "maybe" : "";
  }
  async play() {
    if (this.failing.has(this.src)) throw Object.assign(new Error("not supported"), { name: "NotSupportedError" });
    this.paused = false;
    this.dispatchEvent(new Event("play"));
    this.dispatchEvent(new Event("playing"));
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
  load() {}
}

const station = defineStation({
  id: "st",
  name: "Station",
  genres: [],
  streams: [
    { url: "https://a/1.mp3", format: "mp3" },
    { url: "https://b/2.mp3", format: "mp3" },
    { url: "http://c/3.mp3", format: "mp3" },
    { url: "https://d/live.m3u8", format: "hls" },
  ],
});

function setup(opts: ConstructorParameters<typeof WebPlayer>[0] = {}) {
  const audio = new FakeAudio();
  const player = new WebPlayer({ secureOnly: true, ...opts, audio: audio as unknown as HTMLAudioElement });
  return { audio, player };
}

describe("WebPlayer", () => {
  it("plays the first stream and emits events", async () => {
    const { audio, player } = setup();
    const events: string[] = [];
    player.on("stationChange", () => events.push("stationChange"));
    player.on("loading", () => events.push("loading"));
    player.on("playing", () => events.push("playing"));
    await player.play(station);
    expect(audio.src).toBe("https://a/1.mp3");
    expect(player.isPlaying()).toBe(true);
    expect(player.getCurrentStream()?.url).toBe("https://a/1.mp3");
    expect(events).toEqual(["stationChange", "loading", "playing"]);
  });

  it("falls back to the next stream when one fails", async () => {
    const { audio, player } = setup();
    audio.failing.add("https://a/1.mp3");
    await player.play(station);
    expect(audio.src).toBe("https://b/2.mp3");
  });

  it("skips insecure and unsupported HLS streams, then reports an error", async () => {
    const { audio, player } = setup();
    audio.failing.add("https://a/1.mp3").add("https://b/2.mp3");
    const onError = vi.fn();
    player.on("error", onError);
    await expect(player.play(station)).rejects.toThrow(/Failed to play "Station"/);
    expect(onError).toHaveBeenCalledOnce();
    expect(audio.src).toBe("");
  });

  it("uses native HLS when supported", async () => {
    const { audio, player } = setup();
    audio.hlsNative = true;
    audio.failing.add("https://a/1.mp3").add("https://b/2.mp3");
    await player.play(station);
    expect(audio.src).toBe("https://d/live.m3u8");
  });

  it("uses an injected hls.js when native HLS is missing", async () => {
    const loaded: string[] = [];
    class Hls {
      static isSupported() { return true; }
      loadSource(url: string) { loaded.push(url); }
      attachMedia() {}
      destroy() {}
    }
    const { audio, player } = setup({ hls: Hls });
    audio.failing.add("https://a/1.mp3").add("https://b/2.mp3");
    await player.play(station);
    expect(loaded).toEqual(["https://d/live.m3u8"]);
  });

  it("routes insecure streams through the proxy on secure pages", async () => {
    const { audio, player } = setup({ proxy: "/api/radio" });
    audio.failing.add("https://a/1.mp3").add("https://b/2.mp3");
    await player.play(station);
    expect(audio.src).toBe("/api/radio?url=" + encodeURIComponent("http://c/3.mp3"));
  });

  it("plays a built-in station by name", async () => {
    const { audio, player } = setup();
    await player.play("zip fm is kasetes");
    expect(player.getCurrentStation()?.id).toBe("zipfm-kasete");
    expect(audio.src).toBe("https://klausyk.radijas.lt/listen/is-kasetes/live");
    await expect(player.play("no such station")).rejects.toThrow(/Unknown station/);
  });

  it("errors clearly when no stream is playable", async () => {
    const only = defineStation({ id: "x", name: "X", genres: [], streams: [{ url: "http://x/a.mp3", format: "mp3" }] });
    const { player } = setup();
    await expect(player.play(only)).rejects.toThrow(/no stream this browser can play/);
  });

  it("stop clears state, resume replays the current station", async () => {
    const { audio, player } = setup();
    await player.play(station);
    player.pause();
    expect(player.isPlaying()).toBe(false);
    await player.resume();
    expect(player.isPlaying()).toBe(true);
    player.stop();
    expect(audio.src).toBe("");
    expect(player.getCurrentStation()).toBeNull();
    await expect(player.play()).rejects.toThrow(/No station selected/);
  });

  it("clamps volume and supports mute", () => {
    const { player } = setup({ volume: 5 });
    expect(player.getVolume()).toBe(1);
    player.setVolume(-1);
    expect(player.getVolume()).toBe(0);
    player.setMuted(true);
    expect(player.isMuted()).toBe(true);
  });

  it("off and returned unsubscribe remove listeners", async () => {
    const { player } = setup();
    const a = vi.fn();
    const b = vi.fn();
    const unsubscribe = player.on("play", a);
    player.on("play", b);
    unsubscribe();
    player.off("play", b);
    await player.play(station);
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
  });

  it("throws a helpful error outside the browser", () => {
    expect(() => new WebPlayer()).toThrow(/browser environment/);
  });
});
