/**
 * E2E du **remplacement d'un article, une seule unité de travail**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`, partie 7) : la moitié « complément » échoue APRÈS que la correction
 * du bon d'origine a été écrite — et la base n'en garde rien. La correction,
 * le bon v+1, le solde et le complément partent ensemble, ou rien.
 *
 * Doublées : la signature du jeton (le jeton EST le `sub`), et la naissance du
 * bon du complément, qui tombe en panne.
 */
import { TechnicalError } from "../src/platform/shared/errors/app-error.js";
import { SupplementDeliveryNote } from "../src/lafoliecoffee/orders/supplement/domain/ports/supplement-delivery-note.js";
import {
  BASE,
  CROISSANT,
  moneyOf,
  noteOf,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { PAIN_AU_CHOCOLAT, proposeSubstitution } from "./substitution-scene.js";

/** Une panne jouée : le bon du complément ne naît pas. */
class NoteBirthDown extends TechnicalError {
  constructor() {
    super("e2e.supplement_note.down", "Le bon du complément ne naît pas (panne jouée).");
  }
}

/** Le bon du complément ne naît pas : une panne, après la correction du bon d'origine. */
class FailingNoteBirth extends SupplementDeliveryNote {
  handOverBorn(): Promise<void> {
    return Promise.reject(new NoteBirthDown());
  }
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: SupplementDeliveryNote, value: new FailingNoteBirth() },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

describe("une seule unité de travail", () => {
  it("🔴 un échec de la moitié « complément » annule aussi la correction du bon d'origine", async () => {
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const before = await moneyOf(ctx, origin.id);
    const { proposalId } = await proposeSubstitution(author.agent, origin.id, {
      replaced: { sku: CROISSANT, quantity: 2 },
      replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2 },
      pricing: "as_ordered",
    });

    const approval = await approver.agent
      .post(`${BASE}/proposals/${proposalId}/approval`)
      .set(INTENT_KEY, freshIntent());

    expect(approval.status).toBe(409);
    expect(approval.body).toMatchObject({ code: "accounting.proposal.execution_interrupted" });
    expect(await ctx.prisma.deliveryNoteCorrection.count()).toBe(0);
    expect(await ctx.prisma.order.count({ where: { supply: "after_the_fact" } })).toBe(0);
    expect(await ctx.prisma.orderSupplement.count()).toBe(0);
    const note = await noteOf(ctx, origin.id);
    expect(note.contentVersion).toBe(1);
    expect(note.lines.map((line) => [line.sku, line.quantity])).toEqual([[CROISSANT, 5]]);
    expect(await moneyOf(ctx, origin.id)).toEqual(before);
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(0);
    expect(
      await ctx.prisma.accountingAdjustmentProposal.findUniqueOrThrow({
        where: { id: proposalId },
        select: { status: true },
      }),
    ).toEqual({ status: "pending" });
  });
});
