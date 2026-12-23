import type { RecordHandoverBatchResult } from '@lfd/contracts';
import type { UnconfirmedDeliveryView } from '@lfd/backoffice-contracts';

import type { ReceptionBuyers } from '../../comptabilite/handover-adjustment-wording';

/**
 * Les mots et le découpage de **« Enregistrer » en lot**, dans Commandes ›
 * « À constater » (doc `le-pointage-et-les-rattrapages.md`) : le libellé qui
 * suit la sélection, la phrase du jour quand les commandes n'ont pas le même
 * jour prévu, les tranches envoyées une à une, et le résumé du retour.
 */

type FulfillmentMethod = UnconfirmedDeliveryView['fulfillmentMethod'];

/**
 * « Enregistrer le retrait », « Enregistrer la livraison », ou les deux quand
 * la sélection mêle des retraits et des livraisons sans tournée.
 */
export function batchGestureLabel(methods: readonly FulfillmentMethod[]): string {
  const pickup = methods.includes('pickup');
  const delivery = methods.includes('delivery');
  if (pickup && delivery) {
    return 'Enregistrer le retrait et la livraison';
  }
  return delivery ? 'Enregistrer la livraison' : 'Enregistrer le retrait';
}

/**
 * La phrase d'un lot dont les commandes n'ont pas toutes le même jour prévu :
 * aucun instant commun ne s'offre, chacune est reçue à son propre jour.
 */
export function eachOnPlannedDaySentence(buyers: ReceptionBuyers): string {
  return (
    'Chacune à son jour prévu, heure non connue : chaque commande sera reçue le jour pour lequel ' +
    `elle était prévue${PLANNED_DAY_EFFECTS[buyers]} Ce jour ne pourra plus changer.`
  );
}

const PLANNED_DAY_EFFECTS: Readonly<Record<ReceptionBuyers, string>> = {
  pro:
    ', et entrera dans la facture du client qui couvre ce jour, ou dans la suivante si celle-ci ' +
    'est déjà émise.',
  public: '. Commandes de particuliers : chaque vente portera ce jour.',
  mixed:
    '. Celle d’un pro entrera dans la facture qui couvre ce jour, ou dans la suivante si ' +
    'celle-ci est déjà émise ; pour un particulier, la vente portera ce jour.',
};

/** Ce que l'écran dit quand une tranche n'a pas répondu : la table relue fait foi. */
export const BATCH_INTERRUPTED_MESSAGE =
  "L'enregistrement s'est interrompu : les commandes encore dans la table n'ont pas été " +
  'enregistrées.';

/** Découpe une sélection en tranches de `size`, dans l'ordre. */
export function chunksOf<T>(items: readonly T[], size: number): readonly (readonly T[])[] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

/**
 * « 11 commandes enregistrées. 1 refusée : voir sous la ligne. » — le
 * bandeau qui suit un lot. Une commande « en cours » (un autre clic
 * l'enregistre) le dit aussi : la table relue la montrera, ou plus.
 */
export function batchSummary(results: readonly RecordHandoverBatchResult[]): string {
  const count = (outcome: RecordHandoverBatchResult['outcome']): number =>
    results.filter((result) => result.outcome === outcome).length;
  const recorded = count('recorded');
  const refused = count('refused');
  const inFlight = count('in_flight');
  const parts = [
    recorded === 0
      ? 'Aucune commande enregistrée.'
      : `${recorded} ${plural(recorded, 'commande enregistrée', 'commandes enregistrées')}.`,
  ];
  if (refused > 0) {
    parts.push(`${refused} ${plural(refused, 'refusée', 'refusées')} : voir sous la ligne.`);
  }
  if (inFlight > 0) {
    parts.push(`${inFlight} déjà en cours d’enregistrement par un autre geste.`);
  }
  return parts.join(' ');
}

function plural(count: number, one: string, many: string): string {
  return count > 1 ? many : one;
}
