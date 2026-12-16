import exceljs, { type Workbook, type Worksheet } from "exceljs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import { CsvPackingListDocumentReader } from "../csv-packing-list-document.reader.js";
import { SniffedPackingListDocumentReader } from "../sniffed-packing-list-document.reader.js";
import { XlsxPackingListDocumentReader } from "../xlsx-packing-list-document.reader.js";

export const documentReader = () =>
  new SniffedPackingListDocumentReader(
    new CsvPackingListDocumentReader(),
    new XlsxPackingListDocumentReader(),
  );

/** Un vrai classeur, écrit par `exceljs` puis relu par le lecteur du produit. */
export async function workbookBytes(
  fill: (sheet: Worksheet, workbook: Workbook) => void,
): Promise<Buffer> {
  const workbook = new exceljs.Workbook();
  fill(workbook.addWorksheet("Packing"), workbook);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Le même classeur, une partie récrite : ce qu'un tiers malveillant ou un autre logiciel écrirait. */
export function rewritten(bytes: Buffer, part: string, change: (xml: string) => string): Buffer {
  const parts = unzipSync(bytes);
  const xml = strFromU8(parts[part] ?? new Uint8Array());
  return Buffer.from(zipSync({ ...parts, [part]: strToU8(change(xml)) }));
}

export const SHEET = "xl/worksheets/sheet1.xml";
