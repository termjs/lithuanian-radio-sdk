import { LITHUANIAN_RADIO_STATIONS } from "./stations";
import type { RadioStation } from "./types";

export interface StreamProxyOptions {
  stations?: readonly RadioStation[];
  param?: string;
  userAgent?: string;
}

const PASS_HEADERS = ["content-type", "icy-name", "icy-br", "icy-genre", "icy-description"];

export function proxyUrl(proxy: string | ((url: string) => string), url: string, param = "url"): string {
  if (typeof proxy === "function") return proxy(url);
  const sep = proxy.includes("?") ? "&" : "?";
  return `${proxy}${sep}${param}=${encodeURIComponent(url)}`;
}

export function createStreamProxy(options: StreamProxyOptions = {}): (request: Request) => Promise<Response> {
  const stations = options.stations ?? LITHUANIAN_RADIO_STATIONS;
  const allowed = new Set(stations.flatMap((s) => s.streams.filter((x) => x.format !== "hls").map((x) => x.url)));
  const param = options.param ?? "url";

  return async (request) => {
    const target = new URL(request.url).searchParams.get(param);
    if (!target || !allowed.has(target)) {
      return new Response("Unknown stream", { status: 400 });
    }

    let upstream: Response;
    try {
      upstream = await fetch(target, {
        signal: request.signal,
        headers: { "User-Agent": options.userAgent ?? "lithuanian-radio-sdk" },
      });
    } catch {
      return new Response("Upstream unavailable", { status: 502 });
    }
    if (!upstream.ok || !upstream.body) {
      upstream.body?.cancel().catch(() => undefined);
      return new Response("Upstream error", { status: 502 });
    }

    const headers = new Headers({
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    });
    for (const name of PASS_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: 200, headers });
  };
}
