import {
  buildLocalized,
  type Languages,
  type Localized,
} from "../../../../platform/i18n/localized-text.js";

/**
 * Les langues des textes publics de Folie Event, en donnée. Une liste à elle :
 * le bloc n'importe rien des autres applications. Le français fait foi.
 */
export const FOLIE_EVENT_LANGUAGES: Languages<"fr", "fr" | "en"> = {
  source: "fr",
  all: ["fr", "en"],
};

export type FolieEventLocale = (typeof FOLIE_EVENT_LANGUAGES.all)[number];
export type LocalizedText = Localized<"fr", FolieEventLocale>;
export type LocalizedInput = Partial<Record<FolieEventLocale, string | undefined>>;

/** Un texte facultatif : vide dans toutes les langues, il est absent. */
export function optionalText(field: string, values: LocalizedInput | null): LocalizedText | null {
  const filled = FOLIE_EVENT_LANGUAGES.all.some((locale) => (values?.[locale] ?? "").trim() !== "");
  return values === null || !filled ? null : buildLocalized(FOLIE_EVENT_LANGUAGES, field, values);
}

export function sameText(a: LocalizedText | null, b: LocalizedText | null): boolean {
  return FOLIE_EVENT_LANGUAGES.all.every((locale) => a?.[locale] === b?.[locale]);
}
