/**
 * Qui porte un nom parmi les fournisseurs en service, sans égard à la casse
 * (`plan-stock.md`, § 4.1). Le geste le demande pour refuser lisiblement ;
 * la base tient l'unicité pour deux saisies simultanées.
 */
export abstract class SupplierNameHolders {
  /** L'identifiant du fournisseur en service qui porte ce nom, ou `null`. */
  abstract activeHolderOf(name: string): Promise<string | null>;
}
