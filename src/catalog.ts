import { LITHUANIAN_RADIO_STATIONS, defineStation } from "./stations";
import type { RadioStation, StationInput } from "./types";

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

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
