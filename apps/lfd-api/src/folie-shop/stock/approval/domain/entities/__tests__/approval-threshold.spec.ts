import { InvalidApprovalThresholdError } from "../../errors/approval-errors.js";
import { ApprovalThreshold } from "../approval-threshold.js";

const AT = new Date(0);

describe("ApprovalThreshold — au-dessus, une autre personne", () => {
  it("pas réglé, tout attend, même un écart sans valeur", () => {
    expect(ApprovalThreshold.unset().requiresApproval(0n)).toBe(true);
    expect(ApprovalThreshold.unset().amountCents).toBeNull();
  });

  it("laisse passer la valeur du seuil, et retient un millicentime de plus", () => {
    const threshold = ApprovalThreshold.unset();
    expect(threshold.change(150, "ana", AT)).toBe(true);
    expect(threshold.amountCents).toBe(150);
    expect(threshold.requiresApproval(150_000n)).toBe(false);
    expect(threshold.requiresApproval(150_001n)).toBe(true);
  });

  it("le même montant ne change rien", () => {
    const threshold = ApprovalThreshold.unset();
    threshold.change(0, "ana", AT);
    expect(threshold.change(0, "ben", AT)).toBe(false);
    expect(threshold.toPersistence()?.setBy).toBe("ana");
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("refuse %p centimes", (cents) => {
    expect(() => ApprovalThreshold.unset().change(cents, "ana", AT)).toThrow(
      InvalidApprovalThresholdError,
    );
  });
});
