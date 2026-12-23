import { instantToLocal } from "@lfd/contracts";

import type { IssuanceReadiness } from "../../../../invoicing/channels/readings/index.js";
import { citedOrderOf } from "../../application/card-invoice-composition.js";
import { groupedPaidOn } from "../../domain/services/card-grouped-invoice.js";
import {
  CARD_PAYMENT_MEANS,
  cardInvoiceDueOn,
  type CardInvoiceCandidate,
} from "../../domain/services/card-invoicing.js";
import { CARD_ORDER_GUARDS, guardOrders } from "../../domain/services/guarded-order-references.js";
import { simulateInvoiceDossier } from "../../domain/services/invoice-dossier.js";
import {
  invoiceRequestFromDossier,
  type OrderInvoiceRequest,
} from "../../domain/services/invoice-from-dossier.js";
import type { OneOffBuyer } from "../../manual-invoicing/domain/entities/one-off-buyer.js";
import { oneOffInvoiceBuyer } from "../../manual-invoicing/domain/services/one-off-invoice-buyer.js";
import type { RetailSale } from "../domain/entities/retail-sale.js";
import { RetailInvoiceMismatchError } from "../domain/errors/retail-invoice-errors.js";
import { retailInvoiceVat } from "../domain/services/retail-invoice-vat.js";

/** Ce que la facture d'une vente à un particulier réunit. */
export interface RetailInvoiceDraft {
  readonly id: string;
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly sale: RetailSale;
  readonly buyer: OneOffBuyer;
  /** Le livré, lu comme la facture carte le lit. */
  readonly candidate: CardInvoiceCandidate;
}

/**
 * **La demande de facture d'une vente à un particulier** : les articles livrés
 * comme sur une facture carte, les montants de la VENTE. Acquittée par carte,
 * sans arrondi : le TTC est, au centime, ce que le client a payé.
 *
 * @throws {RetailInvoiceMismatchError} le détail ne fait pas la vente.
 */
export async function retailInvoiceRequest(
  draft: RetailInvoiceDraft,
  readiness: Pick<IssuanceReadiness, "refusalsOf">,
): Promise<OrderInvoiceRequest> {
  const { id, issuedOn, candidate } = draft;
  const { legalEntityId, orderNumber, amounts } = draft.sale.toState();
  const { invoice } = simulateInvoiceDossier([candidate.frozen]);
  const vat = retailInvoiceVat(amounts, invoice.vat);
  if (vat === null) {
    throw new RetailInvoiceMismatchError(
      orderNumber,
      invoice.vat.taxableBaseCents,
      amounts.htCents,
    );
  }
  const paidDay = candidate.paidAt === null ? issuedOn : instantToLocal(candidate.paidAt).day;
  const paidOn = groupedPaidOn([paidDay], issuedOn);
  return invoiceRequestFromDossier(
    {
      id,
      legalEntityId,
      issuedOn,
      dueOn: cardInvoiceDueOn(paidOn, issuedOn),
      buyer: oneOffInvoiceBuyer(draft.buyer.toState()),
      deliveryAddressLines: null,
      orders: guardOrders([{ cited: citedOrderOf(candidate), facts: {} }], CARD_ORDER_GUARDS),
      paymentMeans: CARD_PAYMENT_MEANS,
      prepayment: { amountCents: amounts.ttcCents, paidOn, roundingCents: 0 },
      computed: { ...invoice, vat, totalCents: vat.totalCents },
    },
    readiness,
  );
}
