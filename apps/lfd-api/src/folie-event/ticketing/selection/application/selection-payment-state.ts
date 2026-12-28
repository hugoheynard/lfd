import type { FolieEventSelectionPayment } from "@lfd/folie-event-contracts";

import type { PurchaseState } from "../../purchase/domain/purchase.js";
import type { SelectionState } from "../domain/selection.js";

/**
 * L'argent d'une sélection, lu sur sa commande. Une commande encore `open`
 * n'est « en cours » que tant que la sélection se paie : échue, le balayage a
 * fait annuler l'intention AVANT de rendre les places, donc rien n'est débité.
 */
export function paymentOf(
  selection: SelectionState,
  purchase: PurchaseState | null,
): FolieEventSelectionPayment {
  switch (purchase) {
    case null:
      return "none";
    case "open":
      return selection === "paying" ? "engaged" : "none";
    case "paid":
      return "paid";
    case "paid_unfulfilled":
      return "without_tickets";
    case "refunded":
    case "refunded_by_hand":
      return "refunded";
  }
}
