import { InvalidManualAmountError } from "../errors/manual-invoice-errors.js";

/** 100 % en points de base. */
export const FULL_PERCENT_BASIS_POINTS = 10_000;

/** Les points de base d'un point de pourcentage. */
const BASIS_POINTS_PER_PERCENT = 100;

/** Une remise en pourcentage, en points de base entiers (500 = 5 %). */
export interface ManualPercent {
  readonly kind: "percent";
  readonly basisPoints: number;
}

/**
 * Une remise en montant, en unités entières **de l'endroit où elle
 * s'applique** : millicentimes par unité sur une ligne (le rabais unitaire
 * BT-147 se compte dans l'unité du prix), centimes sur un groupe ou sur la
 * facture.
 */
export interface ManualFixed {
  readonly kind: "amount";
  readonly value: number;
}

/**
 * **Une remise saisie à la main** (`plan-facture-libre.md`, § 2.9), en
 * pourcentage ou en montant. Elle refuse zéro et le négatif : une remise
 * nulle est une remise absente, et une remise négative serait un frais
 * déguisé. Ce qu'elle ne sait pas juger — qu'elle dépasse ce qu'elle remise —
 * l'assemblage le refuse, en nommant la ligne, le groupe ou le taux.
 */
export class ManualAmount {
  private constructor(readonly value: ManualPercent | ManualFixed) {}

  /** @throws {InvalidManualAmountError} points de base non entiers ou ≤ 0. */
  static percent(basisPoints: number): ManualAmount {
    assertPositiveInteger(basisPoints, "un pourcentage");
    return new ManualAmount({ kind: "percent", basisPoints });
  }

  /** @throws {InvalidManualAmountError} montant non entier ou ≤ 0. */
  static amount(value: number): ManualAmount {
    assertPositiveInteger(value, "un montant");
    return new ManualAmount({ kind: "amount", value });
  }

  /** « 5 % », « 12,5 % » : ce qu'un motif imprime d'un pourcentage. */
  static percentLabel(basisPoints: number): string {
    const figure = (basisPoints / BASIS_POINTS_PER_PERCENT).toString().replace(".", ",");
    return `${figure} %`;
  }
}

function assertPositiveInteger(value: number, what: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new InvalidManualAmountError(`${what} vaut ${String(value)}`);
  }
}
