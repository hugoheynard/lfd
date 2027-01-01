import type { InvoicePaymentDeclarationState } from "@lfd/backoffice-contracts";

import { declaredStateOf } from "../declared-state.js";

/** Les gestes, du plus récent au plus ancien. */
const stateOf = (...states: InvoicePaymentDeclarationState[]) =>
  declaredStateOf(states.map((state) => ({ state })));

describe("declaredStateOf", () => {
  it("sans geste, rien ; sinon le dernier fait foi", () => {
    expect(stateOf()).toBeNull();
    expect(stateOf("unpaid")).toBe("unpaid");
    expect(stateOf("paid", "unpaid")).toBe("paid");
  });

  it("un retrait rend la facture à son état calculé", () => {
    expect(stateOf("withdrawn", "unpaid")).toBeNull();
  });

  it("un retrait rend effet à la déclaration « payée » d'avant", () => {
    expect(stateOf("withdrawn", "unpaid", "paid")).toBe("paid");
  });

  it("un impayé déclaré deux fois ne survit pas à son retrait", () => {
    expect(stateOf("withdrawn", "unpaid", "unpaid")).toBeNull();
  });

  it("déclarer et retirer plusieurs fois", () => {
    expect(stateOf("withdrawn", "unpaid", "withdrawn", "unpaid", "paid")).toBe("paid");
    expect(stateOf("unpaid", "withdrawn", "unpaid")).toBe("unpaid");
  });
});
