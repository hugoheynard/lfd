import { UnknownCurrencyError } from "../../../../../shared/domain/purchasing-shared-errors.js";
import { declaredSeason } from "../../../../season/domain/entities/__tests__/season-fixtures.js";
import { SeasonArchivedError } from "../../../../season/domain/errors/season-errors.js";
import { InvalidBudgetError, PlanRateOnEuroError } from "../../errors/budget-errors.js";
import { OpenToBuy } from "../open-to-buy.js";

const empty = () => OpenToBuy.rehydrate({ seasonId: "se-1", budgets: new Map(), rates: new Map() });
const season = declaredSeason();

describe("Le budget d'achat d'une saison", () => {
  it("se pose, se corrige et se retire ; redire la même chose ne change rien", () => {
    const budget = empty();
    expect(budget.setBudget(season, "c-1", 1_000_000)).toBe(true);
    expect(budget.setBudget(season, "c-1", 1_000_000)).toBe(false);
    expect(budget.setBudget(season, "c-1", 0)).toBe(true);
    expect(budget.toPersistence().budgets.get("c-1")).toBe(0);
    expect(budget.setBudget(season, "c-1", null)).toBe(true);
    expect(budget.setBudget(season, "c-1", null)).toBe(false);
  });

  it.each([-1, 0.5, 10_000_000_001, Number.POSITIVE_INFINITY])("refuse %s centimes", (cents) => {
    expect(() => empty().setBudget(season, "c-1", cents)).toThrow(InvalidBudgetError);
  });

  it("garde un taux exact, dans la devise en capitales, et le rend comme on l'a saisi", () => {
    const budget = empty();
    expect(budget.setRate(season, "usd", "1,0832")).toBe(true);
    expect(budget.setRate(season, "USD", "1.083200")).toBe(false);
    expect(budget.toPersistence().rates.get("USD")).toBe(1_083_200n);
    expect(budget.rateTexts).toEqual([{ currencyCode: "USD", perEuro: "1.0832" }]);
    expect(budget.setRate(season, "USD", null)).toBe(true);
    expect(budget.rateTexts).toEqual([]);
  });

  it("refuse l'euro, une devise inconnue et un taux nul", () => {
    expect(() => empty().setRate(season, "EUR", "1")).toThrow(PlanRateOnEuroError);
    expect(() => empty().setRate(season, "XXX", "1")).toThrow(UnknownCurrencyError);
    expect(() => empty().setRate(season, "USD", "0")).toThrow(/n'est pas un taux/u);
  });

  it("ne change plus quand la saison est archivée", () => {
    const closed = declaredSeason();
    closed.archive();
    expect(() => empty().setBudget(closed, "c-1", 1)).toThrow(SeasonArchivedError);
    expect(() => empty().setRate(closed, "USD", "1")).toThrow(SeasonArchivedError);
  });
});
