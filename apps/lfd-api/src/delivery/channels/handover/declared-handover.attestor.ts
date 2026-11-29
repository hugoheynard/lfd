/**
 * **« Atteste cette remise, constatée après coup »** — ce que la livraison
 * demande au retrait quand la comptabilité constate qu'un arrêt resté ouvert
 * a bien été remis (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 13.2, R2, et § 18, B2).
 *
 * Déclaré par la livraison, implémenté par le retrait, qui garde la remise et
 * sa règle — celle de la porte. Un port à part de `DoorstepHandoverAttestor`
 * (ISP) : ce geste n'a ni pièce à ranger, ni rejeu à republier, et le livreur
 * n'appelle jamais celui-ci.
 *
 * Appelé DANS l'unité de travail de la livraison, qui tient déjà le verrou de
 * la tournée : le retrait verrouille ensuite la commande — l'ordre de la
 * remise à la porte —, écrit l'attestation marquée « après coup » et son fait
 * `handover.handed_over` dans la boîte d'envoi. Une clôture qui échoue
 * n'écrit donc ni attestation, ni fait.
 */
export abstract class DeclaredHandoverAttestor {
  /**
   * Atteste après coup la remise de la commande, au nom de `by`, sans preuve
   * de porte.
   *
   * @throws le refus du retrait — commande annulée, déjà retirée, non réglée,
   *   retenue au contrôle, heure hors bornes, motif vide —, avec sa phrase.
   */
  abstract attestDeclared(request: DeclaredHandoverRequest): Promise<DeclaredHandover>;
}

export interface DeclaredHandoverRequest {
  readonly orderId: string;
  /** La fiche staff de qui constate — la comptabilité, pas le livreur. */
  readonly by: string;
  /** L'heure de la remise si quelqu'un la connaît ; `null` : « heure non connue ». */
  readonly handedOverAt: Date | null;
  /** Le motif en toutes lettres. */
  readonly reason: string;
  /**
   * Le départ de la tournée : l'instant d'une remise dont l'heure n'est pas
   * connue (§ 18, B2), et la borne basse d'une heure déclarée.
   */
  readonly departedAt: Date;
}

/** La remise gravée : sa référence, l'instant retenu, et si l'heure était connue. */
export interface DeclaredHandover {
  readonly reference: string;
  readonly handedOverAt: Date;
  readonly timeKnown: boolean;
}
