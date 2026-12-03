/**
 * E2E de la **proposition née d'un brouillon**, pour « Corriger le livré » et
 * « Des articles en plus »
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Ce que seul le vrai serveur prouve, par la vraie validation à deux :
 * - proposer depuis le brouillon le passe « proposé », dans la transaction
 *   de la proposition ;
 * - la proposition refusée, retirée, ou dont le geste est refusé à la
 *   validation, rouvre le brouillon, la saisie intacte — le remplacement
 *   compris pour le refus à la validation ;
 * - le brouillon d'un autre geste est refusé avec son message, et rien n'est
 *   proposé ;
 * - une intention scellée sans brouillon se rejoue : son empreinte est celle
 *   d'avant que la route n'accepte un brouillon.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type { CreatedIdResponse } from "@lfd/contracts";

import { draftOf, engage, savedDraft } from "./adjustment-draft-scene.js";
import {
  CORRECTION_CASE,
  proposedFromDraft,
  sendProposal,
  subjectWithoutDraft,
  SUBSTITUTION_CASE,
  SUPPLEMENT_CASE,
  type DraftGestureCase,
} from "./adjustment-draft-proposal-scene.js";
import { BASE, remittedAccountOrder, team } from "./delivered-correction-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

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

/** Le brouillon tel que la base le range. */
function draftRow(id: string) {
  return ctx.prisma.accountingAdjustmentDraft.findUniqueOrThrow({ where: { id } });
}

/** Une commande remise de 5 croissants, et la saisie du geste proposée depuis son brouillon. */
async function proposedScene(gesture: DraftGestureCase) {
  const { author, approver } = await team(ctx);
  const order = await remittedAccountOrder(ctx, 5);
  const proposed = await proposedFromDraft(author.agent, gesture, order.id);
  return { author, approver, order, ...proposed };
}

describe.each([CORRECTION_CASE, SUPPLEMENT_CASE])(
  "« $name » proposé depuis un brouillon",
  (gesture) => {
    it("🔴 le brouillon passe « proposé » avec la proposition, et n'est plus servi", async () => {
      const { author, order, draft, proposalId } = await proposedScene(gesture);

      expect(await draftRow(draft.id)).toMatchObject({
        gesture: gesture.gesture,
        status: "proposed",
        proposalId,
      });
      expect(await draftOf(author.agent, gesture.route, order.id)).toEqual({ draft: null });
    });

    it("🔴 la proposition refusée rouvre le brouillon, la saisie intacte", async () => {
      const { author, approver, order, draft, proposalId } = await proposedScene(gesture);

      await approver.agent
        .post(`${BASE}/proposals/${proposalId}/rejection`)
        .set(INTENT_KEY, freshIntent())
        .send({ note: "pas le bon compte" })
        .expect(204);

      expect((await draftOf(author.agent, gesture.route, order.id)).draft).toMatchObject({
        id: draft.id,
        revision: draft.revision,
        payload: gesture.draft,
      });
    });

    it("🔴 la proposition retirée par son auteur rouvre le brouillon", async () => {
      const { author, order, draft, proposalId } = await proposedScene(gesture);

      await author.agent
        .post(`${BASE}/proposals/${proposalId}/withdrawal`)
        .set(INTENT_KEY, freshIntent())
        .expect(204);

      expect((await draftOf(author.agent, gesture.route, order.id)).draft).toMatchObject({
        id: draft.id,
        payload: gesture.draft,
      });
    });

    it("🔴 le brouillon d'un autre geste : refusé avec son message, rien n'est proposé", async () => {
      const { author } = await team(ctx);
      const order = await remittedAccountOrder(ctx, 5);
      const other = gesture === CORRECTION_CASE ? SUPPLEMENT_CASE : CORRECTION_CASE;
      const foreign = await savedDraft(author.agent, other.route, order.id, 0, other.draft);
      const body = await gesture.body(author.agent, order.id);

      const refused = await sendProposal(author.agent, gesture, order.id, {
        ...body,
        draft: { id: foreign.id, revision: foreign.revision },
      }).expect(409);

      expect(jsonBody<{ code: string; message: string }>(refused)).toMatchObject({
        code: "accounting.draft.other_gesture",
        message: "Ce brouillon est celui d'un autre geste : rouvrez la fenêtre du geste.",
      });
      expect(await ctx.prisma.accountingAdjustmentProposal.count()).toBe(0);
      expect(await draftRow(foreign.id)).toMatchObject({ status: "open", proposalId: null });
    });

    it("🔴 une intention scellée sans brouillon se rejoue : même proposition, même empreinte qu'avant", async () => {
      const { author } = await team(ctx);
      const order = await remittedAccountOrder(ctx, 5);
      const body = await gesture.body(author.agent, order.id);
      const intent = freshIntent();

      const first = jsonBody<CreatedIdResponse>(
        await sendProposal(author.agent, gesture, order.id, body, intent).expect(201),
      );
      const again = jsonBody<CreatedIdResponse>(
        await sendProposal(author.agent, gesture, order.id, body, intent).expect(201),
      );

      expect(again).toEqual(first);
      expect(await ctx.prisma.accountingAdjustmentProposal.count()).toBe(1);
      expect(
        await ctx.prisma.gestureIntent.findFirstOrThrow({
          where: { actorId: author.id, key: intent },
          select: { gesture: true, subject: true },
        }),
      ).toEqual(subjectWithoutDraft(gesture, order.id, body));
    });
  },
);

describe.each([CORRECTION_CASE, SUPPLEMENT_CASE, SUBSTITUTION_CASE])(
  "« $name » : le geste refusé à la validation",
  (gesture) => {
    /**
     * Régression : un refus à la validation passait la proposition « échouée »
     * et laissait son brouillon « proposé » pour toujours — la saisie perdue.
     */
    it("🔴 rouvre le brouillon, la saisie intacte", async () => {
      const { author, approver, order, draft, proposalId } = await proposedScene(gesture);
      // La commande engagée entre la proposition et la validation : le geste refuse.
      await engage(ctx, order.id, author.id);

      await approver.agent
        .post(`${BASE}/proposals/${proposalId}/approval`)
        .set(INTENT_KEY, freshIntent())
        .expect(409);

      expect(
        await ctx.prisma.accountingAdjustmentProposal.findUniqueOrThrow({
          where: { id: proposalId },
          select: { status: true },
        }),
      ).toEqual({ status: "failed" });
      expect(await draftRow(draft.id)).toMatchObject({
        status: "open",
        proposalId: null,
        revision: draft.revision,
        payload: gesture.draft,
      });
    });
  },
);
