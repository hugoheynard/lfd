import { paymentOf } from "../selection-payment-state.js";

describe("paymentOf — l'argent, que l'état de la sélection ne dit pas", () => {
  it.each([
    ["open", null, "none"],
    ["paying", "open", "engaged"],
    ["paid", "paid", "paid"],
    // Échue sans avoir payé : l'intention est annulée avant de rendre les places.
    ["expired", "open", "none"],
    // Payée trop tard, places reprises : la sélection reste échue, les billets existent.
    ["expired", "paid", "paid"],
    ["expired", "paid_unfulfilled", "without_tickets"],
    ["expired", "refunded", "refunded"],
    ["expired", "refunded_by_hand", "refunded"],
  ] as const)("sélection %s, commande %s : %s", (selection, purchase, payment) => {
    expect(paymentOf(selection, purchase)).toBe(payment);
  });
});
