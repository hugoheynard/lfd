import type { BusinessError } from "../../../../../platform/shared/errors/app-error.js";
import { isBillable } from "../../../domain/services/invoice-billability.js";
import { simulateInvoiceDossier } from "../../../domain/services/invoice-dossier.js";
import type { FrozenInvoiceOrder } from "../../../domain/services/invoice-dossier.types.js";
import {
  PastRetailSaleCancelledError,
  PastRetailSaleForProOrderError,
  PastRetailSaleFullyRefundedError,
  PastRetailSaleMoneyMismatchError,
  PastRetailSaleNotDeducibleError,
  PastRetailSaleNothingDeliveredError,
  PastRetailSaleNotPaidOnlineError,
  PastRetailSaleRefundPendingError,
  PastRetailSaleUnpaidError,
  PastRetailSaleUnsettledError,
} from "../errors/past-retail-sale-errors.js";
import {
  RetailSaleMoneyMismatchError,
  RetailSaleRefundPendingError,
} from "../errors/retail-sale-errors.js";
import { RetailSaleAmounts } from "../value-objects/retail-sale-amounts.js";
import {
  paidForDelivery,
  retailOrderStanding,
  type NoRetailSaleCause,
  type RetailOrder,
  type RetailOrderBilling,
  type RetailOrderMoney,
} from "./retail-order.js";

/** Le refus de chaque cause : celles de l'enregistrement automatique, dites pour un geste. */
const REFUSALS: Readonly<Record<NoRetailSaleCause, new (orderNumber: string) => BusinessError>> = {
  pro_order: PastRetailSaleForProOrderError,
  cancelled: PastRetailSaleCancelledError,
  not_paid_online: PastRetailSaleNotPaidOnlineError,
  unpaid: PastRetailSaleUnpaidError,
  unsettled: PastRetailSaleUnsettledError,
  nothing_delivered: PastRetailSaleNothingDeliveredError,
};

/**
 * Le solde d'une commande qui est bien une vente en ligne à un particulier,
 * jugée par la règle de l'enregistrement automatique.
 *
 * @throws {BusinessError} la cause, nommée.
 */
export function settledBillingOf(order: RetailOrder): RetailOrderBilling {
  const standing = retailOrderStanding(order);
  if (standing.kind !== "settled") {
    throw new REFUSALS[standing.cause](order.orderNumber);
  }
  return standing.billing;
}

/**
 * L'argent tombe juste et tout n'est pas remboursé — l'égalité même de
 * l'enregistrement automatique (`paidForDelivery`). Seuls les mots changent :
 * les siens promettent que la vente s'enregistrera seule, ce qui est faux d'une
 * commande d'avant la date de départ.
 *
 * @throws {PastRetailSaleRefundPendingError}
 * @throws {PastRetailSaleMoneyMismatchError}
 * @throws {PastRetailSaleFullyRefundedError}
 */
export function assertPaidForDelivery(
  order: Pick<RetailOrder, "orderNumber">,
  billing: RetailOrderBilling,
  money: RetailOrderMoney,
): void {
  if (!paidOrRefusal(order, billing, money)) {
    throw new PastRetailSaleFullyRefundedError(order.orderNumber);
  }
}

function paidOrRefusal(
  order: Pick<RetailOrder, "orderNumber">,
  billing: RetailOrderBilling,
  money: RetailOrderMoney,
): boolean {
  try {
    return paidForDelivery(order, billing, money);
  } catch (error: unknown) {
    if (error instanceof RetailSaleRefundPendingError) {
      throw new PastRetailSaleRefundPendingError(order.orderNumber);
    }
    if (error instanceof RetailSaleMoneyMismatchError) {
      throw new PastRetailSaleMoneyMismatchError(
        order.orderNumber,
        money.chargedCents - money.adjustmentRefundedCents,
        billing.totalCents,
      );
    }
    throw error;
  }
}

/**
 * **Les montants par taux d'une commande qui ne les a pas figés** (`line_ht`,
 * passée avant le 2026-10-27), par le calcul de la facture carte sur ce qu'elle
 * a figé. Acceptés seulement s'ils redonnent, au centime, le solde et la TVA de
 * chacun de ses taux : une vente ne s'approche pas.
 *
 * @throws {PastRetailSaleNotDeducibleError}
 */
export function deducedAmountsOf(
  orderNumber: string,
  frozen: FrozenInvoiceOrder,
  billing: RetailOrderBilling,
): RetailSaleAmounts {
  if (billing.vatShares === null || !isBillable(frozen)) {
    throw new PastRetailSaleNotDeducibleError(orderNumber);
  }
  const { categories } = simulateInvoiceDossier([frozen]).invoice.vat;
  const amounts = RetailSaleAmounts.of(
    categories.map((category) => ({
      rate: category.rate,
      htCents: category.taxableBaseCents,
      vatCents: category.vatCents,
      ttcCents: category.taxableBaseCents + category.vatCents,
    })),
  );
  if (
    amounts.ttcCents !== billing.totalCents ||
    amounts.vatDifferingFrom(billing.vatShares) !== null
  ) {
    throw new PastRetailSaleNotDeducibleError(orderNumber);
  }
  return amounts;
}
