import type { ShopQuoteLineView, ShopQuoteView } from '@lfd/contracts';

/** La ligne offerte, telle que le devis la rend. */
export function giftQuoteLine(quantity: number): ShopQuoteLineView {
  return {
    sku: 'CID-001',
    quantity,
    saleUnit: 'piece',
    unitPriceMillicents: 0,
    lineTotalCents: 0,
    lineTotalTtcCents: 0,
    vatRatePercent: 20,
    gift: true,
  };
}

/** Un devis de croissants, avec `gifts` pièces offertes (aucune ligne à zéro). */
export function quoteWithGifts(quantity: number, gifts: number): ShopQuoteView {
  return {
    lines: [
      {
        sku: 'VIE-001',
        quantity,
        saleUnit: 'piece',
        unitPriceMillicents: 140_000,
        lineTotalCents: 280,
        lineTotalTtcCents: 296,
        vatRatePercent: 5.5,
      },
      ...(gifts === 0 ? [] : [giftQuoteLine(gifts)]),
    ],
    subtotalHtCents: 280,
    discountCents: 0,
    discountAdjustment: null,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    deliveryVatMode: 'standard',
    vat: [{ rate: 5.5, amountCents: 16 }],
    pretaxCents: 280,
    totalCents: 296,
  };
}
