import type { BillingAddressPayload } from "@lfd/contracts";
import { millicentsFromCents } from "@lfd/money";

import { BilledOutsideOrderOfferedError } from "../../errors/event-order-errors.js";
import {
  ShopTillOrderNotPickupError,
  ShopTillOrderShapeError,
} from "../../errors/shop-till-order-errors.js";
import { ThirdPartySettlement } from "../../value-objects/third-party-settlement.js";
import type { OutsideSettlement } from "../../value-objects/outside-settlement.js";
import { Order } from "../order.js";
import { draftFrom, type DraftSpec } from "./priced-input.fixture.js";

/**
 * **Le lieu de règlement** (plan
 * `documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`,
 * § 4.1) : `shop_till` ne naît que d'une passation au comptoir pour un
 * particulier. Aucune des passations existantes ne le pose — une commande
 * réglée chez nous (carte) ou au compte garde un lieu `null`, et c'est ce que
 * la base reçoit.
 */

const SHOP_TILL: OutsideSettlement = { venue: "shop_till" };
const PREPAID: OutsideSettlement = { venue: "shop_till_prepaid" };
const THIRD_PARTY: OutsideSettlement = {
  venue: "third_party_app",
  app: ThirdPartySettlement.of({ appId: null, appName: "Uber Eats", orderReference: "UE-4471" }),
};

const SHOP: BillingAddressPayload = {
  label: "Boutique",
  ligne1: "1 place du Village",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

const PERSONAL: DraftSpec = {
  companyId: null,
  billedCompanyId: null,
  principal: null,
  placedByStaffId: null,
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
    pickupAddress: SHOP,
  },
  requestedDeliveryDate: null,
  note: "",
  catalogVersionId: null,
  lines: [
    {
      sku: "VIE-001",
      productName: "Croissant",
      unitPriceMillicents: millicentsFromCents(200),
      vatRate: 5.5,
      saleUnit: "piece",
      quantity: 2,
    },
  ],
  voucher: null,
  salesTerms: { document: "salesTerms", revision: null, fileId: null },
  locale: null,
};

describe("Order — le lieu de règlement", () => {
  it("une commande payée par carte n'a pas de lieu hors de chez nous", () => {
    const order = Order.draft(draftFrom(PERSONAL));
    order.payByCard("pi_1");

    expect(order.settlementVenue).toBeNull();
    expect(order.toPersistence().settlementVenue).toBeNull();
  });

  it("une commande au compte non plus", () => {
    const order = Order.draft(draftFrom(PERSONAL, { companyId: "co_1", billedCompanyId: "co_1" }));
    order.deferPayment();

    expect(order.toPersistence().settlementVenue).toBeNull();
  });

  describe("settleOutsideUs — la commande d'un particulier notée au comptoir", () => {
    const AT_COUNTER = { placedByStaffId: "stf_1" } as const;

    it("pose not_required et le lieu shop_till, sans intention de paiement", () => {
      const order = Order.draft(draftFrom(PERSONAL, AT_COUNTER), undefined, "counter");
      order.settleOutsideUs(SHOP_TILL);

      const state = order.toPersistence();
      expect(state.paymentStatus).toBe("not_required");
      expect(state.settlementVenue).toBe("shop_till");
      expect(state.stripePaymentIntentId).toBeNull();
      expect(order.settlementVenue).toBe("shop_till");
    });

    it("une commande à la caisse ne porte aucune application tierce", () => {
      const order = Order.draft(draftFrom(PERSONAL, AT_COUNTER), undefined, "counter");
      order.settleOutsideUs(SHOP_TILL);

      const state = order.toPersistence();
      expect(state.thirdPartyAppId).toBeNull();
      expect(state.thirdPartyAppName).toBeNull();
      expect(state.thirdPartyOrderReference).toBeNull();
      expect(order.settlementRegime).toBe("shop_till");
    });

    it("facturée hors de l'application : livrable, not_required, sans application", () => {
      const delivery = {
        method: "delivery",
        deliveryZoneId: "zone_1",
        deliveryAddress: SHOP,
        deliveryAddressId: null,
        pickupAddress: null,
      } as const;
      const order = Order.draft(
        draftFrom(PERSONAL, { ...AT_COUNTER, fulfillment: delivery }),
        undefined,
        "counter",
      );
      order.settleOutsideUs({ venue: "billed_outside" });

      expect(order.toPersistence()).toMatchObject({
        paymentStatus: "not_required",
        settlementVenue: "billed_outside",
        thirdPartyAppName: null,
      });
    });

    it("🔴 offerte, elle ne se facture pas aussi hors de l'application", () => {
      const offer = { nature: "goodwill", note: "Un geste", notifyCustomer: false } as const;
      const order = Order.draft(
        draftFrom(PERSONAL, { ...AT_COUNTER, offer }),
        undefined,
        "counter",
      );

      expect(() => {
        order.settleOutsideUs({ venue: "billed_outside" });
      }).toThrow(BilledOutsideOrderOfferedError);
    });

    it("prépayée en boutique : not_required, son lieu, son régime, sans application", () => {
      const order = Order.draft(draftFrom(PERSONAL, AT_COUNTER), undefined, "counter");
      order.settleOutsideUs(PREPAID);

      const state = order.toPersistence();
      expect(state.paymentStatus).toBe("not_required");
      expect(state.settlementVenue).toBe("shop_till_prepaid");
      expect(state.thirdPartyAppName).toBeNull();
      expect(order.settlementRegime).toBe("shop_till_prepaid");
    });

    it("réglée par une application tierce : son nom et sa référence partent avec le lieu", () => {
      const order = Order.draft(draftFrom(PERSONAL, AT_COUNTER), undefined, "counter");
      order.settleOutsideUs(THIRD_PARTY);

      const state = order.toPersistence();
      expect(state).toMatchObject({
        paymentStatus: "not_required",
        settlementVenue: "third_party_app",
        thirdPartyAppId: null,
        thirdPartyAppName: "Uber Eats",
        thirdPartyOrderReference: "UE-4471",
      });
      expect(order.settlementRegime).toBe("third_party_app");
    });

    it.each([PREPAID, THIRD_PARTY])(
      "déjà réglée par $venue, elle se livre (Hugo, 2026-12-29)",
      (mode) => {
        const order = Order.draft(
          draftFrom(PERSONAL, {
            ...AT_COUNTER,
            fulfillment: {
              method: "delivery",
              deliveryZoneId: "zone_1",
              deliveryAddress: SHOP,
              deliveryAddressId: null,
              pickupAddress: null,
            },
          }),
          undefined,
          "counter",
        );
        order.settleOutsideUs(mode);

        expect(order.toPersistence()).toMatchObject({
          fulfillmentMethod: "delivery",
          paymentStatus: "not_required",
          settlementVenue: mode.venue,
        });
      },
    );

    it.each([PREPAID, THIRD_PARTY])(
      "la même forme est exigée pour $venue : ni société, ni client seul",
      (mode) => {
        const company = Order.draft(
          draftFrom(PERSONAL, { ...AT_COUNTER, companyId: "co_1", billedCompanyId: "co_1" }),
          undefined,
          "counter",
        );
        expect(() => company.settleOutsideUs(mode)).toThrow(ShopTillOrderShapeError);
        const self = Order.draft(draftFrom(PERSONAL));
        expect(() => self.settleOutsideUs(mode)).toThrow(ShopTillOrderShapeError);
      },
    );

    it("refuse une commande d'une société", () => {
      const order = Order.draft(
        draftFrom(PERSONAL, { ...AT_COUNTER, companyId: "co_1", billedCompanyId: "co_1" }),
        undefined,
        "counter",
      );
      expect(() => order.settleOutsideUs(SHOP_TILL)).toThrow(ShopTillOrderShapeError);
    });

    it("refuse une saisie de l'équipe qui ne vient pas du comptoir", () => {
      const order = Order.draft(draftFrom(PERSONAL, AT_COUNTER));
      expect(() => order.settleOutsideUs(SHOP_TILL)).toThrow(ShopTillOrderShapeError);
    });

    it("refuse une commande passée par le client lui-même", () => {
      const order = Order.draft(draftFrom(PERSONAL));
      expect(() => order.settleOutsideUs(SHOP_TILL)).toThrow(ShopTillOrderShapeError);
    });

    it("refuse un règlement déjà décidé : le lieu ne se pose qu'à la passation", () => {
      const order = Order.draft(draftFrom(PERSONAL, AT_COUNTER), undefined, "counter");
      order.deferPayment();
      expect(() => order.settleOutsideUs(SHOP_TILL)).toThrow(ShopTillOrderShapeError);
    });

    it("refuse une livraison à payer au retrait", () => {
      const order = Order.draft(
        draftFrom(PERSONAL, {
          ...AT_COUNTER,
          fulfillment: {
            method: "delivery",
            deliveryZoneId: "zone_1",
            deliveryAddress: SHOP,
            deliveryAddressId: null,
            pickupAddress: null,
          },
        }),
        undefined,
        "counter",
      );
      expect(() => order.settleOutsideUs(SHOP_TILL)).toThrow(ShopTillOrderNotPickupError);
    });
  });
});
