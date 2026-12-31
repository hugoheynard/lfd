import type {
  EventOrderTermsView,
  EventSettlement,
  SetEventOrderTermsPayload,
} from '@lfd/backoffice-contracts';
import { STAFF_SETTLEMENT_LABELS } from '@lfd/contracts';

import { buyerOf } from '../commandes/nouvelle-commande/order-composition';
import type { EventCustomer } from './event-customers.service';
import {
  NO_DEPOSIT,
  depositDraftOf,
  depositOf,
  sameDeposit,
  takesDeposit,
  type DepositDraft,
} from './event-deposit';

/** Ce qui se choisit : `in_house` ne se choisit pas, il se constate. */
export type EventSettlementChoice = Exclude<EventSettlement, 'in_house'>;

export const EVENT_SETTLEMENT_LABELS: Readonly<Record<EventSettlement, string>> = {
  transfer: 'Par virement',
  account: STAFF_SETTLEMENT_LABELS.account,
  link: STAFF_SETTLEMENT_LABELS.link,
  in_house: 'Commande interne, sans facturation',
};

/** Ce que l'écran garde en cours de saisie, hors du client lui-même. */
export interface EventTermsDraft {
  readonly buyerUserId: string | null;
  readonly settlement: EventSettlementChoice | null;
  readonly deposit: DepositDraft;
}

export const EMPTY_TERMS_DRAFT: EventTermsDraft = {
  buyerUserId: null,
  settlement: null,
  deposit: NO_DEPOSIT,
};

type SettlementFacts = Pick<EventCustomer, 'settlesOnAccount' | 'payerIsPublic' | 'payerIsInHouse'>;

/** Pourquoi ce règlement est indisponible pour ce client, ou `null` s'il se propose. */
export function settlementRefusal(
  settlement: EventSettlementChoice,
  customer: SettlementFacts,
): string | null {
  if (settlement === 'transfer') {
    return null;
  }
  if (settlement === 'account') {
    return customer.settlesOnAccount
      ? null
      : 'Au compte indisponible : ce client ne règle pas au compte aujourd’hui.';
  }
  return customer.payerIsPublic
    ? 'Lien de règlement indisponible : le payeur est un organisme public, il ne paie pas par carte.'
    : null;
}

/** Le bloc enregistré, remis en saisie. */
export function draftFromTerms(terms: EventOrderTermsView): EventTermsDraft {
  return {
    buyerUserId: terms.buyerUserId,
    settlement: terms.settlement === 'in_house' ? null : terms.settlement,
    deposit: depositDraftOf(terms.deposit),
  };
}

/** La saisie, ramenée à ce que CE client permet : un règlement impossible redevient à choisir. */
export function fitDraft(draft: EventTermsDraft, customer: EventCustomer): EventTermsDraft {
  const settlement =
    draft.settlement === null ||
    customer.payerIsInHouse ||
    settlementRefusal(draft.settlement, customer) !== null
      ? null
      : draft.settlement;
  return {
    ...withSettlement(draft, settlement),
    buyerUserId: buyerOf(draft.buyerUserId, customer.buyers),
  };
}

/** Le règlement choisi ; l'acompte s'efface avec un règlement qui n'en prend pas. */
export function withSettlement(
  draft: EventTermsDraft,
  settlement: EventSettlementChoice | null,
): EventTermsDraft {
  return {
    ...draft,
    settlement,
    deposit: takesDeposit(settlement) ? draft.deposit : NO_DEPOSIT,
  };
}

/** Le règlement qui part : imposé pour un payeur maison, choisi sinon. */
function settlementOf(draft: EventTermsDraft, customer: EventCustomer): EventSettlement | null {
  return customer.payerIsInHouse ? 'in_house' : draft.settlement;
}

/** Ce qui part au serveur, ou `null` tant que tout n'est pas choisi. */
export function payloadOf(
  draft: EventTermsDraft,
  customer: EventCustomer,
): SetEventOrderTermsPayload | null {
  const settlement = settlementOf(draft, customer);
  const deposit = takesDeposit(settlement) ? depositOf(draft.deposit) : null;
  if (draft.buyerUserId === null || settlement === null || deposit === undefined) {
    return null;
  }
  return {
    companyId: customer.id,
    buyerUserId: draft.buyerUserId,
    settlement,
    deposit,
  };
}

/** Ce qu'il reste à choisir, nommé : un bouton éteint sans raison ne s'explique pas. */
export function missingTerms(draft: EventTermsDraft, customer: EventCustomer): readonly string[] {
  const missing: string[] = [];
  if (draft.buyerUserId === null) missing.push('l’interlocuteur');
  if (settlementOf(draft, customer) === null) missing.push('le règlement');
  if (depositOf(draft.deposit) === undefined) missing.push('l’acompte');
  return missing;
}

/** La saisie dit-elle exactement ce qui est enregistré ? */
export function matchesTerms(
  payload: SetEventOrderTermsPayload,
  terms: EventOrderTermsView | null,
): boolean {
  return (
    terms !== null &&
    payload.companyId === terms.companyId &&
    payload.buyerUserId === terms.buyerUserId &&
    payload.settlement === terms.settlement &&
    sameDeposit(payload.deposit, terms.deposit)
  );
}
