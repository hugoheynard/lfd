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
 * (`le-pointage-et-les-rattrapages.md`, « Dans la validation à deux ») :
 * il enveloppe le guichet des bons de livraison, rend le complément à plat,
 * et rien ne l'interrompt.
 */

/** Une ligne — et la forme rangée avant les lignes : le remplacé et le remplaçant à la racine. */
const LINE = {
  replaced: { sku: "CRO", quantity: 2 },
  replacement: { sku: "PAI", quantity: 2, saleUnit: "piece" as const },
};

/** Une deuxième ligne. */
const SECOND = {
  replaced: { sku: "RAI", quantity: 4 },
  replacement: { sku: "CHO", quantity: 4, saleUnit: "piece" as const },
};

const ARTICLES = { lines: [LINE] };

/** Ce qu'une proposition range depuis les lignes. */
const PAYLOAD = { ...ARTICLES, pricing: "as_ordered" as const };

/** `seen` d'une proposition d'avant le choix du prix, tel que la base le garde. */
const LEGACY_SEEN = {
  correction: SUBSTITUTION_SEEN.correction,
  supplement: SUBSTITUTION_SEEN.supplement,
  ceilingCents: SUBSTITUTION_SEEN.ceilingCents,
};

function harness() {
  const desk = new ScriptedSubstitutionDesk();
  return { desk, executor: new SubstitutionExecutor(desk) };
}

describe("SubstitutionExecutor", () => {
  it("l'aperçu rend le `seen` du guichet, ou son refus tel quel", async () => {
    const { desk, executor } = harness();

    expect(await executor.preview("ord_1", PAYLOAD)).toEqual({
      kind: "possible",
      seen: SUBSTITUTION_SEEN,
    });
    desk.answer = { kind: "refused", code: "delivery_notes.substitution.no_drop", message: "rien" };
    expect(await executor.preview("ord_1", PAYLOAD)).toEqual({
      kind: "refused",
      code: "delivery_notes.substitution.no_drop",
      message: "rien",
    });
    expect(desk.previews).toEqual([
      { orderId: "ord_1", articles: ARTICLES, pricing: "as_ordered" },
      { orderId: "ord_1", articles: ARTICLES, pricing: "as_ordered" },
    ]);
  });

  it("🔴 le geste passe l'auteur, la proposition, le motif en toutes lettres et l'intention, et rend le complément à plat", async () => {
    const { desk, executor } = harness();
    const intent = { actorId: "proposal:prop_1", key: "proposal:prop_1" };

    const result = await executor.execute({
      proposalId: "prop_1",
      orderId: "ord_1",
      payload: PAYLOAD,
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
        singleStored: false,
        reasonCode: "substitution_not_declared",
        reason: "Article remplacé non saisi — plus de croissants",
        staffUserId: "fiche-auteur",
        proposalId: "prop_1",
        pricing: "as_ordered",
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
        payload: PAYLOAD,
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
        lines: [
          { replaced: { sku: "CRO", quantity: 2 }, replacement: { sku: "PAI", quantity: 2 } },
        ],
        pricing: "as_ordered",
      }),
    ).toEqual(PAYLOAD);
    expect(() => executor.readPayload({ replaced: { sku: "CRO", quantity: 2 } })).toThrow();
    expect(() => executor.readPayload({ lines: [], pricing: "as_ordered" })).toThrow();
    expect(executor.readSeen({ ...SUBSTITUTION_SEEN })).toEqual(SUBSTITUTION_SEEN);
  });

  it("🔴 relit une proposition d'avant le choix du prix : sans `pricing`, elle se lit au plafond d'hier", () => {
    const { executor } = harness();

    expect(executor.readPayload({ ...LINE })).toEqual({
      ...LINE,
      pricing: "legacy_ceiling",
    });
    expect(executor.readSeen({ ...LEGACY_SEEN })).toEqual({
      ...LEGACY_SEEN,
      pricing: "legacy_ceiling",
    });
  });

  it("🔴 valide une proposition d'avant le choix du prix : le guichet reçoit le plafond d'hier", async () => {
    const { desk, executor } = harness();
    const intent = { actorId: "proposal:prop_0", key: "proposal:prop_0" };

    await executor.execute({
      proposalId: "prop_0",
      orderId: "ord_1",
      payload: executor.readPayload({ ...LINE }),
      seen: executor.readSeen({ ...LEGACY_SEEN }),
      reasonCode: "substitution_not_declared",
      reasonText: "",
      authorStaffId: "fiche-auteur",
      intent,
    });

    expect(desk.requests).toEqual([
      expect.objectContaining({
        articles: ARTICLES,
        singleStored: true,
        pricing: "legacy_ceiling",
        seen: { ...LEGACY_SEEN, pricing: "legacy_ceiling" },
      }),
    ]);
  });

  it("🔴 relit une proposition rangée à une ligne, au prix choisi : une ligne, et l'empreinte de sa forme", async () => {
    const { desk, executor } = harness();
    const payload = executor.readPayload({ ...LINE, pricing: "as_ordered" });

    await executor.execute({
      proposalId: "prop_0",
      orderId: "ord_1",
      payload,
      seen: SUBSTITUTION_SEEN,
      reasonCode: "substitution_not_declared",
      reasonText: "",
      authorStaffId: "fiche-auteur",
      intent: { actorId: "proposal:prop_0", key: "proposal:prop_0" },
    });

    expect(desk.requests).toEqual([
      expect.objectContaining({ articles: ARTICLES, singleStored: true, pricing: "as_ordered" }),
    ]);
    expect(executor.actViewOf(payload, SUBSTITUTION_SEEN)).toEqual({
      gesture: "substitution",
      lines: [LINE],
      ...LINE,
      seen: SUBSTITUTION_SEEN,
    });
  });

  it("montre à « À valider » les lignes, la première encore à plat, et ce que le client paie", () => {
    const { executor } = harness();
    const payload = { lines: [LINE, SECOND], pricing: "as_ordered" as const };

    expect(executor.actViewOf(payload, SUBSTITUTION_SEEN)).toEqual({
      gesture: "substitution",
      lines: [LINE, SECOND],
      ...LINE,
      seen: SUBSTITUTION_SEEN,
    });
  });
});
