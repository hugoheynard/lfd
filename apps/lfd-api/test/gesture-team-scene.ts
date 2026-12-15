/**
 * Qui fait, retire ou ramène un **geste commercial** : l'équipe du livré
 * corrigé, et un auteur qui tient en plus le droit « Geste commercial ».
 */
import { approve, team, type Member } from "./delivered-correction-scene.js";
import { proposeReview } from "./delivered-review-scene.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { E2E_STAFF_SUB, type E2eContext } from "./e2e-harness.js";

export interface GestureTeam {
  /** Le droit de la revue, sans celui du geste. */
  readonly author: Member;
  readonly approver: Member;
  /** Le droit de la revue, et celui du geste. */
  readonly giver: Member;
}

export async function gestureTeam(ctx: E2eContext): Promise<GestureTeam> {
  const members = await team(ctx);
  await ctx
    .asSub(E2E_STAFF_SUB)
    .post("/admin/staff-roles")
    .send({
      key: "geste-commercial",
      label: "Geste commercial",
      grants: [
        { resource: "b2b_accounting_adjustments", action: "write" },
        { resource: "b2b_accounting_adjustments_gesture", action: "write" },
      ],
    })
    .expect(201);
  return { ...members, giver: await staffWithRole(ctx, "auteur-du-geste", "geste-commercial") };
}

/** La revue proposée par qui tient le geste, validée par une autre personne. */
export async function gestureReviewed(
  ctx: E2eContext,
  members: GestureTeam,
  orderId: string,
  review: object,
): Promise<string> {
  const proposalId = await proposeReview(members.giver.agent, orderId, review);
  await approve(ctx, members.approver.agent, proposalId);
  return proposalId;
}
