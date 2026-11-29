/**
 * E2E du **livré corrigé sous une remise de panier**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 34, B2) : les parts `delivery_note_discounts` ne s'écrivent qu'une fois à
 * la remise ; corrigé, le bon les REMPLACE dans la même unité, et la facture
 * comme le bon v2 portent les parts neuves.
 *
 * La remise de retrait (10 %) est posée par la vraie route des promotions.
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import { simulateInvoiceDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-dossier.js";
import {
  BILLABLE_INVOICE_ORDER_SELECT,
  toBillableInvoiceOrder,
} from "../src/lafoliecoffee/accounting/infrastructure/billable-invoice-order.mapper.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  approve,
  moneyOf,
  noteOf,
  propose,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, type E2eContext } from "./e2e-harness.js";
import { pickupSite } from "./order-factory.js";
import { poseSiteDiscount } from "./promotion-fixtures.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  const ten = { mode: "percent" as const, value: 1_000 };
  await poseSiteDiscount(ctx.asSub(E2E_STAFF_SUB), await pickupSite(ctx.prisma), { b2b: ten });
});

describe("le livré corrigé et la remise de panier", () => {
  it("🔴 les parts du bon v2 remplacent celles de la remise, et la facture les porte", async () => {
    const { author, approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    const remitted = await noteOf(ctx, order.id);
    expect(remitted.discountCents ?? 0).toBeGreaterThan(0);
    expect(remitted.discounts.map((part) => part.amountCents)).toEqual([remitted.discountCents]);

    const { proposalId, seen } = await propose(author.agent, order.id, 3);
    await approve(ctx, approver.agent, proposalId);

    const corrected = await noteOf(ctx, order.id);
    expect(corrected.contentVersion).toBe(2);
    expect(corrected.discountCents ?? 0).toBeGreaterThan(0);
    expect(corrected.discountCents ?? 0).toBeLessThan(remitted.discountCents ?? 0);
    expect(corrected.discounts).toHaveLength(1);
    expect(corrected.discounts[0]).toMatchObject({
      orderDiscountId: remitted.discounts[0]?.orderDiscountId,
      amountCents: corrected.discountCents,
    });
    expect(await moneyOf(ctx, order.id)).toEqual({
      billable: seen.billableAfterCents,
      collection: seen.billableAfterCents,
    });

    const row = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      select: BILLABLE_INVOICE_ORDER_SELECT,
    });
    const frozen = toBillableInvoiceOrder(row);
    // Les parts de la facture sont celles du bon v2, par taux.
    const invoiced = (frozen.basketDiscounts ?? []).flatMap((discount) => discount.parts ?? []);
    expect(invoiced.reduce((sum, part) => sum + part.amountCents, 0)).toBe(corrected.discountCents);
    expect(frozen.discountCents).toBe(corrected.discountCents);
    const dossier = simulateInvoiceDossier([frozen]);
    expect(dossier.invoice.totalCents).toBe(seen.billableAfterCents);
    expect(dossier.differenceCents).toBe(0);
    expect(dossier.inconsistentOrders).toEqual([]);
  });
});
