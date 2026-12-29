/**
 * **Une commande facturée hors de l'application, pour les suites e2e** — par le seul
 * chemin qui la crée : un événement, le bon de l'atelier, et la saisie du comptoir
 * depuis ce bon (`documentation/evenements/plan-bons-de-commande.md`, § 5).
 *
 * Ce fichier n'est pas une suite (`.ts`, pas `.e2e-spec.ts`).
 */
import type { CreatedPickupResponse } from "@lfd/contracts";
import type {
  AdminOrderEstimateView,
  CounterParticularPlacedOrderResponse,
  EventFulfillmentPayload,
  EventLinePayload,
  EventOrderCreated,
  EventPurchaseOrderIssued,
  EventSupplierView,
} from "@lfd/backoffice-contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createEvent, createSupplier, setOrganizer } from "./events-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const COUNTER = "/admin/counter/particular-orders";
export const OUTSIDE_SKU = "VIE-001-1";

/** Où la buvette de l'événement se fait livrer. */
export const EVENT_ADDRESS = {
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
      .send({ ...EVENT_ADDRESS, label: "La Boutique", discounts: { b2b: null, b2c: null } })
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

/** Le bon de l'atelier, et l'événement et la commande qui le portent. */
export interface WorkshopPurchaseOrder {
  readonly eventId: string;
  readonly eventOrderId: string;
  readonly workshopId: string;
  readonly purchaseOrderId: string;
}

/** Ce que la saisie du comptoir envoie pour commander depuis ce bon. */
export function billedOutside({ eventId, purchaseOrderId }: WorkshopPurchaseOrder) {
  return { venue: "billed_outside", eventId, eventPurchaseOrderId: purchaseOrderId } as const;
}

/** Une ligne de l'atelier : des croissants, sauf ce que la suite change. */
export function workshopLine(
  supplierId: string,
  over: Partial<EventLinePayload> = {},
): EventLinePayload {
  return {
    id: null,
    section: null,
    label: "Croissant",
    sku: OUTSIDE_SKU,
    quantity: 6,
    unit: null,
    note: null,
    incomplete: false,
    supplierId,
    ...over,
  };
}

/** Émet le bon de l'atelier d'un événement neuf de ce jour, au client sans compte. */
export async function issueWorkshopOrder(
  ctx: E2eContext,
  day: string,
  options: {
    readonly fulfillment?: EventFulfillmentPayload;
    readonly lines?: (workshopId: string) => readonly EventLinePayload[];
  } = {},
): Promise<WorkshopPurchaseOrder> {
  const { fulfillment = { method: "delivery", address: EVENT_ADDRESS } } = options;
  const staff = () => ctx.asSub(E2E_STAFF_SUB);
  const workshopId = await workshopOf(ctx);
  const eventId = await createEvent(ctx, day);
  await setOrganizer(ctx, eventId, workshopId);
  await staff()
    .put(`/admin/events/${eventId}/contact`)
    .send({ name: "Mme Roy", phone: "06 01 02 03 04", email: null })
    .expect(204);
  const added = await staff()
    .post(`/admin/events/${eventId}/orders`)
    .set(INTENT_KEY, freshIntent())
    .send({ name: "Buffet", day, time: "17:30", fulfillment })
    .expect(201);
  const eventOrderId = jsonBody<EventOrderCreated>(added).id;
  const orderPath = `/admin/events/${eventId}/orders/${eventOrderId}`;
  await staff()
    .put(`${orderPath}/lines`)
    .set(INTENT_KEY, freshIntent())
    .send({ expectedRevision: 0, lines: options.lines?.(workshopId) ?? [workshopLine(workshopId)] })
    .expect(204);
  const issued = await staff()
    .post(`${orderPath}/purchase-orders`)
    .set(INTENT_KEY, freshIntent())
    .send({ supplierId: workshopId, expectedLinesRevision: 1 })
    .expect(201);
  const purchaseOrderId = jsonBody<EventPurchaseOrderIssued>(issued).id;
  return { eventId, eventOrderId, workshopId, purchaseOrderId };
}

/** L'atelier en vigueur, créé une fois : la liste n'en admet qu'un. */
async function workshopOf(ctx: E2eContext): Promise<string> {
  const suppliers = jsonBody<readonly EventSupplierView[]>(
    await ctx.asSub(E2E_STAFF_SUB).get("/admin/event-suppliers").expect(200),
  );
  const workshop = suppliers.find(({ kind }) => kind === "workshop");
  return (
    workshop?.id ?? (await createSupplier(ctx, { name: "LFC", kind: "workshop", account: null }))
  );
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

/** La saisie du comptoir depuis un bon, sans le total vu. */
export function supplyBasket(seed: OutsideOrderSeed, bon: WorkshopPurchaseOrder) {
  return {
    buyerUserId: seed.buyerUserId,
    settlement: billedOutside(bon),
    fulfillmentMethod: seed.method,
    ...(seed.method === "pickup"
      ? { deliveryAddress: null, pickupAddressId: seed.site }
      : { deliveryAddress: EVENT_ADDRESS, pickupAddressId: null }),
    requestedDeliveryDate: seed.day,
    requestedWindow: { start: seed.method === "pickup" ? "07:00" : null, end: "08:00" },
    note: "",
    lines: [{ sku: OUTSIDE_SKU, quantity: seed.quantity ?? 6 }],
  };
}

/** Passe la commande depuis le bon d'un événement neuf, et rend son id. */
export async function placeBilledOutside(ctx: E2eContext, seed: OutsideOrderSeed): Promise<string> {
  const staff = ctx.asSub(seed.sub ?? E2E_STAFF_SUB);
  const basket = supplyBasket(seed, await issueWorkshopOrder(ctx, seed.day));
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
  return placed.id;
}
