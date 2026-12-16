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
import { SourceMovementsReader } from "../../ledger/domain/ports/source-movements.reader.js";
import { SourceVariancesReader } from "../../ledger/domain/ports/source-variances.reader.js";
import type {
  RevaluationLine,
  StockPostingSource,
} from "../../ledger/domain/stock-posting-line.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import type { EnteredReceipt } from "../domain/entered-receipt.js";
import { EnteredReceiptsReader } from "../domain/ports/entered-receipts.reader.js";
import { EnteredReceiptMissingError } from "../domain/revaluation-errors.js";
import { concernedItems, splitLateCost } from "../domain/services/late-cost.js";
import { enteredGaps, priceGapLines } from "../domain/services/price-gaps.js";
import { reverseWritten, type WrittenCost } from "../domain/services/reversal.js";

/** Les sources d'un coût tardif : des valeurs écrites au registre et aux écarts. */
export const LATE_COST_SOURCE_TYPE = "folie_shop_landed_cost";
export const SUPPLIER_INVOICE_SOURCE_TYPE = "folie_shop_supplier_invoice";
/** Leurs contre-passations, sous le même identifiant que l'original. */
export const LATE_COST_REVERSAL_SOURCE_TYPE = "folie_shop_landed_cost_reversal";
export const SUPPLIER_INVOICE_REVERSAL_SOURCE_TYPE = "folie_shop_supplier_invoice_reversal";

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
    private readonly writtenMovements: SourceMovementsReader,
    private readonly writtenVariances: SourceVariancesReader,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {
    super();
  }

  addLateCost(cost: LateApproachCost): Promise<void> {
    return this.uow.run(async () => {
      const receipt = await this.receiptOf(cost.shipmentId);
      const { lines, unallocatedMillicents } = splitLateCost(receipt, cost);
      const source = { type: LATE_COST_SOURCE_TYPE, id: cost.costId };
      await this.write(source, lines, unallocatedMillicents);
    });
  }

  reverseLateCost(cost: Pick<LateApproachCost, "costId" | "shipmentId">): Promise<void> {
    return this.uow.run(async () => {
      const receipt = await this.receiptOf(cost.shipmentId);
      const written = await this.writtenBy({ type: LATE_COST_SOURCE_TYPE, id: cost.costId });
      const { lines, unallocatedMillicents } = reverseWritten(written, concernedItems(receipt));
      const source = { type: LATE_COST_REVERSAL_SOURCE_TYPE, id: cost.costId };
      await this.write(source, lines, unallocatedMillicents);
    });
  }

  settlePriceGaps(invoiceId: string, gaps: readonly ReceivedPriceGap[]): Promise<void> {
    return this.uow.run(async () => {
      const lines = priceGapLines(await this.receiptsOf(gaps), gaps);
      await this.write({ type: SUPPLIER_INVOICE_SOURCE_TYPE, id: invoiceId }, lines, 0n);
    });
  }

  reversePriceGaps(invoiceId: string, gaps: readonly ReceivedPriceGap[]): Promise<void> {
    return this.uow.run(async () => {
      const concerned = enteredGaps(await this.receiptsOf(gaps), gaps);
      const written = await this.writtenBy({ type: SUPPLIER_INVOICE_SOURCE_TYPE, id: invoiceId });
      const { lines } = reverseWritten(written, concerned);
      await this.write({ type: SUPPLIER_INVOICE_REVERSAL_SOURCE_TYPE, id: invoiceId }, lines, 0n);
    });
  }

  private async receiptOf(shipmentId: string): Promise<EnteredReceipt> {
    const receipt = await this.receipts.ofShipment(shipmentId);
    if (receipt === null) {
      throw new EnteredReceiptMissingError(`Le conteneur ${shipmentId}`);
    }
    return receipt;
  }

  private receiptsOf(
    gaps: readonly ReceivedPriceGap[],
  ): Promise<ReadonlyMap<string, EnteredReceipt>> {
    return this.receipts.byIds([...new Set(gaps.map((gap) => gap.receiptId))]);
  }

  /** Mouvements et écarts : un geste déjà écrit ne se réécrit pas, il se lit sans verrou. */
  private async writtenBy(source: StockPostingSource): Promise<readonly WrittenCost[]> {
    const movements = await this.writtenMovements.of(source);
    const variances = await this.writtenVariances.of(source);
    return [
      ...movements.map(({ itemRef, valueMillicents: amount }) => ({
        ...{ itemRef, amount, inStock: true },
      })),
      ...variances.map(({ itemRef, amountMillicents: amount }) => ({
        ...{ itemRef, amount, inStock: false },
      })),
    ];
  }

  private async write(
    source: StockPostingSource,
    lines: readonly RevaluationLine[],
    unallocatedMillicents: bigint,
  ): Promise<void> {
    if (lines.length > 0) {
      await this.postings.post(source, lines);
    }
    if (unallocatedMillicents !== 0n) {
      const id = this.ids.next();
      const variance = { id, itemRef: null, amountMillicents: unallocatedMillicents };
      await this.variances.add(source, [variance], this.clock.now());
    }
  }
}
