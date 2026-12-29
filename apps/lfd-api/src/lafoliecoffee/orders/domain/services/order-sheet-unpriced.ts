import type { ClientSheetLine, SheetMoney } from "@lfd/contracts";

/**
 * **La feuille d'un client à qui nos montants ne se disent pas**
 * (`customerReadsAmounts`). Le contrat exige des nombres : ils sont à zéro, et
 * ni remise, ni port, ni ventilation ne subsiste. Un rendu qui oublierait le
 * régime montrerait zéro, jamais notre prix.
 */
export function unpricedMoneyOf(money: SheetMoney): SheetMoney {
  return {
    subtotalCents: 0,
    discountCents: 0,
    discountAdjustment: null,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    lateFeeCents: 0,
    vatCents: 0,
    vatShares: null,
    pretaxCents: 0,
    totalCents: 0,
    currency: money.currency,
    settlement: money.settlement,
  };
}

/** L'article et sa quantité, sans prix ni mention de prix. */
export function unpricedClientLineOf(line: ClientSheetLine): ClientSheetLine {
  return {
    sku: line.sku,
    productName: line.productName,
    quantity: line.quantity,
    ...(line.saleUnit === undefined ? {} : { saleUnit: line.saleUnit }),
    unitPriceMillicents: 0,
    vatRate: line.vatRate,
    lineTotalCents: 0,
    unitPriceTtcCents: null,
    lineTotalTtcCents: null,
    priceLabels: [],
  };
}
