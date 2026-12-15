import type { BillingAddressPayload, CartAdjustment } from "@lfd/contracts";
import { millicentsFromCents } from "@lfd/money";

import { OfferedDeliveryChargedError } from "../../errors/offered-delivery-errors.js";
import {
  OfferedSupplementWithoutValueError,
  SupplementNothingToBillError,
  SupplementWithoutDayError,
  SupplementWithoutStaffError,
} from "../../errors/supplement-order-errors.js";
import { ensureSupplyFits } from "../../services/order-supply-rules.js";
import { BudgetCommitment } from "../../value-objects/budget-commitment.js";
import type { OrderLineInput } from "../../value-objects/order-line.js";
import { IN_HOUSE_ORDER_REASON, type OrderOfferReason } from "../../value-objects/order-offer.js";
import {
  AFTER_THE_FACT_SUPPLY,
  goesThroughWorkshop,
  supplyMarkOf,
  takenFromShelf,
} from "../../value-objects/order-supply.js";
import { Order } from "../order.js";
import type { SupplementDraftInput, SupplementOrigin } from "../order-supplement.js";
import { basketOf } from "./priced-input.fixture.js";

/**
 * **La fabrique d'un complément constaté après coup**
 * (`le-pointage-et-les-rattrapages.md`) : la seule qui pose
 * `after_the_fact`. L'identité recopiée de l'origine, le port offert, le
 * règlement différé, un total strictement positif.
 *
 * La journée de l'origine n'est comparée qu'à elle-même : l'agrégat ne lit
 * aucune horloge (exception étroite du CLAUDE.md § 5).
 */

const ADDRESS: BillingAddressPayload = {
  label: "",
  ligne1: "2 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

const ORIGIN_DAY = new Date("2026-11-20T00:00:00.000Z");

const ORIGIN: SupplementOrigin = {
  companyId: "co_site",
  billedCompanyId: "co_principal",
  principal: { companyId: "co_principal", seesAmount: true },
  placedByUserId: "usr_buyer",
  buyerKind: "registered",
  fulfillment: {
    method: "delivery",
    deliveryZoneId: "zone_1",
    deliveryAddress: ADDRESS,
    deliveryAddressId: "addr_1",
    pickupAddress: null,
  },
  agreed: {
    window: { value: null, source: "default" },
    contact: { value: null, source: "default" },
    signatureRequired: { value: false, source: "default" },
  },
  requestedDeliveryDate: ORIGIN_DAY,
  salesTerms: { document: "salesTermsPro", revision: 3, fileId: "file_cgv" },
  budgetCommitment: BudgetCommitment.stored("EJ-42", "SERV-1"),
  externalOrderNumber: null,
};

const CROISSANT: OrderLineInput = {
  sku: "VIE-001",
  productName: "Croissant",
  unitPriceMillicents: millicentsFromCents(200),
  vatRate: 5.5,
  saleUnit: "piece",
  quantity: 2,
};

/** Le panier chargé : la route de l'origine, au seuil du franco à 0 (le port offert). */
function input(
  lines: readonly OrderLineInput[] = [CROISSANT],
  fee: CartAdjustment = { mode: "amount", cents: 1_200 },
  threshold: number | null = 0,
): SupplementDraftInput {
  return {
    placedByStaffId: "staff_constat",
    pricing: {
      context: basketOf(
        {
          ...ORIGIN,
          placedByStaffId: "staff_constat",
          note: "",
          catalogVersionId: null,
          voucher: null,
          locale: null,
        },
        { lines, deliveryFee: fee, freeDeliveryThresholdCents: threshold },
      ),
      handoverAt: null,
      verdicts: { lateFee: null },
    },
  };
}

describe("Order.supplement — le complément constaté après coup", () => {
  it("🔴 porte after_the_fact, le port offert, le règlement différé et l'identité de l'origine", () => {
    const order = Order.supplement(input(), ORIGIN);

    const state = order.toPersistence();
    expect(state).toMatchObject({
      supply: "after_the_fact",
      entryShortcut: null,
      entryOrigin: null,
      deliveryOffered: true,
      deliveryFeeCents: 0,
      paymentStatus: "not_required",
      companyId: "co_site",
      billedCompanyId: "co_principal",
      principalCompanyId: "co_principal",
      placedByUserId: "usr_buyer",
      placedByStaffId: "staff_constat",
      requestedDeliveryDate: ORIGIN_DAY,
      budgetCommitmentNumber: "EJ-42",
      budgetCommitmentServiceCode: "SERV-1",
      locale: null,
      note: "",
      salesTerms: ORIGIN.salesTerms,
    });
    expect(state.totalCents).toBeGreaterThan(0);
    expect(order.settlementRegime).toBe("account");
  });

  it("refuse un panier qui facturerait un port (aucun franco à 0)", () => {
    expect(() =>
      Order.supplement(input([CROISSANT], { mode: "amount", cents: 1_200 }, null), ORIGIN),
    ).toThrow(OfferedDeliveryChargedError);
  });

  it("refuse un total nul : il ne facturerait rien", () => {
    expect(() =>
      Order.supplement(input([{ ...CROISSANT, unitPriceMillicents: 0 }]), ORIGIN),
    ).toThrow(SupplementNothingToBillError);
  });
});

describe("Order.gestureSupplement — le complément d'un geste commercial", () => {
  it("🔴 des articles offerts : un total nul, voulu au compte (une vente à zéro)", () => {
    const order = Order.gestureSupplement(
      input([{ ...CROISSANT, unitPriceMillicents: 0 }]),
      ORIGIN,
    );

    expect(order.totalCents).toBe(0);
    expect(order.settlementRegime).toBe("account");
  });
});

describe("Order.offeredSupplement — le complément d'une offerte ou d'une interne", () => {
  const TASTING: OrderOfferReason = {
    nature: "tasting",
    note: "Dégustation chez le client",
    notifyCustomer: false,
  };

  it.each([
    ["offerte", TASTING, "offered"],
    ["interne", IN_HOUSE_ORDER_REASON, "in_house"],
  ] as const)(
    "🔴 une origine %s : l'offre recopiée, un total nul, la valeur de ce qui est parti",
    (_label, reason, regime) => {
      const paid = Order.supplement(input(), ORIGIN).toPersistence();

      const order = Order.offeredSupplement(input(), ORIGIN, reason);

      const state = order.toPersistence();
      expect(state).toMatchObject({
        supply: "after_the_fact",
        deliveryOffered: true,
        paymentStatus: "not_required",
        intendedSettlement: null,
        subtotalCents: paid.subtotalCents,
        vatCents: 0,
        vatShares: [],
        totalCents: 0,
        budgetCommitmentNumber: "EJ-42",
      });
      // Les cinq colonnes que `orders_offer_together` exige ensemble.
      expect(state.offer).toEqual({
        reason,
        value: {
          totalCents: paid.totalCents,
          htCents: paid.totalCents - paid.vatCents,
          vatCents: paid.vatCents,
          vatShares: paid.vatShares,
        },
      });
      expect(order.settlementRegime).toBe(regime);
    },
  );

  it("refuse un complément qui ne vaut rien", () => {
    expect(() =>
      Order.offeredSupplement(input([{ ...CROISSANT, unitPriceMillicents: 0 }]), ORIGIN, TASTING),
    ).toThrow(OfferedSupplementWithoutValueError);
  });

  it("refuse, comme le complément payant, un port facturé", () => {
    expect(() =>
      Order.offeredSupplement(
        input([CROISSANT], { mode: "amount", cents: 1_200 }, null),
        ORIGIN,
        TASTING,
      ),
    ).toThrow(OfferedDeliveryChargedError);
  });
});

describe("la marque after_the_fact", () => {
  it("🔴 sans équipe ou sans journée, l'agrégat refuse", () => {
    const fulfillment = ORIGIN.fulfillment;

    expect(() => ensureSupplyFits(AFTER_THE_FACT_SUPPLY, fulfillment, ORIGIN_DAY, null)).toThrow(
      SupplementWithoutStaffError,
    );
    expect(() => ensureSupplyFits(AFTER_THE_FACT_SUPPLY, fulfillment, null, "staff_1")).toThrow(
      SupplementWithoutDayError,
    );
    expect(() =>
      ensureSupplyFits(AFTER_THE_FACT_SUPPLY, fulfillment, ORIGIN_DAY, "staff_1"),
    ).not.toThrow();
  });

  it("une livraison passée n'est pas un « retrait d'aujourd'hui » : la règle de la vitrine ne s'y applique pas", () => {
    expect(() =>
      ensureSupplyFits(AFTER_THE_FACT_SUPPLY, ORIGIN.fulfillment, ORIGIN_DAY, "staff_1"),
    ).not.toThrow();
  });

  it("la marque ne porte ni raccourci, et n'est ni prise à la vitrine ni à l'atelier", () => {
    expect(supplyMarkOf(AFTER_THE_FACT_SUPPLY, null, "site_1")).toEqual({
      supply: "after_the_fact",
      entryShortcut: null,
      entryOrigin: null,
      shelfSiteId: null,
    });
    expect(takenFromShelf("after_the_fact")).toBe(false);
    expect(goesThroughWorkshop("after_the_fact")).toBe(false);
    expect(takenFromShelf("shelf")).toBe(true);
    expect(goesThroughWorkshop("planned")).toBe(true);
    expect(goesThroughWorkshop("shelf")).toBe(false);
  });
});
