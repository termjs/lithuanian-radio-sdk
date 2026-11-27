export type StreamFormat = "mp3" | "aac" | "ogg" | "hls";

export interface StationStream {
  url: string;
  format: StreamFormat;
  bitrate?: number;
}

export interface RadioStation {
  id: string;
  name: string;
  description?: string;
  genres: string[];
  city?: string;
  website?: string;
  streams: StationStream[];
  streamUrl: string;
}

export type StationInput = Omit<RadioStation, "streamUrl"> & { streamUrl?: string };

export interface StreamPreference {
  formats?: StreamFormat[];
  secureOnly?: boolean;
}

export interface PlayerOptions {
  volume?: number;
  preload?: boolean;
  formats?: StreamFormat[];
  secureOnly?: boolean;
  audio?: HTMLAudioElement;
  hls?: HlsConstructor;
  proxy?: string | ((url: string) => string);
  catalog?: import("./catalog").RadioCatalog;
}

export interface HlsInstance {
  loadSource(url: string): void;
  attachMedia(media: HTMLMediaElement): void;
  destroy(): void;
}

export interface HlsConstructor {
  new (): HlsInstance;
  isSupported(): boolean;
}

export interface PlayerEvents {
  play: [];
  pause: [];
  stop: [];
  loading: [station: RadioStation];
  playing: [station: RadioStation];
  error: [error: Error];
  volumeChange: [volume: number];
  stationChange: [station: RadioStation];
}

export interface ProbeResult {
  url: string;
  ok: boolean;
  status?: number;
  finalUrl?: string;
  contentType?: string;
  detected?: StreamFormat | "html" | "unknown";
  icyName?: string;
  bitrate?: number;
  cors?: boolean;
  error?: string;
}
