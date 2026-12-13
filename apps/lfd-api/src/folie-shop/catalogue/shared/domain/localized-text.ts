import {
  buildLocalized,
  type Languages,
  type Localized,
} from "../../../../platform/i18n/localized-text.js";

/**
 * Les langues du catalogue de la Folie Shop, en donnée : la mécanique de
 * `platform/i18n` les boucle sans les connaître.
 *
 * Une liste à elle, et non celle du référentiel du café : le bloc n'importe
 * rien de `pim`, pas même un contrat (`plan-catalogue.md`, § 1). Le français
 * fait foi et la boutique y retombe quand une traduction manque (§ 9.4).
 */
export const FOLIE_SHOP_LANGUAGES: Languages<"fr", "fr" | "en" | "it"> = {
  source: "fr",
  all: ["fr", "en", "it"],
};

export type FolieShopLocale = (typeof FOLIE_SHOP_LANGUAGES.all)[number];

/** Un texte traduisible du catalogue : `fr` obligatoire, non vide ; les autres facultatives. */
export type LocalizedText = Localized<"fr", FolieShopLocale>;

/** Ce qu'un appelant propose, avant validation : n'importe quelle langue peut manquer. */
export type LocalizedInput = Partial<Record<FolieShopLocale, string | undefined>>;

/**
 * Construit un texte traduisible et refuse celui qui n'a pas de français
 * (`InvalidLocalizedTextError`, 400) : un nom vide n'en est pas un.
 *
 * @param field le nom du champ, en français, tel que l'écran le montre.
 */
export function localizedText(field: string, values: LocalizedInput): LocalizedText {
  return buildLocalized(FOLIE_SHOP_LANGUAGES, field, values);
}

/** Deux textes disent-ils la même chose, langue par langue ? */
export function sameLocalized(a: LocalizedText, b: LocalizedText): boolean {
  return FOLIE_SHOP_LANGUAGES.all.every((locale) => a[locale] === b[locale]);
}
