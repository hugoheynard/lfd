/**
 * E2E du **brouillon d'« Un article remplacé »**
 * (`documentation/comptabilite/facturation/plan-prix-du-remplacement.md`,
 * § 6.4, corrigé par le § 6.9, points 5 à 7).
 *
 * Ce que seul le vrai serveur prouve :
 * - enregistrer puis relire, sur une commande remise par le vrai chemin ;
 * - deux postes : une saisie différente sur une révision dépassée est refusée
 *   (409), un rejeu égal est accepté et rend la révision ;
 * - un autre rattrapage validé change le bon : `noteChanged` ;
 * - proposer avec le brouillon le passe « proposé » ; refuser la proposition
 *   le rouvre ;
 * - abandonner deux fois ne fait rien de plus.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type { CreatedIdResponse } from "@lfd/contracts";
import type {
  SubstitutionDraftResponse,
  SubstitutionDraftSavedView,
} from "@lfd/backoffice-contracts";

import {
  approve,
  BASE,
  CROISSANT,
  propose as proposeCorrection,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import {
  PAIN_AU_CHOCOLAT,
  substitutionBodyOf,
  substitutionPreviewOf,
  type SubstitutionSeed,
} from "./substitution-scene.js";

type Agent = ReturnType<E2eContext["asSub"]>;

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

const SEED: SubstitutionSeed = {
  replaced: { sku: CROISSANT, quantity: 2 },
  replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2 },
  pricing: "as_ordered",
};

/** Une saisie en cours : une ligne sans remplaçant. */
const PARTIAL = { lines: [{ replaced: { sku: CROISSANT } }] };
/** La saisie complète, telle que la fenêtre la range. */
const COMPLETE = {
  lines: [
    {
      replaced: { sku: CROISSANT, quantity: 2 },
      replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2, saleUnit: "piece" },
    },
  ],
  pricing: "as_ordered",
  reasonCode: "substitution_not_declared",
};

function draftUrl(orderId: string): string {
  return `${BASE}/orders/${orderId}/substitution/draft`;
}

function save(agent: Agent, orderId: string, revision: number, payload: object) {
  return agent.put(draftUrl(orderId)).send({ revision, payload });
}

async function saved(
  agent: Agent,
  orderId: string,
  revision: number,
  payload: object,
): Promise<SubstitutionDraftSavedView> {
  return jsonBody<SubstitutionDraftSavedView>(
    await save(agent, orderId, revision, payload).expect(200),
  );
}

async function draftOf(agent: Agent, orderId: string): Promise<SubstitutionDraftResponse> {
  return jsonBody<SubstitutionDraftResponse>(await agent.get(draftUrl(orderId)).expect(200));
}

describe("le brouillon d'un remplacement", () => {
  it("🔴 enregistré puis relu : la saisie incomplète telle quelle, le bon inchangé", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);

    expect(await draftOf(author.agent, order.id)).toEqual({ draft: null });
    const first = await saved(author.agent, order.id, 0, PARTIAL);

    expect(first.revision).toBe(1);
    expect((await draftOf(author.agent, order.id)).draft).toMatchObject({
      id: first.id,
      revision: 1,
      payload: PARTIAL,
      noteChanged: false,
      updatedByStaffId: author.id,
    });
  });

  it("🔴 deux postes : la saisie dépassée est refusée, le rejeu égal accepté", async () => {
    const { author } = await team(ctx);
    const colleague = ctx.asSub(E2E_STAFF_SUB);
    const order = await remittedAccountOrder(ctx, 5);
    const first = await saved(author.agent, order.id, 0, PARTIAL);

    const second = await saved(colleague, order.id, 1, COMPLETE);
    const refused = await save(author.agent, order.id, 1, { lines: [] }).expect(409);
    const replay = await saved(author.agent, order.id, 1, COMPLETE);

    expect(second).toEqual({ id: first.id, revision: 2 });
    expect(JSON.stringify(refused.body)).toContain("Un collègue a modifié ce brouillon");
    expect(replay).toEqual({ id: first.id, revision: 2 });
    const draft = (await draftOf(author.agent, order.id)).draft;
    expect(draft).toMatchObject({ revision: 2, payload: COMPLETE });
    expect(draft?.updatedByStaffId).not.toBe(author.id);
    expect(await ctx.prisma.accountingAdjustmentDraft.count()).toBe(1);
  });

  it("🔴 un autre rattrapage validé change le bon : `noteChanged`", async () => {
    const { author, approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    await saved(author.agent, order.id, 0, PARTIAL);

    const { proposalId } = await proposeCorrection(author.agent, order.id, 1);
    await approve(ctx, approver.agent, proposalId);

    expect((await draftOf(author.agent, order.id)).draft?.noteChanged).toBe(true);
  });

  it("🔴 proposé avec le brouillon : « proposé » ; la proposition refusée le rouvre", async () => {
    const { author, approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    const draft = await saved(author.agent, order.id, 0, COMPLETE);
    const preview = await substitutionPreviewOf(author.agent, order.id, SEED);
    if (preview.kind !== "possible") {
      throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
    }

    const proposal = jsonBody<CreatedIdResponse>(
      await author.agent
        .post(`${BASE}/orders/${order.id}/substitution/proposal`)
        .set(INTENT_KEY, freshIntent())
        .send({
          ...substitutionBodyOf(SEED),
          reasonCode: "substitution_not_declared",
          seen: preview.seen,
          draft: { id: draft.id, revision: draft.revision },
        })
        .expect(201),
    );

    expect(
      await ctx.prisma.accountingAdjustmentDraft.findUniqueOrThrow({ where: { id: draft.id } }),
    ).toMatchObject({ status: "proposed", proposalId: proposal.id });
    expect(await draftOf(author.agent, order.id)).toEqual({ draft: null });

    await approver.agent
      .post(`${BASE}/proposals/${proposal.id}/rejection`)
      .set(INTENT_KEY, freshIntent())
      .send({ note: "pas le bon article" })
      .expect(204);

    expect((await draftOf(author.agent, order.id)).draft).toMatchObject({
      id: draft.id,
      revision: draft.revision,
      payload: COMPLETE,
    });
  });

  it("🔴 une révision dépassée refuse la proposition, et rien n'est proposé", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    const draft = await saved(author.agent, order.id, 0, PARTIAL);
    await saved(ctx.asSub(E2E_STAFF_SUB), order.id, draft.revision, COMPLETE);
    const preview = await substitutionPreviewOf(author.agent, order.id, SEED);
    if (preview.kind !== "possible") {
      throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
    }

    await author.agent
      .post(`${BASE}/orders/${order.id}/substitution/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({
        ...substitutionBodyOf(SEED),
        reasonCode: "substitution_not_declared",
        seen: preview.seen,
        draft: { id: draft.id, revision: draft.revision },
      })
      .expect(409);

    expect(await ctx.prisma.accountingAdjustmentProposal.count()).toBe(0);
    expect((await draftOf(author.agent, order.id)).draft?.revision).toBe(2);
  });

  it("abandonné deux fois : rien de plus, et un nouvel enregistrement rouvre", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    await saved(author.agent, order.id, 0, PARTIAL);

    await author.agent.post(`${draftUrl(order.id)}/abandon`).expect(204);
    await author.agent.post(`${draftUrl(order.id)}/abandon`).expect(204);

    expect(await draftOf(author.agent, order.id)).toEqual({ draft: null });
    expect((await saved(author.agent, order.id, 0, COMPLETE)).revision).toBe(1);
    expect(
      (await ctx.prisma.accountingAdjustmentDraft.findMany({ orderBy: { revision: "asc" } }))
        .map((row) => row.status)
        .sort(),
    ).toEqual(["abandoned", "open"]);
  });

  it("lire le brouillon demande le droit d'écrire les rattrapages (403)", async () => {
    const { approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);

    await approver.agent.get(draftUrl(order.id)).expect(403);
  });
});
