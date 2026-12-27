import { z } from "zod";

import type { StaffActorView } from "./admin-company.js";

/**
 * **Le choix de la boutique** — `GET /me/separate-invoice` : une commande de la
 * société active peut-elle demander sa propre facture ? Lu sur le payeur que la
 * passation retiendrait, avec la règle de la passation. `false` sans société.
 */
export interface MySeparateInvoiceView {
  readonly accepted: boolean;
}

/**
 * « Ce client peut demander une facture à part », posé par l'équipe sur la fiche
 * du payeur (`PUT /admin/companies/:companyId/separate-invoice-choice`).
 */
export const setSeparateInvoiceChoicePayloadSchema = z.object({
  enabled: z.boolean("demander une facture à part : oui ou non"),
});
export type SetSeparateInvoiceChoicePayload = z.infer<typeof setSeparateInvoiceChoicePayloadSchema>;

/** `GET /admin/companies/:companyId/separate-invoice-choice`. */
export interface SeparateInvoiceChoiceView {
  readonly companyId: string;
  /** Le réglage de cette société, tel que posé ; `false` : jamais ouvert. */
  readonly enabled: boolean;
  /**
   * Le principal qui paie ses factures : c'est sur sa fiche que le choix
   * s'ouvre. `null` : elle paie les siennes.
   */
  readonly payer: { readonly companyId: string; readonly name: string } | null;
  /**
   * Un de nos restaurants, qui commande en interne et sans facture : le choix ne
   * s'ouvre pas, un réglage resté ouvert est sans effet.
   */
  readonly inHouse: boolean;
  /** L'agent du dernier réglage, figé ce jour-là ; `null` : jamais réglé. */
  readonly recordedBy: StaffActorView | null;
  /** ISO ; `null` : jamais réglé. */
  readonly recordedAt: string | null;
}

/** Les codes des refus (`AppError.code`). */
export const SEPARATE_INVOICE_CHOICE_ERRORS = {
  /** 409 — au panier : le choix n'est pas ouvert à ce client, ou plus. */
  notAccepted: "separate_invoice.not_accepted",
  /** 400 — au panier : demandé sans choisir le règlement au compte. */
  accountRequired: "separate_invoice.account_required",
  /** 409 — fiche : la société est payée par son principal, le choix s'ouvre sur lui. */
  paidByPrincipal: "separate_invoice.paid_by_principal",
  /** 409 — fiche : un de nos restaurants commande sans facture, rien à séparer. */
  inHouse: "separate_invoice.in_house",
} as const;
