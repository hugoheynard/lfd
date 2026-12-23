import type { RetailSalesStart } from "../entities/retail-sales-start.js";

/**
 * La date de départ de chaque société. Les deux lectures verrouillent la ligne
 * jusqu'au COMMIT : une vente ne s'enregistre pas pendant que la date change,
 * ni l'inverse. À appeler sous une transaction.
 */
export abstract class RetailSalesStartRepository {
  /** Pour enregistrer une vente : plusieurs le font ensemble. */
  abstract loadForSale(legalEntityId: string): Promise<RetailSalesStart>;
  /** Pour changer la date : seul. */
  abstract loadForChange(legalEntityId: string): Promise<RetailSalesStart>;
  abstract save(
    start: RetailSalesStart,
    by: { readonly staffId: string; readonly at: Date },
  ): Promise<void>;
}

/** Ce qui fige ou interdit la date. */
export abstract class RetailSalesStartConditionsReader {
  abstract hasSale(legalEntityId: string): Promise<boolean>;
  /** La société a-t-elle son premier fichier d'export comptable ? */
  abstract hasLedgerExport(legalEntityId: string): Promise<boolean>;
}
