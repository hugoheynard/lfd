import {
  InMemoryGestureIntentLedger,
  inMemoryIntents,
} from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { DeliveredReviewDesking } from "../services/delivered-review-desking.js";
import { DeliveredReviewJudge } from "../services/delivered-review-judge.js";
import { DeliveredReviewStateReading } from "../services/delivered-review-state-reading.js";
import { MovedGestureOrders } from "../services/moved-gesture-orders.js";
import { ReviewGestureJudge } from "../services/review-gesture-judge.js";
import { ReviewGestureWriting } from "../services/review-gesture-writing.js";
import { correctionScene } from "./delivered-correction-doubles.js";
import { billingCloserOf } from "./delivery-note-doubles.js";
import {
  FixedPendingProposals,
  FixedPriceLimits,
  MemoryMovableOrders,
  RecordingMovedCanceller,
  RecordingOrderRows,
} from "./review-gesture-doubles.js";
import { RecordingUnitOfWork, ScriptedSupplementPlacing } from "./substitution-doubles.js";

/**
 * **La scène de « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`) :
 * celle du livré corrigé — 10 croissants au compte, remis, soldés —, le
 * complément en double de son port, les compléments « geste » posés par le
 * test, et une unité de travail qui note où elle commence et finit. Tout ce
 * qui se passe est noté dans `steps`.
 */
export async function deliveredReviewScene(ledger = new InMemoryGestureIntentLedger()) {
  const scene = await correctionScene();
  const steps: string[] = [];
  const placing = new ScriptedSupplementPlacing(steps);
  const limits = new FixedPriceLimits();
  const movable = new MemoryMovableOrders();
  const pending = new FixedPendingProposals();
  const canceller = new RecordingMovedCanceller(steps);
  const rows = new RecordingOrderRows();
  const moves = new MovedGestureOrders(
    movable,
    scene.corrections,
    pending,
    scene.quotes,
    billingCloserOf(scene.notes, scene.billings, scene.engagements, scene.settlement),
  );
  const review = new DeliveredReviewDesking(
    scene.progress,
    scene.progress.scan,
    new DeliveredReviewJudge(
      scene.judge,
      scene.notes,
      new ReviewGestureJudge(scene.judge, limits, moves),
    ),
    placing,
    scene.writing,
    new ReviewGestureWriting(canceller, scene.events),
    rows,
    inMemoryIntents(ledger),
    new RecordingUnitOfWork(steps),
  );
  const state = new DeliveredReviewStateReading(scene.progress, scene.notes, scene.judge, moves);
  return {
    ...scene,
    steps,
    placing,
    ledger,
    review,
    state,
    limits,
    movable,
    pending,
    canceller,
    rows,
  };
}
