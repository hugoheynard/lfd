import { UnknownFiscalValueError } from "../fiscal-export-errors.js";
import { ticketStateLabel } from "../fiscal-export-labels.js";

describe("Les mots de l'export fiscal", () => {
  /** Régression : un billet revendu refusait l'export de toute la société. */
  it("un billet revendu a son mot", () => {
    expect(ticketStateLabel("cancelled", "resold", "ABCD2345")).toBe("Revendu à un autre client");
  });

  it("un motif inconnu refuse l'export, en nommant le billet", () => {
    expect(() => ticketStateLabel("cancelled", "perdu", "ABCD2345")).toThrow(
      UnknownFiscalValueError,
    );
  });
});
