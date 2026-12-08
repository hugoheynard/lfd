import type {
  UnattendedBuyerRefusal,
  UnattendedOrderOutcome,
  UnattendedOrderRequest,
} from "./unattended-order-placement.js";

/**
 * **Ce qu'une passation sans personne devant l'écran offre à qui la branche** :
 * la garde de l'acheteur, puis la passation. Un port étroit (ISP) pour que
 * l'adaptateur d'un canal — la colonne du planificateur — ne dépende pas de
 * la classe concrète et de ses douze collaborateurs, et se teste avec un
 * double qui implémente ces deux méthodes. `UnattendedOrderPlacement`
 * l'implémente ; `orders.module.ts` les relie.
 */
export abstract class UnattendedOrdering {
  /** `null` : l'acheteur peut commander ; sinon, pourquoi la garde refuse. */
  abstract buyerRefusal(
    companyId: string,
    buyerUserId: string,
  ): Promise<UnattendedBuyerRefusal | null>;

  /** Passée (rejeu compris) ou refusée par un juge ; une erreur technique remonte. */
  abstract place(request: UnattendedOrderRequest): Promise<UnattendedOrderOutcome>;
}
