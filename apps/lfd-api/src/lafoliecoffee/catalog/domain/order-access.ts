import type { OrderAccess } from "@lfd/backoffice-contracts";

/** Ce que l'accès effectif lit d'un article. */
export interface OrderAccessFacts {
  readonly decided: OrderAccess | null;
  readonly customRecipe: boolean;
  readonly hasReservations: boolean;
}

/**
 * **L'accès qui joue** : la décision du Catalogue publié, sinon le repli — un
 * article que le référentiel dit sur mesure, ou réservé à au moins une société,
 * n'est ouvert qu'à certains clients (`plan-qui-peut-commander.md`, A2).
 *
 * La seule lecture de ces trois faits : un lecteur qui regarderait la case du
 * référentiel seule montrerait un article que l'équipe a fermé.
 */
export function effectiveOrderAccess(facts: OrderAccessFacts): OrderAccess {
  if (facts.decided !== null) {
    return facts.decided;
  }
  return facts.customRecipe || facts.hasReservations ? "selected_accounts" : "everyone";
}
