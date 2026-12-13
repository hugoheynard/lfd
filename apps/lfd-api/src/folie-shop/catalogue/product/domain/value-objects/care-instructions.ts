import { InvalidCareInstructionsError } from "../errors/garment-errors.js";

/**
 * Les **familles** de symboles d'entretien, dans l'ordre où une étiquette les
 * aligne (lavage, blanchiment, séchage, repassage, nettoyage professionnel —
 * l'ordre de la norme ISO 3758), avec leur nom français.
 */
export const CARE_FAMILIES = {
  washing: "lavage",
  bleaching: "blanchiment",
  drying: "séchage en tambour",
  ironing: "repassage",
  professional: "nettoyage professionnel",
} as const satisfies Readonly<Record<string, string>>;

export type CareFamily = keyof typeof CARE_FAMILIES;

/**
 * **Les symboles d'entretien** (`plan-catalogue.md`, § 5.5) : une liste
 * fermée, chaque symbole dans sa famille, avec son libellé français. Un
 * symbole de plus est une ligne de plus ici et dans le `CHECK`
 * `product_care_instructions_known` de la base.
 */
export const CARE_SYMBOLS = {
  wash_30: { family: "washing", label: "lavage à 30 °C" },
  wash_40: { family: "washing", label: "lavage à 40 °C" },
  wash_60: { family: "washing", label: "lavage à 60 °C" },
  hand_wash: { family: "washing", label: "lavage à la main" },
  do_not_wash: { family: "washing", label: "ne pas laver" },
  bleach_allowed: { family: "bleaching", label: "blanchiment autorisé" },
  non_chlorine_bleach: { family: "bleaching", label: "blanchiment sans chlore seulement" },
  do_not_bleach: { family: "bleaching", label: "ne pas blanchir" },
  tumble_dry_low: { family: "drying", label: "séchage en tambour, température douce" },
  tumble_dry_normal: { family: "drying", label: "séchage en tambour, température normale" },
  do_not_tumble_dry: { family: "drying", label: "ne pas sécher en tambour" },
  iron_low: { family: "ironing", label: "repassage à température douce (110 °C)" },
  iron_medium: { family: "ironing", label: "repassage à température moyenne (150 °C)" },
  iron_high: { family: "ironing", label: "repassage à température élevée (200 °C)" },
  do_not_iron: { family: "ironing", label: "ne pas repasser" },
  dry_clean: { family: "professional", label: "nettoyage à sec professionnel" },
  do_not_dry_clean: { family: "professional", label: "pas de nettoyage à sec" },
} as const satisfies Readonly<
  Record<string, { readonly family: CareFamily; readonly label: string }>
>;

export type CareSymbol = keyof typeof CARE_SYMBOLS;

/** Les codes, dans l'ordre de la table. */
export const CARE_SYMBOL_CODES = Object.keys(CARE_SYMBOLS) as readonly CareSymbol[];

/** Les familles, dans l'ordre de l'étiquette. */
export const CARE_FAMILY_CODES = Object.keys(CARE_FAMILIES) as readonly CareFamily[];

function isCareSymbol(value: string): value is CareSymbol {
  return Object.hasOwn(CARE_SYMBOLS, value);
}

/**
 * **L'entretien** d'un textile : au plus un symbole par famille — une
 * étiquette qui dit « 30 °C » et « 60 °C » ne dit rien. Rangé dans l'ordre
 * des familles, quel que soit l'ordre saisi : deux saisies qui disent la
 * même chose sont égales. Vide : rien n'est dit.
 */
export class CareInstructions {
  private constructor(readonly symbols: readonly CareSymbol[]) {}

  static readonly NONE = new CareInstructions([]);

  /** @throws {InvalidCareInstructionsError} un code hors liste, deux symboles d'une famille. */
  static of(codes: readonly string[]): CareInstructions {
    const byFamily = new Map<CareFamily, CareSymbol>();
    for (const code of codes) {
      if (!isCareSymbol(code)) {
        throw new InvalidCareInstructionsError("unknown", code);
      }
      const { family } = CARE_SYMBOLS[code];
      const taken = byFamily.get(family);
      if (taken !== undefined) {
        const said =
          taken === code
            ? CARE_SYMBOLS[code].label
            : `${CARE_SYMBOLS[taken].label}, ${CARE_SYMBOLS[code].label}`;
        throw new InvalidCareInstructionsError("same_family", said);
      }
      byFamily.set(family, code);
    }
    const symbols = CARE_FAMILY_CODES.flatMap((family) => {
      const symbol = byFamily.get(family);
      return symbol === undefined ? [] : [symbol];
    });
    return new CareInstructions(symbols);
  }

  /** Les libellés français, dans l'ordre de l'étiquette. */
  get labels(): readonly string[] {
    return this.symbols.map((symbol) => CARE_SYMBOLS[symbol].label);
  }

  equals(other: CareInstructions): boolean {
    return (
      this.symbols.length === other.symbols.length &&
      this.symbols.every((symbol, index) => other.symbols[index] === symbol)
    );
  }
}
