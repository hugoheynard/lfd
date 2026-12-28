import { jsonBody, serviceDay, type E2eContext } from "../e2e-harness.js";
import { createSupplier, seedCustomer, setOrganizer } from "../events-scene.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ReplayFile, type ScenarioSet } from "./scenario.js";
import { PDF } from "./seeds.js";

const EVENT_HTTP = "events/event/http";
const SHEET_HTTP = "events/function-sheet/http";
const PURCHASE_ORDER_HTTP = "events/purchase-order/http";
const SUPPLIER_HTTP = "events/supplier/http";

const SHEET: ReplayFile = {
  field: "file",
  content: PDF,
  filename: "fiche-de-fonction.pdf",
  contentType: "application/pdf",
};

const PLATTER = {
  id: null,
  section: null,
  label: "Plateau du rejeu",
  sku: null,
  quantity: 2,
  unit: null,
  note: null,
  incomplete: false,
  supplierId: null,
};

/** Les événements et leurs fiches de fonction : créer, commander, déposer, remplacer. */
export const EVENTS_SCENARIOS: ScenarioSet = {
  [routeKey(`${EVENT_HTTP}/admin-events.controller.ts`, "create")]: () =>
    Promise.resolve({
      sub: STAFF,
      path: "/admin/events",
      body: { name: "Salon du rejeu", date: serviceDay(10) },
    }),

  [routeKey(`${EVENT_HTTP}/admin-event-orders.controller.ts`, "add")]: async ({ ctx }) => {
    const eventId = await eventWithCustomer(ctx);
    return { sub: STAFF, path: `/admin/events/${eventId}/orders`, body: cocktail() };
  },

  [routeKey(`${EVENT_HTTP}/admin-event-orders.controller.ts`, "setLines")]: async ({ ctx }) => {
    const eventId = await eventWithCustomer(ctx);
    const added = await ctx
      .asSub(STAFF)
      .post(`/admin/events/${eventId}/orders`)
      .set(INTENT_KEY, freshIntent())
      .send(cocktail())
      .expect(201);
    return {
      sub: STAFF,
      path: `/admin/events/${eventId}/orders/${jsonBody<{ id: string }>(added).id}/lines`,
      body: {
        expectedRevision: 0,
        lines: [PLATTER],
      },
    };
  },

  [routeKey(`${PURCHASE_ORDER_HTTP}/admin-event-purchase-orders.controller.ts`, "issue")]: async ({
    ctx,
  }) => {
    const eventId = await eventWithCustomer(ctx);
    const supplierId = await createSupplier(ctx, {
      name: "Cuisine du bon rejoué",
      kind: "external",
      account: null,
    });
    await setOrganizer(ctx, eventId, supplierId);
    const added = await ctx
      .asSub(STAFF)
      .post(`/admin/events/${eventId}/orders`)
      .set(INTENT_KEY, freshIntent())
      .send(cocktail())
      .expect(201);
    const orderPath = `/admin/events/${eventId}/orders/${jsonBody<{ id: string }>(added).id}`;
    await ctx
      .asSub(STAFF)
      .put(`${orderPath}/lines`)
      .set(INTENT_KEY, freshIntent())
      .send({ expectedRevision: 0, lines: [{ ...PLATTER, supplierId }] })
      .expect(204);
    return {
      sub: STAFF,
      path: `${orderPath}/purchase-orders`,
      body: { supplierId, expectedLinesRevision: 1 },
    };
  },

  [routeKey(`${SUPPLIER_HTTP}/admin-event-suppliers.controller.ts`, "create")]: () =>
    Promise.resolve({
      sub: STAFF,
      path: "/admin/event-suppliers",
      body: { name: "Cuisine du rejeu", kind: "external", account: null },
    }),

  [routeKey(`${SHEET_HTTP}/admin-event-function-sheets.controller.ts`, "deposit")]: async ({
    ctx,
  }) => {
    const eventId = await createEvent(ctx);
    return { sub: STAFF, path: `/admin/events/${eventId}/function-sheets`, files: [SHEET] };
  },

  [routeKey(`${SHEET_HTTP}/admin-event-function-sheets.controller.ts`, "replace")]: async ({
    ctx,
  }) => {
    const eventId = await createEvent(ctx);
    const deposited = await ctx
      .asSub(STAFF)
      .post(`/admin/events/${eventId}/function-sheets`)
      .set(INTENT_KEY, freshIntent())
      .attach("file", PDF, { filename: "v1.pdf", contentType: "application/pdf" })
      .expect(201);
    const sheetId = jsonBody<{ id: string }>(deposited).id;
    return {
      sub: STAFF,
      path: `/admin/events/${eventId}/function-sheets/${sheetId}/replacement`,
      files: [SHEET],
    };
  },
};

function cocktail() {
  return {
    name: "Cocktail",
    day: serviceDay(10),
    time: "18:00",
    fulfillment: {
      method: "delivery",
      address: {
        label: "",
        ligne1: "12 rue des Pistes",
        ligne2: "",
        codePostal: "73150",
        ville: "Val d'Isère",
        pays: "France",
      },
    },
  };
}

async function eventWithCustomer(ctx: E2eContext): Promise<string> {
  const eventId = await createEvent(ctx);
  const customer = await seedCustomer(ctx);
  await ctx
    .asSub(STAFF)
    .put(`/admin/events/${eventId}/order-terms`)
    .send({ ...customer, settlement: "transfer", deposit: null })
    .expect(204);
  return eventId;
}

async function createEvent(ctx: E2eContext): Promise<string> {
  const created = await ctx
    .asSub(STAFF)
    .post("/admin/events")
    .set(INTENT_KEY, freshIntent())
    .send({ name: "Salon du rejeu", date: serviceDay(10) })
    .expect(201);
  return jsonBody<{ id: string }>(created).id;
}
