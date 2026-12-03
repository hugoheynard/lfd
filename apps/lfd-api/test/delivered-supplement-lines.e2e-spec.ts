/**
 * E2E du **complément à plusieurs articles**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`,
 * « Des articles en plus »), par la vraie validation à deux et la vraie
 * lecture de la facture du mois :
 * - deux articles, dont un absent de la commande d'origine, à deux taux de
 *   TVA (admis par Hugo le 2026-12-03 : une commande comme une autre) ;
 * - le palier de chacun se juge sur SA quantité totale livrée ;
 * - la facture du mois : une ligne par article du complément, et la base de
 *   chaque taux égale à la somme des bons ;
 * - plusieurs compléments sur la même origine — après un remplacement validé,
 *   puis un second complément : chacun admis, tous sur la même facture ;
 * - la route refuse plus de 50 lignes (400), avant tout calcul.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import { SUPPLEMENT_DRAFT_LINES_MAX } from "@lfd/contracts";

import { MonthlyInvoicingReader } from "../src/lafoliecoffee/accounting/domain/ports/monthly-invoicing.reader.js";
import { simulateInvoiceDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-dossier.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import {
  BASE,
  CROISSANT,
  approve,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import {
  proposeSupplement,
  supplementPreviewOf,
  supplementStateOf,
  type SupplementLineSeed,
} from "./delivered-supplement-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { PAIN_AU_CHOCOLAT, proposeSubstitution } from "./substitution-scene.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Le taux du pain au chocolat dans cette suite : un autre que celui du croissant. */
const OTHER_VAT_RATE = 20;

type Agent = ReturnType<E2eContext["asSub"]>;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  ctx.app.get(PricingMaterialsCache).invalidate();
});

/** Un barème « 15 % dès `minQuantity` pièces » sur un seul article. */
async function ladderOn(sku: string, minQuantity: number): Promise<void> {
  await ctx.prisma.volumeLadder.create({
    data: {
      id: `ladder_${sku}`,
      scopeType: "product",
      scopeId: sku,
      audienceType: "all",
      audienceId: null,
      unit: "percent",
      tiers: [{ minQuantity, value: 1_500 }],
      label: `Barème ${sku}`,
      validFrom: new Date(daysAgo(30)),
      createdBy: "e2e",
    },
  });
}

/** Le pain au chocolat passe à un autre taux, au catalogue et dans sa trace de prix. */
async function painAuChocolatAtOtherRate(): Promise<void> {
  await ctx.prisma.catalogItem.update({
    where: { sku: PAIN_AU_CHOCOLAT },
    data: { vatRatePercent: OTHER_VAT_RATE },
  });
  await ctx.prisma.catalogPriceHistory.updateMany({
    where: { productSku: "VIE-002" },
    data: { vatRatePercent: OTHER_VAT_RATE },
  });
}

/** L'aperçu d'un complément possible, et ses lignes par article. */
async function possiblePreview(agent: Agent, orderId: string, lines: SupplementLineSeed[]) {
  const preview = await supplementPreviewOf(agent, orderId, lines);
  if (preview.kind !== "possible") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  return new Map(preview.lines.map((line) => [line.sku, line]));
}

/** Validée par une autre personne : rend la commande de complément que la validation a créée. */
async function approvedSupplement(approver: Agent, proposalId: string): Promise<string> {
  const supplementId = (await approve(ctx, approver, proposalId)).result["supplementOrderId"];
  if (typeof supplementId !== "string") {
    throw new TypeError("La validation n'a pas rendu le complément créé.");
  }
  return supplementId;
}

/** Proposé puis validé : rend le complément créé. */
async function supplemented(
  author: Agent,
  approver: Agent,
  orderId: string,
  lines: SupplementLineSeed[],
): Promise<string> {
  const { proposalId } = await proposeSupplement(author, orderId, lines);
  return approvedSupplement(approver, proposalId);
}

/** La facture du mois de ces commandes, par la lecture et le calcul mêmes de la facture. */
async function invoiceOf(originId: string, orderIds: readonly string[]) {
  const settled = await supplementStateOf(ctx, originId);
  const day = new Date(`${settled.settledOn?.toISOString().slice(0, 10) ?? ""}T00:00:00.000Z`);
  const billable = await ctx.app
    .get(MonthlyInvoicingReader)
    .uninvoicedOrders(new Date(day.getTime() - DAY_MS), new Date(day.getTime() + DAY_MS));
  const orders = billable.filter((order) => orderIds.includes(order.orderId));
  expect(orders).toHaveLength(orderIds.length);
  expect(new Set(orders.map((order) => order.billedCompanyId)).size).toBe(1);
  return simulateInvoiceDossier(orders.map((order) => order.frozen));
}

/** Σ HT des lignes des bons remis de ces commandes, par taux. */
async function notesHtByRate(orderIds: readonly string[]): Promise<Map<number, number>> {
  const lines = await ctx.prisma.deliveryNoteLine.findMany({
    where: { note: { orderId: { in: [...orderIds] }, status: "handed_over" } },
    select: { vatRate: true, lineTotalCents: true },
  });
  const byRate = new Map<number, number>();
  for (const line of lines) {
    const rate = Number(line.vatRate);
    byRate.set(rate, (byRate.get(rate) ?? 0) + line.lineTotalCents);
  }
  return byRate;
}

describe("des articles en plus, en une seule proposition", () => {
  it("🔴 deux articles, dont un absent de l'origine, à deux taux : un palier chacun, une ligne chacun, la base de chaque taux égale aux bons", async () => {
    await ladderOn(CROISSANT, 10);
    await ladderOn(PAIN_AU_CHOCOLAT, 4);
    await painAuChocolatAtOtherRate();
    ctx.app.get(PricingMaterialsCache).invalidate();
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 8);
    const originState = await supplementStateOf(ctx, origin.id);
    const originCroissant = originState.lines.find((line) => line.sku === CROISSANT);

    const three = await possiblePreview(author.agent, origin.id, [
      { sku: CROISSANT, quantity: 2 },
      { sku: PAIN_AU_CHOCOLAT, quantity: 3 },
    ]);
    const four = await possiblePreview(author.agent, origin.id, [
      { sku: CROISSANT, quantity: 2 },
      { sku: PAIN_AU_CHOCOLAT, quantity: 4 },
    ]);

    // Huit livrés plus deux : le palier « dix » du croissant mord.
    expect(three.get(CROISSANT)?.unitPriceMillicents).toBeLessThan(
      originCroissant?.unitPriceMillicents ?? 0,
    );
    // Trois pains au chocolat : SON palier « quatre » ne mord pas, les croissants n'y comptent pas.
    expect(three.get(PAIN_AU_CHOCOLAT)?.unitPriceMillicents).toBeGreaterThan(
      four.get(PAIN_AU_CHOCOLAT)?.unitPriceMillicents ?? Number.MAX_SAFE_INTEGER,
    );
    expect([...three.values()].map((line) => [line.sku, line.vatRate])).toEqual([
      [CROISSANT, 5.5],
      [PAIN_AU_CHOCOLAT, OTHER_VAT_RATE],
    ]);

    const supplementId = await supplemented(author.agent, approver.agent, origin.id, [
      { sku: CROISSANT, quantity: 2 },
      { sku: PAIN_AU_CHOCOLAT, quantity: 3 },
    ]);
    const dossier = await invoiceOf(origin.id, [origin.id, supplementId]);

    expect(
      dossier.invoice.lines.map((line) => [
        line.sku,
        line.quantityThousandths,
        line.substitution?.phrase ?? null,
      ]),
    ).toEqual([
      [CROISSANT, 8_000, null],
      [CROISSANT, 2_000, `Complément de ${origin.orderNumber}`],
      [PAIN_AU_CHOCOLAT, 3_000, `Complément de ${origin.orderNumber}`],
    ]);
    const notes = await notesHtByRate([origin.id, supplementId]);
    expect(dossier.invoice.vat.categories.map((category) => category.rate)).toEqual([
      5.5,
      OTHER_VAT_RATE,
    ]);
    for (const category of dossier.invoice.vat.categories) {
      expect(category.allowances.every((part) => part.amountCents === 0)).toBe(true);
      expect(category.taxableBaseCents).toBe(notes.get(category.rate));
    }
    expect(dossier.differenceCents).toBe(0);
    expect(dossier.inconsistentOrders).toEqual([]);
  });

  it("🔴 un second complément du même article compte le premier : six livrés, deux, puis deux font le palier « dix »", async () => {
    // Régression : le palier ne lisait que le bon de l'origine et la demande en cours.
    await ladderOn(CROISSANT, 10);
    ctx.app.get(PricingMaterialsCache).invalidate();
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 6);
    const originState = await supplementStateOf(ctx, origin.id);
    const originPrice = originState.lines.find(
      (line) => line.sku === CROISSANT,
    )?.unitPriceMillicents;

    // Six plus deux : huit, sous le palier.
    const first = await possiblePreview(author.agent, origin.id, [{ sku: CROISSANT, quantity: 2 }]);
    expect(first.get(CROISSANT)?.unitPriceMillicents).toBe(originPrice);
    await supplemented(author.agent, approver.agent, origin.id, [{ sku: CROISSANT, quantity: 2 }]);

    // Six plus deux déjà complétés plus deux : dix, le palier mord.
    const second = await possiblePreview(author.agent, origin.id, [
      { sku: CROISSANT, quantity: 2 },
    ]);
    expect(second.get(CROISSANT)?.unitPriceMillicents).toBeLessThan(originPrice ?? 0);
  });

  it("🔴 après un remplacement validé, deux compléments de plus sur la même origine : admis, tous sur la même facture", async () => {
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const substitution = await proposeSubstitution(author.agent, origin.id, {
      replaced: { sku: CROISSANT, quantity: 2 },
      replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2 },
      pricing: "as_ordered",
    });
    const replacing = await approvedSupplement(approver.agent, substitution.proposalId);

    const first = await supplemented(author.agent, approver.agent, origin.id, [
      { sku: CROISSANT, quantity: 1 },
    ]);
    const second = await supplemented(author.agent, approver.agent, origin.id, [
      { sku: PAIN_AU_CHOCOLAT, quantity: 1 },
    ]);

    expect(
      (
        await ctx.prisma.orderSupplement.findMany({
          where: { originOrderId: origin.id },
          select: { orderId: true, kind: true },
        })
      )
        .map((link) => [link.orderId, link.kind])
        .sort(),
    ).toEqual(
      [
        [replacing, "substitution"],
        [first, "supplement"],
        [second, "supplement"],
      ].sort(),
    );
    const dossier = await invoiceOf(origin.id, [origin.id, replacing, first, second]);
    expect(dossier.differenceCents).toBe(0);
    expect(dossier.inconsistentOrders).toEqual([]);
  });

  it("la route refuse plus de 50 lignes (400), et rien n'est proposé", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const lines = Array.from({ length: SUPPLEMENT_DRAFT_LINES_MAX + 1 }, (_, index) => ({
      sku: `SKU-${String(index)}`,
      quantity: 1,
    }));

    const refused = await author.agent
      .post(`${BASE}/orders/${origin.id}/supplement/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({
        lines,
        reasonCode: "surplus_not_declared",
        reason: "",
        seen: { totalHtCents: 1, totalCents: 1, unitPrices: [] },
      })
      .expect(400);

    expect(jsonBody<{ code: string }>(refused).code).toBe("http.payload.invalid");
    expect(await ctx.prisma.accountingAdjustmentProposal.count()).toBe(0);
  });
});
