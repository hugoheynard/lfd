import { LOCALES, SOURCE_LOCALE, type Locale, type LocalizedText } from "@lfd/pim-contracts";

import {
  localizedColumn as localizedColumnOf,
  readLocalizedColumn as readLocalizedColumnOf,
  type Languages,
} from "../../platform/i18n/localized-text.js";

/** Les langues de la liste, passées en donnée à la mécanique de `platform/`. */
const ALLERGEN_LANGUAGES: Languages<typeof SOURCE_LOCALE, Locale> = {
  source: SOURCE_LOCALE,
  all: LOCALES,
};

/** @throws {CorruptedRecordError} la colonne n'a pas de texte dans la langue source. */
export function readLocalizedColumn(value: unknown, field: string): LocalizedText {
  return readLocalizedColumnOf(ALLERGEN_LANGUAGES, value, field);
}

export function localizedColumn(text: LocalizedText): Record<string, string> {
  return localizedColumnOf(ALLERGEN_LANGUAGES, text);
}
