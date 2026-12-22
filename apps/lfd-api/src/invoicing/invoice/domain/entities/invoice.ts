import {
  InvalidInvoiceError,
  InvoiceDocumentAlreadyAttachedError,
} from "../errors/invoice-errors.js";
import { settlementKindOf } from "../services/invoice-request-refusals.js";
import { InvoiceNumber } from "../../../numbering/domain/value-objects/invoice-number.js";
import { IssuingApplication } from "../value-objects/issuing-application.js";
import type {
  IssueCreditNoteInput,
  IssueInvoiceInput,
  IssueStandaloneCreditNoteInput,
  IssueStandaloneInvoiceInput,
} from "./invoice-inputs.js";
import { standaloneInvoiceState } from "./invoice-standalone.js";
import { standaloneCreditNoteState } from "./invoice-standalone-credit-note.js";
import {
  assertNothingDueAtIssue,
  assertNothingDueShape,
  assertPaymentMeans,
  assertTransferPayee,
  assertSha256,
  assertTotals,
  assertWithinCorrected,
} from "./invoice-invariants.js";
import { amountDueCents, assertCardToPayDue, assertPrepayment } from "./invoice-prepayment.js";
import {
  assertBillingPeriod,
  assertCorrectable,
  assertDates,
  assertIssuedOrders,
  assertOrders,
  assertOrdersPretax,
  creditedOrdersOf,
} from "./invoice-shape.js";
import {
  assertDocumentLines,
  assertStoredLines,
} from "../../../documents/domain/entities/invoice-document-invariants.js";
import { distinctDeliveryAddress, issuableParties } from "./invoice-parties.js";
import {
  BANK_CARD,
  COMMERCIAL_INVOICE,
  CREDIT_NOTE,
  INVOICE_BODY_V2,
  invoiceHeadOf,
  type InvoiceState,
} from "./invoice.types.js";

export type {
  IssueCreditNoteInput,
  IssueInvoiceInput,
  IssueStandaloneCreditNoteInput,
  IssueStandaloneInvoiceInput,
} from "./invoice-inputs.js";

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
   * Émet une facture. Les parties sont jugées par `partyRefusals` AVANT tout
   * le reste — les gardes de bons l'ont été par l'application : un manque se
   * dit en premier, et en entier.
   *
   * @throws {InvoiceRequestRefusedError} un manque, par code (vendeur, préfixe,
   *         mentions, acheteur, payeur public).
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
      input.orders.map((order) => order.reference),
      settlementKindOf(input.paymentMeans, input.nothingDue ?? false, input.prepayment !== null),
      { requirement: input.commitmentRequirement ?? null, commitment },
      input.buyerKind,
    );
    const orders = input.orders;
    const nothingDue = input.nothingDue ?? false;
    assertDates(input.number, input.issuedOn, input.dueOn);
    assertBillingPeriod(input.billingPeriod);
    assertNothingDueAtIssue(number, { ...input, nothingDue }, input.vat);
    assertIssuedOrders(orders);
    assertDocumentLines(input.lines);
    assertTotals(number, input.lines, input.vat);
    assertOrdersPretax(number, orders, input.vat);
    assertPaymentMeans(input.paymentMeans);
    assertTransferPayee(input.paymentMeans, input.seller.creditorIban);
    assertPrepayment(number, input.issuedOn, input.paymentMeans, input.prepayment, input.vat);
    assertCardToPayDue(number, input);
    return new Invoice(
      {
        bodyVersion: INVOICE_BODY_V2,
        id: input.id,
        number,
        type: COMMERCIAL_INVOICE,
        correctedInvoiceId: null,
        correctedInvoiceNumber: null,
        legalEntityId,
        issuingApplication: IssuingApplication.of(input.issuingApplication).value,
        buyerKind: input.buyerKind,
        issuedOn: input.issuedOn,
        dueOn: input.dueOn,
        ...parties,
        deliveryAddressLines: distinctDeliveryAddress(parties.buyer, input.deliveryAddressLines),
        orders: [...orders],
        ...(input.billingPeriod === undefined ? {} : { billingPeriod: input.billingPeriod }),
        lines: [...input.lines],
        vat: input.vat,
        paymentMeans: input.paymentMeans,
        nothingDue,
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
   * Émet une facture (380) **sans bon** (`plan-facture-libre.md`, § 2.12),
   * au corps v3 : ni BT-13 ni bon de livraison, donc ni la garde « au moins
   * un bon » ni l'égalité des HT des bons. Les autres gardes de `issue`
   * tiennent (`standaloneInvoiceState`, qui dit ce qu'il lève).
   */
  static issueStandalone(input: IssueStandaloneInvoiceInput): Invoice {
    return new Invoice(standaloneInvoiceState(input), null, null);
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
    assertWithinCorrected(corrected, prior, input.vat);
    // La tête recopiée porte l'application de la facture corrigée : un avoir
    // est vendu par qui a vendu la facture, la demande ne la porte pas.
    const head = invoiceHeadOf(corrected);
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
        nothingDue: false,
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

  /** L'avoir d'une facture sans bon, au corps v3 (`standaloneCreditNoteState` dit ce qu'il lève). */
  static standaloneCreditNote(input: IssueStandaloneCreditNoteInput): Invoice {
    return new Invoice(standaloneCreditNoteState(input), null, null);
  }

  /**
   * Relit une pièce persistée (E2), au corps v2 ou v3. Revalide la forme et les totaux ; ne
   * rejuge PAS les parties — une facture émise reste émise même si la fiche
   * du client a perdu son SIREN depuis.
   */
  static restore(state: InvoiceState): Invoice {
    const number = InvoiceNumber.parse(state.number);
    assertDates(number, state.issuedOn, state.dueOn);
    assertBillingPeriod(state.billingPeriod);
    assertStoredLines(state);
    assertTotals(state.number, state.lines, state.vat);
    assertPaymentMeans(state.paymentMeans);
    assertNothingDueShape(state.number, state, state.vat);
    assertPrepayment(state.number, state.issuedOn, state.paymentMeans, state.prepayment, state.vat);
    assertCardToPayDue(state.number, state);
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

  /** Rien à payer : une facture à total nul, sans échéance ni moyen. */
  get isNothingDue(): boolean {
    return this.state.nothingDue;
  }

  /** Acquittée à l'émission (E5a) : une facture carte. */
  get isPrepaid(): boolean {
    return this.state.prepayment !== null;
  }

  /**
   * **Acquittée** : payée par carte à la commande, en entier — moyen figé
   * carte ET déjà payé égal au TTC arrondi (BT-114) : rien n'est dû. Le
   * paiement est un fait bancaire, pas une déclaration : ni le bureau ni le
   * récap ne peuvent la dire impayée, un
   * remboursement passe par un avoir. Une facture au moyen carte prépayée en
   * partie n'est pas acquittée : son reste se déclare comme les autres.
   */
  get isAcquitted(): boolean {
    return (
      this.state.paymentMeans?.code === BANK_CARD &&
      this.state.prepayment !== null &&
      amountDueCents(this.state) === 0
    );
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
