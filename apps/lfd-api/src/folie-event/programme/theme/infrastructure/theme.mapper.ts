import {
  Prisma,
  type FolieEventTheme as ThemeRow,
} from "../../../../platform/database/client/client.js";
import { localizedColumn, readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";
import type { ThemeSnapshot } from "../domain/entities/theme.js";

export function toSnapshot(row: ThemeRow): ThemeSnapshot {
  return {
    id: row.id,
    legalEntityId: row.legalEntityId,
    name: row.name,
    posterUrl: row.posterUrl,
    posterColor: row.posterColor,
    text:
      row.text === null
        ? null
        : readLocalizedColumn(FOLIE_EVENT_LANGUAGES, row.text, "folie_event.theme.text"),
    status: row.status,
    version: row.version,
  };
}

/** Les colonnes qu'un geste réécrit ; l'identité et la société ne changent jamais. */
export function toColumns({ text, ...columns }: Omit<ThemeSnapshot, "id" | "legalEntityId">) {
  return {
    ...columns,
    text: text === null ? Prisma.DbNull : localizedColumn(FOLIE_EVENT_LANGUAGES, text),
  };
}
