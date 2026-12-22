import { addDays, instantToLocal } from "@lfd/contracts";

import type { OrderToPlace } from "../../../orders/domain/entities/order.js";
import { specimenProOrderState } from "../../../orders/application/document-specimens/specimen-data.js";
import type { Invoice } from "../../../../invoicing/channels/body/index.js";
import {
  SEPA_CREDIT_TRANSFER,
  type InvoiceBuyer,
  type InvoicePaymentMeans,
  type InvoiceSeller,
} from "../../../../invoicing/channels/body/index.js";
import { TRANSFER_DUE_DAYS_DEFAULT } from "../../../../invoicing/channels/issuer/index.js";
import { simulateInvoiceDossier } from "../../domain/services/invoice-dossier.js";
import { transferDueDay } from "../../domain/services/invoice-due-day.js";
import type { FrozenInvoiceOrder } from "../../domain/services/invoice-dossier.types.js";
import {
  ACCOUNT_ORDER_GUARDS,
  guardOrders,
} from "../../domain/services/guarded-order-references.js";
import { invoiceFromDossier } from "../../domain/services/invoice-from-dossier.js";
import { orderPretaxCents } from "../../domain/services/invoice-order-consistency.js";
import type { InvoiceSellerFacts } from "../../domain/services/invoice-issuance-blockers.js";
import { InvoiceNumber } from "../../../../invoicing/channels/body/index.js";
import { InvoicePaymentTerms } from "../../../../invoicing/channels/issuer/index.js";

/**
 * **Les données d'exemple de la facture** — la planche des documents de la
 * Comptabilité (`documentation/comptabilite/planche-des-documents.md`).
 *
 * 🔴 **Elles ne sont JAMAIS persistées.** La facture passe par le chemin de
 * la facture du mois — `simulateInvoiceDossier` puis `invoiceFromDossier`,
 * donc `Invoice.issue` et ses refus — et s'arrête là : aucun compteur ne
 * donne son numéro, aucun dépôt ne la range, aucun courriel ne part.
 *
 * Ses quatre bons sont la commande pro de la planche (même agrégat, mêmes
 * montants) : la facture d'exemple reprend le bon d'exemple au centime.
 * Vendeur et acheteur sont fictifs et le disent ; leurs numéros n'appartiennent
 * à personne (`999…`).
 */

/** Le numéro imprimé : le dernier rang de l'année, qu'aucune pièce réelle n'atteindra. */
const SPECIMEN_SEQUENCE = 999_999;
/** L'échéance sans moyen : trente jours, comme les mentions de paiement le diraient. */
const DUE_AFTER_DAYS = 30;
/** Une semaine de payeur, qui se clôt le jour de l'exemple et couvre ses quatre bons. */
const PERIOD_DAYS_BEFORE = 6;

const SELLER: InvoiceSeller = {
  legalEntityId: "specimen-legal-entity",
  name: "EXEMPLE — La Folie Coffee",
  legalForm: "SAS",
  siren: "999999999",
  vatNumber: "FR00999999999",
  rcs: "Chambéry",
  shareCapitalCents: 1_000_000,
  addressLines: ["EXEMPLE — route de la Balme", "73150 Val d'Isère", "France"],
  ics: "FR00ZZZ999999",
  creditorIban: "FR7630006000011234567890189",
  creditorBic: "AGRIFRPP",
};

/** « EX » : un exemple ne prend le préfixe d'aucune entité réelle (lot ZA). */
const SPECIMEN_PREFIX = "EX";

const SELLER_FACTS: InvoiceSellerFacts = {
  legalEntityId: SELLER.legalEntityId,
  name: SELLER.name,
  legalForm: SELLER.legalForm,
  rcs: SELLER.rcs,
  vatNumber: SELLER.vatNumber,
  archived: false,
  paymentTerms: InvoicePaymentTerms.create({
    latePenaltyRateBasisPoints: 1_415,
    recoveryIndemnityCents: 4_000,
    earlyPaymentDiscount: "Pas d'escompte pour paiement anticipé.",
  }),
  invoicePrefix: SPECIMEN_PREFIX,
};

const BUYER: InvoiceBuyer = {
  companyId: "specimen-company",
  name: "EXEMPLE — SAS des Trois Ponts",
  legalForm: "SAS",
  siret: "99999999900017",
  siren: "999999999",
  vatNumber: "FR99999999999",
  billingAddressLines: ["EXEMPLE — 1 rue des Trois Ponts", "73150 Val d'Isère", "France"],
};

/** Les deux bons du mois, livrés la veille et l'avant-veille. */
const ORDERS = [
  { orderId: "specimen-order-1", reference: "EXEMPLE-0001", daysBefore: 2 },
  { orderId: "specimen-order-2", reference: "EXEMPLE-0002", daysBefore: 1 },
] as const;

/**
 * **Les bons de la facture d'exemple** : deux références de commande données
 * par le client — la première sur deux bons — et un bon sans référence, pour
 * que la planche montre la page de correspondance des bons (§ 5 de la doc
 * `reference-de-commande-du-client.md`) avec ses trois groupes.
 */
const INVOICE_ORDERS: readonly {
  readonly orderId: string;
  readonly reference: string;
  readonly daysBefore: number;
  readonly externalOrderNumber?: string;
}[] = [
  { ...ORDERS[0], daysBefore: 4, externalOrderNumber: "EXEMPLE-PO-0778" },
  { ...ORDERS[1], daysBefore: 3, externalOrderNumber: "EXEMPLE-PO-0778" },
  {
    orderId: "specimen-order-3",
    reference: "EXEMPLE-0003",
    daysBefore: 2,
    externalOrderNumber: "EXEMPLE-PO-0791",
  },
  { orderId: "specimen-order-4", reference: "EXEMPLE-0004", daysBefore: 1 },
];

/** Le bon figé tel que le dossier le lit en base — ici, lu sur l'état de l'agrégat. */
function frozenOf(state: OrderToPlace, reference: string, createdAt: Date): FrozenInvoiceOrder {
  return {
    reference,
    createdAt,
    requestedDeliveryDate: state.requestedDeliveryDate?.toISOString().slice(0, 10) ?? null,
    lines: state.lines.map((line) => ({
      sku: line.sku,
      productNameSnapshot: line.productName,
      unitPriceMillicents: line.unitPriceMillicents,
      // Le `Decimal(5,2)` de la colonne, tel que l'adaptateur le lit.
      vatRate: line.vatRate.toFixed(2),
      quantity: line.quantity,
      saleUnit: line.saleUnit,
      lineTotalCents: line.lineTotalCents,
    })),
    discountCents: state.discountCents,
    voucherDiscountCents: state.voucherDiscountCents,
    deliveryFeeCents: state.deliveryFeeCents,
    deliveryVatMode: state.deliveryVatMode,
    lateFeeCents: state.lateFeeCents,
    lateFeeVatRate: state.lateFeeAdjustment?.vatRatePercent ?? null,
    vatShares: state.vatShares,
    vatCents: state.vatCents,
    totalCents: state.totalCents,
  };
}

/** Un bon d'exemple, tel que la facture et le devis de période le lisent. */
export interface SpecimenFrozenOrder {
  readonly orderId: string;
  readonly reference: string;
  /** `AAAA-MM-JJ` — le jour de Paris de la livraison. */
  readonly receivedOn: string;
  readonly frozen: FrozenInvoiceOrder;
}

/** Les deux bons d'exemple, livrés la veille et l'avant-veille de `now` (jour de Paris). */
export function specimenFrozenOrders(now: Date): readonly SpecimenFrozenOrder[] {
  const today = instantToLocal(now).day;
  const state = specimenProOrderState(now);
  return ORDERS.map((order) => ({
    orderId: order.orderId,
    reference: order.reference,
    receivedOn: addDays(today, -order.daysBefore),
    frozen: frozenOf(state, order.reference, now),
  }));
}

/**
 * Le moyen de la facture d'exemple : aucun (l'échéance seule), ou le virement
 * (V5) — l'IBAN, le BIC et la référence que le client reporte.
 */
export type InvoiceSpecimenMeans = "none" | "bank_transfer";

const SPECIMEN_MEANS: Readonly<Record<InvoiceSpecimenMeans, InvoicePaymentMeans | null>> = {
  none: null,
  bank_transfer: { code: SEPA_CREDIT_TRANSFER },
};

/** **La facture d'exemple**, émise aujourd'hui (jour de Paris de `now`). */
export function specimenInvoice(now: Date, means: InvoiceSpecimenMeans = "none"): Invoice {
  const today = instantToLocal(now).day;
  const state = specimenProOrderState(now);
  const bons = INVOICE_ORDERS.map((order) => ({
    order,
    frozen: frozenOf(state, order.reference, now),
  }));
  return invoiceFromDossier({
    id: "specimen-invoice",
    number: InvoiceNumber.compose(SPECIMEN_PREFIX, Number(today.slice(0, 4)), SPECIMEN_SEQUENCE),
    issuedOn: today,
    billingPeriod: { start: addDays(today, -PERIOD_DAYS_BEFORE), end: today },
    dueOn: specimenDueOn(today, means),
    sellerFacts: SELLER_FACTS,
    seller: SELLER,
    buyer: BUYER,
    deliveryAddressLines: null,
    orders: guardOrders(
      bons.map(({ order, frozen }) => ({
        cited: {
          orderId: order.orderId,
          reference: order.reference,
          receivedOn: addDays(today, -order.daysBefore),
          deliveryNoteNumbers: [`${order.reference}-BL-1`],
          pretaxCents: orderPretaxCents(frozen),
          ...(order.externalOrderNumber === undefined
            ? {}
            : { externalOrderNumber: order.externalOrderNumber }),
        },
        facts: { unsettled: false, notPointed: false, adjustmentPendingSince: null },
      })),
      ACCOUNT_ORDER_GUARDS,
    ),
    paymentMeans: SPECIMEN_MEANS[means],
    prepayment: null,
    computed: simulateInvoiceDossier(bons.map(({ frozen }) => frozen)).invoice,
  });
}

/**
 * Au virement, l'échéance de l'émission réelle : le jour d'émission plus le
 * réglage par défaut d'une entité (V6), sans report — ce que le client lira.
 */
function specimenDueOn(issuedOn: string, means: InvoiceSpecimenMeans): string {
  return means === "bank_transfer"
    ? transferDueDay(issuedOn, TRANSFER_DUE_DAYS_DEFAULT)
    : addDays(issuedOn, DUE_AFTER_DAYS);
}
