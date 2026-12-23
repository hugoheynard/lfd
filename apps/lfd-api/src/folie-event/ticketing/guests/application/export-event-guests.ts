import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, EventTicketTypes } from "../../../programme/channels/index.js";
import { GuestsEventNotFoundError } from "../domain/guest-errors.js";
import { guestsCsv } from "../domain/guests-csv.js";
import { GuestListReader, type Guest } from "../domain/ports/guest-list.reader.js";

/** Une lecture à la fois : les billets d'une tranche se cherchent par identifiants. */
export const EXPORT_SLICE = 1000;

export class ExportEventGuestsQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/** Le fichier rendu, recalculé à chaque lecture : rien ne s'écrit. */
export interface GuestsExportFile {
  readonly fileName: string;
  readonly csv: string;
}

/**
 * **Tous les inscrits d'un événement, en un fichier** : ce que la liste montre
 * page par page, sous le même mur. Une inscription qui arrive pendant la lecture
 * décale les tranches : une ligne déjà lue ne se compte pas deux fois.
 */
@QueryHandler(ExportEventGuestsQuery)
export class ExportEventGuestsHandler implements IQueryHandler<
  ExportEventGuestsQuery,
  GuestsExportFile
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly events: EventTicketTypes,
    private readonly guests: GuestListReader,
  ) {}

  /** @throws {GuestsEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({ eventId, staffUserId }: ExportEventGuestsQuery): Promise<GuestsExportFile> {
    const wall = await this.walls.of(staffUserId);
    const event = await this.events.of(eventId, wall.legalEntityIds);
    if (event === null) {
      throw new GuestsEventNotFoundError();
    }
    return {
      fileName: `inscrits-${event.number}.csv`,
      csv: guestsCsv(await this.all(event.eventId, event.legalEntityId)),
    };
  }

  private async all(eventId: string, legalEntityId: string): Promise<readonly Guest[]> {
    const found = new Map<string, Guest>();
    for (let offset = 0; ; offset += EXPORT_SLICE) {
      const { guests } = await this.guests.page({
        eventId,
        legalEntityId,
        text: null,
        offset,
        limit: EXPORT_SLICE,
      });
      for (const guest of guests) {
        found.set(`${guest.kind}:${guest.id}`, guest);
      }
      if (guests.length < EXPORT_SLICE) {
        return [...found.values()];
      }
    }
  }
}
