import type { AdoptionCounts, AdoptionHorizon, AdoptionShare } from '@lfd/backoffice-contracts';
import type { FoldTableColumn } from 'fold-ng';

import { percentOf } from '../chiffre-d-affaires/revenue-format';

const HORIZON_LABELS: Readonly<Record<AdoptionHorizon, string>> = {
  in_advance: 'Pour le lendemain ou après',
  same_day: 'Pour le jour même',
  immediate_pickup: 'Retrait immédiat',
};

/** Une ligne du tableau, déjà mise en mots. */
export interface AdoptionRow {
  readonly key: AdoptionHorizon;
  readonly label: string;
  readonly orders: string;
  readonly team: string;
  readonly client: string;
  readonly automatic: string;
  readonly rate: string;
  readonly previousRate: string;
}

export const ADOPTION_COLUMNS: readonly FoldTableColumn<AdoptionRow>[] = [
  { key: 'label', label: 'Commande', value: (row) => row.label },
  { key: 'orders', label: 'Commandes', align: 'right', value: (row) => row.orders },
  { key: 'team', label: 'Par l’équipe', align: 'right', value: (row) => row.team },
  { key: 'client', label: 'Par le client', align: 'right', value: (row) => row.client },
  { key: 'automatic', label: 'Automatiques', align: 'right', value: (row) => row.automatic },
  { key: 'rate', label: 'Taux équipe', align: 'right', value: (row) => row.rate },
  {
    key: 'previousRate',
    label: 'Période d’avant',
    align: 'right',
    value: (row) => row.previousRate,
  },
];

/** La part prise par l'équipe ; un tiret sans commande. */
export function teamRateOf(counts: AdoptionCounts): string {
  return percentOf(counts.teamOrders, counts.orders);
}

export function adoptionRowsOf(shares: readonly AdoptionShare[]): readonly AdoptionRow[] {
  return shares.map(({ key, current, previous }) => ({
    key,
    label: HORIZON_LABELS[key],
    orders: current.orders.toLocaleString('fr-FR'),
    team: current.teamOrders.toLocaleString('fr-FR'),
    client: current.clientOrders.toLocaleString('fr-FR'),
    automatic: current.automaticOrders.toLocaleString('fr-FR'),
    rate: teamRateOf(current),
    previousRate: teamRateOf(previous),
  }));
}

/** Le chiffre de tête et ce qui l'explique. */
export interface AdoptionHeadline {
  readonly key: AdoptionHorizon;
  readonly label: string;
  readonly value: string;
  readonly hint: string;
}

/**
 * Les deux chiffres séparés. Le retrait immédiat s'affiche en **nombre** : seule
 * l'équipe peut le saisir, son taux est de 100 % par construction et ne dirait
 * rien de l'adoption.
 */
export function adoptionHeadlinesOf(shares: readonly AdoptionShare[]): readonly AdoptionHeadline[] {
  return shares.flatMap(({ key, current, previous }): readonly AdoptionHeadline[] => {
    if (key === 'in_advance') {
      return [
        {
          key,
          label: 'Prises par l’équipe, pour le lendemain ou après',
          value: teamRateOf(current),
          hint:
            `${current.teamOrders.toLocaleString('fr-FR')} sur ` +
            `${current.orders.toLocaleString('fr-FR')} commandes. ` +
            (previous.orders === 0
              ? 'Rien à comparer sur la période d’avant'
              : `${teamRateOf(previous)} sur la période d’avant`),
        },
      ];
    }
    return key === 'immediate_pickup'
      ? [
          {
            key,
            label: 'Retraits immédiats au comptoir',
            value: current.orders.toLocaleString('fr-FR'),
            hint: `Toujours saisis par l’équipe. ${previous.orders.toLocaleString('fr-FR')} sur la période d’avant`,
          },
        ]
      : [];
  });
}
