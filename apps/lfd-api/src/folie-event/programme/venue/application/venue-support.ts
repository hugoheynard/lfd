import type { ProgrammeDesk, ProgrammeFact } from "../../shared/application/programme-desk.js";
import type { Venue } from "../domain/entities/venue.js";
import { VenueNotFoundError } from "../domain/errors/venue-errors.js";
import type { VenueRepository } from "../domain/ports/venue.repository.js";
import { VENUE_SUBJECT } from "../domain/venue-facts.js";

/** Le fait d'un geste sur un lieu. */
export function venueFact(
  venue: Venue,
  type: ProgrammeFact["type"],
  details?: Readonly<Record<string, unknown>>,
): ProgrammeFact {
  return {
    type,
    subjectType: VENUE_SUBJECT,
    subjectId: venue.id,
    subjectLabel: venue.name,
    legalEntityId: venue.legalEntityId,
    ...(details === undefined ? {} : { details }),
  };
}

/** Charge, mute par `work`, enregistre et journalise ; un geste sans effet n'écrit rien. */
export async function changeVenue(
  ports: { readonly desk: ProgrammeDesk; readonly venues: VenueRepository },
  target: { readonly id: string; readonly staffUserId: string },
  work: (venue: Venue) => ProgrammeFact | null,
): Promise<void> {
  const scope = await ports.desk.scopeOf(target.staffUserId);
  await ports.desk.write(async () => {
    const venue = await ports.venues.load(target.id, scope);
    if (venue === null) {
      throw new VenueNotFoundError();
    }
    const fact = work(venue);
    if (fact !== null) {
      await ports.venues.save(venue, scope);
    }
    return fact;
  });
}
