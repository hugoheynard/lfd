import type { HeldPurchase, PurchasePrice } from "../../../channels/purchasing/index.js";
import { ExchangeRateMissingError, PurchasePriceMissingError } from "../errors/receipt-errors.js";
import type { Counted } from "../services/receipt-imputation.js";
import { valueReceipt } from "../services/receipt-valuation.js";
import { EURO, RATE_SCALE, type ExchangeRateSnapshot } from "../value-objects/exchange-rate.js";
import type { CountedLine, ReceiptLine } from "./receipt-state.js";

/** Une ligne reçue et ce qu'elle a valu : figée à la validation. */
export interface ValuedLine extends Counted {
  readonly lineId: string;
  readonly orderItemId: string;
  readonly sku: string;
  readonly attached: boolean;
  readonly unitPriceMinor: number;
  readonly goodsMillicents: bigint;
  readonly landedMillicents: bigint;
}

export interface ValuedReceipt {
  /** Les lignes qui ont reçu au moins une pièce. */
  readonly lines: readonly ValuedLine[];
  /** Les frais que rien ne pouvait porter. */
  readonly unallocatedMillicents: bigint;
}

/** Valorise les lignes reçues, avec les prix et les frais que les achats tiennent verrouillés. */
export function valuedLines(
  lines: readonly CountedLine[],
  rates: readonly ExchangeRateSnapshot[],
  purchase: HeldPurchase,
): ValuedReceipt {
  const received = lines
    .filter((line) => line.good + line.damaged > 0)
    .map((line) => ({ line, price: priceOf(line, purchase) }));
  const valuation = valueReceipt(
    received.map(({ line, price }) => ({
      pieces: line.good + line.damaged,
      unitPriceMinor: price.unitPriceMinor,
      currencyExponent: price.currencyExponent,
      perEuroMicros: perEuro(price.currencyCode, rates),
    })),
    purchase.costs,
  );
  return {
    lines: received.map(({ line, price }, index) => ({
      lineId: line.id,
      orderItemId: line.orderItemId,
      sku: line.sku,
      attached: line.attached,
      good: line.good,
      damaged: line.damaged,
      unitPriceMinor: price.unitPriceMinor,
      goodsMillicents: valuation.lines[index]?.goodsMillicents ?? 0n,
      landedMillicents: valuation.lines[index]?.landedMillicents ?? 0n,
    })),
    unallocatedMillicents: valuation.unallocatedMillicents,
  };
}

function priceOf(line: ReceiptLine, purchase: HeldPurchase): PurchasePrice {
  const price = purchase.prices.get(line.orderItemId);
  if (price === undefined) {
    throw new PurchasePriceMissingError(line.orderItemId);
  }
  return price;
}

function perEuro(currencyCode: string, rates: readonly ExchangeRateSnapshot[]): bigint {
  if (currencyCode === EURO) {
    return RATE_SCALE;
  }
  const rate = rates.find((candidate) => candidate.currencyCode === currencyCode);
  if (rate === undefined) {
    throw new ExchangeRateMissingError([currencyCode]);
  }
  return rate.perEuroMicros;
}
