import type { ManualQuoteNumber } from "../value-objects/manual-quote-number.js";
import type { ManualQuote, ManualQuoteState } from "../entities/manual-quote.js";

/**
 * **Les devis libres, en écriture** (`plan-facture-libre.md`, § 2.6) : un
 * devis se crée, se relit VERROUILLÉ dans la transaction du geste, puis se
 * range par sa méthode métier. Il ne se supprime pas.
 */
export abstract class ManualQuoteRepository {
  abstract create(quote: ManualQuote): Promise<void>;

  /**
   * Le devis, sa ligne verrouillée jusqu'à la fin de la transaction : deux
   * « Facturer ce devis » concurrents s'attendent, et le second voit le devis
   * facturé. À appeler sous `UnitOfWork.run`.
   */
  abstract loadForUpdate(quoteId: string): Promise<ManualQuote | null>;

  abstract save(quote: ManualQuote): Promise<void>;
}

/** Ce que la liste des devis filtre ; tout est facultatif. */
export interface ManualQuoteListQuery {
  readonly legalEntityId?: string;
}

/** **Les devis libres, en lecture** : la liste et le détail. */
export abstract class ManualQuotesReader {
  abstract byId(quoteId: string): Promise<ManualQuoteState | null>;

  /** Les plus récents d'abord. */
  abstract list(query: ManualQuoteListQuery): Promise<readonly ManualQuoteState[]>;
}

/**
 * **Le numéro du prochain devis d'une société dans l'année** : le préfixe de
 * ses factures, et le rang suivant de `manual_quote_counter`, dont la ligne
 * reste verrouillée jusqu'à la fin de la transaction de création — un échec
 * rend le rang. À appeler sous `UnitOfWork.run`.
 */
export abstract class ManualQuoteNumbering {
  /** @throws {ManualQuotePrefixMissingError} la société n'a pas de préfixe de facturation. */
  abstract next(
    legalEntityId: string,
    entityName: string,
    year: number,
  ): Promise<ManualQuoteNumber>;
}
