/**
 * E2E — **une offerte s'ouvre au pointage, sous son client, sans argent**
 * (voir `documentation/comptabilite/facturation/commandes-a-zero-et-offertes.md`,
 * § 7).
 *
 * Ce que seul le vrai serveur prouve :
 * - une commande offerte, remise dans la période du client, apparaît sous la
 *   clôture du client (vue par clôture et vue par jour), à côté de ses
 *   factures et hors d'elles : aucun compte, aucun bon de facture ne la porte ;
 * - sa correction se propose et se valide depuis là ; la proposition se dit
 *   « sans argent » (`withoutMoney`), aucune ligne d'argent ne naît ;
 * - la clôture et la facture du mois du client sont celles qu'elles auraient
 *   été sans elle.
 *
 * Aucune date absolue : la clôture est celle du mois précédent (la scène des
 * prélèvements), le service trois jours avant.
 */
import { addDays, instantToLocal, type AdjustmentProposalsView } from "@lfd/contracts";
import { type PointageClosuresView, type PointageDayView } from "@lfd/backoffice-contracts";
import { CommandBus } from "@nestjs/cqrs";

import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import {
  closesAt,
  clock,
  ctx,
  DAY_MS,
  HOUR_MS,
  invoicedPayer,
  month,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { approve, CROISSANT, noteOf, propose, team } from "./delivered-correction-scene.js";
import { E2E_STAFF_ID, jsonBody } from "./e2e-harness.js";
import { pickupSite, placeOrderForCustomer, type PlacedTestOrder } from "./order-factory.js";

useCollectionReturnScene();

const MONTHLY = "/admin/accounting/monthly-invoices";
const ADJUSTMENTS = "/admin/accounting/adjustments";
const SERVED_DAYS_BEFORE = 3;
const LEAD_DAYS = 3;
const TASTING = {
  nature: "tasting",
  note: "Dégustation chez le client",
  notifyCustomer: false,
} as const;

/** Offerte par l'équipe, servie trois jours avant la clôture, remise deux heures après. */
async function offeredAndHandedOver(companyId: string, ownerId: string): Promise<PlacedTestOrder> {
  const servedAt = new Date(closesAt.getTime() - SERVED_DAYS_BEFORE * DAY_MS);
  const placedAt = new Date(servedAt.getTime() - LEAD_DAYS * DAY_MS);
  const now = clock.now();
  clock.set(placedAt);
  try {
    const order = await placeOrderForCustomer(ctx, {
      staffUserId: E2E_STAFF_ID,
      companyId,
      buyerUserId: ownerId,
      settlement: "offered",
      offer: TASTING,
      placedAt,
      forDay: instantToLocal(servedAt).day,
      fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
      lines: [{ sku: CROISSANT, quantity: 5 }],
    });
    await ctx.app
      .get(CommandBus)
      .execute(
        new MarkOrderFulfilledCommand(
          order.orderNumber,
          E2E_STAFF_ID,
          new Date(servedAt.getTime() + 2 * HOUR_MS),
          "scan",
        ),
      );
    await ctx.drain();
    return order;
  } finally {
    clock.set(now);
  }
}

async function closuresOf(entityId: string): Promise<PointageClosuresView> {
  const from = instantToLocal(month.cycle().startsAt).day;
  const to = addDays(instantToLocal(closesAt).day, 1);
  return jsonBody<PointageClosuresView>(
    await staff().get(`${ADJUSTMENTS}/closures`).query({ entityId, from, to }).expect(200),
  );
}

function closureAt(view: PointageClosuresView) {
  const closure = view.closures.find((one) => one.closesAt === closesAt.toISOString());
  if (closure === undefined) {
    throw new Error("La clôture du mois n'est pas servie.");
  }
  return closure;
}

async function payerWithOwner(entityId: string) {
  const companyId = await invoicedPayer(ctx, staff, entityId, closesAt, { ownerSub: "o3-owner" });
  const owner = await ctx.prisma.user.findFirstOrThrow({ where: { email: "o3-owner@port.test" } });
  return { companyId, ownerId: owner.id };
}

describe("l'offerte au pointage", () => {
  it("🔴 sous son client, hors de ses factures ; corrigée de là, sans argent ; facture inchangée", async () => {
    const entityId = await setUpEntity(staff);
    const { companyId, ownerId } = await payerWithOwner(entityId);
    const before = closureAt(await closuresOf(entityId));
    const offered = await offeredAndHandedOver(companyId, ownerId);

    const closure = closureAt(await closuresOf(entityId));
    expect(closure.offered).toEqual([
      expect.objectContaining({
        orderId: offered.id,
        payerCompanyId: companyId,
        totalCents: 0,
        gaps: [],
        pointage: null,
        heldForPointage: false,
      }),
    ]);
    expect(closure.offered?.[0]?.offeredValueCents).toBeGreaterThan(0);
    // Hors des factures : les comptes et les bons sont ceux d'avant l'offerte.
    expect(closure.orderCount).toBe(before.orderCount);
    expect(closure.toPointCount).toBe(before.toPointCount);
    expect(closure.groups.flatMap((g) => (g.orders ?? []).map((o) => o.orderId))).not.toContain(
      offered.id,
    );

    const receivedOn = closure.offered?.[0]?.receivedOn ?? "";
    const day = jsonBody<PointageDayView>(
      await staff().get(`${ADJUSTMENTS}/day`).query({ entityId, day: receivedOn }).expect(200),
    );
    expect(day.closures.flatMap((one) => one.offered ?? []).map((o) => o.orderId)).toEqual([
      offered.id,
    ]);

    const { author, approver } = await team(ctx);
    const { proposalId, seen } = await propose(author.agent, offered.id, 3);
    expect(seen).toEqual({ billableBeforeCents: 0, billableAfterCents: 0 });
    const pending = closureAt(await closuresOf(entityId)).offered?.[0];
    expect(pending?.gaps).toEqual(["proposal_pending"]);
    const proposals = jsonBody<AdjustmentProposalsView>(
      await approver.agent.get(`${ADJUSTMENTS}/proposals`).query({ status: "pending" }).expect(200),
    );
    expect(proposals.proposals.find((p) => p.id === proposalId)?.withoutMoney).toBe("offered");

    await approve(ctx, approver.agent, proposalId);
    expect((await noteOf(ctx, offered.id)).contentVersion).toBe(2);
    expect(await ctx.prisma.orderCollection.count({ where: { orderId: offered.id } })).toBe(0);

    await staff()
      .post(MONTHLY)
      .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
      .expect(200);
    const invoice = await ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: companyId },
    });
    const billed = await ctx.prisma.order.aggregate({
      where: { companyId, offerNature: null },
      _sum: { totalCents: true },
    });
    expect(invoice.totalTtcCents).toBe(billed._sum.totalCents);
    expect(await ctx.prisma.invoiceOrder.count({ where: { orderId: offered.id } })).toBe(0);
    expect(await ctx.prisma.orderPointage.count({ where: { orderId: offered.id } })).toBe(0);
  });
});
