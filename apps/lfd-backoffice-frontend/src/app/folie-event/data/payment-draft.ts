import type {
  FolieEventLatePaymentPolicy,
  FolieEventPaymentSettings,
} from '@lfd/backoffice-contracts';

import { optionalRateOf, optionalRateText } from './sale-draft';

export const MIN_HOLD_MINUTES = 5;
export const MAX_HOLD_MINUTES = 30;
/** Le choix « Aucun » de la liste : un compte ne porte jamais un nom vide. */
export const NO_ACCOUNT = '';

/** L'encaissement en cours de saisie. */
export interface PaymentDraft {
  readonly vatRate: string;
  readonly account: string;
  readonly holdMinutes: number | null;
  readonly latePolicy: FolieEventLatePaymentPolicy;
}

/** Ce que le serveur donne à un événement neuf. */
export const NEW_PAYMENT: PaymentDraft = {
  vatRate: '',
  account: NO_ACCOUNT,
  holdMinutes: 10,
  latePolicy: 'refund',
};

export function paymentDraftOf(payment: FolieEventPaymentSettings): PaymentDraft {
  return {
    vatRate: optionalRateText(payment.vatRatePercent),
    account: payment.cardAccount ?? NO_ACCOUNT,
    holdMinutes: payment.holdMinutes,
    latePolicy: payment.latePaymentPolicy,
  };
}

/**
 * La saisie portée sur des réglages relus : un champ touché depuis `before`
 * reste tel qu'on l'a saisi, les autres prennent la valeur relue.
 */
export function rebasedDraft(
  draft: PaymentDraft,
  before: FolieEventPaymentSettings,
  after: FolieEventPaymentSettings,
): PaymentDraft {
  const [was, now] = [paymentDraftOf(before), paymentDraftOf(after)];
  return {
    vatRate: draft.vatRate === was.vatRate ? now.vatRate : draft.vatRate,
    account: draft.account === was.account ? now.account : draft.account,
    holdMinutes: draft.holdMinutes === was.holdMinutes ? now.holdMinutes : draft.holdMinutes,
    latePolicy: draft.latePolicy === was.latePolicy ? now.latePolicy : draft.latePolicy,
  };
}

/**
 * Ce qui part, ou `null` si une saisie est illisible. `saved` : ce qui est
 * enregistré, dont les moyens de paiement repartent tant que rien ne les
 * contredit.
 */
export function paymentSettingsOf(
  { vatRate, account, holdMinutes, latePolicy }: PaymentDraft,
  saved: FolieEventPaymentSettings | null,
): FolieEventPaymentSettings | null {
  const vatRatePercent = optionalRateOf(vatRate);
  if (vatRatePercent === undefined || holdMinutes === null || !isHold(holdMinutes)) {
    return null;
  }
  const cardAccount = account === NO_ACCOUNT ? null : account;
  return {
    vatRatePercent,
    holdMinutes,
    latePaymentPolicy: latePolicy,
    paymentMethods: methodsFor(cardAccount, saved),
    cardAccount,
  };
}

/** Les deux réglages disent-ils la même chose ? */
export function samePayment(a: FolieEventPaymentSettings, b: FolieEventPaymentSettings): boolean {
  return (
    a.vatRatePercent === b.vatRatePercent &&
    a.cardAccount === b.cardAccount &&
    a.holdMinutes === b.holdMinutes &&
    a.latePaymentPolicy === b.latePaymentPolicy &&
    a.paymentMethods.join() === b.paymentMethods.join()
  );
}

/**
 * Un compte, c'est la carte. Les moyens déjà réglés avec elle repartent tels
 * que lus ; un compte choisi sans elle la coche, sinon rien ne se publierait.
 */
function methodsFor(
  cardAccount: string | null,
  saved: FolieEventPaymentSettings | null,
): FolieEventPaymentSettings['paymentMethods'] {
  const [held, heldAccount] = [saved?.paymentMethods ?? [], saved?.cardAccount ?? null];
  if (cardAccount === null) {
    return heldAccount === null ? held : [];
  }
  return cardAccount === heldAccount && held.includes('card') ? held : ['card'];
}

function isHold(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= MIN_HOLD_MINUTES && minutes <= MAX_HOLD_MINUTES;
}
