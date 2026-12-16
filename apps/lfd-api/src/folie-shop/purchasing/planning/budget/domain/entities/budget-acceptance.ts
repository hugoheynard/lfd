import {
  needsAcceptance,
  type OrderImpact,
  type UncountedAmount,
} from "../services/budget-board.js";
import { BudgetMovedSinceReadError, NothingToAcceptError } from "../errors/budget-errors.js";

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

/** Ce que l'écran montrait d'une catégorie à la personne qui accepte. */
export interface SeenCategory {
  readonly categoryId: string;
  readonly budgetCents: number;
  /** `null` : l'écran disait qu'on ne peut pas comparer. */
  readonly overrunCents: number | null;
  /** L'engagé, le reçu et la commande additionnés : tout ce qu'on sait compter. */
  readonly countedCents: number;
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

  /**
   * On n'accepte que ce qu'on a lu : une situation égale ou meilleure que celle
   * de l'écran passe, et c'est la situation réelle qui se fige.
   *
   * @throws {NothingToAcceptError} la commande tient dans le budget, ou rien ne la compare.
   * @throws {BudgetMovedSinceReadError} c'est pire que ce qui a été lu.
   */
  static give(
    input: Omit<BudgetAcceptanceSnapshot, "categories"> & {
      readonly orderReference: string;
      readonly seasonCode: string;
    },
    impacts: readonly OrderImpact[],
    seen: readonly SeenCategory[],
  ): BudgetAcceptance {
    const categories = impacts.filter(needsAcceptance).flatMap(acceptedOf);
    if (categories.length === 0) {
      throw new NothingToAcceptError(input.orderReference);
    }
    const read = new Map(seen.map((one) => [one.categoryId, one]));
    if (!categories.every((now) => wasShown(now, read.get(now.categoryId)))) {
      throw new BudgetMovedSinceReadError(input.orderReference, input.seasonCode);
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
  return isCovered(now, then) && (now.overrunCents !== null || countedGap(now) <= countedGap(then));
}

/**
 * La situation est-elle égale ou meilleure que ce que l'écran montrait ? Une
 * catégorie jamais montrée ne l'est pas, ni un budget baissé depuis. Sans dépassement chiffré, la part en
 * euros se compare aussi : c'est tout ce que la personne pouvait lire.
 */
function wasShown(now: AcceptedCategory, seen: SeenCategory | undefined): boolean {
  return (
    seen !== undefined &&
    now.budgetCents >= seen.budgetCents &&
    isCovered(now, seen) &&
    (now.overrunCents !== null || countedOf(now) <= seen.countedCents)
  );
}

type Comparable = Pick<SeenCategory, "overrunCents" | "uncounted">;

/** Le dépassement chiffré, ou chaque devise sans taux, ne dépasse pas ce qui a été vu. */
function isCovered(now: Comparable, seen: Comparable): boolean {
  if (now.overrunCents !== null || seen.overrunCents !== null) {
    return (
      now.overrunCents !== null &&
      seen.overrunCents !== null &&
      now.overrunCents <= seen.overrunCents
    );
  }
  const before = new Map(seen.uncounted.map((one) => [one.currencyCode, one.amountMinor]));
  return now.uncounted.every(
    ({ currencyCode, amountMinor }) => amountMinor <= (before.get(currencyCode) ?? 0),
  );
}

/** Ce qu'on sait compter, moins le budget ; négatif tant qu'il reste de la place. */
function countedGap(one: AcceptedCategory): number {
  return countedOf(one) - one.budgetCents;
}

function countedOf(one: AcceptedCategory): number {
  return one.engagedCents + one.receivedCents + one.orderCents;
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
