import {
  InvalidFitError,
  InvalidModelHeightError,
  ModelSizeNotUsableError,
} from "../errors/garment-errors.js";
import type { SizeChartFacts } from "../ports/product-axis-sources.js";

/**
 * **Les coupes** (`plan-catalogue.md`, § 5.5), par code, avec leur libellé
 * français : une liste fermée que la boutique filtre (§ 6.3). L'ordre est
 * celui de l'écran, de la plus près du corps à la plus large.
 */
export const FITS = {
  fitted: "ajustée",
  regular: "droite",
  relaxed: "ample",
  oversized: "oversize",
} as const satisfies Readonly<Record<string, string>>;

export type Fit = keyof typeof FITS;

export const FIT_CODES = Object.keys(FITS) as readonly Fit[];

/** @throws {InvalidFitError} un code hors de la liste. */
export function fitOf(value: string): Fit {
  if (!isFit(value)) {
    throw new InvalidFitError(value);
  }
  return value;
}

function isFit(value: string): value is Fit {
  return Object.hasOwn(FITS, value);
}

/** La hauteur d'un mannequin, en centimètres entiers : ce qu'une agence annonce. */
export const MODEL_HEIGHT_CM = { min: 100, max: 230 } as const;

/**
 * **Ce que porte le mannequin** sur les photos (`plan-catalogue.md`, § 5.5) :
 * une taille de la grille du produit, et sa hauteur. C'est ce qui permet au
 * client de juger la coupe (« il mesure 1,85 m et porte un M »).
 */
export class ModelWearing {
  private constructor(
    readonly sizeId: string,
    readonly heightCm: number,
  ) {}

  /**
   * La taille doit être une taille de la grille du produit, encore proposée :
   * un mannequin qui porte une taille qu'on ne vend plus ne renseigne
   * personne.
   *
   * @param chart la grille du produit, lue par le geste ; `null` : il n'en a pas.
   * @throws {ModelSizeNotUsableError | InvalidModelHeightError}
   */
  static of(sizeId: string, heightCm: number, chart: SizeChartFacts | null): ModelWearing {
    if (chart === null) {
      throw new ModelSizeNotUsableError("no_chart", sizeId);
    }
    const size = chart.sizes.find((candidate) => candidate.id === sizeId);
    if (size === undefined) {
      throw new ModelSizeNotUsableError("outside_chart", sizeId);
    }
    if (size.retired) {
      throw new ModelSizeNotUsableError("retired", size.code);
    }
    return new ModelWearing(sizeId, heightOf(heightCm));
  }

  /** Relu tel que rangé : la taille a été jugée au geste, une grille retouchée depuis ne l'efface pas. */
  static rehydrate(sizeId: string, heightCm: number): ModelWearing {
    return new ModelWearing(sizeId, heightOf(heightCm));
  }

  equals(other: ModelWearing): boolean {
    return this.sizeId === other.sizeId && this.heightCm === other.heightCm;
  }
}

function heightOf(value: number): number {
  if (!Number.isInteger(value) || value < MODEL_HEIGHT_CM.min || value > MODEL_HEIGHT_CM.max) {
    throw new InvalidModelHeightError(value, MODEL_HEIGHT_CM.min, MODEL_HEIGHT_CM.max);
  }
  return value;
}
