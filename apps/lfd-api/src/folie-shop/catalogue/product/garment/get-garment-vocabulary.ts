import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  CARE_FAMILIES,
  CARE_FAMILY_CODES,
  CARE_SYMBOL_CODES,
  CARE_SYMBOLS,
  type CareFamily,
  type CareSymbol,
} from "../domain/value-objects/care-instructions.js";
import { FIBRE_CODES, FIBRES, type Fibre } from "../domain/value-objects/composition.js";
import { FIT_CODES, FITS, MODEL_HEIGHT_CM, type Fit } from "../domain/value-objects/fit.js";
import { ISO_COUNTRIES } from "../domain/value-objects/iso-countries.js";

/** Un code et son libellé français. */
export interface VocabularyEntry<C extends string = string> {
  readonly code: C;
  readonly label: string;
}

/**
 * **Les listes fermées de la fiche textile**, nommées en français : ce que
 * l'écran propose, tiré du domaine qui les tient — l'écran n'invente aucune
 * fibre, aucun symbole, aucun pays.
 */
export interface GarmentVocabulary {
  /** Dans l'ordre de l'écran. */
  readonly fibres: readonly VocabularyEntry<Fibre>[];
  /** Les familles dans l'ordre de l'étiquette ; au plus un symbole par famille. */
  readonly careFamilies: readonly VocabularyEntry<CareFamily>[];
  readonly careSymbols: readonly (VocabularyEntry<CareSymbol> & { readonly family: CareFamily })[];
  readonly fits: readonly VocabularyEntry<Fit>[];
  /** Par nom français. */
  readonly countries: readonly VocabularyEntry[];
  /** Les bornes de la hauteur du mannequin, en centimètres. */
  readonly modelHeightCm: { readonly min: number; readonly max: number };
}

export class GetGarmentVocabularyQuery {}

/** Les listes du domaine, sans lecture de base : elles ne changent qu'avec le code. */
@QueryHandler(GetGarmentVocabularyQuery)
export class GetGarmentVocabularyHandler implements IQueryHandler<
  GetGarmentVocabularyQuery,
  GarmentVocabulary
> {
  execute(): Promise<GarmentVocabulary> {
    return Promise.resolve(GARMENT_VOCABULARY);
  }
}

/** Les listes fermées, bâties une fois : aussi servies dans les vocabulaires de l'écran (§ 8.0). */
export const GARMENT_VOCABULARY: GarmentVocabulary = {
  fibres: FIBRE_CODES.map((code) => ({ code, label: FIBRES[code] })),
  careFamilies: CARE_FAMILY_CODES.map((code) => ({ code, label: CARE_FAMILIES[code] })),
  careSymbols: CARE_SYMBOL_CODES.map((code) => ({
    code,
    label: CARE_SYMBOLS[code].label,
    family: CARE_SYMBOLS[code].family,
  })),
  fits: FIT_CODES.map((code) => ({ code, label: FITS[code] })),
  countries: Object.entries(ISO_COUNTRIES)
    .map(([code, label]) => ({ code, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "fr")),
  modelHeightCm: { min: MODEL_HEIGHT_CM.min, max: MODEL_HEIGHT_CM.max },
};
