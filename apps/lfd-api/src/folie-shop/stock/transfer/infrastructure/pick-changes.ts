import type { TransferSnapshot } from "../domain/entities/transfer-state.js";

type Picked = Pick<TransferSnapshot, "status" | "picks">;

/**
 * Les étagères où un carton a pris ou rendu des pièces entre deux états d'un
 * transfert. Un carton ne retire rien d'une étagère tant que le transfert
 * n'est pas préparé (`ShelfReader`) : le préparer, le remettre en brouillon ou
 * l'annuler change donc l'étagère sans qu'une seule pièce notée ne change.
 */
export function changedPicks(
  before: Picked,
  after: Picked,
): readonly { readonly binId: string; readonly sku: string }[] {
  const was = outOfShelves(before);
  const is = outOfShelves(after);
  return [...new Map([...was, ...is])]
    .filter(([key]) => was.get(key)?.quantity !== is.get(key)?.quantity)
    .map(([, { binId, sku }]) => ({ binId, sku }));
}

function outOfShelves({ status, picks }: Picked): ReadonlyMap<string, Picked["picks"][number]> {
  const taken = status === "prepared" ? picks : [];
  return new Map(taken.map((pick) => [`${pick.binId}\u0000${pick.sku}`, pick]));
}
