/**
 * E2E des **heures de commande** (`GET /admin/growth/order-rhythm`).
 *
 * Ce que seul le vrai Postgres prouve : l'heure de passation convertie à Paris,
 * qui compte ou non (équipe, panier récurrent, annulée), et le mur `b2b_growth`.
 */
import { localToInstant } from "@lfd/contracts";
import type { OrderRhythmView } from "@lfd/backoffice-contracts";

import { LATEST_DELIVERY_FULFILLMENT } from "./delivery-deadline-fixture.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createCompany, createUser } from "./factories.js";

const ROUTE = "/admin/growth/order-rhythm";
/** Un jour récent, à une heure où Paris et UTC ne donnent pas le même jour. */
const DAY = serviceDay(-3);
const WEEKDAY = new Date(`${DAY}T00:00:00.000Z`).getUTCDay() || 7;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
});

let orderSeq = 0;

async function ordered(
  companyId: string,
  time: string,
  over: { readonly by?: "team" | "basket"; readonly status?: "cancelled" } = {},
): Promise<void> {
  orderSeq += 1;
  const buyer = await createUser(ctx.prisma, { auth0Sub: `rythme-${String(orderSeq)}` });
  const placedAt = localToInstant(DAY, time);
  if (placedAt === null) throw new Error(`heure introuvable : ${time}`);
  await ctx.prisma.order.create({
    data: {
      vatMethod: "line_ht",
      orderNumber: `ORD-${String(920_000 + orderSeq)}`,
      companyId,
      billedCompanyId: companyId,
      placedByUserId: buyer.id,
      placedByStaffId: over.by === "team" ? E2E_STAFF_ID : null,
      ...(over.by === "basket"
        ? {
            fromSubscriptionId: `panier-${String(orderSeq)}`,
            fromOccurrenceDay: new Date(`${DAY}T00:00:00.000Z`),
          }
        : {}),
      subtotalCents: 1_000,
      vatCents: 55,
      totalCents: 1_055,
      status: over.status ?? "placed",
      paymentStatus: "not_required",
      fulfillment: LATEST_DELIVERY_FULFILLMENT,
      createdAt: placedAt,
    },
  });
}

async function read(query = ""): Promise<OrderRhythmView> {
  return jsonBody<OrderRhythmView>(
    await ctx.asSub(E2E_STAFF_SUB).get(`${ROUTE}${query}`).expect(200),
  );
}

it("compte à l'heure de Paris les seules commandes passées par le client", async () => {
  const company = await createCompany(ctx.prisma, { raisonSociale: "Bistro", nafCode: "56.10A" });
  await ordered(company.id, "00:30");
  await ordered(company.id, "16:10");
  await ordered(company.id, "16:50");
  await ordered(company.id, "10:00", { by: "team" });
  await ordered(company.id, "04:00", { by: "basket" });
  await ordered(company.id, "11:00", { status: "cancelled" });

  const view = await read();
  expect(view.cells).toEqual([
    { weekday: WEEKDAY, hour: 0, orders: 1 },
    { weekday: WEEKDAY, hour: 16, orders: 2 },
  ]);
  expect(view.clients).toEqual([
    expect.objectContaining({ name: "Bistro", orders: 3, score: null, lastOrderDay: DAY }),
  ]);

  // Avec l'équipe ; jamais celle du panier.
  expect((await read("?source=all")).cells.map((cell) => cell.hour)).toEqual([0, 10, 16]);
});

it("filtre par code NAF", async () => {
  const bistro = await createCompany(ctx.prisma, { raisonSociale: "Bistro", nafCode: "56.10A" });
  const hotel = await createCompany(ctx.prisma, { raisonSociale: "Hôtel", nafCode: "55.10Z" });
  await ordered(bistro.id, "16:00");
  await ordered(hotel.id, "09:00");

  const view = await read("?naf=5510Z");
  expect(view.clients.map((client) => client.name)).toEqual(["Hôtel"]);
  expect(view.nafCodes.map((code) => code.label)).toEqual(["55.10Z", "56.10A"]);
});

it("refuse une famille et un code ensemble (400), et l'équipe sans le droit (403)", async () => {
  await ctx.asSub(E2E_STAFF_SUB).get(`${ROUTE}?naf=5510Z&family=x`).expect(400);
  const member = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Sans",
      lastName: "Analytics",
      email: "sans-analytics@lfc.test",
      role: "commercial",
      status: "active",
      auth0Id: "sans-analytics",
    },
  });
  await ctx.prisma.staffPermissionOverride.create({
    data: { staffUserId: member.id, resource: "b2b_growth", action: "read", effect: "deny" },
  });
  await ctx.asSub("sans-analytics").get(ROUTE).expect(403);
});
