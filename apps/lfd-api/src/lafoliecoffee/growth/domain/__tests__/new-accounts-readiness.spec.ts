import { newAccountsReadinessOf } from "../new-accounts-readiness.js";
import { NO_ACCESS_REQUEST, readSalesSheet, type SalesSheetFacts } from "../sales-oversight.js";
import { NO_MILESTONE, parisDayOf } from "../sales-today.js";
import { BARE_STEP_FACTS } from "./sheet-step-facts.fixture.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2030-01-15T10:00:00.000Z");
const TODAY = parisDayOf(NOW);

function sheet(over: {
  id: string;
  createdAt?: Date;
  activatedAt?: Date | null;
  work?: Partial<SalesSheetFacts["work"]>;
}) {
  const facts: SalesSheetFacts = {
    companyId: over.id,
    reference: `C-${over.id}`,
    name: `Compte ${over.id}`,
    createdAt: over.createdAt ?? NOW,
    declaredVia: "staff",
    followedByStaffId: "staff_a",
    work: {
      interlocutor: { name: "", email: "", phone: "" },
      notedContacts: 0,
      hasBillingAddress: true,
      deliveryAddressCount: 1,
      noDeliveryAddressNeeded: false,
      holderLoggedIn: true,
      activated: true,
      hasOrder: false,
      ...over.work,
    },
    milestones: { ...NO_MILESTONE, activatedAt: over.activatedAt ?? null },
    steps: BARE_STEP_FACTS,
  };
  return readSalesSheet(facts, NO_ACCESS_REQUEST, NOW);
}

describe("newAccountsReadinessOf", () => {
  it("ne garde que les fiches créées ou activées aujourd'hui", () => {
    const old = new Date(NOW.getTime() - 3 * DAY_MS);
    const result = newAccountsReadinessOf(
      [
        sheet({ id: "new" }),
        sheet({ id: "act", createdAt: old, activatedAt: NOW }),
        sheet({ id: "old", createdAt: old }),
      ],
      TODAY,
      new Set(["new", "act"]),
    );

    expect(result.map((a) => [a.companyId, a.entered])).toEqual([
      ["act", "activated"],
      ["new", "created"],
    ]);
  });

  it("nomme ce qui manque, les comptes incomplets d'abord", () => {
    const result = newAccountsReadinessOf(
      [
        sheet({ id: "ok" }),
        sheet({
          id: "ko",
          work: { activated: false, holderLoggedIn: false, deliveryAddressCount: 0 },
        }),
      ],
      TODAY,
      new Set(["ok"]),
    );

    expect(result[0]?.companyId).toBe("ko");
    expect(result[0]?.gaps).toEqual(["not_activated", "no_login", "no_delivery", "no_mercuriale"]);
    expect(result[1]?.gaps).toEqual([]);
  });

  it("n'exige pas d'adresse d'un compte au retrait seul", () => {
    const [account] = newAccountsReadinessOf(
      [sheet({ id: "p", work: { deliveryAddressCount: 0, noDeliveryAddressNeeded: true } })],
      TODAY,
      new Set(["p"]),
    );

    expect(account?.gaps).toEqual([]);
  });
});
