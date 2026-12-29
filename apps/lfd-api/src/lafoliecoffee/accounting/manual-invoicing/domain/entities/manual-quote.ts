import type { ManualQuotePayload } from "@lfd/backoffice-contracts";

import type { InvoiceBuyerKind } from "../../../../../invoicing/channels/body/index.js";
import {
  ManualQuoteClosedError,
  ManualQuoteDeclineReasonMissingError,
  ManualQuoteEntityChangedError,
  ManualQuoteExpiredError,
  ManualQuoteNotDraftError,
  ManualQuoteNoticeAlreadyRequestedError,
  ManualQuoteSignedAfterDeclineError,
  ManualQuoteStillDraftError,
  ManualQuoteValidityPastError,
} from "../errors/manual-quote-errors.js";
import { InvalidManualInvoicingReferenceError } from "../errors/manual-invoicing-reference-errors.js";
import type { ManualInvoiceBody } from "../services/manual-invoice-input.js";

/** Les états ÉCRITS d'un devis (`manual_quote.state`). « Expiré » ne s'écrit pas. */
export const MANUAL_QUOTE_WRITTEN_STATES = ["draft", "sent", "invoiced", "declined"] as const;
export type ManualQuoteWrittenState = (typeof MANUAL_QUOTE_WRITTEN_STATES)[number];
/** L'état lu : un devis envoyé dont la validité est passée se lit `expired`. */
export type ManualQuoteReadState = ManualQuoteWrittenState | "expired";

/** Le moyen annoncé ; l'échéance se calcule à la facturation. */
export type ManualQuotePaymentChoice = ManualQuotePayload["payment"]["choice"];

/** L'acheteur gardé : un client, ou un ponctuel déjà créé (jamais un ponctuel à créer). */
export type ManualQuoteBuyer =
  | { readonly kind: "company"; readonly companyId: string }
  | { readonly kind: "one_off_existing"; readonly oneOffBuyerId: string };

/** La saisie des montants, gardée pour modifier et dupliquer le devis. */
export type ManualQuoteEntry = Pick<
  ManualQuotePayload,
  "entries" | "documentDiscount" | "deliveryCents" | "fees"
>;

/** Ce qu'une saisie de devis fige : le contenu, montants calculés compris. */
export interface ManualQuoteContent {
  readonly legalEntityId: string;
  readonly activityId: string;
  readonly buyer: ManualQuoteBuyer;
  readonly buyerName: string;
  readonly buyerKind: InvoiceBuyerKind;
  readonly payment: ManualQuotePaymentChoice;
  /** `AAAA-MM-JJ` ; `deliveredUntil` vaut `deliveredOn` pour un seul jour. */
  readonly deliveredOn: string;
  readonly deliveredUntil: string;
  /** Vide : l'adresse de l'acheteur. */
  readonly deliveryAddressLines: readonly string[];
  /** Le dernier jour où le devis vaut, inclus. */
  readonly validUntil: string;
  readonly entry: ManualQuoteEntry;
  /** Les montants du calcul (L2) : ce que « Facturer ce devis » recopie. */
  readonly amounts: ManualInvoiceBody;
}

/** L'exemplaire signé par le client, rangé au stockage des pièces client. */
export interface SignedManualQuote {
  readonly key: string;
  readonly fileName: string;
  readonly contentType: string;
  readonly receivedAt: Date;
  readonly staffId: string;
}

export interface ManualQuoteState extends ManualQuoteContent {
  readonly id: string;
  readonly number: string;
  readonly state: ManualQuoteWrittenState;
  /** Avance à chaque modification du brouillon : la clé de son PDF. */
  readonly revision: number;
  readonly invoiceId: string | null;
  readonly declineReason: string | null;
  readonly duplicatedFromId: string | null;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
  readonly updatedAt: Date;
  readonly sentAt: Date | null;
  readonly noticeRequestedAt: Date | null;
  readonly closedAt: Date | null;
  readonly signed: SignedManualQuote | null;
}

/** Ce que la création d'un brouillon reçoit. */
export interface DraftManualQuote {
  readonly id: string;
  readonly number: string;
  readonly content: ManualQuoteContent;
  readonly duplicatedFromId: string | null;
  readonly staffId: string;
  readonly at: Date;
  /** Le jour (Paris) de `at` : la validité ne le précède pas. */
  readonly today: string;
}

const REASON_MAX = 300;

/**
 * **Un devis libre** (`plan-facture-libre.md`, § 2.6, § 2.9) : la saisie
 * d'une facture libre, sa validité, et les MONTANTS calculés qu'elle fige —
 * « Facturer ce devis » les recopie sans recalculer, même si un article ou
 * un taux a changé depuis.
 *
 * Ses états : `draft` → `sent` → `invoiced` | `declined`. Un état final ne
 * se quitte pas. « Expiré » se juge à la lecture contre la validité (le jour
 * de Paris de l'horloge), jamais par un travail planifié : un devis envoyé
 * dont la validité est passée ne se facture ni ne se refuse plus. Seul un
 * brouillon se modifie ; tout autre devis se duplique.
 */
export class ManualQuote {
  private constructor(private state: ManualQuoteState) {}

  /** @throws {ManualQuoteValidityPastError} @throws {InvalidManualInvoicingReferenceError} */
  static draft(input: DraftManualQuote): ManualQuote {
    assertContent(input.content, input.today);
    return new ManualQuote({
      ...input.content,
      id: input.id,
      number: input.number,
      state: "draft",
      revision: 1,
      invoiceId: null,
      declineReason: null,
      duplicatedFromId: input.duplicatedFromId,
      createdAt: input.at,
      createdByStaffId: input.staffId,
      updatedAt: input.at,
      sentAt: null,
      noticeRequestedAt: null,
      closedAt: null,
      signed: null,
    });
  }

  /** Relit un devis rangé : aucune règle de geste ne s'y rejoue. */
  static restore(state: ManualQuoteState): ManualQuote {
    return new ManualQuote(state);
  }

  get id(): string {
    return this.state.id;
  }

  get number(): string {
    return this.state.number;
  }

  toState(): ManualQuoteState {
    return this.state;
  }

  /** L'état lu au jour donné : un devis envoyé passé sa validité est expiré. */
  stateOn(today: string): ManualQuoteReadState {
    return this.state.state === "sent" && this.state.validUntil < today
      ? "expired"
      : this.state.state;
  }

  /**
   * Juge, avant de calculer quoi que ce soit, qu'un brouillon peut recevoir
   * une saisie de cette société.
   *
   * @throws {ManualQuoteNotDraftError} @throws {ManualQuoteEntityChangedError}
   */
  assertRevisable(legalEntityId: string): void {
    this.assertDraft();
    if (legalEntityId !== this.state.legalEntityId) {
      throw new ManualQuoteEntityChangedError(this.state.number);
    }
  }

  /**
   * Remplace le contenu d'un brouillon, montants recalculés compris.
   *
   * @throws {ManualQuoteNotDraftError} @throws {ManualQuoteEntityChangedError}
   * @throws {ManualQuoteValidityPastError}
   */
  revise(content: ManualQuoteContent, at: Date, today: string): void {
    this.assertRevisable(content.legalEntityId);
    assertContent(content, today);
    this.state = {
      ...this.state,
      ...content,
      revision: this.state.revision + 1,
      updatedAt: at,
    };
  }

  /**
   * Envoyé : le devis ne se modifie plus. En envoi automatique, l'e-mail est
   * demandé du même geste.
   *
   * @throws {ManualQuoteNotDraftError} @throws {ManualQuoteValidityPastError}
   */
  send(at: Date, today: string, noticeAutomatic: boolean): void {
    this.assertDraft();
    if (this.state.validUntil < today) {
      throw new ManualQuoteValidityPastError(this.state.validUntil, today);
    }
    this.state = {
      ...this.state,
      state: "sent",
      sentAt: at,
      updatedAt: at,
      noticeRequestedAt: noticeAutomatic ? at : null,
    };
  }

  /**
   * « Envoyer le devis » : l'e-mail d'un devis envoyé en envoi manuel.
   *
   * @throws {ManualQuoteStillDraftError} @throws {ManualQuoteClosedError}
   * @throws {ManualQuoteExpiredError} @throws {ManualQuoteNoticeAlreadyRequestedError}
   */
  requestNotice(at: Date, today: string): void {
    this.assertOpen(today);
    if (this.state.noticeRequestedAt !== null) {
      throw new ManualQuoteNoticeAlreadyRequestedError(this.state.number);
    }
    this.state = { ...this.state, noticeRequestedAt: at, updatedAt: at };
  }

  /**
   * Le client a refusé.
   *
   * @throws {ManualQuoteDeclineReasonMissingError} @throws {ManualQuoteStillDraftError}
   * @throws {ManualQuoteClosedError} @throws {ManualQuoteExpiredError}
   */
  decline(reason: string, at: Date, today: string): void {
    this.assertOpen(today);
    const trimmed = reason.trim();
    if (trimmed === "") {
      throw new ManualQuoteDeclineReasonMissingError(this.state.number);
    }
    if (trimmed.length > REASON_MAX) {
      throw new InvalidManualInvoicingReferenceError(
        "motif du refus",
        `${String(REASON_MAX)} caractères au plus.`,
      );
    }
    this.state = {
      ...this.state,
      state: "declined",
      declineReason: trimmed,
      closedAt: at,
      updatedAt: at,
    };
  }

  /**
   * L'exemplaire signé arrive, ou remplace le précédent. Un devis expiré ou
   * déjà facturé le reçoit encore : la signature peut arriver après coup. Un
   * brouillon signé a été remis au client : il se fige, `sent`, sans e-mail.
   *
   * @throws {ManualQuoteSignedAfterDeclineError} @throws {ManualQuoteValidityPastError}
   */
  receiveSigned(signed: SignedManualQuote, today: string): void {
    if (this.state.state === "declined") {
      throw new ManualQuoteSignedAfterDeclineError(this.state.number);
    }
    if (this.state.state === "draft") {
      this.send(signed.receivedAt, today, false);
    }
    this.state = { ...this.state, signed, updatedAt: signed.receivedAt };
  }

  /**
   * Juge que le devis peut être facturé, AVANT que la facture ne prenne son
   * numéro : un refus ne coûte alors aucun rang. Un brouillon passe en facture
   * sans être envoyé (décidé par Hugo le 2026-12-29).
   *
   * @throws {ManualQuoteClosedError} @throws {ManualQuoteExpiredError}
   */
  assertInvoiceable(today: string): void {
    const { state, number, validUntil } = this.state;
    if (state !== "draft") {
      this.assertOpen(today);
      return;
    }
    if (validUntil < today) {
      throw new ManualQuoteExpiredError(number, validUntil);
    }
  }

  /**
   * Facturé : la facture émise de ses montants, une seule (`invoice_id` unique).
   * D'un brouillon, `sentAt` prend l'instant du geste — la base ne l'admet
   * absent que d'un brouillon (`manual_quote_sent_once`) — et aucun e-mail de
   * devis n'est demandé.
   *
   * @throws {ManualQuoteClosedError} @throws {ManualQuoteExpiredError}
   */
  markInvoiced(invoiceId: string, at: Date, today: string): void {
    this.assertInvoiceable(today);
    this.state = {
      ...this.state,
      state: "invoiced",
      invoiceId,
      sentAt: this.state.sentAt ?? at,
      closedAt: at,
      updatedAt: at,
    };
  }

  private assertDraft(): void {
    if (this.state.state !== "draft") {
      throw new ManualQuoteNotDraftError(this.state.number);
    }
  }

  /** Envoyé, ni facturé, ni refusé, ni expiré. */
  private assertOpen(today: string): void {
    const { state, number, validUntil } = this.state;
    if (state === "draft") {
      throw new ManualQuoteStillDraftError(number);
    }
    if (state === "invoiced" || state === "declined") {
      throw new ManualQuoteClosedError(number, state);
    }
    if (validUntil < today) {
      throw new ManualQuoteExpiredError(number, validUntil);
    }
  }
}

/** Ce qu'un contenu de devis doit tenir, à la création comme à la modification. */
function assertContent(content: ManualQuoteContent, today: string): void {
  if (content.validUntil < today) {
    throw new ManualQuoteValidityPastError(content.validUntil, today);
  }
  if (content.deliveredUntil < content.deliveredOn) {
    throw new InvalidManualInvoicingReferenceError(
      "période de livraison",
      "la fin de la livraison précède son début : corriger les deux dates.",
    );
  }
  if (content.buyerName.trim() === "") {
    throw new InvalidManualInvoicingReferenceError("acheteur", "un devis nomme son acheteur.");
  }
  if (content.amounts.lines.length === 0) {
    throw new InvalidManualInvoicingReferenceError("lignes", "un devis porte au moins une ligne.");
  }
}
