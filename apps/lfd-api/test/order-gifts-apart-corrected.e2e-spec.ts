/**
 * E2E du **bon remis d'un article payé et offert** : 2 croissants payés, 3 offerts
 * (`documentation/promotions/plan-une-seule-bouteille.md`, § 3, « Le bon remis »).
 *
 * C'est le seul endroit où la ligne payée et la ligne offerte du même article se
 * côtoient, donc le seul risque d'argent : perdue à l'aller ou au retour, la part
 * offerte ferait payer un cadeau au réalignement suivant.
 */
import type { CreatedIdResponse, DeliveredCorrectionPreviewView } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import { GiftEngagementsReader } from "../src/lafoliecoffee/order-gifts/domain/ports/gift-engagements.reader.js";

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
import { invoiceLinesOf, invoiceOf, reviewed, reviewPreviewOf } from "./delivered-review-scene.js";
import { gestureReviewed, gestureTeam } from "./gesture-team-scene.js";
import { OrderSubstitutionsReader } from "../src/lafoliecoffee/orders/supplement/domain/ports/order-substitutions.reader.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { handOver, type PlacedTestOrder } from "./order-factory.js";
import { amongLines, giveApart, linesOf } from "./order-gifts-scene.js";
import { previewObserved } from "./order-observed-cancellation-scene.js";
import { placeServedOrder } from "./served-order.js";
import {
  BAGUETTE_ARTISANE,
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

/** Ce qu'une commande de la scène porte du croissant. */
interface Croissants {
  readonly paid: number;
  readonly offered: number;
  /** Une commande d'avant : son cadeau est parmi ses lignes. Ne vaut que sans croissant payé. */
  readonly among?: boolean;
  /** Deux baguettes en plus : le bon ne se vide pas quand tous les croissants sont remplacés. */
  readonly bread?: boolean;
}

/** Au compte, servie hier et remise. */
async function served({
  paid,
  offered,
  among = false,
  bread = true,
}: Croissants): Promise<PlacedTestOrder> {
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
    lines: [
      ...(paid > 0 ? [{ sku: CROISSANT, quantity: paid }] : []),
      ...(bread ? [{ sku: BAGUETTE_ARTISANE, quantity: 2 }] : []),
    ],
  });
  if (offered > 0) {
    await giveApart(ctx, order.id, { offerId: "offer_1", sku: CROISSANT, quantity: offered });
  }
  if (among) {
    await amongLines(ctx, order.id);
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

/** 2 croissants payés, et 3 offerts si `offered`. */
const remitted = (offered: boolean) => served({ paid: 2, offered: offered ? 3 : 0, bread: false });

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

/** `replaced` croissants remplacés par `by` pains au chocolat, proposés puis validés. */
async function replacedBy(
  origin: PlacedTestOrder,
  replaced: number,
  by: number,
  pricing: SubstitutionSeed["pricing"],
  members?: Awaited<ReturnType<typeof team>>,
) {
  const { author, approver } = members ?? (await team(ctx));
  const articles: SubstitutionSeed = {
    replaced: { sku: CROISSANT, quantity: replaced },
    replacement: { sku: PAIN_AU_CHOCOLAT, quantity: by },
    pricing,
  };
  const preview = await substitutionPreviewOf(author.agent, origin.id, articles);
  if (preview.kind !== "possible") {
    throw new Error(`${preview.code} — ${preview.message}`);
  }
  const { proposalId } = await proposeSubstitution(author.agent, origin.id, articles);
  const approval = await approve(ctx, approver.agent, proposalId);
  return { preview, supplementId: String(approval.result["supplementOrderId"]), author, approver };
}

/** Les places prises à l'offre : un complément n'en prend pas. */
const engagement = async () =>
  (await ctx.app.get(GiftEngagementsReader, { strict: false }).standingsOf(["offer_1"])).get(
    "offer_1",
  );

describe("ce qui remplace une pièce offerte est offert", () => {
  it.each([
    ["à part", false, "replacement"],
    ["à part", false, "as_ordered"],
    ["parmi les lignes", true, "replacement"],
  ] as const)(
    "🔴 3 offerts (%s) remplacés par 2 : rien à payer (prix : %s %s)",
    async (_form, among, pricing) => {
      const origin = await served({ paid: 0, offered: 3, among });
      const before = await invoiceOf(ctx, origin.id, [origin.id]);
      const engaged = await engagement();

      const { preview, supplementId } = await replacedBy(origin, 3, 2, pricing);

      expect(preview.supplementLines).toMatchObject([
        { sku: PAIN_AU_CHOCOLAT, quantity: 2, unitPriceMillicents: 0, gift: true },
      ]);
      expect(preview.totalAfterCents).toBe(preview.seen.correction.billableBeforeCents);
      expect(await linesOf(ctx, supplementId)).toEqual([`${PAIN_AU_CHOCOLAT}×2*`]);
      expect(await lineShapes(supplementId)).toEqual([[2, false, true]]);
      // Nommé sur les bons, alors qu'il n'est sur aucune ligne payée.
      const [said] = await ctx.app
        .get(OrderSubstitutionsReader, { strict: false })
        .substitutionsOf([origin.id]);
      expect(said?.pairs[0]?.replacement).toMatchObject({ quantity: 2 });
      expect(said?.pairs[0]?.replacement.productName).not.toBe(PAIN_AU_CHOCOLAT);
      expect((await moneyOf(ctx, supplementId)).billable).toBe(0);
      // La facture : le même montant, et le remplaçant offert à sa valeur.
      expect(await invoiceOf(ctx, origin.id, [origin.id, supplementId])).toEqual(before);
      const offered = (await invoiceLinesOf(ctx, origin.id, [origin.id, supplementId])).filter(
        (line) => line.gift === true && line.quantityThousandths > 0,
      );
      expect(offered).toMatchObject([
        { quantityThousandths: 2_000, amountCents: 0, priceDiscount: { labels: ["Offert"] } },
      ]);
      expect(await engagement()).toEqual(engaged);
      expect(engaged).toMatchObject({ orders: 1, gifts: 3 });
      expect(await realigned()).toMatchObject(NOTHING_TO_REPAIR);
    },
  );

  it("🔴 1 payé et 2 offerts remplacés par 4 : 2 se facturent, 2 sont offerts", async () => {
    const origin = await served({ paid: 1, offered: 2 });

    const members = await team(ctx);
    const { preview, supplementId } = await replacedBy(origin, 3, 4, "replacement", members);

    expect(preview.supplementLines.map((line) => [line.quantity, line.gift ?? false])).toEqual([
      [2, false],
      [2, true],
    ]);
    expect(await linesOf(ctx, supplementId)).toEqual([
      `${PAIN_AU_CHOCOLAT}×2`,
      `${PAIN_AU_CHOCOLAT}×2*`,
    ]);
    // Ce que deux pains coûtent, et rien de plus.
    const alone = await served({ paid: 1, offered: 0 });
    const twoPaid = await replacedBy(alone, 1, 2, "replacement", members);
    expect((await moneyOf(ctx, supplementId)).billable).toBe(
      (await moneyOf(ctx, twoPaid.supplementId)).billable,
    );
  });

  it("1 payé et 2 offerts par 4, au prix d'origine : le client paie ce qu'il payait", async () => {
    const origin = await served({ paid: 1, offered: 2 });
    const before = await invoiceOf(ctx, origin.id, [origin.id]);
    const { supplementId } = await replacedBy(origin, 3, 4, "as_ordered");
    expect(await invoiceOf(ctx, origin.id, [origin.id, supplementId])).toEqual(before);
  });

  it("🔴 le complément tout offert se corrige : le cadeau baisse, rien n'est dû", async () => {
    const origin = await served({ paid: 0, offered: 3 });
    const { supplementId, author, approver } = await replacedBy(origin, 3, 2, "replacement");
    const departing = [{ sku: PAIN_AU_CHOCOLAT, quantity: 1 }];
    const url = `${BASE}/orders/${supplementId}/delivered-correction`;
    const preview = jsonBody<DeliveredCorrectionPreviewView>(
      await author.agent.post(`${url}/preview`).send({ departing }).expect(200),
    );
    if (preview.kind !== "correctable") {
      throw new Error(`${preview.code} — ${preview.message}`);
    }
    const proposed = await author.agent
      .post(`${url}/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({
        departing,
        reasonCode: "shortfall_not_declared",
        reason: "",
        seen: preview.seen,
      })
      .expect(201);
    await approve(ctx, approver.agent, jsonBody<CreatedIdResponse>(proposed).id);

    expect(await lineShapes(supplementId)).toEqual([[1, false, true]]);
    expect((await moneyOf(ctx, supplementId)).billable).toBe(0);
    expect(await realigned()).toMatchObject(NOTHING_TO_REPAIR);
  });

  it("le complément tout offert ne s'annule pas plus qu'un complément payé : il est remis", async () => {
    const origin = await served({ paid: 0, offered: 3 });
    const { supplementId } = await replacedBy(origin, 3, 2, "replacement");

    expect(await previewObserved(ctx, supplementId, "other")).toMatchObject({
      code: "orders.cancel.fulfilled",
    });
  });

  it.each([
    ["repris", false],
    ["laissé au client", true],
  ])("🔴 par la revue, un offert %s : son remplaçant est offert", async (_label, originalKept) => {
    const members = await team(ctx);
    const origin = await served({ paid: 0, offered: 3 });
    const before = await invoiceOf(ctx, origin.id, [origin.id]);

    const review = {
      corrections: originalKept ? [] : [{ sku: CROISSANT, delivered: 1 }],
      replacements: [
        {
          replacedSku: CROISSANT,
          replacedQuantity: 2,
          replacementSku: PAIN_AU_CHOCOLAT,
          replacementQuantity: 2,
          originalKept,
        },
      ],
      extras: [],
      replacementPricing: "replacement",
    };
    const supplementId = await reviewed(ctx, origin.id, members, review);

    expect(await linesOf(ctx, supplementId)).toEqual([`${PAIN_AU_CHOCOLAT}×2*`]);
    expect(await invoiceOf(ctx, origin.id, [origin.id, supplementId])).toEqual(before);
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
