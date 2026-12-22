import type { InvoiceVatBreakdown } from "@lfd/money";
import { Injectable } from "@nestjs/common";

import {
  COMPANY_BUYER_KIND,
  type Invoice,
  type InvoiceBuyerKind,
} from "../../../../invoicing/channels/body/index.js";
import {
  StandaloneCreditNotes,
  type InvoiceRequest,
  type StandaloneCreditNoteRequest,
  type StandaloneInvoiceRequest,
} from "../../../../invoicing/channels/requests/index.js";
import { InvoiceOrderLinks } from "../../domain/ports/invoice-order-links.js";
import { referenceOf, type CitedOrder } from "../../domain/services/guarded-order-references.js";
import type {
  ApplicationInvoiceRequest,
  OrderInvoiceRequest,
} from "../../domain/services/invoice-from-dossier.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "../../domain/services/issuing-application.js";
import {
  CreditNoteRequestRefusedError,
  type CreditNoteRefusalCode,
} from "../../../../invoicing/channels/requests/index.js";
import { translatedRefusal } from "../../domain/services/invoice-refusal-translation.js";
import { Invoices } from "../../../../invoicing/channels/requests/invoices.js";
import {
  IssuanceReadiness,
  type IssuanceReadinessQuery,
} from "../../../../invoicing/channels/readings/issuance-readiness.js";
import type { InvoiceRequestRefusal } from "../../../../invoicing/channels/requests/index.js";
import { NothingDueRecording } from "./nothing-due-recording.js";

/**
 * Ce que l'émission fait de l'encaissement de ses bons : `account` — une
 * facture au compte, dont les bons à montant facturable nul reçoivent leur
 * ligne `nothing_due` ; `none` — une facture déjà réglée (la carte), qui
 * n'écrit rien.
 */
export type InvoiceCollection = "account" | "none";

/** Pourquoi un remboursement réussi reste sans avoir — et qu'un humain doit le voir. */
export type RefundNotCreditedReason = "account_invoice" | "exceeds_invoice";

/** Le signal d'aujourd'hui, pour chaque code de refus de l'avoir. */
const REASON_OF_REFUSAL: Readonly<Record<CreditNoteRefusalCode, RefundNotCreditedReason>> = {
  credit_not_prepaid: "account_invoice",
  credit_exceeds_remaining: "exceeds_invoice",
};

/** L'avoir d'un remboursement : la facture corrigée, ses avoirs déjà émis, le montant TTC. */
export interface OrderCreditNoteRequest {
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly corrected: Invoice;
  /** Relus dans la transaction de l'appelant, ceux qu'il vient d'émettre compris. */
  readonly priorCreditNotes: readonly Invoice[];
  /** Les bons de la facture que l'avoir reprend, avec leur commande. */
  readonly orders: readonly CitedOrder[];
  readonly amountCents: number;
  /**
   * La part de la facture que l'avoir ventile, nette de ses avoirs — celle
   * d'une commande sur une facture regroupée ; absente : toute la facture.
   */
  readonly part?: InvoiceVatBreakdown;
}

/** Un avoir émis, ou le signal qui dit pourquoi il ne l'a pas été. */
export type OrderCreditNoteOutcome =
  | { readonly kind: "credited"; readonly creditNote: Invoice }
  | { readonly kind: "not_credited"; readonly reason: RefundNotCreditedReason };

/**
 * **La seule porte par laquelle l'application demande une pièce**
 * (`documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 2.2).
 * Aucune autre classe n'injecte l'émetteur : un test d'architecture le tient
 * (`__tests__/order-invoice-requests-door.spec.ts`).
 *
 * - **Une facture** se construit sur des `GuardedOrderReferences` : ses bons
 *   ont été jugés par les gardes de leur chemin (`guardOrders`), et
 *   l'émission dit leurs manques avec ceux du vendeur et de l'acheteur.
 * - **Un avoir** ne passe pas par les gardes, comme il ne l'a jamais fait.
 *   L'émission le refuse par code avant de prendre un numéro, et le refus
 *   devient le signal du rapprochement : la boucle de l'appelant continue.
 * - **L'application émettrice** est posée ici, à `lafoliecoffee`, sur toute
 *   demande de facture ; un avoir hérite de celle de la facture corrigée.
 * - **La facture d'une vente à un particulier** a sa propre demande
 *   (`invoiceIndividual`) : elle cite sa commande comme une facture carte, mais
 *   pour un acheteur ponctuel. Aucun chemin automatique ne l'appelle.
 *
 * Elle s'exécute dans l'unité de travail de l'appelant (l'émetteur la
 * rejoint).
 */
@Injectable()
export class OrderInvoiceRequests {
  constructor(
    private readonly issuer: Invoices,
    private readonly links: InvoiceOrderLinks,
    private readonly readiness: IssuanceReadiness,
    private readonly nothingDue: NothingDueRecording,
    private readonly standaloneCredits: StandaloneCreditNotes,
  ) {}

  /**
   * Ce qui manque aux parties d'une demande, sans émettre : ce que la
   * constitution réunit aux refus de ses gardes de bons (§ 3.5, point 2).
   */
  refusalsOf(query: IssuanceReadinessQuery): Promise<readonly InvoiceRequestRefusal[]> {
    return this.readiness.refusalsOf(query);
  }

  /**
   * Juge une demande de facture sans rien écrire — ce que la facture carte
   * fait avant de prendre un numéro, pour ranger un refus au lieu de le lever.
   *
   * @throws {InvoiceIssuanceBlockedError} un refus de l'émission, dit avec ses phrases.
   */
  async check(request: ApplicationInvoiceRequest): Promise<void> {
    try {
      await this.issuer.check(issuedByThisApplication(request));
    } catch (error: unknown) {
      throw translatedRefusal(error);
    }
  }

  /**
   * Émet la facture, lie ses bons, et — au compte — écrit la ligne
   * `nothing_due` de chaque bon à montant facturable nul, dans la même
   * transaction (voir `commandes-a-zero-et-offertes.md`, § 3). Jamais
   * par `links.link`, que l'avoir emprunte aussi.
   *
   * @throws {InvoiceIssuanceBlockedError} un refus de l'émission, dit avec ses
   *         phrases (`translatedRefusal`) — sans numéro consommé.
   * @throws {OrderCollectionTransitionError} un bon à zéro dont la ligne est
   *         engagée : l'émission entière est défaite.
   */
  async invoice(request: OrderInvoiceRequest, collection: InvoiceCollection): Promise<Invoice> {
    let invoice: Invoice;
    try {
      invoice = await this.issuer.issue(issuedByThisApplication(request.invoice));
    } catch (error: unknown) {
      throw translatedRefusal(error);
    }
    await this.links.link(invoice, request.cited);
    if (collection === "account") {
      await this.nothingDue.record(request.cited.map((order) => order.orderId));
    }
    return invoice;
  }

  /**
   * Juge la facture d'une vente à un particulier sans rien écrire : les
   * parties, les montants, et son XML complet, dont la TVA est reprise de la
   * vente.
   *
   * @throws {InvoiceIssuanceBlockedError} un refus de l'émission, dit avec ses phrases.
   * @throws {InvoiceXmlInconsistentError} le XML ne tient pas.
   */
  async checkIndividual(request: ApplicationInvoiceRequest): Promise<void> {
    try {
      await this.issuer.check(issuedByThisApplication(request, INDIVIDUAL_BUYER_KIND));
    } catch (error: unknown) {
      throw translatedRefusal(error);
    }
  }

  /**
   * Émet la facture d'une vente à un particulier et lie sa commande : c'est par
   * ce lien que le rapprochement des remboursements lui donne ses avoirs. Déjà
   * réglée par carte : aucune ligne d'encaissement.
   *
   * @throws ce que {@link checkIndividual} refuse — sans numéro consommé.
   */
  async invoiceIndividual(request: OrderInvoiceRequest): Promise<Invoice> {
    let invoice: Invoice;
    try {
      invoice = await this.issuer.issue(
        issuedByThisApplication(request.invoice, INDIVIDUAL_BUYER_KIND),
      );
    } catch (error: unknown) {
      throw translatedRefusal(error);
    }
    await this.links.link(invoice, request.cited);
    return invoice;
  }

  /**
   * Émet une facture **sans bon** — la facture libre
   * (`plan-facture-libre.md`, § 2.12) —, vendue par La Folie Coffee. La sorte
   * d'acheteur est celle de l'appelant : une société, ou un acheteur
   * ponctuel. Aucun bon à lier, aucune ligne `nothing_due` à écrire.
   *
   * @throws {InvoiceIssuanceBlockedError} un refus de l'émission, dit avec ses
   *         phrases — sans numéro consommé.
   */
  async issueStandalone(
    request: Omit<StandaloneInvoiceRequest, "issuingApplication">,
  ): Promise<Invoice> {
    try {
      return await this.issuer.issueStandalone({
        ...request,
        issuingApplication: LAFOLIECOFFEE_ISSUING_APPLICATION,
      });
    } catch (error: unknown) {
      throw translatedRefusal(error);
    }
  }

  /**
   * Émet l'avoir d'une facture **sans bon** — la facture libre
   * (`plan-facture-libre.md`, § 2.6 bis) : aucun bon à lier. Ses refus
   * restent des codes : le geste qui le demande les dit dans ses mots.
   *
   * @throws {StandaloneCreditNoteRefusedError} par code.
   */
  creditStandalone(request: StandaloneCreditNoteRequest): Promise<Invoice> {
    return this.standaloneCredits.credit(request);
  }

  /** @throws ce que l'émission refuse d'autre que les deux codes de l'avoir. */
  async creditNote(request: OrderCreditNoteRequest): Promise<OrderCreditNoteOutcome> {
    try {
      const creditNote = await this.issuer.credit({
        ...request,
        orders: request.orders.map(referenceOf),
      });
      await this.links.link(creditNote, request.orders);
      return { kind: "credited", creditNote };
    } catch (error: unknown) {
      if (error instanceof CreditNoteRequestRefusedError) {
        return { kind: "not_credited", reason: REASON_OF_REFUSAL[error.refusal] };
      }
      throw error;
    }
  }
}

/** L'acheteur d'une vente à un particulier. */
const INDIVIDUAL_BUYER_KIND = "one_off_person" satisfies InvoiceBuyerKind;

/**
 * La demande telle que l'émetteur la reçoit : vendue par La Folie Coffee, à
 * une société de l'annuaire, sauf la facture d'une vente à un particulier.
 */
function issuedByThisApplication(
  request: ApplicationInvoiceRequest,
  buyerKind: InvoiceBuyerKind = COMPANY_BUYER_KIND,
): InvoiceRequest {
  return {
    ...request,
    issuingApplication: LAFOLIECOFFEE_ISSUING_APPLICATION,
    buyerKind,
  };
}
