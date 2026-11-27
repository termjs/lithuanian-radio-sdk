import { describe, expect, it } from "vitest";
import { LITHUANIAN_RADIO_STATIONS, RadioCatalog, LithuanianRadio } from "../src/index";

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

  it("uses direct station servers only", () => {
    const hosts = LITHUANIAN_RADIO_STATIONS.flatMap((s) => s.streams.map((x) => new URL(x.url).hostname));
    expect(hosts.some((h) => h.includes("radioking") || h === "radijas.lt" || h.endsWith(".radijas.lt"))).toBe(false);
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
