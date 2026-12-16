import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { SupplierReturnReferences } from "../../channels/supplier-return-references.js";
import { StockDocumentNumbering } from "../../numbering/domain/ports/stock-document-numbering.js";
import { stockDocumentReference } from "../../numbering/domain/stock-document-reference.js";

@Injectable()
export class NumberedSupplierReturnReferences extends SupplierReturnReferences {
  constructor(private readonly numbering: StockDocumentNumbering) {
    super();
  }

  async next(at: Date): Promise<string> {
    const year = Number(instantToLocal(at).day.slice(0, 4));
    const sequence = await this.numbering.next("supplier_return", year);
    return stockDocumentReference("supplier_return", year, sequence);
  }
}
