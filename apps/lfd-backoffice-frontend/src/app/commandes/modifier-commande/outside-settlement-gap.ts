import { formatCents } from '@lfd/b2b-ui/order';
import type { SettlementRegime } from '@lfd/contracts';

/** Où l'écart d'une commande prépayée hors de chez nous se règle. */
const WHERE_PREPAID: Partial<Readonly<Record<SettlementRegime, string>>> = {
  shop_till_prepaid: 'à la caisse de la boutique',
  third_party_app: 'dans l’application ou sur la facture externe',
};

/**
 * **L'écart d'une révision prépayée hors système**
 * (`commande-particulier-reglee-en-boutique.md`, § 8.7 et § 8.8) : la commande a
 * déjà été réglée ailleurs — à la caisse de la boutique, ou par une
 * application tierce —, et rien de l'écart ne s'enregistre chez nous.
 * L'écran le dit à l'équipe avant de valider, en plus ou en moins.
 *
 * `null` sans écart, et pour tout autre régime : `shop_till` s'encaisse au
 * retrait sur le nouveau total, les autres se règlent chez nous.
 */
export function outsideSettlementGapOf(
  settlement: SettlementRegime,
  differenceCents: number,
): string | null {
  const where = WHERE_PREPAID[settlement];
  if (where === undefined || differenceCents === 0) {
    return null;
  }
  const amount = formatCents(Math.abs(differenceCents));
  const direction =
    differenceCents > 0 ? `le client paie ${amount} de plus` : `${amount} à rendre au client`;
  return `Écart de ${amount} à régler ${where} : ${direction}. Rien n’est enregistré chez nous.`;
}
