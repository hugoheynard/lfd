import type {
  IssueManualInvoicePayload,
  ManualInvoiceBuyerPayload,
  ManualPaymentPayload,
  PreviewManualInvoicePayload,
} from '@lfd/backoffice-contracts';

import type { Translated } from './manual-invoice-draft';

/**
 * **L'acheteur, le moyen et la livraison d'une facture libre**, tels qu'on
 * les tape, et la saisie d'émission qu'ils composent avec le calcul
 * (`plan-facture-libre.md`, § 2.3, § 2.5, § 2.6 quater, § 2.12 septies).
 * Les règles — SIREN d'un pro, « au compte » réservé à un client — sont
 * jugées par le serveur, qui nomme son refus ; ici, seulement ce qui manque.
 */

export type BuyerMode = 'company' | 'one_off_existing' | 'one_off_new';

export interface NewBuyerDraft {
  readonly kind: 'business' | 'person';
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly vatNumber: string;
  /** Une ligne d'adresse par ligne de texte. */
  readonly address: string;
  /** ISO 3166-1 alpha-2. */
  readonly countryCode: string;
  /** Facultatif : sa facture y part ; vide, le PDF se remet à la main. */
  readonly email: string;
  readonly ledgerChoice: 'common' | 'own';
}

export interface BuyerDraft {
  readonly mode: BuyerMode;
  readonly companyId: string | null;
  readonly oneOffBuyerId: string | null;
  readonly newBuyer: NewBuyerDraft;
}

export type PaymentChoice = ManualPaymentPayload['choice'];

export interface PaymentDraft {
  readonly choice: PaymentChoice;
  /** `AAAA-MM-JJ`, ou vide : le délai de l'entité. */
  readonly dueOn: string;
}

export interface DeliveryDraft {
  readonly deliveredOn: string;
  /** Vide : un seul jour. */
  readonly deliveredUntil: string;
  /** Vide : l'adresse de facturation. */
  readonly address: string;
}

/**
 * Le pro saisi part en « code à lui », le particulier en « clients divers » —
 * le défaut que le § 2.10 donne au particulier ; la comptabilité change l'un
 * ou l'autre avant d'émettre.
 */
export function blankNewBuyer(kind: NewBuyerDraft['kind']): NewBuyerDraft {
  return {
    kind,
    name: '',
    legalForm: '',
    siren: '',
    vatNumber: '',
    address: '',
    countryCode: 'FR',
    email: '',
    ledgerChoice: kind === 'person' ? 'common' : 'own',
  };
}

export function addressLinesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

function newBuyerOf(draft: NewBuyerDraft): Translated<ManualInvoiceBuyerPayload> {
  const name = draft.name.trim();
  if (name === '') {
    return { ok: false, problem: "Le nom de l'acheteur manque." };
  }
  const addressLines = addressLinesOf(draft.address);
  if (addressLines.length === 0) {
    return { ok: false, problem: "L'adresse de l'acheteur manque." };
  }
  const countryCode = draft.countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/u.test(countryCode)) {
    return { ok: false, problem: 'Le pays est un code à deux lettres (FR, BE…).' };
  }
  const business =
    draft.kind === 'business'
      ? {
          ...(draft.legalForm.trim() === '' ? {} : { legalForm: draft.legalForm.trim() }),
          ...(draft.siren.trim() === '' ? {} : { siren: draft.siren.replace(/\s/gu, '') }),
          ...(draft.vatNumber.trim() === ''
            ? {}
            : { vatNumber: draft.vatNumber.replace(/\s/gu, '') }),
        }
      : {};
  return {
    ok: true,
    value: {
      kind: 'one_off',
      buyer: {
        kind: draft.kind,
        name,
        ...business,
        addressLines,
        countryCode,
        ...(draft.email.trim() === '' ? {} : { email: draft.email.trim() }),
        ledgerChoice: draft.ledgerChoice,
      },
    },
  };
}

export function buyerOf(draft: BuyerDraft): Translated<ManualInvoiceBuyerPayload> {
  switch (draft.mode) {
    case 'company':
      return draft.companyId === null
        ? { ok: false, problem: 'Choisissez le client.' }
        : { ok: true, value: { kind: 'company', companyId: draft.companyId } };
    case 'one_off_existing':
      return draft.oneOffBuyerId === null
        ? { ok: false, problem: "Choisissez l'acheteur sans compte, ou saisissez-en un nouveau." }
        : { ok: true, value: { kind: 'one_off_existing', oneOffBuyerId: draft.oneOffBuyerId } };
    case 'one_off_new':
      return newBuyerOf(draft.newBuyer);
  }
}

function paymentOf(draft: PaymentDraft): ManualPaymentPayload {
  if (draft.choice === 'transfer') {
    return draft.dueOn === '' ? { choice: 'transfer' } : { choice: 'transfer', dueOn: draft.dueOn };
  }
  return { choice: draft.choice };
}

/** Tout ce qu'il faut pour émettre, ou le premier manque. */
export function issueOf(input: {
  readonly legalEntityId: string | null;
  readonly buyer: BuyerDraft;
  readonly payment: PaymentDraft;
  readonly delivery: DeliveryDraft;
  readonly calculation: Translated<PreviewManualInvoicePayload>;
}): Translated<IssueManualInvoicePayload> {
  if (input.legalEntityId === null) {
    return { ok: false, problem: "Choisissez l'entité qui facture." };
  }
  const buyer = buyerOf(input.buyer);
  if (!buyer.ok) {
    return buyer;
  }
  if (input.delivery.deliveredOn === '') {
    return { ok: false, problem: 'La date de livraison manque.' };
  }
  if (!input.calculation.ok) {
    return input.calculation;
  }
  // `offered` est une option de l'aperçu : l'émission le dit par son moyen.
  const { activityId, entries, documentDiscount, deliveryCents, fees } = input.calculation.value;
  const deliveryAddressLines = addressLinesOf(input.delivery.address);
  return {
    ok: true,
    value: {
      legalEntityId: input.legalEntityId,
      buyer: buyer.value,
      deliveredOn: input.delivery.deliveredOn,
      ...(input.delivery.deliveredUntil === ''
        ? {}
        : { deliveredUntil: input.delivery.deliveredUntil }),
      ...(deliveryAddressLines.length === 0 ? {} : { deliveryAddressLines }),
      payment: paymentOf(input.payment),
      ...(activityId === undefined ? {} : { activityId }),
      entries,
      ...(documentDiscount === undefined ? {} : { documentDiscount }),
      ...(deliveryCents === undefined ? {} : { deliveryCents }),
      ...(fees === undefined ? {} : { fees }),
    },
  };
}
