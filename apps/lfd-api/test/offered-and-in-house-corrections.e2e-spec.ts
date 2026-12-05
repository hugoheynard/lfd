/**
 * E2E — **les commandes offertes et internes se corrigent, sans argent**
 * (plan `documentation/comptabilite/facturation/plan-commandes-a-zero-et-offertes.md`,
 * § 2.2 et § 2.3, lot O1).
 *
 * Ce que seul le vrai serveur prouve, par la vraie validation à deux :
 * - une offerte dont le livré est corrigé : son bon passe en version 2 et
 *   reste à zéro, son solde reste à zéro, sa valeur offerte suit ce qui est
 *   parti, et aucune ligne d'argent n'existe — ni encaissement, ni facture,
 *   ni lot ;
 * - le complément d'une offerte naît offert comme elle, à total nul ;
 * - une commande interne corrigée voit son bon monter au-delà de la version
 *   que son récapitulatif a figée : le récapitulatif la signale, et se
 *   réémet.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import { instantToLocal } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { approve, CROISSANT, noteOf, propose, team } from "./delivered-correction-scene.js";
import { proposeSupplement } from "./delivered-supplement-scene.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import {
  inHouseBuyer,
  inHouseSince,
  inLastClosedMonth,
  runRecaps,
} from "./in-house-recap-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import {
  handOver,
  pickupSite,
  placeOrderForCustomer,
  type PlacedTestOrder,
} from "./order-factory.js";
import { placeServedOrder } from "./served-order.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TASTING = {
  nature: "tasting",
  note: "Dégustation chez le client",
  notifyCustomer: false,
} as const;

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

/** Cinq croissants offerts par l'équipe à un pro au compte, servis hier, remis maintenant. */
async function remittedOfferedOrder(quantity: number): Promise<PlacedTestOrder> {
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: "auth0|offerte-corrigee" });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  const served = new Date(daysAgo(1));
  const order = await placeOrderForCustomer(ctx, {
    staffUserId: E2E_STAFF_ID,
    companyId: company.id,
    buyerUserId: buyer.id,
    settlement: "offered",
    offer: TASTING,
    placedAt: new Date(served.getTime() - 3 * DAY_MS),
    forDay: instantToLocal(served).day,
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines: [{ sku: CROISSANT, quantity }],
  });
  await handOver(ctx, order);
  return order;
}

/** Ce que l'argent dit d'une commande : son solde, et toute ligne qui encaisserait. */
async function moneyLinesOf(orderId: string) {
  const order = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      totalCents: true,
      billableTotalCents: true,
      offerNature: true,
      offerNote: true,
      offeredTotalCents: true,
      offeredVatCents: true,
      intendedSettlement: true,
    },
  });
  return {
    ...order,
    collections: await ctx.prisma.orderCollection.count({ where: { orderId } }),
    invoiced: await ctx.prisma.invoiceOrder.count({ where: { orderId } }),
  };
}

async function expectNoMoneyAnywhere(): Promise<void> {
  expect(await ctx.prisma.orderCollection.count()).toBe(0);
  expect(await ctx.prisma.invoice.count()).toBe(0);
  expect(await ctx.prisma.collectionBatchLine.count()).toBe(0);
}

describe("une offerte se corrige, sans argent", () => {
  it("🔴 son livré corrigé et validé : le bon reste à zéro, la valeur offerte suit, rien d'argent", async () => {
    const order = await remittedOfferedOrder(5);
    const before = await moneyLinesOf(order.id);
    expect(before).toMatchObject({ totalCents: 0, billableTotalCents: 0, offerNature: "tasting" });
    expect(before.offeredTotalCents).toBeGreaterThan(0);

    const { author, approver } = await team(ctx);
    const { proposalId, seen } = await propose(author.agent, order.id, 3);
    expect(seen).toEqual({ billableBeforeCents: 0, billableAfterCents: 0 });
    await approve(ctx, approver.agent, proposalId);

    const note = await noteOf(ctx, order.id);
    expect(note.contentVersion).toBe(2);
    expect(note.lines.map((line) => line.quantity)).toEqual([3]);
    expect(note).toMatchObject({ vatCents: 0, totalCents: 0 });
    const after = await moneyLinesOf(order.id);
    expect(after).toMatchObject({
      totalCents: 0,
      billableTotalCents: 0,
      offerNature: "tasting",
      offerNote: TASTING.note,
      collections: 0,
      invoiced: 0,
    });
    expect(after.offeredTotalCents).toBeGreaterThan(0);
    expect(after.offeredTotalCents).toBeLessThan(before.offeredTotalCents ?? 0);
    expect(after.offeredVatCents).toBeLessThan(before.offeredVatCents ?? 0);
    await expectNoMoneyAnywhere();
  });

  it("🔴 son complément naît offert comme elle : même offre, total nul, rien d'argent", async () => {
    const origin = await remittedOfferedOrder(5);
    const { author, approver } = await team(ctx);

    const { proposalId, seen } = await proposeSupplement(author.agent, origin.id, [
      { sku: CROISSANT, quantity: 2 },
    ]);
    expect(seen.totalCents).toBe(0);
    const approval = await approve(ctx, approver.agent, proposalId);
    const supplementId = approval.result["supplementOrderId"];
    if (typeof supplementId !== "string") {
      throw new TypeError("La validation n'a pas rendu le complément créé.");
    }

    const supplement = await moneyLinesOf(supplementId);
    expect(supplement).toMatchObject({
      totalCents: 0,
      billableTotalCents: 0,
      offerNature: "tasting",
      offerNote: TASTING.note,
      intendedSettlement: null,
      collections: 0,
      invoiced: 0,
    });
    expect(supplement.offeredTotalCents).toBeGreaterThan(0);
    expect(
      await ctx.prisma.order.findUniqueOrThrow({
        where: { id: supplementId },
        select: { supply: true, status: true, offerNotifiesCustomer: true },
      }),
    ).toEqual({ supply: "after_the_fact", status: "fulfilled", offerNotifiesCustomer: false });
    await expectNoMoneyAnywhere();
  });
});

describe("une commande interne se corrige, et son récapitulatif se réémet", () => {
  it("🔴 le bon corrigé passe au-delà de la version figée : signalé, puis réémis", async () => {
    const resto = await inHouseBuyer(ctx, "auth0|resto-corrige");
    // Servie et remise au mois clos, par la vraie commande du commerce : le passage la compte.
    const servedAt = new Date(inLastClosedMonth(6));
    const order = await placeServedOrder(ctx, {
      buyerUserId: resto.buyerId,
      companyId: resto.companyId,
      servedAt,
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
    await inHouseSince(ctx, resto.companyId, inLastClosedMonth(0));
    const report = await runRecaps(ctx);
    const recapId = report.outcomes.find((one) => one.payerId === resto.companyId)?.recapId ?? "";
    expect(recapId).not.toBe("");

    const { author, approver } = await team(ctx);
    const { proposalId, seen } = await propose(author.agent, order.id, 3);
    expect(seen).toEqual({ billableBeforeCents: 0, billableAfterCents: 0 });
    await approve(ctx, approver.agent, proposalId);

    expect((await noteOf(ctx, order.id)).contentVersion).toBe(2);
    expect(await moneyLinesOf(order.id)).toMatchObject({
      offerNature: "in_house",
      billableTotalCents: 0,
      collections: 0,
      invoiced: 0,
    });
    const staff = ctx.asSub(E2E_STAFF_SUB);
    const signalled = jsonBody<readonly { recapId: string }[]>(
      await staff.get("/admin/in-house-recaps/revised").expect(200),
    );
    expect(signalled.map((one) => one.recapId)).toEqual([recapId]);
    const rectified = jsonBody<{ id: string }>(
      await staff
        .post(`/admin/in-house-recaps/${recapId}/reissue`)
        .set(INTENT_KEY, freshIntent())
        .send({})
        .expect(201),
    ).id;
    const detail = jsonBody<{ readonly lines: readonly { readonly quantity: number }[] }>(
      await staff.get(`/admin/in-house-recaps/${rectified}`).expect(200),
    );
    expect(detail.lines).toEqual([expect.objectContaining({ quantity: 3 })]);
    await expectNoMoneyAnywhere();
  });
});
