import { StopDecisionOnClosedStopError } from "../../errors/delivery-decision-errors.js";
import { StopDecision, type StopDecisionSnapshot } from "../stop-decision.js";

/**
 * « Rapporter », constaté après coup par la comptabilité
 * (`plan-pointage-avant-facture.md`, § 13.2) : la décision que la composition
 * lit pour proposer la commande à replacer. Née prise sans signalement, ou
 * réponse à une décision ouverte — admise sur une tournée rentrée, jamais
 * sur un arrêt clos. Instants comparés entre eux seulement.
 */
const OPENED = new Date(1_000);
const AT = new Date(9_000);
const INES = { staffUserId: "staff_ines", name: "Inès Compta" };

function opened(overrides: Partial<StopDecisionSnapshot> = {}): StopDecision {
  return StopDecision.restore(
    {
      stopId: "s_1",
      roundId: "r_1",
      orderId: "o_1",
      shipmentRank: 1,
      serviceDay: "2030-03-12",
      openedByIncidentId: "inc_1",
      openedAt: OPENED,
      outcome: null,
      source: null,
      decidedAt: null,
      decidedBy: null,
      decidedByName: null,
      ...overrides,
    },
    1,
  );
}

describe("StopDecision.broughtBackAfterTheFact", () => {
  it("🔴 naît prise, « rapporter », source `adjustment`, sans signalement, auteur le staff du rattrapage", () => {
    const decision = StopDecision.broughtBackAfterTheFact(
      { stopId: "s_1", roundId: "r_1", orderId: "o_1", shipmentRank: 1, serviceDay: "2030-03-12" },
      INES,
      AT,
    );

    expect(decision.loadedVersion).toBeNull();
    expect(decision.toSnapshot()).toEqual({
      stopId: "s_1",
      roundId: "r_1",
      orderId: "o_1",
      shipmentRank: 1,
      serviceDay: "2030-03-12",
      openedByIncidentId: null,
      openedAt: AT,
      outcome: "bring_back",
      source: "adjustment",
      decidedAt: AT,
      decidedBy: "staff_ines",
      decidedByName: "Inès Compta",
    });
  });
});

describe("StopDecision.bringBackAfterTheFact", () => {
  it("répond à une décision ouverte, même sur une tournée rentrée, en gardant son signalement", () => {
    const decision = opened();

    decision.bringBackAfterTheFact({ label: "ORD-1", closed: false, returned: true }, INES, AT);

    expect(decision.toSnapshot()).toMatchObject({
      openedByIncidentId: "inc_1",
      openedAt: OPENED,
      outcome: "bring_back",
      source: "adjustment",
      decidedAt: AT,
      decidedBy: "staff_ines",
    });
  });

  it("remplace une autorisation de dépôt restée sans suite", () => {
    const decision = opened({ outcome: "authorize_deposit", source: "staff", decidedAt: OPENED });

    decision.bringBackAfterTheFact({ label: "ORD-1", closed: false, returned: true }, INES, AT);

    expect(decision.state).toBe("bring_back");
  });

  it("refuse un arrêt clos", () => {
    expect(() =>
      opened().bringBackAfterTheFact({ label: "ORD-1", closed: true, returned: true }, INES, AT),
    ).toThrow(StopDecisionOnClosedStopError);
  });
});
