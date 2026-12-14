import type {
  AdjustmentProposalGesture,
  AdjustmentProposalView,
  WithoutMoneyRegime,
} from '@lfd/contracts';

import { NOT_YET, PROPOSAL_GESTURE_WORDS } from './adjustment-proposal-wording';

/** Les trois gestes d'un bon remis qui admettent une commande offerte ou interne. */
export type WithoutMoneyGesture = 'delivered_correction' | 'delivered_supplement' | 'substitution';

/**
 * **Ce que dit un geste sur une commande sans argent** (voir
 * `commandes-a-zero-et-offertes.md`, § 5) : une commande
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

/** Ce qu'une carte de proposition dit à la place de l'avant et de l'après à 0 €. */
export const WITHOUT_MONEY_PROPOSAL_LINES: Readonly<Record<WithoutMoneyRegime, string>> = {
  offered: 'Sans argent — commande offerte : rien n’est facturé ni encaissé.',
  in_house: 'Sans argent — commande interne : rien n’est facturé ni encaissé ici.',
};

/**
 * Ce que la validation fera d'une commande sans argent, dit avant de valider :
 * la phrase ordinaire parle de la facture, qui ne suivra pas.
 */
export const WITHOUT_MONEY_CONFIRMS: Readonly<
  Record<WithoutMoneyGesture, (orderReference: string) => string>
> = {
  delivered_correction: (ref) =>
    `Le bon remis de la commande ${ref} prendra une nouvelle version, toujours à 0 € : ` +
    'sans argent, rien n’est facturé ni encaissé.',
  delivered_supplement: (ref) =>
    `Un complément de la commande ${ref} naîtra remis, sans argent comme elle : rien n’est ` +
    'facturé ni encaissé.',
  substitution: (ref) =>
    `Le bon remis de la commande ${ref} perdra l’article remplacé, et le remplaçant entrera par ` +
    'un complément sans argent : rien n’est facturé ni encaissé.',
};

/** Le geste d'une proposition, s'il admet une commande sans argent. */
export function withoutMoneyGestureOf(
  gesture: AdjustmentProposalGesture,
): WithoutMoneyGesture | null {
  switch (gesture) {
    case 'delivered_correction':
      return 'delivered_correction';
    case 'supplement':
      return 'delivered_supplement';
    case 'substitution':
      return 'substitution';
    case 'observed_cancellation':
      return null;
    // La revue du bon remis : sa carte dit ses totaux, sans phrase sans argent propre.
    case 'delivered_review':
      return null;
  }
}

/** La phrase de confirmation d'une validation : sans argent pour une offerte ou une interne. */
export function proposalConfirmMessage(proposal: AdjustmentProposalView): string {
  const gesture = withoutMoneyGestureOf(proposal.act.gesture);
  return proposal.withoutMoney === undefined || gesture === null
    ? PROPOSAL_GESTURE_WORDS[proposal.act.gesture].confirmMessage(proposal.orderReference)
    : WITHOUT_MONEY_CONFIRMS[gesture](proposal.orderReference);
}

/** La ligne « sans argent » d'une carte, ou `null` pour une commande qui paie. */
export function proposalWithoutMoneyLine(proposal: AdjustmentProposalView): string | null {
  return proposal.withoutMoney === undefined || withoutMoneyGestureOf(proposal.act.gesture) === null
    ? null
    : WITHOUT_MONEY_PROPOSAL_LINES[proposal.withoutMoney];
}
