import {
  ORDER_OFFER_NOTE_MAX_LENGTH,
  type OrderOfferNature,
  type StaffSettlement,
} from '@lfd/contracts';
import { type AdminOrderEstimateNotice } from '@lfd/backoffice-contracts';

import { ESTIMATE_FAILED, isBlockingRefusal, refusalViewOf } from './order-estimate';

/** La vue visible du panier de droite. */
export type PanierView = 'settings' | 'lines';

/** Un refus, et la vue où se corrige ce qu'il nomme — `null` si on ne sait pas. */
export interface PanierBlocker {
  readonly text: string;
  readonly view: PanierView | null;
  /** Le geste qui le lève, nommé sur un bouton plutôt qu'une flèche. */
  readonly action?: 'change-date' | 'retry-estimate';
}

/** Le refus « limite et rattrapage passés » : personne ne sert ce jour-là. */
const CUTOFF_PAST = 'orders.cutoff.past';

const SERVICE_DAY = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/**
 * « Il est trop tard pour être servi le jeudi 10 décembre. » — le jour vient
 * de la saisie : le refus du serveur ne le nomme pas, et un brouillon repris
 * peut garder un jour déjà fermé sans que rien à l'écran ne le montre.
 */
export function cutoffPastText(requestedDate: string): string {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
    ? `le ${SERVICE_DAY.format(new Date(`${requestedDate}T00:00:00Z`))}`
    : 'à cette date';
  return `Il est trop tard pour être servi ${day}. Changez la date de la commande.`;
}

/** Ce que la colonne sait au moment de juger si la commande peut partir. */
export interface PanierBlockerFacts {
  readonly empty: boolean;
  readonly hasBuyer: boolean;
  readonly requestedDate: string;
  readonly fulfillmentIssue: string | null;
  /** Ce que la vitrine ne couvre pas — `null` hors du retrait immédiat. */
  readonly shelfIssue: string | null;
  readonly settlement: StaffSettlement;
  readonly linkOffered: boolean;
  readonly settlesOnAccount: boolean;
  /** Le droit d'offrir (`b2b_offer_order:write`) — absent, `offered` ne part pas. */
  readonly canOffer?: boolean;
  /** Le motif d'une commande offerte, tel que saisi — lu en `offered` seulement. */
  readonly offerNature?: OrderOfferNature | null;
  readonly offerNote?: string;
  /** Un organisme public : au compte, toujours ; le serveur dit le refus. */
  readonly payerIsPublic?: boolean;
  /** Un de nos restaurants : commande interne, ni crédit ni lien. */
  readonly payerIsInHouse?: boolean;
  /** Ce qui manque à l'engagement budgétaire d'un organisme public (`budgetCommitmentGaps`). */
  readonly commitmentGaps?: readonly string[];
  readonly refusal: AdminOrderEstimateNotice | null;
  /** « … ne se commande plus pour ce jour », quand un produit seul ferme (`closedProductsText`). */
  readonly closedProducts?: string | null;
}

/**
 * **Ce qui empêche de valider**, dit en clair et rattaché à la vue qui le
 * corrige. Une liste et non un booléen : un bouton grisé sans raison oblige à
 * deviner ce qui manque.
 */
export function panierBlockersOf(facts: PanierBlockerFacts): readonly PanierBlocker[] {
  const issues: PanierBlocker[] = [];
  if (facts.empty) {
    issues.push({ text: 'Le panier est vide.', view: 'lines' });
  }
  if (!facts.hasBuyer) {
    issues.push({
      text: "Ce compte n'a aucun interlocuteur avec un accès : la commande n'a personne à qui être portée.",
      view: 'settings',
    });
  }
  if (facts.requestedDate === '') {
    issues.push({
      text: "Aucun jour de retrait/livraison : la commande n'entrerait dans aucune journée de production.",
      view: 'settings',
    });
  }
  if (facts.fulfillmentIssue !== null) {
    issues.push({ text: facts.fulfillmentIssue, view: 'settings' });
  }
  if (facts.shelfIssue !== null) {
    issues.push({ text: facts.shelfIssue, view: 'lines' });
  }
  issues.push(...settlementBlockers(facts));
  for (const gap of facts.commitmentGaps ?? []) {
    issues.push({ text: gap, view: 'settings' });
  }
  if (facts.refusal !== null && isBlockingRefusal(facts.refusal)) {
    issues.push(refusalBlockerOf(facts.refusal, facts.requestedDate, facts.closedProducts ?? null));
  }
  return issues;
}

/**
 * Le refus du serveur, avec le geste qui le lève. « Trop tard » nomme le produit
 * quand c'est lui qui ferme, et le jour sinon : dire la date seule en fait
 * chercher une autre alors qu'un seul article retient tout le panier.
 */
export function refusalBlockerOf(
  refusal: AdminOrderEstimateNotice,
  requestedDate: string,
  closedProducts: string | null,
): PanierBlocker {
  if (refusal.code === CUTOFF_PAST) {
    return {
      text: closedProducts ?? cutoffPastText(requestedDate),
      view: 'settings',
      action: 'change-date',
    };
  }
  if (refusal.code === ESTIMATE_FAILED) {
    return { text: refusal.message, view: null, action: 'retry-estimate' };
  }
  return { text: refusal.message, view: refusalViewOf(refusal.code) };
}

/** Les refus du règlement : un mode qui n'est pas proposé, ou un compte fermé. */
function settlementBlockers(facts: PanierBlockerFacts): readonly PanierBlocker[] {
  if (facts.payerIsInHouse === true) {
    return facts.settlement === 'link'
      ? [
          {
            text: 'Un de nos restaurants n’a pas de lien de règlement : sa commande est interne, sans facturation.',
            view: 'settings',
          },
        ]
      : [];
  }
  if (facts.settlement === 'link' && !facts.linkOffered) {
    return [
      {
        text: 'Le lien de règlement n’est pas proposé au comptoir : la commande part au compte.',
        view: 'settings',
      },
    ];
  }
  if (facts.settlement === 'offered') {
    return offerBlockers(facts);
  }
  if (facts.payerIsPublic === true) {
    // Un organisme public part au compte, toujours. Son compte suspendu, c'est
    // le refus de l'estimation qui le dit, tel que le serveur l'écrit
    // (`orders.settlement.public_buyer_account_unavailable`) : « aucun crédit
    // accordé » serait faux, et la carte n'est pas une sortie.
    return [];
  }
  if (facts.settlement === 'account' && !facts.settlesOnAccount) {
    return [
      {
        text: 'Cette société ne règle pas au compte — aucun crédit ne lui a été accordé.',
        view: 'settings',
      },
    ];
  }
  return [];
}

/**
 * Les refus d'une commande offerte : le droit d'offrir, puis le motif — une
 * nature et un texte court, que la passation exige et que la comptabilité
 * relira pour dire pourquoi on a offert.
 */
function offerBlockers(facts: PanierBlockerFacts): readonly PanierBlocker[] {
  if (facts.canOffer !== true) {
    return [
      {
        text: 'Offrir une commande demande un droit que vous n’avez pas : choisissez un autre règlement.',
        view: 'settings',
      },
    ];
  }
  return offerReasonIssues(facts.offerNature ?? null, facts.offerNote ?? '').map((text) => ({
    text,
    view: 'settings',
  }));
}

/**
 * Ce qui manque au motif d'une commande offerte : une nature, et un texte
 * court non vide. Partagé avec la saisie d'un particulier, qui offre par sa
 * propre route : les mêmes mots, quelle que soit la porte.
 */
export function offerReasonIssues(
  nature: OrderOfferNature | null,
  note: string,
): readonly string[] {
  const issues: string[] = [];
  if (nature === null) {
    issues.push('Une commande offerte dit pourquoi : choisissez sa nature.');
  }
  const text = note.trim();
  if (text === '') {
    issues.push('Une commande offerte porte un motif : écrivez-le en quelques mots.');
  } else if (text.length > ORDER_OFFER_NOTE_MAX_LENGTH) {
    issues.push(`Le motif de l’offre dépasse ${String(ORDER_OFFER_NOTE_MAX_LENGTH)} caractères.`);
  }
  return issues;
}
