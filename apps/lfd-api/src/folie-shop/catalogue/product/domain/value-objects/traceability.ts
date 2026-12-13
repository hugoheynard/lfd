import { InvalidCountryCodeError, InvalidRecycledShareError } from "../errors/garment-errors.js";
import { ISO_COUNTRIES } from "./iso-countries.js";

/**
 * **Un pays** par son code ISO 3166-1 alpha-2 (`plan-catalogue.md`, § 5.5),
 * tiré de la liste fermée de la norme ({@link ISO_COUNTRIES}) : une forme
 * juste (`XX`) ne suffit pas, le code doit être attribué. La saisie est
 * remise en majuscules.
 */
export class CountryCode {
  private constructor(readonly value: string) {}

  /**
   * @param field le champ, en français, pour le refus.
   * @throws {InvalidCountryCodeError}
   */
  static of(field: string, value: string): CountryCode {
    const code = value.trim().toUpperCase();
    if (!Object.hasOwn(ISO_COUNTRIES, code)) {
      throw new InvalidCountryCodeError(field, value);
    }
    return new CountryCode(code);
  }

  /** Le nom français court du pays. */
  get name(): string {
    return ISO_COUNTRIES[this.value] ?? this.value;
  }

  equals(other: CountryCode): boolean {
    return this.value === other.value;
  }
}

/** Ce qu'un appelant propose : chaque champ facultatif. */
export interface TraceabilityInput {
  readonly weavingCountry: string | null;
  readonly dyeingCountry: string | null;
  readonly makingCountry: string | null;
  readonly recycledPercent: number | null;
}

const MAX_SHARE = 100;

/**
 * **La traçabilité** d'un textile (`plan-catalogue.md`, § 5.5, § 9.5) : le
 * pays de tissage ou de tricotage, celui de teinture ou d'impression, celui
 * de confection, et la part de matière recyclée en pourcentage entier de 0 à
 * 100. Chaque champ est facultatif : l'information environnementale n'est
 * exigée qu'au-delà de seuils non vérifiés (§ 9.5), et l'exiger par le
 * gabarit sera un réglage de la publication.
 *
 * Tous les champs vides ne font pas une traçabilité : `of` rend alors `null`.
 */
export class Traceability {
  private constructor(
    readonly weavingCountry: CountryCode | null,
    readonly dyeingCountry: CountryCode | null,
    readonly makingCountry: CountryCode | null,
    readonly recycledPercent: number | null,
  ) {}

  /** @throws {InvalidCountryCodeError | InvalidRecycledShareError} */
  static of(input: TraceabilityInput): Traceability | null {
    const share = input.recycledPercent;
    if (share !== null && (!Number.isInteger(share) || share < 0 || share > MAX_SHARE)) {
      throw new InvalidRecycledShareError(share);
    }
    const trace = new Traceability(
      countryOf("pays de tissage ou de tricotage", input.weavingCountry),
      countryOf("pays de teinture ou d'impression", input.dyeingCountry),
      countryOf("pays de confection", input.makingCountry),
      share,
    );
    const empty =
      trace.weavingCountry === null &&
      trace.dyeingCountry === null &&
      trace.makingCountry === null &&
      share === null;
    return empty ? null : trace;
  }

  equals(other: Traceability): boolean {
    return (
      sameCountry(this.weavingCountry, other.weavingCountry) &&
      sameCountry(this.dyeingCountry, other.dyeingCountry) &&
      sameCountry(this.makingCountry, other.makingCountry) &&
      this.recycledPercent === other.recycledPercent
    );
  }
}

/** Un champ laissé blanc est absent. */
function countryOf(field: string, value: string | null): CountryCode | null {
  return value === null || value.trim().length === 0 ? null : CountryCode.of(field, value);
}

function sameCountry(a: CountryCode | null, b: CountryCode | null): boolean {
  return a === null || b === null ? a === b : a.equals(b);
}
