import { EURO, microsOf, rateText } from "../../../../../stock/channels/index.js";
import { CurrencyCode } from "../../../../shared/domain/currency-code.js";
import type { Season } from "../../../season/domain/entities/season.js";
import { InvalidBudgetError, PlanRateOnEuroError } from "../errors/budget-errors.js";

const CENTS_PER_EURO = 100;
/** Cent millions d'euros : la somme de toutes les catégories reste un entier sûr. */
const BUDGET_MAX_EUROS = 100_000_000;

/** Le budget d'une saison à plat. */
export interface OpenToBuySnapshot {
  readonly seasonId: string;
  /** En centimes d'euro de coût, par catégorie. */
  readonly budgets: ReadonlyMap<string, number>;
  /** Combien d'unités de la devise valent un euro, en millionièmes, par devise. */
  readonly rates: ReadonlyMap<string, bigint>;
}

/**
 * **Le budget d'achat d'une saison** (`plan-stock.md`, § 10.3 bis) : un montant
 * par catégorie, et le taux de plan de chaque devise, le même pour toutes ses
 * commandes. Il ne refuse aucune commande : il dit ce qui dépasse. Une
 * catégorie sans budget n'en a pas zéro, elle n'en a pas.
 */
export class OpenToBuy {
  private constructor(
    readonly seasonId: string,
    private readonly budgets: Map<string, number>,
    private readonly rates: Map<string, bigint>,
  ) {}

  static rehydrate({ seasonId, budgets, rates }: OpenToBuySnapshot): OpenToBuy {
    return new OpenToBuy(seasonId, new Map(budgets), new Map(rates));
  }

  /**
   * @param cents `null` retire le budget.
   * @returns `false` si rien ne change.
   * @throws {SeasonArchivedError | InvalidBudgetError}
   */
  setBudget(season: Season, categoryId: string, cents: number | null): boolean {
    season.assertActive();
    if (cents === null) {
      return this.budgets.delete(categoryId);
    }
    if (!Number.isInteger(cents) || cents < 0 || cents > BUDGET_MAX_EUROS * CENTS_PER_EURO) {
      throw new InvalidBudgetError(BUDGET_MAX_EUROS);
    }
    if (this.budgets.get(categoryId) === cents) {
      return false;
    }
    this.budgets.set(categoryId, cents);
    return true;
  }

  /**
   * @param perEuro le taux comme la banque l'affiche (1,0832) ; `null` le retire.
   * @returns `false` si rien ne change.
   * @throws {SeasonArchivedError | UnknownCurrencyError | PlanRateOnEuroError | InvalidExchangeRateError}
   */
  setRate(season: Season, currencyCode: string, perEuro: string | null): boolean {
    season.assertActive();
    const { code } = CurrencyCode.of(currencyCode);
    if (code === EURO) {
      throw new PlanRateOnEuroError();
    }
    if (perEuro === null) {
      return this.rates.delete(code);
    }
    const micros = microsOf(perEuro);
    if (this.rates.get(code) === micros) {
      return false;
    }
    this.rates.set(code, micros);
    return true;
  }

  /** Les taux tels qu'on les a saisis, par devise. */
  get rateTexts(): readonly { readonly currencyCode: string; readonly perEuro: string }[] {
    return [...this.rates]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([currencyCode, micros]) => ({ currencyCode, perEuro: rateText(micros) }));
  }

  toPersistence(): OpenToBuySnapshot {
    return { seasonId: this.seasonId, budgets: this.budgets, rates: this.rates };
  }
}
