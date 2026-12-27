/**
 * **Les clés, au moment d'émettre des billets déjà payés**
 * (`plan-cles-des-billets.md`, § 4). Le paiement est confirmé dans la
 * transaction de `payment` : une clé absente s'y relit, sans jamais s'y créer.
 */
export abstract class IssuingKeys {
  /** @throws {TicketingKeysMissingError} toujours pas de clé après relecture : tout échoue, le prestataire rejouera. */
  abstract assertReady(): Promise<void>;
}
