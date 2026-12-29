/**
 * **Une commande facturée hors de l'application, pour les suites e2e** — PROVISOIRE
 * jusqu'à ce qu'une passation sache la créer
 * (`documentation/evenements/plan-bons-de-commande.md`, § 5.1, E3b).
 *
 * Aucune route ne la crée : elle est passée par le vrai comptoir, réglée par une
 * application tierce — le lieu le plus proche : ni montant à encaisser, ni e-mail,
 * livrable —, puis son lieu seul est réécrit. La base fige ce lieu après la
 * passation (`orders_settlement_venue_frozen`) : les déclencheurs sont suspendus le
 * temps de CETTE écriture, dans sa transaction. Les CHECK, eux, jugent la ligne.
 *
 * Ce fichier n'est pas une suite (`.ts`, pas `.e2e-spec.ts`).
 */
import type { CreatedPickupResponse } from "@lfd/contracts";
import type {
  AdminOrderEstimateView,
  CounterParticularPlacedOrderResponse,
} from "@lfd/backoffice-contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const COUNTER = "/admin/counter/particular-orders";
export const OUTSIDE_SKU = "VIE-001-1";

/** Où la buvette de l'événement se fait livrer. */
const ADDRESS = {
  label: "",
  ligne1: "1 rue des Lilas",
  ligne2: "",
  codePostal: "75002",
  ville: "Paris",
  pays: "France",
};

/** Le point de retrait, la zone livrée, et la livraison ouverte à l'équipe. */
export async function counterReady(ctx: E2eContext, sub = E2E_STAFF_SUB): Promise<string> {
  const staff = ctx.asSub(sub);
  const site = jsonBody<CreatedPickupResponse>(
    await staff
      .post("/admin/pickup-addresses")
      .set(INTENT_KEY, freshIntent())
      .send({ ...ADDRESS, label: "La Boutique", discounts: { b2b: null, b2c: null } })
      .expect(201),
  ).id;
  await staff
    .post("/admin/delivery-zones")
    .set(INTENT_KEY, freshIntent())
    .send({ label: "Paris", postalPrefixes: ["75"], fee: { mode: "amount", cents: 800 } })
    .expect(201);
  await staff
    .patch("/admin/delivery-availability")
    .send({ openToB2c: false, openToB2cStaff: true })
    .expect(204);
  await ctx.prisma.$executeRawUnsafe("SELECT public.bascule_des_promotions()");
  ctx.app.get(PricingMaterialsCache).invalidate();
  return site;
}

/** Ce qu'une suite choisit de la commande. */
export interface OutsideOrderSeed {
  readonly buyerUserId: string;
  /** Le point de {@link counterReady}. */
  readonly site: string;
  readonly day: string;
  readonly method: "pickup" | "delivery";
  readonly quantity?: number;
  /** La fiche qui saisit : son jeton. */
  readonly sub?: string;
}

/** Passe la commande au comptoir, la dit facturée hors de l'application, et rend son id. */
export async function placeBilledOutside(ctx: E2eContext, seed: OutsideOrderSeed): Promise<string> {
  const staff = ctx.asSub(seed.sub ?? E2E_STAFF_SUB);
  const basket = {
    buyerUserId: seed.buyerUserId,
    settlement: { venue: "third_party_app", appName: "Facturation externe" },
    fulfillmentMethod: seed.method,
    ...(seed.method === "pickup"
      ? { deliveryAddress: null, pickupAddressId: seed.site }
      : { deliveryAddress: ADDRESS, pickupAddressId: null }),
    requestedDeliveryDate: seed.day,
    requestedWindow: { start: seed.method === "pickup" ? "07:00" : null, end: "08:00" },
    note: "",
    lines: [{ sku: OUTSIDE_SKU, quantity: seed.quantity ?? 6 }],
  };
  const seen = jsonBody<AdminOrderEstimateView>(
    await staff.post(`${COUNTER}/estimate`).send(basket).expect(200),
  );
  const placed = jsonBody<CounterParticularPlacedOrderResponse>(
    await staff
      .post(COUNTER)
      .set(INTENT_KEY, freshIntent())
      .send({ ...basket, expectedTotalCents: seen.amounts?.totalCents })
      .expect(201),
  );
  await ctx.drain();
  await billOutside(ctx, placed.id);
  return placed.id;
}

/** La seule écriture directe : le lieu, déclencheurs suspendus. */
export async function billOutside(ctx: E2eContext, orderId: string): Promise<void> {
  await ctx.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
    await tx.order.update({
      where: { id: orderId },
      data: {
        settlementVenue: "billed_outside",
        thirdPartyAppId: null,
        thirdPartyAppName: null,
        thirdPartyOrderReference: null,
      },
    });
  });
}
