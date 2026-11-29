import { SubstitutionRefusedError } from "../../../../../delivery-notes/domain/errors/substitution-errors.js";
import { SupplementNoteNotBornError } from "../../../../../delivery-notes/domain/errors/supplement-note-errors.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import {
  ScriptedSubstitutionDesk,
  SUBSTITUTION_SEEN,
} from "../../__tests__/substitution-desk-double.js";
import { executionFailureOf } from "../execution-failure.js";
import { SubstitutionExecutor } from "../substitution.executor.js";

/**
 * Le remplacement d'un article dans le registre de la validation à deux
 * (`plan-pointage-avant-facture.md`, § 35, « Dans la validation à deux ») :
 * il enveloppe le guichet des bons de livraison, rend le complément à plat,
 * et rien ne l'interrompt.
 */

const ARTICLES = {
  replaced: { sku: "CRO", quantity: 2 },
  replacement: { sku: "PAI", quantity: 2, saleUnit: "piece" as const },
};

function harness() {
  const desk = new ScriptedSubstitutionDesk();
  return { desk, executor: new SubstitutionExecutor(desk) };
}

describe("SubstitutionExecutor", () => {
  it("l'aperçu rend le `seen` du guichet, ou son refus tel quel", async () => {
    const { desk, executor } = harness();

    expect(await executor.preview("ord_1", ARTICLES)).toEqual({
      kind: "possible",
      seen: SUBSTITUTION_SEEN,
    });
    desk.answer = { kind: "refused", code: "delivery_notes.substitution.no_drop", message: "rien" };
    expect(await executor.preview("ord_1", ARTICLES)).toEqual({
      kind: "refused",
      code: "delivery_notes.substitution.no_drop",
      message: "rien",
    });
    expect(desk.previews).toEqual([
      { orderId: "ord_1", articles: ARTICLES },
      { orderId: "ord_1", articles: ARTICLES },
    ]);
  });

  it("🔴 le geste passe l'auteur, la proposition, le motif en toutes lettres et l'intention, et rend le complément à plat", async () => {
    const { desk, executor } = harness();
    const intent = { actorId: "proposal:prop_1", key: "proposal:prop_1" };

    const result = await executor.execute({
      proposalId: "prop_1",
      orderId: "ord_1",
      payload: ARTICLES,
      seen: SUBSTITUTION_SEEN,
      reasonCode: "substitution_not_declared",
      reasonText: "plus de croissants",
      authorStaffId: "fiche-auteur",
      intent,
    });

    expect(result).toEqual({
      supplementOrderId: "ord_supplement",
      supplementOrderNumber: "ORD-160",
    });
    expect(desk.requests).toEqual([
      {
        orderId: "ord_1",
        articles: ARTICLES,
        reasonCode: "substitution_not_declared",
        reason: "Article remplacé non saisi — plus de croissants",
        staffUserId: "fiche-auteur",
        proposalId: "prop_1",
        seen: SUBSTITUTION_SEEN,
        intent,
      },
    ]);
  });

  it("le motif d'un autre geste refuse avant le guichet", async () => {
    const { desk, executor } = harness();

    await expect(
      executor.execute({
        proposalId: "prop_1",
        orderId: "ord_1",
        payload: ARTICLES,
        seen: SUBSTITUTION_SEEN,
        reasonCode: "surplus_not_declared",
        reasonText: "",
        authorStaffId: "fiche-auteur",
        intent: { actorId: "a", key: "k" },
      }),
    ).rejects.toThrow(AdjustmentReasonInvalidError);
    expect(desk.requests).toEqual([]);
  });

  it("un refus du guichet fait échouer la proposition ; une panne technique la remet en attente", () => {
    const { executor } = harness();

    expect(
      executionFailureOf(new SubstitutionRefusedError("ORD-1", { kind: "no_drop" }), executor).kind,
    ).toBe("refused");
    expect(
      executionFailureOf(new SupplementNoteNotBornError("ORD-160", "none"), executor).kind,
    ).toBe("interrupted");
    expect(executor.interrupts()).toBe(false);
  });

  it("relit son document : une unité absente vaut la pièce, un remplaçant manquant ne se relit pas", () => {
    const { executor } = harness();

    expect(
      executor.readPayload({
        replaced: { sku: "CRO", quantity: 2 },
        replacement: { sku: "PAI", quantity: 2 },
      }),
    ).toEqual(ARTICLES);
    expect(() => executor.readPayload({ replaced: { sku: "CRO", quantity: 2 } })).toThrow();
    expect(executor.readSeen({ ...SUBSTITUTION_SEEN })).toEqual(SUBSTITUTION_SEEN);
  });

  it("montre à « À valider » l'article remplacé, le remplaçant et ce que le client paie", () => {
    const { executor } = harness();

    expect(executor.actViewOf(ARTICLES, SUBSTITUTION_SEEN)).toEqual({
      gesture: "substitution",
      ...ARTICLES,
      seen: SUBSTITUTION_SEEN,
    });
  });
});
