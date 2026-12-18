import type { OrderProblemPayload } from "@lfd/contracts";

/**
 * Signaler un problème sur une commande retirée ou livrée. Rend l'id de la
 * demande. `photos` sont les octets bruts des fichiers joints, dans l'ordre :
 * le domaine les valide.
 *
 * Aucune société reçue : celle qui fait foi est celle de la COMMANDE, lue
 * par le mur (`commandes-des-sites.md`, « La société d'un geste »).
 */
export class ReportOrderProblemCommand {
  constructor(
    readonly orderId: string,
    readonly payload: OrderProblemPayload,
    readonly photos: readonly Buffer[],
    readonly actor: { readonly userId: string },
    /** La clé d'intention de l'écran (`Idempotency-Key`) : un rejeu ne refait pas le geste. */
    readonly intentKey: string,
  ) {}
}
