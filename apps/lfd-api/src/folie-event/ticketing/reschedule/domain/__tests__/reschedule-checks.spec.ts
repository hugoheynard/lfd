import { assertReissuable } from "../reschedule-checks.js";
import {
  NewCapacityBelowTicketsError,
  PaymentsInFlightError,
  TicketsAlreadyEnteredError,
} from "../reschedule-errors.js";

const CLEAR = { liveHolds: 0, validTickets: 120, usedTickets: 0 };

describe("assertReissuable — la billetterie juge le report (plan-e5, § 6.3 et § 12.5)", () => {
  it("passe quand rien n'est en cours, rien n'est entré, et la jauge tient", () => {
    expect(() => assertReissuable(CLEAR, 120)).not.toThrow();
  });

  it("refuse tant qu'un paiement peut encore devenir des billets", () => {
    expect(() => assertReissuable({ ...CLEAR, liveHolds: 1 }, 500)).toThrow(PaymentsInFlightError);
    expect(() => assertReissuable({ ...CLEAR, liveHolds: 1 }, 500)).toThrow(/30 minutes/);
  });

  it("refuse une séance dont un billet est entré", () => {
    expect(() => assertReissuable({ ...CLEAR, usedTickets: 2 }, 500)).toThrow(
      TicketsAlreadyEnteredError,
    );
  });

  it("refuse une jauge sous les places prises, et le dit en chiffres", () => {
    expect(() => assertReissuable(CLEAR, 119)).toThrow(NewCapacityBelowTicketsError);
    expect(() => assertReissuable(CLEAR, 119)).toThrow(
      "La nouvelle salle a 119 places pour 120 billets vendus : agrandissez la jauge ou remboursez d'abord.",
    );
  });
});
