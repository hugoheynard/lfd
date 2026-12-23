/** Ce que la commande sait déjà de l'acheteur : une aide à la saisie, jamais une identité. */
export interface RetailBuyerPrefill {
  /** Vide : le compte n'a pas de nom. */
  readonly name: string;
  /** Sans le pays ; vide : commande retirée. */
  readonly addressLines: readonly string[];
  /** ISO 3166-1 alpha-2 ; `null` : absent ou illisible. */
  readonly countryCode: string | null;
  readonly email: string | null;
}

/** Le nom et l'e-mail du compte, l'adresse de livraison. */
export abstract class RetailBuyerPrefillReader {
  /** `null` : la commande n'existe pas. */
  abstract prefillOf(orderId: string): Promise<RetailBuyerPrefill | null>;
}
