import type { SeatingPartyRequestView } from "@lfd/backoffice-contracts";

import { requestLabel } from "../party-requests";

function label(guestCount: number, targetTableNumbers: readonly number[]): string {
  const request: SeatingPartyRequestView = {
    id: "r",
    bookingRef: "A",
    bookingName: "Martin",
    guestCount,
    targetBookingRef: "B",
    targetBookingName: "Dupont",
    targetTableNumbers,
    requestedAt: "2026-01-10T18:42:00.000Z",
  };
  return requestLabel(request);
}

describe("requestLabel", () => {
  it("dit la table visée, ou les tables", () => {
    expect(label(2, [4])).toBe("2 personnes veulent rejoindre la table 4");
    expect(label(1, [4])).toBe("1 personne veut rejoindre la table 4");
    expect(label(2, [4, 5])).toBe("2 personnes veulent rejoindre les tables 4 et 5");
  });

  it("dit la réservation quand elle attend encore sa place", () => {
    expect(label(2, [])).toBe("2 personnes veulent rejoindre la réservation Dupont");
  });
});
