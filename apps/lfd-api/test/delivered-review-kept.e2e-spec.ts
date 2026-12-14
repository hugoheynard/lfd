/**
 * E2E de **« Revoir le bon remis » — repris ou laissé**
 * (`documentation/comptabilite/facturation/plan-revoir-le-bon-remis.md`, § 2.11).
 *
 * Ce que seul le vrai serveur prouve, par la vraie validation à deux et la
 * vraie lecture de la facture du mois :
 * - un article d'origine laissé au client reste facturé, et son remplaçant
 *   l'est au prix du remplaçant — la facture au centime, comme un article en
 *   plus ;
 * - laissé et repris au prix d'origine dans une même revue : le remplaçant
 *   laissé n'est pas ramené par la remise de plafond.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import { CROISSANT, remittedAccountOrder, team } from "./delivered-correction-scene.js";
import { invoiceOf, reviewed } from "./delivered-review-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { BAGUETTE_ARTISANE, PAIN_AU_CHOCOLAT } from "./substitution-scene.js";

/** Le pain aux raisins du semis, au taux du croissant. */
const PAIN_AUX_RAISINS = "VIE-004-1";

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

/** 2 croissants abîmés laissés au client, 2 pains au chocolat donnés à la place. */
const KEPT = {
  replacedSku: CROISSANT,
  replacedQuantity: 2,
  replacementSku: PAIN_AU_CHOCOLAT,
  replacementQuantity: 2,
  originalKept: true,
};

/** Les compléments écrits pour cette origine, par sorte. */
async function linksOf(originId: string) {
  return ctx.prisma.orderSupplement.findMany({
    where: { originOrderId: originId },
    select: { orderId: true, kind: true },
  });
}

describe("l'article d'origine laissé au client", () => {
  it("🔴 laissé, facturé : le bon ne change pas, le remplaçant au prix du remplaçant — la facture au centime", async () => {
    const members = await team(ctx);
    // Le témoin : la même commande, et les mêmes pains au chocolat en articles en plus.
    const witness = await remittedAccountOrder(ctx, 5);
    const witnessExtras = await reviewed(ctx, witness.id, members, {
      extras: [{ sku: PAIN_AU_CHOCOLAT, quantity: 2 }],
    });
    const expected = await invoiceOf(ctx, witness.id, [witness.id, witnessExtras]);

    const origin = await remittedAccountOrder(ctx, 5);
    const supplementId = await reviewed(ctx, origin.id, members, {
      replacements: [KEPT],
      replacementPricing: "replacement",
    });
    const after = await invoiceOf(ctx, origin.id, [origin.id, supplementId]);

    expect(after.categories).toEqual(expected.categories);
    expect(after.totalCents).toBe(expected.totalCents);
    // Le bon d'origine n'a pas changé : aucune correction, un complément « en plus ».
    expect(await ctx.prisma.deliveryNoteCorrection.count({ where: { orderId: origin.id } })).toBe(
      0,
    );
    expect((await linksOf(origin.id)).map((link) => link.kind)).toEqual(["supplement"]);
    // La proposition garde le remplacement laissé.
    const proposal = await ctx.prisma.accountingAdjustmentProposal.findFirstOrThrow({
      where: { orderId: origin.id, gesture: "delivered_review" },
    });
    expect(proposal.payload).toMatchObject({ replacements: [{ originalKept: true }] });
  });

  it("🔴 laissé et repris au prix d'origine : le remplaçant laissé n'est pas ramené par le plafond", async () => {
    const members = await team(ctx);
    const others = [{ sku: PAIN_AUX_RAISINS, quantity: 3 }];
    const takenBack = {
      replacedSku: CROISSANT,
      replacedQuantity: 2,
      replacementSku: PAIN_AU_CHOCOLAT,
      replacementQuantity: 2,
    };
    // Le témoin : le même remplacement repris, et la baguette en article en plus.
    const witness = await remittedAccountOrder(ctx, 5, others);
    const witnessMain = await reviewed(ctx, witness.id, members, {
      replacements: [takenBack],
      extras: [{ sku: BAGUETTE_ARTISANE, quantity: 1 }],
      replacementPricing: "as_ordered",
    });
    const witnessExtras = (await linksOf(witness.id)).find((link) => link.kind === "supplement");
    const expected = await invoiceOf(ctx, witness.id, [
      witness.id,
      witnessMain,
      witnessExtras?.orderId ?? "",
    ]);

    const origin = await remittedAccountOrder(ctx, 5, others);
    const mainId = await reviewed(ctx, origin.id, members, {
      replacements: [
        takenBack,
        {
          replacedSku: PAIN_AUX_RAISINS,
          replacedQuantity: 1,
          replacementSku: BAGUETTE_ARTISANE,
          replacementQuantity: 1,
          originalKept: true,
        },
      ],
      replacementPricing: "as_ordered",
    });
    const links = await linksOf(origin.id);
    expect(links.map((link) => link.kind).sort()).toEqual(["substitution", "supplement"]);
    const keptId = links.find((link) => link.kind === "supplement")?.orderId ?? "";
    const ceilings = await ctx.prisma.orderDiscount.findMany({
      where: { orderId: { in: [mainId, keptId] }, kind: "ceiling" },
      select: { orderId: true },
    });
    expect(ceilings.map((one) => one.orderId)).toEqual([mainId]);
    const after = await invoiceOf(ctx, origin.id, [origin.id, mainId, keptId]);
    expect(after.categories).toEqual(expected.categories);
    expect(after.totalCents).toBe(expected.totalCents);
  });
});
