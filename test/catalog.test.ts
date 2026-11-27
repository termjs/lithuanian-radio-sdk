import { describe, expect, it } from "vitest";
import { LITHUANIAN_RADIO_STATIONS, RadioCatalog, LithuanianRadio, resolveStation } from "../src/index";

describe("station data", () => {
  it("has unique ids", () => {
    const ids = LITHUANIAN_RADIO_STATIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every station has a valid primary stream", () => {
    for (const s of LITHUANIAN_RADIO_STATIONS) {
      expect(s.streams.length).toBeGreaterThan(0);
      expect(s.streamUrl).toBe(s.streams[0].url);
      for (const stream of s.streams) {
        expect(() => new URL(stream.url)).not.toThrow();
        expect(["mp3", "aac", "ogg", "hls"]).toContain(stream.format);
      }
    }
  });

  it("does not reference the dead radioking stream", () => {
    const hosts = LITHUANIAN_RADIO_STATIONS.flatMap((s) => s.streams.map((x) => new URL(x.url).hostname));
    expect(hosts.some((h) => h.includes("radioking"))).toBe(false);
  });

  it("is frozen", () => {
    expect(Object.isFrozen(LITHUANIAN_RADIO_STATIONS)).toBe(true);
  });
});

describe("RadioCatalog", () => {
  it("keeps LithuanianRadio as an alias", () => {
    expect(LithuanianRadio).toBe(RadioCatalog);
  });

  it("finds stations by id", () => {
    const radio = new RadioCatalog();
    expect(radio.getStation("zipfm")?.name).toBe("ZIP FM");
    expect(radio.getStation("nope")).toBeUndefined();
    expect(() => radio.requireStation("nope")).toThrow(/Unknown station/);
  });

  it("finds every station by its own id and name", () => {
    const radio = new RadioCatalog();
    for (const s of LITHUANIAN_RADIO_STATIONS) {
      expect(radio.findStation(s.id)?.id).toBe(s.id);
      expect(radio.findStation(s.name)?.id).toBe(s.id);
      expect(radio.findStation(s.name.toUpperCase())?.id).toBe(s.id);
    }
  });

  it("finds stations by loosely typed names", () => {
    const radio = new RadioCatalog();
    expect(radio.findStation("zip fm is kasetes")?.id).toBe("zipfm-kasete");
    expect(radio.findStation("ZIP FM Iš kasetės")?.id).toBe("zipfm-kasete");
    expect(radio.findStation("m1")?.id).toBe("m1");
    expect(radio.findStation("M-1 Dance")?.id).toBe("m1-dance");
    expect(radio.findStation("power hit")?.id).toBe("powerhitradio");
    expect(radio.findStation("ziniu radijas")?.id).toBe("ziniuradijas");
    expect(radio.findStation("lrt klasika")?.id).toBe("lrt-klasika");
    expect(radio.findStation("nothing like this")).toBeUndefined();
    expect(radio.findStation("  ")).toBeUndefined();
  });

  it("resolves station refs", () => {
    const radio = new RadioCatalog();
    const zip = radio.requireStation("zipfm");
    expect(radio.resolve(zip)).toBe(zip);
    expect(radio.resolve("ZIP FM")).toBe(zip);
    expect(resolveStation("zip fm")).toBe(zip);
    expect(() => radio.resolve("nope nope")).toThrow(/Unknown station/);
  });

  it("searches ignoring case and diacritics", () => {
    const radio = new RadioCatalog();
    expect(radio.searchStations("ZINIU").map((s) => s.id)).toContain("ziniuradijas");
    expect(radio.searchStations("klaipeda").map((s) => s.id)).toContain("m1-laluna");
    expect(radio.searchStations("rock").length).toBeGreaterThan(1);
    expect(radio.searchStations("").length).toBe(LITHUANIAN_RADIO_STATIONS.length);
  });

  it("filters by genre", () => {
    const radio = new RadioCatalog();
    expect(radio.getByGenre("Classical").map((s) => s.id)).toEqual(["lrt-klasika"]);
    expect(radio.getGenres()).toContain("dance");
  });

  it("adds and removes stations without mutating the shared list", () => {
    const a = new RadioCatalog();
    const b = new RadioCatalog();
    const added = a.addStation({ id: "test", name: "Test", genres: [], streams: [{ url: "https://x/y.mp3", format: "mp3" }] });
    expect(added.streamUrl).toBe("https://x/y.mp3");
    expect(a.getStation("test")).toBeDefined();
    expect(b.getStation("test")).toBeUndefined();
    expect(() => a.addStation({ ...added })).toThrow(/already exists/);
    expect(a.removeStation("test")).toBe(true);
  });

  it("rejects stations without streams", () => {
    expect(() => new RadioCatalog().addStation({ id: "x", name: "X", genres: [], streams: [] })).toThrow(/no streams/);
  });
});
