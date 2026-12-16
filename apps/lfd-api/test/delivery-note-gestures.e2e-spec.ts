/**
 * E2E du **geste commercial porté par le bon remis**
 * (`documentation/comptabilite/facturation/le-geste-commercial.md`, §§ 2.3,
 * 3 et 6).
 *
 * Ce que seul le vrai SQL prouve :
 * - 50 articles, 10 offerts, 10 à −50 % : le bon, le solde, la ligne
 *   d'encaissement, la facture et son Factur-X (Schematron EN 16931) d'accord
 *   au centime — seul, sous une remise de panier, sous une promotion, au
 *   poids, avec des options ;
 * - l'aller-retour des deux colonnes : imprimer, corriger la référence du
 *   client et passer le réconciliateur réécrivent les lignes du bon sans
 *   perdre un geste, et sans avertir ;
 * - « Corriger le livré » garde les gestes, et refuse de passer dessous.
 *
 * Les gestes se sèment par l'agrégat ; la revue qui les pose a sa suite
 * (`delivered-review-gesture.e2e-spec.ts`).
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type { DeliveryNoteReconciliationReport } from "../src/lafoliecoffee/delivery-notes/application/commands/reconcile-delivery-notes.command.js";
import { facturXArithmeticViolations } from "../src/invoicing/documents/domain/services/facturx-arithmetic.js";
import {
  compiledSchematron,
  schematronFailures,
  SCHEMATRON_COMPILE_TIMEOUT_MS,
} from "../src/lafoliecoffee/accounting/domain/services/__tests__/en16931-schematron.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import {
  approve,
  CROISSANT,
  moneyOf,
  noteOf,
  previewOf,
  propose,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { supplementNoteText } from "./delivered-review-scene.js";
import {
  emittedInvoiceOf,
  HALF,
  noteLinesOf,
  OFFERED,
  seedNoteGestures,
} from "./delivery-note-gestures-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { pickupSite } from "./order-factory.js";
import { posePromotion, poseSiteDiscount, promotionTerms } from "./promotion-fixtures.js";
import { PAIN_AU_CHOCOLAT } from "./substitution-scene.js";

/** 0,952 € HT le pain sandwich d'ORD-548 : un prix que 10 articles n'arrondissent pas. */
const CHAIN = 95_200;
const HALVED = 47_600;
const TEN_OFFERED_TEN_HALVED = [
  { quantity: 10, gesture: OFFERED },
  { quantity: 10, gesture: HALF },
];

let ctx: E2eContext;

beforeAll(async () => {
  compiledSchematron();
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
}, SCHEMATRON_COMPILE_TIMEOUT_MS);

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await ctx.prisma.catalogItem.update({
    where: { sku: CROISSANT },
    data: { priceMillicents: CHAIN },
  });
  ctx.app.get(PricingMaterialsCache).invalidate();
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

/** Bon, solde, encaissement, facture et Factur-X : le même montant, une pièce valide. */
async function expectAllAgree(orderId: string): Promise<void> {
  const note = await noteOf(ctx, orderId);
  const { dossier, xml } = await emittedInvoiceOf(ctx, orderId, [orderId]);
  expect(await moneyOf(ctx, orderId)).toEqual({
    billable: note.totalCents,
    collection: note.totalCents,
  });
  expect(note.subtotalCents).toBe(note.lines.reduce((sum, line) => sum + line.lineTotalCents, 0));
  expect(dossier.invoice.totalCents).toBe(note.totalCents);
  expect(dossier.differenceCents).toBe(0);
  expect(dossier.inconsistentOrders).toEqual([]);
  expect(facturXArithmeticViolations(xml)).toEqual([]);
  expect(schematronFailures(xml)).toEqual([]);
}

describe("30 au prix, 10 offerts, 10 à −50 % : tout s'accorde au centime", () => {
  it("🔴 le bon porte trois lignes ; la facture dit le geste sous les siennes seulement", async () => {
    const order = await remittedAccountOrder(ctx, 50);

    await seedNoteGestures(ctx, order.id, TEN_OFFERED_TEN_HALVED);

    expect(
      (await noteLinesOf(ctx, order.id)).map((line) => [
        line.quantity,
        line.unitPriceMillicents,
        line.lineTotalCents,
        line.gesture,
      ]),
    ).toEqual([
      [30, CHAIN, 2_856, null],
      [10, 0, 0, { mode: "offered", chainUnitMillicents: CHAIN, reasonCode: "damaged_goods" }],
      [
        10,
        HALVED,
        476,
        {
          mode: "percent",
          value: 5_000,
          chainUnitMillicents: CHAIN,
          reasonCode: "damaged_goods",
        },
      ],
    ]);
    await expectAllAgree(order.id);
    const { dossier, xml } = await emittedInvoiceOf(ctx, order.id, [order.id]);
    expect(
      dossier.invoice.lines.map((line) => [
        line.quantityThousandths / 1_000,
        line.substitution?.phrase ?? null,
      ]),
    ).toEqual([
      [30, null],
      [10, `Geste commercial sur ${order.orderNumber}`],
      [10, `Geste commercial sur ${order.orderNumber}`],
    ]);
    expect(xml).toContain("Remise 100 % : Geste commercial offert");
    expect(xml).not.toContain("damaged");

    const paper = await supplementNoteText(ctx, order.id);
    expect(paper).toContain("Geste commercial offert");
    expect(paper).toContain("Geste commercial -50 %");
    expect(paper).not.toContain("Non livré");
    // Le total imprimé est celui du bon (28,56 + 4,76), pas celui de la commande (47,60).
    expect(paper).toContain("33,32");
    expect(paper).not.toContain("47,60");
    expect(paper).not.toContain("damaged");
  });

  it("🔴 sous une remise de panier en pourcentage : elle suit le montant réduit", async () => {
    await poseSiteDiscount(staff(), await pickupSite(ctx.prisma), {
      b2b: { mode: "percent", value: 1_000 },
    });
    const order = await remittedAccountOrder(ctx, 50);

    await seedNoteGestures(ctx, order.id, TEN_OFFERED_TEN_HALVED);

    const note = await noteOf(ctx, order.id);
    expect(note.discountCents).toBe(333);
    expect(note.discounts.map((part) => part.amountCents)).toEqual([333]);
    await expectAllAgree(order.id);
  });

  it("🔴 sous une promotion : chaque ligne à geste la garde, puis dit le geste", async () => {
    await ctx.prisma.$executeRawUnsafe("SELECT public.bascule_des_promotions()");
    await posePromotion(staff(), promotionTerms());
    ctx.app.get(PricingMaterialsCache).invalidate();
    const order = await remittedAccountOrder(ctx, 50);

    await seedNoteGestures(ctx, order.id, TEN_OFFERED_TEN_HALVED);

    await expectAllAgree(order.id);
    const { dossier } = await emittedInvoiceOf(ctx, order.id, [order.id]);
    expect(dossier.invoice.lines.map((line) => line.priceDiscount)).toEqual([
      { grossUnitPriceMillicents: CHAIN, labels: ["Promotion de printemps"] },
      {
        grossUnitPriceMillicents: CHAIN,
        labels: ["Promotion de printemps -15 %", "Geste commercial offert"],
      },
      {
        grossUnitPriceMillicents: CHAIN,
        labels: ["Promotion de printemps -15 %", "Geste commercial -50 %"],
      },
    ]);
    expect(await supplementNoteText(ctx, order.id)).toContain(
      "Promotion de printemps -15 % · Geste commercial -50 %",
    );
  });

  it("🔴 un article au poids : ses parts en grammes, au prix du kilo", async () => {
    await ctx.prisma.catalogItem.update({
      where: { sku: PAIN_AU_CHOCOLAT },
      data: { saleUnit: "weight", weightStepGrams: 50, weightMinGrams: null },
    });
    const order = await remittedAccountOrder(ctx, 1, [
      { sku: PAIN_AU_CHOCOLAT, quantity: 1_250, saleUnit: "weight" },
    ]);

    await seedNoteGestures(ctx, order.id, [
      { sku: PAIN_AU_CHOCOLAT, quantity: 250, gesture: OFFERED },
      { sku: PAIN_AU_CHOCOLAT, quantity: 350, gesture: HALF },
    ]);

    const weighed = (await noteLinesOf(ctx, order.id)).filter(
      (line) => line.sku === PAIN_AU_CHOCOLAT,
    );
    expect(weighed.map((line) => line.quantity)).toEqual([650, 250, 350]);
    await expectAllAgree(order.id);
  });

  it("🔴 des options : réparties entre les parts, jamais recopiées", async () => {
    await ctx.prisma.catalogItemOptionGroups.create({
      data: {
        sku: CROISSANT,
        productId: "prd_croissant",
        receivedAt: new Date(0),
        groups: [
          {
            id: "og_slicing",
            name: "Tranchage",
            choices: [{ key: "sliced", label: "tranché", audience: "both" }],
          },
        ],
      },
    });
    const order = await remittedAccountOrder(
      ctx,
      50,
      [],
      [{ group: "og_slicing", choice: "sliced", quantity: 35 }],
    );

    await seedNoteGestures(ctx, order.id, TEN_OFFERED_TEN_HALVED);

    expect((await noteLinesOf(ctx, order.id)).map((line) => line.options)).toEqual([
      [expect.objectContaining({ choice: "sliced", quantity: 30 })],
      [expect.objectContaining({ choice: "sliced", quantity: 5 })],
      [],
    ]);
    await expectAllAgree(order.id);
  });
});

describe("l'aller-retour : réécrire les lignes d'un bon ne perd pas ses gestes", () => {
  it("🔴 imprimer, corriger la référence du client, réconcilier : le bon est le même, rien n'avertit", async () => {
    const order = await remittedAccountOrder(ctx, 50);
    await seedNoteGestures(ctx, order.id, TEN_OFFERED_TEN_HALVED);
    const before = await noteLinesOf(ctx, order.id);
    const money = await moneyOf(ctx, order.id);
    const { number, contentVersion } = await noteOf(ctx, order.id);
    const { companyId } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: order.id } });

    await staff()
      .post(`/admin/orders/${order.id}/delivery-notes/${number}/carrier.pdf`)
      .expect(200);
    expect((await noteOf(ctx, order.id)).printedVersion).toBe(contentVersion);
    expect(await noteLinesOf(ctx, order.id)).toEqual(before);

    await staff()
      .put(`/admin/companies/${companyId ?? ""}/external-order-number`)
      .send({ own: true, sitesInherit: false, siteOverrides: [] })
      .expect(204);
    await staff()
      .put(`/admin/orders/${order.id}/external-order-number`)
      .send({ externalOrderNumber: "PO-548" })
      .expect(204);
    await ctx.drain();
    expect((await noteOf(ctx, order.id)).contentVersion).toBe(contentVersion + 1);
    expect(await noteLinesOf(ctx, order.id)).toEqual(before);

    const report = jsonBody<DeliveryNoteReconciliationReport>(
      await staff().post("/admin/delivery-notes/reconcile").expect(200),
    );
    expect(report).toMatchObject({ created: 0, advanced: 0, completed: 0, failed: 0 });
    expect(report.unrepaired).toEqual([]);
    expect(report.terms.compared).toBe(1);
    expect(report.terms.gaps).toEqual([]);
    expect(report.billing.gaps).toEqual([]);
    expect(report.billing.corrected).toBe(0);
    expect(await noteLinesOf(ctx, order.id)).toEqual(before);
    expect(await moneyOf(ctx, order.id)).toEqual(money);
  });
});

describe("« Corriger le livré » sur un bon qui porte des gestes", () => {
  it("🔴 garde les gestes : 45 livrés, dont 20 à geste", async () => {
    const { author, approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    await seedNoteGestures(ctx, order.id, TEN_OFFERED_TEN_HALVED);

    const { proposalId } = await propose(author.agent, order.id, 45);
    await approve(ctx, approver.agent, proposalId);

    expect(
      (await noteLinesOf(ctx, order.id)).map((line) => [line.quantity, line.unitPriceMillicents]),
    ).toEqual([
      [25, CHAIN],
      [10, 0],
      [10, HALVED],
    ]);
    const live = await ctx.prisma.deliveryNoteCorrection.findFirstOrThrow({
      where: { orderId: order.id, replacedAt: null },
    });
    expect(live.gestures).toEqual([
      expect.objectContaining({ rank: 1, mode: "offered", quantity: 10 }),
      expect.objectContaining({ rank: 2, mode: "percent", value: 5_000, quantity: 10 }),
    ]);
    await expectAllAgree(order.id);
  });

  it("refuse un livré sous la somme des gestes, et le dit", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    await seedNoteGestures(ctx, order.id, TEN_OFFERED_TEN_HALVED);

    expect(await previewOf(author.agent, order.id, 19)).toMatchObject({
      kind: "refused",
      code: "delivery_notes.gesture.delivered_below",
    });
  });
});
