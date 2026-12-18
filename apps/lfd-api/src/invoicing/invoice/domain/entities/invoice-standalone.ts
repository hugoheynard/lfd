import { settlementKindOf } from "../services/invoice-request-refusals.js";
import { IssuingApplication } from "../value-objects/issuing-application.js";
import { assertDocumentBodyV3 } from "../../../documents/domain/entities/invoice-document-invariants.js";
import type { IssueStandaloneInvoiceInput } from "./invoice-inputs.js";
import {
  assertNothingDueAtIssue,
  assertPaymentMeans,
  assertTotals,
  assertTransferPayee,
} from "./invoice-invariants.js";
import { assertCardToPayDue, assertPrepayment } from "./invoice-prepayment.js";
import { distinctDeliveryAddress, issuableParties } from "./invoice-parties.js";
import { assertDates, assertDeliveryPeriod } from "./invoice-shape.js";
import { COMMERCIAL_INVOICE, INVOICE_BODY_V3, type InvoiceStateV3 } from "./invoice.types.js";

/**
 * **L'état d'une facture (380) émise sans bon** (`plan-facture-libre.md`,
 * § 2.12), jugé par les mêmes gardes que `Invoice.issue` — parties d'abord,
 * puis dates, rien à payer, lignes, totaux, moyen, compte créditeur,
 * déjà payé —, sauf les deux gardes des bons : aucun bon à exiger, aucun HT
 * de bon à recomposer. Aucun autre appelant que `Invoice.issueStandalone`,
 * qui seul construit l'agrégat ; sorti d'`invoice.ts` pour qu'il reste sous
 * 300 lignes.
 *
 * @throws {InvoiceRequestRefusedError} un manque, par codes.
 * @throws {InvalidInvoiceError} date, ligne, groupe ou motif mal formé.
 * @throws {InvoiceTotalsMismatchError} la ventilation ne se recompose pas.
 * @throws {InvoiceAssemblyError} numéro d'une autre année ou d'un autre préfixe.
 */
export function standaloneInvoiceState(input: IssueStandaloneInvoiceInput): InvoiceStateV3 {
  const number = input.number.value;
  const commitment = input.budgetCommitment ?? null;
  const nothingDue = input.nothingDue ?? false;
  const parties = issuableParties(
    input.number,
    input.sellerFacts,
    input.seller,
    input.buyer,
    [],
    settlementKindOf(input.paymentMeans, nothingDue, input.prepayment !== null),
    { requirement: input.commitmentRequirement ?? null, commitment },
    input.buyerKind,
  );
  assertDates(input.number, input.issuedOn, input.dueOn);
  assertDeliveryPeriod(input.deliveryPeriod);
  assertNothingDueAtIssue(number, { ...input, nothingDue }, input.vat);
  assertDocumentBodyV3(input.lines, input.allowanceChargeReasons, input.vat);
  assertTotals(number, input.lines, input.vat);
  assertPaymentMeans(input.paymentMeans);
  assertTransferPayee(input.paymentMeans, input.seller.creditorIban);
  assertPrepayment(number, input.issuedOn, input.paymentMeans, input.prepayment, input.vat);
  assertCardToPayDue(number, input);
  return {
    bodyVersion: INVOICE_BODY_V3,
    id: input.id,
    number,
    type: COMMERCIAL_INVOICE,
    correctedInvoiceId: null,
    correctedInvoiceNumber: null,
    legalEntityId: input.seller.legalEntityId,
    issuingApplication: IssuingApplication.of(input.issuingApplication).value,
    buyerKind: input.buyerKind,
    issuedOn: input.issuedOn,
    dueOn: input.dueOn,
    ...parties,
    deliveryAddressLines: distinctDeliveryAddress(parties.buyer, input.deliveryAddressLines),
    orders: [],
    lines: [...input.lines],
    allowanceChargeReasons: [...input.allowanceChargeReasons],
    deliveryPeriod: { start: input.deliveryPeriod.start, end: input.deliveryPeriod.end },
    vat: input.vat,
    paymentMeans: input.paymentMeans,
    nothingDue,
    prepayment: input.prepayment,
    budgetCommitment: commitment,
    documentKey: null,
    documentSha256: null,
  };
}
