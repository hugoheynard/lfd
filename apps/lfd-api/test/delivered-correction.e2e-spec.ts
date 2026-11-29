/**
 * E2E du **livré corrigé** (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 33 révisé par le § 34, lot P6).
 *
 * Ce que seul le vrai serveur prouve, par la vraie validation à deux (une
 * personne propose, une autre valide) :
 * - corrigée de 2 sur 5 : le bon remis passe en version 2 sous sa cause, le
 *   solde descend, la ligne d'encaissement suit, et la facture porte 3
 *   articles — ses LIGNES et sa ventilation, pas seulement son total ;
 * - la refaire avant la facture : le solde suit la seconde ;
 * - une commande engagée : refus, et rien n'a bougé ;
 * - le réconciliateur rejoué ne trouve aucun écart et ne réécrit rien.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import { CommandBus } from "@nestjs/cqrs";

import {
  ReconcileDeliveryNotesCommand,
  type DeliveryNoteReconciliationReport,
} from "../src/lafoliecoffee/delivery-notes/application/commands/reconcile-delivery-notes.command.js";
import { simulateInvoiceDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-dossier.js";
import {
  BILLABLE_INVOICE_ORDER_SELECT,
  toBillableInvoiceOrder,
} from "../src/lafoliecoffee/accounting/infrastructure/billable-invoice-order.mapper.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  BASE,
  CROISSANT,
  approve,
  moneyOf,
  noteOf,
  previewOf,
  propose,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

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

async function invoiceOf(orderId: string) {
  const row = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: BILLABLE_INVOICE_ORDER_SELECT,
  });
  const frozen = toBillableInvoiceOrder(row);
  return { frozen, dossier: simulateInvoiceDossier([frozen]) };
}

describe("corriger le livré, par la validation à deux", () => {
  it("🔴 corrigée de 2 sur 5 : bon v2, solde et encaissement, et la facture porte 3 articles", async () => {
    const { author, approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    const before = await moneyOf(ctx, order.id);
    expect((await noteOf(ctx, order.id)).contentVersion).toBe(1);

    const { proposalId, seen } = await propose(author.agent, order.id, 3);

    expect(seen.billableBeforeCents).toBe(before.billable);
    expect(seen.billableAfterCents).toBeLessThan(seen.billableBeforeCents);
    // Proposer ne corrige rien.
    expect((await noteOf(ctx, order.id)).contentVersion).toBe(1);
    expect(await moneyOf(ctx, order.id)).toEqual(before);

    const approval = await approve(ctx, approver.agent, proposalId);

    expect(approval).toMatchObject({ alreadyApproved: false, result: {} });
    const note = await noteOf(ctx, order.id);
    expect(note.contentVersion).toBe(2);
    expect(note.lines.map((line) => [line.sku, line.quantity])).toEqual([[CROISSANT, 3]]);
    expect(note.versions.map((version) => [version.contentVersion, version.cause])).toEqual([
      [1, "born"],
      [2, "corrected_after_handover"],
    ]);
    expect(await moneyOf(ctx, order.id)).toEqual({
      billable: seen.billableAfterCents,
      collection: seen.billableAfterCents,
    });
    expect(
      await ctx.prisma.deliveryNoteCorrection.findMany({ where: { orderId: order.id } }),
    ).toEqual([
      expect.objectContaining({
        departing: [{ sku: CROISSANT, quantity: 3 }],
        reasonCode: "shortfall_not_declared",
        reason: "Manque non déclaré au départ — deux écrasés au fond du sac",
        recordedByStaffId: author.id,
        proposalId,
        replacesId: null,
        replacedAt: null,
      }),
    ]);
    expect(await ctx.prisma.accountingAdjustment.findMany()).toEqual([
      expect.objectContaining({
        orderId: order.id,
        gesture: "delivered_correction",
        reasonCode: "shortfall_not_declared",
        staffUserId: author.id,
        proposalId,
        approvedByStaffId: approver.id,
        selfApproved: false,
      }),
    ]);
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "order.delivered_corrected", subjectId: order.id },
      }),
    ).toBe(1);

    const { frozen, dossier } = await invoiceOf(order.id);
    expect(frozen.lines.map((line) => [line.sku, line.quantity])).toEqual([[CROISSANT, 3]]);
    expect(frozen.totalCents).toBe(seen.billableAfterCents);
    expect(frozen.vatShares).toEqual(
      (
        await ctx.prisma.order.findUniqueOrThrow({
          where: { id: order.id },
          select: { billableVatShares: true },
        })
      ).billableVatShares,
    );
    expect(dossier.invoice.lines.map((line) => [line.sku, line.quantityThousandths])).toEqual([
      [CROISSANT, 3_000],
    ]);
    expect(dossier.invoice.totalCents).toBe(seen.billableAfterCents);
    expect(dossier.differenceCents).toBe(0);
    expect(dossier.inconsistentOrders).toEqual([]);
  });

  it("la refaire avant la facture : la seconde remplace la première, le solde la suit", async () => {
    const { author, approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    await approve(ctx, approver.agent, (await propose(author.agent, order.id, 3)).proposalId);

    const second = await propose(author.agent, order.id, 4);
    await approve(ctx, approver.agent, second.proposalId);

    expect(await moneyOf(ctx, order.id)).toEqual({
      billable: second.seen.billableAfterCents,
      collection: second.seen.billableAfterCents,
    });
    const rows = await ctx.prisma.deliveryNoteCorrection.findMany({
      where: { orderId: order.id },
      orderBy: { recordedAt: "asc" },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.replacedAt).not.toBeNull();
    expect(rows[1]).toMatchObject({ replacesId: rows[0]?.id, replacedAt: null });
    const note = await noteOf(ctx, order.id);
    expect(note.contentVersion).toBe(3);
    expect(note.lines.map((line) => line.quantity)).toEqual([4]);
  });

  it("🔴 une commande engagée : l'aperçu refuse, et rien n'a bougé", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    await ctx.prisma.orderCollection.update({
      where: { orderId: order.id },
      data: {
        state: "settled_otherwise",
        settledNote: "réglé par virement",
        settledByStaffId: author.id,
      },
    });
    const before = await moneyOf(ctx, order.id);

    const preview = await previewOf(author.agent, order.id, 3);

    expect(preview).toMatchObject({ kind: "refused", code: "delivery_notes.correction.engaged" });
    const refused = await author.agent
      .post(`${BASE}/orders/${order.id}/delivered-correction/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({
        departing: [{ sku: CROISSANT, quantity: 3 }],
        reasonCode: "shortfall_not_declared",
        reason: "",
        seen: { billableBeforeCents: before.billable ?? 0, billableAfterCents: 1 },
      });
    expect(refused.status).toBe(409);
    expect(await moneyOf(ctx, order.id)).toEqual(before);
    expect((await noteOf(ctx, order.id)).contentVersion).toBe(1);
    expect(await ctx.prisma.deliveryNoteCorrection.count()).toBe(0);
    expect(await ctx.prisma.accountingAdjustmentProposal.count()).toBe(0);
  });

  it("une saisie qui oublie l'article de la commande est un 400, avant tout calcul", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);

    await author.agent
      .post(`${BASE}/orders/${order.id}/delivered-correction/preview`)
      .send({ departing: [{ sku: "VIE-002-1", quantity: 1 }] })
      .expect(400);
  });

  it("🔴 le réconciliateur, rejoué après la correction, ne trouve aucun écart et ne réécrit rien", async () => {
    const { author, approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    const { proposalId, seen } = await propose(author.agent, order.id, 3);
    await approve(ctx, approver.agent, proposalId);

    const report = await ctx.app
      .get(CommandBus)
      .execute<ReconcileDeliveryNotesCommand, DeliveryNoteReconciliationReport>(
        new ReconcileDeliveryNotesCommand(),
      );

    expect(report).toMatchObject({
      created: 0,
      advanced: 0,
      voided: 0,
      completed: 0,
      failed: 0,
      unrepaired: [],
      terms: { gaps: [] },
      billing: { closed: 0, corrected: 0, gaps: [] },
    });
    expect((await noteOf(ctx, order.id)).contentVersion).toBe(2);
    expect((await moneyOf(ctx, order.id)).billable).toBe(seen.billableAfterCents);
  });
});
