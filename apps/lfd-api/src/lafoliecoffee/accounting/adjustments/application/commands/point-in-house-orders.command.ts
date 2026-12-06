/**
 * **« Pointer » des commandes d'un restaurant** — la comptabilité constate
 * que ce qui est parti chez un de nos restaurants est parti (plan
 * `plan-commandes-a-zero-et-offertes.md`, § 2.7). Une seule transaction ;
 * refusé en entier si une commande est fautive ; une commande déjà pointée
 * est ignorée.
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class PointInHouseOrdersCommand {
  constructor(
    readonly restaurantCompanyId: string,
    /** `AAAA-MM` — le mois que l'écran montrait, cité par le journal. */
    readonly month: string,
    readonly orderIds: readonly string[],
    /** La note saisie, vide s'il n'y en a pas. */
    readonly note: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
  ) {}
}
