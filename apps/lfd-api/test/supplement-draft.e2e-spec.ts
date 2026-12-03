/**
 * E2E du **brouillon de « Des articles en plus »**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Ce que seul le vrai serveur prouve :
 * - enregistrer des lignes à moitié saisies puis les relire, sur une commande
 *   remise par le vrai chemin ; lire n'ouvre aucun brouillon ;
 * - deux postes : une saisie différente sur une révision dépassée est refusée
 *   (409), un rejeu égal est accepté et rend la révision ;
 * - un autre rattrapage validé change le bon : `noteChanged` ;
 * - une commande engagée refuse, et rien n'est écrit ;
 * - le complément et la correction ont chacun leur brouillon sur la même
 *   commande ;
 * - abandonner deux fois ne fait rien de plus ;
 * - un corps mal formé est refusé (400) avant toute écriture.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import {
  abandonDraft,
  draftOf,
  draftUrl,
  engage,
  saveDraft,
  savedDraft,
} from "./adjustment-draft-scene.js";
import {
  approve,
  CROISSANT,
  propose,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";

const ROUTE = "supplement";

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

/** Une saisie en cours : un article choisi sans quantité, une ligne vide. */
const PARTIAL = { lines: [{ sku: CROISSANT }, {}] };
/** La saisie complète : deux croissants en plus, et le motif. */
const COMPLETE = {
  lines: [{ sku: CROISSANT, quantity: 2, saleUnit: "piece" }],
  reasonCode: "surplus_not_declared",
};

describe("le brouillon de « Des articles en plus »", () => {
  it("🔴 lire n'ouvre rien ; enregistré puis relu : la saisie incomplète telle quelle", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);

    expect(await draftOf(author.agent, ROUTE, order.id)).toEqual({ draft: null });
    expect(await ctx.prisma.accountingAdjustmentDraft.count()).toBe(0);
    const first = await savedDraft(author.agent, ROUTE, order.id, 0, PARTIAL);

    expect(first.revision).toBe(1);
    expect((await draftOf(author.agent, ROUTE, order.id)).draft).toMatchObject({
      id: first.id,
      revision: 1,
      payload: PARTIAL,
      noteChanged: false,
      updatedByStaffId: author.id,
    });
    expect(
      await ctx.prisma.accountingAdjustmentDraft.findUniqueOrThrow({ where: { id: first.id } }),
    ).toMatchObject({ gesture: "supplement", status: "open" });
  });

  it("🔴 deux postes : la saisie dépassée est refusée, le rejeu égal accepté", async () => {
    const { author } = await team(ctx);
    const colleague = ctx.asSub(E2E_STAFF_SUB);
    const order = await remittedAccountOrder(ctx, 5);
    const first = await savedDraft(author.agent, ROUTE, order.id, 0, PARTIAL);

    const second = await savedDraft(colleague, ROUTE, order.id, 1, COMPLETE);
    const refused = await saveDraft(author.agent, ROUTE, order.id, 1, { lines: [] }).expect(409);
    const replay = await savedDraft(author.agent, ROUTE, order.id, 1, COMPLETE);

    expect(second).toEqual({ id: first.id, revision: 2 });
    expect(JSON.stringify(refused.body)).toContain("Un collègue a modifié ce brouillon");
    expect(replay).toEqual({ id: first.id, revision: 2 });
    expect((await draftOf(author.agent, ROUTE, order.id)).draft).toMatchObject({
      revision: 2,
      payload: COMPLETE,
    });
    expect(await ctx.prisma.accountingAdjustmentDraft.count()).toBe(1);
  });

  it("🔴 un autre rattrapage validé change le bon : `noteChanged`", async () => {
    const { author, approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    await savedDraft(author.agent, ROUTE, order.id, 0, COMPLETE);

    const { proposalId } = await propose(author.agent, order.id, 4);
    await approve(ctx, approver.agent, proposalId);

    expect((await draftOf(author.agent, ROUTE, order.id)).draft?.noteChanged).toBe(true);
  });

  it("🔴 une commande engagée : l'enregistrement est refusé et rien n'est écrit", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    await engage(ctx, order.id, author.id);

    const refused = await saveDraft(author.agent, ROUTE, order.id, 0, COMPLETE).expect(409);

    expect(jsonBody<{ code: string }>(refused).code).toBe("accounting.draft.order_engaged");
    expect(await ctx.prisma.accountingAdjustmentDraft.count()).toBe(0);
  });

  it("🔴 un brouillon engagé après coup n'est plus servi", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    await savedDraft(author.agent, ROUTE, order.id, 0, COMPLETE);

    await engage(ctx, order.id, author.id);

    expect(await draftOf(author.agent, ROUTE, order.id)).toEqual({ draft: null });
  });

  it("🔴 le complément et la correction ont chacun leur brouillon sur la même commande", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    const supplement = await savedDraft(author.agent, ROUTE, order.id, 0, COMPLETE);
    const correction = await savedDraft(author.agent, "delivered-correction", order.id, 0, {
      changes: [{ sku: CROISSANT, quantity: 4 }],
    });

    expect(correction.id).not.toBe(supplement.id);
    expect(correction.revision).toBe(1);
    expect((await draftOf(author.agent, ROUTE, order.id)).draft?.payload).toEqual(COMPLETE);
    expect(
      (await ctx.prisma.accountingAdjustmentDraft.findMany({ where: { status: "open" } }))
        .map((row) => row.gesture)
        .sort(),
    ).toEqual(["delivered_correction", "supplement"]);
  });

  it("abandonné deux fois : rien de plus, et un nouvel enregistrement rouvre", async () => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);
    await savedDraft(author.agent, ROUTE, order.id, 0, PARTIAL);

    await abandonDraft(author.agent, ROUTE, order.id);
    await abandonDraft(author.agent, ROUTE, order.id);

    expect(await draftOf(author.agent, ROUTE, order.id)).toEqual({ draft: null });
    expect((await savedDraft(author.agent, ROUTE, order.id, 0, COMPLETE)).revision).toBe(1);
    expect(
      (await ctx.prisma.accountingAdjustmentDraft.findMany()).map((row) => row.status).sort(),
    ).toEqual(["abandoned", "open"]);
  });

  it.each([
    ["une quantité nulle", { lines: [{ sku: CROISSANT, quantity: 0 }] }],
    ["une unité inconnue", { lines: [{ sku: CROISSANT, saleUnit: "kg" }] }],
    ["la saisie d'un autre geste", { changes: [{ sku: CROISSANT, quantity: 3 }] }],
  ])("🔴 un corps mal formé (%s) : 400, rien n'est écrit", async (_case, payload) => {
    const { author } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);

    const refused = await saveDraft(author.agent, ROUTE, order.id, 0, payload).expect(400);

    expect(jsonBody<{ code: string }>(refused).code).toBe("http.payload.invalid");
    expect(await ctx.prisma.accountingAdjustmentDraft.count()).toBe(0);
  });

  it("lire le brouillon demande le droit d'écrire les rattrapages (403)", async () => {
    const { approver } = await team(ctx);
    const order = await remittedAccountOrder(ctx, 5);

    await approver.agent.get(draftUrl(ROUTE, order.id)).expect(403);
  });
});
