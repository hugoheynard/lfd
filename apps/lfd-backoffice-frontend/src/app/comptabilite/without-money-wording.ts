import type { WithoutMoneyRegime } from '@lfd/contracts';

import { NOT_YET } from './adjustment-proposal-wording';

/** Les trois gestes d'un bon remis qui admettent une commande offerte ou interne. */
export type WithoutMoneyGesture = 'delivered_correction' | 'delivered_supplement' | 'substitution';

/**
 * **Ce que dit un geste sur une commande sans argent** (plan
 * `plan-commandes-a-zero-et-offertes.md`, § 2.2 et § 2.3) : une commande
 * offerte ou interne se corrige, mais rien n'y est facturé ni encaissé. La
 * mise en garde ordinaire parle de la facture ; elle tromperait ici.
 */
export const WITHOUT_MONEY_GUARDS: Readonly<Record<WithoutMoneyGesture, string>> = {
  delivered_correction:
    'Le bon remis prendra une nouvelle version, toujours à 0 € : rien n’est facturé ni ' +
    `encaissé. Rien n’est corrigé tout de suite : ${NOT_YET}`,
  delivered_supplement:
    'Une commande de complément naîtra remise le jour de la commande d’origine, sans argent ' +
    `comme elle : rien n’est facturé ni encaissé. Rien n’est écrit tout de suite : ${NOT_YET}`,
  substitution:
    'Le bon remis perdra l’article remplacé (une nouvelle version), et le remplaçant entrera ' +
    'par un complément sans argent, comme la commande : rien n’est facturé ni encaissé. Rien ' +
    `n’est écrit tout de suite : ${NOT_YET}`,
};

/** Ce que le récapitulatif dit d'abord : pourquoi les totaux disent zéro, et ce qui reste à faire. */
export const WITHOUT_MONEY_SENTENCES: Readonly<Record<WithoutMoneyRegime, string>> = {
  offered:
    'Commande offerte : rien n’est facturé ni encaissé, le bon reste à 0 €. Ce qui change, ' +
    'c’est la valeur offerte.',
  in_house:
    'Commande interne : rien n’est facturé ni encaissé ici, le bon reste à 0 €. Une fois le ' +
    'geste validé, le récapitulatif du restaurant sera à réémettre.',
};

/** Le nom de la valeur : une interne n'est offerte par personne. */
export const WITHOUT_MONEY_VALUE_LABELS: Readonly<Record<WithoutMoneyRegime, string>> = {
  offered: 'Valeur offerte',
  in_house: 'Valeur',
};
