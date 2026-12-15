import { InvalidStockQuantityError } from "../../../ledger/domain/errors/ledger-errors.js";
import { itemRef, STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { DuplicateTransferSkuError } from "../errors/transfer-errors.js";
import { assertRoute } from "../services/transfer-route.js";
import { transferDay } from "../value-objects/transfer-values.js";
import type { TransferLine, TransferSnapshot } from "./transfer-state.js";

/** Ce qu'il faut pour ouvrir un brouillon. */
export interface TransferDraft {
  readonly id: string;
  readonly reference: string;
  readonly origin: StockLocation;
  readonly destination: StockLocation;
  readonly expectedArrivalOn: string | null;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
  readonly draftedAt: Date;
}

/** Un brouillon : rien n'est réservé ni pris. */
export function draftedTransfer(input: TransferDraft): TransferSnapshot {
  assertRoute(input.origin, input.destination);
  const twice = input.lines.find(
    (line, index) => input.lines.findIndex((other) => other.sku === line.sku) !== index,
  );
  if (twice !== undefined) {
    throw new DuplicateTransferSkuError(twice.sku);
  }
  return {
    id: input.id,
    reference: input.reference,
    originId: input.origin.id,
    destinationId: input.destination.id,
    status: "draft",
    expectedArrivalOn:
      input.expectedArrivalOn === null ? null : transferDay(input.expectedArrivalOn),
    receivingBinId: null,
    draftedAt: input.draftedAt,
    preparedAt: null,
    shippedAt: null,
    receivedAt: null,
    cancelledAt: null,
    lines: input.lines.map(({ sku, quantity }) => openLine(sku, quantity)),
    picks: [],
    counts: [],
    setAside: [],
  };
}

/** Une ligne demandée. @throws {InvalidItemRefError | InvalidStockQuantityError} */
export function openLine(sku: string, quantity: number): TransferLine {
  itemRef(sku);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > STOCK_QUANTITY_MAX) {
    throw new InvalidStockQuantityError(sku, quantity);
  }
  return { sku, quantity, received: null, lost: null, lossReason: null };
}
