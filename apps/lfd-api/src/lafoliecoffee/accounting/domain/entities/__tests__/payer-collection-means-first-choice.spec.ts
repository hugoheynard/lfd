import {
  CollectionMeansAlreadyChosenError,
  CollectionMeansReturnPendingError,
  FirstMeansNeedsAccountingError,
} from "../../errors/collection-means-errors.js";
import { defaultModes, paris } from "../../services/__tests__/billing-mode-fixtures.js";
import {
  collectionMeansAt,
  latestMeansOf,
  type PayerMeansEntry,
} from "../../services/collection-means-timeline.js";
import { PayerTimeline } from "../../services/payer-timeline.js";
import type { CollectionMeans } from "../../value-objects/collection-means.js";
import {
  type FirstMeansStanding,
  PayerCollectionMeansHistory,
} from "../payer-collection-means-history.js";

const NOW = paris("2026-10-08");
const LAST_CLOSURE = paris("2026-10-01");
const NEXT_CLOSURE = paris("2026-11-01");
const MONTHLY = PayerTimeline.of([], defaultModes());

/** Un client neuf : jamais commandé, aucun mandat, le geste de celui qui accorde. */
const FREE: FirstMeansStanding = {
  opening: true,
  returnPending: false,
  pendingMode: null,
  mandated: false,
  byAccounting: false,
};
const ORDERED: FirstMeansStanding = { ...FREE, opening: false };

const gesture = (segmentId = "seg_new", at = NOW) => ({
  segmentId,
  at,
  staffId: "staff_1",
  reason: "Choisi avec le paiement au compte.",
});

function entry(means: CollectionMeans, effectiveFrom = LAST_CLOSURE): PayerMeansEntry {
  return {
    id: `seg_${means}`,
    effectiveFrom,
    means,
    reason: "Avant",
    createdAt: effectiveFrom,
    createdByStaffId: "staff_0",
    cancelledAt: null,
    cancelledByStaffId: null,
  };
}

const history = (entries: readonly PayerMeansEntry[] = []) =>
  PayerCollectionMeansHistory.reconstitute("le1", { id: "cmp_1", name: "Le Bistrot" }, entries);

describe("chooseFirst — confirmer le prélèvement", () => {
  it("écrit le choix sans changer le moyen d'aucun instant, même après des commandes", () => {
    const payer = history();
    const change = payer.chooseFirst("sepa_debit", gesture(), MONTHLY, {
      ...ORDERED,
      mandated: true,
      returnPending: true,
    });

    expect(change).toMatchObject({ immediate: true, effectiveAt: LAST_CLOSURE });
    const { entries } = payer.toPersistence();
    for (const instant of [paris("2026-08-15"), LAST_CLOSURE, NOW, NEXT_CLOSURE]) {
      expect(collectionMeansAt(entries, instant).means).toBe(collectionMeansAt([], instant).means);
    }
    expect(latestMeansOf(entries)).toBe("sepa_debit");
    expect(payer.chosen).toBe(true);
  });

  it("redemandé, n'écrit rien", () => {
    const payer = history([entry("sepa_debit")]);
    expect(payer.chooseFirst("sepa_debit", gesture(), MONTHLY, FREE)).toBeNull();
    expect(payer.toPersistence().freshIds).toEqual([]);
  });
});

describe("chooseFirst — un client neuf choisit librement, et se corrige", () => {
  it.each<CollectionMeans>(["bank_transfer", "card_link"])("%s vaut dès maintenant", (means) => {
    expect(history().chooseFirst(means, gesture(), MONTHLY, FREE)).toMatchObject({
      to: means,
      immediate: true,
      effectiveAt: LAST_CLOSURE,
    });
  });

  it("un prélèvement coché par erreur cède la place tout de suite au virement", () => {
    const payer = history();
    payer.chooseFirst("sepa_debit", gesture("seg_error"), MONTHLY, FREE);
    const change = payer.chooseFirst("bank_transfer", gesture("seg_right"), MONTHLY, FREE);

    expect(change).toMatchObject({ from: "sepa_debit", to: "bank_transfer", immediate: true });
    const living = payer.toPersistence().entries.filter((e) => e.cancelledAt === null);
    // Un seul vivant à cette date : l'index unique de la base n'en admet pas deux.
    expect(living.map((e) => e.id)).toEqual(["seg_right"]);
  });
});

describe("chooseFirst — ce qui revient à la comptabilité (D1)", () => {
  it.each([
    ["a déjà commandé", ORDERED],
    ["un mandat le prélève", { ...FREE, mandated: true }],
  ])("%s : refuse le virement à celui qui accorde", (_label, standing) => {
    expect(() => history().chooseFirst("bank_transfer", gesture(), MONTHLY, standing)).toThrow(
      FirstMeansNeedsAccountingError,
    );
  });

  it("un autre moyen déjà choisi, suivi de commandes : refus qui le nomme", () => {
    const choose = () =>
      history([entry("bank_transfer")]).chooseFirst("sepa_debit", gesture(), MONTHLY, ORDERED);
    expect(choose).toThrow(CollectionMeansAlreadyChosenError);
    expect(choose).toThrow(/virement bancaire/u);
  });

  it("la comptabilité, elle, le programme à la prochaine clôture", () => {
    const change = history().chooseFirst("bank_transfer", gesture(), MONTHLY, {
      ...ORDERED,
      byAccounting: true,
    });
    expect(change).toMatchObject({ immediate: false, effectiveAt: NEXT_CLOSURE });
  });

  it("un mode programmé ne la bloque pas : le moyen prend effet à la même clôture", () => {
    const pendingMode = { mode: "weekly" as const, effectiveFrom: NEXT_CLOSURE };
    const change = history().chooseFirst("bank_transfer", gesture(), MONTHLY, {
      ...ORDERED,
      byAccounting: true,
      pendingMode,
    });
    expect(change?.effectiveAt).toEqual(NEXT_CLOSURE);
  });

  it("un retour bancaire en attente la retient", () => {
    expect(() =>
      history().chooseFirst("bank_transfer", gesture(), MONTHLY, {
        ...ORDERED,
        byAccounting: true,
        returnPending: true,
      }),
    ).toThrow(CollectionMeansReturnPendingError);
  });
});
