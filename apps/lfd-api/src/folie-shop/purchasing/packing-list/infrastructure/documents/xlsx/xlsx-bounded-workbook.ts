import { strToU8, zipSync } from "fflate";

import { XLSX_LIMITS, damaged, tooBig } from "./xlsx-limits.js";
import { countTags, escaped, openTags } from "./xlsx-xml.js";

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006/relationships";

/** Deux lettres de colonne, la ZZ, soit 702 colonnes : bien au-delà d'une liste. */
const CELL_SHAPE = /^[A-Z]{1,2}\d{1,7}$/u;
const ROW_SHAPE = /^\d{1,7}$/u;

/**
 * **Un classeur neuf, d'une seule feuille, à donner à `exceljs`.** Il n'y entre
 * que ce qui se lit : les cellules, leurs textes, et les formats de nombre, qui
 * disent ce qui est une date. Noms définis, listes déroulantes, fusions, liens,
 * images et commentaires n'y sont pas : `exceljs` déroule cellule par cellule
 * les plages de certains, et `A1:XFD1048576` l'arrêterait pour toujours.
 */
export function boundedWorkbook(
  parts: ReadonlyMap<string, string>,
  sheetXml: string,
): Uint8Array<ArrayBuffer> {
  assertBounded(sheetXml);
  const texts = parts.get("xl/sharedstrings.xml") ?? `<sst xmlns="${MAIN}"/>`;
  const [properties] = openTags(parts.get("xl/workbook.xml") ?? "", "workbookPr", 1, damaged);
  const date1904 = ["1", "true"].includes(properties?.get("date1904") ?? "");
  return zipSync(
    {
      "xl/workbook.xml": strToU8(
        `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><workbookPr${date1904 ? ' date1904="1"' : ""}/><sheets><sheet name="1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
      "xl/_rels/workbook.xml.rels": strToU8(
        `<Relationships xmlns="${PACKAGE}"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
      ),
      "xl/styles.xml": strToU8(numberFormats(parts.get("xl/styles.xml") ?? "")),
      "xl/sharedStrings.xml": strToU8(boundedTexts(texts)),
      "xl/worksheets/sheet1.xml": strToU8(sheetXml),
    },
    { level: 0 },
  );
}

function assertBounded(xml: string): void {
  const rows = openTags(xml, "row", XLSX_LIMITS.rows, () =>
    tooBig(`la feuille a plus de ${XLSX_LIMITS.rows} lignes, même vides`),
  );
  const numbers = rows.map((row) => row.get("r") ?? "");
  if (numbers.some((r) => !ROW_SHAPE.test(r) || Number(r) < 1 || Number(r) > XLSX_LIMITS.lastRow)) {
    throw damaged();
  }
  const cells = openTags(xml, "c", XLSX_LIMITS.cells, () =>
    tooBig(`la feuille a plus de ${XLSX_LIMITS.cells} cellules, même vides`),
  );
  if (cells.some((cell) => !CELL_SHAPE.test(cell.get("r") ?? ""))) {
    throw tooBig("la feuille a des cellules bien au-delà de la dernière colonne d'une liste");
  }
  assertFewTexts(xml);
}

/** `exceljs` ne sait pas lire un texte partagé sans contenu : on lui en donne un vide. */
function boundedTexts(xml: string): string {
  assertFewTexts(xml);
  return xml.replace(/<si\s*\/>/gu, "<si><t></t></si>");
}

function assertFewTexts(xml: string): void {
  const max = XLSX_LIMITS.texts;
  if (countTags(xml, "si", max) > max || countTags(xml, "r", max) > max) {
    throw tooBig("le classeur porte trop de textes");
  }
}

/**
 * Les seuls formats de nombre, rangés comme dans le classeur. Les lettres
 * échappées d'un format (`0 \p\c\s`) en sortent : `exceljs` prendrait leur
 * « s » pour des secondes, et douze pièces pour un jour de janvier 1900.
 */
function numberFormats(xml: string): string {
  const tooMany = () => tooBig("le classeur a trop de styles");
  const formats = openTags(xml, "numFmt", XLSX_LIMITS.styles, tooMany);
  const start = xml.indexOf("<cellXfs");
  const end = xml.indexOf("</cellXfs>", start);
  const styles = openTags(
    start === -1 || end === -1 ? "" : xml.slice(start, end),
    "xf",
    XLSX_LIMITS.styles,
    tooMany,
  );
  const formatTags = formats.map(
    (format) =>
      `<numFmt numFmtId="${escaped(format.get("numFmtId") ?? "0")}" formatCode="${escaped(literalFree(format.get("formatCode") ?? ""))}"/>`,
  );
  const styleTags = styles.map(
    (style) => `<xf numFmtId="${escaped(style.get("numFmtId") ?? "0")}"/>`,
  );
  return `<styleSheet xmlns="${MAIN}"><numFmts>${formatTags.join("")}</numFmts><cellXfs>${styleTags.join("")}</cellXfs></styleSheet>`;
}

/** Sans ce qui s'affiche tel quel : `\x` un caractère, `_x` une espace de sa largeur, `*x` un remplissage. */
function literalFree(formatCode: string): string {
  return formatCode.replace(/[\\_*]./gu, "");
}
