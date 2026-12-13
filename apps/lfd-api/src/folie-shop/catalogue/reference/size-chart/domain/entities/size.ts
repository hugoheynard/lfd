import {
  localizedText,
  sameLocalized,
  type LocalizedInput,
  type LocalizedText,
} from "../../../../shared/domain/localized-text.js";
import type { Measurement } from "../value-objects/measurement.js";
import { SizeCode } from "../value-objects/size-code.js";

/**
 * Une **taille** de la grille, telle que l'agrégat la tient : immuable,
 * remplacée en entier à chaque geste. Elle n'existe pas hors de sa grille —
 * c'est la grille qui refuse un code en double ou un ordre faux.
 *
 * Son `id` est frappé à l'ajout et ne change plus : les déclinaisons (lot C4)
 * le porteront.
 */
export interface Size {
  readonly id: string;
  readonly code: SizeCode;
  /** Le libellé affiché à la place du code (« 3 mois »), ou `null`. */
  readonly label: LocalizedText | null;
  /** Retirée : gardée pour les déclinaisons qui l'utilisent, plus proposée aux nouvelles. */
  readonly retired: boolean;
  readonly measurements: readonly Measurement[];
}

/** Une taille à créer : son identifiant est frappé par l'appelant (`IdGenerator`). */
export interface NewSize {
  readonly id: string;
  readonly code: string;
  readonly label?: LocalizedInput | null | undefined;
}

/** Deux guides identiques, mesure par mesure et dans l'ordre ? */
export function sameMeasurements(a: readonly Measurement[], b: readonly Measurement[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (m, i) =>
        b[i] !== undefined &&
        sameLocalized(m.name, b[i].name) &&
        m.minMm === b[i].minMm &&
        m.maxMm === b[i].maxMm,
    )
  );
}

/** Une taille neuve : ni retirée, ni mesurée. */
export function newSize(input: NewSize): Size {
  return {
    id: input.id,
    code: SizeCode.of(input.code),
    label:
      input.label === undefined || input.label === null || isBlank(input.label)
        ? null
        : localizedText("libellé de la taille", input.label),
    retired: false,
    measurements: [],
  };
}

/** Un libellé sans aucune langue renseignée est un libellé absent, pas un refus. */
function isBlank(label: LocalizedInput): boolean {
  return Object.values(label).every((value) => value === undefined || value.trim() === "");
}
