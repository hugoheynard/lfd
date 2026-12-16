import type { StockMovementReason } from "../../../ledger/domain/movement-reasons.js";

/** Ce qu'un mouvement fait à la valeur du stock. */
export type MovementNature = "entry" | "exit" | "loss" | "revaluation" | "move";

/**
 * **La nature de chaque raison** (`plan-stock.md`, § 5.3, § 9.3), selon que
 * les pièces entrent ou sortent : un inventaire en plus est une entrée, en
 * moins une perte. Une raison neuve ne compile pas tant qu'elle n'est pas
 * rangée ici.
 */
const NATURES: Readonly<
  Record<
    StockMovementReason,
    { readonly entering: MovementNature; readonly leaving: MovementNature }
  >
> = {
  receipt: always("entry"),
  receipt_damaged: always("entry"),
  customer_return: always("entry"),
  return_damaged: always("entry"),
  count_adjust: { entering: "entry", leaving: "loss" },
  kit_assembly: { entering: "entry", leaving: "exit" },
  sale: always("exit"),
  shop_sales: always("exit"),
  supplier_return: always("exit"),
  write_off: always("loss"),
  revaluation: always("revaluation"),
  bin_move: always("move"),
  allocate: always("move"),
  transfer_out: always("move"),
  transfer_in: always("move"),
};

export function natureOf(sum: {
  readonly reason: StockMovementReason;
  readonly entering: boolean;
}): MovementNature {
  const nature = NATURES[sum.reason];
  return sum.entering ? nature.entering : nature.leaving;
}

function always(nature: MovementNature) {
  return { entering: nature, leaving: nature };
}
