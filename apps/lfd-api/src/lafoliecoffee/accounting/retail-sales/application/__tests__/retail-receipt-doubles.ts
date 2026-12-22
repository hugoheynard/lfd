import type { ClientNote } from "@lfd/backoffice-contracts";
import type { OrderView } from "@lfd/contracts";

import { FixedIdentities } from "../../../../../legal-entities/channels/__tests__/printable-identity-doubles.js";
import { FixedBrandLogo } from "../../../../../platform/brand/__tests__/fixed-brand-logo.js";
import { HandedOverClientNotesReader } from "../../../../delivery-notes/domain/ports/handed-over-client-notes.reader.js";
import { OrderReader, type OwnedOrder } from "../../../../orders/domain/ports/order.reader.js";
import {
  line as orderLine,
  order as orderView,
} from "../../../../orders/domain/services/__tests__/order-view.fixture.js";
import { AT_PLACEMENT } from "../../../../orders/domain/services/order-sheet.js";
import type { RetailOrder } from "../../domain/services/retail-order.js";
import { SELLER } from "../../domain/services/__tests__/retail-receipt.fixture.js";
import { RetailReceiptDocuments } from "../services/retail-receipt-documents.js";
import { retailOrder, StubRetailOrders } from "./retail-sale-doubles.js";

/** La commande d'un particulier, `usr_1` : un pain à 21,00 € TTC. */
export function ownedRetailOrder(
  over: Partial<OwnedOrder> = {},
  view: Partial<OrderView> = {},
): OwnedOrder {
  return {
    view: orderView({
      id: "ord_1",
      orderNumber: "ORD-1",
      companyId: null,
      customerLabel: "Camille Martin",
      totalCents: 2_100,
      ttcTerms: { discountCents: 0, voucherCents: 0, deliveryFeeCents: 0 },
      lines: [orderLine({ quantity: 1, unitPriceTtcCents: 2_100, lineTotalTtcCents: 2_100 })],
      ...view,
    }),
    companyId: null,
    placedByUserId: "usr_1",
    stripePaymentIntentId: null,
    clientele: "public",
    entryOrigin: null,
    loyaltyVoucherId: null,
    billedCustomer: null,
    buyerPhone: null,
    revision: AT_PLACEMENT,
    ...over,
  };
}

/** Une seule commande lisible, et le nombre de fois où on l'a lue. */
export class OneOrder extends OrderReader {
  reads = 0;

  constructor(private readonly owned: OwnedOrder | null) {
    super();
  }

  findById(): Promise<OwnedOrder | null> {
    this.reads += 1;
    return Promise.resolve(this.owned);
  }

  listPersonal() {
    return Promise.reject(new Error("non utilisé"));
  }
  findAuthorByReference() {
    return Promise.reject(new Error("non utilisé"));
  }
  findForPacking() {
    return Promise.reject(new Error("non utilisé"));
  }
  listForProduction() {
    return Promise.reject(new Error("non utilisé"));
  }
}

export class FixedClientNotes extends HandedOverClientNotesReader {
  reads = 0;

  constructor(private readonly notes: readonly ClientNote[] = []) {
    super();
  }

  notesOf(): Promise<readonly ClientNote[]> {
    this.reads += 1;
    return Promise.resolve(this.notes);
  }
}

export function receiptDocuments(
  over: {
    readonly order?: RetailOrder;
    readonly notes?: FixedClientNotes;
    readonly identities?: FixedIdentities;
  } = {},
): RetailReceiptDocuments {
  return new RetailReceiptDocuments(
    new StubRetailOrders(over.order ?? retailOrder()),
    over.notes ?? new FixedClientNotes(),
    over.identities ?? new FixedIdentities(SELLER),
    new FixedBrandLogo(),
  );
}
