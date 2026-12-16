import { InvalidApprovalThresholdError } from "../../errors/approval-errors.js";
import { ApprovalThreshold } from "../approval-threshold.js";

const AT = new Date(0);
const LATER = new Date(60_000);

describe("ApprovalThreshold — les trois états d'un seuil", () => {
  it("non réglé, réglé à zéro et réglé à un montant ne disent pas la même chose", () => {
    const unset = ApprovalThreshold.unset();
    const zero = ApprovalThreshold.unset();
    zero.change(0, "ana", AT);

    expect(unset.amountCents).toBeNull();
    expect(zero.amountCents).toBe(0);
    // Zéro réglé : seul ce qui ne vaut rien passe. Non réglé : rien ne passe.
    expect(zero.requiresApproval(0n)).toBe(false);
    expect(unset.requiresApproval(0n)).toBe(true);
    expect(zero.requiresApproval(1n)).toBe(true);
  });

  it("poser zéro sur un seuil non réglé est un changement, et s'inscrit", () => {
    expect(ApprovalThreshold.unset().change(0, "ana", AT)).toBe(true);
  });
});

describe("ApprovalThreshold — changer de montant", () => {
  it("un autre montant remplace aussi l'auteur et la date ; le même ne touche à rien", () => {
    const threshold = ApprovalThreshold.unset();
    threshold.change(100, "ana", AT);
    expect(threshold.change(250, "ben", LATER)).toBe(true);
    expect(threshold.toPersistence()).toMatchObject({ setBy: "ben", setAt: LATER });
    expect(threshold.change(250, "cléo", new Date(120_000))).toBe(false);
    expect(threshold.toPersistence()).toMatchObject({ setBy: "ben", setAt: LATER });
  });

  it("baisser le seuil retient ce que l'ancien laissait passer", () => {
    const threshold = ApprovalThreshold.unset();
    threshold.change(500, "ana", AT);
    expect(threshold.requiresApproval(300_000n)).toBe(false);
    threshold.change(200, "ana", LATER);
    expect(threshold.requiresApproval(300_000n)).toBe(true);
  });
});

describe("ApprovalThreshold — le plafond de l'entier sûr, en millicentimes", () => {
  // Un centime vaut mille millicentimes : le plus grand montant exact est MAX_SAFE_INTEGER / 1000.
  const LARGEST = Math.floor(Number.MAX_SAFE_INTEGER / 1_000);

  it("accepte le plus grand montant dont les millicentimes restent exacts, et le relit à l'identique", () => {
    const threshold = ApprovalThreshold.unset();
    expect(threshold.change(LARGEST, "ana", AT)).toBe(true);
    expect(threshold.amountCents).toBe(LARGEST);
  });

  it("refuse un centime de plus", () => {
    expect(() => ApprovalThreshold.unset().change(LARGEST + 1, "ana", AT)).toThrow(
      InvalidApprovalThresholdError,
    );
  });

  it("un refus ne change rien au seuil déjà réglé", () => {
    const threshold = ApprovalThreshold.unset();
    threshold.change(100, "ana", AT);
    expect(() => threshold.change(-1, "ben", LATER)).toThrow(InvalidApprovalThresholdError);
    expect(threshold.toPersistence()).toMatchObject({ setBy: "ana", setAt: AT });
    expect(threshold.amountCents).toBe(100);
  });
});

describe("une ligne sans coût connu", () => {
  const high = ApprovalThreshold.unset();
  high.change(1_000_000, "ana", new Date(0));

  it("attend toujours, même noyée parmi des lignes sous le seuil", () => {
    expect(high.requiresApprovalOf([0n])).toBe(true);
    expect(high.requiresApprovalOf([100_000n, 0n])).toBe(true);
    expect(high.requiresApprovalOf([100_000n, -100_000n])).toBe(false);
  });
});
