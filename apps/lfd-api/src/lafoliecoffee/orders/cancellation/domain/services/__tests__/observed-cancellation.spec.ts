import {
  ObservedKeptOrderRequiredError,
  ObservedKeptOrderUnexpectedError,
} from "../../errors/observed-cancellation-errors.js";
import {
  duplicateBlockOf,
  observedCancellationOutcomeOf,
  observedTargetOf,
  observedWorkshopOf,
  payerKeyOf,
  sameSeen,
  type DuplicateParty,
  type ObservedCancellationState,
} from "../observed-cancellation.js";
import {
  observedClosureRefusalOf,
  type ObservedClosureBlock,
} from "../observed-cancellation-refusal.js";

/** Les règles pures de l'annulation constatée (`plan-pointage-avant-facture.md`, §§ 29–30). */

describe("observedTargetOf — la cause et la commande gardée vont ensemble", () => {
  it("un doublon nomme sa jumelle", () => {
    expect(observedTargetOf("duplicate", "ord_kept")).toEqual({
      cause: "duplicate",
      keptOrderId: "ord_kept",
    });
  });

  it.each([null, "", "  "])("un doublon sans jumelle (%p) est refusé", (kept) => {
    expect(() => observedTargetOf("duplicate", kept)).toThrow(ObservedKeptOrderRequiredError);
  });

  it.each(["not_delivered_by_us", "customer_absent"] as const)(
    "%s ne nomme aucune commande gardée",
    (cause) => {
      expect(observedTargetOf(cause, null)).toEqual({ cause, keptOrderId: null });
      expect(() => observedTargetOf(cause, "ord_kept")).toThrow(ObservedKeptOrderUnexpectedError);
    },
  );
});

function outcomeState(
  overrides: Partial<ObservedCancellationState> = {},
): ObservedCancellationState {
  return {
    regime: "paid",
    totalCents: 2_110,
    capturedCents: 2_110,
    refundableCents: 1_610,
    carriesVoucher: false,
    ...overrides,
  };
}

describe("observedCancellationOutcomeOf — l'issue, par une seule fonction", () => {
  it("payée par carte : `seen` sans le rendu, le rendu informatif à part", () => {
    expect(observedCancellationOutcomeOf(outcomeState())).toEqual({
      seen: { regime: "paid", totalCents: 2_110, capturedCents: 2_110 },
      refundCents: 1_610,
      closesCollection: false,
      carriesVoucher: false,
    });
  });

  it("au compte : la ligne d'encaissement se ferme, rien ne se rend", () => {
    expect(
      observedCancellationOutcomeOf(
        outcomeState({ regime: "account", capturedCents: 0, refundableCents: 0 }),
      ),
    ).toMatchObject({ refundCents: 0, closesCollection: true });
  });

  it("hors `paid`, aucun rendu même si la position en dit un", () => {
    expect(observedCancellationOutcomeOf(outcomeState({ regime: "due" })).refundCents).toBe(0);
  });

  it("le bon se dit, sans entrer dans `seen`", () => {
    const outcome = observedCancellationOutcomeOf(outcomeState({ carriesVoucher: true }));
    expect(outcome.carriesVoucher).toBe(true);
    expect(outcome.seen).not.toHaveProperty("carriesVoucher");
  });
});

describe("sameSeen", () => {
  const seen = { regime: "paid", totalCents: 2_110, capturedCents: 2_110 } as const;

  it("la même commande", () => {
    expect(sameSeen(seen, { ...seen })).toBe(true);
  });

  it.each([
    ["le régime", { ...seen, regime: "due" as const }],
    ["le total", { ...seen, totalCents: 2_111 }],
    ["l'encaissé", { ...seen, capturedCents: 0 }],
  ])("%s a changé → différente", (_, now) => {
    expect(sameSeen(seen, now)).toBe(false);
  });
});

describe("payerKeyOf — le payeur facturé", () => {
  it("le payeur copié à la passation l'emporte sur la société", () => {
    expect(
      payerKeyOf({ companyId: "co_site", billedCompanyId: "co_principal", placedByUserId: "u1" }),
    ).toBe("company:co_principal");
  });

  it("une commande d'avant la colonne : la société", () => {
    expect(payerKeyOf({ companyId: "co_1", billedCompanyId: null, placedByUserId: "u1" })).toBe(
      "company:co_1",
    );
  });

  it("une commande personnelle : son client", () => {
    expect(payerKeyOf({ companyId: null, billedCompanyId: null, placedByUserId: "u1" })).toBe(
      "user:u1",
    );
  });
});

function party(overrides: Partial<DuplicateParty> = {}): DuplicateParty {
  return {
    orderId: "ord_kept",
    status: "placed",
    payer: "company:co_1",
    keptOrderId: null,
    ...overrides,
  };
}

describe("duplicateBlockOf — la garde du doublon", () => {
  const cancelled = party({ orderId: "ord_dup", status: "ready" });

  it("même payeur, gardée vivante → passe", () => {
    expect(duplicateBlockOf(cancelled, "ord_kept", party())).toBeNull();
  });

  it.each([
    ["elle-même", "ord_dup", party({ orderId: "ord_dup" }), "duplicate_of_itself"],
    ["inconnue", "ord_kept", null, "duplicate_kept_unknown"],
    ["annulée", "ord_kept", party({ status: "cancelled" }), "duplicate_kept_cancelled"],
    ["un brouillon", "ord_kept", party({ status: "draft" }), "duplicate_kept_draft"],
    ["d'un autre payeur", "ord_kept", party({ payer: "company:co_2" }), "duplicate_other_payer"],
    [
      "déjà constatée doublon de celle-ci",
      "ord_kept",
      party({ status: "cancelled", keptOrderId: "ord_dup" }),
      "duplicate_crossed",
    ],
  ] as const)("gardée %s → refusé (%s)", (_, keptId, kept, kind) => {
    expect(duplicateBlockOf(cancelled, keptId, kept)).toEqual({ kind });
  });
});

describe("observedClosureRefusalOf — chaque refus nomme sa sortie", () => {
  it.each<[ObservedClosureBlock, string]>([
    [
      { kind: "live_stop", vehicleName: "Kangoo", serviceDay: "2026-10-13", departed: false },
      "« Retirer de la tournée », dans les Tournées",
    ],
    [
      { kind: "live_stop", vehicleName: "Kangoo", serviceDay: "2026-10-13", departed: true },
      "Constatez d'abord l'arrêt (Rapportée) dans les Arrêts ouverts",
    ],
    [
      { kind: "delivery_bin_loaded" },
      "Déchargez le bac au dépôt (« Décharger », dans le Chargement)",
    ],
    [
      { kind: "counted_sheet" },
      "Cette commande a été colisée par l'ancien poste : constatez-la à la main avec la Supervision",
    ],
    [{ kind: "duplicate_other_payer" }, "n'a pas le même payeur"],
  ])("%j", (block, exit) => {
    expect(observedClosureRefusalOf(block)).toContain(exit);
  });

  it("l'arrêt nomme la tournée et son jour, sans fuseau", () => {
    expect(
      observedClosureRefusalOf({
        kind: "live_stop",
        vehicleName: "Kangoo",
        serviceDay: "2026-10-13",
        departed: false,
      }),
    ).toContain("« Kangoo » du 13/10");
  });
});

describe("observedWorkshopOf — jusqu'où la commande est allée", () => {
  const packedAt = new Date(0);

  it("jamais inscrite → `not_produced`, même avec un instant de bac", () => {
    expect(observedWorkshopOf(false, packedAt)).toEqual({
      workshopStage: "not_produced",
      packedAt: null,
    });
  });

  it("inscrite, feuille ouverte → `produced`", () => {
    expect(observedWorkshopOf(true, null)).toEqual({ workshopStage: "produced", packedAt: null });
  });

  it("inscrite, feuille fermée → `packed`, avec son instant", () => {
    expect(observedWorkshopOf(true, packedAt)).toEqual({ workshopStage: "packed", packedAt });
  });
});
