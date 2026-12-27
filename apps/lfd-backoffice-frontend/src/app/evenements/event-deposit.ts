import { formatCents } from '@lfd/b2b-ui/order';
import type { EventDeposit, EventSettlement } from '@lfd/backoffice-contracts';

import { centsField, centsOf } from '../comptabilite/cents-field';

export type DepositKind = 'none' | EventDeposit['kind'];

/** L'acompte en cours de saisie : les deux champs restent du texte tant qu'on tape. */
export interface DepositDraft {
  readonly kind: DepositKind;
  /** Des euros TTC, tels que tapés. */
  readonly amount: string;
  readonly percent: string;
}

export const NO_DEPOSIT: DepositDraft = { kind: 'none', amount: '', percent: '' };

const WHOLE_NUMBER = /^\d{1,3}$/u;
const PERCENT_MAX = 100;

/** Un acompte ne se convient qu'avec un virement ou un lien. */
export function takesDeposit(settlement: EventSettlement | null): boolean {
  return settlement === 'transfer' || settlement === 'link';
}

export function depositDraftOf(deposit: EventDeposit | null): DepositDraft {
  if (deposit === null) {
    return NO_DEPOSIT;
  }
  return deposit.kind === 'amount'
    ? { ...NO_DEPOSIT, kind: 'amount', amount: centsField(deposit.amountCents) }
    : { ...NO_DEPOSIT, kind: 'percent', percent: String(deposit.percent) };
}

/** L'acompte à envoyer : `null` sans acompte, `undefined` si la saisie ne se lit pas. */
export function depositOf(draft: DepositDraft): EventDeposit | null | undefined {
  if (draft.kind === 'none') {
    return null;
  }
  if (draft.kind === 'amount') {
    const amountCents = centsOf(draft.amount);
    return amountCents === null ? undefined : { kind: 'amount', amountCents };
  }
  const typed = draft.percent.trim();
  const percent = WHOLE_NUMBER.test(typed) ? Number(typed) : 0;
  return percent >= 1 && percent <= PERCENT_MAX ? { kind: 'percent', percent } : undefined;
}

export function sameDeposit(a: EventDeposit | null, b: EventDeposit | null): boolean {
  return depositKey(a) === depositKey(b);
}

function depositKey(deposit: EventDeposit | null): string {
  if (deposit === null) {
    return 'none';
  }
  return deposit.kind === 'amount'
    ? `amount:${String(deposit.amountCents)}`
    : `percent:${String(deposit.percent)}`;
}

/** « 150,00 € TTC », « 30 % du total TTC ». */
export function depositLabel(deposit: EventDeposit | null): string {
  if (deposit === null) {
    return 'Pas d’acompte';
  }
  return deposit.kind === 'amount'
    ? `${formatCents(deposit.amountCents)} TTC`
    : `${String(deposit.percent)} % du total TTC`;
}
