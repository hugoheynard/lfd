import { Prisma } from "../../../../platform/database/client/client.js";
import { CorruptedRecordError, isJsonRecord } from "../../../../platform/database/json-columns.js";
import { localizedColumn, readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { TICKET_LANGUAGES } from "../../tickets/domain/ticket.js";
import type { AcceptedTerms } from "../domain/accepted-terms.js";

interface TermsRow {
  readonly termsVersionId: string | null;
  readonly termsAcceptedAt: Date | null;
  readonly termsEntry: unknown;
}

/** Les trois colonnes d'une acceptation, sur la sélection et sur la commande : pleines ou nulles ensemble. */
export function termsColumns(terms: AcceptedTerms | null) {
  if (terms === null) {
    return { termsVersionId: null, termsAcceptedAt: null, termsEntry: Prisma.DbNull };
  }
  const { minimumAge, entryConditions } = terms.entry;
  return {
    termsVersionId: terms.versionId,
    termsAcceptedAt: terms.acceptedAt,
    termsEntry: {
      minimumAge,
      entryConditions:
        entryConditions === null ? null : localizedColumn(TICKET_LANGUAGES, entryConditions),
    },
  };
}

export function readTerms(row: TermsRow, table: "selection" | "purchase"): AcceptedTerms | null {
  const { termsVersionId: versionId, termsAcceptedAt: acceptedAt, termsEntry: entry } = row;
  if (versionId === null || acceptedAt === null) {
    return null;
  }
  const column = `folie_event.${table}.terms_entry`;
  if (!isJsonRecord(entry)) {
    throw new CorruptedRecordError(column);
  }
  const { minimumAge = null, entryConditions = null } = entry;
  if (minimumAge !== null && typeof minimumAge !== "number") {
    throw new CorruptedRecordError(column);
  }
  return {
    versionId,
    acceptedAt,
    entry: {
      minimumAge,
      entryConditions:
        entryConditions === null
          ? null
          : readLocalizedColumn(TICKET_LANGUAGES, entryConditions, column),
    },
  };
}
