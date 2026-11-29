import { DeliveredSupplementRefusedError } from "../../../../../orders/supplement/domain/errors/delivered-supplement-errors.js";
import { SupplementNoteNotBornError } from "../../../../../delivery-notes/domain/errors/supplement-note-errors.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import {
  ScriptedSupplementDesk,
  SUPPLEMENT_SEEN,
} from "../../__tests__/delivered-supplement-desk-double.js";
import { DeliveredSupplementExecutor } from "../delivered-supplement.executor.js";
import { executionFailureOf } from "../execution-failure.js";

/**
 * Le complément constaté après coup dans le registre de la validation à deux
 * (`plan-pointage-avant-facture.md`, § 35, « Dans la validation à deux ») :
 * il enveloppe le guichet des commandes, rend un résultat plat, et rien ne
 * l'interrompt.
 */

const LINES = [{ sku: "CRO", quantity: 2, saleUnit: "piece" as const }];
const SEEN = { ...SUPPLEMENT_SEEN, unitPrices: [...SUPPLEMENT_SEEN.unitPrices] };

function harness() {
  const desk = new ScriptedSupplementDesk();
  return { desk, executor: new DeliveredSupplementExecutor(desk) };
}

describe("DeliveredSupplementExecutor", () => {
  it("l'aperçu rend le `seen` du guichet, ou son refus tel quel", async () => {
    const { desk, executor } = harness();

    expect(await executor.preview("ord_1", { lines: LINES })).toEqual({
      kind: "possible",
      seen: SEEN,
    });
    desk.answer = { kind: "refused", code: "orders.supplement.engaged", message: "facturée" };
    expect(await executor.preview("ord_1", { lines: LINES })).toEqual({
      kind: "refused",
      code: "orders.supplement.engaged",
      message: "facturée",
    });
  });

  it("🔴 le geste passe l'auteur, la proposition, le motif en toutes lettres et l'intention, et rend le complément à plat", async () => {
    const { desk, executor } = harness();
    const intent = { actorId: "proposal:prop_1", key: "proposal:prop_1" };

    const result = await executor.execute({
      proposalId: "prop_1",
      orderId: "ord_1",
      payload: { lines: LINES },
      seen: SEEN,
      reasonCode: "surplus_not_declared",
      reasonText: "deux de plus",
      authorStaffId: "fiche-auteur",
      intent,
    });

    expect(result).toEqual({
      supplementOrderId: "ord_supplement",
      supplementOrderNumber: "ORD-160",
    });
    expect(desk.requests).toEqual([
      {
        originOrderId: "ord_1",
        lines: LINES,
        reasonCode: "surplus_not_declared",
        reason: "Article en plus non saisi — deux de plus",
        staffUserId: "fiche-auteur",
        proposalId: "prop_1",
        seen: SEEN,
        intent,
      },
    ]);
  });

  it("un motif d'un autre geste refuse avant le guichet", async () => {
    const { desk, executor } = harness();

    await expect(
      executor.execute({
        proposalId: "prop_1",
        orderId: "ord_1",
        payload: { lines: LINES },
        seen: SEEN,
        reasonCode: "shortfall_not_declared",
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
      executionFailureOf(
        new DeliveredSupplementRefusedError("ORD-1", { kind: "engaged" }),
        executor,
      ).kind,
    ).toBe("refused");
    expect(
      executionFailureOf(new SupplementNoteNotBornError("ORD-160", "none"), executor).kind,
    ).toBe("interrupted");
    expect(executor.interrupts()).toBe(false);
  });

  it("relit son document : un article dit deux fois ne se relit pas, une unité absente vaut la pièce", () => {
    const { executor } = harness();

    expect(() =>
      executor.readPayload({
        lines: [
          { sku: "CRO", quantity: 1 },
          { sku: "CRO", quantity: 2 },
        ],
      }),
    ).toThrow();
    expect(executor.readPayload({ lines: [{ sku: "CRO", quantity: 2 }] })).toEqual({
      lines: LINES,
    });
    expect(executor.readSeen({ ...SEEN })).toEqual(SEEN);
  });

  it("montre à « À valider » les articles en plus et les deux totaux", () => {
    const { executor } = harness();

    expect(executor.actViewOf({ lines: LINES }, SEEN)).toEqual({
      gesture: "supplement",
      lines: LINES,
      seen: SEEN,
    });
  });
});
