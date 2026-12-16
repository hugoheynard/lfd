import {
  needsAcceptance,
  type OrderImpact,
  type UncountedAmount,
} from "../services/budget-board.js";
import { NothingToAcceptError } from "../errors/budget-errors.js";

/** Ce qui a été accepté pour une catégorie, figé. */
export interface AcceptedCategory {
  readonly categoryId: string;
  readonly budgetCents: number;
  /** L'engagé et le reçu de la saison, sans la commande. */
  readonly engagedCents: number;
  readonly receivedCents: number;
  readonly orderCents: number;
  /** `null` : non comparable, un taux de plan manquait. */
  readonly overrunCents: number | null;
  readonly uncounted: readonly UncountedAmount[];
}

export interface BudgetAcceptanceSnapshot {
  readonly id: string;
  readonly orderId: string;
  readonly seasonId: string;
  readonly acceptedBy: string;
  readonly acceptedAt: Date;
  readonly categories: readonly AcceptedCategory[];
}

/**
 * **L'accord de passer une commande qui dépasse** (`plan-stock.md`,
 * § 10.3 bis), donné par une personne qui voit les montants. Il vaut pour ce
 * qu'elle a vu : il couvre la même situation ou une meilleure, jamais une pire.
 */
export class BudgetAcceptance {
  private constructor(private readonly state: BudgetAcceptanceSnapshot) {}

  /** @throws {NothingToAcceptError} la commande tient dans le budget, ou rien ne la compare. */
  static give(
    input: Omit<BudgetAcceptanceSnapshot, "categories"> & { readonly orderReference: string },
    impacts: readonly OrderImpact[],
  ): BudgetAcceptance {
    const categories = impacts.filter(needsAcceptance).flatMap(acceptedOf);
    if (categories.length === 0) {
      throw new NothingToAcceptError(input.orderReference);
    }
    const { id, orderId, seasonId, acceptedBy, acceptedAt } = input;
    return new BudgetAcceptance({ id, orderId, seasonId, acceptedBy, acceptedAt, categories });
  }

  static rehydrate(snapshot: BudgetAcceptanceSnapshot): BudgetAcceptance {
    return new BudgetAcceptance(snapshot);
  }

  /** Couvre-t-il encore tout ce qui dépasse, ou ne se compare pas, dans cette saison ? */
  covers(seasonId: string, impacts: readonly OrderImpact[]): boolean {
    return (
      seasonId === this.state.seasonId &&
      impacts
        .filter(needsAcceptance)
        .flatMap(acceptedOf)
        .every((now) => {
          const then = this.state.categories.find(
            ({ categoryId }) => categoryId === now.categoryId,
          );
          return then !== undefined && noWorse(now, then);
        })
    );
  }

  toPersistence(): BudgetAcceptanceSnapshot {
    return this.state;
  }
}

/**
 * Un dépassement chiffré se compare au dépassement accepté. Ce qui n'était pas
 * comparable se compare morceau par morceau : ce qu'on savait compter, et
 * chaque devise sans taux. Un accord donné sans chiffre ne couvre pas un
 * chiffre apparu depuis, ni l'inverse : personne ne l'a vu.
 */
function noWorse(now: AcceptedCategory, then: AcceptedCategory): boolean {
  if (now.overrunCents !== null || then.overrunCents !== null) {
    return (
      now.overrunCents !== null &&
      then.overrunCents !== null &&
      now.overrunCents <= then.overrunCents
    );
  }
  const before = new Map(then.uncounted.map((one) => [one.currencyCode, one.amountMinor]));
  return (
    countedGap(now) <= countedGap(then) &&
    now.uncounted.every(
      ({ currencyCode, amountMinor }) => amountMinor <= (before.get(currencyCode) ?? 0),
    )
  );
}

/** Ce qu'on sait compter, moins le budget ; négatif tant qu'il reste de la place. */
function countedGap(one: AcceptedCategory): number {
  return one.engagedCents + one.receivedCents + one.orderCents - one.budgetCents;
}

function acceptedOf(impact: OrderImpact): readonly AcceptedCategory[] {
  const { categoryId, budgetCents, engagedCents, receivedCents } = impact;
  const { orderCents, overrunCents, uncounted } = impact;
  return categoryId === null || budgetCents === null
    ? []
    : [
        {
          ...{ categoryId, budgetCents, engagedCents, receivedCents },
          ...{ orderCents, overrunCents, uncounted },
        },
      ];
}
