import type { ProbeResult, RadioStation, StationStream, StreamFormat, StreamPreference } from "./types";
import { orderStreams } from "./streams";

export interface ProbeOptions {
  timeoutMs?: number;
  fetch?: typeof fetch;
}

const AUDIO_FORMATS = new Set<string>(["mp3", "aac", "ogg", "hls"]);

export function detectFormat(bytes: Uint8Array, contentType = ""): StreamFormat | "html" | "unknown" {
  const ct = contentType.toLowerCase();
  const head = new TextDecoder().decode(bytes.subarray(0, 16)).trimStart();
  if (head.startsWith("#EXTM3U") || ct.includes("mpegurl")) return "hls";
  if (head.startsWith("<") || ct.includes("text/html")) return "html";
  if (head.startsWith("OggS") || ct.includes("ogg")) return "ogg";
  if (head.startsWith("ID3")) return "mp3";
  if (ct.includes("aac")) return "aac";
  if (ct.includes("mpeg")) return "mp3";
  for (let i = 0; i < Math.min(bytes.length - 1, 4096); i++) {
    if (bytes[i] !== 0xff) continue;
    if ((bytes[i + 1] & 0xf6) === 0xf0) return "aac";
    if ((bytes[i + 1] & 0xe0) === 0xe0) return "mp3";
  }
  return "unknown";
}

async function readHead(body: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < limit) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      size += value.length;
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export async function probeStream(url: string, options: ProbeOptions = {}): Promise<ProbeResult> {
  const doFetch = options.fetch ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const res = await doFetch(url, { signal: controller.signal, redirect: "follow" });
    const contentType = res.headers.get("content-type") ?? undefined;
    const base: ProbeResult = {
      url,
      ok: false,
      status: res.status,
      finalUrl: res.url || url,
      contentType,
      icyName: res.headers.get("icy-name") ?? undefined,
      bitrate: Number(res.headers.get("icy-br")) || undefined,
      cors: res.headers.get("access-control-allow-origin") !== null,
    };
    if (!res.ok || !res.body) {
      res.body?.cancel().catch(() => undefined);
      return { ...base, error: `HTTP ${res.status}` };
    }
    const detected = detectFormat(await readHead(res.body, 8192), contentType);
    const ok = AUDIO_FORMATS.has(detected);
    return { ...base, ok, detected, error: ok ? undefined : `Not an audio stream (${detected})` };
  } catch (err) {
    const message = controller.signal.aborted ? "Timed out" : err instanceof Error ? err.message : String(err);
    return { url, ok: false, error: message };
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveStream(
  station: RadioStation,
  preference: StreamPreference = {},
  options: ProbeOptions = {},
): Promise<StationStream | undefined> {
  for (const stream of orderStreams(station, preference)) {
    if ((await probeStream(stream.url, options)).ok) return stream;
  }
  return undefined;
}
