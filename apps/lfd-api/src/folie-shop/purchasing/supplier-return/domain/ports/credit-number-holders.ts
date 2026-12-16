/**
 * Un avoir de ce fournisseur porte-t-il déjà ce numéro, sans égard à la casse
 * (`plan-stock.md`, § 4.8) ? Le geste le demande pour refuser lisiblement ; la
 * base tient l'unicité pour deux saisies simultanées.
 */
export abstract class CreditNumberHolders {
  abstract isTaken(supplierId: string, number: string): Promise<boolean>;
}
