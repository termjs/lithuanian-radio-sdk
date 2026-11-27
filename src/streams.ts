import type { RadioStation, StationStream, StreamFormat, StreamPreference } from "./types";

export const DEFAULT_FORMATS: readonly StreamFormat[] = ["mp3", "aac", "ogg", "hls"];

export function isSecureUrl(url: string): boolean {
  return url.startsWith("https://");
}

export function orderStreams(station: RadioStation, preference: StreamPreference = {}): StationStream[] {
  const formats = preference.formats ?? DEFAULT_FORMATS;
  return station.streams
    .filter((s) => formats.includes(s.format))
    .filter((s) => !preference.secureOnly || isSecureUrl(s.url))
    .sort((a, b) => formats.indexOf(a.format) - formats.indexOf(b.format));
}

export function pickStream(station: RadioStation, preference: StreamPreference = {}): StationStream | undefined {
  return orderStreams(station, preference)[0];
}
