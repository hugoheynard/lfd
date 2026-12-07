import { CorruptedRecordError } from "../../../../../platform/database/json-columns.js";
import { draftTrailOf, proposalTrailOf, type ProposalTrailRow } from "../adjustment-trail.rows.js";

/* Les lignes du fil des rattrapages, relues : le motif en toutes lettres, la liste fermée. */

const AT = new Date("2026-11-30T09:00:00.000Z");

const ROW: ProposalTrailRow = {
  id: "prop_1",
  gesture: "delivered_correction",
  status: "rejected",
  reasonCode: "shortfall_not_declared",
  reason: "deux écrasés",
  proposedByStaffId: "stf_lea",
  proposedAt: AT,
  decidedByStaffId: "stf_tom",
  decidedAt: AT,
  decisionNote: "non",
  failureMessage: null,
};

describe("le fil des rattrapages, lu en base", () => {
  it("dit le motif d'une proposition « Libellé — texte », et le libellé seul sans texte", () => {
    expect(proposalTrailOf(ROW).reason).toBe("Manque non déclaré au départ — deux écrasés");
    expect(proposalTrailOf({ ...ROW, reason: "" }).reason).toBe("Manque non déclaré au départ");
  });

  it("refuse un motif hors de la liste de son geste, un sort ou un geste inconnu", () => {
    expect(() => proposalTrailOf({ ...ROW, reasonCode: "duplicate" })).toThrow(
      CorruptedRecordError,
    );
    expect(() => proposalTrailOf({ ...ROW, status: "lost" })).toThrow(CorruptedRecordError);
    expect(() => proposalTrailOf({ ...ROW, gesture: "refund" })).toThrow(CorruptedRecordError);
  });

  it("dit le motif d'un brouillon seulement s'il est choisi et connu de son geste", () => {
    const row = { id: "d", gesture: "delivered_correction", updatedByStaffId: "s", updatedAt: AT };

    expect(
      draftTrailOf({ ...row, payload: { reasonCode: "other", reason: "réalité" } }).reason,
    ).toBe("Autre — réalité");
    expect(draftTrailOf({ ...row, payload: { changes: [] } }).reason).toBeNull();
    expect(draftTrailOf({ ...row, payload: { reasonCode: "inconnu" } }).reason).toBeNull();
  });
});
