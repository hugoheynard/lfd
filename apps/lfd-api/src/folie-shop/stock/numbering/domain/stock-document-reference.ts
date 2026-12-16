import type { StockDocumentSeries } from "./ports/stock-document-numbering.js";

const SEQUENCE_DIGITS = 4;

/** Le préfixe de chaque suite : une valeur écrite. */
const PREFIXES: Readonly<Record<StockDocumentSeries, string>> = {
  count: "INV",
  write_off: "PER",
  supplier_return: "RF",
  kit_order: "KIT",
  customer_return: "RC",
};

/** `INV-2026-0001`, `PER-2026-0001`, `RF-2026-0001`, `KIT-2026-0001`, `RC-2026-0001` : l'année de Paris, et le numéro sur quatre chiffres au moins. */
export function stockDocumentReference(
  series: StockDocumentSeries,
  year: number,
  sequence: number,
): string {
  return `${PREFIXES[series]}-${String(year)}-${String(sequence).padStart(SEQUENCE_DIGITS, "0")}`;
}
