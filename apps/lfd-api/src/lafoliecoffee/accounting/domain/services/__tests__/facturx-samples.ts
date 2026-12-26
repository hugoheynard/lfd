import { addDays } from "@lfd/contracts";
import { guarded } from "./guarded-fixtures.js";
import { grams, invoiceVatBreakdown, lineTotalCents, pieces, splitOrderByRate } from "@lfd/money";

import {
  BUYER,
  breakdownOf,
  ISSUED_ON,
  line,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  BANK_CARD,
  SEPA_CREDIT_TRANSFER,
  SEPA_DIRECT_DEBIT,
  type InvoiceLineInput,
} from "../../../../../invoicing/channels/body/index.js";
import { InvoiceNumber } from "../../../../../invoicing/channels/body/index.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import { invoiceFromDossier } from "../invoice-from-dossier.js";
import { refundCreditNote } from "../../../../../invoicing/channels/__tests__/credit-note-fixtures.js";
import type { FrozenInvoiceOrder } from "../invoice-dossier.types.js";
import { frozenOrder } from "./collection-fixtures.js";
import { billedLine, realisticInput } from "./facturx-sample-input.js";
import { referenceSamples } from "./facturx-reference-samples.js";
import { frozenBon, goodsLine } from "./per-order-cycle-fixtures.js";
import { periodSamples } from "./facturx-period-samples.js";
import { gestureInvoice } from "./facturx-gesture-sample.js";
import { giftAloneAtItsRate, giftBesideGesture } from "./facturx-gift-sample.js";

/**
 * **Les pièces témoins de la validation Factur-X** : une par forme que
 * l'émission produit. Le Schematron EN 16931 (spec
 * `facturx-schematron.spec.ts`) et veraPDF (`verify:facturx-pdf`) passent sur
 * les MÊMES pièces. Les dates ne sont comparées qu'entre elles.
 */
export interface FacturXSample {
  /** Le nom du cas, et du fichier PDF rendu par le script veraPDF. */
  readonly name: string;
  readonly invoice: Invoice;
}

function multiRateWithDiscountAndDelivery(): Invoice {
  const lines: readonly InvoiceLineInput[] = [
    billedLine("PAIN", 5.5, 1_333, 3),
    billedLine("JUS", 20, 667),
  ];
  const goods = lines.map((l) => ({ htCents: l.amountCents, vatRate: l.vatRate }));
  // Un seul bon : sa remise et son port qui suit la marchandise, découpés sur lui.
  const split = splitOrderByRate({
    lines: goods,
    eligibleDiscountCents: 101,
    discountCents: 0,
    extras: [{ htCents: 199, followsGoods: true }],
  });
  const vat = invoiceVatBreakdown({
    goods,
    allowances: [{ key: "company_discount", byRate: split.eligibleDiscount }],
    charges: [
      { key: "delivery_standard", byRate: [{ vatRate: 20, amountCents: 250 }] },
      { key: "delivery_follows_goods", byRate: split.extras[0] ?? [] },
    ],
  });
  return Invoice.issue(realisticInput({ id: "inv_rates", lines, vat }));
}

function directDebit(): Invoice {
  return Invoice.issue(
    realisticInput({
      id: "inv_sdd",
      paymentMeans: { code: SEPA_DIRECT_DEBIT, mandateReference: "RUM-LFD-000042" },
    }),
  );
}

/** La facture d'une période au virement (K10) : code 58, IBAN du vendeur, référence. */
function creditTransfer(): Invoice {
  return Invoice.issue(
    realisticInput({ id: "inv_transfer", paymentMeans: { code: SEPA_CREDIT_TRANSFER } }),
  );
}

/**
 * La facture d'un organisme public (P2, P3) : au virement, BT-10 = le code
 * service Chorus, BT-13 = le numéro d'engagement de son bon de commande ;
 * l'acheteur a une forme publique, l'échéance figée vaut émission + 30 jours
 * (T1′), et le XML dit la condition de Chorus en BT-20 sans BT-9 (T1″).
 */
const PUBLIC_DEADLINE_DAYS = 30;

function publicCommitment(): Invoice {
  return Invoice.issue(
    realisticInput({
      id: "inv_public",
      buyer: {
        ...BUYER,
        name: "Mairie de Chambéry",
        legalForm: "public_local_authority",
        vatNumber: "",
      },
      dueOn: addDays(ISSUED_ON, PUBLIC_DEADLINE_DAYS),
      paymentMeans: { code: SEPA_CREDIT_TRANSFER },
      budgetCommitment: { number: "1300012345", serviceCode: "SERV-RH-01" },
    }),
  );
}

const CARD_LINES = [billedLine("PAIN", 5.5, 1_000), billedLine("JUS", 20, 500)];

function paidByCard(): Invoice {
  const vat = breakdownOf(CARD_LINES);
  return Invoice.issue(
    realisticInput({
      id: "inv_card",
      orders: [{ reference: "ORD-001", receivedOn: "2026-09-29" }],
      lines: CARD_LINES,
      vat,
      dueOn: "2026-09-30",
      paymentMeans: { code: BANK_CARD },
      prepayment: { amountCents: vat.totalCents, paidOn: "2026-09-28", roundingCents: 0 },
    }),
  );
}

/** Un remboursement partiel de 7,00 € sur la facture carte, ventilé au prorata. */
function partialCreditNote(): Invoice {
  const corrected = paidByCard();
  const credit = refundCreditNote(corrected.toState().vat, [], 700);
  if (credit === null) {
    throw new Error("le remboursement témoin ne produit aucun avoir");
  }
  return Invoice.creditNote({
    id: "cn_partial",
    number: InvoiceNumber.compose("LFD", 2026, 2),
    issuedOn: "2026-10-02",
    corrected,
    priorCreditNotes: [],
    orders: corrected.toState().orders,
    lines: credit.lines,
    vat: credit.vat,
  });
}

function weighed(): Invoice {
  const flour: InvoiceLineInput = {
    ...line("FARINE", 5.5, 154),
    unitCode: "KGM",
    quantityThousandths: 1_250,
    unitPriceMillicents: 123_456,
  };
  const lines = [flour, line("PAIN", 5.5, 1_000, 2)];
  return Invoice.issue(realisticInput({ id: "inv_kgm", lines, vat: breakdownOf(lines) }));
}

/**
 * Un cycle dont chaque bon a sa composition : remise de retrait sur le pain
 * seul (boisson exclue), port qui suit la marchandise, port au taux normal.
 * Les remises et le port arrivent découpés bon par bon (plan
 * `plan-remises-ventilees-bon-par-bon.md`, §3).
 */
function perOrderCycle(): Invoice {
  const computed = simulateInvoiceDossier([
    frozenBon({
      reference: "ORD-1",
      lines: [goodsLine("PAIN", 5.5, 2_333), goodsLine("JUS", 20, 1_001, true)],
      pickupDiscountCents: 467,
    }),
    frozenBon({
      reference: "ORD-2",
      lines: [goodsLine("PAIN", 5.5, 1_111), goodsLine("JUS", 20, 777), goodsLine("FLAN", 10, 499)],
      deliveryFeeCents: 333,
      deliveryVatMode: "follows_goods",
    }),
    frozenBon({
      reference: "ORD-3",
      lines: [goodsLine("JUS", 20, 3_001)],
      deliveryFeeCents: 250,
      deliveryVatMode: "standard",
    }),
  ]).invoice;
  const {
    lines: _lines,
    vat: _vat,
    ...issue
  } = realisticInput({
    id: "inv_per_order",
    // Les HT des bons tombent sur la base du dossier, pas sur celle de la fixture.
    vat: computed.vat,
  });
  return invoiceFromDossier({ ...issue, orders: guarded(issue.orders), computed });
}

/**
 * Deux promotions de panier cumulées sur deux taux (`promotions.md`, § 2.11, lot M5) : une
 * remise de document par promotion ET par taux, libellé figé en motif. Le
 * second bon n'a qu'une remise et porte un port qui suit la marchandise.
 */
function cumulatedBasketPromotions(): Invoice {
  const computed = simulateInvoiceDossier([
    {
      ...frozenBon({
        reference: "ORD-C1",
        lines: [goodsLine("PAIN", 5.5, 1_000), goodsLine("JUS", 20, 500)],
        pickupDiscountCents: 195,
      }),
      basketDiscounts: [
        {
          promotionId: "promo_retrait",
          label: "Retrait -10 %",
          parts: [
            { rate: 5.5, amountCents: 100 },
            { rate: 20, amountCents: 50 },
          ],
        },
        {
          promotionId: "promo_pain",
          label: "Fidélité pain",
          parts: [{ rate: 5.5, amountCents: 45 }],
        },
      ],
    },
    {
      ...frozenBon({
        reference: "ORD-C2",
        lines: [goodsLine("PAIN", 5.5, 2_333), goodsLine("FLAN", 10, 499)],
        pickupDiscountCents: 283,
        deliveryFeeCents: 333,
        deliveryVatMode: "follows_goods",
      }),
      basketDiscounts: [{ promotionId: "promo_retrait", label: "Retrait -10 %", parts: null }],
    },
  ]).invoice;
  const {
    lines: _lines,
    vat: _vat,
    ...issue
  } = realisticInput({
    id: "inv_cumulated",
    // Les HT des bons tombent sur la base du dossier, pas sur celle de la fixture.
    vat: computed.vat,
  });
  return invoiceFromDossier({ ...issue, orders: guarded(issue.orders), computed });
}

/** 12,34567 € HT le kilo : un prix au millicentime, que trente arrondis écartent. */
const GRAVLAX_PER_KILO = 1_234_567;

/** Un bon pro : le pain du fixture partagé, et 1 001 g de gravlax. */
function weighedBon(index: number): FrozenInvoiceOrder {
  const base = frozenOrder(`ORD-W${String(index)}`, new Date(index * 60_000));
  const gravlax = {
    sku: "GRAVLAX",
    productNameSnapshot: "Saumon gravlax",
    unitPriceMillicents: GRAVLAX_PER_KILO,
    vatRate: "5.50",
    quantity: 1_001,
    saleUnit: "weight" as const,
    lineTotalCents: lineTotalCents(GRAVLAX_PER_KILO, grams(1_001)),
  };
  return { ...base, lines: [...base.lines, gravlax], vatShares: null };
}

/**
 * La facture du mois d'un dossier au poids (plan `vente-au-poids.md`,
 * § 3 bis, point 7) : trente bons, une ligne KGM au prix net dérivé (BT-146)
 * et une ligne H87 à côté — par le chemin d'émission réel.
 */
function weighedDossier(): Invoice {
  const computed = simulateInvoiceDossier(
    Array.from({ length: 30 }, (_, index) => weighedBon(index)),
  ).invoice;
  const {
    lines: _lines,
    vat: _vat,
    ...issue
  } = realisticInput({
    id: "inv_weighed_dossier",
    // Les HT des bons tombent sur la base du dossier, pas sur celle de la fixture.
    vat: computed.vat,
  });
  return invoiceFromDossier({ ...issue, orders: guarded(issue.orders), computed });
}

/**
 * Quinze bons du même pain, regroupés en une ligne dont l'arrondi est une
 * REMISE de ligne (BG-27, −0,02 €) ; `weighedDossier` porte le sens inverse,
 * un frais de ligne (BG-28).
 */
function mergedLines(): Invoice {
  const price = 211_400;
  const computed = simulateInvoiceDossier(
    [7, 7, 5, 10, 10, 10, 5, 5, 6, 6, 6, 8, 6, 5, 6].map((quantity, index) =>
      frozenBon({
        reference: `ORD-F${String(index)}`,
        lines: [
          {
            ...goodsLine("GRANDE-FOLIE", 5.5, lineTotalCents(price, pieces(quantity))),
            quantity,
            unitPriceMillicents: price,
          },
        ],
      }),
    ),
  ).invoice;
  const {
    lines: _lines,
    vat: _vat,
    ...issue
  } = realisticInput({
    id: "inv_merged_lines",
    vat: computed.vat,
  });
  return invoiceFromDossier({ ...issue, orders: guarded(issue.orders), computed });
}

/**
 * Une promotion « dans le prix affiché » chiffrée sur la ligne (plan
 * `plan-remise-par-ligne.md`, § 18.6) : 0,93 € − 12 % = 0,8184 €, BT-148 et
 * BT-147 posés, deux bons non regroupés (5 × 0,8184 = 4,09 €).
 */
function promotionInDisplayedPrice(): Invoice {
  const croissant: InvoiceLineInput = {
    ...line("CROI", 5.5, 409, 5),
    label: "Croissant",
    unitPriceMillicents: 81_840,
    priceDiscount: { grossUnitPriceMillicents: 93_000, labels: ["Printemps"] },
  };
  const lines = [croissant, croissant, line("JUS", 20, 500)];
  return Invoice.issue(realisticInput({ id: "inv_promo_line", lines, vat: breakdownOf(lines) }));
}

/**
 * Deux bons dont la livraison a été offerte (plan livraison offerte, § 2.9) :
 * l'un par le franco de la route, l'autre par une promotion nommée. Deux
 * notes BG-1 `AAI` de plus, aucun montant XML neuf.
 */
function freeDelivery(): Invoice {
  return Invoice.issue(
    realisticInput({
      id: "inv_free_delivery",
      orders: [
        {
          reference: "ORD-001",
          receivedOn: "2026-09-29",
          freeDelivery: { waivedCents: 2_400, waivedTtcCents: null },
        },
        {
          reference: "ORD-002",
          receivedOn: "2026-09-29",
          freeDelivery: {
            waivedCents: 1_500,
            waivedTtcCents: null,
            label: {
              fr: "Livraison offerte — client fidèle",
              en: "Free delivery",
              it: "Consegna gratuita",
            },
          },
        },
      ],
    }),
  );
}

export function facturXSamples(): readonly FacturXSample[] {
  return [
    { name: "facture-du-mois", invoice: Invoice.issue(realisticInput({})) },
    { name: "plusieurs-taux-remise-livraison", invoice: multiRateWithDiscountAndDelivery() },
    { name: "prelevement-sepa", invoice: directDebit() },
    { name: "virement-sepa", invoice: creditTransfer() },
    { name: "organisme-public-engagement", invoice: publicCommitment() },
    { name: "carte-acquittee", invoice: paidByCard() },
    { name: "avoir-partiel", invoice: partialCreditNote() },
    { name: "quantites-au-kilo", invoice: weighed() },
    { name: "remises-bon-par-bon", invoice: perOrderCycle() },
    { name: "dossier-au-poids", invoice: weighedDossier() },
    { name: "lignes-regroupees", invoice: mergedLines() },
    { name: "promotions-cumulees-deux-taux", invoice: cumulatedBasketPromotions() },
    { name: "promotion-dans-le-prix", invoice: promotionInDisplayedPrice() },
    { name: "livraison-offerte", invoice: freeDelivery() },
    { name: "geste-commercial", invoice: gestureInvoice() },
    { name: "cadeau-seul-a-son-taux", invoice: giftAloneAtItsRate() },
    { name: "cadeau-et-geste-offert", invoice: giftBesideGesture() },
    ...referenceSamples(),
    ...periodSamples(),
  ];
}
