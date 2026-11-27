import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolveStation, type RadioCatalog, type StationRef } from "./catalog";
import { probeStream } from "./probe";
import { createStreamProxy, type StreamProxyOptions } from "./proxy";
import { orderStreams } from "./streams";
import type { StationStream, StreamFormat, StreamPreference } from "./types";

export * from "./index";

export interface OpenStreamOptions extends StreamPreference {
  timeoutMs?: number;
  catalog?: RadioCatalog;
  headers?: Record<string, string>;
}

export interface OpenedStream {
  stream: Readable;
  source: StationStream;
  contentType?: string;
  icyName?: string;
  abort: () => void;
}

const NODE_FORMATS: StreamFormat[] = ["mp3", "aac", "ogg"];

export async function openStream(ref: StationRef, options: OpenStreamOptions = {}): Promise<OpenedStream> {
  const station = resolveStation(ref, options.catalog);
  const candidates = orderStreams(station, { formats: options.formats ?? NODE_FORMATS, secureOnly: options.secureOnly });
  const errors: string[] = [];

  for (const source of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 10000);
    try {
      const res = await fetch(source.url, {
        signal: controller.signal,
        headers: { "User-Agent": "lithuanian-radio-sdk", ...options.headers },
      });
      clearTimeout(timer);
      const contentType = res.headers.get("content-type") ?? undefined;
      if (!res.ok || !res.body) {
        res.body?.cancel().catch(() => undefined);
        errors.push(`${source.url}: HTTP ${res.status}`);
        continue;
      }
      if (contentType?.includes("text/html")) {
        res.body.cancel().catch(() => undefined);
        errors.push(`${source.url}: returned HTML instead of audio`);
        continue;
      }
      const stream = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream<Uint8Array>);
      return {
        stream,
        source,
        contentType,
        icyName: res.headers.get("icy-name") ?? undefined,
        abort: () => {
          controller.abort();
          stream.destroy();
        },
      };
    } catch (err) {
      clearTimeout(timer);
      errors.push(`${source.url}: ${controller.signal.aborted ? "timed out" : (err as Error).message}`);
    }
  }

  throw new Error(`Could not open "${station.name}": ${errors.join("; ") || "no compatible streams"}`);
}

export async function getWorkingStreamUrl(ref: StationRef, options: OpenStreamOptions = {}): Promise<string> {
  const station = resolveStation(ref, options.catalog);
  for (const source of orderStreams(station, { formats: options.formats ?? NODE_FORMATS, secureOnly: options.secureOnly })) {
    if ((await probeStream(source.url, { timeoutMs: options.timeoutMs })).ok) return source.url;
  }
  throw new Error(`No working stream for "${station.name}"`);
}

export function createNodeStreamProxy(options: StreamProxyOptions = {}): (req: IncomingMessage, res: ServerResponse) => void {
  const handle = createStreamProxy(options);
  return (req, res) => {
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    handle(new Request(url, { signal: controller.signal }))
      .then((response) => {
        res.writeHead(response.status, Object.fromEntries(response.headers));
        if (!response.body) return res.end();
        Readable.fromWeb(response.body as import("node:stream/web").ReadableStream<Uint8Array>)
          .on("error", () => res.destroy())
          .pipe(res);
      })
      .catch(() => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
  };
}
