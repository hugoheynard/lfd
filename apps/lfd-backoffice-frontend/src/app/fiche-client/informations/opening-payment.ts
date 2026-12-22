import { COLLECTION_MEANS, type CollectionMeansName } from '@lfd/contracts';
import type { FoldSelectItem } from 'fold-ng';

import { COLLECTION_MEANS_LABELS } from '../collection-means-choice/collection-means-labels';

/**
 * Comment un client paiera, dit à l'ouverture de son compte (demandé par Hugo le
 * 2026-12-22) : à la commande, ou au compte par un de ses moyens. Le choisir ici
 * évite un compte dont personne n'a dit comment il règle.
 */
export type OpeningPayment = 'per_order' | CollectionMeansName;

export const OPENING_PAYMENT_OPTIONS: readonly FoldSelectItem<OpeningPayment>[] = [
  { value: 'per_order', label: 'À la commande, par carte' },
  ...COLLECTION_MEANS.map((means) => ({
    value: means,
    label: `Au compte — ${COLLECTION_MEANS_LABELS[means]}`,
  })),
];
