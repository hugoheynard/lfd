import {
  COMMERCIAL_ZONE_WINDOWS,
  type ZoneWindowsOfDay,
  ZoneWindowsReader,
} from "../../../domain/ports/zone-windows.reader.js";

/**
 * Les fenêtres de zone, en mémoire : la même réponse pour toute zone, et la
 * trace des questions posées (`zoneId@jour`). Par défaut, une zone commerciale
 * — celle de toute zone existante, qui laisse les fenêtres à l'adresse.
 */
export class FixedZoneWindows extends ZoneWindowsReader {
  readonly asked: string[] = [];

  constructor(private readonly answer: ZoneWindowsOfDay = COMMERCIAL_ZONE_WINDOWS) {
    super();
  }

  forZone(zoneId: string, day: string | null): Promise<ZoneWindowsOfDay> {
    this.asked.push(`${zoneId}@${day ?? "-"}`);
    return Promise.resolve(this.answer);
  }
}
