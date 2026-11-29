/** Ce que la comptabilité déclare d'un retrait que personne n'a enregistré. */
export interface HandoverAdjustmentDeclaration {
  /** L'heure du retrait, si quelqu'un la connaît ; `null` : « heure non connue ». */
  readonly handedOverAt: Date | null;
  /** Le motif en toutes lettres — libellé du motif, puis le texte saisi. */
  readonly reason: string;
}

/** Le retrait gravé : sa référence et l'instant retenu. */
export interface RecordedHandoverAdjustment {
  readonly reference: string;
  /**
   * L'heure déclarée, ou l'instant de l'enregistrement quand elle n'est pas
   * connue — le jour de réception de la commande en découle.
   */
  readonly handedOverAt: Date;
}

/**
 * **Le guichet du retrait pour les rattrapages de la comptabilité**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19, P3).
 *
 * Déclaré ET implémenté par le retrait, appelé par la comptabilité du
 * commerce DANS l'unité de travail où elle écrit sa trace : le retrait et la
 * trace partent ensemble, ou aucun. La matrice n'ouvre `lafoliecoffee →
 * handover` que par ce dossier ; le retrait reste le seul à écrire son fait.
 *
 * La commande (rang 1) a été remise sans que personne l'enregistre. La règle
 * est celle du comptoir : annulée, déjà retirée, non réglée, retenue au
 * contrôle, transfert non reçu ou manque à décider refusent, en le nommant.
 */
export abstract class HandoverAdjustmentDesk {
  /**
   * Enregistre le retrait après coup, au nom de `staffUserId`, avec sa marque.
   *
   * @throws {HandoverOrderNotFoundError} aucune commande sous cet identifiant (404).
   * @throws {HandoverRefusedError} l'état interdit le retrait, ou un autre poste a gagné (409).
   * @throws {AfterTheFactDeclarationError} l'heure ou le motif sont hors bornes (400).
   */
  abstract recordAfterTheFact(
    orderId: string,
    staffUserId: string,
    declaration: HandoverAdjustmentDeclaration,
  ): Promise<RecordedHandoverAdjustment>;
}
