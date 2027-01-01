import type { NoticeAddress, PayerNoticeContacts } from "./collection-notice-recipient.js";
import { payerNoticeRecipientsOf } from "./collection-notice-recipient.js";

/** D'où vient une adresse — jamais l'adresse elle-même dans le journal. */
export type InvoiceRecipientSource = "billing_contact" | "owner" | "site_billing" | "one_off_buyer";

export interface InvoiceRecipient {
  /**
   * Qui l'adresse désigne, sans l'adresse (`contact:<id>`, `user:<id>`) : la
   * clé de l'e-mail le porte, et un rejeu dont la liste a changé ne tait plus
   * un destinataire décalé (revue du service d'e-mails, cas 4).
   */
  readonly id: string;
  readonly email: string;
  readonly source: InvoiceRecipientSource;
}

/**
 * **À qui part « Votre facture FA-… »** (Q3, Hugo, 2026-10-08) :
 *
 * - au payeur légal : TOUS ses contacts de facturation, à défaut son
 *   détenteur (décidé par Hugo le 2026-12-28) — l'avis de prélèvement, lui,
 *   n'écrit qu'au plus ancien ;
 * - **et** aux rôles facturation du sous-compte dont la facture ne porte que
 *   les bons (`soleSiteOf`) — jamais à un site d'une facture groupée.
 *
 * Dédoublonné sans tenir compte de la casse : une même boîte ne reçoit
 * qu'un message, sous la première source qui l'a nommée (et son identifiant). Une adresse vide ou
 * sans arobase est écartée, jamais devinée. Liste vide : personne à prévenir,
 * et l'appelant le signale.
 */
export function invoiceNoticeRecipients(
  payer: PayerNoticeContacts | undefined,
  siteBillingContacts: readonly NoticeAddress[],
): readonly InvoiceRecipient[] {
  const recipients: InvoiceRecipient[] = [];
  const seen = new Set<string>();
  const add = (address: NoticeAddress, source: InvoiceRecipientSource): void => {
    const trimmed = address.email.trim();
    const key = trimmed.toLowerCase();
    if (trimmed.length === 0 || !trimmed.includes("@") || seen.has(key)) {
      return;
    }
    seen.add(key);
    recipients.push({ id: address.id, email: trimmed, source });
  };
  for (const recipient of payerNoticeRecipientsOf(payer)) {
    add(recipient, recipient.source);
  }
  for (const contact of siteBillingContacts) {
    add(contact, "site_billing");
  }
  return recipients;
}

/**
 * **Le site à qui la facture peut partir**, ou `null`.
 *
 * L'e-mail joint le PDF : l'envoyer au site qui a un bon sur une facture
 * groupée lui remettrait les commandes de ses frères. Un site ne la reçoit
 * donc que si la pièce ne porte QUE ses bons — la même règle que « Mes
 * factures » (décidé par Hugo le 2026-11-11).
 *
 * @param orderCompanyIds la société de CHAQUE bon de la pièce, `null` pour un
 *   bon sans société — un seul suffit à écarter tout le monde.
 */
export function soleSiteOf(
  orderCompanyIds: readonly (string | null)[],
  payerCompanyId: string,
): string | null {
  const [first] = orderCompanyIds;
  if (first === undefined || first === null || first === payerCompanyId) {
    return null;
  }
  return orderCompanyIds.every((companyId) => companyId === first) ? first : null;
}

/**
 * **À qui part la facture d'un acheteur ponctuel** (`plan-facture-libre.md`,
 * § 2.12 nonies) : à l'adresse saisie avec lui, s'il en a une — sous son
 * identifiant (`one_off_buyer:<id>`), jamais son adresse. Sans adresse :
 * personne, et la comptabilité remet le PDF.
 */
export function oneOffNoticeRecipients(
  oneOffBuyerId: string,
  email: string | null,
): readonly InvoiceRecipient[] {
  const trimmed = email?.trim() ?? "";
  if (trimmed.length === 0 || !trimmed.includes("@")) {
    return [];
  }
  return [{ id: `one_off_buyer:${oneOffBuyerId}`, email: trimmed, source: "one_off_buyer" }];
}
