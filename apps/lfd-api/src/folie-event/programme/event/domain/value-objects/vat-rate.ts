import { InvalidVatRateError } from "../errors/pricing-errors.js";

const HUNDREDTHS_PER_PERCENT = 100;
const MAX_HUNDREDTHS = 100 * HUNDREDTHS_PER_PERCENT;
/** Ce qu'un nombre décimal lu en base ou reçu en JSON peut porter d'erreur d'arrondi. */
const ROUNDING_SLACK = 1e-6;

/**
 * **Un taux de TVA**, en pourcentage à deux décimales au plus (`5.5`, `20`) :
 * la forme que lit `invoicing` et que range une colonne `NUMERIC(5,2)`.
 *
 * Il est tenu en **centièmes de point entiers** (`550`) : il ne sert qu'à
 * imprimer et à ventiler, l'argent reste en centimes TTC, et aucun calcul
 * d'argent ne passe par un flottant.
 */
export class VatRate {
  private constructor(private readonly hundredths: number) {}

  /**
   * @param of ce que le refus nomme : « Événement », « Tarif « Plein » ».
   * @throws {InvalidVatRateError} hors de 0 à 100, ou plus de deux décimales.
   */
  static of(percent: number, of: string): VatRate {
    const scaled = percent * HUNDREDTHS_PER_PERCENT;
    const hundredths = Math.round(scaled);
    if (
      !Number.isFinite(percent) ||
      Math.abs(scaled - hundredths) > ROUNDING_SLACK ||
      hundredths < 0 ||
      hundredths > MAX_HUNDREDTHS
    ) {
      throw new InvalidVatRateError(of);
    }
    return new VatRate(hundredths);
  }

  /** `null` reste `null` : un taux facultatif. */
  static optional(percent: number | null, of: string): VatRate | null {
    return percent === null ? null : VatRate.of(percent, of);
  }

  /** Le pourcentage, tel que l'écrit la colonne et que le lit `invoicing` : `5.5`. */
  get percent(): number {
    return this.hundredths / HUNDREDTHS_PER_PERCENT;
  }

  /** En centièmes de point, pour un calcul en entiers : `550`. */
  get inHundredths(): number {
    return this.hundredths;
  }

  equals(other: VatRate | null): boolean {
    return other !== null && other.hundredths === this.hundredths;
  }

  /** « 5,5 % ». */
  toString(): string {
    return `${String(this.percent).replace(".", ",")} %`;
  }
}

/** Deux taux facultatifs disent-ils la même chose ? */
export function sameVatRate(a: VatRate | null, b: VatRate | null): boolean {
  return a === null ? b === null : a.equals(b);
}
