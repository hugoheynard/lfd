/** Une clé publique du QR : `spki` est la clé en DER (SPKI), en base64. */
export interface TicketVerificationKey {
  readonly kid: string;
  readonly spki: string;
}

/**
 * **Les clés publiques qui vérifient les QR** (`plan-e3.md`, § 7.2) : le
 * téléphone de la porte vérifie sans réseau. Jamais la partie privée.
 * Toutes, y compris celles qui ne signent plus : un billet déjà émis garde
 * la sienne.
 */
export abstract class TicketVerificationKeys {
  /** @throws {TicketingKeysMissingError} les clés ne sont pas posées. */
  abstract publicKeys(): readonly TicketVerificationKey[];
}
