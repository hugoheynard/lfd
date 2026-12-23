/**
 * E2E du **remplacement d'un article** (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`, partie 7, révisé par le § 36, lot P7b).
 *
 * Ce que seul le vrai serveur prouve, par la vraie validation à deux (une
 * personne propose, une autre valide) :
 * - 5 croissants, dont 2 remplacés par 2 pains au chocolat plus chers, au prix
 *   d'origine : le bon d'origine passe en v+1 et dit « remplacée par », le
 *   complément porte la remise de plafond, et le client ne paie pas plus
 *   qu'avant ;
 * - la facture du mois, ligne par ligne, avec la remise de plafond sous sa clé ;
 * - un remplaçant moins cher : aucune remise ; un autre taux : refus.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type { AdminOrdersPage, AdminOrderView } from "@lfd/contracts";

import { MonthlyInvoicingReader } from "../src/lafoliecoffee/accounting/domain/ports/monthly-invoicing.reader.js";
import { substitutionCeilingKey } from "../src/lafoliecoffee/accounting/domain/services/invoice-discount-allowances.js";
import { simulateInvoiceDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-dossier.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import {
  approve,
  CROISSANT,
  moneyOf,
  noteOf,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { clientNotePdfText, supplementStateOf } from "./delivered-supplement-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  BAGUETTE_ARTISANE,
  PAIN_AU_CHOCOLAT,
  proposeSubstitution,
  substitutionPreviewOf,
  type SubstitutionSeed,
} from "./substitution-scene.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const CEILING_LABEL = "Ramené au prix de l'article remplacé";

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

/** Le jour d'une colonne `@db.Date`, lu à minuit UTC. */
function dayOf(date: Date | null): string {
  return date?.toISOString().slice(0, 10) ?? "";
}

function twoReplacedBy(sku: string): SubstitutionSeed {
  return {
    replaced: { sku: CROISSANT, quantity: 2 },
    replacement: { sku, quantity: 2 },
    pricing: "as_ordered",
  };
}

/** 5 croissants, 2 remplacés par `sku`, par la validation à deux. */
async function substituted(sku: string) {
  const { author, approver } = await team(ctx);
  const origin = await remittedAccountOrder(ctx, 5);
  const before = await moneyOf(ctx, origin.id);
  const { proposalId, seen } = await proposeSubstitution(
    author.agent,
    origin.id,
    twoReplacedBy(sku),
  );
  const approval = await approve(ctx, approver.agent, proposalId);
  const supplementId = approval.result["supplementOrderId"];
  if (typeof supplementId !== "string") {
    throw new TypeError("La validation n'a pas rendu le complément créé.");
  }
  return { author, approver, origin, before, proposalId, seen, supplementId };
}

describe("un article remplacé, par la validation à deux", () => {
  it("🔴 2 croissants sur 5 remplacés par 2 pains au chocolat : bon v+1 « remplacée par », plafond, et le client ne paie pas plus", async () => {
    const { author, origin, before, proposalId, seen, supplementId } =
      await substituted(PAIN_AU_CHOCOLAT);

    // Le bon d'origine : version 2, 3 croissants, et ce qui a remplacé les 2 autres.
    const note = await noteOf(ctx, origin.id);
    const supplement = await supplementStateOf(ctx, supplementId);
    const supplementNote = supplement.deliveryNotes[0]?.number ?? null;
    expect(note.contentVersion).toBe(2);
    expect(note.lines.map((line) => [line.sku, line.quantity])).toEqual([[CROISSANT, 3]]);
    expect(note.versions.map((version) => [version.contentVersion, version.cause])).toEqual([
      [1, "born"],
      [2, "corrected_after_handover"],
    ]);
    expect(note.versions[1]?.rendered).toMatchObject({
      undelivered: [
        {
          productName: "Croissant",
          quantity: 2,
          replacedBy: [
            { productName: "Pain au chocolat", quantity: 2, noteNumber: supplementNote },
          ],
        },
      ],
    });

    // Le complément : né remis le jour de l'origine, la remise de plafond sous sa sorte.
    const origin_ = await supplementStateOf(ctx, origin.id);
    expect(supplement).toMatchObject({
      supply: "after_the_fact",
      status: "fulfilled",
      receivedOn: origin_.receivedOn,
      settledOn: origin_.settledOn,
      deliveryFeeCents: 0,
      totalCents: seen.supplement.totalCents,
      billableTotalCents: seen.supplement.totalCents,
      discountCents: seen.ceilingCents,
    });
    expect(seen.ceilingCents).toBeGreaterThan(0);
    const discounts = await ctx.prisma.orderDiscount.findMany({
      where: { orderId: supplementId },
      select: { kind: true, promotionId: true, amountCents: true, label: true },
    });
    expect(
      discounts.map(({ kind, promotionId, amountCents }) => ({ kind, promotionId, amountCents })),
    ).toEqual([{ kind: "ceiling", promotionId: null, amountCents: seen.ceilingCents }]);
    expect(discounts[0]?.label).toMatchObject({ fr: CEILING_LABEL });
    const supplementVersion = await ctx.prisma.deliveryNoteVersion.findFirstOrThrow({
      where: { note: { orderId: supplementId } },
      select: { rendered: true },
    });
    expect(supplementVersion.rendered).toMatchObject({
      replacing: [{ productName: "Croissant", quantity: 2, originOrderNumber: origin.orderNumber }],
    });

    // Le lien, la correction qu'il nomme, la trace.
    const [correction] = await ctx.prisma.deliveryNoteCorrection.findMany({
      where: { orderId: origin.id },
    });
    expect(correction).toMatchObject({
      departing: [{ sku: CROISSANT, quantity: 3 }],
      reasonCode: "substitution_not_declared",
      proposalId,
      recordedByStaffId: author.id,
    });
    expect(await ctx.prisma.orderSupplement.findMany()).toEqual([
      expect.objectContaining({
        orderId: supplementId,
        originOrderId: origin.id,
        kind: "substitution",
        replacedSku: CROISSANT,
        replacedQuantity: 2,
        replacedSaleUnit: "piece",
        correctionId: correction?.id,
        reasonCode: "substitution_not_declared",
      }),
    ]);
    expect(await ctx.prisma.accountingAdjustment.findMany()).toEqual([
      expect.objectContaining({ orderId: origin.id, gesture: "substitution", proposalId }),
    ]);

    // Le client ne paie jamais plus qu'avant.
    const after = await moneyOf(ctx, origin.id);
    expect(after.billable).toBe(seen.correction.billableAfterCents);
    expect((after.billable ?? 0) + (supplement.billableTotalCents ?? 0)).toBeLessThanOrEqual(
      before.billable ?? 0,
    );
  });

  it("🔴 la fiche du complément dit ses paires, le prix choisi et la remise ; celle de l'origine, sa correction", async () => {
    const { origin, seen, supplementId } = await substituted(PAIN_AU_CHOCOLAT);
    const admin = ctx.asSub(E2E_STAFF_SUB);

    const supplement = jsonBody<AdminOrderView>(
      await admin.get(`/admin/orders/${supplementId}`).expect(200),
    );
    const originView = jsonBody<AdminOrderView>(
      await admin.get(`/admin/orders/${origin.id}`).expect(200),
    );

    expect(supplement.adjustments).toMatchObject({
      role: "supplement",
      origin: { orderId: origin.id, orderNumber: origin.orderNumber },
      gesture: "substitution",
      pairs: [
        {
          replaced: { sku: CROISSANT, productName: "Croissant", quantity: 2, saleUnit: "piece" },
          replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2, saleUnit: "piece" },
        },
      ],
      pricing: "as_ordered",
      ceilingCents: seen.ceilingCents,
    });
    const approval =
      supplement.adjustments?.role === "supplement" ? supplement.adjustments.approval : null;
    expect(approval?.approvedByName).toBe("validatrice-livre-corrige Test");
    expect(originView.adjustments).toMatchObject({
      role: "origin",
      supplements: [{ orderId: supplementId, gesture: "substitution" }],
      corrections: [{ current: true, supplementOrderId: supplementId }],
    });
  });

  it("🔴 le bon d'origine rectifié le dit en tête et renvoie au complément ; sa première version, non", async () => {
    const { origin, supplementId } = await substituted(PAIN_AU_CHOCOLAT);
    const note = await noteOf(ctx, origin.id);
    const supplement = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: supplementId },
      select: { orderNumber: true },
    });

    const current = await clientNotePdfText(ctx, origin.id, note.number);
    const rectified = await clientNotePdfText(ctx, origin.id, note.number, 2);
    const first = await clientNotePdfText(ctx, origin.id, note.number, 1);

    for (const printed of [current, rectified]) {
      expect(printed).toContain("Bon rectifi");
      expect(printed).toContain(`bon de la commande ${supplement.orderNumber}`);
      expect(printed).not.toContain("Article remplac");
    }
    expect(first).not.toContain("Bon rectifi");
    expect(note.versions[1]?.rendered).toMatchObject({
      adjustmentHeading: {
        supplements: [{ orderNumber: supplement.orderNumber, gesture: "substitution" }],
      },
    });
  });

  it("🔴 la facture du mois, ligne par ligne : 3 croissants, 2 pains au chocolat, la remise de plafond sous sa clé", async () => {
    const { origin, seen, supplementId } = await substituted(PAIN_AU_CHOCOLAT);
    const settled = await supplementStateOf(ctx, origin.id);
    const day = new Date(`${dayOf(settled.settledOn)}T00:00:00.000Z`);

    const billable = await ctx.app
      .get(MonthlyInvoicingReader)
      .uninvoicedOrders(new Date(day.getTime() - DAY_MS), new Date(day.getTime() + DAY_MS));

    const both = billable.filter((order) => [origin.id, supplementId].includes(order.orderId));
    expect(both).toHaveLength(2);
    expect(new Set(both.map((order) => order.billedCompanyId)).size).toBe(1);
    const dossier = simulateInvoiceDossier(both.map((order) => order.frozen));
    expect(
      dossier.invoice.lines
        .map((line) => [line.sku, line.quantityThousandths])
        .sort(([left], [right]) => String(left).localeCompare(String(right))),
    ).toEqual([
      [CROISSANT, 3_000],
      [PAIN_AU_CHOCOLAT, 2_000],
    ]);
    const allowances = dossier.invoice.vat.categories.flatMap((category) => category.allowances);
    // Sous la clé de SON complément, le motif nommant le remplacement
    // (`plan-prix-du-remplacement.md`, § 2.3 bis).
    const supplementReference =
      both.find((order) => order.orderId === supplementId)?.frozen.reference ?? "";
    expect(allowances.filter((part) => part.amountCents !== 0)).toEqual([
      {
        key: substitutionCeilingKey(supplementReference),
        label: `Remplacement de 2 × Croissant (${origin.orderNumber}), ramené au prix commandé`,
        amountCents: seen.ceilingCents,
      },
    ]);
    expect(dossier.invoice.totalCents).toBe(
      both.reduce((sum, order) => sum + order.frozen.totalCents, 0),
    );
    expect(dossier.differenceCents).toBe(0);
    expect(dossier.inconsistentOrders).toEqual([]);
  });

  it("un remplaçant moins cher : aucune remise, il est facturé à son prix", async () => {
    const { seen, supplementId } = await substituted(BAGUETTE_ARTISANE);

    expect(seen.ceilingCents).toBe(0);
    expect(await ctx.prisma.orderDiscount.count({ where: { orderId: supplementId } })).toBe(0);
    const supplement = await supplementStateOf(ctx, supplementId);
    expect(supplement.discountCents).toBe(0);
    expect(supplement.totalCents).toBe(seen.supplement.totalCents);
  });
});

describe("les refus", () => {
  it("🔴 un remplaçant à un autre taux de TVA : l'aperçu refuse, et rien n'est écrit", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    await ctx.prisma.catalogItem.update({
      where: { sku: PAIN_AU_CHOCOLAT },
      data: { vatRatePercent: 20 },
    });
    await ctx.prisma.catalogPriceHistory.updateMany({
      where: { productSku: "VIE-002" },
      data: { vatRatePercent: 20 },
    });
    ctx.app.get(PricingMaterialsCache).invalidate();

    const preview = await substitutionPreviewOf(
      author.agent,
      origin.id,
      twoReplacedBy(PAIN_AU_CHOCOLAT),
    );

    expect(preview).toMatchObject({
      kind: "refused",
      code: "delivery_notes.substitution.vat_rate_differs",
    });
    expect(await ctx.prisma.deliveryNoteCorrection.count()).toBe(0);
    expect(await ctx.prisma.order.count({ where: { supply: "after_the_fact" } })).toBe(0);
  });

  it("le remplaçant ne peut pas être l'article remplacé", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);

    const preview = await substitutionPreviewOf(author.agent, origin.id, twoReplacedBy(CROISSANT));

    expect(preview).toMatchObject({
      kind: "refused",
      code: "delivery_notes.substitution.same_article",
    });
  });
});

describe("la liste des commandes", () => {
  it("nomme le rattrapage et la commande qu'il complète ; l'origine reste ordinaire", async () => {
    const { origin, supplementId } = await substituted(PAIN_AU_CHOCOLAT);
    const { orderNumber } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: origin.id } });

    const page = jsonBody<AdminOrdersPage>(
      await ctx.asSub(E2E_STAFF_SUB).get("/admin/orders").expect(200),
    );

    const catchUps = new Map(page.rows.map((row) => [row.id, row.catchUp ?? null]));
    expect(catchUps.get(supplementId)).toEqual({
      kind: "substitution",
      originOrderNumber: orderNumber,
    });
    expect(catchUps.get(origin.id)).toBeNull();
  });
});
