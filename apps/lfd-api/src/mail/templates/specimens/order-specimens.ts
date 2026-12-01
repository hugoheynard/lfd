import type { ClientSheet } from "@lfd/contracts";

import {
  SPECIMEN_MARK,
  SPECIMEN_PDF_BASE64,
  SPECIMEN_URL,
  type MailSpecimens,
} from "./mail-specimen.types.js";

/** Les exemples des e-mails d'une commande et de son règlement. */

const REFERENCE = `${SPECIMEN_MARK}-0001`;

/** Une commande d'exemple, retirée au Labo, réglée en ligne. Montants en centimes. */
const SHEET: ClientSheet = {
  orderId: "specimen-order",
  reference: REFERENCE,
  audience: "client",
  placedAt: "2026-09-07T06:00:00.000Z",
  requestedFor: "2026-09-08",
  fulfillment: {
    method: "pickup",
    address: {
      label: "Le Labo",
      pays: "France",
      ligne1: "route de la Balme",
      ligne2: "",
      codePostal: "73150",
      ville: "Val d'Isère",
    },
    pickupLabel: "Le Labo",
    window: null,
    contact: null,
    signatureRequired: false,
  },
  note: "",
  origin: "self_service",
  issuedAt: "2026-09-07T06:00:00.000Z",
  revision: 0,
  // Un pro qui donne la référence de son bon : la confirmation et la
  // modification l'impriment en tête du récapitulatif (§ 4).
  externalOrderNumber: `PO-${SPECIMEN_MARK}-0778`,
  customer: {
    tradeName: `${SPECIMEN_MARK} — Hôtel des Trois Ponts`,
    legalName: `${SPECIMEN_MARK} — SAS des Trois Ponts`,
  },
  variant: "pro",
  customerPhone: null,
  lines: [
    {
      sku: `${SPECIMEN_MARK}-BAG`,
      productName: "Baguette tradition",
      quantity: 12,
      unitPriceMillicents: 120_000,
      vatRate: 0.055,
      lineTotalCents: 1_440,
      unitPriceTtcCents: null,
      lineTotalTtcCents: null,
      priceLabels: [],
    },
  ],
  money: {
    subtotalCents: 1_440,
    discountCents: 144,
    discountAdjustment: null,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    lateFeeCents: 0,
    pretaxCents: 1_296,
    vatCents: 71,
    vatShares: [{ rate: 5.5, amountCents: 71 }],
    totalCents: 1_367,
    currency: "EUR",
    settlement: "paid",
  },
};

const ORDER_URL = `${SPECIMEN_URL}/commande`;
const SETTLE_URL = `${SPECIMEN_URL}/regler`;
const HANDOVER_URL = `${SPECIMEN_URL}/retrait`;
const HANDOVER_TOKEN = "specimen-handover";
/** Le total d'avant une hausse payée par carte, pour « commande modifiée » : 11,67 €. */
const SPECIMEN_PREVIOUS_TOTAL_CENTS = 1_167;
/** Son HT avant la hausse (taux 5,5 %) : 11,06 €. */
const SPECIMEN_PREVIOUS_PRETAX_CENTS = 1_106;
/** Le complément rendu d'une modification payée non appliquée (plan S2, R13) : 12,00 €. */
const SPECIMEN_COMPLEMENT_CENTS = 1_200;

export const ORDER_SPECIMENS: Pick<
  MailSpecimens,
  | "customer.order-placed"
  | "customer.order-ready"
  | "customer.delivery-en-route"
  | "customer.order-delayed"
  | "customer.order-not-collected"
  | "customer.order-placed-with-your-email"
  | "customer.payment-failed"
  | "customer.payment-expired"
  | "customer.order-modification-failed"
  | "customer.order-revised"
  | "customer.order-cancelled"
  | "customer.order-payment-link"
> = {
  "customer.order-placed": {
    family: "order",
    data: (locale) => ({
      sheet: SHEET,
      handoverToken: HANDOVER_TOKEN,
      orderUrl: ORDER_URL,
      handoverUrl: HANDOVER_URL,
      document: { fileName: `bon-${REFERENCE}.pdf`, pdfBase64: SPECIMEN_PDF_BASE64 },
      locale,
    }),
  },
  "customer.order-revised": {
    family: "order",
    // Une hausse payée par carte : la commande d'exemple, 11,67 € → 13,67 €.
    data: (locale) => ({
      sheet: SHEET,
      previousTotalCents: SPECIMEN_PREVIOUS_TOTAL_CENTS,
      totalCents: SHEET.money.totalCents,
      previousPretaxCents: SPECIMEN_PREVIOUS_PRETAX_CENTS,
      pretaxCents: SHEET.money.pretaxCents,
      moneyNote: "card_charged",
      orderUrl: ORDER_URL,
      document: { fileName: `bon-${REFERENCE}.pdf`, pdfBase64: SPECIMEN_PDF_BASE64 },
      locale,
    }),
  },
  "customer.order-ready": {
    family: "order",
    data: (locale) => ({
      sheet: SHEET,
      handoverToken: HANDOVER_TOKEN,
      orderUrl: ORDER_URL,
      handoverUrl: HANDOVER_URL,
      locale,
    }),
  },
  "customer.delivery-en-route": {
    family: "order",
    data: (locale) => ({
      reference: REFERENCE,
      addressLines: [`${SPECIMEN_MARK} — 1 rue du Col`, "73150 Val d'Isère"],
      window: { start: "07:00", end: "09:00" },
      orderUrl: ORDER_URL,
      locale,
    }),
  },
  "customer.order-delayed": {
    family: "order",
    data: (locale) => ({
      reference: REFERENCE,
      pickupLabel: `${SPECIMEN_MARK} — Le Labo`,
      orderUrl: ORDER_URL,
      locale,
    }),
  },
  "customer.order-not-collected": {
    family: "order",
    data: (locale) => ({
      reference: REFERENCE,
      pickupLabel: `${SPECIMEN_MARK} — Le Labo`,
      locale,
    }),
  },
  "customer.order-placed-with-your-email": {
    family: "order",
    data: () => ({ firstName: SPECIMEN_MARK }),
  },
  "customer.payment-failed": {
    family: "payment",
    data: (locale) => ({ sheet: SHEET, settleUrl: SETTLE_URL, locale }),
  },
  "customer.payment-expired": {
    family: "payment",
    data: (locale) => ({ sheet: SHEET, locale }),
  },
  "customer.order-modification-failed": {
    family: "payment",
    data: (locale) => ({ sheet: SHEET, complementCents: SPECIMEN_COMPLEMENT_CENTS, locale }),
  },
  "customer.order-cancelled": {
    family: "payment",
    data: (locale) => ({
      sheet: SHEET,
      regime: "paid",
      refund: { announcedCents: SHEET.money.totalCents },
      voucher: null,
      locale,
    }),
  },
  "customer.order-payment-link": {
    family: "payment",
    data: () => ({
      reference: REFERENCE,
      totalCents: SHEET.money.totalCents,
      settleUrl: SETTLE_URL,
    }),
  },
};
