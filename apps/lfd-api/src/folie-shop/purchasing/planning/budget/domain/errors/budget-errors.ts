import { BusinessError, DomainError } from "../../../../../../platform/shared/errors/app-error.js";
import type { LocalizedText } from "../../../../../catalogue/channels/index.js";

/** Les refus du budget d'achat (`documentation/folie-shop/plan-stock.md`, § 10.3 bis). */

export class InvalidBudgetError extends DomainError {
  constructor(maxEuros: number) {
    super(
      "folie_shop.season_budget.amount_invalid",
      `Un budget est un nombre entier de centimes d'euro, de 0 à ${String(maxEuros)} € ; pour ne plus en avoir, retirez-le.`,
    );
  }
}

export class BudgetCategoryUnknownError extends DomainError {
  constructor(categoryId: string) {
    super(
      "folie_shop.season_budget.category_unknown",
      `La catégorie « ${categoryId} » n'existe pas au catalogue : rechargez la liste des catégories.`,
    );
  }
}

export class PlanRateOnEuroError extends DomainError {
  constructor() {
    super(
      "folie_shop.season_budget.rate_on_euro",
      "L'euro n'a pas de taux de plan : le budget est déjà en euros.",
    );
  }
}

/** Aucun montant ici : la personne qui passe la commande n'a pas toujours le droit de les lire. */
export class SeasonBudgetExceededError extends BusinessError {
  constructor(order: string, season: string, exceeded: readonly LocalizedText[]) {
    super(
      "folie_shop.season_budget.exceeded",
      `La commande ${order} dépasse le budget d'achat de ${season} pour ${named(exceeded)}. Pour la passer quand même, demandez l'accord d'une personne qui a le droit « valeur du stock » : elle voit le montant et l'accepte depuis le budget de la commande.`,
    );
  }
}

export class SeasonBudgetUnknownError extends BusinessError {
  constructor(order: string, season: string, currencies: readonly string[]) {
    super(
      "folie_shop.season_budget.not_comparable",
      `On ne peut pas dire si la commande ${order} tient dans le budget de ${season} : il manque le taux de plan de ${currencies.join(", ")}. Une personne qui a le droit « valeur du stock » peut le saisir au budget de la saison, ou accepter de passer la commande sans le savoir.`,
    );
  }
}

/** Aucun montant, pour la même raison. */
export class BudgetAcceptanceOutdatedError extends BusinessError {
  constructor(order: string, season: string) {
    super(
      "folie_shop.season_budget.acceptance_outdated",
      `L'accord donné pour la commande ${order} ne suffit plus : depuis, la commande, le budget de ${season}, ses taux ou ses autres commandes ont changé. Redemandez l'accord d'une personne qui a le droit « valeur du stock ».`,
    );
  }
}

/** Aucun montant, pour la même raison ; l'écran les relit, sous son droit. */
export class BudgetMovedSinceReadError extends BusinessError {
  constructor(order: string, season: string) {
    super(
      "folie_shop.season_budget.moved_since_read",
      `Le budget de ${season} a bougé depuis que vous avez lu ce que la commande ${order} y fait, et rien n'a été accepté. Relisez-le, puis donnez votre accord.`,
    );
  }
}

export class NothingToAcceptError extends BusinessError {
  constructor(order: string) {
    super(
      "folie_shop.season_budget.nothing_to_accept",
      `La commande ${order} ne dépasse aucun budget : il n'y a rien à accepter, elle peut être passée. Rechargez la commande.`,
    );
  }
}

export class OrderNotAcceptableError extends BusinessError {
  constructor(order: string) {
    super(
      "folie_shop.season_budget.order_not_draft",
      `La commande ${order} n'est plus en brouillon : un dépassement s'accepte avant de la passer.`,
    );
  }
}

function named(categories: readonly LocalizedText[]): string {
  return categories.map(({ fr }) => `« ${fr} »`).join(", ");
}
