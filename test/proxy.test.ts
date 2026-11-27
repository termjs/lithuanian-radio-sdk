import { afterEach, describe, expect, it, vi } from "vitest";
import { createStreamProxy, defineStation, proxyUrl } from "../src/index";

afterEach(() => vi.unstubAllGlobals());

describe("proxyUrl", () => {
  it("builds query urls and accepts functions", () => {
    expect(proxyUrl("/api/radio", "http://a/b.mp3")).toBe("/api/radio?url=http%3A%2F%2Fa%2Fb.mp3");
    expect(proxyUrl("/p?x=1", "http://a")).toBe("/p?x=1&url=http%3A%2F%2Fa");
    expect(proxyUrl((u) => `/r/${btoa(u)}`, "http://a")).toBe(`/r/${btoa("http://a")}`);
  });
});

describe("createStreamProxy", () => {
  const station = defineStation({ id: "t", name: "T", genres: [], streams: [{ url: "http://radio.test/live.mp3", format: "mp3" }] });
  const handle = createStreamProxy({ stations: [station] });

  it("refuses urls that are not known stations", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const res = await handle(new Request("https://site/api?url=" + encodeURIComponent("http://169.254.169.254/")));
    expect(res.status).toBe(400);
    expect((await handle(new Request("https://site/api"))).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("streams allowed urls with audio headers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("abc", { headers: { "content-type": "audio/mpeg", "icy-name": "T", "set-cookie": "x=1" } })));
    const res = await handle(new Request("https://site/api?url=" + encodeURIComponent("http://radio.test/live.mp3")));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("icy-name")).toBe("T");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.text()).toBe("abc");
  });

  it("returns 502 on upstream failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const res = await handle(new Request("https://site/api?url=" + encodeURIComponent("http://radio.test/live.mp3")));
    expect(res.status).toBe(502);
  });
});
