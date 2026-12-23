/**
 * **Le partage d'un remboursement entre les taux** — la seule arithmétique du
 * dépôt pour un montant rendu sans produit nommé : l'avoir d'une facture carte
 * et le mouvement d'une vente à un particulier l'appellent tous les deux, et
 * ne peuvent donc pas diverger d'un centime.
 *
 * Pur, en entiers : ce qui reste sur chaque taux et le montant sont donnés.
 */

/** Ce qu'un taux porte, ou ce qu'il rend : base et TVA, en centimes. */
export interface RefundRatePart {
  readonly rate: number;
  readonly baseCents: number;
  readonly vatCents: number;
}

const PERCENT = 100;

/**
 * Ventile `refundCents` (TTC) sur ce qui reste, taux par taux.
 *
 * - **Solde** (`refundCents` = le reste) : chaque taux rend exactement sa base
 *   et sa TVA restantes.
 * - **Sinon** : le TTC se partage au prorata du TTC restant de chaque taux
 *   (plus forts restes, ex aequo au premier taux), puis la part de chaque
 *   taux se coupe en base et TVA au taux (`part ÷ (1 + taux)`), ramenée dans
 *   ce que le taux porte encore : aucune part ne dépasse son reste.
 *
 * Le prorata porte sur le RESTE, pas sur le montant d'origine : tant que les
 * remboursements précédents sont eux-mêmes au prorata, c'est la même
 * proportion à l'arrondi près — et c'est ce qui garantit qu'aucun taux ne
 * passe sous zéro.
 *
 * @returns les taux qui rendent quelque chose ; `null` quand le montant n'est
 *   pas un entier positif ou dépasse ce qui reste — l'appelant le signale.
 */
export function prorateRefund(
  remaining: readonly RefundRatePart[],
  refundCents: number,
): readonly RefundRatePart[] | null {
  const left = remaining.filter((part) => ttcOf(part) > 0);
  const totalLeft = sum(left.map(ttcOf));
  if (!Number.isSafeInteger(refundCents) || refundCents <= 0 || refundCents > totalLeft) {
    return null;
  }
  const parts = refundCents === totalLeft ? left : prorate(left, totalLeft, refundCents);
  return parts
    .filter((part) => ttcOf(part) > 0)
    .map(({ rate, baseCents, vatCents }) => ({ rate, baseCents, vatCents }));
}

function prorate(
  left: readonly RefundRatePart[],
  totalLeft: number,
  refundCents: number,
): readonly RefundRatePart[] {
  const shares = largestRemainder(left.map(ttcOf), totalLeft, refundCents);
  return left.map((part, index) => {
    const share = shares[index] ?? 0;
    // La base qui rend la TVA du taux (BR-S-09 : TVA = base × taux, au
    // centime près), ramenée dans ce que le taux porte encore.
    const exact = Math.round((share * PERCENT) / (PERCENT + part.rate));
    const baseCents = Math.min(part.baseCents, Math.max(share - part.vatCents, exact));
    return { rate: part.rate, baseCents, vatCents: share - baseCents };
  });
}

/**
 * Partage `amount` au prorata de `weights` (Σ = `total`) en entiers : la
 * partie entière d'abord, puis un centime aux plus forts restes.
 */
function largestRemainder(
  weights: readonly number[],
  total: number,
  amount: number,
): readonly number[] {
  const floors = weights.map((weight) => Math.floor((amount * weight) / total));
  const remainders = weights.map((weight, index) => ({
    index,
    rest: amount * weight - (floors[index] ?? 0) * total,
  }));
  let missing = amount - sum(floors);
  const shares = [...floors];
  for (const { index } of [...remainders].sort((a, b) => b.rest - a.rest || a.index - b.index)) {
    if (missing === 0) {
      break;
    }
    shares[index] = (shares[index] ?? 0) + 1;
    missing -= 1;
  }
  return shares;
}

function ttcOf(part: RefundRatePart): number {
  return part.baseCents + part.vatCents;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
