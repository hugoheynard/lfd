import {
  InMemoryGestureIntentLedger,
  inMemoryIntents,
} from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { DeliveredReviewDesking } from "../services/delivered-review-desking.js";
import { DeliveredReviewGestureSupplement } from "../services/delivered-review-gesture-supplement.js";
import { DeliveredReviewJudge } from "../services/delivered-review-judge.js";
import { correctionScene } from "./delivered-correction-doubles.js";
import { RecordingUnitOfWork, ScriptedSupplementPlacing } from "./substitution-doubles.js";

/**
 * **La scène de « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`) :
 * celle du livré corrigé — 10 croissants au compte, remis, soldés —, le
 * complément en double de son port, et une unité de travail qui note où elle
 * commence et finit. Tout ce qui se passe est noté dans `steps`.
 */
export async function deliveredReviewScene(ledger = new InMemoryGestureIntentLedger()) {
  const scene = await correctionScene();
  const steps: string[] = [];
  const placing = new ScriptedSupplementPlacing(steps);
  const review = new DeliveredReviewDesking(
    scene.progress,
    scene.progress.scan,
    new DeliveredReviewJudge(scene.judge, scene.notes),
    placing,
    scene.writing,
    new DeliveredReviewGestureSupplement(placing, scene.events),
    inMemoryIntents(ledger),
    new RecordingUnitOfWork(steps),
  );
  return { ...scene, steps, placing, ledger, review };
}
