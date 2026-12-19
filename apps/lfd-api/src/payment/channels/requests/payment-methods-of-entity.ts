/**
 * Les moyens de paiement qu'une société peut offrir, et de quoi les proposer.
 *
 * - `card` : au moins un compte rattaché et prêt ; `accounts` les nomme ;
 * - `transfer` : son compte créancier est confirmé et ne manque de rien.
 */
export interface EntityPaymentMethods {
  readonly card: { readonly available: boolean; readonly accounts: readonly string[] };
  readonly transfer: { readonly available: boolean };
}

/**
 * **Les moyens de paiement d'une société** (`documentation/folie-event/plan-e4.md`,
 * § 3 bis et § 6). C'est le bloc qui encaisse qui répond : il sait quels
 * comptes de carte sont prêts, et relit le compte créancier à
 * `legal-entities`. L'appelant n'a donc pas à lire la société lui-même.
 */
export abstract class PaymentMethodsOfEntity {
  /** Les moyens de la société, ou `null` si l'identifiant n'en désigne aucune. */
  abstract of(legalEntityId: string): Promise<EntityPaymentMethods | null>;
}
