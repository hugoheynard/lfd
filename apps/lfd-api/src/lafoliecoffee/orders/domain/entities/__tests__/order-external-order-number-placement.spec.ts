import type { BillingAddressPayload } from "@lfd/contracts";
import { millicentsFromCents } from "@lfd/money";

import {
  ExternalOrderNumberNotAcceptedError,
  InvalidExternalOrderNumberError,
} from "../../errors/external-order-number-errors.js";
import { ExternalOrderNumber } from "../../value-objects/external-order-number.js";
import type { OrderLineInput } from "../../value-objects/order-line.js";
import { Order, type DraftOrderInput } from "../order.js";
import type { PricedDraftInput } from "../order-priced-draft.js";
import { draftFrom } from "./priced-input.fixture.js";
import { bread, SUPPLEMENT_ORIGIN, supplementDraft } from "./supplement-origin.fixture.js";

/**
 * **La référence de commande du client, jugée à la passation** (§ 2) et
 * **reprise par une commande qui naît d'une autre** (§ 2). Les jours ne sont
 * comparés qu'entre eux.
 */

const SHOP: BillingAddressPayload = {
  label: "Chalet A",
  ligne1: "1 route du Fornet",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

const PICKUP: DraftOrderInput["fulfillment"] = {
  method: "pickup",
  deliveryZoneId: null,
  deliveryAddress: null,
  deliveryAddressId: null,
  pickupAddress: { ...SHOP, siteId: "site_village" },
};

const LINE: OrderLineInput = {
  sku: "VIE-001",
  productName: "Croissant",
  unitPriceMillicents: millicentsFromCents(200),
  vatRate: 5.5,
  saleUnit: "piece",
  quantity: 3,
};

function input(): PricedDraftInput {
  return draftFrom({
    companyId: "co_chalet_a",
    billedCompanyId: "co_principal",
    principal: null,
    placedByStaffId: null,
    buyerKind: "registered",
    agreed: {
      window: { value: null, source: "default" },
      contact: { value: null, source: "default" },
      signatureRequired: { value: false, source: "default" },
    },
    placedByUserId: "usr_1",
    fulfillment: PICKUP,
    requestedDeliveryDate: new Date("2026-11-10T00:00:00.000Z"),
    note: "",
    catalogVersionId: null,
    lines: [LINE],
    promotions: [],
    lateFee: null,
    voucher: null,
    salesTerms: { document: "salesTermsPro", revision: null, fileId: null },
    locale: null,
  });
}

function placed(order: Order): ReturnType<Order["toPersistence"]> {
  order.deferPayment();
  return order.toPersistence();
}

describe("Order.takeExternalOrderNumber — la référence à la passation (§ 2)", () => {
  it("réglage coché : la référence rognée est écrite avec la commande", () => {
    const order = Order.draft(input());
    order.takeExternalOrderNumber(" PO-2026-0778 ", true);

    expect(placed(order).externalOrderNumber).toBe("PO-2026-0778");
  });

  it("réglage coché, champ vide : la commande passe sans référence", () => {
    const order = Order.draft(input());
    order.takeExternalOrderNumber("", true);

    expect(placed(order).externalOrderNumber).toBeNull();
  });

  it("réglage décoché, référence envoyée : refusée plutôt que perdue en silence", () => {
    expect(() => {
      Order.draft(input()).takeExternalOrderNumber("PO-778", false);
    }).toThrow(ExternalOrderNumberNotAcceptedError);
  });

  it("réglage décoché, rien d'envoyé : la commande passe comme avant", () => {
    const order = Order.draft(input());
    order.takeExternalOrderNumber(undefined, false);

    expect(placed(order).externalOrderNumber).toBeNull();
  });

  it("une référence mal formée est refusée, même réglage coché", () => {
    expect(() => {
      Order.draft(input()).takeExternalOrderNumber("A".repeat(51), true);
    }).toThrow(InvalidExternalOrderNumberError);
  });

  it("une commande jamais jugée n'en porte pas", () => {
    expect(placed(Order.draft(input())).externalOrderNumber).toBeNull();
  });
});

describe("La référence reprise d'une commande d'origine (§ 2)", () => {
  it("le reliquat transformé reprend celle de l'origine, sans rejuger le réglage", () => {
    const order = Order.draft(input());
    order.inheritExternalOrderNumber(ExternalOrderNumber.stored("PO-778"));

    expect(placed(order).externalOrderNumber).toBe("PO-778");
  });

  it("le complément reprend celle de l'origine", () => {
    const order = Order.supplement(supplementDraft([bread(2)]), {
      ...SUPPLEMENT_ORIGIN,
      externalOrderNumber: ExternalOrderNumber.stored("PO-778"),
    });

    expect(order.toPersistence().externalOrderNumber).toBe("PO-778");
  });

  it("le complément d'une origine sans référence n'en porte pas", () => {
    const order = Order.supplement(supplementDraft([bread(2)]), SUPPLEMENT_ORIGIN);

    expect(order.toPersistence().externalOrderNumber).toBeNull();
  });
});
