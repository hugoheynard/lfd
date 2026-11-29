import type { DuplicateParty } from "../../../domain/services/observed-cancellation.js";
import { request, scene } from "./observed-closing-scene.js";

/** Le doublon de l'annulation constatée, sous les deux verrous `orders` (§ 30 S3). */

const PAYER = "company:co_1";
const DUP: DuplicateParty = { orderId: "ord_1", status: "ready", payer: PAYER, keptOrderId: null };
const KEPT: DuplicateParty = {
  orderId: "ord_0",
  status: "placed",
  payer: PAYER,
  keptOrderId: null,
};

describe("ObservedOrderClosing.close — le doublon (§ 30 S3)", () => {
  it("les DEUX lignes `orders` sont verrouillées avant la commande, la garde relue dessous", async () => {
    const { closing, trace, rows, parties } = scene({ parties: [DUP, KEPT] });

    await closing.close(request({ cause: "duplicate", keptOrderId: "ord_0" }));

    expect(trace.indexOf("rows:ord_1,ord_0")).toBeLessThan(trace.indexOf("lock:ord_1"));
    expect(parties.reads).toEqual([["ord_1", "ord_0"]]);
    expect(rows.records[0]?.observed).toEqual({ cause: "duplicate", keptOrderId: "ord_0" });
  });

  it.each([
    ["d'un autre payeur", [DUP, { ...KEPT, payer: "company:co_2" }], "duplicate_other_payer"],
    ["annulée", [DUP, { ...KEPT, status: "cancelled" as const }], "duplicate_kept_cancelled"],
    ["inconnue", [DUP], "duplicate_kept_unknown"],
    [
      "déjà constatée doublon de celle-ci (le doublon croisé)",
      [DUP, { ...KEPT, status: "cancelled" as const, keptOrderId: "ord_1" }],
      "duplicate_crossed",
    ],
  ] as const)("une jumelle %s : refus nommé, rien d'écrit", async (_, parties, kind) => {
    const { closing, rows } = scene({ parties });

    const refusal = await closing
      .close(request({ cause: "duplicate", keptOrderId: "ord_0" }))
      .catch((error: unknown) => error);

    expect(refusal).toMatchObject({ code: `orders.observed_cancel.${kind}` });
    expect(rows.records).toEqual([]);
  });
});
