import { LedgerCode } from "../../../domain/value-objects/ledger-code.js";
import { InvalidManualInvoicingReferenceError } from "../errors/manual-invoicing-reference-errors.js";

/**
 * Les moyens qu'une facture libre propose (`plan-facture-libre.md`, § 2.5) :
 * virement, lien, au compte, offerte. Des VALEURS écrites
 * (`manual_invoice_settings.default_payment_choice`).
 */
export const MANUAL_PAYMENT_CHOICES = ["transfer", "link", "on_account", "offered"] as const;
export type ManualPaymentChoice = (typeof MANUAL_PAYMENT_CHOICES)[number];

/**
 * L'envoi de l'e-mail « Votre facture » d'une facture libre : à l'émission,
 * ou au bouton « Envoyer la facture ». Des VALEURS écrites
 * (`manual_invoice_settings.notice_sending`).
 */
export const MANUAL_NOTICE_SENDINGS = ["automatic", "manual"] as const;
export type ManualNoticeSending = (typeof MANUAL_NOTICE_SENDINGS)[number];

/** Rien ne part sans qu'on l'ait choisi (décidé par Hugo le 2026-12-12). */
export const DEFAULT_NOTICE_SENDING: ManualNoticeSending = "manual";

const MAX_DUE_DAYS = 365;
const MAX_QUOTE_VALIDITY_DAYS = 365;

/**
 * **Les réglages de la facture libre d'une société émettrice**
 * (`plan-facture-libre.md`, § 2.6 ter, § 2.10). Des défauts : la saisie en
 * part et reste modifiable pièce par pièce, et une facture fige son échéance
 * à l'émission — changer un réglage ne réécrit rien. CRUD : aucune règle ne
 * refuse l'écriture au-delà de la forme.
 */
export interface ManualInvoiceSettings {
  readonly legalEntityId: string;
  /** Le délai d'échéance par défaut, en jours (virement, lien). */
  readonly paymentDueDays: number;
  readonly defaultPaymentChoice: ManualPaymentChoice;
  /** La validité par défaut d'un devis, en jours. */
  readonly quoteValidityDays: number;
  /**
   * Le code du compte « clients divers » ; `null` tant que la comptabilité ne
   * l'a pas donné (Q8) — une facture à un ponctuel `common` est alors refusée.
   */
  readonly sundryCustomersLedgerCode: string | null;
  /** L'envoi de ses factures libres et de leurs avoirs. */
  readonly noticeSending: ManualNoticeSending;
  /**
   * « Au compte » est ouvert aux clients prélevés. À n'ouvrir qu'une fois
   * vérifié que leur mandat couvre ce qui n'est pas une commande.
   */
  readonly directDebitOpen: boolean;
}

/** Les défauts d'une société qui n'a rien réglé (J+30, virement, devis à 30 jours). */
export const DEFAULT_PAYMENT_DUE_DAYS = 30;
export const DEFAULT_QUOTE_VALIDITY_DAYS = 30;

export function defaultManualInvoiceSettings(legalEntityId: string): ManualInvoiceSettings {
  return {
    legalEntityId,
    paymentDueDays: DEFAULT_PAYMENT_DUE_DAYS,
    defaultPaymentChoice: "transfer",
    quoteValidityDays: DEFAULT_QUOTE_VALIDITY_DAYS,
    sundryCustomersLedgerCode: null,
    noticeSending: DEFAULT_NOTICE_SENDING,
    directDebitOpen: false,
  };
}

/** @throws {InvalidManualInvoicingReferenceError} un délai hors bornes, un moyen inconnu. */
export function manualInvoiceSettingsOf(settings: ManualInvoiceSettings): ManualInvoiceSettings {
  assertDays("délai d'échéance", settings.paymentDueDays, 0, MAX_DUE_DAYS);
  assertDays("validité d'un devis", settings.quoteValidityDays, 1, MAX_QUOTE_VALIDITY_DAYS);
  if (!MANUAL_PAYMENT_CHOICES.includes(settings.defaultPaymentChoice)) {
    throw new InvalidManualInvoicingReferenceError(
      "moyen par défaut",
      `${String(settings.defaultPaymentChoice)} n'est pas un moyen : choisir virement, lien, au compte ou offerte.`,
    );
  }
  if (!MANUAL_NOTICE_SENDINGS.includes(settings.noticeSending)) {
    throw new InvalidManualInvoicingReferenceError(
      "envoi des factures",
      `${String(settings.noticeSending)} n'est pas un envoi : choisir automatique ou manuel.`,
    );
  }
  const code = settings.sundryCustomersLedgerCode?.trim() ?? "";
  return { ...settings, sundryCustomersLedgerCode: code === "" ? null : code };
}

/**
 * **Les réglages que la comptabilité saisit** : ceux de
 * {@link manualInvoiceSettingsOf}, et le code « clients divers » à la forme
 * d'un code comptable (`C…`, `LedgerCode`) — celle que l'export écrit pour
 * le cabinet.
 *
 * @throws {InvalidManualInvoicingReferenceError} un délai hors bornes, un moyen inconnu.
 * @throws {InvalidLedgerCodeError} un code « clients divers » hors de la forme `C…`.
 * @throws {ReservedLedgerCodeError} le code des ventes aux particuliers.
 */
export function enteredManualInvoiceSettings(
  settings: ManualInvoiceSettings,
): ManualInvoiceSettings {
  const shaped = manualInvoiceSettingsOf(settings);
  const code = shaped.sundryCustomersLedgerCode;
  return {
    ...shaped,
    sundryCustomersLedgerCode: code === null ? null : LedgerCode.of(code).value,
  };
}

function assertDays(subject: string, days: number, min: number, max: number): void {
  if (!Number.isInteger(days) || days < min || days > max) {
    throw new InvalidManualInvoicingReferenceError(
      subject,
      `${String(days)} jours : saisir un nombre entier de jours entre ${String(min)} et ${String(max)}.`,
    );
  }
}
