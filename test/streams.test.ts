import { describe, expect, it, vi } from "vitest";
import { defineStation, detectFormat, orderStreams, pickStream, probeStream, resolveStream } from "../src/index";

const station = defineStation({
  id: "s",
  name: "S",
  genres: [],
  streams: [
    { url: "https://a/live.m3u8", format: "hls" },
    { url: "http://b/insecure.mp3", format: "mp3" },
    { url: "https://c/secure.aac", format: "aac" },
    { url: "https://d/secure.mp3", format: "mp3" },
  ],
});

describe("orderStreams", () => {
  it("orders by default format preference", () => {
    expect(orderStreams(station).map((s) => s.url)).toEqual([
      "http://b/insecure.mp3",
      "https://d/secure.mp3",
      "https://c/secure.aac",
      "https://a/live.m3u8",
    ]);
  });

  it("drops insecure streams when secureOnly", () => {
    expect(pickStream(station, { secureOnly: true })?.url).toBe("https://d/secure.mp3");
  });

  it("respects custom formats", () => {
    expect(orderStreams(station, { formats: ["hls"] }).map((s) => s.format)).toEqual(["hls"]);
    expect(pickStream(station, { formats: ["ogg"] })).toBeUndefined();
  });
});

describe("detectFormat", () => {
  const bytes = (...b: number[]) => new Uint8Array(b);
  const text = (s: string) => new TextEncoder().encode(s);

  it("detects common formats", () => {
    expect(detectFormat(text("ID3\u0004"))).toBe("mp3");
    expect(detectFormat(bytes(0x00, 0xff, 0xfb, 0x90))).toBe("mp3");
    expect(detectFormat(bytes(0xff, 0xf1, 0x50, 0x80))).toBe("aac");
    expect(detectFormat(text("OggS\u0000"))).toBe("ogg");
    expect(detectFormat(text("#EXTM3U\n"))).toBe("hls");
    expect(detectFormat(text("  <html>"))).toBe("html");
    expect(detectFormat(text("You need to authenticate"), "text/html")).toBe("html");
    expect(detectFormat(text("????"))).toBe("unknown");
  });
});

function mockFetch(map: Record<string, { status?: number; type?: string; body: Uint8Array | string }>) {
  return vi.fn(async (url: string) => {
    const entry = map[url];
    if (!entry) throw new Error("ECONNREFUSED");
    const body = typeof entry.body === "string" ? entry.body : new Blob([entry.body as BlobPart]);
    return new Response(body, { status: entry.status ?? 200, headers: { "content-type": entry.type ?? "audio/mpeg", "icy-name": "Test", "icy-br": "128" } });
  }) as unknown as typeof fetch;
}

describe("probeStream", () => {
  it("accepts audio", async () => {
    const fetch = mockFetch({ "https://ok": { body: new Uint8Array([0xff, 0xfb, 0x90, 0x00]) } });
    const r = await probeStream("https://ok", { fetch });
    expect(r).toMatchObject({ ok: true, detected: "mp3", icyName: "Test", bitrate: 128, status: 200 });
  });

  it("rejects HTML and HTTP errors", async () => {
    const fetch = mockFetch({
      "https://html": { type: "text/html", body: "<html>" },
      "https://401": { status: 401, type: "text/plain", body: "You need to authenticate" },
    });
    expect((await probeStream("https://html", { fetch })).ok).toBe(false);
    expect(await probeStream("https://401", { fetch })).toMatchObject({ ok: false, status: 401, error: "HTTP 401" });
    expect(await probeStream("https://down", { fetch })).toMatchObject({ ok: false, error: "ECONNREFUSED" });
  });

  it("resolveStream falls back to the next working stream", async () => {
    const fetch = mockFetch({ "https://d/secure.mp3": { status: 404, body: "" }, "https://c/secure.aac": { type: "audio/aac", body: new Uint8Array([0xff, 0xf1]) } });
    const s = await resolveStream(station, { secureOnly: true }, { fetch });
    expect(s?.url).toBe("https://c/secure.aac");
  });
});
