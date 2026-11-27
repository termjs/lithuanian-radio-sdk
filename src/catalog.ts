import { LITHUANIAN_RADIO_STATIONS, defineStation } from "./stations";
import type { RadioStation, StationInput } from "./types";

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

function compact(value: string): string {
  return normalize(value).replace(/[^a-z0-9]/g, "");
}

export type StationRef = RadioStation | string;

export class RadioCatalog {
  private stations: Map<string, RadioStation>;

  constructor(stations: readonly RadioStation[] = LITHUANIAN_RADIO_STATIONS) {
    this.stations = new Map(stations.map((s) => [s.id, s]));
  }

  getStations(): RadioStation[] {
    return [...this.stations.values()];
  }

  getStation(id: string): RadioStation | undefined {
    return this.stations.get(id);
  }

  requireStation(id: string): RadioStation {
    const station = this.stations.get(id);
    if (!station) throw new Error(`Unknown station "${id}"`);
    return station;
  }

  findStation(query: string): RadioStation | undefined {
    const byId = this.stations.get(query);
    if (byId) return byId;
    const q = compact(query);
    if (!q) return undefined;
    const all = this.getStations();
    const keys = (s: RadioStation) => [compact(s.id), compact(s.name)];
    return (
      all.find((s) => keys(s).includes(q)) ??
      all.find((s) => keys(s).some((k) => k.startsWith(q))) ??
      all.find((s) => keys(s).some((k) => k.includes(q)))
    );
  }

  resolve(ref: StationRef): RadioStation {
    if (typeof ref !== "string") return ref;
    const station = this.findStation(ref);
    if (!station) throw new Error(`Unknown station "${ref}"`);
    return station;
  }

  searchStations(query: string): RadioStation[] {
    const q = normalize(query);
    if (!q) return this.getStations();
    return this.getStations().filter((s) =>
      [s.id, s.name, s.description ?? "", s.city ?? "", ...s.genres].some((field) => normalize(field).includes(q)),
    );
  }

  getByGenre(genre: string): RadioStation[] {
    const g = normalize(genre);
    return this.getStations().filter((s) => s.genres.some((x) => normalize(x) === g));
  }

  getGenres(): string[] {
    return [...new Set(this.getStations().flatMap((s) => s.genres))].sort();
  }

  addStation(input: StationInput): RadioStation {
    if (this.stations.has(input.id)) {
      throw new Error(`Station with id "${input.id}" already exists`);
    }
    const station = defineStation(input);
    this.stations.set(station.id, station);
    return station;
  }

  removeStation(id: string): boolean {
    return this.stations.delete(id);
  }
}

export { RadioCatalog as LithuanianRadio };

let defaultCatalog: RadioCatalog | undefined;

export function resolveStation(ref: StationRef, catalog?: RadioCatalog): RadioStation {
  return (catalog ?? (defaultCatalog ??= new RadioCatalog())).resolve(ref);
}
