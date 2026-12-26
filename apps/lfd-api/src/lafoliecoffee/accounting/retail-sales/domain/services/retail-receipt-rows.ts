import { longDate } from "../../../../../platform/pdf/paper-pdf-kit.js";
import {
  money,
  perUnitSuffix,
  quantityText,
  unitPrice,
} from "../../../../orders/domain/services/order-sheet-pdf-format.js";
import type { OfferedValue, ReceiptMovement, RetailReceipt } from "./retail-receipt.js";

/**
 * **Les textes du reçu**, ligne par ligne — sans dessin : le détail se lit en
 * TTC, ou hors taxe quand la commande n'a pas figé de TTC (`pretax`).
 */

export const PAID_ONLINE = "Payé par carte en ligne";

/** Un article prêt à imprimer, dans la convention du reçu. */
export interface ArticleText {
  readonly productName: string;
  readonly quantity: string;
  readonly unit: string;
  readonly total: string;
}

/** Une ligne du pavé de totaux. */
export interface TotalLine {
  readonly label: string;
  readonly value: string;
  readonly strong?: true;
}

/** « TTC », ou « HT » quand la commande n'a pas figé de TTC. */
export function conventionOf(receipt: RetailReceipt): string {
  return receipt.pretax === undefined ? "TTC" : "HT";
}

export function articlesOf({ lines, pretax }: RetailReceipt): readonly ArticleText[] {
  if (pretax !== undefined) {
    return pretax.lines.map((line) => ({
      productName: productText(line),
      quantity: quantityText(line),
      unit:
        line.offered === undefined
          ? unitPrice(line.unitPriceMillicents) + perUnitSuffix(line)
          : valueText(line.offered.millicents, unitPrice),
      total: money(line.totalHtCents),
    }));
  }
  return lines.map((line) => ({
    productName: productText(line),
    quantity: quantityText(line),
    unit:
      line.offered === undefined
        ? money(line.unitPriceTtcCents) + perUnitSuffix(line)
        : valueText(line.offered.ttcCents, money),
    total: money(line.totalTtcCents),
  }));
}

/** « Cidre doux — offert » pour un cadeau. */
function productText(line: {
  readonly productName: string;
  readonly offered?: OfferedValue;
}): string {
  return line.offered === undefined ? line.productName : `${line.productName} — offert`;
}

/** « valeur 8,00 € » : jamais un prix payé. Rien quand elle n'a pas été enregistrée. */
function valueText(value: number | null, format: (value: number) => string): string {
  return value === null ? "" : `valeur ${format(value)}`;
}

function movementLine(movement: ReceiptMovement): TotalLine {
  return movement.kind === "refund"
    ? {
        label: `Remboursement du ${longDate(movement.day)}`,
        value: money(-movement.ttcCents),
      }
    : {
        label: `Remboursement annulé le ${longDate(movement.day)}`,
        value: money(movement.ttcCents),
      };
}

/** Les articles et leurs gestes ; hors taxe, le HT et la TVA qui mènent au total. */
function detailLines(receipt: RetailReceipt): readonly TotalLine[] {
  const { articlesCents, gestures } = receipt.pretax ?? receipt;
  const gestureLines = gestures.map(({ label, cents }) => ({ label, value: money(cents) }));
  if (receipt.pretax === undefined) {
    return [{ label: "Articles", value: money(articlesCents) }, ...gestureLines];
  }
  const sum = (field: "htCents" | "vatCents"): number =>
    receipt.rates.reduce((total, part) => total + part[field], 0);
  return [
    { label: "Articles HT", value: money(articlesCents) },
    ...gestureLines,
    { label: "Total HT", value: money(sum("htCents")) },
    { label: "TVA", value: money(sum("vatCents")) },
  ];
}

/** Le pavé de totaux, dans l'ordre où il se lit. */
export function totalLines(receipt: RetailReceipt): readonly TotalLine[] {
  return [
    ...detailLines(receipt),
    { label: "Total TTC", value: money(receipt.totalCents), strong: true },
    { label: PAID_ONLINE, value: money(receipt.totalCents) },
    ...(receipt.movements.length === 0
      ? []
      : [
          ...receipt.movements.map(movementLine),
          { label: "Net payé", value: money(receipt.netPaidCents), strong: true } as const,
        ]),
  ];
}
