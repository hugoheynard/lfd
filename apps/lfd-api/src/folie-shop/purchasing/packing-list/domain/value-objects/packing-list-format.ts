/** Les formats qu'une liste de colisage peut prendre (`plan-stock.md`, § 4.4 bis). */
export type PackingListFormat = "csv" | "xlsx";

export const PACKING_LIST_MEDIA_TYPES: Readonly<Record<PackingListFormat, string>> = {
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const MEGABYTE = 1_048_576;

/**
 * Ce qu'on accepte de recevoir, en octets. Un CSV d'un mégaoctet porte des
 * dizaines de milliers de lignes ; un classeur a souvent un logo en plus.
 */
export const PACKING_LIST_MAX_BYTES: Readonly<Record<PackingListFormat, number>> = {
  csv: MEGABYTE,
  xlsx: 5 * MEGABYTE,
};

/** La tête d'une archive ZIP : un classeur `.xlsx` en est une, un texte jamais. */
const ZIP_HEAD = [0x50, 0x4b, 0x03, 0x04] as const;

/** Le format se lit dans les premiers octets : le nom et le type annoncés ne prouvent rien. */
export function packingListFormatOf(bytes: Uint8Array): PackingListFormat {
  return ZIP_HEAD.every((byte, index) => bytes[index] === byte) ? "xlsx" : "csv";
}
