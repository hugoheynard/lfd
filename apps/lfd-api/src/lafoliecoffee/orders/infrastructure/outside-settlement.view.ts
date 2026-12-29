import type { OutsideSettlementView } from "@lfd/contracts";

import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import type { SettlementVenue } from "../domain/value-objects/settlement-venue.js";

/** Les trois colonnes du règlement hors système, telles que la ligne les porte. */
export interface OutsideSettlementColumns {
  readonly id: string;
  readonly settlementVenue: SettlementVenue | null;
  readonly thirdPartyAppName: string | null;
  readonly thirdPartyOrderReference: string | null;
}

/** La sélection Prisma des colonnes que {@link outsideSettlementOf} lit. */
export const OUTSIDE_SETTLEMENT_SELECT = {
  settlementVenue: true,
  thirdPartyAppName: true,
  thirdPartyOrderReference: true,
} as const;

/** Une application tierce sans nom : le CHECK `orders_third_party_shape` a été contourné. */
class ThirdPartyAppNameMissingError extends TechnicalError {
  constructor(orderId: string) {
    super(
      "orders.third_party.app_name_missing",
      `La commande ${orderId} est réglée par une application tierce sans nom d'application : ` +
        "son règlement ne peut pas s'afficher. Signalez-le à l'équipe technique.",
    );
  }
}

/**
 * **Le règlement hors système d'une commande**, dans la forme du contrat :
 * le mode, et pour une application tierce son nom et sa référence. `null`
 * pour une commande réglée chez nous ou au compte.
 *
 * Un `switch` exhaustif sur le lieu : un lieu de plus ne compile pas tant
 * qu'il n'est pas rangé ici.
 *
 * @throws {ThirdPartyAppNameMissingError} une application tierce sans nom en base.
 */
export function outsideSettlementOf(row: OutsideSettlementColumns): OutsideSettlementView | null {
  switch (row.settlementVenue) {
    case null:
      return null;
    case "shop_till":
      return { venue: "shop_till" };
    case "shop_till_prepaid":
      return { venue: "shop_till_prepaid" };
    case "third_party_app":
      if (row.thirdPartyAppName === null) {
        throw new ThirdPartyAppNameMissingError(row.id);
      }
      return {
        venue: "third_party_app",
        appName: row.thirdPartyAppName,
        orderReference: row.thirdPartyOrderReference,
      };
    case "billed_outside":
      return { venue: "billed_outside" };
  }
}
