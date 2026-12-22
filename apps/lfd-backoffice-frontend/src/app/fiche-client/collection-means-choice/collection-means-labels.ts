import type { CollectionMeansName } from '@lfd/contracts';

/** Les moyens d'un paiement au compte, dans les mots de l'écran. */
export const COLLECTION_MEANS_LABELS: Readonly<Record<CollectionMeansName, string>> = {
  sepa_debit: 'Prélèvement SEPA',
  bank_transfer: 'Virement bancaire',
  card_link: 'Carte bancaire, par lien',
};
