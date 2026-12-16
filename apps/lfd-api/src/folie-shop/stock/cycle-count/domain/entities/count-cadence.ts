import { InvalidCountCadenceError } from "../errors/cycle-count-errors.js";

/** La part d'un article dans les ventes : `A`, les plus vendus ; `C`, le reste. */
export const ITEM_CLASSES = ["A", "B", "C"] as const;
export type ItemClass = (typeof ITEM_CLASSES)[number];

/** Tous les combien de mois se compte un article, par classe. */
export interface CountCadenceSnapshot {
  readonly aMonths: number;
  readonly bMonths: number;
  readonly cMonths: number;
}

const DEFAULT_CADENCE: CountCadenceSnapshot = { aMonths: 1, bMonths: 3, cMonths: 12 };
const MONTHS_MAX = 24;

/**
 * **Les fréquences de l'inventaire tournant** (`plan-stock.md`, § 10.4), une
 * seule fois pour la société : des mois entiers, et un article qui se vend
 * davantage ne se compte jamais moins souvent.
 */
export class CountCadence {
  private constructor(private state: CountCadenceSnapshot) {}

  /** Un mois, trois mois, douze mois, tant que personne ne les règle. */
  static standard(): CountCadence {
    return new CountCadence(DEFAULT_CADENCE);
  }

  static rehydrate(snapshot: CountCadenceSnapshot): CountCadence {
    return new CountCadence(checked(snapshot));
  }

  /** @returns `false` si ce sont déjà les siennes. @throws {InvalidCountCadenceError} */
  change(next: CountCadenceSnapshot): boolean {
    const { aMonths, bMonths, cMonths } = checked(next);
    const { state } = this;
    if (state.aMonths === aMonths && state.bMonths === bMonths && state.cMonths === cMonths) {
      return false;
    }
    this.state = { aMonths, bMonths, cMonths };
    return true;
  }

  monthsFor(itemClass: ItemClass): number {
    return { A: this.state.aMonths, B: this.state.bMonths, C: this.state.cMonths }[itemClass];
  }

  toPersistence(): CountCadenceSnapshot {
    return this.state;
  }
}

function checked(cadence: CountCadenceSnapshot): CountCadenceSnapshot {
  const { aMonths, bMonths, cMonths } = cadence;
  const whole = [aMonths, bMonths, cMonths].every(
    (months) => Number.isInteger(months) && months >= 1 && months <= MONTHS_MAX,
  );
  if (!whole || aMonths > bMonths || bMonths > cMonths) {
    throw new InvalidCountCadenceError(MONTHS_MAX);
  }
  return cadence;
}
