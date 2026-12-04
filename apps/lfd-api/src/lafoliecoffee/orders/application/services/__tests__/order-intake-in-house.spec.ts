import { DEFAULT_ORDER_OPENING } from "@lfd/contracts";

import { KnownInHousePayers } from "../../../../account/application/commands/__tests__/in-house-doubles.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { SalesTermsOutdatedError } from "../../../domain/errors/sales-terms-outdated.error.js";
import { FixedSalesTerms } from "../../commands/__tests__/fixed-sales-terms.js";
import { intakeAt } from "../../commands/__tests__/intake-doubles.js";
import { ownPayers } from "../../commands/__tests__/payer-doubles.js";

/** Une commande interne accepte les CGV d'office (décidé par Hugo le 2026-12-04). */
const TERMS = new FixedSalesTerms({ salesTermsPro: { revision: 3, fileId: "f3" } });
const BUYER = { userId: "u" };

function intake() {
  return intakeAt(
    DEFAULT_ORDER_OPENING,
    "active",
    [],
    {},
    TERMS,
    new FixedClock(new Date(0)),
    ownPayers(new KnownInHousePayers(["resto"])),
  );
}

describe("OrderIntake — CGV d'un payeur interne", () => {
  it("un restaurant maison passe sans avoir coché les CGV", async () => {
    await expect(intake().admit("resto", BUYER, null, null)).resolves.toBeUndefined();
  });

  it("un restaurant maison qui les coche quand même passe aussi", async () => {
    await expect(
      intake().admit("resto", BUYER, { key: "salesTermsPro", revision: 3 }, null),
    ).resolves.toBeUndefined();
  });

  it("une autre société sans CGV cochées reste refusée", async () => {
    await expect(intake().admit("autre", BUYER, null, null)).rejects.toBeInstanceOf(
      SalesTermsOutdatedError,
    );
  });
});
