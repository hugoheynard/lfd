import type { InvoiceVatCategory, InvoiceVatPart } from "@lfd/money";

import {
  mandateReferenceOf,
  SEPA_CREDIT_TRANSFER,
  type InvoiceHead,
} from "../../../invoice/domain/entities/invoice.types.js";
import { centsAmount, dateElement, ratePercent, textElement } from "./facturx-format.js";
import { dueFactsOf, paymentTermsDescription } from "./facturx-mentions.js";
import { publicDeadlineDaysOf } from "./public-invoice-due.js";
import type {
  InvoiceAllowanceChargeReason,
  InvoiceDocument,
} from "../entities/invoice-document.types.js";
import {
  BASKET_PROMOTION_PREFIX,
  COMPANY_DISCOUNT,
  DELIVERY_FOLLOWS_GOODS,
  DELIVERY_STANDARD,
  LATE_FEE_PREFIX,
  LOYALTY_VOUCHER,
} from "./invoice-allowance-keys.js";

/**
 * `ApplicableHeaderTradeSettlement` du XML Factur-X, dans l'ordre du schéma
 * CII D16B : ICS BT-90, devise, moyen de paiement BG-16, ventilation BG-23,
 * remises BG-20 et frais BG-21, conditions BT-20, échéance BT-9 et RUM
 * BT-89, totaux BG-22, facture corrigée BT-25.
 *
 * Le prélèvement (E4, question E3a b) : quand la facture a figé un mandat,
 * le code 59 (UNTDID 4461), l'ICS du vendeur figé et la RUM. La carte (E5a) :
 * le code 48 seul, et le déjà payé (BT-113). Le virement (K10) : le code
 * 58, le compte à créditer (BT-84, l'IBAN du vendeur figé, et son BIC
 * BT-86 s'il est connu) et la référence à reporter (BT-83, le numéro de la
 * facture). Sans moyen figé, aucun n'est écrit plutôt qu'un moyen deviné. Ordre des
 * éléments écrit de mémoire du XSD D16B, non vérifié contre lui.
 *
 * Tout est repris de la ventilation figée par l'émission ; rien n'est
 * recalculé ici. Une remise ou un frais se ventile en autant d'éléments que
 * de taux où il a une part non nulle : c'est la seule écriture que la norme
 * admet (BR-32 / BR-37 : une catégorie et un taux par élément).
 */

const CURRENCY = "EUR";
/** UNTDID 5153 — la TVA. */
const VAT_TYPE = "VAT";
/** UNCL 5305 — taux normal ou réduit, le seul régime que nous facturons. */
const STANDARD_CATEGORY = "S";

/** Le libellé lu (BT-97 / BT-104) d'une remise ou d'un frais, par sa clé de ventilation. */
const ALLOWANCE_CHARGE_REASONS: Readonly<Record<string, string>> = {
  [COMPANY_DISCOUNT]: "Remise client",
  [LOYALTY_VOUCHER]: "Bon de fidélité",
  [DELIVERY_STANDARD]: "Frais de livraison",
  [DELIVERY_FOLLOWS_GOODS]: "Frais de livraison",
};
const LATE_FEE_REASON = "Majoration de commande tardive";
/**
 * BT-97 d'une remise de promotion sans libellé figé (plan des promotions,
 * § 18.4, lot M5) : un identifiant de promotion n'est jamais un motif.
 */
const BASKET_PROMOTION_FALLBACK_REASON = "Remise";

/** La ligne de catégorie de TVA d'une ligne d'article (BG-30). */
export function lineTradeTax(rate: number): string {
  return [
    "<ram:ApplicableTradeTax>",
    textElement("ram:TypeCode", VAT_TYPE),
    textElement("ram:CategoryCode", STANDARD_CATEGORY),
    textElement("ram:RateApplicablePercent", ratePercent(rate)),
    "</ram:ApplicableTradeTax>",
  ].join("");
}

/**
 * Le règlement de l'en-tête, en entier. Les motifs de document d'un corps v3
 * nomment ses remises et frais ; une pièce v2 n'en porte pas.
 */
export function headerSettlement(state: InvoiceDocument): string {
  const reasons = state.allowanceChargeReasons ?? [];
  return [
    "<ram:ApplicableHeaderTradeSettlement>",
    mandateReferenceOf(state.paymentMeans) === null
      ? ""
      : textElement("ram:CreditorReferenceID", state.seller.ics),
    isTransfer(state) ? textElement("ram:PaymentReference", state.number) : "",
    textElement("ram:InvoiceCurrencyCode", CURRENCY),
    paymentMeans(state),
    ...state.vat.categories.map(headerTradeTax),
    billingPeriod(state),
    ...state.vat.categories.flatMap((category) => allowanceCharges(category, reasons)),
    paymentTerms(state),
    monetarySummation(state),
    correctedInvoice(state.correctedInvoiceNumber),
    "</ram:ApplicableHeaderTradeSettlement>",
  ].join("");
}

/**
 * BG-16 — BT-81, le code du moyen (59 prélèvement, 48 carte, 58 virement) ;
 * rien sans moyen figé. Au virement, BG-17 : le compte à créditer.
 */
function paymentMeans(state: InvoiceHead): string {
  if (state.paymentMeans === null) {
    return "";
  }
  return [
    "<ram:SpecifiedTradeSettlementPaymentMeans>",
    textElement("ram:TypeCode", state.paymentMeans.code),
    isTransfer(state) ? creditTransferAccount(state) : "",
    "</ram:SpecifiedTradeSettlementPaymentMeans>",
  ].join("");
}

function isTransfer(state: InvoiceHead): boolean {
  return state.paymentMeans?.code === SEPA_CREDIT_TRANSFER;
}

/** BT-84 (IBAN) et BT-86 (BIC, s'il est figé) — le compte de l'entité. */
function creditTransferAccount(state: InvoiceHead): string {
  const { creditorIban, creditorBic } = state.seller;
  return [
    "<ram:PayeePartyCreditorFinancialAccount>",
    textElement("ram:IBANID", creditorIban),
    "</ram:PayeePartyCreditorFinancialAccount>",
    creditorBic === null
      ? ""
      : `<ram:PayeeSpecifiedCreditorFinancialInstitution>${textElement("ram:BICID", creditorBic)}</ram:PayeeSpecifiedCreditorFinancialInstitution>`,
  ].join("");
}

/**
 * BG-14 — la période de facturation (BT-73, BT-74). Sur une pièce sans bon,
 * la période de livraison saisie, quand elle couvre plus d'un jour (un seul
 * jour s'écrit BT-72, `headerDelivery`). Sur une pièce qui couvre PLUSIEURS
 * bons : du premier au dernier livré — ce que la norme prévoit pour une
 * facture récapitulative, là où BT-72 (une date de livraison unique) ne peut
 * pas l'être. L'émission refuse déjà un bon sans date réelle
 * (`InvoiceIssuanceBlockedError`, `invoice-parties.ts` — vérifié le
 * 2026-10-31) ; le type la laisse nullable, d'où le garde : une période
 * calculée sans ce bon en dirait une fausse.
 */
export function billingPeriod(state: InvoiceDocument): string {
  const delivery = state.deliveryPeriod;
  if (delivery !== undefined) {
    return delivery.start === delivery.end ? "" : periodElement(delivery.start, delivery.end);
  }
  if (state.orders.length < 2) {
    return "";
  }
  const dates: string[] = [];
  for (const order of state.orders) {
    if (order.receivedOn === null) {
      return "";
    }
    dates.push(order.receivedOn);
  }
  dates.sort();
  const start = dates[0];
  const end = dates[dates.length - 1];
  if (start === undefined || end === undefined) {
    return "";
  }
  return periodElement(start, end);
}

function periodElement(start: string, end: string): string {
  return [
    "<ram:BillingSpecifiedPeriod>",
    dateElement("ram:StartDateTime", start, "udt"),
    dateElement("ram:EndDateTime", end, "udt"),
    "</ram:BillingSpecifiedPeriod>",
  ].join("");
}

/** BG-23 — base (BT-116), TVA (BT-117), catégorie (BT-118), taux (BT-119). */
function headerTradeTax(category: InvoiceVatCategory): string {
  return [
    "<ram:ApplicableTradeTax>",
    textElement("ram:CalculatedAmount", centsAmount(category.vatCents)),
    textElement("ram:TypeCode", VAT_TYPE),
    textElement("ram:BasisAmount", centsAmount(category.taxableBaseCents)),
    textElement("ram:CategoryCode", STANDARD_CATEGORY),
    textElement("ram:RateApplicablePercent", ratePercent(category.rate)),
    "</ram:ApplicableTradeTax>",
  ].join("");
}

function allowanceCharges(
  category: InvoiceVatCategory,
  reasons: readonly InvoiceAllowanceChargeReason[],
): readonly string[] {
  const written = (isCharge: boolean, parts: readonly InvoiceVatPart[]): readonly string[] =>
    parts
      .filter((part) => part.amountCents !== 0)
      .map((part) => allowanceCharge(isCharge, part, category.rate, reasons));
  return [...written(false, category.allowances), ...written(true, category.charges)];
}

/** BG-20 (remise, `false`) ou BG-21 (frais, `true`), sur UN taux. */
function allowanceCharge(
  isCharge: boolean,
  part: InvoiceVatPart,
  rate: number,
  reasons: readonly InvoiceAllowanceChargeReason[],
): string {
  return [
    "<ram:SpecifiedTradeAllowanceCharge>",
    `<ram:ChargeIndicator><udt:Indicator>${String(isCharge)}</udt:Indicator></ram:ChargeIndicator>`,
    textElement("ram:ActualAmount", centsAmount(part.amountCents)),
    textElement("ram:Reason", documentPartReason(isCharge, part, reasons)),
    "<ram:CategoryTradeTax>",
    textElement("ram:TypeCode", VAT_TYPE),
    textElement("ram:CategoryCode", STANDARD_CATEGORY),
    textElement("ram:RateApplicablePercent", ratePercent(rate)),
    "</ram:CategoryTradeTax>",
    "</ram:SpecifiedTradeAllowanceCharge>",
  ].join("");
}

/**
 * Le motif d'une remise (BT-97) ou d'un frais (BT-104) de document, commun au
 * Factur-X et au PDF : celui que le corps v3 donne à sa clé, sinon
 * {@link reasonOf}.
 */
export function documentPartReason(
  isCharge: boolean,
  part: InvoiceVatPart,
  reasons: readonly InvoiceAllowanceChargeReason[],
): string {
  const given = reasons.find((reason) => reason.isCharge === isCharge && reason.key === part.key);
  return given?.reason ?? reasonOf(part);
}

/**
 * Sans motif de document (toute pièce v2) : le libellé figé d'abord (une remise de promotion, lot M5) ; sinon celui de
 * la clé. Une clé inconnue s'écrit telle quelle : un libellé brut vaut mieux
 * qu'un libellé deviné.
 */
function reasonOf(part: InvoiceVatPart): string {
  const { key } = part;
  if (part.label !== undefined) {
    return part.label;
  }
  if (key.startsWith(BASKET_PROMOTION_PREFIX)) {
    return BASKET_PROMOTION_FALLBACK_REASON;
  }
  if (key.startsWith(LATE_FEE_PREFIX)) {
    return LATE_FEE_REASON;
  }
  return ALLOWANCE_CHARGE_REASONS[key] ?? key;
}

/**
 * BT-20 et BT-9 ; un avoir n'a pas d'échéance, ses conditions restent dites.
 * Une facture publique omet BT-9 : son échéance part du dépôt sur Chorus, et
 * BT-20, toujours présent, tient BR-CO-25 (T1″).
 */
function paymentTerms(state: InvoiceHead): string {
  const printedDueOn = publicDeadlineDaysOf(dueFactsOf(state)) === null ? state.dueOn : null;
  return [
    "<ram:SpecifiedTradePaymentTerms>",
    textElement("ram:Description", paymentTermsDescription(state)),
    printedDueOn === null ? "" : dateElement("ram:DueDateDateTime", printedDueOn, "udt"),
    directDebitMandate(mandateReferenceOf(state.paymentMeans)),
    "</ram:SpecifiedTradePaymentTerms>",
  ].join("");
}

function directDebitMandate(reference: string | null): string {
  return reference === null ? "" : textElement("ram:DirectDebitMandateID", reference);
}

/**
 * BG-22 — BT-106 Σ lignes, BT-108 frais, BT-107 remises, BT-109 HT, BT-110
 * TVA, BT-112 TTC, BT-113 déjà payé (facture carte, E5a), BT-115 à payer =
 * TTC − déjà payé. Aucun arrondi (BT-114).
 */
function monetarySummation(state: InvoiceHead): string {
  const { vat, prepayment } = state;
  const prepaid = prepayment?.amountCents ?? 0;
  return [
    "<ram:SpecifiedTradeSettlementHeaderMonetarySummation>",
    textElement("ram:LineTotalAmount", centsAmount(vat.goodsHtCents)),
    textElement("ram:ChargeTotalAmount", centsAmount(vat.chargesCents)),
    textElement("ram:AllowanceTotalAmount", centsAmount(vat.allowancesCents)),
    textElement("ram:TaxBasisTotalAmount", centsAmount(vat.taxableBaseCents)),
    textElement("ram:TaxTotalAmount", centsAmount(vat.vatCents), ` currencyID="${CURRENCY}"`),
    textElement("ram:GrandTotalAmount", centsAmount(vat.totalCents)),
    prepayment === null ? "" : textElement("ram:TotalPrepaidAmount", centsAmount(prepaid)),
    textElement("ram:DuePayableAmount", centsAmount(vat.totalCents - prepaid)),
    "</ram:SpecifiedTradeSettlementHeaderMonetarySummation>",
  ].join("");
}

/** BT-25 — la facture que l'avoir corrige. Sa date (BT-26) n'est pas figée sur l'avoir. */
function correctedInvoice(number: string | null): string {
  if (number === null) {
    return "";
  }
  return `<ram:InvoiceReferencedDocument>${textElement("ram:IssuerAssignedID", number)}</ram:InvoiceReferencedDocument>`;
}
