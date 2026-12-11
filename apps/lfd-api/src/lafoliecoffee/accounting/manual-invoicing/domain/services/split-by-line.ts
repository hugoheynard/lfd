/**
 * **Répartit des centimes entre des lignes, au prorata de leur poids**
 * (`plan-facture-libre.md`, § 2.9, étape 2). `splitCents` de `@lfd/money`
 * est indexé par taux : deux lignes au même taux s'y confondraient. Ici,
 * l'index est la position de la ligne.
 *
 * Les planchers d'abord, puis un centime par plus fort reste — à égalité, la
 * ligne la plus haute. Σ des parts = `amountCents`, exactement. Un poids nul
 * ne reçoit rien ; sans poids du tout, rien ne se répartit (l'appelant
 * refuse avant).
 */
export function splitByLine(amountCents: number, weights: readonly number[]): readonly number[] {
  const sum = weights.reduce((total, weight) => total + BigInt(Math.max(0, weight)), 0n);
  if (sum === 0n) {
    return weights.map(() => 0);
  }
  const amount = BigInt(amountCents);
  const parts = weights.map((weight) => (amount * BigInt(Math.max(0, weight))) / sum);
  const remainders = weights
    .map((weight, index) => ({ index, remainder: (amount * BigInt(Math.max(0, weight))) % sum }))
    .filter((_entry, index) => (weights[index] ?? 0) > 0)
    .sort((left, right) =>
      left.remainder === right.remainder
        ? left.index - right.index
        : left.remainder > right.remainder
          ? -1
          : 1,
    );
  let left = amount - parts.reduce((total, part) => total + part, 0n);
  for (let rank = 0; left > 0n; rank += 1, left -= 1n) {
    const target = remainders[rank % remainders.length]?.index ?? 0;
    parts[target] = (parts[target] ?? 0n) + 1n;
  }
  return parts.map(Number);
}
