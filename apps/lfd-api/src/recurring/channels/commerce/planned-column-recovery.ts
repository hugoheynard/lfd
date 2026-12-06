/** **La commande saisie par l'équipe pour une colonne manquée** — ce qui la solde. */
export interface PlannedColumnRecoveryRequest {
  /** La société de la commande : la colonne doit être la sienne (le mur). */
  readonly companyId: string;
  readonly columnId: string;
  /** La commande écrite, dans la transaction en cours. */
  readonly orderId: string;
  /** Le jour servi de la commande, `AAAA-MM-JJ`. */
  readonly serviceDay: string;
}

/**
 * **« Cette commande reprend cette colonne »** — déclaré et implémenté par le
 * planificateur, appelé par la saisie de l'équipe **dans la transaction de la
 * commande** (`documentation/commandes/planificateur/plan-reprise-commande-sans-creneau.md`,
 * § 3.4). La colonne manquée faute de mode et d'heure devient commandée, et
 * porte la commande.
 *
 * Tout refus se lève et annule la transaction : aucune commande sans sa
 * colonne, ni l'inverse.
 *
 * @throws {PlannedColumnNotRecoverableError} la colonne n'est pas à cette
 *   société, n'est plus manquée sans mode ni heure, ou a été écrite entre-temps.
 * @throws {PlannedColumnDayMismatchError} la commande sert un autre jour.
 */
export abstract class PlannedColumnRecovery {
  abstract recover(request: PlannedColumnRecoveryRequest): Promise<void>;
}
