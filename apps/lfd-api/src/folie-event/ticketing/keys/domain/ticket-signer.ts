/**
 * **Le jeton du QR d'un billet** (`plan-e2.md`, § 5.4) : l'identifiant du
 * billet et celui de la clé, signés en Ed25519. Ni nom, ni e-mail, ni séance
 * en clair. La porte (E3) le vérifiera sans réseau, avec les clés publiques ;
 * une clé retirée de la signature garde sa publique pour les billets déjà émis.
 */
export abstract class TicketSigner {
  /** @throws {TicketingKeysMissingError} les clés ne sont pas posées. */
  abstract assertReady(): void;

  /** @throws {TicketingKeysMissingError} les clés ne sont pas posées. */
  abstract sign(ticketId: string): string;

  /**
   * Le billet que désigne ce jeton ; `null` pour une signature fausse, une clé
   * inconnue ou un jeton mal formé.
   *
   * @throws {TicketingKeysMissingError} les clés ne sont pas posées.
   */
  abstract verify(token: string): string | null;
}
