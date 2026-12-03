import type { InvoiceVatBreakdown } from "@lfd/money";

import {
  InvalidInvoiceError,
  InvoiceDocumentAlreadyAttachedError,
} from "../errors/invoice-errors.js";
import type { InvoiceSellerFacts } from "../services/invoice-issuance-blockers.js";
import type { InvoiceSettlementKind } from "../services/public-payer-means-blocker.js";
import type { PayerCommitmentRequirement } from "../services/public-commitment-blocker.js";
import type { InvoiceBudgetCommitment } from "../value-objects/invoice-budget-commitment.js";
import { InvoiceNumber } from "../value-objects/invoice-number.js";
import {
  assertPaymentMeans,
  assertTransferPayee,
  assertPrepayment,
  assertSha256,
  assertTotals,
  assertWithinCorrected,
} from "./invoice-invariants.js";
import {
  assertCorrectable,
  assertDates,
  assertIssuedOrders,
  assertOrders,
  assertOrdersPretax,
  creditedOrdersOf,
} from "./invoice-shape.js";
import { assertDocumentLines, assertStoredLines } from "./invoice-document-invariants.js";
import type { InvoiceDocumentLine } from "./invoice-document.types.js";
import type { GuardedOrderReferences } from "../services/guarded-order-references.js";
import { distinctDeliveryAddress, issuableParties } from "./invoice-parties.js";
import {
  BANK_CARD,
  COMMERCIAL_INVOICE,
  CREDIT_NOTE,
  SEPA_CREDIT_TRANSFER,
  INVOICE_BODY_V2,
  type InvoiceBuyer,
  type InvoiceOrderReference,
  type InvoicePaymentMeans,
  type InvoicePrepayment,
  type InvoiceSeller,
  type InvoiceState,
} from "./invoice.types.js";

/** Ce que l'émission d'une facture (380) reçoit — tout calculé, rien recalculé ici. */
export interface IssueInvoiceInput {
  readonly id: string;
  /** Attribué par le compteur de l'entité (E2), dans la transaction de l'émission. */
  readonly number: InvoiceNumber;
  readonly issuedOn: string;
  readonly dueOn: string;
  /** `LegalEntity.invoiceSellerFacts()` — ce que les refus jugent ; `null` = aucune entité. */
  readonly sellerFacts: InvoiceSellerFacts | null;
  readonly seller: InvoiceSeller;
  /** Le payeur légal ; `null` = absent de l'annuaire. */
  readonly buyer: InvoiceBuyer | null;
  readonly deliveryAddressLines: readonly string[] | null;
  /** Les bons cités, leurs gardes jugées sur le chemin de l'émetteur (`guardOrders`). */
  readonly orders: GuardedOrderReferences;
  /** Les lignes du corps v2, composées par l'émetteur (`invoice-document-lines.ts`). */
  readonly lines: readonly InvoiceDocumentLine[];
  readonly vat: InvoiceVatBreakdown;
  /** Le mandat effectif du payeur (BG-16) ; `null` s'il n'y en a pas un seul. */
  readonly paymentMeans: InvoicePaymentMeans | null;
  /**
   * Ce qui est déjà payé (BT-113) — la facture carte, acquittée (E5a) ;
   * `null` pour la facture du mois. Exige le moyen « carte », et lui seul.
   */
  readonly prepayment: InvoicePrepayment | null;
  /**
   * L'engagement budgétaire de la facture (P2) — celui de tous ses bons, la
   * facture étant découpée par engagement. Absent ou `null` : aucun.
   */
  readonly budgetCommitment?: InvoiceBudgetCommitment | null;
  /** Ce que la fiche Chorus du payeur exige (E7) ; absent ou `null` : rien. */
  readonly commitmentRequirement?: PayerCommitmentRequirement | null;
}

/** Ce que l'émission d'un avoir (381) reçoit. */
export interface IssueCreditNoteInput {
  readonly id: string;
  readonly number: InvoiceNumber;
  readonly issuedOn: string;
  readonly corrected: Invoice;
  /** Les avoirs DÉJÀ émis sur la même facture : le plafond est ce qui reste. */
  readonly priorCreditNotes: readonly Invoice[];
  /** Les bons visés, parmi ceux de la facture ; vide pour un geste global. */
  readonly orders: readonly InvoiceOrderReference[];
  readonly lines: readonly InvoiceDocumentLine[];
  readonly vat: InvoiceVatBreakdown;
}

/**
 * **La facture émise** — 380, ou l'avoir 381 qui en corrige une (plan
 * `documentation/comptabilite/facturation/facture-emise.md`).
 *
 * Une pièce, pas un dossier : AUCUNE méthode ne touche aux montants, aux
 * lignes ni aux parties. Une erreur se corrige par un avoir, jamais en
 * défaisant la facture. Seul le document rendu (§ 6) s'attache, une fois.
 *
 * 🔴 **Pas de statut de paiement.** « Prélevée », « rejetée », « réglée »
 * vivent dans le suivi d'encaissement : un rejet bancaire n'efface pas une
 * vente.
 */
export class Invoice {
  private constructor(
    private readonly state: InvoiceState,
    private documentKeyValue: string | null,
    private documentSha256Value: string | null,
  ) {}

  /**
   * Émet une facture. Les parties et les bons sont jugés par
   * `invoiceIssuanceBlockers` et `orderDeliveryBlockers` AVANT tout le reste :
   * un manque se dit en premier, et en entier.
   *
   * @throws {InvoiceIssuanceBlockedError} un manque nommé (vendeur, préfixe,
   *         mentions, acheteur, bon sans date de livraison).
   * @throws {InvalidInvoiceError} date, ligne ou bon mal formé.
   * @throws {InvoiceTotalsMismatchError} la ventilation ne se recompose pas.
   * @throws {InvoiceOrdersPretaxMismatchError} les HT des bons ne font pas la base imposable.
   * @throws {InvoiceAssemblyError} numéro d'une autre année que l'émission, ou
   *         d'un autre préfixe que l'entité.
   */
  static issue(input: IssueInvoiceInput): Invoice {
    const number = input.number.value;
    const legalEntityId = input.seller.legalEntityId;
    const commitment = input.budgetCommitment ?? null;
    const parties = issuableParties(
      input.number,
      input.sellerFacts,
      input.seller,
      input.buyer,
      input.orders,
      settlementKindOf(input.paymentMeans),
      { requirement: input.commitmentRequirement ?? null, commitment },
    );
    const orders = input.orders.references;
    assertDates(input.number, input.issuedOn, input.dueOn);
    assertIssuedOrders(orders);
    assertDocumentLines(input.lines);
    assertTotals(number, input.lines, input.vat);
    assertOrdersPretax(number, orders, input.vat);
    assertPaymentMeans(input.paymentMeans);
    assertTransferPayee(input.paymentMeans, input.seller.creditorIban);
    assertPrepayment(number, input.issuedOn, input.paymentMeans, input.prepayment, input.vat);
    return new Invoice(
      {
        bodyVersion: INVOICE_BODY_V2,
        id: input.id,
        number,
        type: COMMERCIAL_INVOICE,
        correctedInvoiceId: null,
        correctedInvoiceNumber: null,
        legalEntityId,
        issuedOn: input.issuedOn,
        dueOn: input.dueOn,
        ...parties,
        deliveryAddressLines: distinctDeliveryAddress(parties.buyer, input.deliveryAddressLines),
        orders: [...orders],
        lines: [...input.lines],
        vat: input.vat,
        paymentMeans: input.paymentMeans,
        prepayment: input.prepayment,
        budgetCommitment: commitment,
        documentKey: null,
        documentSha256: null,
      },
      null,
      null,
    );
  }

  /**
   * Émet un avoir sur une facture : mêmes parties et mentions que la facture
   * corrigée, montants positifs (le sens est porté par le type 381), et rien
   * au-delà de ce qui reste à corriger, taux par taux.
   *
   * @throws {InvalidCreditNoteError} corrige un avoir, ou daté avant la facture.
   * @throws {CreditNoteExceedsInvoiceError} dépasse la facture sur un taux.
   */
  static creditNote(input: IssueCreditNoteInput): Invoice {
    const corrected = input.corrected.state;
    const number = input.number.value;
    assertCorrectable(corrected, {
      number: input.number,
      issuedOn: input.issuedOn,
      priorCorrectedIds: input.priorCreditNotes.map((note) => note.state.correctedInvoiceId),
      orders: input.orders,
    });
    assertDates(input.number, input.issuedOn, null);
    assertOrders(input.orders);
    assertDocumentLines(input.lines);
    assertTotals(number, input.lines, input.vat);
    const prior = input.priorCreditNotes.map((note) => note.state.vat);
    assertWithinCorrected(corrected.number, corrected.vat, prior, input.vat);
    const { bodyVersion: _version, lines: _lines, ...head } = corrected;
    return new Invoice(
      {
        ...head,
        bodyVersion: INVOICE_BODY_V2,
        id: input.id,
        number,
        type: CREDIT_NOTE,
        correctedInvoiceId: corrected.id,
        correctedInvoiceNumber: corrected.number,
        issuedOn: input.issuedOn,
        dueOn: null,
        // Un avoir n'appelle aucun paiement : il n'en dit pas le moyen, ni
        // ce qui aurait été payé.
        paymentMeans: null,
        prepayment: null,
        // Les bons repris, sans la livraison offerte : un avoir ne la cite pas.
        orders: creditedOrdersOf(input.orders),
        lines: [...input.lines],
        vat: input.vat,
        documentKey: null,
        documentSha256: null,
      },
      null,
      null,
    );
  }

  /**
   * Relit une pièce persistée (E2), en v1 ou en v2. Revalide la forme et les totaux ; ne
   * rejuge PAS les parties — une facture émise reste émise même si la fiche
   * du client a perdu son SIREN depuis.
   */
  static restore(state: InvoiceState): Invoice {
    const number = InvoiceNumber.parse(state.number);
    assertDates(number, state.issuedOn, state.dueOn);
    assertStoredLines(state);
    assertTotals(state.number, state.lines, state.vat);
    assertPaymentMeans(state.paymentMeans);
    assertPrepayment(state.number, state.issuedOn, state.paymentMeans, state.prepayment, state.vat);
    if (state.documentSha256 !== null) {
      assertSha256(state.documentSha256);
    }
    return new Invoice(state, state.documentKey, state.documentSha256);
  }

  /**
   * Attache le document rendu (Factur-X) — une seule fois, et c'est tout ce
   * qu'une facture émise accepte encore.
   *
   * @throws {InvoiceDocumentAlreadyAttachedError} déjà attaché.
   * @throws {InvalidInvoiceError} clé vide ou empreinte mal formée.
   */
  attachDocument(key: string, sha256: string): void {
    if (this.documentKeyValue !== null) {
      throw new InvoiceDocumentAlreadyAttachedError(this.state.number);
    }
    if (key.trim() === "") {
      throw new InvalidInvoiceError("clé du document", "clé de stockage vide");
    }
    assertSha256(sha256);
    this.documentKeyValue = key;
    this.documentSha256Value = sha256;
  }

  get id(): string {
    return this.state.id;
  }

  get number(): string {
    return this.state.number;
  }

  get isCreditNote(): boolean {
    return this.state.type === CREDIT_NOTE;
  }

  get totalHtCents(): number {
    return this.state.vat.taxableBaseCents;
  }

  get totalVatCents(): number {
    return this.state.vat.vatCents;
  }

  get totalTtcCents(): number {
    return this.state.vat.totalCents;
  }

  /** Acquittée à l'émission (E5a) : une facture carte. */
  get isPrepaid(): boolean {
    return this.state.prepayment !== null;
  }

  /** La forme persistée — l'adaptateur (E2) et le rendu Factur-X (E3a) la lisent, rien d'autre. */
  toState(): InvoiceState {
    return {
      ...this.state,
      documentKey: this.documentKeyValue,
      documentSha256: this.documentSha256Value,
    };
  }
}

/** Ce que le filet du payeur public lit du moyen de la facture. */
function settlementKindOf(means: InvoicePaymentMeans | null): InvoiceSettlementKind {
  if (means?.code === SEPA_CREDIT_TRANSFER) {
    return "transfer";
  }
  return means?.code === BANK_CARD ? "card" : "other";
}
