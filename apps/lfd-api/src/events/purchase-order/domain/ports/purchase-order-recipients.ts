/** Les personnes que portent les bons, pour les effacer. */
export abstract class PurchaseOrderRecipients {
  /**
   * Vide la personne et l'adresse de tous les bons de l'événement, toutes
   * versions et commandes retirées comprises. Rejoué, ne change rien.
   */
  abstract eraseForEvent(eventId: string, at: Date): Promise<void>;
}
