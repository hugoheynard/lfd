import type { ManualInvoiceCollectionView } from '@lfd/backoffice-contracts';

import { day } from '../../comptabilite/invoice-dossier-format';

/**
 * Où en est le prélèvement d'une facture libre, en une phrase.
 *
 * @param today le jour de Paris : un lot se dépose avant le jour du débit.
 */
export function collectionLabel(collection: ManualInvoiceCollectionView, today: string): string {
  const on = collection.day === null ? '' : ` du ${day(collection.day)}`;
  switch (collection.state) {
    case 'due':
      return collection.day === null
        ? 'En attente du prochain prélèvement'
        : `En attente du prélèvement${on}`;
    case 'batched':
      return `Dans le prélèvement${on}`;
    case 'collected':
      return collection.day !== null && collection.day > today
        ? `Envoyée à la banque pour le prélèvement${on}`
        : `Prélevée${collection.day === null ? '' : ` le ${day(collection.day)}`}`;
    case 'excluded':
      return 'Écartée du prélèvement : voir la procédure de prélèvement';
    case 'returned':
      return 'Revenue impayée de la banque : à traiter dans la procédure de prélèvement';
    case 'settled_otherwise':
      return 'Réglée autrement';
    case 'settled_by_transfer':
      return 'Réglée par virement';
    case 'written_off':
      return 'Passée en perte';
    case 'nothing_due':
      return collection.debited
        ? 'Prélevée, puis annulée par un avoir : à rembourser au client'
        : 'Annulée par un avoir : plus rien à prélever';
  }
}
