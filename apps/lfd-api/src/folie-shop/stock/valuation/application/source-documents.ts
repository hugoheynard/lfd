import { Injectable } from "@nestjs/common";

import { CostDocumentsReader, type CostDocument } from "../../channels/purchasing/index.js";
import type { StockPostingSource } from "../../ledger/domain/stock-posting-line.js";
import {
  LATE_COST_REVERSAL_SOURCE_TYPE,
  LATE_COST_SOURCE_TYPE,
  SUPPLIER_INVOICE_REVERSAL_SOURCE_TYPE,
  SUPPLIER_INVOICE_SOURCE_TYPE,
} from "../../revaluation/application/stock-revaluation-desk.js";
import { SUPPLIER_RETURN_SOURCE_TYPE } from "../../supplier-return/application/posting-supplier-return-desk.js";
import {
  StockDocumentsReader,
  type StockDocument,
} from "../domain/ports/stock-documents.reader.js";

/** D'où vient une perte ou un écart : la source écrite, et le document à ouvrir (`null` : introuvable). */
export interface SourceView extends StockPostingSource {
  readonly document: StockDocument | CostDocument | null;
}

/** Retrouve le document de chaque source, au stock et aux achats, par lot. */
@Injectable()
export class SourceDocuments {
  constructor(
    private readonly stock: StockDocumentsReader,
    private readonly purchasing: CostDocumentsReader,
  ) {}

  async viewer(
    sources: readonly StockPostingSource[],
  ): Promise<(source: StockPostingSource) => SourceView> {
    const idsOf = (...types: readonly string[]): readonly string[] => [
      ...new Set(sources.filter(({ type }) => types.includes(type)).map(({ id }) => id)),
    ];
    const [held, bought] = await Promise.all([
      this.stock.documentsOf(sources),
      this.purchasing.documentsOf({
        landedCostIds: idsOf(LATE_COST_SOURCE_TYPE, LATE_COST_REVERSAL_SOURCE_TYPE),
        supplierInvoiceIds: idsOf(
          SUPPLIER_INVOICE_SOURCE_TYPE,
          SUPPLIER_INVOICE_REVERSAL_SOURCE_TYPE,
        ),
        supplierReturnIds: idsOf(SUPPLIER_RETURN_SOURCE_TYPE),
      }),
    ]);
    return (source) => ({
      ...source,
      document: held.get(source.id) ?? bought.get(source.id) ?? null,
    });
  }
}
