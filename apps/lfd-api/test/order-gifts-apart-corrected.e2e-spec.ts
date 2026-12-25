/**
 * E2E du **bon remis d'un article payé et offert** : 2 croissants payés, 3 offerts
 * (`documentation/promotions/plan-une-seule-bouteille.md`, § 3, « Le bon remis »).
 *
 * C'est le seul endroit où la ligne payée et la ligne offerte du même article se
 * côtoient, donc le seul risque d'argent : perdue à l'aller ou au retour, la part
 * offerte ferait payer un cadeau au réalignement suivant.
 */
import { CommandBus } from "@nestjs/cqrs";

import {
  type DeliveryNoteReconciliationReport,
  ReconcileDeliveryNotesCommand,
} from "../src/lafoliecoffee/delivery-notes/application/commands/reconcile-delivery-notes.command.js";
import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { approve, BASE, CROISSANT, moneyOf, noteOf, team } from "./delivered-correction-scene.js";
import { invoiceLinesOf, invoiceOf, reviewPreviewOf } from "./delivered-review-scene.js";
import { gestureReviewed, gestureTeam } from "./gesture-team-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { handOver, type PlacedTestOrder } from "./order-factory.js";
import { giveApart } from "./order-gifts-scene.js";
import { placeServedOrder } from "./served-order.js";
import {
  PAIN_AU_CHOCOLAT,
  proposeSubstitution,
  substitutionPreviewOf,
  type SubstitutionSeed,
} from "./substitution-scene.js";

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

/** Au compte, servie hier et remise : 2 croissants payés, et 3 offerts si `offered`. */
async function remitted(offered: boolean): Promise<PlacedTestOrder> {
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: `auth0|offert-${company.id}` });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  const order = await placeServedOrder(ctx, {
    buyerUserId: buyer.id,
    companyId: company.id,
    servedAt: new Date(daysAgo(1)),
    lines: [{ sku: CROISSANT, quantity: 2 }],
  });
  if (offered) {
    await giveApart(ctx, order.id, { offerId: "offer_1", sku: CROISSANT, quantity: 3 });
  }
  await ctx.prisma.orderCollection.create({
    data: {
      orderId: order.id,
      state: "due",
      amountCents: order.totalCents,
      updatedAt: new Date(),
    },
  });
  await handOver(ctx, order);
  return order;
}

/** Les lignes du bon : combien, facturées ou non, et leur marque. */
async function lineShapes(orderId: string) {
  return (await noteOf(ctx, orderId)).lines.map((line) => [
    line.quantity,
    line.lineTotalCents > 0,
    line.gift,
  ]);
}

/** Le contrôle des bons rejoué : il réaligne chaque bon sur sa correction rangée. */
async function realigned(): Promise<DeliveryNoteReconciliationReport> {
  return ctx.app
    .get(CommandBus)
    .execute<ReconcileDeliveryNotesCommand, DeliveryNoteReconciliationReport>(
      new ReconcileDeliveryNotesCommand(),
    );
}

const NOTHING_TO_REPAIR = {
  created: 0,
  advanced: 0,
  voided: 0,
  completed: 0,
  failed: 0,
  unrepaired: [],
  terms: { gaps: [] },
  billing: { closed: 0, corrected: 0, gaps: [] },
};

function painsFor(replaced: number, pricing: SubstitutionSeed["pricing"]): SubstitutionSeed {
  return {
    replaced: { sku: CROISSANT, quantity: replaced },
    replacement: { sku: PAIN_AU_CHOCOLAT, quantity: replaced },
    pricing,
  };
}

it("🔴 la facture dit 2 payés puis 3 offerts à leur valeur, pour le montant de 2 payés", async () => {
  const plain = await remitted(false);
  const gifted = await remitted(true);

  expect(await lineShapes(gifted.id)).toEqual([
    [2, true, false],
    [3, false, true],
  ]);
  expect((await moneyOf(ctx, gifted.id)).billable).toBe((await moneyOf(ctx, plain.id)).billable);
  expect(await invoiceOf(ctx, gifted.id, [gifted.id])).toEqual(
    await invoiceOf(ctx, plain.id, [plain.id]),
  );
  const lines = await invoiceLinesOf(ctx, gifted.id, [gifted.id]);
  const paid = lines[0]?.unitPriceMillicents;
  expect(
    lines.map((line) => [line.quantityThousandths, line.amountCents > 0, line.gift ?? false]),
  ).toEqual([
    [2_000, true, false],
    [3_000, false, true],
  ]);
  expect(lines[1]?.priceDiscount).toEqual({ grossUnitPriceMillicents: paid, labels: ["Offert"] });
});

it("🔴 un payé remplacé, puis le bon réaligné : le même montant", async () => {
  const { author, approver } = await team(ctx);
  const origin = await remitted(true);
  const before = await invoiceOf(ctx, origin.id, [origin.id]);

  const { proposalId, seen } = await proposeSubstitution(
    author.agent,
    origin.id,
    painsFor(1, "as_ordered"),
  );
  const approval = await approve(ctx, approver.agent, proposalId);

  const correction = await ctx.prisma.deliveryNoteCorrection.findFirstOrThrow({
    where: { orderId: origin.id },
  });
  expect(correction.departing).toEqual([{ sku: CROISSANT, quantity: 4, offered: 3 }]);
  const corrected = [
    [1, true, false],
    [3, false, true],
  ];
  expect(await lineShapes(origin.id)).toEqual(corrected);

  expect(await realigned()).toMatchObject(NOTHING_TO_REPAIR);

  expect(await lineShapes(origin.id)).toEqual(corrected);
  expect((await moneyOf(ctx, origin.id)).billable).toBe(seen.correction.billableAfterCents);
  const after = await invoiceOf(ctx, origin.id, [
    origin.id,
    String(approval.result["supplementOrderId"]),
  ]);
  expect(after).toEqual(before);
});

it("🔴 deux payés et un offert remplacés au prix d'origine : le client paie ce qu'il payait", async () => {
  const { author, approver } = await team(ctx);
  const origin = await remitted(true);
  const before = await invoiceOf(ctx, origin.id, [origin.id]);

  const { proposalId } = await proposeSubstitution(
    author.agent,
    origin.id,
    painsFor(3, "as_ordered"),
  );
  const approval = await approve(ctx, approver.agent, proposalId);

  expect(await lineShapes(origin.id)).toEqual([
    [0, false, false],
    [2, false, true],
  ]);
  expect(
    await invoiceOf(ctx, origin.id, [origin.id, String(approval.result["supplementOrderId"])]),
  ).toEqual(before);
});

it("🔴 le remplaçant d'un offert ne se facture pas au prix du remplaçant : refusé, et dit pourquoi", async () => {
  const { author } = await team(ctx);
  const origin = await remitted(true);

  const preview = await substitutionPreviewOf(author.agent, origin.id, painsFor(3, "replacement"));

  expect(preview).toMatchObject({
    kind: "refused",
    code: "delivery_notes.substitution.offered_replaced",
  });
});

it("🔴 un geste offert et le cadeau du même article : deux lignes de la même facture", async () => {
  const members = await gestureTeam(ctx);
  const origin = await remitted(true);

  await gestureReviewed(ctx, members, origin.id, {
    noteGestures: [
      { sku: CROISSANT, quantity: 1, mode: "offered", value: null, reasonCode: "goodwill" },
    ],
  });

  const lines = await invoiceLinesOf(ctx, origin.id, [origin.id]);
  expect(
    lines.map((line) => [
      line.quantityThousandths,
      line.gift ?? false,
      line.priceDiscount?.labels ?? [],
    ]),
  ).toEqual([
    [1_000, false, []],
    [3_000, true, ["Offert"]],
    [1_000, false, ["Geste commercial offert"]],
  ]);
});

it("un geste commercial ne porte que sur les payés, et la revue compte les offerts à part", async () => {
  const { author } = await team(ctx);
  const origin = await remitted(true);
  const review = (quantity: number) => ({
    noteGestures: [
      { sku: CROISSANT, quantity, mode: "offered", value: null, reasonCode: "goodwill" },
    ],
  });

  const tooMany = await author.agent
    .post(`${BASE}/orders/${origin.id}/delivered-review/preview`)
    .send(review(3))
    .expect(400);
  expect(tooMany.body).toMatchObject({
    code: "delivery_notes.delivered_review.gesture_more_than_delivered",
  });

  const one = await reviewPreviewOf(author.agent, origin.id, review(1));
  if (one.kind !== "possible") {
    throw new Error(`${one.code} — ${one.message}`);
  }
  const [line] = one.figures?.lines ?? [];
  expect(line).toMatchObject({
    orderedQuantity: 5,
    deliveredQuantity: 5,
    offeredQuantity: 3,
    orderPriceQuantity: 1,
  });
  expect(line?.gestureCents).toBe(one.figures?.diffCents);

  const state = await author.agent
    .get(`${BASE}/orders/${origin.id}/delivered-review/state`)
    .expect(200);
  expect(state.body).toMatchObject({
    lines: [
      { orderedQuantity: 5, orderedOfferedQuantity: 3, deliveredQuantity: 5, offeredQuantity: 3 },
    ],
  });
});
