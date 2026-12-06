import { InHouseMonthInvalidError } from "../errors/in-house-pointage-errors.js";

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MONTHS_PER_YEAR = 12;
const KEY_YEAR_DIGITS = 4;
const KEY_MONTH_DIGITS = 2;

/**
 * **Le mois du pointage d'un restaurant** — le mois civil de Paris, celui du
 * récapitulatif des BL (plan `plan-commandes-a-zero-et-offertes.md`, § 2.7) :
 * un restaurant n'a pas de clôture de facturation. Ses bornes sont des jours
 * de Paris, `[fromDay, toDay[`.
 */
export class InHouseMonth {
  private constructor(
    readonly key: string,
    readonly fromDay: string,
    readonly toDay: string,
  ) {}

  /** Depuis `AAAA-MM`. @throws {InHouseMonthInvalidError} toute autre forme. */
  static of(key: string): InHouseMonth {
    const match = MONTH_KEY.exec(key);
    if (match === null) {
      throw new InHouseMonthInvalidError(key);
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const next =
      month === MONTHS_PER_YEAR ? { year: year + 1, month: 1 } : { year, month: month + 1 };
    return new InHouseMonth(key, `${key}-01`, `${keyOf(next.year, next.month)}-01`);
  }

  /** Ce jour de Paris tombe-t-il dans le mois ? */
  contains(day: string): boolean {
    return day >= this.fromDay && day < this.toDay;
  }
}

function keyOf(year: number, month: number): string {
  return `${String(year).padStart(KEY_YEAR_DIGITS, "0")}-${String(month).padStart(KEY_MONTH_DIGITS, "0")}`;
}
