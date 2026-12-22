import type { InvoiceVatCategory, InvoiceVatPart } from "@lfd/money";

import {
  mandateReferenceOf,
  SEPA_CREDIT_TRANSFER,
  type InvoiceHead,
} from "../../../invoice/domain/entities/invoice.types.js";
import {
  amountDueCents,
  isCardToPay,
  roundingCentsOf,
} from "../../../invoice/domain/entities/invoice-prepayment.js";
import {
  dueFactsOf,
  latePenaltiesText,
  operationText,
  settledText,
  CARD_LINK_TEXT,
  NOTHING_DUE_TEXT,
  recoveryIndemnityText,
} from "./facturx-mentions.js";
import {
  CONTENT_WIDTH,
  FOOTER_Y,
  type InvoiceSheet,
  LEFT,
  MM,
  MUTED,
  RIGHT,
  type TextStyle,
} from "./invoice-pdf-sheet.js";
import { drawOrders } from "./invoice-pdf-orders.js";
import { day, euros, printedIban, vatRateLabel } from "./invoice-pdf-wording.js";
import { publicDeadlineDaysOf, publicPaymentConditionText } from "./public-invoice-due.js";

/**
 * **Le bas de la facture** (E3b) : la ventilation par taux, les totaux, le
 * règlement, les mentions de paiement d'E0 et les bons couverts, puis le pied
 * de chaque page. Les phrases des mentions viennent du XML
 * (`facturx-mentions.ts`) : le papier et la donnée ne peuvent pas diverger.
 * Seul l'escompte gagne un intitulé quand son texte ne le nomme pas.
 */

const BODY: TextStyle = { size: 9, width: CONTENT_WIDTH };
const HEAD: TextStyle = { size: 8, bold: true, color: MUTED };
const SECTION: TextStyle = { size: 9, bold: true };
const FOOT: TextStyle = { size: 7, color: MUTED, width: CONTENT_WIDTH, align: "center" };
const GAP = 4 * MM;

/** Le libellé de BT-114 sur le papier. */
const ROUNDING_LABEL = "Arrondi";

/** « −0,01 € » ou « +0,02 € » : un arrondi dit toujours son sens. */
function signedEuros(cents: number): string {
  return `${cents < 0 ? "−" : "+"}${euros(Math.abs(cents))}`;
}

const sum = (parts: readonly InvoiceVatPart[]): number =>
  parts.reduce((total, part) => total + part.amountCents, 0);

const VAT_COLUMNS: readonly (readonly [string, (category: InvoiceVatCategory) => string])[] = [
  ["Taux", (category) => vatRateLabel(category.rate)],
  ["Marchandises HT", (category) => euros(category.goodsHtCents)],
  ["Remises", (category) => euros(sum(category.allowances))],
  ["Frais", (category) => euros(sum(category.charges))],
  ["Base HT", (category) => euros(category.taxableBaseCents)],
  ["TVA", (category) => euros(category.vatCents)],
];
const VAT_WIDTH = CONTENT_WIDTH / VAT_COLUMNS.length;

/** La ventilation de la TVA, un rang par taux (BG-23). */
export function drawVatBreakdown(sheet: InvoiceSheet, state: Pick<InvoiceHead, "vat">): void {
  const row = sheet.heightOf("0", { size: 9 }) + 1.5 * MM;
  sheet.ensure(row * (state.vat.categories.length + 2));
  const top = sheet.y;
  VAT_COLUMNS.forEach(([title], index) => {
    sheet.put(title, LEFT + index * VAT_WIDTH, top, { ...HEAD, width: VAT_WIDTH, align: "right" });
  });
  sheet.rule(top + row - 1);
  state.vat.categories.forEach((category, rank) => {
    VAT_COLUMNS.forEach(([, cell], index) => {
      sheet.put(cell(category), LEFT + index * VAT_WIDTH, top + row * (rank + 1), {
        size: 9,
        width: VAT_WIDTH,
        align: "right",
      });
    });
  });
  sheet.advance(row * (state.vat.categories.length + 1) + GAP);
}

/**
 * Total HT, TVA et TTC, à droite — le TTC en gras —, puis l'arrondi (BT-114)
 * quand la facture en porte un. Un devis n'a pas de « déjà payé » : il n'en
 * porte jamais.
 */
export function drawTotals(
  sheet: InvoiceSheet,
  state: Pick<InvoiceHead, "vat" | "correctedInvoiceId"> & {
    readonly prepayment?: InvoiceHead["prepayment"];
  },
): void {
  const ttc = state.correctedInvoiceId === null ? "Total TTC" : "Total TTC de l'avoir";
  const rounding = roundingCentsOf({ prepayment: state.prepayment ?? null });
  const rows: readonly (readonly [string, string, boolean])[] = [
    ["Total HT", euros(state.vat.taxableBaseCents), false],
    ["Total TVA", euros(state.vat.vatCents), false],
    [ttc, euros(state.vat.totalCents), true],
    ...(rounding === 0 ? [] : [[ROUNDING_LABEL, signedEuros(rounding), false] as const]),
  ];
  const width = 45 * MM;
  const line = sheet.heightOf("0", { size: 11 }) + 1 * MM;
  sheet.ensure(line * rows.length + GAP);
  rows.forEach(([label, amount, strong], index) => {
    const y = sheet.y + index * line;
    const style: TextStyle = { size: strong ? 11 : 9, bold: strong, width, align: "right" };
    sheet.put(label, RIGHT - 2 * width, y, style);
    sheet.put(amount, RIGHT - width, y, style);
  });
  sheet.advance(line * rows.length + GAP);
}

/** Un bloc titré, une phrase par ligne — un IBAN ne se coupe pas en deux. */
interface MentionBlock {
  readonly title: string;
  readonly sentences: readonly string[];
}

const BLOCK_WIDTH = CONTENT_WIDTH / 2 - 4 * MM;
const BLOCK_BODY: TextStyle = { ...BODY, width: BLOCK_WIDTH };

function blockHeight(sheet: InvoiceSheet, block: MentionBlock): number {
  return (
    sheet.heightOf(block.title, SECTION) + sheet.heightOf(block.sentences.join("\n"), BLOCK_BODY)
  );
}

/** Pose un ou deux blocs à la même hauteur ; ils changent de page ensemble. */
function drawBlocks(sheet: InvoiceSheet, blocks: readonly MentionBlock[]): void {
  const height = Math.max(...blocks.map((block) => blockHeight(sheet, block)));
  sheet.ensure(height);
  blocks.forEach((block, index) => {
    const x = index === 0 ? LEFT : RIGHT - BLOCK_WIDTH;
    const titleHeight = sheet.put(block.title, x, sheet.y, SECTION);
    sheet.put(block.sentences.join("\n"), x, sheet.y + titleHeight, BLOCK_BODY);
  });
  sheet.advance(height + GAP);
}

/**
 * Le règlement à gauche — comment payer se lit d'abord —, les conditions de
 * paiement à droite, puis les bons couverts. Sans règlement à dire, les
 * conditions prennent la gauche.
 */
export function drawMentions(sheet: InvoiceSheet, state: InvoiceHead): void {
  const settlement = settlementBlock(state);
  const terms: MentionBlock = {
    title: "Conditions de paiement",
    sentences: [
      latePenaltiesText(state),
      recoveryIndemnityText(state),
      earlyPaymentText(state.mentions.earlyPaymentDiscount),
      operationText(state),
    ],
  };
  drawBlocks(sheet, settlement === null ? [terms] : [settlement, terms]);
  drawOrders(sheet, state.orders);
}

/**
 * Le règlement figé (BG-16) : prélèvement, RUM, ICS ; la carte : acquittée,
 * ou à payer par son lien ;
 * le virement : le compte à créditer et la référence ; `null` quand seule
 * l'échéance de l'en-tête parle.
 */
function settlementBlock(state: InvoiceHead): MentionBlock | null {
  const reference = mandateReferenceOf(state.paymentMeans);
  const sentences = [
    ...(reference === null
      ? []
      : [
          "Prélèvement SEPA à l'échéance",
          `Mandat (RUM) : ${reference}`,
          `Créancier (ICS) : ${state.seller.ics}`,
        ]),
    ...(state.prepayment === null
      ? []
      : [settledText(state), `Reste à payer : ${euros(amountDueCents(state))}.`]),
    ...(state.nothingDue ? [NOTHING_DUE_TEXT] : []),
    ...(isCardToPay(state) ? [CARD_LINK_TEXT] : []),
  ];
  if (state.paymentMeans?.code === SEPA_CREDIT_TRANSFER) {
    return {
      title: "Règlement par virement",
      sentences: [...sentences, ...transferSentences(state)],
    };
  }
  return sentences.length === 0 ? null : { title: "Règlement", sentences };
}

/**
 * L'escompte, toujours nommé : l'entité saisit son texte librement, et un
 * « néant » posé seul dans la liste ne dirait pas de quoi.
 */
function earlyPaymentText(mention: string): string {
  return /escompte/iu.test(mention) ? mention : `Escompte pour paiement anticipé : ${mention}`;
}

/**
 * Le virement (V5, K10) : les mêmes valeurs que BT-84, BT-86 et BT-83 du XML,
 * relues sur le vendeur figé — jamais sur l'entité du jour. Le bénéficiaire
 * est le vendeur : la pièce ne déclare pas de bénéficiaire distinct (BG-10).
 */
function transferSentences(state: InvoiceHead): readonly string[] {
  const { name, creditorIban, creditorBic } = state.seller;
  return [
    ...transferDueLines(state),
    `Bénéficiaire : ${name}.`,
    `IBAN : ${printedIban(creditorIban)}`,
    ...(creditorBic === null ? [] : [`BIC : ${creditorBic}`]),
    `Référence à reporter sur le virement : ${state.number}.`,
  ];
}

/** « À régler avant le … », ou la condition de Chorus d'une facture publique (T1″). */
function transferDueLines(state: InvoiceHead): readonly string[] {
  const publicDays = publicDeadlineDaysOf(dueFactsOf(state));
  if (publicDays !== null) {
    return [publicPaymentConditionText(publicDays)];
  }
  return state.dueOn === null ? [] : [`À régler par virement avant le ${day(state.dueOn)}.`];
}

/** Le pied de chaque page : la pièce, le vendeur, la page sur le total. */
export function drawFooters(sheet: InvoiceSheet, state: InvoiceHead): void {
  const range = sheet.doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    sheet.doc.switchToPage(index);
    sheet.put(
      `${state.number} — ${state.seller.name} — SIREN ${state.seller.siren} — ` +
        `page ${String(index - range.start + 1)} / ${String(range.count)}`,
      LEFT,
      FOOTER_Y,
      FOOT,
    );
  }
}
