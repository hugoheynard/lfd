import type { FolieEventVenueView } from "@lfd/backoffice-contracts";

import type { VenueSnapshot } from "../domain/entities/venue.js";
import type { VenueAttendance } from "../domain/venue-attendance.js";

export function venueView(
  venue: VenueSnapshot,
  attendance: VenueAttendance | undefined,
): FolieEventVenueView {
  return {
    ...venue,
    maxAttendance: attendance?.max ?? venue.maxAttendance,
    enteredMaxAttendance: venue.maxAttendance,
    spaceCount: attendance?.spaceCount ?? 0,
    spacesWithoutLimit: attendance?.spacesWithoutLimit ?? 0,
  };
}
