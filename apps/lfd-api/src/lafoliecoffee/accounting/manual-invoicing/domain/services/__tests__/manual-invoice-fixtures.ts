import type { ManualLineEntry, ManualLineInput } from "../manual-invoice-input.js";

/** Une ligne saisie : `price` en millicentimes, `quantity` en millièmes. */
export function manualLine(
  label: string,
  vatRate: number,
  price: number,
  quantity = 1_000,
  extra: Partial<ManualLineInput> = {},
): ManualLineInput {
  return { label, vatRate, unitPriceMillicents: price, quantityThousandths: quantity, ...extra };
}

export function lineEntry(line: ManualLineInput): ManualLineEntry {
  return { kind: "line", line };
}
