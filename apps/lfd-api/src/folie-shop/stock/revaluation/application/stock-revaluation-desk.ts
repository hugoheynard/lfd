import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  StockRevaluationDesk,
  type LateApproachCost,
  type ReceivedPriceGap,
} from "../../channels/stock-revaluation.desk.js";
import { CostVariances } from "../../ledger/domain/ports/cost-variances.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { EnteredReceiptsReader } from "../domain/ports/entered-receipts.reader.js";
import { EnteredReceiptMissingError } from "../domain/revaluation-errors.js";
import { splitLateCost } from "../domain/services/late-cost.js";
import { priceGapLines } from "../domain/services/price-gaps.js";

/** Les sources d'un coût tardif : des valeurs écrites au registre et aux écarts. */
export const LATE_COST_SOURCE_TYPE = "folie_shop_landed_cost";
export const SUPPLIER_INVOICE_SOURCE_TYPE = "folie_shop_supplier_invoice";

/**
 * **Le stock, côté coût tardif** (`plan-stock.md`, § 4.5, § 4.7). Il relit sa
 * réception, répartit ou convertit, et passe par la porte unique du registre :
 * c'est elle qui verrouille la valeur, mesure ce qui est encore en stock et
 * écrit l'écart. Il rejoint l'unité de travail de l'appelant.
 */
@Injectable()
export class PostingStockRevaluationDesk extends StockRevaluationDesk {
  constructor(
    private readonly receipts: EnteredReceiptsReader,
    private readonly postings: StockPostings,
    private readonly variances: CostVariances,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {
    super();
  }

  addLateCost(cost: LateApproachCost): Promise<void> {
    return this.uow.run(async () => {
      const receipt = await this.receipts.ofShipment(cost.shipmentId);
      if (receipt === null) {
        throw new EnteredReceiptMissingError(`Le conteneur ${cost.shipmentId}`);
      }
      const source = { type: LATE_COST_SOURCE_TYPE, id: cost.costId };
      const { lines, unallocatedMillicents } = splitLateCost(receipt, cost);
      if (lines.length > 0) {
        await this.postings.post(source, lines);
      }
      if (unallocatedMillicents !== 0n) {
        const id = this.ids.next();
        await this.variances.add(
          source,
          [{ id, itemRef: null, amountMillicents: unallocatedMillicents }],
          this.clock.now(),
        );
      }
    });
  }

  settlePriceGaps(invoiceId: string, gaps: readonly ReceivedPriceGap[]): Promise<void> {
    return this.uow.run(async () => {
      const receipts = await this.receipts.byIds([...new Set(gaps.map((gap) => gap.receiptId))]);
      const lines = priceGapLines(receipts, gaps);
      if (lines.length > 0) {
        await this.postings.post({ type: SUPPLIER_INVOICE_SOURCE_TYPE, id: invoiceId }, lines);
      }
    });
  }
}
