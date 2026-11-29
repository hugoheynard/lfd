import type { ClientOrderingFactsView } from '@lfd/contracts';

import { frenchDay } from './order-opening-page/opening-rule';

/** Une ligne de l'encadré : ce qu'elle dit, et une clé stable pour l'écran et les tests. */
export interface ClientFact {
  readonly key: string;
  readonly label: string;
  readonly text: string;
}

/** Ce que l'encadré ne lit pas encore : dit, plutôt que tu (§ 3.7 du plan). */
export const NOT_YET_READ =
  'Les adresses desservies, le minimum d’achat et les limites de produit ne sont pas encore lus ici.';

/**
 * **Ce qui vaut pour ce client** — l'encadré de « Voir pour un client »
 * (`documentation/commandes/passation/plan-qui-commande-et-comment.md`,
 * § 3.7), en mots. Le serveur a déjà tout décidé (`ClientOrderingFactsView`) :
 * ces lignes ne font que le dire. Pur, sans Angular.
 */
export function clientFacts(view: ClientOrderingFactsView): readonly ClientFact[] {
  return [
    { key: 'audience', label: 'Sa clientèle', text: audienceText(view) },
    { key: 'opening', label: 'L’ouverture pour lui', text: openingText(view) },
    ...settlementFact(view),
    ...(view.client.publicPayer
      ? [
          {
            key: 'public-payer',
            label: 'Organisme public',
            text: 'Pas de panier récurrent.',
          },
        ]
      : []),
    ...(view.inHouse
      ? [
          {
            key: 'in-house',
            label: 'Un de nos restaurants',
            text: 'Chaque commande naît offerte.',
          },
        ]
      : []),
    ...siteMenuFact(view),
  ];
}

function audienceText(view: ClientOrderingFactsView): string {
  if (view.client.kind === 'particular') {
    return 'Particulier.';
  }
  if (view.client.audience === 'b2b') {
    return 'Pro.';
  }
  const why =
    view.companyStatus === 'counter_opened'
      ? 'une société ouverte au comptoir'
      : view.companyStatus === 'terminated'
        ? 'une société close'
        : 'cette société';
  return `Particulier : ${why} est servie en particulier.`;
}

function openingText(view: ClientOrderingFactsView): string {
  const { client } = view;
  const base = !client.canOrder
    ? 'La boutique ne lui est pas ouverte (①) : il ne commande pas en ligne.'
    : client.ordersOpen
      ? 'La boutique est ouverte à sa clientèle (①).'
      : 'La boutique est fermée à sa clientèle, mais une exemption le couvre (③).';
  return client.firstServiceDay === null
    ? base
    : `${base} Pas de retrait ni de livraison avant le ${frenchDay(client.firstServiceDay)} (②).`;
}

function settlementFact(view: ClientOrderingFactsView): readonly ClientFact[] {
  if (view.accountSettlement === null) {
    return [];
  }
  const text = {
    granted: 'Accordé.',
    blocked: 'Bloqué.',
    none: 'Jamais accordé.',
  }[view.accountSettlement];
  return [{ key: 'settlement', label: 'Le règlement au compte', text }];
}

function siteMenuFact(view: ClientOrderingFactsView): readonly ClientFact[] {
  if (view.siteMenu === null) {
    return [];
  }
  const whose = { own: 'La sienne', common: 'Celle de son principal', none: 'Aucune' }[
    view.siteMenu
  ];
  return [
    {
      key: 'site-menu',
      label: 'La carte du site',
      text: `${whose} — elle dit quoi commander, pas sous quelle forme.`,
    },
  ];
}
