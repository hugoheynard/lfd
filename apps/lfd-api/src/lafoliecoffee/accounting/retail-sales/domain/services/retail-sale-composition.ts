import { RetailSale } from "../entities/retail-sale.js";
import { RetailSaleWithoutRateDetailError } from "../errors/retail-sale-errors.js";
import type { RetailSaleAmounts } from "../value-objects/retail-sale-amounts.js";
import type { RetailOrder, RetailOrderBilling, RetailOrderMoney } from "./retail-order.js";

/** Ce qui fait une vente, une fois la commande jugée. */
export interface RetailSaleComposition {
  readonly id: string;
  readonly order: Pick<RetailOrder, "orderId" | "orderNumber">;
  readonly legalEntityId: string;
  readonly billing: RetailOrderBilling;
  readonly amounts: RetailSaleAmounts;
  readonly money: RetailOrderMoney;
  readonly recordedAt: Date;
  /** Qui l'enregistre à la main ; absent : elle s'enregistre seule. */
  readonly recordedByStaffId?: string;
}

/**
 * La vente d'une commande soldée, enregistrée seule ou à la main : la même
 * pièce, jugée par les mêmes égalités.
 *
 * @throws {RetailSaleWithoutRateDetailError} le solde n'a pas sa TVA par taux.
 * @throws {RetailSaleRefusedError} ce que `RetailSale.record` refuse.
 */
export function composeRetailSale(input: RetailSaleComposition): RetailSale {
  const { order, billing, money, recordedByStaffId } = input;
  if (billing.vatShares === null) {
    throw new RetailSaleWithoutRateDetailError(order.orderNumber);
  }
  return RetailSale.record({
    id: input.id,
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    legalEntityId: input.legalEntityId,
    settledOn: billing.settledOn,
    amounts: input.amounts,
    billable: { totalCents: billing.totalCents, vatShares: billing.vatShares },
    paymentAccounts: money.paymentAccounts,
    refunds: money.refunds,
    recordedAt: input.recordedAt,
    ...(recordedByStaffId === undefined ? {} : { recordedByStaffId }),
  });
}
