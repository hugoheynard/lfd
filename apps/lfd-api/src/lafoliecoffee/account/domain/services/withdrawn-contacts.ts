import { ACCOUNT_FACTS } from "../events/account-facts.js";

/** Ce qu'un lecteur de contacts notés demande au journal : les notes ET leurs annulations. */
export const NOTED_CONTACT_FACTS: readonly string[] = [
  ACCOUNT_FACTS.companyContacted,
  ACCOUNT_FACTS.companyContactWithdrawn,
];

/** Ce qu'il faut d'une ligne de journal pour savoir si un contact compte encore. */
export interface ContactJournalRow {
  readonly id: string;
  readonly type: string;
  readonly payload: unknown;
}

/**
 * Écarte les contacts annulés et leurs annulations ; les autres faits passent.
 *
 * Une annulation est toujours écrite après la note : une lecture bornée par
 * « depuis tel instant » qui voit la note voit aussi son annulation.
 */
export function withoutWithdrawnContacts<T extends ContactJournalRow>(
  rows: readonly T[],
): readonly T[] {
  const withdrawn = new Set(
    rows
      .filter((row) => row.type === ACCOUNT_FACTS.companyContactWithdrawn)
      .map((row) => withdrawnContactId(row.payload)),
  );
  return rows.filter(
    (row) => row.type !== ACCOUNT_FACTS.companyContactWithdrawn && !withdrawn.has(row.id),
  );
}

function withdrawnContactId(payload: unknown): unknown {
  return typeof payload === "object" && payload !== null && "notedContactId" in payload
    ? payload.notedContactId
    : undefined;
}
