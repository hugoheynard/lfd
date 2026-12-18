import type { Invoice } from "../../../invoice/domain/entities/invoice.js";
import type {
  InvoiceDocument,
  InvoiceDocumentLine,
  InvoiceDocumentLineV3,
} from "../entities/invoice-document.types.js";
import type { InvoiceHead } from "../../../invoice/domain/entities/invoice.types.js";
import {
  centsAmount,
  dateElement,
  millicentsPrice,
  textElement,
  thousandthsQuantity,
} from "./facturx-format.js";
import { documentNotes } from "./facturx-mentions.js";
import { buyerParty, sellerParty, shipToParty } from "./facturx-parties.js";
import { headerSettlement, lineTradeTax } from "./facturx-settlement.js";
import { buyerOrderReferenceOf } from "./invoice-buyer-order-reference.js";
import { invoiceDocumentOf } from "./invoice-document-of.js";
import { LINE_ROUNDING_LABEL, lineAllowanceNote } from "./invoice-line-allowance.js";

/**
 * **Le XML Factur-X d'une facture émise** — CII D16B, profil EN 16931 (plan
 * `documentation/comptabilite/facturation/facture-emise.md`).
 *
 * Dans `domain/services/` et pas dans `infrastructure/`, comme le `pain.008`
 * (`pain008-document.ts`) : c'est une fonction PURE de la pièce, sans
 * horloge ni entrée-sortie, et le document qu'elle écrit est ce que la
 * norme appelle la facture — la donnée structurée fait foi (§ 1). Le PDF/A-3
 * qui l'embarque, le dépôt et le seau sont, eux, des adaptateurs (E3b).
 *
 * Écrit à la main, sans bibliothèque : l'ordre des éléments est celui des
 * séquences du schéma CII D16B ; tout texte passe par `escapeXml` ; tout
 * montant par l'arithmétique entière de `facturx-format.ts`.
 *
 * Le Schematron EN 16931 officiel (CII, `validation-1.3.16`) passe sur
 * chaque forme de pièce émise sans règle enfreinte
 * (`__tests__/facturx-schematron.spec.ts`, 2026-10-09). Depuis le
 * 2026-10-22, le XSD Factur-X 1.09.2 EN 16931 aussi — l'ordre des éléments
 * n'est plus de mémoire — ainsi que le Schematron Factur-X et le Schematron
 * BR-FR Flux 2 v1.4.0.04 (CIUS-FR), aux manques de donnée près que
 * `__tests__/facturx-fr-conformance.spec.ts` énumère. Les règles
 * arithmétiques sont aussi rejouées à l'émission par
 * `facturXArithmeticViolations`.
 */
export function renderFacturXml(invoice: Invoice): string {
  return renderDocumentXml(invoiceDocumentOf(invoice.toState()));
}

/** Le même XML, sur le corps lui-même (v2 ou v3) : le rendu ne lit que lui. */
export function renderDocumentXml(state: InvoiceDocument): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<rsm:CrossIndustryInvoice ${NAMESPACES}>`,
    exchangedDocumentContext(state),
    exchangedDocument(state),
    "<rsm:SupplyChainTradeTransaction>",
    ...state.lines.map((line, index) => lineItem(line, index)),
    headerAgreement(state),
    headerDelivery(state),
    headerSettlement(state),
    "</rsm:SupplyChainTradeTransaction>",
    "</rsm:CrossIndustryInvoice>",
  ].join("\n");
}

/** Le jour de BT-72, s'il y en a un seul. */
function actualDeliveryDay(state: InvoiceDocument): string | null {
  const delivery = state.deliveryPeriod;
  if (delivery !== undefined) {
    return delivery.start === delivery.end ? delivery.start : null;
  }
  const [single, ...others] = state.orders;
  return others.length === 0 ? (single?.receivedOn ?? null) : null;
}

const NAMESPACES = [
  'xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"',
  'xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"',
  'xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"',
  'xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100"',
].join(" ");

/**
 * BT-24 — l'identifiant du profil EN 16931 (« COMFORT ») de Factur-X. C'est
 * la SEULE valeur que la liste de codes du Schematron Factur-X 1.09.2
 * EN16931 admet (`FACTUR-X_EN16931_codedb.xml`, liste 1 — vérifié le
 * 2026-10-22) : la CIUS-FR ne s'y annonce pas, elle s'exprime par BT-23.
 */
export const FACTURX_EN16931_PROFILE = "urn:cen.eu:en16931:2017";

const BILLING_FRAMEWORK_NATURE: Readonly<
  Record<InvoiceHead["mentions"]["operationCategory"], string>
> = { goods: "B" };
const BILLING_FRAMEWORK_DEPOSIT = "1";
const BILLING_FRAMEWORK_ALREADY_PAID = "2";

/**
 * BT-23 — le cadre de facturation de la réforme (XP Z12-012 v1.4, Annexe A ;
 * règle BR-FR-08, obligatoire). Lettre : la nature de l'opération (`B` bien —
 * la livraison facturée est accessoire au bien, pas une prestation `M`).
 * Chiffre : `2` facture déjà payée — la facture carte acquittée EN ENTIER
 * (E5a) : BR-FR-CO-09 impose BT-113 = BT-112 et un net à payer nul ; sinon `1`,
 * le dépôt d'une facture, déjà-payé partiel compris. Une facture qui porte un
 * arrondi (BT-114) a BT-113 = BT-112 + BT-114 : même soldée, elle est en `1`,
 * le seul cadre où BR-FR-CO-09 admet BT-113 ≠ BT-112.
 */
export function billingFramework(state: InvoiceHead): string {
  const fullyPaid = state.prepayment?.amountCents === state.vat.totalCents;
  const deposit = fullyPaid ? BILLING_FRAMEWORK_ALREADY_PAID : BILLING_FRAMEWORK_DEPOSIT;
  return `${BILLING_FRAMEWORK_NATURE[state.mentions.operationCategory]}${deposit}`;
}

/** BT-23 puis BT-24, dans l'ordre de `ExchangedDocumentContextType`. */
function exchangedDocumentContext(state: InvoiceHead): string {
  return [
    "<rsm:ExchangedDocumentContext>",
    "<ram:BusinessProcessSpecifiedDocumentContextParameter>",
    textElement("ram:ID", billingFramework(state)),
    "</ram:BusinessProcessSpecifiedDocumentContextParameter>",
    "<ram:GuidelineSpecifiedDocumentContextParameter>",
    textElement("ram:ID", FACTURX_EN16931_PROFILE),
    "</ram:GuidelineSpecifiedDocumentContextParameter>",
    "</rsm:ExchangedDocumentContext>",
  ].join("");
}

/** BT-1 numéro, BT-3 type, BT-2 date, BG-1 notes. */
function exchangedDocument(state: InvoiceDocument): string {
  return [
    "<rsm:ExchangedDocument>",
    textElement("ram:ID", state.number),
    textElement("ram:TypeCode", state.type),
    dateElement("ram:IssueDateTime", state.issuedOn, "udt"),
    documentNotes(state),
    "</rsm:ExchangedDocument>",
  ].join("");
}

/**
 * BG-25 — BT-126 n°, BT-155 référence, BT-153 nom, BT-146 prix net, BT-129
 * quantité et BT-130 unité, BG-30 TVA, BG-27 remise de ligne en montant (corps
 * v3), BT-131 montant net repris du bon (F6). Le groupe titré d'un corps v3
 * n'existe pas ici : chaque ligne reste une ligne.
 */
function lineItem(line: InvoiceDocumentLineV3, index: number): string {
  return [
    "<ram:IncludedSupplyChainTradeLineItem>",
    `<ram:AssociatedDocumentLineDocument>${textElement("ram:LineID", String(index + 1))}${lineNote(line)}</ram:AssociatedDocumentLineDocument>`,
    "<ram:SpecifiedTradeProduct>",
    line.itemReference === undefined ? "" : textElement("ram:SellerAssignedID", line.itemReference),
    textElement("ram:Name", line.label),
    "</ram:SpecifiedTradeProduct>",
    "<ram:SpecifiedLineTradeAgreement>",
    grossPrice(line),
    "<ram:NetPriceProductTradePrice>",
    textElement("ram:ChargeAmount", millicentsPrice(line.unitPriceMillicents)),
    "</ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>",
    "<ram:SpecifiedLineTradeDelivery>",
    textElement(
      "ram:BilledQuantity",
      thousandthsQuantity(line.quantityThousandths),
      ` unitCode="${line.unitCode}"`,
    ),
    "</ram:SpecifiedLineTradeDelivery>",
    "<ram:SpecifiedLineTradeSettlement>",
    lineTradeTax(line.vatRate),
    lineAllowanceAmount(line),
    lineRounding(line),
    "<ram:SpecifiedTradeSettlementLineMonetarySummation>",
    textElement("ram:LineTotalAmount", centsAmount(line.amountCents)),
    "</ram:SpecifiedTradeSettlementLineMonetarySummation>",
    "</ram:SpecifiedLineTradeSettlement>",
    "</ram:IncludedSupplyChainTradeLineItem>",
  ].join("");
}

/**
 * **La remise d'une promotion « dans le prix affiché »** (plan
 * `plan-remise-par-ligne.md`, § 18.6, point 2) : BT-148 prix brut et BT-147
 * rabais unitaire (`GrossPriceProductTradePrice` / `AppliedTradeAllowanceCharge`),
 * et non une remise de ligne BG-27.
 *
 * Pourquoi : avec BT-147, BT-146 reste le prix net EXACT et BT-131 le montant
 * repris des bons — ni la somme des BT-131 (= BT-106), ni les bases par taux,
 * ni la règle R120 ne bougent ; brut − rabais = net au millicentime, sans
 * arrondi. Une BG-27 aurait obligé BT-146 à devenir le prix brut et BT-131 à
 * absorber un montant de remise arrondi au centime (BR-DEC-24), recalculé
 * ligne par ligne — la recomposition des bons (F6) se serait perdue, et
 * BR-41/42 l'imposent chiffrée et motivée. Le profil EN 16931 n'admet sous
 * BT-147 ni pourcentage ni motif (réservés au profil EXTENDED) : le nom de la
 * promotion et son taux vont dans la note de ligne (BT-127).
 */
function grossPrice(line: InvoiceDocumentLine): string {
  const gross = line.grossUnitPriceMillicents;
  if (gross === undefined) {
    return "";
  }
  return [
    "<ram:GrossPriceProductTradePrice>",
    textElement("ram:ChargeAmount", millicentsPrice(gross)),
    "<ram:AppliedTradeAllowanceCharge>",
    "<ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>",
    textElement("ram:ActualAmount", millicentsPrice(gross - line.unitPriceMillicents)),
    "</ram:AppliedTradeAllowanceCharge>",
    "</ram:GrossPriceProductTradePrice>",
  ].join("");
}

/**
 * BG-27 — **la remise de ligne en montant** du corps v3 (`plan-facture-libre.md`,
 * § 2.9) : BT-136 et son motif BT-139, après la TVA de la ligne (ordre du
 * XSD CII). BT-146 reste le prix net du rabais unitaire BT-147, et BT-131 est
 * déjà net de BT-136. Rien sur une ligne qui n'en porte pas — toute ligne v2.
 */
function lineAllowanceAmount(line: InvoiceDocumentLineV3): string {
  const allowance = line.lineAllowance;
  if (allowance === undefined) {
    return "";
  }
  return lineAllowanceCharge(false, allowance.amountCents, allowance.reason);
}

/**
 * L'arrondi des bons regroupés : une remise de ligne (BG-27) quand les bons
 * font moins que quantité × prix, un frais de ligne (BG-28) quand ils font
 * plus. La ligne se recompose alors au centime chez qui la recalcule.
 */
function lineRounding(line: InvoiceDocumentLineV3): string {
  const { roundingCents } = line;
  return roundingCents === undefined
    ? ""
    : lineAllowanceCharge(roundingCents > 0, Math.abs(roundingCents), LINE_ROUNDING_LABEL);
}

function lineAllowanceCharge(isCharge: boolean, amountCents: number, reason: string): string {
  return [
    "<ram:SpecifiedTradeAllowanceCharge>",
    `<ram:ChargeIndicator><udt:Indicator>${String(isCharge)}</udt:Indicator></ram:ChargeIndicator>`,
    textElement("ram:ActualAmount", centsAmount(amountCents)),
    textElement("ram:Reason", reason),
    "</ram:SpecifiedTradeAllowanceCharge>",
  ].join("");
}

/**
 * BT-127 — la phrase de la remise de ligne (« Remise 12 % : Promo
 * printemps »), puis la note écrite par qui émet (un remplacement, et où est
 * sa remise). BT-127 est unique par ligne (0..1) : les deux se suivent dans
 * la même note.
 */
function lineNote(line: InvoiceDocumentLine): string {
  const notes = [lineAllowanceNote(line), line.note ?? null].filter(
    (note): note is string => note !== null,
  );
  if (notes.length === 0) {
    return "";
  }
  return `<ram:IncludedNote>${textElement("ram:Content", notes.join(" · "))}</ram:IncludedNote>`;
}

/**
 * BG-… l'accord : BT-10 (`BuyerReference`, le code service Chorus) en PREMIER
 * fils, puis les parties, puis BT-13 (`BuyerOrderReferencedDocument`) —
 * l'ordre du XSD CII. BT-10 seulement pour une facture qui porte un
 * engagement (organisme public, P2) ; BT-13 porte l'engagement, à défaut la
 * référence de commande que tous les bons partagent
 * (`buyerOrderReferenceOf`). La liste des commandes reste en note.
 */
function headerAgreement(state: InvoiceHead): string {
  const serviceCode = state.budgetCommitment?.serviceCode ?? "";
  const buyerOrder = buyerOrderReferenceOf(state);
  return [
    "<ram:ApplicableHeaderTradeAgreement>",
    serviceCode === "" ? "" : textElement("ram:BuyerReference", serviceCode),
    sellerParty(state.seller),
    buyerParty(state.buyer),
    buyerOrder === null
      ? ""
      : `<ram:BuyerOrderReferencedDocument>${textElement("ram:IssuerAssignedID", buyerOrder)}</ram:BuyerOrderReferencedDocument>`,
    "</ram:ApplicableHeaderTradeAgreement>",
  ].join("");
}

/**
 * BG-13 — le lieu de livraison s'il diffère ; l'élément reste exigé par le
 * schéma. BT-72, la date de livraison réelle : celle saisie sur une pièce
 * sans bon livrée en un seul jour (une période s'écrit BG-14), ou celle de
 * l'UNIQUE bon livré (la facture carte, E5a) — plusieurs bons ont plusieurs
 * dates, qui restent en note.
 */
function headerDelivery(state: InvoiceDocument): string {
  const receivedOn = actualDeliveryDay(state);
  return [
    "<ram:ApplicableHeaderTradeDelivery>",
    shipToParty(state.buyer.name, state.deliveryAddressLines),
    receivedOn === null
      ? ""
      : `<ram:ActualDeliverySupplyChainEvent>${dateElement("ram:OccurrenceDateTime", receivedOn, "udt")}</ram:ActualDeliverySupplyChainEvent>`,
    "</ram:ApplicableHeaderTradeDelivery>",
  ].join("");
}
