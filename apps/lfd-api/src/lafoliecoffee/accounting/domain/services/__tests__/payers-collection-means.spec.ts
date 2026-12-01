import type { CollectionMeans } from "../../value-objects/collection-means.js";
import type { PayerMeansEntry } from "../collection-means-timeline.js";
import { PayersCollectionMeans } from "../payers-collection-means.js";

const NOVEMBER = new Date("2026-11-01T00:00:00.000Z");
const DECEMBER = new Date("2026-12-16T00:00:00.000Z");

function entry(
  id: string,
  effectiveFrom: Date,
  means: CollectionMeans,
  cancelledAt: Date | null = null,
): PayerMeansEntry {
  return {
    id,
    effectiveFrom,
    means,
    reason: "réglage",
    createdAt: NOVEMBER,
    createdByStaffId: "staff_1",
    cancelledAt,
    cancelledByStaffId: cancelledAt === null ? null : "staff_1",
  };
}

describe("PayersCollectionMeans.latest — le dernier moyen posé sur la fiche", () => {
  it("rend le prélèvement à un payeur qui n'a jamais rien changé", () => {
    expect(PayersCollectionMeans.none().latest("c_port")).toBe("sepa_debit");
  });

  it("rend le moyen programmé pour une clôture à venir, avant qu'il prenne effet", () => {
    const means = PayersCollectionMeans.of(
      new Map([
        ["c_port", [entry("s1", NOVEMBER, "sepa_debit"), entry("s2", DECEMBER, "bank_transfer")]],
      ]),
    );

    expect(means.at("c_port", NOVEMBER)).toBe("sepa_debit");
    expect(means.latest("c_port")).toBe("bank_transfer");
  });

  it("ignore un segment annulé", () => {
    const means = PayersCollectionMeans.of(
      new Map([
        [
          "c_port",
          [entry("s1", NOVEMBER, "sepa_debit"), entry("s2", DECEMBER, "bank_transfer", NOVEMBER)],
        ],
      ]),
    );

    expect(means.latest("c_port")).toBe("sepa_debit");
  });
});
