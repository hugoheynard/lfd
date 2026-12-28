import { orderProposalBlockers } from "../order-proposal-blocker.js";

/** Un rattrapage d'argent qui attend sa validation retient la facture : un manque par groupe. */
const PROPOSED = new Date("2026-03-10T09:00:00.000Z");

describe("orderProposalBlockers", () => {
  it("rien quand aucune proposition n'attend", () => {
    expect(orderProposalBlockers([{ reference: "ORD-1", receivedOn: "2026-03-09" }])).toEqual([]);
  });

  it("UN manque, qui nomme les bons et le jour de leur proposition, puis la sortie", () => {
    const [blocker, ...rest] = orderProposalBlockers([
      { reference: "ORD-1", receivedOn: null, adjustmentPendingSince: PROPOSED },
      { reference: "ORD-2", receivedOn: null },
      { reference: "ORD-3", receivedOn: null, adjustmentPendingSince: PROPOSED },
    ]);

    expect(rest).toEqual([]);
    expect(blocker?.code).toBe("adjustment_pending");
    expect(blocker?.message).toContain(
      "2 bon(s) attendent la validation d'un rattrapage : ORD-1 (proposé le 10 mars 2026), ORD-3 (proposé le 10 mars 2026).",
    );
    expect(blocker?.message).toContain("dans Commandes › Rattrapages à valider");
  });

  it("au-delà de dix bons, compte le reste", () => {
    const orders = Array.from({ length: 12 }, (_, index) => ({
      reference: `ORD-${String(index)}`,
      receivedOn: null,
      adjustmentPendingSince: PROPOSED,
    }));

    expect(orderProposalBlockers(orders)[0]?.message).toContain("et 2 autre(s)");
  });
});
