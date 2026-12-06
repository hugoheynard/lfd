/**
 * E2E — **la vue par jour du pointage**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`,
 * « La vue par jour »).
 *
 * Ce que seul le vrai serveur prouve : un payeur au mensuel, ses bons reçus
 * le même jour ; le calendrier du mois dit ce jour « à pointer » tant qu'un
 * bon ne l'est pas, puis « pointé » ; la vue du jour rend les clôtures
 * réduites aux bons de ce jour, et rien pour un jour sans bon ; 400 sur un
 * mois ou un jour mal écrit ; 403 sans droit. Aucune date absolue : les jours
 * se tirent de la clôture de la scène.
 */
import type { PointageDayView, PointageMonthView } from "@lfd/backoffice-contracts";

import {
  closesAt,
  ctx,
  DAY_MS,
  invoicedPayer,
  month,
  readerStaff,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { jsonBody } from "./e2e-harness.js";
import { handOver } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { placeServedOrder } from "./served-order.js";

useCollectionReturnScene();

const ADJUSTMENTS = "/admin/accounting/adjustments";

async function holdSinceMonthStart(): Promise<void> {
  const startsAt = month.cycle().startsAt;
  await ctx.prisma.orderPointageHold.create({
    data: { id: "pointage", holds: true, enabledFrom: startsAt, updatedAt: startsAt },
  });
}

/** Un bon de ce payeur, servi `daysBefore` jours avant la clôture, remis et soldé. */
async function served(companyId: string, daysBefore: number): Promise<void> {
  const owner = await ctx.prisma.membership.findFirstOrThrow({
    where: { companyId },
    select: { userId: true },
  });
  const servedAt = new Date(closesAt.getTime() - daysBefore * DAY_MS);
  const order = await placeServedOrder(ctx, { buyerUserId: owner.userId, companyId, servedAt });
  await handOver(ctx.prisma, { ...order, createdAt: servedAt });
}

async function monthView(entityId: string, monthKey: string): Promise<PointageMonthView> {
  return jsonBody<PointageMonthView>(
    await staff().get(`${ADJUSTMENTS}/days?entityId=${entityId}&month=${monthKey}`).expect(200),
  );
}

async function dayView(entityId: string, day: string): Promise<PointageDayView> {
  return jsonBody<PointageDayView>(
    await staff().get(`${ADJUSTMENTS}/day?entityId=${entityId}&day=${day}`).expect(200),
  );
}

describe("la vue par jour du pointage", () => {
  it("dit un jour « à pointer », puis « pointé » une fois tous ses bons pointés", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    await served(payerId, 4);
    await holdSinceMonthStart();
    const orders = await ctx.prisma.order.findMany({
      where: { companyId: payerId },
      orderBy: { orderNumber: "asc" },
      select: { id: true },
    });

    // Le mois des bons : celui qui finit à la clôture de la scène.
    const monthKey = new Date(closesAt.getTime() - DAY_MS).toISOString().slice(0, 7);
    const before = await monthView(entityId, monthKey);
    expect(before.truncated).toBe(false);
    const received = before.days.map((day) => day.day);
    expect(received.length).toBeGreaterThan(0);
    expect(before.days.every((day) => day.status === "to_point")).toBe(true);
    expect(
      before.days.every((day) => day.payers.every((payer) => payer.payerCompanyId === payerId)),
    ).toBe(true);
    expect(before.days.reduce((total, day) => total + day.orderCount, 0)).toBe(orders.length);

    const [first] = received;
    const day = await dayView(entityId, first ?? "");
    expect(day.day).toBe(first);
    const dayOrders = day.closures.flatMap((closure) =>
      closure.groups.flatMap((group) => group.orders ?? []),
    );
    expect(dayOrders.length).toBeGreaterThan(0);
    expect(dayOrders.every((order) => order.receivedOn === first)).toBe(true);
    expect(day.closures[0]).toMatchObject({ closesAt: closesAt.toISOString() });

    await staff()
      .post(`${ADJUSTMENTS}/closures/${closesAt.toISOString()}/companies/${payerId}/pointage`)
      .set(INTENT_KEY, freshIntent())
      .send({ orderIds: orders.map((order) => order.id), note: "" })
      .expect(204);

    const after = await monthView(entityId, monthKey);
    expect(after.days.map((entry) => entry.day)).toEqual(received);
    expect(after.days.every((entry) => entry.status === "pointed")).toBe(true);
  });

  it("un jour sans bon : aucune clôture", async () => {
    const entityId = await setUpEntity(staff);
    const empty = new Date(closesAt.getTime() - DAY_MS).toISOString().slice(0, 10);
    const view = await dayView(entityId, empty);
    expect(view.closures).toEqual([]);
  });

  it("refuse un mois ou un jour mal écrit (400)", async () => {
    const entityId = await setUpEntity(staff);
    await staff().get(`${ADJUSTMENTS}/days?entityId=${entityId}&month=2026-13`).expect(400);
    await staff().get(`${ADJUSTMENTS}/day?entityId=${entityId}&day=demain`).expect(400);
  });

  it("refuse le calendrier et le jour sans droit sur les rattrapages (403)", async () => {
    const entityId = await setUpEntity(staff);
    await readerStaff(ctx, "compta-lecture", "read");
    const reader = ctx.asSub("compta-lecture");
    await reader.get(`${ADJUSTMENTS}/days?entityId=${entityId}&month=2026-11`).expect(403);
    await reader.get(`${ADJUSTMENTS}/day?entityId=${entityId}&day=2026-11-02`).expect(403);
  });
});
