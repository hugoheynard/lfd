/** Les documents des achats qu'un écart de coût cite. */
export interface CostDocumentIds {
  readonly landedCostIds: readonly string[];
  readonly supplierInvoiceIds: readonly string[];
  readonly supplierReturnIds: readonly string[];
}

/** Le document à ouvrir, et ce que l'équipe y lit. */
export interface CostDocument {
  readonly kind: "shipment" | "supplier_invoice" | "supplier_return";
  readonly id: string;
  readonly reference: string;
}

/**
 * **De quel document vient ce coût ?** (`plan-stock.md`, § 9.3) Le registre
 * garde l'identifiant opaque d'un frais, d'une facture ou d'un retour ; les
 * achats disent lequel c'est. Déclaré par le stock, implémenté par les achats.
 */
export abstract class CostDocumentsReader {
  /**
   * Par identifiant demandé ; un frais d'approche rend son conteneur. Un
   * identifiant inconnu n'a pas d'entrée.
   */
  abstract documentsOf(ids: CostDocumentIds): Promise<ReadonlyMap<string, CostDocument>>;
}
