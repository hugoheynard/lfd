/**
 * **Les propositions qui retiennent une commande** — publié par les
 * rattrapages, lu par l'émission de la facture, la vue par clôture et le
 * pointage (`plan-pointage-avant-facture.md`, §§ 26 et 29 ; la règle du
 * propriétaire : ils ne lisent pas `accounting_adjustment_proposal`).
 *
 * Une proposition VIVANTE — en attente, ou une validation en cours. Lecture
 * simple, SANS verrou sur la proposition : l'émission la relit sous le verrou
 * de ses lignes `orders`, et la validation prend la proposition avant les
 * lignes `orders` ; verrouiller ici inverserait l'ordre.
 */
export abstract class PendingProposalsReader {
  /** Parmi ces commandes, celles qu'une proposition vivante retient, avec l'instant où elle a été faite. */
  abstract pendingAmong(orderIds: readonly string[]): Promise<ReadonlyMap<string, Date>>;
}
