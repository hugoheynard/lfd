/** Des pièces à une adresse. */
export interface BinHolding {
  readonly binId: string;
  readonly binCode: string;
  readonly quantity: number;
}

/**
 * Prend `quantity` pièces dans l'ordre des adresses reçues, chacune jusqu'à
 * la vider. Rend moins que demandé si les adresses ne suffisent pas : une
 * proposition ne promet rien, le geste tranchera.
 */
export function takeFromBins(bins: readonly BinHolding[], quantity: number): readonly BinHolding[] {
  const taken: BinHolding[] = [];
  let left = quantity;
  for (const bin of bins) {
    const pieces = Math.min(bin.quantity, left);
    if (pieces > 0) {
      taken.push({ ...bin, quantity: pieces });
      left -= pieces;
    }
  }
  return taken;
}
