import type { DeliveredSupplementLineView } from '@lfd/contracts';

/** Les pièces d'un remplaçant : celles que le client paie, celles qu'il reçoit offertes. */
export interface ReplacementShare {
  readonly paid: number;
  readonly offered: number;
}

/**
 * **La part offerte de chaque remplaçant**, par référence, lue sur les lignes du complément :
 * ce qui remplace un article offert est offert
 * (`documentation/promotions/plan-une-seule-bouteille.md`). Un remplaçant sans pièce offerte
 * n'y est pas : il n'a rien à dire.
 */
export function replacementSharesOf(
  lines: readonly Pick<DeliveredSupplementLineView, 'sku' | 'quantity' | 'gift'>[],
): ReadonlyMap<string, ReplacementShare> {
  const shares = new Map<string, ReplacementShare>();
  for (const gift of lines.filter((line) => line.gift === true)) {
    const paid = lines
      .filter((line) => line.sku === gift.sku && line.gift !== true)
      .reduce((sum, line) => sum + line.quantity, 0);
    shares.set(gift.sku, { paid, offered: gift.quantity });
  }
  return shares;
}

/** « 1 payé, 2 offerts » ; « 2 offerts » quand rien ne se paie. */
export function shareLabelOf({ paid, offered }: ReplacementShare): string {
  const given = `${String(offered)} offert${offered > 1 ? 's' : ''}`;
  return paid === 0 ? given : `${String(paid)} payé${paid > 1 ? 's' : ''}, ${given}`;
}
