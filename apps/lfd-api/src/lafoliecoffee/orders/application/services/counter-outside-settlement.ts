import type { CounterParticularSettlement } from "@lfd/backoffice-contracts";

import {
  SHOP_TILL_SETTLEMENT,
  type OutsideSettlement,
} from "../../domain/value-objects/outside-settlement.js";
import { ThirdPartySettlement } from "../../domain/value-objects/third-party-settlement.js";

/**
 * **Le règlement de la saisie du comptoir**, lu sur la forme du contrat : un
 * champ absent vaut la caisse de la boutique au retrait — l'écran qui ne
 * connaît pas encore les modes l'envoie ainsi. L'application tierce passe par
 * son value object, qui juge nom et référence ; l'application choisie dans la
 * liste réglable (son id) n'est pas encore servie : « Autre » seulement.
 *
 * @throws {InvalidThirdPartyAppNameError} @throws {InvalidThirdPartyOrderReferenceError}
 */
export function counterOutsideSettlementOf(
  settlement: CounterParticularSettlement | undefined,
): OutsideSettlement {
  if (settlement === undefined) {
    return SHOP_TILL_SETTLEMENT;
  }
  switch (settlement.venue) {
    case "shop_till":
    case "shop_till_prepaid":
      return { venue: settlement.venue };
    case "third_party_app":
      return {
        venue: settlement.venue,
        app: ThirdPartySettlement.of({
          appId: null,
          appName: settlement.appName,
          orderReference: settlement.orderReference ?? null,
        }),
      };
  }
}
