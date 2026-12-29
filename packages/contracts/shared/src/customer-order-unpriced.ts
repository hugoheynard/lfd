import type { CustomerOrderLineView, CustomerOrderView } from "./order.js";

/**
 * **La commande d'un client à qui nos montants ne se disent pas**
 * (`customerReadsAmounts`) : ce qu'il a commandé, pour quand et où, sans prix.
 *
 * Le contrat servi exige des nombres : ils valent zéro, plutôt qu'un champ
 * devenu `null` qui casserait un écran déjà en ligne. `settlement` dit pourquoi,
 * et l'écran affiche ses mots à la place du zéro.
 *
 * Écrite champ par champ, sans `...order` : un montant ajouté demain à la vue
 * n'atteint pas ce client.
 */
export function withoutAmounts(order: CustomerOrderView): CustomerOrderView {
  return {
    ...unpricedTotals(order),
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    settlement: order.settlement,
    requestedDeliveryDate: order.requestedDeliveryDate,
    fulfillmentMethod: order.fulfillmentMethod,
    deliveryAddressId: order.deliveryAddressId,
    deliveryAddress: order.deliveryAddress,
    pickupAddress: order.pickupAddress,
    pickupAddressId: order.pickupAddressId,
    fulfillment: order.fulfillment,
    note: order.note,
    customerLabel: order.customerLabel,
    companyId: order.companyId,
    fromSubscriptionId: order.fromSubscriptionId,
    origin: order.origin,
    placedByStaffId: order.placedByStaffId,
    recurringDeltas: order.recurringDeltas,
    placedAt: order.placedAt,
    lines: order.lines.map(unpricedLine),
    ...(order.gifts === undefined
      ? {}
      : {
          gifts: order.gifts.map((gift) => ({
            ...gift,
            unitValueMillicents: null,
            unitValueTtcCents: null,
          })),
        }),
    handoverToken: order.handoverToken,
    confirmedAt: order.confirmedAt,
    readyAt: order.readyAt,
    handedOverAt: order.handedOverAt,
    ...(order.externalOrderNumber === undefined
      ? {}
      : { externalOrderNumber: order.externalOrderNumber }),
  };
}

function unpricedTotals(order: CustomerOrderView) {
  return {
    subtotalCents: 0,
    discountCents: 0,
    discountAdjustment: null,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    deliveryFeeAdjustment: null,
    lateFeeCents: 0,
    lateFeeAdjustment: null,
    deliveryVatMode: null,
    vatCents: 0,
    vatShares: null,
    pretaxCents: 0,
    totalCents: 0,
    refundedCents: 0,
    currency: order.currency,
  };
}

function unpricedLine(line: CustomerOrderLineView): CustomerOrderLineView {
  return {
    sku: line.sku,
    productName: line.productName,
    unitPriceMillicents: 0,
    vatRate: line.vatRate,
    quantity: line.quantity,
    saleUnit: line.saleUnit,
    lineTotalCents: 0,
    pricing: null,
    allergens: line.allergens,
    ...(line.gift === true ? { gift: true as const } : {}),
    ...(line.optionChoices === undefined ? {} : { optionChoices: line.optionChoices }),
  };
}
