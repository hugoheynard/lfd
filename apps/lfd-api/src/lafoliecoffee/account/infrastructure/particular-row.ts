import type { ParticularRecord } from "../domain/ports/particular-finder.js";

/** La ligne d'un particulier, telle que la recherche et la lecture par lot la rendent. */
export interface ParticularRow {
  readonly id: string;
  readonly first_name: string;
  readonly last_name: string;
  readonly email: string;
  readonly phone: string;
  readonly connectable: boolean;
}

export function particularRecordOf(row: ParticularRow): ParticularRecord {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    // `users.email` dit l'absence par la chaîne vide.
    email: row.email === "" ? null : row.email,
    phone: row.phone,
    connectable: row.connectable,
  };
}
