import {
  BEFORE_INSCRIPTION,
  OBSERVED,
  stageOfAllowance,
  type CancellationAllowance,
} from "../cancellation-allowance.js";
import { cancellationOf, type CancellationState } from "../order-cancellation.js";

/**
 * La règle pure sous l'autorisation `observed` — l'annulation constatée
 * (`le-pointage-et-les-rattrapages.md` V1, § 30 S1) : « prête » passe,
 * l'inscription ne refuse rien, et tous les autres refus restent.
 */

function state(overrides: Partial<CancellationState> = {}): CancellationState {
  return {
    status: "placed",
    paymentStatus: "pending",
    settlementVenue: null,
    intendedSettlement: null,
    offered: false,
    totalCents: 2_110,
    serviceDay: "2026-10-13",
    fulfillmentMethod: "pickup",
    cancelledAt: null,
    inscribedDay: null,
    engagement: null,
    refunds: { refundableCents: 0, inFlightCents: 0 },
    packed: false,
    ...overrides,
  };
}

describe("cancellationOf sous `observed` — statut par statut", () => {
  it.each(["placed", "confirmed", "in_production", "ready"] as const)(
    "%s → annulable",
    (status) => {
      expect(cancellationOf(state({ status }), OBSERVED)).toEqual({
        cancellable: true,
        regime: "due",
      });
    },
  );

  it.each([
    ["fulfilled", "fulfilled"],
    ["partially_handed_over", "partially_handed_over"],
    ["no_show", "no_show"],
    ["draft", "draft"],
    ["cancelled", "already_cancelled"],
  ] as const)("%s → refusé (%s), comme sous toute autre autorisation", (status, kind) => {
    const decision = cancellationOf(state({ status }), OBSERVED);
    expect(decision).toMatchObject({ cancellable: false, block: { kind } });
  });

  it("« prête » reste refusée hors `observed` : la valeur neuve n'ouvre rien d'autre", () => {
    const others: readonly CancellationAllowance[] = [
      BEFORE_INSCRIPTION,
      { allowance: "before_packing" },
    ];
    for (const allowance of others) {
      expect(cancellationOf(state({ status: "ready" }), allowance)).toEqual({
        cancellable: false,
        block: { kind: "ready" },
      });
    }
  });
});

describe("cancellationOf sous `observed` — l'inscription ne refuse rien", () => {
  it.each([
    ["un retrait inscrit", state({ status: "confirmed", inscribedDay: "2026-10-13" })],
    [
      "une livraison inscrite (refusée sous `before_packing`)",
      state({ status: "confirmed", inscribedDay: "2026-10-13", fulfillmentMethod: "delivery" }),
    ],
    ["un bac fermé lu par l'aperçu", state({ status: "ready", packed: true })],
  ] as const)("%s → annulable : les guichets diront", (_, subject) => {
    expect(cancellationOf(subject, OBSERVED)).toMatchObject({ cancellable: true });
  });
});

describe("cancellationOf sous `observed` — les autres refus restent", () => {
  it("un remboursement en vol", () => {
    expect(
      cancellationOf(
        state({
          status: "ready",
          paymentStatus: "paid",
          refunds: { refundableCents: 0, inFlightCents: 500 },
        }),
        OBSERVED,
      ),
    ).toEqual({ cancellable: false, block: { kind: "refund_in_flight", amountCents: 500 } });
  });

  it("une commande au compte déjà facturée : la sortie est l'avoir", () => {
    const engaged = state({
      status: "ready",
      paymentStatus: "not_required",
      engagement: { kind: "invoiced", invoiceNumber: "FA-LFD-2026-000001", issuedOn: "2026-10-31" },
    });
    expect(cancellationOf(engaged, OBSERVED)).toMatchObject({
      cancellable: false,
      block: { kind: "invoiced" },
    });
  });

  it("une commande au compte rien d'engagé → annulable, régime `account`", () => {
    expect(
      cancellationOf(
        state({ status: "ready", paymentStatus: "not_required", engagement: { kind: "free" } }),
        OBSERVED,
      ),
    ).toEqual({ cancellable: true, regime: "account" });
  });
});

describe("stageOfAllowance", () => {
  it("`observed` dit « prête », une valeur existante : aucune étape neuve au fait", () => {
    expect(stageOfAllowance(OBSERVED)).toBe("ready");
    expect(stageOfAllowance({ allowance: "before_packing" })).toBe("ready");
    expect(stageOfAllowance(BEFORE_INSCRIPTION)).toBe("production_plan");
  });
});
