import type { FolieEventVenue as VenueRow } from "../../../../platform/database/client/client.js";
import type { VenueSnapshot } from "../domain/entities/venue.js";

export function toSnapshot(row: VenueRow): VenueSnapshot {
  const { line1, line2, postalCode, city, countryCode } = row;
  return {
    id: row.id,
    legalEntityId: row.legalEntityId,
    name: row.name,
    address: { line1, line2, postalCode, city, countryCode },
    maxAttendance: row.maxAttendance,
    status: row.status,
    version: row.version,
  };
}

/** Les colonnes qu'un geste réécrit ; l'identité et la société ne changent jamais. */
export function toColumns(venue: Omit<VenueSnapshot, "id" | "legalEntityId">) {
  const { address, ...columns } = venue;
  return { ...columns, ...address };
}
