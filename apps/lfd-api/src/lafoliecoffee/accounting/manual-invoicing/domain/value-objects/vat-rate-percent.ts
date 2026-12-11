import { InvalidManualInvoicingReferenceError } from "../errors/manual-invoicing-reference-errors.js";

/** Au plus deux décimales : `5.5`, `20`, `2.1`. */
const HUNDREDTHS = 100;
const MAX_RATE_PERCENT = 100;
/** L'écart de virgule flottante toléré : `5.5 * 100` n'est pas exactement `550`. */
const FLOAT_TOLERANCE = 1e-9;

/**
 * **Un taux de TVA en pourcentage**, tel qu'une ligne de facture l'écrit
 * (`20`, `10`, `5.5`) et tel que la colonne `DECIMAL(5,2)` le garde. C'est la
 * clé des comptes de produit d'une activité : deux taux égaux au centième
 * près sont le même taux.
 */
export class VatRatePercent {
  private constructor(readonly value: number) {}

  /** @throws {InvalidManualInvoicingReferenceError} négatif, ≥ 100, ou plus de deux décimales. */
  static of(value: number): VatRatePercent {
    if (!Number.isFinite(value) || value < 0 || value >= MAX_RATE_PERCENT) {
      throw new InvalidManualInvoicingReferenceError(
        "taux de TVA",
        `${String(value)} % n'est pas un taux : saisir un pourcentage entre 0 et 100, par exemple 5,5.`,
      );
    }
    const hundredths = value * HUNDREDTHS;
    if (Math.abs(hundredths - Math.round(hundredths)) > FLOAT_TOLERANCE) {
      throw new InvalidManualInvoicingReferenceError(
        "taux de TVA",
        `${String(value)} % a plus de deux décimales : saisir le taux au centième, par exemple 5,5.`,
      );
    }
    return new VatRatePercent(Math.round(hundredths) / HUNDREDTHS);
  }

  equals(other: VatRatePercent): boolean {
    return this.value === other.value;
  }

  /** La forme écrite en base (`DECIMAL(5,2)`) : `"5.50"`. */
  toColumn(): string {
    return this.value.toFixed(2);
  }
}
