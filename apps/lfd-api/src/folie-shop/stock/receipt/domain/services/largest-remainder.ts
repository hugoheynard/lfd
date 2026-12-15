/**
 * **Répartit un montant au plus fort reste** (`plan-stock.md`, § 4.5) : chaque
 * part est l'entier inférieur de sa proportion, et les unités qui manquent
 * vont aux plus forts restes, à égalité au premier de la liste. La somme des
 * parts redonne exactement `total`.
 *
 * @param total positif ou nul.
 * @param weights positifs ou nuls. Tous nuls : rien ne se répartit, et
 *        l'appelant doit choisir un autre poids.
 */
export function splitByLargestRemainder(
  total: bigint,
  weights: readonly bigint[],
): readonly bigint[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0n);
  if (sum === 0n) {
    return weights.map(() => 0n);
  }
  const shares = weights.map((weight) => (total * weight) / sum);
  const left = Number(total - shares.reduce((acc, share) => acc + share, 0n));
  const favoured = new Set(
    weights
      .map((weight, index) => ({ index, remainder: (total * weight) % sum }))
      .sort((a, b) =>
        a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
      )
      .slice(0, left)
      .map(({ index }) => index),
  );
  return shares.map((share, index) => (favoured.has(index) ? share + 1n : share));
}
