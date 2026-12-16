import { centsFromMillicents } from "@lfd/money";

import { nothingSpent, totalled, type CategorySpending } from "./season-spending.js";

/** Une catégorie au budget d'une saison, en centimes d'euro. */
export interface BudgetLine {
  readonly categoryId: string | null;
  /** `null` : aucun budget n'est posé. */
  readonly budgetCents: number | null;
  readonly engagedCents: number;
  readonly receivedCents: number;
  /** `budget − engagé − reçu`, négatif en dépassement ; `null` sans budget. */
  readonly remainingCents: number | null;
  /** Les devises sans taux de plan : l'engagé et le reste ne les comptent pas. */
  readonly missingRates: readonly string[];
}

/** La saison entière : la somme des lignes, telles qu'elles s'affichent. */
export interface BudgetTotals {
  readonly budgetCents: number;
  readonly engagedCents: number;
  readonly receivedCents: number;
  /** Sur les seules catégories qui ont un budget. */
  readonly remainingCents: number;
  readonly missingRates: readonly string[];
}

/** Un montant qu'on ne sait pas convertir, dans sa devise. */
export interface UncountedAmount {
  readonly currencyCode: string;
  readonly amountMinor: number;
}

/** Ce qu'une commande fait au budget d'une catégorie ; l'engagé et le reçu sont sans elle. */
export interface OrderImpact extends Omit<BudgetLine, "remainingCents" | "missingRates"> {
  /** Faute de taux de plan, ni l'engagé ni la commande ne comptent ces montants ; la commande y est. */
  readonly uncounted: readonly UncountedAmount[];
  /** Ce que la commande y ajoute. */
  readonly orderCents: number;
  readonly verdict: "within" | "exceeded" | "unknown" | "no_budget";
  /** Ce qui dépasse une fois la commande passée ; zéro si elle tient, `null` si on ne peut pas le dire. */
  readonly overrunCents: number | null;
}

/** Les lignes d'un budget : chaque catégorie budgétée, et chacune qui a dépensé sans l'être. */
export function budgetLines(
  budgets: ReadonlyMap<string, number>,
  spending: ReadonlyMap<string | null, CategorySpending>,
): readonly BudgetLine[] {
  return [...new Set([...budgets.keys(), ...spending.keys()])].map((categoryId) => {
    const spent = spending.get(categoryId) ?? nothingSpent(categoryId);
    const budgetCents = budgetOf(budgets, categoryId);
    const engagedCents = centsFromMillicents(Number(spent.engagedMillicents));
    const receivedCents = centsFromMillicents(Number(spent.receivedMillicents));
    return {
      ...{ categoryId, budgetCents, engagedCents, receivedCents },
      remainingCents: budgetCents === null ? null : budgetCents - engagedCents - receivedCents,
      missingRates: [...spent.uncounted.keys()].sort(),
    };
  });
}

export function budgetTotals(lines: readonly BudgetLine[]): BudgetTotals {
  const sum = (of: (line: BudgetLine) => number) =>
    lines.reduce((total, line) => total + of(line), 0);
  return {
    budgetCents: sum((line) => line.budgetCents ?? 0),
    engagedCents: sum((line) => line.engagedCents),
    receivedCents: sum((line) => line.receivedCents),
    remainingCents: sum((line) => line.remainingCents ?? 0),
    missingRates: [...new Set(lines.flatMap((line) => line.missingRates))].sort(),
  };
}

/**
 * **Cette commande tient-elle dans le budget ?** (`plan-stock.md`,
 * § 10.3 bis), catégorie par catégorie, parmi celles qu'elle touche. Un taux de
 * plan qui manque, à elle ou à ce qui est déjà engagé, rend la réponse
 * inconnue — sauf si ce qu'on sait compter dépasse déjà.
 *
 * @param spending sans la commande.
 */
export function orderImpacts(
  budgets: ReadonlyMap<string, number>,
  spending: ReadonlyMap<string | null, CategorySpending>,
  order: readonly CategorySpending[],
): readonly OrderImpact[] {
  return order.map((added) => {
    const { categoryId } = added;
    const before = spending.get(categoryId) ?? nothingSpent(categoryId);
    const budgetCents = budgetOf(budgets, categoryId);
    const receivedCents = centsFromMillicents(Number(before.receivedMillicents));
    const all = totalled([before], [added]).get(categoryId) ?? before;
    const after = centsFromMillicents(Number(all.engagedMillicents)) + receivedCents;
    const uncounted = [...all.uncounted]
      .map(([currencyCode, minor]) => ({ currencyCode, amountMinor: Number(minor) }))
      .sort((a, b) => (a.currencyCode < b.currencyCode ? -1 : 1));
    return {
      ...{ categoryId, budgetCents, receivedCents, uncounted },
      engagedCents: centsFromMillicents(Number(before.engagedMillicents)),
      orderCents: centsFromMillicents(Number(added.engagedMillicents)),
      ...verdictOn(budgetCents, after, uncounted.length === 0),
    };
  });
}

/** Une commande qui dépasse, ou dont on ne sait pas si elle dépasse, demande un accord. */
export function needsAcceptance({ verdict }: OrderImpact): boolean {
  return verdict === "exceeded" || verdict === "unknown";
}

function verdictOn(
  budgetCents: number | null,
  spentCents: number,
  comparable: boolean,
): Pick<OrderImpact, "verdict" | "overrunCents"> {
  if (budgetCents === null) {
    return { verdict: "no_budget", overrunCents: null };
  }
  if (spentCents > budgetCents) {
    const overrunCents = comparable ? spentCents - budgetCents : null;
    return { verdict: "exceeded", overrunCents };
  }
  return comparable
    ? { verdict: "within", overrunCents: 0 }
    : { verdict: "unknown", overrunCents: null };
}

function budgetOf(budgets: ReadonlyMap<string, number>, categoryId: string | null): number | null {
  return categoryId === null ? null : (budgets.get(categoryId) ?? null);
}
