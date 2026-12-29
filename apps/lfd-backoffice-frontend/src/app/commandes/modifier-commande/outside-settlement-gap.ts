import { formatCents } from '@lfd/b2b-ui/order';
import type { SettlementRegime } from '@lfd/contracts';

/** Où l'écart d'une commande prépayée hors de chez nous se règle ; `null` : il se règle chez nous. */
function wherePrepaidOf(settlement: SettlementRegime): string | null {
  switch (settlement) {
    case 'shop_till_prepaid':
      return 'à la caisse de la boutique';
    case 'third_party_app':
      return 'dans l’application ou sur la facture externe';
    default:
      return null;
  }
}

/**
 * **L'écart d'une révision prépayée hors système**
 * (`commande-particulier-reglee-en-boutique.md`, § 8.7 et § 8.8) : la commande a
 * déjà été réglée ailleurs — à la caisse de la boutique, ou par une
 * application tierce —, et rien de l'écart ne s'enregistre chez nous.
 * L'écran le dit à l'équipe avant de valider, en plus ou en moins.
 *
 * Facturée hors de l'application, l'écart va sur la facture de l'organisateur ;
 * rien n'y est dit d'un paiement.
 *
 * `null` sans écart, et pour tout autre régime : `shop_till` s'encaisse au
 * retrait sur le nouveau total, les autres se règlent chez nous.
 */
export function outsideSettlementGapOf(
  settlement: SettlementRegime,
  differenceCents: number,
): string | null {
  if (differenceCents === 0) {
    return null;
  }
  const amount = formatCents(Math.abs(differenceCents));
  if (settlement === 'billed_outside') {
    const sign = differenceCents > 0 ? 'en plus' : 'en moins';
    return `Commande facturée hors de l’application : l’écart de ${amount} ${sign} est à reporter sur la facture de l’organisateur. Rien n’est enregistré chez nous.`;
  }
  const where = wherePrepaidOf(settlement);
  if (where === null) {
    return null;
  }
  const direction =
    differenceCents > 0 ? `le client paie ${amount} de plus` : `${amount} à rendre au client`;
  return `Écart de ${amount} à régler ${where} : ${direction}. Rien n’est enregistré chez nous.`;
}
