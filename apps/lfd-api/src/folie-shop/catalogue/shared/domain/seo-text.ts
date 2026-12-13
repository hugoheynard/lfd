import {
  FOLIE_SHOP_LANGUAGES,
  localizedText,
  sameLocalized,
  type LocalizedInput,
  type LocalizedText,
} from "./localized-text.js";
import { InvalidSeoTextError } from "./shared-errors.js";

/** Ce que les moteurs de recherche affichent sans couper (`plan-catalogue.md`, § 5.5). */
export const SEO_TITLE_MAX_LENGTH = 70;
export const SEO_DESCRIPTION_MAX_LENGTH = 160;

/**
 * **Le titre et la description d'une page pour les moteurs de recherche**
 * (§ 5.5, § 5.9). Chacun est facultatif — sans eux, la boutique prend le nom
 * et le début de la description — et traduisible (§ 9.4) ; la borne vaut pour
 * chaque langue.
 */
export class SeoText {
  private constructor(
    readonly title: LocalizedText | null,
    readonly description: LocalizedText | null,
  ) {}

  static readonly EMPTY = new SeoText(null, null);

  /**
   * @throws {InvalidLocalizedTextError} un titre ou une description donnés sans français.
   * @throws {InvalidSeoTextError} une langue trop longue.
   */
  static of(title: LocalizedInput | null, description: LocalizedInput | null): SeoText {
    return new SeoText(
      bounded("titre", title, SEO_TITLE_MAX_LENGTH),
      bounded("description", description, SEO_DESCRIPTION_MAX_LENGTH),
    );
  }

  equals(other: SeoText): boolean {
    return (
      sameOptional(this.title, other.title) && sameOptional(this.description, other.description)
    );
  }
}

function bounded(
  field: string,
  input: LocalizedInput | null,
  maxLength: number,
): LocalizedText | null {
  if (input === null) {
    return null;
  }
  const text = localizedText(`${field} pour les moteurs de recherche`, input);
  for (const locale of FOLIE_SHOP_LANGUAGES.all) {
    const value = text[locale];
    if (value !== undefined && value.length > maxLength) {
      throw new InvalidSeoTextError(field, locale, maxLength, value.length);
    }
  }
  return text;
}

function sameOptional(a: LocalizedText | null, b: LocalizedText | null): boolean {
  return a === null || b === null ? a === b : sameLocalized(a, b);
}
