import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  SupplierReturnDesk,
  type ReturnCredit,
  type ReturnedPieces,
  type ReturnSettlement,
} from "../../channels/supplier-return.desk.js";
import { CostVariances } from "../../ledger/domain/ports/cost-variances.js";
import {
  SourceMovementsReader,
  type SourceMovement,
} from "../../ledger/domain/ports/source-movements.reader.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { goodsInMillicents } from "../../receipt/domain/services/receipt-valuation.js";
import { microsOf, RATE_SCALE } from "../../receipt/domain/value-objects/exchange-rate.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { FreeStock, type StockTake } from "../../write-off/application/write-off-support.js";
import { creditGaps } from "../domain/credit-gap.js";
import { ReturnNotShippedError } from "../domain/supplier-return-errors.js";

/** La source d'un retour au registre et aux écarts : une valeur écrite. */
export const SUPPLIER_RETURN_SOURCE_TYPE = "folie_shop_supplier_return";

/**
 * **Le stock, côté retour au fournisseur** (`plan-stock.md`, § 4.8). La valeur
 * sortie est celle que le registre a écrite : relue après la sortie, jamais
 * recalculée. Il rejoint l'unité de travail de l'appelant.
 */
@Injectable()
export class PostingSupplierReturnDesk extends SupplierReturnDesk {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly free: FreeStock,
    private readonly postings: StockPostings,
    private readonly written: SourceMovementsReader,
    private readonly variances: CostVariances,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {
    super();
  }

  ship(returnId: string, lines: readonly ReturnedPieces[]): Promise<readonly bigint[]> {
    return this.uow.run(async () => {
      await this.free.claimAll(await this.takesOf(lines));
      await this.postings.post(
        { type: SUPPLIER_RETURN_SOURCE_TYPE, id: returnId },
        lines.map(({ sku, pieces, locationId, binId }) => ({
          kind: "exit",
          reason: "supplier_return",
          itemRef: sku,
          quantity: pieces,
          place: { locationId, binId },
        })),
      );
      const left = await this.exitsOf(returnId);
      return lines.map((line) => {
        const exit = left.find((movement) => isExitOf(movement, line));
        if (exit === undefined) {
          throw new ReturnNotShippedError(returnId);
        }
        return -exit.valueMillicents;
      });
    });
  }

  settleWithCredit(returnId: string, credit: ReturnCredit): Promise<ReturnSettlement> {
    return this.uow.run(async () => {
      const perEuroMicros = credit.perEuro === null ? RATE_SCALE : microsOf(credit.perEuro);
      // Le montant entier, converti et arrondi une fois (§ 4.6).
      const creditMillicents = goodsInMillicents({
        pieces: 1,
        unitPriceMinor: credit.amountMinor,
        currencyExponent: credit.currencyExponent,
        perEuroMicros,
      });
      await this.writeGaps(returnId, creditMillicents);
      return { perEuroMicros, creditMillicents };
    });
  }

  settleWithoutCredit(returnId: string): Promise<void> {
    return this.uow.run(() => this.writeGaps(returnId, 0n));
  }

  private async writeGaps(returnId: string, creditMillicents: bigint): Promise<void> {
    const exits = await this.exitsOf(returnId);
    const gaps = creditGaps(
      exits.map(({ itemRef, delta, valueMillicents }) => ({
        sku: itemRef,
        pieces: -delta,
        valueMillicents: -valueMillicents,
      })),
      creditMillicents,
    );
    if (gaps.length > 0) {
      await this.variances.add(
        { type: SUPPLIER_RETURN_SOURCE_TYPE, id: returnId },
        gaps.map(({ sku, amountMillicents }) => ({
          id: this.ids.next(),
          itemRef: sku,
          amountMillicents,
        })),
        this.clock.now(),
      );
    }
  }

  /** @throws {ReturnNotShippedError} rien n'est sorti pour ce retour. */
  private async exitsOf(returnId: string): Promise<readonly SourceMovement[]> {
    const exits = await this.written.of({ type: SUPPLIER_RETURN_SOURCE_TYPE, id: returnId });
    if (exits.length === 0) {
      throw new ReturnNotShippedError(returnId);
    }
    return exits;
  }

  private async takesOf(lines: readonly ReturnedPieces[]): Promise<readonly StockTake[]> {
    const takes: StockTake[] = [];
    for (const locationId of new Set(lines.map((line) => line.locationId))) {
      takes.push({
        location: await requireLocation(this.locations, locationId),
        lines: lines
          .filter((line) => line.locationId === locationId)
          .map(({ binId, sku, pieces }) => ({ binId, sku, quantity: pieces })),
      });
    }
    return takes;
  }
}

function isExitOf(movement: SourceMovement, line: ReturnedPieces): boolean {
  return (
    movement.itemRef === line.sku &&
    movement.locationId === line.locationId &&
    movement.binId === line.binId
  );
}
