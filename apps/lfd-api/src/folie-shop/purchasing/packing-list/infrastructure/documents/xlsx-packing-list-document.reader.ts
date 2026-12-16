import { Injectable, Logger } from "@nestjs/common";
import type { CellValue, Row, Worksheet } from "exceljs";

import { UnreadablePackingListError } from "../../domain/errors/packing-list-errors.js";
import {
  PackingListDocumentReader,
  type PackingListDocument,
  type PackingListRecord,
} from "../../domain/ports/packing-list-document.reader.js";
import { boundedWorkbook } from "./xlsx/xlsx-bounded-workbook.js";
import { cellReading } from "./xlsx/xlsx-cell.js";
import { XLSX_LIMITS, damaged, tooBig } from "./xlsx/xlsx-limits.js";
import { rowMerges, withMerges } from "./xlsx/xlsx-merges.js";
import { workbookParts } from "./xlsx/xlsx-parts.js";
import { chosenSheet, filledSheets } from "./xlsx/xlsx-sheets.js";

const logger = new Logger("XlsxPackingListDocumentReader");

/** Les parties d'une feuille qu'`exceljs` ne doit pas dérouler : seules ses cellules se lisent. */
const IGNORED_NODES = [
  ...["sheetPr", "dimension", "sheetViews", "sheetFormatPr", "cols", "autoFilter"],
  ...["mergeCells", "rowBreaks", "hyperlinks", "pageMargins", "dataValidations", "pageSetup"],
  ...["headerFooter", "printOptions", "picture", "drawing", "sheetProtection", "tableParts"],
  ...["conditionalFormatting", "extLst"],
];

/**
 * **Lit un classeur Excel déposé par un fournisseur** (`plan-stock.md`,
 * § 4.4 bis), tout en mémoire, sans disque ni réseau. Le fichier vient d'un
 * tiers : on en extrait sous bornes les seules parties utiles, et `exceljs` ne
 * reçoit qu'un classeur d'une feuille recomposé. Il ne se charge qu'ici, à
 * l'import : l'API démarre sans lui.
 */
@Injectable()
export class XlsxPackingListDocumentReader extends PackingListDocumentReader {
  async read(bytes: Buffer, sheet: string | null): Promise<PackingListDocument> {
    try {
      const parts = workbookParts(bytes);
      const sheets = filledSheets(parts);
      const { name, xml } = chosenSheet(sheets, sheet);
      const records = recordsOf(await worksheetOf(boundedWorkbook(parts, xml)));
      return {
        format: "xlsx",
        sheets: sheets.map((filled) => filled.name),
        sheet: name,
        records: withMerges(records, rowMerges(xml)),
      };
    } catch (error: unknown) {
      if (error instanceof UnreadablePackingListError) {
        throw error;
      }
      logger.warn(`Classeur illisible : ${String(error)}`);
      throw damaged();
    }
  }
}

async function worksheetOf(bytes: Uint8Array<ArrayBuffer>): Promise<Worksheet> {
  const { default: exceljs } = await import("exceljs");
  const workbook = new exceljs.Workbook();
  await workbook.xlsx.load(bytes.buffer, { ignoreNodes: IGNORED_NODES });
  const [worksheet] = workbook.worksheets;
  if (worksheet === undefined) {
    throw damaged();
  }
  return worksheet;
}

/** Les lignes où une cellule au moins porte une valeur. */
function recordsOf(worksheet: Worksheet): readonly PackingListRecord[] {
  const records: PackingListRecord[] = [];
  const budget = new TextBudget();
  worksheet.eachRow((row) => {
    const record = recordOf(row, budget);
    if (record.cells.some((cell) => cell !== "")) {
      records.push(record);
    }
  });
  return records;
}

function recordOf(row: Row, budget: TextBudget): PackingListRecord {
  const cells: string[] = [];
  const faults = new Map<number, string>();
  row.eachCell(({ value }, number) => {
    const index = number - 1;
    budget.spend(value);
    const { text, fault } = cellReading(value);
    while (cells.length < index) {
      cells.push("");
    }
    cells[index] = text;
    if (fault !== null) {
      faults.set(index, fault);
    }
  });
  return { line: row.number, cells, faults };
}

/**
 * Un même texte partagé peut servir à chaque cellule de la feuille : il se
 * compte autant de fois qu'il est lu, et avant de l'être.
 */
class TextBudget {
  private spent = 0;

  spend(value: CellValue): void {
    if (typeof value === "string") {
      this.add(value.length);
    } else if (value !== null && typeof value === "object" && "richText" in value) {
      this.add(value.richText.length);
      this.add(value.richText.reduce((sum, { text }) => sum + text.length, 0));
    }
  }

  private add(characters: number): void {
    this.spent += characters;
    if (this.spent > XLSX_LIMITS.characters) {
      throw tooBig("la feuille porte trop de texte");
    }
  }
}
