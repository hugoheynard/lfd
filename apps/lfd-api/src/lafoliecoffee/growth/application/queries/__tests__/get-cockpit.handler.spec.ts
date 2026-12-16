import type { LeadScoreView } from "@lfd/backoffice-contracts";

import { LeadScoreReader } from "../../../domain/ports/lead-score.reader.js";
import { GetCockpitHandler } from "../get-cockpit.handler.js";
import { FixedArchivedCompanies } from "../../../domain/ports/__tests__/fixed-archived-companies.js";

/** Reader doublé par EXTENSION : rend une queue figée. */
class FakeReader extends LeadScoreReader {
  lastLimit = 0;
  constructor(private readonly rows: LeadScoreView[]) {
    super();
  }
  topPlays(limit: number): Promise<LeadScoreView[]> {
    this.lastLimit = limit;
    return Promise.resolve(this.rows);
  }
}

function lead(overrides: Partial<LeadScoreView> = {}): LeadScoreView {
  return {
    subjectType: "lead",
    subjectId: "lead_1",
    label: "Bistrot du Coin",
    play: "nurture",
    score: 42,
    reason: "…",
    recencyDays: 2,
    computedAt: "2026-08-20T04:00:00.000Z",
    ...overrides,
  };
}

describe("GetCockpitHandler", () => {
  it("demande les 5 meilleurs coups et les rend tels quels", async () => {
    const reader = new FakeReader([lead()]);
    const handler = new GetCockpitHandler(reader, new FixedArchivedCompanies());

    const result = await handler.execute();

    expect(reader.lastLimit).toBe(5);
    expect(result).toHaveLength(1);
    expect(result[0]?.subjectId).toBe("lead_1");
  });

  it("écarte un compte supprimé depuis le dernier recompute", async () => {
    const archived = new FixedArchivedCompanies(["c_doublon"]);
    const handler = new GetCockpitHandler(
      new FakeReader([
        lead({ subjectType: "company", subjectId: "c_doublon", play: "rescue" }),
        lead({ subjectType: "company", subjectId: "c_vrai", play: "rescue" }),
        lead({ subjectId: "lead_1" }),
      ]),
      archived,
    );

    const result = await handler.execute();

    expect(result.map((row) => row.subjectId)).toEqual(["c_vrai", "lead_1"]);
    // Seules les sociétés sont demandées : un prospect saisi n'est pas un compte.
    expect(archived.batches).toEqual([["c_doublon", "c_vrai"]]);
  });
});
