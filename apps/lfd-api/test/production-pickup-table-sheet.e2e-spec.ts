/**
 * E2E du **téléphone et du règlement figés à l'arrêt** pour le tableau des
 * retraits particuliers (`documentation/fournil/dossier-prod-du-jour.md`) :
 * une commande d'un particulier notée au comptoir passe au fournil avec le
 * téléphone de l'acheteur et ce que le comptoir doit encaisser, et une ligne
 * figée avant les colonnes se relit sans rien deviner.
 */
import type { CreatedPickupResponse } from "@lfd/contracts";
import type {
  AdminOrderEstimateView,
  CounterParticularPlacedOrderResponse,
} from "@lfd/backoffice-contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { Prisma } from "../src/platform/database/client/client.js";
import { ProductionDayRepository } from "../src/production/day/domain/ports/production-day.repository.js";
import { ServiceDay } from "../src/production/day/domain/value-objects/service-day.value-object.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import {
  CROISSANT,
  SERVICE_DAY,
  STAFF,
  bootstrapProductionDay,
  closePlan,
} from "./production-day-fixture.js";

const ROUTE = "/admin/counter/particular-orders";

let ctx: E2eContext;

beforeAll(async () => {
  ({ ctx } = await bootstrapProductionDay());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  ctx.app.get(PricingMaterialsCache).invalidate();
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(STAFF);

async function pickupSite(): Promise<string> {
  const site = jsonBody<CreatedPickupResponse>(
    await staff()
      .post("/admin/pickup-addresses")
      .set(INTENT_KEY, freshIntent())
      .send({
        label: "Boutique Centre",
        ligne1: "5 rue du Four",
        ligne2: "",
        codePostal: "75002",
        ville: "Paris",
        pays: "France",
        discounts: { b2b: null, b2c: null },
      })
      .expect(201),
  ).id;
  await ctx.prisma.$executeRawUnsafe("SELECT public.bascule_des_promotions()");
  ctx.app.get(PricingMaterialsCache).invalidate();
  return site;
}

/** Une commande d'un particulier notée au comptoir, sous ce règlement. */
async function placedAtCounter(
  site: string,
  buyer: { readonly sub: string; readonly phone: string },
  settlement: Readonly<Record<string, unknown>>,
): Promise<string> {
  const particular = await createUser(ctx.prisma, { auth0Sub: buyer.sub, phone: buyer.phone });
  const basket = {
    buyerUserId: particular.id,
    settlement,
    fulfillmentMethod: "pickup",
    pickupAddressId: site,
    requestedDeliveryDate: SERVICE_DAY,
    requestedWindow: { start: "09:00", end: "10:00" },
    note: "",
    lines: [{ sku: CROISSANT, quantity: 2 }],
  };
  const seen = jsonBody<AdminOrderEstimateView>(
    await staff().post(`${ROUTE}/estimate`).send(basket).expect(200),
  );
  return jsonBody<CounterParticularPlacedOrderResponse>(
    await staff()
      .post(ROUTE)
      .set(INTENT_KEY, freshIntent())
      .send({ ...basket, expectedTotalCents: seen.amounts?.totalCents })
      .expect(201),
  ).id;
}

async function frozenSheets(): Promise<
  ReadonlyMap<string, { readonly customerPhone?: string; readonly settlement?: unknown }>
> {
  const day = await ctx.app.get(ProductionDayRepository).load(ServiceDay.of(SERVICE_DAY));
  return new Map(day.orders.map((order) => [order.orderId, order.sheetDetails ?? {}]));
}

describe("l'arrêt fige le téléphone et le règlement d'un retrait particulier", () => {
  it("à régler à la boutique, et prépayé par une application avec sa référence", async () => {
    const site = await pickupSite();
    const toCollect = await placedAtCounter(
      site,
      { sub: "auth0|retrait-a-regler", phone: "06 12 34 56 78" },
      { venue: "shop_till" },
    );
    const thirdParty = await placedAtCounter(
      site,
      { sub: "auth0|retrait-weezevent", phone: "" },
      { venue: "third_party_app", appName: "Weezevent", orderReference: "8841" },
    );
    await closePlan(ctx);
    await ctx.drain();

    const sheets = await frozenSheets();
    expect(sheets.get(toCollect)).toMatchObject({
      customerPhone: "06 12 34 56 78",
      settlement: { kind: "to_collect", label: "À régler" },
    });
    // Personne n'a de téléphone : `""`, jamais un numéro inventé.
    expect(sheets.get(thirdParty)).toMatchObject({
      customerPhone: "",
      settlement: { kind: "prepaid", label: "Prépayé Weezevent n° 8841" },
    });
  });

  it('une ligne figée avant les colonnes se relit `""` et `null`', async () => {
    const site = await pickupSite();
    const orderId = await placedAtCounter(
      site,
      { sub: "auth0|retrait-avant", phone: "06 98 76 45 67" },
      { venue: "shop_till_prepaid" },
    );
    await closePlan(ctx);
    await ctx.drain();
    // Ce qu'aucun geste ne produit plus : une ligne figée par le binaire d'avant.
    await ctx.prisma.productionOrder.updateMany({
      where: { serviceDay: SERVICE_DAY },
      data: { sheetCustomerPhone: null, sheetSettlement: Prisma.DbNull },
    });

    expect((await frozenSheets()).get(orderId)).toMatchObject({
      customerPhone: "",
      settlement: null,
    });
  });
});
