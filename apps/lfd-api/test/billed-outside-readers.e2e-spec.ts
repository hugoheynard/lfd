/**
 * E2E des **lecteurs d'une commande facturée hors de l'application**
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 9).
 *
 * Ce qui ne se prouve qu'ici : aucune requête n'échoue en rencontrant la valeur
 * (liste, fiche, retrait, export), l'espace client ne reçoit pas nos montants, les
 * refus du client et du comptoir passent par les vraies routes, et le CA, le
 * rapport hors système et la fidélité l'écartent en SQL. Jours relatifs.
 */
import type {
  AdminOrdersPage,
  AdminOrderView,
  ClientSheet,
  CustomerOrderDetailView,
  CustomerOrderView,
  OrderHandoverView,
} from "@lfd/contracts";
import type { ShopTillOrdersReportView } from "@lfd/backoffice-contracts";

import { accountOrderWhere } from "../src/lafoliecoffee/accounting/infrastructure/billable-order-criterion.js";
import { revenueWhere } from "../src/lafoliecoffee/growth/infrastructure/revenue.where.js";
import { COMPLETED_WHERE } from "../src/lafoliecoffee/orders/infrastructure/prisma-completed-order.reader.js";
import {
  SALES_EXPORT_SELECT,
  salesExportOrderOf,
} from "../src/lafoliecoffee/orders/infrastructure/sales-export.rows.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { counterReady, OUTSIDE_SKU, placeBilledOutside } from "./billed-outside-order.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const PARTICULAR_SUB = "auth0|facturee-ailleurs";
const SERVICE_DAY = serviceDay();
const TO_ORGANIZER =
  "Cette commande est facturée par l'organisateur de votre événement : adressez-vous à lui.";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }),
};

let ctx: E2eContext;
let orderId: string;
let site: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  const buyerUserId = (await createUser(ctx.prisma, { auth0Sub: PARTICULAR_SUB })).id;
  site = await counterReady(ctx);
  orderId = await placeBilledOutside(ctx, {
    buyerUserId,
    site,
    day: SERVICE_DAY,
    method: "pickup",
  });
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);
const client = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(PARTICULAR_SUB);

const rowOf = () => ctx.prisma.order.findUniqueOrThrow({ where: { id: orderId } });

/** Le panier de la commande, au même point, que le client voudrait changer. */
const CHANGED = () => ({
  requestedDeliveryDate: SERVICE_DAY,
  requestedWindow: { start: "07:00", end: "08:00" },
  fulfillmentMethod: "pickup",
  deliveryAddress: null,
  pickupAddressId: site,
  note: "",
  lines: [{ sku: OUTSIDE_SKU, quantity: 7 }],
});

describe("elle n'existe qu'avec un bon", () => {
  it("🔴 le comptoir refuse le lieu sans bon, au devis comme à la commande (400)", async () => {
    const { placedByUserId } = await rowOf();
    const basket = {
      buyerUserId: placedByUserId,
      settlement: { venue: "billed_outside" },
      ...CHANGED(),
    };

    await staff().post("/admin/counter/particular-orders/estimate").send(basket).expect(400);
    await staff()
      .post("/admin/counter/particular-orders")
      .set(INTENT_KEY, freshIntent())
      .send({ ...basket, expectedTotalCents: 0 })
      .expect(400);

    expect(await ctx.prisma.order.count()).toBe(1);
  });
});

describe("l'équipe la lit", () => {
  it("la liste, la fiche et le retrait disent le régime, et rien à encaisser", async () => {
    const page = jsonBody<AdminOrdersPage>(await staff().get("/admin/orders").expect(200));
    const detail = jsonBody<AdminOrderView>(
      await staff().get(`/admin/orders/${orderId}`).expect(200),
    );
    const handover = jsonBody<OrderHandoverView>(
      await staff().get(`/admin/handover/order/${orderId}`).expect(200),
    );

    expect(page.rows.map((order) => order.settlement)).toEqual(["billed_outside"]);
    expect(detail).toMatchObject({
      settlement: "billed_outside",
      settledOutside: { venue: "billed_outside" },
    });
    expect(detail.totalCents).toBeGreaterThan(0);
    expect(handover.settleAtShopTill).toBeNull();
    expect(handover.settledOutside).toEqual({ venue: "billed_outside" });
  });

  it("🔴 « le client n'est pas venu » est refusé, et le refus dit de l'annuler (409)", async () => {
    const response = await staff()
      .post(`/admin/counter/particular-orders/${orderId}/no-show`)
      .set(INTENT_KEY, freshIntent())
      .send({})
      .expect(409);

    expect(response.body).toMatchObject({ code: "orders.no_show.refused" });
    expect(JSON.stringify(response.body)).toContain("annulez-la");
    expect((await rowOf()).status).toBe("placed");
  });

  it("l'équipe l'annule, sans aucun e-mail au client", async () => {
    await staff()
      .post(`/admin/orders/${orderId}/cancel`)
      .send({ reason: "L'événement est annulé" })
      .expect(204);
    await ctx.drain();

    expect(await rowOf()).toMatchObject({ status: "cancelled", paymentStatus: "not_required" });
    expect(
      await ctx.prisma.mailRequest.count({ where: { template: { startsWith: "customer." } } }),
    ).toBe(0);
  });

  it("l'équipe change les quantités, sans aucun e-mail au client", async () => {
    const quote = jsonBody<{ revision: number; totalCents: number }>(
      await staff().post(`/admin/orders/${orderId}/revisions/quote`).send(CHANGED()).expect(200),
    );
    await staff()
      .post(`/admin/orders/${orderId}/revisions`)
      .send({
        ...CHANGED(),
        expectedRevision: quote.revision,
        expectedTotalCents: quote.totalCents,
      })
      .expect(200);
    await ctx.drain();

    expect(await rowOf()).toMatchObject({ revision: 1, settlementVenue: "billed_outside" });
    expect(
      await ctx.prisma.mailRequest.count({ where: { template: { startsWith: "customer." } } }),
    ).toBe(0);
  });
});

describe("le client, dans son espace", () => {
  const amountsOf = (view: CustomerOrderView) => [
    view.subtotalCents,
    view.vatCents,
    view.pretaxCents,
    view.totalCents,
    ...view.lines.flatMap((line) => [line.unitPriceMillicents, line.lineTotalCents]),
  ];

  it("🔴 ni la liste, ni le détail, ni le bon ne portent nos montants", async () => {
    const mine = jsonBody<readonly CustomerOrderView[]>(
      await client().get("/orders/mine").expect(200),
    );
    const detail = jsonBody<CustomerOrderDetailView>(
      await client().get(`/orders/${orderId}`).expect(200),
    );
    const sheet = jsonBody<ClientSheet>(await client().get(`/orders/${orderId}/bon`).expect(200));
    const { totalCents, lines } = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { lines: true },
    });

    expect(mine).toHaveLength(1);
    for (const view of [...mine, detail]) {
      expect(view).toMatchObject({ settlement: "billed_outside" });
      expect(view.lines.map((line) => line.quantity)).toEqual([6]);
      expect(new Set(amountsOf(view))).toEqual(new Set([0]));
    }
    expect(sheet.money).toMatchObject({ totalCents: 0, settlement: "billed_outside" });
    // Nulle part dans la charge : ni le total, ni le prix de la ligne.
    const served = JSON.stringify([mine, detail, sheet]);
    expect(served).not.toContain(String(totalCents));
    expect(served).not.toContain(String(lines[0]?.unitPriceMillicents));
  });

  it("🔴 ne l'annule pas : le bouton et le geste renvoient à l'organisateur", async () => {
    const detail = jsonBody<CustomerOrderDetailView>(
      await client().get(`/orders/${orderId}`).expect(200),
    );
    const refused = await client().post(`/orders/${orderId}/cancel`).send({}).expect(409);

    expect(detail.cancellability).toEqual({
      cancellable: false,
      code: "billed_by_organizer",
      until: null,
    });
    expect(refused.body).toMatchObject({
      code: "orders.customer_cancel.billed_by_organizer",
      message: TO_ORGANIZER,
    });
    expect((await rowOf()).status).toBe("placed");
  });

  it("🔴 ne la modifie par aucun chemin : devis, modification, demande", async () => {
    const detail = jsonBody<CustomerOrderDetailView>(
      await client().get(`/orders/${orderId}`).expect(200),
    );
    expect(detail.revisability).toEqual({
      revisable: false,
      code: "billed_by_organizer",
      until: null,
    });

    const sent = CHANGED();
    const paths = [
      client().post(`/orders/${orderId}/revisions/quote`).send(sent),
      client()
        .post(`/orders/${orderId}/revisions`)
        .send({ ...sent, expectedRevision: 0, expectedTotalCents: 1 }),
      client().post(`/orders/${orderId}/revisions/change-request-quote`).send(sent),
      client()
        .post(`/orders/${orderId}/revisions/card-increase`)
        .set(INTENT_KEY, freshIntent())
        .send({ ...sent, expectedRevision: 0, expectedTotalCents: 1 }),
    ];
    for (const path of paths) {
      const response = await path;
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({
        code: "orders.revise.billed_by_organizer",
        message: TO_ORGANIZER,
      });
    }
    await client()
      .post(`/me/orders/${orderId}/change-request`)
      .set(INTENT_KEY, freshIntent())
      .send({ message: "Une de plus", change: { ...sent, expectedRevision: 0 } })
      .expect(409);

    expect((await rowOf()).revision).toBe(0);
  });
});

describe("l'argent, qui n'est pas le nôtre", () => {
  it("hors du CA, de la facture de période, de la fidélité et du rapport hors système", async () => {
    // Remise : la projection du retrait, pour que chaque critère la voie finie.
    await ctx.prisma.order.update({ where: { id: orderId }, data: { status: "fulfilled" } });
    const counted = (where: object) => ctx.prisma.order.count({ where: { ...where, id: orderId } });

    expect(await counted(revenueWhere())).toBe(0);
    expect(await counted(accountOrderWhere())).toBe(0);
    expect(await counted(COMPLETED_WHERE)).toBe(0);
    const report = jsonBody<ShopTillOrdersReportView>(
      await staff()
        .get(`/admin/growth/shop-till-orders?from=${SERVICE_DAY}&to=${SERVICE_DAY}`)
        .expect(200),
    );
    expect(report.rows).toEqual([]);
    expect(report.groups).toEqual([]);
  });

  it("l'export des ventes la sert, dit son lieu, et ne la compte pas au CA", async () => {
    const row = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: SALES_EXPORT_SELECT,
    });

    expect(salesExportOrderOf(row)).toMatchObject({
      settlementVenue: "billed_outside",
      countsAsRevenue: false,
      offered: false,
    });
  });

  it("la base garde le lieu figé et le règlement « non requis »", async () => {
    await expect(
      ctx.prisma.order.update({ where: { id: orderId }, data: { settlementVenue: "shop_till" } }),
    ).rejects.toThrow(/figé à la passation/u);
    await expect(
      ctx.prisma.order.update({ where: { id: orderId }, data: { paymentStatus: "paid" } }),
    ).rejects.toThrow(/se règle hors de notre système/u);
  });
});
