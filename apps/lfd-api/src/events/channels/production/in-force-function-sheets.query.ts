import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { EventApplication } from "../../event/domain/value-objects/event-applications.js";
import { EventDate } from "../../event/domain/value-objects/event-date.js";

/** L'application que le fournil sert : seuls ses événements entrent au dossier. */
const PRODUCTION_APPLICATION: EventApplication = "lafoliecoffee";

/** Une fiche en vigueur pour ce jour, avec ce qu'il faut pour la lire. */
export interface InForceSheetRow {
  readonly eventId: string;
  readonly eventName: string;
  readonly sheetId: string;
  readonly fileName: string;
  readonly storageKey: string;
}

/**
 * Les fiches **en vigueur** pour ce jour des événements non archivés qui
 * concernent la Folie Coffee. Une fiche sans jour en base est du premier jour de
 * son événement : événements par création, fiches par rang.
 * Une seule requête, partagée par les deux lectures du canal.
 */
export async function inForceSheetsOn(
  prisma: PrismaService,
  serviceDay: string,
): Promise<readonly InForceSheetRow[]> {
  const day = EventDate.fromString(serviceDay).toUtcDate();
  const ofThatDay = [{ serviceDay: day }, { serviceDay: null, event: { eventDate: day } }];
  const events = await prisma.event.findMany({
    where: {
      functionSheets: { some: { archivedAt: null, OR: ofThatDay } },
      archivedAt: null,
      applications: { has: PRODUCTION_APPLICATION },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      functionSheets: {
        where: { archivedAt: null, OR: ofThatDay },
        orderBy: { position: "asc" },
        select: { id: true, fileName: true, storageKey: true },
      },
    },
  });
  return events.flatMap((event) =>
    event.functionSheets.map((sheet) => ({
      eventId: event.id,
      eventName: event.name,
      sheetId: sheet.id,
      fileName: sheet.fileName,
      storageKey: sheet.storageKey,
    })),
  );
}
