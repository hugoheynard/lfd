import { RATE_SCALE } from "../../../../receipt/domain/value-objects/exchange-rate.js";
import type { EnteredLine, EnteredReceipt } from "../../entered-receipt.js";

export const USD_RATE = 1_083_200n;

export const enteredLine = (line: Partial<EnteredLine>): EnteredLine => ({
  orderItemId: "i1",
  sku: "SKU-A",
  pieces: 10,
  goodsMillicents: 1_000_000n,
  perEuroMicros: RATE_SCALE,
  ...line,
});

export const enteredReceipt = (lines: readonly EnteredLine[], id = "r1"): EnteredReceipt => ({
  id,
  place: { locationId: "w", binId: "w-gen" },
  lines,
});
