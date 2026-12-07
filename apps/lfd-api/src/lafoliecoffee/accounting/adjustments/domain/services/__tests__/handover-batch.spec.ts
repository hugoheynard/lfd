import { HANDOVER_BATCH_MAX_ORDERS } from "@lfd/contracts";

import { HandoverBatchInvalidError } from "../../errors/adjustment-errors.js";
import { handoverBatchOf } from "../handover-batch.js";

describe("handoverBatchOf — le lot de « Enregistrer le retrait »", () => {
  it("garde l'ordre reçu et retire les doublons", () => {
    expect(handoverBatchOf(["b", "a", "b", "c", "a"])).toEqual(["b", "a", "c"]);
  });

  it("refuse un lot vide", () => {
    expect(() => handoverBatchOf([])).toThrow(HandoverBatchInvalidError);
  });

  it("prend exactement la borne", () => {
    const ids = Array.from({ length: HANDOVER_BATCH_MAX_ORDERS }, (_, i) => `ord_${String(i)}`);
    expect(handoverBatchOf(ids)).toHaveLength(HANDOVER_BATCH_MAX_ORDERS);
  });

  it("refuse un lot au-delà de la borne, en disant combien sont cochées", () => {
    const ids = Array.from({ length: HANDOVER_BATCH_MAX_ORDERS + 1 }, (_, i) => `ord_${String(i)}`);
    expect(() => handoverBatchOf(ids)).toThrow(
      `${String(HANDOVER_BATCH_MAX_ORDERS + 1)} sont cochées`,
    );
  });

  it("compte la borne après le retrait des doublons", () => {
    const ids = Array.from({ length: HANDOVER_BATCH_MAX_ORDERS }, (_, i) => `ord_${String(i)}`);
    expect(handoverBatchOf([...ids, ...ids])).toHaveLength(HANDOVER_BATCH_MAX_ORDERS);
  });
});
