import { statementWorld } from "../../../surplus/application/__tests__/statement-doubles.js";
import { GetApprovalThresholdHandler } from "../get-approval-threshold.js";
import { SetApprovalThresholdHandler } from "../set-approval-threshold.js";

describe("régler le seuil d'approbation", () => {
  it("s'inscrit sans son montant, et le même montant n'inscrit rien", async () => {
    const { thresholds, journal, uow, clock } = statementWorld();
    const set = new SetApprovalThresholdHandler(thresholds, journal, uow, clock);
    const get = new GetApprovalThresholdHandler(thresholds);
    expect(await get.execute()).toEqual({ amountCents: null });
    await set.execute({ amountCents: 98_765, staffUserId: "ana" });
    await set.execute({ amountCents: 98_765, staffUserId: "ana" });
    expect(await get.execute()).toEqual({ amountCents: 98_765 });
    expect(journal.facts).toHaveLength(1);
    expect(JSON.stringify(journal.facts)).not.toContain("98765");
  });
});
