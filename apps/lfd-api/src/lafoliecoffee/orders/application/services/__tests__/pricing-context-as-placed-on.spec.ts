import { CanonicalPriceHistoryReader } from "../../../../catalog/domain/ports/canonical-price-history.reader.js";
import { DatedPublicPriceUnsupportedError } from "../../../domain/errors/dated-public-price.error.js";
import type { OrderContent } from "../order-content.js";
import { loadedOrRefused, type PricingRequest } from "../pricing-context.service.js";
import { pricingContextOf } from "./pricing-context.doubles.js";
import { PRICED_AT } from "./shop-cart-quoting.doubles.js";
import type { CatalogPricing } from "../../../../catalog/domain/catalog-pricing.js";

/**
 * **La variante datée du chargement** (`le-pointage-et-les-rattrapages.md`) : le panier d'un complément constaté après coup se charge comme à la
 * passation de son origine — la porte relit le tarif à cet instant, et les
 * remises de l'origine sont rejouées à la place des promotions du jour.
 */

/** La passation de l'origine : une semaine avant l'horloge de la porte. */
const PLACED_AT = new Date(PRICED_AT.getTime() - 7 * 24 * 60 * 60 * 1000);
/** Le tarif du pain à la passation ; le catalogue d'aujourd'hui le vend 200 000. */
const PRICE_AT_PLACEMENT = 150_000;

/** L'historique qui connaît le tarif d'avant, et retient l'instant demandé. */
class PastPrices extends CanonicalPriceHistoryReader {
  readonly asked: Date[] = [];
  pricingAt(at: Date): Promise<ReadonlyMap<string, CatalogPricing>> {
    this.asked.push(at);
    return Promise.resolve(
      new Map([
        [
          "PAI-001",
          { sku: "PAI-001", unitPriceMillicents: PRICE_AT_PLACEMENT, vatRatePercent: 5.5 },
        ],
      ]),
    );
  }
  startsAt(): Promise<Date | null> {
    return Promise.resolve(new Date(0));
  }
}

const PICKUP: OrderContent = {
  fulfillmentMethod: "pickup",
  deliveryAddress: null,
  deliveryAddressId: null,
  pickupAddressId: "site_labo",
  requestedDeliveryDate: null,
  note: "",
  lines: [{ sku: "PAI-001", quantity: 2 }],
};

function request(over: Partial<PricingRequest> = {}): PricingRequest {
  return {
    content: PICKUP,
    parties: {
      companyId: "co_1",
      placedByUserId: "user_client",
      placedByStaffId: "staff_1",
      buyerKind: "registered",
      exceedItemLimits: false,
      minimumsWaived: true,
    },
    revised: { lines: [], discounts: [] },
    caller: "adjustment",
    vatMethod: "line_ht",
    frozenDeliveryVatMode: "standard",
    frozenAudience: null,
    frozenDeliveryFee: null,
    offeredDelivery: true,
    negotiated: { payerCompanyId: "co_1", day: null },
    ...over,
  };
}

describe("PricingContext.loadAsPlacedOn — le panier comme à la passation de l'origine", () => {
  it("🔴 le tarif est relu à l'instant de la passation, jamais au présent", async () => {
    const history = new PastPrices();
    const { loader } = pricingContextOf({ companyStatus: "active", gate: { history } });

    const { context } = loadedOrRefused(
      await loader.loadAsPlacedOn(request(), {
        placedAt: PLACED_AT,
        tierQuantities: new Map([["PAI-001", 10]]),
      }),
    );

    expect(history.asked).toEqual([PLACED_AT]);
    expect(context.lines).toEqual([
      expect.objectContaining({
        sku: "PAI-001",
        quantity: 2,
        unitPriceMillicents: PRICE_AT_PLACEMENT,
      }),
    ]);
  });

  it("les remises de l'origine sont rejouées : le chargement les porte telles quelles", async () => {
    const { loader } = pricingContextOf({
      companyStatus: "active",
      gate: { history: new PastPrices() },
    });
    const revised = { lines: [], discounts: [] };

    const { context } = loadedOrRefused(
      await loader.loadAsPlacedOn(request({ revised }), {
        placedAt: PLACED_AT,
        tierQuantities: new Map(),
      }),
    );

    expect(context.replayed).toBe(revised);
  });

  it("🔴 un client servi au prix public est refusé, jamais scellé au prix pro", async () => {
    const history = new PastPrices();
    const { loader } = pricingContextOf({ gate: { history } });

    const loaded = await loader.loadAsPlacedOn(
      request({
        parties: {
          companyId: null,
          placedByUserId: "user_client",
          placedByStaffId: "staff_1",
          buyerKind: "registered",
          exceedItemLimits: false,
        },
      }),
      { placedAt: PLACED_AT, tierQuantities: new Map() },
    );

    expect(loaded.refusals[0]).toBeInstanceOf(DatedPublicPriceUnsupportedError);
    expect(history.asked).toEqual([]);
  });

  it("le chargement « maintenant » ne lit jamais l'historique", async () => {
    const history = new PastPrices();
    const { loader } = pricingContextOf({ companyStatus: "active", gate: { history } });

    const { context } = loadedOrRefused(
      await loader.load(request({ revised: null, caller: "checkout" })),
    );

    expect(history.asked).toEqual([]);
    expect(context.lines[0]?.unitPriceMillicents).toBe(200_000);
  });
});
