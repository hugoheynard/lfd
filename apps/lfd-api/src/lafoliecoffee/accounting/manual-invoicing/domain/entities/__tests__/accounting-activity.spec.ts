import { AccountingActivity } from "../accounting-activity.js";
import {
  ActivityAccountAlreadyDatedError,
  InvalidManualInvoicingReferenceError,
} from "../../errors/manual-invoicing-reference-errors.js";

/** Les jours ne sont comparés qu'entre eux, jamais à l'horloge. */
const SEEDED = "2000-01-01";
const CHANGE = "2027-01-01";

function btob(): AccountingActivity {
  return AccountingActivity.restore({
    id: "btob-sales-pf",
    name: "BTOB - ventes PF",
    accounts: [
      { ratePercent: 20, effectiveFrom: SEEDED, account: "701400" },
      { ratePercent: 10, effectiveFrom: SEEDED, account: "701401" },
      { ratePercent: 5.5, effectiveFrom: SEEDED, account: "701402" },
    ],
  });
}

describe("une activité et ses comptes datés", () => {
  it("rend le compte du taux en vigueur au jour donné", () => {
    expect(btob().accountFor(5.5, "2026-12-11")).toBe("701402");
    expect(btob().accountFor(20, SEEDED)).toBe("701400");
  });

  it("prend la version la plus récente qui n'est pas postérieure au jour", () => {
    const activity = btob();
    activity.addAccount({ ratePercent: 5.5, effectiveFrom: CHANGE, account: "701409" });

    expect(activity.accountFor(5.5, "2026-12-31")).toBe("701402");
    expect(activity.accountFor(5.5, CHANGE)).toBe("701409");
    expect(activity.accountFor(5.5, "2027-06-01")).toBe("701409");
    expect(activity.accountFor(20, "2027-06-01")).toBe("701400");
  });

  it("n'a aucun compte avant sa première version, ni pour un taux absent", () => {
    expect(btob().accountFor(20, "1999-12-31")).toBeNull();
    expect(btob().accountFor(2.1, "2026-12-11")).toBeNull();
  });

  it("ne rend dans `added` que ce que le chargement a ajouté", () => {
    const activity = btob();
    activity.addAccount({ ratePercent: 2.1, effectiveFrom: CHANGE, account: "701403" });

    expect(activity.added).toEqual([
      { ratePercent: 2.1, effectiveFrom: CHANGE, account: "701403" },
    ]);
    expect(activity.accounts).toHaveLength(4);
  });

  it("refuse une seconde version du même taux le même jour", () => {
    expect(() =>
      btob().addAccount({ ratePercent: 20, effectiveFrom: SEEDED, account: "701499" }),
    ).toThrow(ActivityAccountAlreadyDatedError);
  });

  it.each([
    ["un compte hors classe 70", { ratePercent: 20, effectiveFrom: CHANGE, account: "411000" }],
    ["un compte de cinq chiffres", { ratePercent: 20, effectiveFrom: CHANGE, account: "70140" }],
    ["un taux négatif", { ratePercent: -1, effectiveFrom: CHANGE, account: "701400" }],
    ["un taux à trois décimales", { ratePercent: 5.555, effectiveFrom: CHANGE, account: "701400" }],
    ["un jour impossible", { ratePercent: 20, effectiveFrom: "2027-02-30", account: "701400" }],
  ])("refuse %s", (_case, version) => {
    expect(() => btob().addAccount(version)).toThrow(InvalidManualInvoicingReferenceError);
  });

  it("refuse une activité sans nom, et range le nom sans ses blancs", () => {
    expect(() => AccountingActivity.open("act_1", "   ")).toThrow(
      InvalidManualInvoicingReferenceError,
    );
    expect(AccountingActivity.open("act_1", "  Ventes boutique ").name).toBe("Ventes boutique");
  });

  it("une activité ouverte est neuve ; une activité relue ne l'est pas", () => {
    expect(AccountingActivity.open("act_1", "Ventes boutique").isNew).toBe(true);
    expect(btob().isNew).toBe(false);
  });
});
