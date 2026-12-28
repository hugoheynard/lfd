import { Prisma } from "../../../../platform/database/client/client.js";
import { localizedColumn, readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";
import type { EntryRules } from "../domain/value-objects/entry-rules.js";

/** Les conditions d'entrée, sur l'événement et sur l'événement récurrent : les mêmes colonnes. */
export function entryColumns({ minimumAge, entryConditions }: EntryRules) {
  return {
    minimumAge,
    entryConditions:
      entryConditions === null
        ? Prisma.DbNull
        : localizedColumn(FOLIE_EVENT_LANGUAGES, entryConditions),
  };
}

export function readEntryRules(
  row: { readonly minimumAge: number | null; readonly entryConditions: unknown },
  table: "event" | "recurring_event",
): EntryRules {
  return {
    minimumAge: row.minimumAge,
    entryConditions:
      row.entryConditions === null
        ? null
        : readLocalizedColumn(
            FOLIE_EVENT_LANGUAGES,
            row.entryConditions,
            `folie_event.${table}.entry_conditions`,
          ),
  };
}
