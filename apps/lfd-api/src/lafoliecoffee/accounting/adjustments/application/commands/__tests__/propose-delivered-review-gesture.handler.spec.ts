import type { DeliveredReviewInputPayload, DeliveredReviewSeenView } from "@lfd/contracts";

import { intentSubject } from "../../../../../../platform/intent/intent-subject.js";
import { OrderNumberReader } from "../../../../../orders/domain/ports/order-number.reader.js";
import { GestureRightMissingError } from "../../../domain/errors/gesture-right-errors.js";
import { LegacyGestureProposalError } from "../../../domain/errors/legacy-gesture-errors.js";
import { ProposalPreviewRefusedError } from "../../../domain/errors/proposal-errors.js";
import { AdjustmentGestureExecutors } from "../../gestures/adjustment-gesture-executors.js";
import { DeliveredReviewExecutor, reviewOf } from "../../gestures/delivered-review.executor.js";
import {
  REVIEW_SEEN,
  ScriptedDeliveredReviewDesk,
} from "../../__tests__/delivered-review-desk-double.js";
import { AUTHOR, proposalScene } from "../../__tests__/proposal-doubles.js";
import { ProposeDeliveredReviewCommand } from "../propose-delivered-review.command.js";
import { ProposeDeliveredReviewHandler } from "../propose-delivered-review.handler.js";

/**
 * Les gestes commerciaux d'une revue, de la route à la proposition rangée
 * (`plan-geste-sur-le-bon.md`, §§ 2.4 et 5) : « vide » ne devient jamais
 * « absent », et le droit se juge sur l'écart avec l'état vivant.
 */

class Numbers extends OrderNumberReader {
  numbersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(orderIds.map((id) => [id, `ORD-${id}`])));
  }
}

const HALF = {
  sku: "CRO",
  quantity: 6,
  mode: "percent" as const,
  value: 5_000,
  reasonCode: "damaged_goods" as const,
  reasonNote: "",
};
const PRICED = { ...HALF, chainUnitMillicents: 100_000, unitPriceMillicents: 50_000 };

const REVIEW: DeliveredReviewInputPayload = {
  corrections: [],
  replacements: [],
  extras: [],
  replacementPricing: null,
};

function seenOf(before: (typeof PRICED)[], after: (typeof PRICED)[]): DeliveredReviewSeenView {
  return { ...REVIEW_SEEN, noteGestures: { before, after } };
}

function harness(seen: DeliveredReviewSeenView = REVIEW_SEEN) {
  const scene = proposalScene();
  const desk = new ScriptedDeliveredReviewDesk();
  if (desk.answer.kind === "possible") {
    desk.answer = { ...desk.answer, seen };
  }
  const executor = new DeliveredReviewExecutor(desk);
  const executors = new AdjustmentGestureExecutors([executor]);
  const handler = new ProposeDeliveredReviewHandler(
    executors,
    scene.proposals,
    new Numbers(),
    scene.proposalBell,
    scene.outcomesFor(executors),
    scene.proposalDrafts,
    scene.events,
    scene.intents,
    scene.ids,
    scene.clock,
    scene.uow,
  );
  const propose = (review: DeliveredReviewInputPayload, mayGesture: boolean) =>
    handler.execute(
      new ProposeDeliveredReviewCommand(
        "ord_1",
        AUTHOR,
        `intent-${String(mayGesture)}`,
        review,
        "other",
        "croissants écrasés",
        seen,
        null,
        [],
        mayGesture,
      ),
    );
  return { ...scene, desk, executor, propose };
}

async function storedPayloadOf(h: ReturnType<typeof harness>, id: string) {
  return (await h.proposals.load(id))?.act.payload;
}

describe("ProposeDeliveredReviewHandler — le droit du geste", () => {
  it.each([
    ["poser", [], [PRICED]],
    ["modifier", [PRICED], [{ ...PRICED, quantity: 2 }]],
    ["retirer", [PRICED], []],
  ])("🔴 %s sans le droit « Geste commercial » : rien n'est proposé", async (_c, before, after) => {
    const h = harness(seenOf(before, after));

    await expect(h.propose({ ...REVIEW, noteGestures: [] }, false)).rejects.toBeInstanceOf(
      GestureRightMissingError,
    );
    await expect(h.propose({ ...REVIEW, noteGestures: [] }, true)).resolves.toMatchObject({
      applied: false,
    });
  });

  it("🔴 ramener un complément le demande aussi, même sans geste changé", async () => {
    const order = { orderId: "ord_788", orderNumber: "ORD-788", totalHtCents: 0, totalCents: 0 };
    const h = harness({ ...REVIEW_SEEN, movedGestureOrders: [order] });

    await expect(
      h.propose({ ...REVIEW, movedGestureOrders: ["ord_788"] }, false),
    ).rejects.toBeInstanceOf(GestureRightMissingError);
  });

  it("🔴 renvoyer les gestes en place ne le demande pas", async () => {
    const h = harness(seenOf([PRICED], [PRICED]));

    await expect(h.propose({ ...REVIEW, noteGestures: [HALF] }, false)).resolves.toMatchObject({
      applied: false,
    });
  });
});

describe("ProposeDeliveredReviewHandler — vide n'est pas absent", () => {
  it("🔴 `[]` arrive au guichet et se range ; absent le reste partout", async () => {
    const h = harness(seenOf([PRICED], []));

    const emptied = await h.propose({ ...REVIEW, noteGestures: [] }, true);

    expect(h.desk.previews[0]?.review.noteGestures).toEqual([]);
    expect(await storedPayloadOf(h, emptied.id)).toMatchObject({ noteGestures: [] });

    const other = harness();
    const untouched = await other.propose(REVIEW, true);
    expect(other.desk.previews[0]?.review).not.toHaveProperty("noteGestures");
    expect(await storedPayloadOf(other, untouched.id)).not.toHaveProperty("noteGestures");
  });

  it("🔴 l'empreinte d'une revue sans geste est celle d'avant les gestes", () => {
    const before = {
      corrections: [{ sku: "CRO", delivered: 8 }],
      replacements: [],
      extras: [],
      replacementPricing: null,
    };
    const review = { ...REVIEW, corrections: [{ sku: "CRO", delivered: 8, reason: null }] };

    expect(intentSubject("ord_1", reviewOf(review))).toBe(intentSubject("ord_1", before));
    expect(intentSubject("ord_1", reviewOf({ ...review, noteGestures: [] }))).not.toBe(
      intentSubject("ord_1", before),
    );
  });
});

describe("l'ancien champ `gestures`", () => {
  const LEGACY = { ...REVIEW, gestures: [HALF] };

  it("🔴 d'une page ouverte avant la bascule : refusé, « rechargez la page »", async () => {
    const h = harness();

    const refused = h.propose(LEGACY, true);

    await expect(refused).rejects.toBeInstanceOf(ProposalPreviewRefusedError);
    await expect(refused).rejects.toThrow("Rechargez la page");
    expect(h.desk.previews).toHaveLength(0);
  });

  it("🔴 d'une proposition d'avant : sa validation est refusée avec le geste de sortie", async () => {
    const { executor, desk } = harness();

    await expect(
      executor.execute({
        proposalId: "prop_1",
        orderId: "ord_1",
        payload: LEGACY,
        seen: REVIEW_SEEN,
        reasonCode: "other",
        reasonText: "écrasés",
        authorStaffId: AUTHOR,
        intent: { actorId: "proposal:prop_1", key: "proposal:prop_1" },
      }),
    ).rejects.toBeInstanceOf(LegacyGestureProposalError);
    expect(desk.requests).toHaveLength(0);
  });
});
