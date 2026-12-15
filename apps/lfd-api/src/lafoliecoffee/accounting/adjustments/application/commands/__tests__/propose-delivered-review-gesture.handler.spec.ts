import type { DeliveredReviewInputPayload } from "@lfd/contracts";

import { OrderNumberReader } from "../../../../../orders/domain/ports/order-number.reader.js";
import { GestureRightMissingError } from "../../../domain/errors/gesture-right-errors.js";
import { AdjustmentGestureExecutors } from "../../gestures/adjustment-gesture-executors.js";
import { DeliveredReviewExecutor } from "../../gestures/delivered-review.executor.js";
import {
  REVIEW_SEEN,
  ScriptedDeliveredReviewDesk,
} from "../../__tests__/delivered-review-desk-double.js";
import { AUTHOR, proposalScene } from "../../__tests__/proposal-doubles.js";
import { ProposeDeliveredReviewCommand } from "../propose-delivered-review.command.js";
import { ProposeDeliveredReviewHandler } from "../propose-delivered-review.handler.js";

/**
 * Une revue du bon remis qui porte un geste commercial demande son propre
 * droit (`plan-geste-commercial.md`, § 6), et le guichet la reçoit telle quelle.
 */

class Numbers extends OrderNumberReader {
  numbersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(orderIds.map((id) => [id, `ORD-${id}`])));
  }
}

/** 6 croissants abîmés, gardés par le client, à moitié prix. */
const WITH_GESTURE: DeliveredReviewInputPayload = {
  corrections: [],
  replacements: [],
  extras: [],
  gestures: [
    {
      sku: "CRO",
      quantity: 6,
      mode: "percent",
      value: 5_000,
      reasonCode: "damaged_goods",
      reasonNote: "",
    },
  ],
  replacementPricing: null,
};

function harness() {
  const scene = proposalScene();
  const desk = new ScriptedDeliveredReviewDesk();
  const executors = new AdjustmentGestureExecutors([new DeliveredReviewExecutor(desk)]);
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
  const propose = (mayGesture: boolean) =>
    handler.execute(
      new ProposeDeliveredReviewCommand(
        "ord_1",
        AUTHOR,
        `intent-${String(mayGesture)}`,
        WITH_GESTURE,
        "other",
        "croissants écrasés",
        REVIEW_SEEN,
        null,
        [],
        mayGesture,
      ),
    );
  return { ...scene, desk, propose };
}

describe("ProposeDeliveredReviewHandler — le geste commercial", () => {
  it("🔴 sans le droit « Geste commercial », rien n'est proposé ni aperçu", async () => {
    const h = harness();

    await expect(h.propose(false)).rejects.toBeInstanceOf(GestureRightMissingError);
    expect(h.desk.previews).toHaveLength(0);
  });

  it("avec le droit, le guichet reçoit les gestes, et la proposition les range", async () => {
    const h = harness();

    await h.propose(true);

    expect(h.desk.previews[0]?.review.gestures).toEqual([
      {
        sku: "CRO",
        quantity: 6,
        mode: "percent",
        value: 5_000,
        reasonCode: "damaged_goods",
        reasonNote: "",
      },
    ]);
  });
});
