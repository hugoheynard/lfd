/**
 * E2E — **la livraison offerte à la saisie d'un pro**, suivie jusqu'à sa facture
 * (`documentation/commandes/passation/une-seule-saisie.md`).
 *
 * Ce que seul le vrai serveur prouve : le frais de la zone à zéro dans les
 * colonnes, la marque que la base garde, et une facture du mois qui ne réclame
 * que les articles — face à la même commande sans l'offre, qui réclame le frais.
 *
 * Aucune date absolue : le mois et l'horloge sont ceux de la scène.
 */
import { instantToLocal, type AdminPlacedOrderResponse } from "@lfd/contracts";
import type { AdminOrderEstimateView } from "@lfd/backoffice-contracts";

import {
  clock,
  closesAt,
  ctx,
  DAY_MS,
  invoicedPayer,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { jsonBody } from "./e2e-harness.js";
import { handOver } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

useCollectionReturnScene();

const ZONE_FEE_CENTS = 2_000;
const ADDRESS = {
  label: "Restaurant",
  ligne1: "12 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

/** Une livraison au compte, passée par l'équipe trois jours avant son jour, puis servie. */
async function delivered(companyId: string, over: Record<string, unknown>) {
  const { userId } = await ctx.prisma.membership.findFirstOrThrow({ where: { companyId } });
  const address = await ctx.prisma.address.create({
    data: {
      ...ADDRESS,
      companyId,
      kind: "delivery",
      isDefault: true,
      deliverySpecs: {
        note: "",
        slotList: { mode: "everyday", slots: [] },
        deliveryContact: null,
        gps: null,
        signatureRequired: null,
        windowMode: "deadline",
        deadlines: { mode: "everyday", times: ["10:00"] },
      },
    },
  });
  const servedAt = new Date(closesAt.getTime() - 3 * DAY_MS);
  const now = clock.now();
  clock.set(new Date(servedAt.getTime() - 3 * DAY_MS));
  try {
    const body = {
      companyId,
      buyerUserId: userId,
      settlement: "account",
      requestedDeliveryDate: instantToLocal(servedAt).day,
      fulfillmentMethod: "delivery",
      pickupAddressId: null,
      deliveryAddress: ADDRESS,
      deliveryAddressId: address.id,
      requestedWindow: { start: null, end: "10:00" },
      note: "",
      lines: [{ sku: "VIE-001-1", quantity: 20 }],
      ...over,
    };
    const seen = jsonBody<AdminOrderEstimateView>(
      await staff().post("/admin/orders/estimate").send(body).expect(200),
    );
    expect(seen.refusal).toBeNull();
    const placed = jsonBody<AdminPlacedOrderResponse>(
      await staff()
        .post("/admin/orders")
        .set(INTENT_KEY, freshIntent())
        .send({ ...body, expectedTotalCents: seen.amounts?.totalCents })
        .expect(201),
    );
    await handOver(ctx.prisma, { ...placed, createdAt: servedAt });
    return ctx.prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
  } finally {
    clock.set(now);
  }
}

/** Le TTC de la facture du mois, et celui des commandes qu'elle porte. */
async function invoiced(entityId: string): Promise<{ invoice: number; orders: readonly string[] }> {
  await staff()
    .post("/admin/accounting/monthly-invoices")
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
  const invoice = await ctx.prisma.invoice.findFirstOrThrow();
  const orders = await ctx.prisma.invoiceOrder.findMany({ where: { invoiceId: invoice.id } });
  return { invoice: invoice.totalTtcCents, orders: orders.map((order) => order.orderId) };
}

describe("la livraison offerte à la saisie d'un pro", () => {
  it.each([
    { offered: true, over: { offerDelivery: true }, fee: 0 },
    { offered: false, over: {}, fee: ZONE_FEE_CENTS },
  ])("🔴 offerte = $offered : le frais facturé est $fee", async ({ offered, over, fee }) => {
    const entityId = await setUpEntity(staff);
    const companyId = await invoicedPayer(ctx, staff, entityId, closesAt);
    await ctx.prisma.deliveryZone.create({
      data: {
        postalPrefixes: ["73150"],
        label: "Val d'Isère",
        feeMode: "amount",
        feeValue: ZONE_FEE_CENTS,
      },
    });
    const first = await ctx.prisma.order.findFirstOrThrow({ where: { companyId } });

    const order = await delivered(companyId, over);
    expect(order).toMatchObject({ deliveryFeeCents: fee, deliveryOffered: offered });
    // Hors frais, l'ordinaire : les articles restent dus.
    expect(order.subtotalCents).toBeGreaterThan(0);

    const bill = await invoiced(entityId);
    expect([...bill.orders].sort()).toEqual([first.id, order.id].sort());
    expect(bill.invoice).toBe(first.totalCents + order.totalCents);
  });
});
