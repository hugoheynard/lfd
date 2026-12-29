/**
 * E2E **la commande de l'atelier passée depuis un bon**
 * (`documentation/evenements/plan-bons-de-commande.md`, § 5).
 *
 * Ce que seuls le vrai SQL et le vrai câblage prouvent :
 * - la commande et son lien s'écrivent ensemble, ou pas du tout ;
 * - deux gestes simultanés, ou une version de plus du bon, ne font pas produire deux fois ;
 * - une commande annulée laisse sa place, une commande vivante retient l'événement ;
 * - un déplacement simultané ne laisse jamais une commande à l'ancien jour ;
 * - le mur `events:write`, en plus de celui du comptoir.
 *
 * Doublée : la signature du jeton staff.
 */
import type { AdminOrderView } from "@lfd/contracts";
import type {
  AdminOrderEstimateView,
  CounterParticularPlacedOrderResponse,
  EventDetailView,
  EventLinePayload,
  EventOrderView,
  EventPurchaseOrderIssued,
  EventSupplyDraftView,
} from "@lfd/backoffice-contracts";

import { EventPurchaseOrders } from "../src/events/channels/commerce/index.js";
import { SupplyAlreadyOrderedError } from "../src/events/supply-order/domain/errors/supply-order-errors.js";
import { SupplyOrderFileRepository } from "../src/events/supply-order/domain/ports/supply-order-file.repository.js";
import {
  counterReady,
  EVENT_ADDRESS,
  issueWorkshopOrder,
  OUTSIDE_SKU,
  supplyBasket,
  workshopLine,
  type WorkshopPurchaseOrder,
} from "./billed-outside-order.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createSupplier, seedCustomer } from "./events-scene.js";
import { createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const COUNTER = "/admin/counter/particular-orders";
const DAY = serviceDay();
const NEXT_DAY = serviceDay(8);
/** Saisit au comptoir et lit les événements, sans pouvoir les écrire. */
const COUNTER_ROLE = {
  key: "comptoir-sans-evenements",
  label: "Comptoir sans événements",
  grants: [
    { resource: "b2b_counter", action: "write" },
    { resource: "b2b_place_order", action: "write" },
    { resource: "events", action: "read" },
  ],
} as const;

type Method = "pickup" | "delivery";
type Agent = ReturnType<E2eContext["asSub"]>;

let ctx: E2eContext;
let site: string;
let buyerUserId: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  site = await counterReady(ctx);
  buyerUserId = (await createUser(ctx.prisma, { auth0Sub: "auth0|mme-roy" })).id;
});

function admin(): Agent {
  return ctx.asSub(E2E_STAFF_SUB);
}

function codeOf(response: Parameters<typeof jsonBody>[0]): string {
  return jsonBody<{ code: string }>(response).code;
}

function basketOf(bon: WorkshopPurchaseOrder, method: Method = "delivery", day = DAY) {
  return supplyBasket({ buyerUserId, site, day, method }, bon);
}

/** Le total ne dépend pas du bon : lu une fois sur une saisie ordinaire du même panier. */
async function totalSeen(method: Method): Promise<number> {
  const { settlement: _settlement, ...basket } = supplyBasket(
    { buyerUserId, site, day: DAY, method },
    { eventId: "-", eventOrderId: "-", workshopId: "-", purchaseOrderId: "-" },
  );
  const settlement = { venue: "shop_till_prepaid" };
  const seen = jsonBody<AdminOrderEstimateView>(
    await admin()
      .post(`${COUNTER}/estimate`)
      .send({ ...basket, settlement })
      .expect(200),
  );
  return seen.amounts?.totalCents ?? -1;
}

async function place(
  bon: WorkshopPurchaseOrder,
  options: {
    readonly method?: Method;
    readonly day?: string;
    readonly key?: string;
    readonly agent?: Agent;
  } = {},
) {
  const { method = "delivery", day = DAY, key = freshIntent(), agent = admin() } = options;
  const expectedTotalCents = await totalSeen(method);
  return agent
    .post(COUNTER)
    .set(INTENT_KEY, key)
    .send({ ...basketOf(bon, method, day), expectedTotalCents });
}

async function placed(bon: WorkshopPurchaseOrder, method: Method = "delivery") {
  const response = await place(bon, { method });
  expect(response.status).toBe(201);
  return jsonBody<CounterParticularPlacedOrderResponse>(response);
}

async function orderOf(bon: WorkshopPurchaseOrder): Promise<EventOrderView> {
  const event = jsonBody<EventDetailView>(
    await admin().get(`/admin/events/${bon.eventId}`).expect(200),
  );
  const [order] = event.orders;
  if (order === undefined) {
    throw new Error("commande absente du détail");
  }
  return order;
}

async function draftOf(bon: WorkshopPurchaseOrder): Promise<EventSupplyDraftView> {
  return jsonBody<EventSupplyDraftView>(await admin().get(supplyPath(bon)).expect(200));
}

const supplyPath = ({ eventId, purchaseOrderId }: WorkshopPurchaseOrder) =>
  `/admin/events/${eventId}/purchase-orders/${purchaseOrderId}/supply`;

/** Double la ligne du bon, puis émet la version 2. */
async function secondVersion(bon: WorkshopPurchaseOrder): Promise<WorkshopPurchaseOrder> {
  const [line] = (await orderOf(bon)).lines;
  const path = `/admin/events/${bon.eventId}/orders/${bon.eventOrderId}`;
  await admin()
    .put(`${path}/lines`)
    .set(INTENT_KEY, freshIntent())
    .send({
      expectedRevision: 1,
      lines: [workshopLine(bon.workshopId, { id: line?.id ?? null, quantity: 12 })],
    })
    .expect(204);
  const issued = await admin()
    .post(`${path}/purchase-orders`)
    .set(INTENT_KEY, freshIntent())
    .send({ supplierId: bon.workshopId, expectedLinesRevision: 2 })
    .expect(201);
  return { ...bon, purchaseOrderId: jsonBody<EventPurchaseOrderIssued>(issued).id };
}

function cancelOrder(orderId: string) {
  return admin()
    .post(`/admin/orders/${orderId}/cancel`)
    .send({ reason: "L'événement change" })
    .expect(204);
}

function cancelBon(bon: WorkshopPurchaseOrder) {
  return admin()
    .post(`/admin/events/${bon.eventId}/purchase-orders/${bon.purchaseOrderId}/cancel`)
    .expect(204);
}

const moveEvent = (bon: WorkshopPurchaseOrder, date = NEXT_DAY) =>
  admin().patch(`/admin/events/${bon.eventId}`).send({ date });

const written = async () => ({
  orders: await ctx.prisma.order.count(),
  links: await ctx.prisma.eventSupplyOrder.count(),
});

describe("le brouillon de la saisie", () => {
  it("🔴 lit le bon figé et le rayon public, et n'écrit rien", async () => {
    const lines = (workshopId: string): readonly EventLinePayload[] => [
      workshopLine(workshopId, { note: "bien cuits" }),
      workshopLine(workshopId, { label: "Boules", sku: null, quantity: 42, note: "14 de chaque" }),
    ];
    const bon = await issueWorkshopOrder(ctx, DAY, { lines });

    expect(await draftOf(bon)).toEqual({
      eventId: bon.eventId,
      eventName: "Salon",
      purchaseOrderId: bon.purchaseOrderId,
      number: expect.stringMatching(/^BC-\d{4}-0001$/u) as string,
      version: 1,
      organizerName: "LFC",
      day: DAY,
      time: "17:30",
      fulfillment: { method: "delivery", address: EVENT_ADDRESS },
      contact: { name: "Mme Roy", phone: "06 01 02 03 04", email: null },
      orderNote: "Salon — commandé par LFC\nCroissant : bien cuits",
      lines: [
        {
          sku: OUTSIDE_SKU,
          label: "Croissant",
          saleUnit: "piece",
          quantity: 6,
          note: "bien cuits",
        },
      ],
      leftOut: [{ label: "Boules", quantity: "42 pièces", note: "14 de chaque", reason: "free" }],
      blocked: null,
    });
    expect(await written()).toEqual({ orders: 0, links: 0 });
  });

  it("dit pourquoi un bon ne se commande plus, et 404 sur le bon d'un autre événement", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    const { orderNumber } = await placed(bon);
    expect((await draftOf(bon)).blocked).toContain(orderNumber);

    const other = await issueWorkshopOrder(ctx, DAY);
    const theirs = { ...bon, purchaseOrderId: other.purchaseOrderId };
    const refused = await admin().get(supplyPath(theirs)).expect(404);
    expect(codeOf(refused)).toBe("events.purchase_order.not_found");
  });
});

describe("commander depuis le bon", () => {
  it.each(["pickup", "delivery"] as const)(
    "🔴 en %s : la commande, son lien, et l'événement sur sa fiche",
    async (method) => {
      const bon = await issueWorkshopOrder(ctx, DAY);
      const { id, orderNumber } = await placed(bon, method);
      await ctx.drain();

      const row = await ctx.prisma.order.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({
        settlementVenue: "billed_outside",
        paymentStatus: "not_required",
        fulfillmentMethod: method,
        requestedDeliveryDate: new Date(`${DAY}T00:00:00.000Z`),
      });
      expect(await ctx.prisma.eventSupplyOrder.findMany()).toMatchObject([
        { orderId: id, supplierId: bon.workshopId, placedBy: E2E_STAFF_ID, releasedAt: null },
      ]);
      expect((await orderOf(bon)).supplyOrder).toEqual({
        orderId: id,
        orderNumber,
        state: "open",
        day: DAY,
        purchaseOrderId: bon.purchaseOrderId,
        purchaseOrderVersion: 1,
      });
      const sheet = jsonBody<AdminOrderView>(await admin().get(`/admin/orders/${id}`).expect(200));
      expect(sheet.eventOrigin).toEqual({
        eventId: bon.eventId,
        eventName: "Salon",
        organizerName: "LFC",
        purchaseOrderNumber: expect.stringMatching(/^BC-/u) as string,
      });
      const mails = { template: { startsWith: "customer." } };
      expect(await ctx.prisma.mailRequest.count({ where: mails })).toBe(0);
    },
  );

  it("l'estimation juge le bon sans rien écrire", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    await admin().post(`${COUNTER}/estimate`).send(basketOf(bon)).expect(200);
    const refused = await admin()
      .post(`${COUNTER}/estimate`)
      .send(basketOf(bon, "delivery", NEXT_DAY))
      .expect(409);
    expect(codeOf(refused)).toBe("events.supply.other_day");
    expect(await written()).toEqual({ orders: 0, links: 0 });
  });

  it("🔴 un double clic rend la même commande", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    const key = freshIntent();
    const first = await place(bon, { key });
    const again = await place(bon, { key });
    expect([first.status, again.status]).toEqual([201, 201]);
    expect(again.body).toEqual(first.body);
    expect(await written()).toEqual({ orders: 1, links: 1 });
  });

  it("🔴 deux gestes simultanés : une seule commande", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    const answers = await Promise.all([place(bon), place(bon)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    const refused = answers.find(({ status }) => status === 409);
    expect(refused && codeOf(refused)).toBe("events.supply.already_ordered");
    expect(await written()).toEqual({ orders: 1, links: 1 });
  });

  it("🔴 la version 2 du bon ne fait pas produire deux fois, et nomme la commande", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    const { orderNumber } = await placed(bon);
    const refused = await place(await secondVersion(bon));
    expect([refused.status, codeOf(refused)]).toEqual([409, "events.supply.already_ordered"]);
    expect(refused.text).toContain(orderNumber);
    expect(await written()).toEqual({ orders: 1, links: 1 });
    expect((await orderOf(bon)).supplyOrder).toMatchObject({ orderNumber, state: "open" });
  });

  it("🔴 annulée, elle se montre, puis se repasse : l'ancien lien se referme", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    const first = await placed(bon);
    await cancelOrder(first.id);
    expect((await orderOf(bon)).supplyOrder).toMatchObject({
      orderId: first.id,
      state: "cancelled",
    });
    expect((await draftOf(bon)).blocked).toBeNull();

    const second = await placed(bon);
    expect((await orderOf(bon)).supplyOrder).toMatchObject({ orderId: second.id, state: "open" });
    const links = await ctx.prisma.eventSupplyOrder.findMany({ orderBy: { placedAt: "asc" } });
    expect(links).toMatchObject([
      { orderId: first.id, releasedBy: E2E_STAFF_ID },
      { orderId: second.id, releasedAt: null },
    ]);
    const former = jsonBody<AdminOrderView>(
      await admin().get(`/admin/orders/${first.id}`).expect(200),
    );
    expect(former.eventOrigin?.eventId).toBe(bon.eventId);
  });
});

describe("ce qui se refuse", () => {
  /** Une émission pour une autre entité que l'atelier, sur la même commande. */
  async function kitchenBon(bon: WorkshopPurchaseOrder): Promise<WorkshopPurchaseOrder> {
    const kitchen = await createSupplier(ctx, { name: "Cuisine", kind: "external", account: null });
    const [line] = (await orderOf(bon)).lines;
    const path = `/admin/events/${bon.eventId}/orders/${bon.eventOrderId}`;
    const plat = workshopLine(kitchen, { label: "Plat", sku: null });
    await admin()
      .put(`${path}/lines`)
      .set(INTENT_KEY, freshIntent())
      .send({
        expectedRevision: 1,
        lines: [workshopLine(bon.workshopId, { id: line?.id ?? null }), plat],
      })
      .expect(204);
    const issued = await admin()
      .post(`${path}/purchase-orders`)
      .set(INTENT_KEY, freshIntent())
      .send({ supplierId: kitchen, expectedLinesRevision: 2 })
      .expect(201);
    return { ...bon, purchaseOrderId: jsonBody<EventPurchaseOrderIssued>(issued).id };
  }

  const cases: readonly (readonly [
    string,
    number,
    string,
    (bon: WorkshopPurchaseOrder) => Promise<WorkshopPurchaseOrder>,
  ])[] = [
    [
      "un bon inconnu",
      404,
      "events.purchase_order.not_found",
      (bon) => Promise.resolve({ ...bon, purchaseOrderId: "absent" }),
    ],
    [
      "un événement inconnu",
      404,
      "events.not_found",
      (bon) => Promise.resolve({ ...bon, eventId: "absent" }),
    ],
    [
      "le bon d'un autre événement",
      404,
      "events.purchase_order.not_found",
      async (bon) => ({ ...bon, eventId: (await issueWorkshopOrder(ctx, DAY)).eventId }),
    ],
    ["le bon d'une autre entité", 409, "events.supply.not_workshop", kitchenBon],
    [
      "un bon annulé",
      409,
      "events.supply.purchase_order_closed",
      async (bon) => {
        await cancelBon(bon);
        return bon;
      },
    ],
    [
      "un bon remplacé",
      409,
      "events.supply.purchase_order_closed",
      async (bon) => {
        await secondVersion(bon);
        return bon;
      },
    ],
    [
      "un événement archivé",
      409,
      "events.archived",
      async (bon) => {
        await admin().delete(`/admin/events/${bon.eventId}`).expect(204);
        return bon;
      },
    ],
    [
      "un client enregistré",
      409,
      "events.supply.registered_customer",
      async (bon) => {
        await admin()
          .put(`/admin/events/${bon.eventId}/order-terms`)
          .send({ ...(await seedCustomer(ctx)), settlement: "transfer", deposit: null })
          .expect(204);
        return bon;
      },
    ],
    [
      "un client effacé",
      409,
      "events.supply.customer_missing",
      async (bon) => {
        await admin().delete(`/admin/events/${bon.eventId}/contact`).expect(204);
        return bon;
      },
    ],
    [
      "un événement déplacé depuis le bon",
      409,
      "events.supply.event_moved",
      async (bon) => {
        await moveEvent(bon).expect(204);
        return bon;
      },
    ],
  ];

  it.each(cases)("%s (%s)", async (_case, status, code, spoil) => {
    const bon = await spoil(await issueWorkshopOrder(ctx, DAY));
    const refused = await place(bon);
    expect([refused.status, codeOf(refused)]).toEqual([status, code]);
    expect(await written()).toEqual({ orders: 0, links: 0 });
  });

  it("un autre jour que celui du bon, en nommant les deux", async () => {
    const refused = await place(await issueWorkshopOrder(ctx, DAY), { day: NEXT_DAY });
    expect([refused.status, codeOf(refused)]).toEqual([409, "events.supply.other_day"]);
    expect(refused.text).toContain(DAY);
    expect(refused.text).toContain(NEXT_DAY);
    expect(await written()).toEqual({ orders: 0, links: 0 });
  });

  it("🔴 refusée au rattachement, dans la transaction : aucune commande, et la clé resservira", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    await cancelBon(bon);
    const port = ctx.app.get(EventPurchaseOrders);
    const judge = port.judge.bind(port);
    const key = freshIntent();
    // Le premier jugement passe, comme si le bon s'annulait juste après lui.
    port.judge = () => Promise.resolve();
    try {
      const refused = await place(bon, { key });
      expect([refused.status, codeOf(refused)]).toEqual([
        409,
        "events.supply.purchase_order_closed",
      ]);
    } finally {
      port.judge = judge;
    }
    expect(await written()).toEqual({ orders: 0, links: 0 });
    expect((await place(bon, { key })).status).toBe(409);
  });

  it("🔴 l'index en base refuse un second lien, avec les mots de la règle", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    const files = ctx.app.get(SupplyOrderFileRepository);
    const file = await files.load(bon.eventOrderId, bon.workshopId);
    await placed(bon);
    const link = { id: "lien_2", purchaseOrderId: bon.purchaseOrderId, orderId: "ailleurs" };
    file.attach(link, null, { by: E2E_STAFF_ID, at: new Date() });
    await expect(files.save(file)).rejects.toThrow(SupplyAlreadyOrderedError);
  });
});

describe("l'événement que l'atelier prépare", () => {
  it("🔴 ni déplacé, ni archivé, ni sa commande déplacée ou retirée, en la nommant", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    const { id, orderNumber } = await placed(bon);
    await cancelBon(bon);
    const path = `/admin/events/${bon.eventId}`;
    const order = {
      name: "Buffet",
      day: DAY,
      time: "18:00",
      fulfillment: { method: "delivery", address: EVENT_ADDRESS },
    };
    // Un jour de plus ne déplace pas la commande : il passe.
    await admin().patch(path).send({ endDate: NEXT_DAY }).expect(204);
    const orderPath = `${path}/orders/${bon.eventOrderId}`;

    const gestures = [
      () =>
        admin()
          .patch(path)
          .send({ date: serviceDay(9) }),
      () =>
        admin()
          .put(orderPath)
          .send({ ...order, day: NEXT_DAY }),
      () => admin().delete(orderPath),
      () => admin().delete(path),
    ];
    for (const gesture of gestures) {
      const refused = await gesture();
      expect([refused.status, codeOf(refused)]).toEqual([409, "events.supply.order_open"]);
      expect(refused.text).toContain(orderNumber);
    }
    // L'heure et le lieu restent modifiables.
    await admin().put(orderPath).send(order).expect(204);

    await cancelOrder(id);
    await admin()
      .put(orderPath)
      .send({ ...order, day: NEXT_DAY })
      .expect(204);
    await admin().delete(orderPath).expect(204);
    await admin().delete(path).expect(204);
  });

  it("remise, elle ne retient plus l'événement, et ne se repasse pas", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    const { orderNumber } = await placed(bon, "pickup");
    await admin().post(`/admin/handover/manual/${orderNumber}`).expect(201);
    await ctx.drain();
    expect((await orderOf(bon)).supplyOrder).toMatchObject({ orderNumber, state: "done" });
    const refused = await place(bon);
    expect(codeOf(refused)).toBe("events.supply.already_ordered");
    expect(refused.text).toContain("remise");
    await admin().delete(`/admin/events/${bon.eventId}`).expect(204);
  });

  it("🔴 déplacé pendant qu'on commande : jamais une commande vivante à l'ancien jour", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    const [ordered, moved] = await Promise.all([place(bon), moveEvent(bon)]);
    const { day, supplyOrder } = await orderOf(bon);
    if (ordered.status === 201) {
      expect([moved.status, day, supplyOrder?.day]).toEqual([409, DAY, DAY]);
    } else {
      expect([ordered.status, moved.status, day, supplyOrder]).toEqual([409, 204, NEXT_DAY, null]);
      expect(await written()).toEqual({ orders: 0, links: 0 });
    }
  });
});

describe("le droit", () => {
  it("🔴 sans `events:write`, ni brouillon, ni estimation, ni commande (403)", async () => {
    const bon = await issueWorkshopOrder(ctx, DAY);
    await admin().post("/admin/staff-roles").send(COUNTER_ROLE).expect(201);
    const { agent } = await staffWithRole(ctx, "comptoir-seul", COUNTER_ROLE.key);

    await agent.get(supplyPath(bon)).expect(403);
    const estimated = await agent.post(`${COUNTER}/estimate`).send(basketOf(bon)).expect(403);
    expect(codeOf(estimated)).toBe("orders.event.forbidden");
    const refused = await place(bon, { agent });
    expect([refused.status, codeOf(refused)]).toEqual([403, "orders.event.forbidden"]);
    expect(await written()).toEqual({ orders: 0, links: 0 });

    // Le même compte passe toujours une commande ordinaire du comptoir.
    const { settlement: _settlement, ...ordinary } = basketOf(bon, "pickup");
    await agent.post(`${COUNTER}/estimate`).send(ordinary).expect(200);
  });
});
