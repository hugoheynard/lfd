/**
 * E2E des **pièces citées d'une facture** (`invoice_reference`, plan
 * `documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 5,
 * § 9.1).
 *
 * Ce que seul le vrai SQL prouve : l'émission écrit une pièce citée par bon
 * dans sa propre transaction ; le déclencheur de transition est retiré, une
 * ligne d'`invoice_order` qui arrive sans elle reste sans elle ; une pièce
 * citée ne se retouche pas. Les dates d'émission ne
 * sont jamais comparées à l'horloge.
 */
import { InvoiceFontSource } from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import {
  NoFonts,
  entityWithPrefix,
  issueTwoOrders,
  stubAdminVerifier,
} from "./invoice-two-orders-scene.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: InvoiceFontSource, value: new NoFonts() },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function referencesOf(invoiceId: string) {
  return ctx.prisma.invoiceReference.findMany({
    where: { invoiceId },
    orderBy: { position: "asc" },
  });
}

describe("l'émission écrit ses pièces citées", () => {
  it("une par bon, au rang du bon, BL et référence de l'acheteur compris", async () => {
    const invoice = await issueTwoOrders(ctx, await entityWithPrefix(ctx));

    const references = await referencesOf(invoice.id);

    expect(
      references.map((cited) => [
        cited.position,
        cited.reference,
        cited.buyerReference,
        cited.despatchAdviceNumbers,
      ]),
    ).toEqual([
      [0, "ORD-1", "PO-1", ["BL-1"]],
      [1, "ORD-2", null, []],
    ]);
  });
});

describe("le déclencheur de transition est retiré", () => {
  /**
   * Un bon écrit sans sa pièce citée reste sans elle : l'émission écrit
   * elle-même ses pièces citées, et plus rien ne les recopie à la
   * validation. Le seul INSERT brut de ce bloc, et c'est son sujet.
   */
  it("n'écrit plus la pièce citée d'un bon qui arrive sans elle", async () => {
    const invoice = await issueTwoOrders(ctx, await entityWithPrefix(ctx));

    await ctx.prisma.$executeRaw`
      INSERT INTO "public"."invoice_order"
        ("invoice_id", "invoice_type", "order_id", "order_number", "received_on",
         "delivery_note_numbers", "free_delivery", "external_order_number", "pretax_cents", "position")
      VALUES (${invoice.id}, '380', 'o_legacy', 'ORD-LEGACY', DATE '2026-09-29',
              ARRAY['BL-9'], NULL, NULL, 1234, 2)`;

    expect(
      await ctx.prisma.invoiceReference.count({ where: { invoiceId: invoice.id, position: 2 } }),
    ).toBe(0);
  });

  it("ne double pas la pièce citée que l'émission a déjà écrite", async () => {
    const invoice = await issueTwoOrders(ctx, await entityWithPrefix(ctx));

    expect(await ctx.prisma.invoiceReference.count({ where: { invoiceId: invoice.id } })).toBe(2);
  });

  it("une pièce citée ne se retouche ni ne s'efface", async () => {
    const invoice = await issueTwoOrders(ctx, await entityWithPrefix(ctx));

    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "public"."invoice_reference" SET "reference" = 'X' WHERE "invoice_id" = ${invoice.id}`,
    ).rejects.toThrow(/invoice_reference_immutable/u);
    await expect(
      ctx.prisma
        .$executeRaw`DELETE FROM "public"."invoice_reference" WHERE "invoice_id" = ${invoice.id}`,
    ).rejects.toThrow(/invoice_reference_immutable/u);
  });
});
