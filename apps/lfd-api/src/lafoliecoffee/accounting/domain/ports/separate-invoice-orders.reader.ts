/**
 * **La commande qu'une facture porte à part**, par son numéro : rangée sur
 * l'issue de la facture par période, pas sur la pièce. Une pièce absente de la
 * carte est une facture habituelle, ou n'est pas une facture de période (un
 * avoir, une facture libre).
 */
export abstract class SeparateInvoiceOrdersReader {
  abstract orderNumbersOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
