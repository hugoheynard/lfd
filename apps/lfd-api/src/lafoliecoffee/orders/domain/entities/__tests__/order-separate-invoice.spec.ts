import type { BillingAddressPayload } from "@lfd/contracts";
import { millicentsFromCents } from "@lfd/money";

import {
  InvoiceSeparationPayerOnQuoteError,
  SeparateInvoiceAtEntryRefusedError,
} from "../../errors/invoice-separation-errors.js";
import { PRIVATE_PAYER, type PayerCommitmentTerms } from "../../services/budget-commitment-rule.js";
import { IN_HOUSE_ORDER_REASON } from "../../value-objects/order-offer.js";
import { Order } from "../order.js";
import type { PricedDraftInput } from "../order-priced-draft.js";
import { draftFrom } from "./priced-input.fixture.js";
import { bread, supplementDraft, SUPPLEMENT_ORIGIN } from "./supplement-origin.fixture.js";

/**
 * **La facture à part à la naissance d'une commande** : demandée à la saisie,
 * ou reprise de l'origine par un complément et par un reliquat. Les jours ne
 * sont comparés qu'entre eux.
 */

const SHOP: BillingAddressPayload = {
  label: "Labo",
  ligne1: "1 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

const ON_QUOTE: PayerCommitmentTerms = {
  kind: "public",
  commitmentRequired: true,
  serviceCodeRequired: false,
  defaultServiceCode: "",
  timing: "on_period_quote",
};

function input(): PricedDraftInput {
  return draftFrom({
    companyId: "co_1",
    billedCompanyId: "co_1",
    principal: null,
    placedByStaffId: "staff_1",
    buyerKind: "registered",
    agreed: {
      window: { value: null, source: "default" },
      contact: { value: null, source: "default" },
      signatureRequired: { value: false, source: "default" },
    },
    placedByUserId: "usr_1",
    fulfillment: {
      method: "pickup",
      deliveryZoneId: null,
      deliveryAddress: null,
      deliveryAddressId: null,
      pickupAddress: { ...SHOP, siteId: "site_village" },
    },
    requestedDeliveryDate: new Date("2026-11-10T00:00:00.000Z"),
    note: "",
    catalogVersionId: null,
    lines: [
      {
        sku: "VIE-001",
        productName: "Croissant",
        unitPriceMillicents: millicentsFromCents(200),
        vatRate: 5.5,
        saleUnit: "piece",
        quantity: 3,
      },
    ],
    promotions: [],
    lateFee: null,
    voucher: null,
    salesTerms: { document: "salesTermsPro", revision: null, fileId: null },
    locale: null,
  });
}

function markOf(order: Order) {
  order.deferPayment();
  return order.toPersistence().separateInvoice;
}

describe("Order — la facture à part à la passation", () => {
  it("demandée à la saisie, au compte : la commande fera sa propre facture", () => {
    const order = Order.draft(input());

    order.separateInvoice(true, PRIVATE_PAYER);

    expect(markOf(order)).toEqual({ kind: "own" });
  });

  it("non demandée : aucune marque", () => {
    expect(markOf(Order.draft(input()))).toBeUndefined();
  });

  it("refuse une commande qui n'est pas au compte, celle d'un restaurant, et un payeur sur devis", () => {
    expect(() => {
      Order.draft(input()).separateInvoice(false, PRIVATE_PAYER);
    }).toThrow(SeparateInvoiceAtEntryRefusedError);
    expect(() => {
      Order.draft({ ...input(), offer: IN_HOUSE_ORDER_REASON }).separateInvoice(
        true,
        PRIVATE_PAYER,
      );
    }).toThrow(/un de nos restaurants/u);
    expect(() => {
      Order.draft(input()).separateInvoice(true, ON_QUOTE);
    }).toThrow(InvoiceSeparationPayerOnQuoteError);
  });

  it("le complément partage la facture à part de son origine", () => {
    const order = Order.supplement(supplementDraft([bread(2)]), {
      ...SUPPLEMENT_ORIGIN,
      separateInvoiceOrderId: "o_origin",
    });

    expect(order.toPersistence().separateInvoice).toEqual({ kind: "with", orderId: "o_origin" });
  });

  it("un reliquat transformé reprend la marque au compte, pas réglé par lien", () => {
    const onAccount = Order.draft(input());
    onAccount.inheritSeparateInvoice("o_origin", true);
    const byLink = Order.draft(input());
    byLink.inheritSeparateInvoice("o_origin", false);

    expect(markOf(onAccount)).toEqual({ kind: "with", orderId: "o_origin" });
    expect(markOf(byLink)).toBeUndefined();
  });
});
