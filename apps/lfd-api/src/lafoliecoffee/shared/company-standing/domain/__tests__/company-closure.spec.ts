import { isClosedWith, isCompanyClosed } from "../company-closure.js";

describe("isCompanyClosed — supprimée ou résiliée", () => {
  it.each(["pending", "active", "suspended"] as const)("%s, non supprimée : ouverte", (status) => {
    expect(isCompanyClosed({ status, archivedAt: null })).toBe(false);
  });

  it("résiliée : fermée", () => {
    expect(isCompanyClosed({ status: "terminated", archivedAt: null })).toBe(true);
  });

  it.each(["pending", "active", "suspended", "terminated"] as const)(
    "supprimée, %s : fermée quel que soit le statut",
    (status) => {
      expect(isCompanyClosed({ status, archivedAt: new Date(0) })).toBe(true);
    },
  );
});

describe("isClosedWith — la même règle sur la présence de l'archivage", () => {
  it.each([
    ["active", false, false],
    ["suspended", false, false],
    ["terminated", false, true],
    ["active", true, true],
  ] as const)("%s, archivée %s : fermée %s", (status, archived, closed) => {
    expect(isClosedWith(status, archived)).toBe(closed);
  });

  it("dit la même chose que isCompanyClosed, quelle que soit la date d'archivage", () => {
    const archivedAt = new Date(0);
    for (const status of [
      "pending",
      "active",
      "suspended",
      "terminated",
      "counter_opened",
    ] as const) {
      expect(isClosedWith(status, true)).toBe(isCompanyClosed({ status, archivedAt }));
      expect(isClosedWith(status, false)).toBe(isCompanyClosed({ status, archivedAt: null }));
    }
  });
});
