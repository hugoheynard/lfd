import { ORDER_ACCESSES, type OrderAccess } from "@lfd/backoffice-contracts";

import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import { effectiveOrderAccess } from "../domain/order-access.js";

/** La colonne porte une valeur que le CHECK de la migration aurait dû refuser. */
export class UnknownOrderAccessError extends TechnicalError {
  constructor(readonly value: string) {
    super(
      "catalog.order_access.unknown",
      `L'accès « ${value} » n'est pas connu : la contrainte de la table a été levée, à rétablir avant toute écriture.`,
    );
  }
}

/** Relit `order_access` ; sans ligne de décision ou à `NULL`, rien n'est décidé. */
export function decidedAccessOf(raw: string | null | undefined): OrderAccess | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const known = ORDER_ACCESSES.find((access) => access === raw);
  if (known === undefined) {
    throw new UnknownOrderAccessError(raw);
  }
  return known;
}

/** Les colonnes dont dépend l'accès effectif d'une ligne d'article. */
export interface OrderAccessRow {
  readonly customRecipe: boolean;
  readonly override: { readonly orderAccess: string | null } | null;
  readonly _count: { readonly reservations: number };
}

/** L'accès effectif d'une ligne lue — le seul passage des colonnes à la règle. */
export function orderAccessOfRow(row: OrderAccessRow): OrderAccess {
  return effectiveOrderAccess({
    decided: decidedAccessOf(row.override?.orderAccess),
    customRecipe: row.customRecipe,
    hasReservations: row._count.reservations > 0,
  });
}

/**
 * « Vendu sur mesure », figé sur la ligne de commande et compté par les
 * rapports. Un article ORDINAIRE réservé sans décision n'en est pas : il n'a
 * jamais compté, et un repli ne change pas un chiffre déjà suivi.
 */
export function soldMadeToOrder(row: Pick<OrderAccessRow, "customRecipe" | "override">): boolean {
  const decided = decidedAccessOf(row.override?.orderAccess);
  return decided === null ? row.customRecipe : decided === "selected_accounts";
}
