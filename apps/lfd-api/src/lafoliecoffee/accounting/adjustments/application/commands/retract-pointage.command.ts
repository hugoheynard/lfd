/**
 * **« Dépointer »** — la comptabilité retire le pointage vivant d'un bon
 * (`plan-pointage-avant-facture.md`, § 27). Le bon redevient « à pointer » ;
 * repointer écrira une nouvelle ligne.
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class RetractPointageCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
  ) {}
}
