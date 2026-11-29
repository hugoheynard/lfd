/**
 * **« Pointer »** — la comptabilité marque « vus » des bons d'un payeur dans
 * sa clôture (`plan-pointage-avant-facture.md`, § 27 et § 28). Une seule
 * transaction ; refusé en entier si un bon a un écart ; un bon déjà pointé
 * est ignoré.
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class PointOrdersCommand {
  constructor(
    readonly payerCompanyId: string,
    /** ISO — la clôture que l'écran montrait, citée par le journal. */
    readonly closesAt: string,
    readonly orderIds: readonly string[],
    /** La note saisie, vide s'il n'y en a pas. */
    readonly note: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
  ) {}
}
