import {
  BLACK,
  BOLD,
  LEFT,
  MM,
  REGULAR,
  ROW_GRAY,
  WIDTH,
  put,
  putCaps,
  rule,
  type Doc,
} from "../../../../platform/pdf/paper-pdf-kit.js";
import {
  CONTENT_BOTTOM,
  CONTENT_TOP,
  type PaperPages,
} from "../../../../platform/pdf/paper-pages.js";
import {
  type PickupTableRow,
  type PickupTableSite,
  pickupTableSummaryOf,
} from "./day-dossier-pickup-table.js";
import type { MakeRoom } from "./day-dossier-resupplies-pdf.js";

/**
 * **Le tableau des retraits particuliers, dessiné** — une page par point de
 * retrait, portrait (décidé par Hugo le 2026-12-19). L'en-tête des colonnes
 * se répète sur chaque page ; une ligne ne se coupe pas entre deux pages,
 * sauf plus haute qu'une page : elle continue alors, marquée « (suite) ». Le
 * récapitulatif des produits ferme le point de retrait.
 */

/** La police des notes : la note du client s'écrit en italique. */
const ITALIC = "Helvetica-Oblique";
const SIZE = 9;
const SMALL = 8;
const PAD = 1.2 * MM;
const LEADING = 1 * MM;
const BOX = 4 * MM;

type ColumnKey = "site" | "time" | "client" | "phone" | "order" | "settlement" | "collected";

/** Les colonnes, de gauche à droite ; « Commande » prend ce que les autres laissent. */
/** La taille des titres de colonnes : sept colonnes tiennent sur un A4 portrait. */
const TITLE_SIZE = 7;
const TITLE_SPACING = 0.4;
/** La hauteur du bandeau « LOT POUR LE … » au-dessus des titres. */
const BANNER_HEIGHT = 6 * MM;

const COLUMNS: readonly {
  readonly key: ColumnKey;
  readonly title: string;
  readonly width: number;
}[] = [
  { key: "site", title: "POINT DE RETRAIT", width: 24 * MM },
  { key: "time", title: "HEURE", width: 17 * MM },
  { key: "client", title: "CLIENT", width: 29 * MM },
  { key: "phone", title: "TÉLÉPHONE", width: 24 * MM },
  { key: "order", title: "COMMANDE", width: 0 },
  { key: "settlement", title: "RÈGLEMENT", width: 26 * MM },
  { key: "collected", title: "RETIRÉ", width: 14 * MM },
];

const ORDER_WIDTH = WIDTH - COLUMNS.reduce((sum, column) => sum + column.width, 0);

function widthOf(key: ColumnKey): number {
  return key === "order" ? ORDER_WIDTH : (COLUMNS.find((column) => column.key === key)?.width ?? 0);
}

/** Le bord gauche d'une colonne. */
function xOf(key: ColumnKey): number {
  const index = COLUMNS.findIndex((column) => column.key === key);
  return LEFT + COLUMNS.slice(0, index).reduce((sum, column) => sum + widthOf(column.key), 0);
}

/** Un morceau de la case « Commande » : un article, ses options, ou la note. */
interface OrderItem {
  readonly text: string;
  readonly font: string;
  readonly size: number;
  readonly indent: number;
}

/**
 * La partie « tableau des retraits particuliers » : chaque point de retrait
 * sur une page neuve, titrée « <point de retrait> — retraits particuliers »,
 * et ses exemplaires d'affilée. Rien sans commande au tableau.
 */
export function drawPickupTable(
  doc: Doc,
  pages: PaperPages,
  sites: readonly PickupTableSite[],
  pass: { readonly copies: number; readonly banner: string },
): void {
  const room = (at: number, needed: number): number => pages.room(at, needed);
  for (const site of sites) {
    for (let copy = 0; copy < pass.copies; copy += 1) {
      const top = pages.open(`${site.label} — retraits particuliers`);
      drawPickupTableSite(doc, site, top, pass.banner, room);
    }
  }
}

/** Dessine les pages d'un point de retrait, à partir de `top` (une page déjà ouverte). */
export function drawPickupTableSite(
  doc: Doc,
  site: PickupTableSite,
  top: number,
  banner: string,
  room: MakeRoom,
): void {
  putCaps(doc, banner, LEFT, top);
  let y = drawColumnTitles(doc, top + BANNER_HEIGHT);
  for (const row of site.rows) {
    y = drawRow(doc, site.label, row, y, room);
  }
  drawSummary(doc, pickupTableSummaryOf(site.products), y + 4 * MM, room);
}

/**
 * Les titres de colonnes, en petites capitales bornées à leur colonne : un
 * titre plus large que sa colonne (« POINT DE RETRAIT ») passe à la ligne au
 * lieu de chevaucher sa voisine ou la marge.
 */
function drawColumnTitles(doc: Doc, top: number): number {
  doc.font(REGULAR).fontSize(TITLE_SIZE).fillColor(BLACK);
  for (const column of COLUMNS) {
    const width = widthOf(column.key) - 2 * PAD;
    doc.text(column.title, xOf(column.key) + PAD, top, { width, characterSpacing: TITLE_SPACING });
  }
  const height = columnTitlesHeight(doc);
  rule(doc, top + height - 1 * MM, 1);
  return top + height;
}

/** La hauteur des titres de colonnes, filet compris : la plus haute colonne. */
function columnTitlesHeight(doc: Doc): number {
  doc.font(REGULAR).fontSize(TITLE_SIZE);
  const tallest = Math.max(
    ...COLUMNS.map((column) =>
      doc.heightOfString(column.title, {
        width: widthOf(column.key) - 2 * PAD,
        characterSpacing: TITLE_SPACING,
      }),
    ),
  );
  return tallest + 2 * MM;
}

/** Une ligne du tableau ; plus haute qu'une page, elle continue sur la suivante. */
function drawRow(
  doc: Doc,
  siteLabel: string,
  row: PickupTableRow,
  top: number,
  room: MakeRoom,
): number {
  let remaining = orderItemsOf(row);
  let y = top;
  let continued = false;
  for (;;) {
    const fixed = fixedCellsHeight(doc, siteLabel, row, continued);
    const wanted = Math.max(fixed, itemsHeight(doc, remaining)) + 2 * PAD;
    // La place d'une page neuve : sous le bandeau et les titres de colonnes.
    const page = CONTENT_BOTTOM - CONTENT_TOP - BANNER_HEIGHT - columnTitlesHeight(doc);
    const placed = room(y, Math.min(wanted, page));
    y = placed === y ? y : drawColumnTitles(doc, placed);
    const fit = itemsThatFit(doc, remaining, CONTENT_BOTTOM - y - 2 * PAD);
    drawFixedCells(doc, siteLabel, row, y + PAD, continued);
    const itemsBottom = drawItems(doc, remaining.slice(0, fit), y + PAD);
    const bottom = Math.max(y + PAD + fixed, itemsBottom) + PAD;
    rule(doc, bottom, 0.4, ROW_GRAY);
    remaining = remaining.slice(fit);
    if (remaining.length === 0) {
      return bottom + 0.6 * MM;
    }
    continued = true;
    y = room(bottom, CONTENT_BOTTOM);
    y = drawColumnTitles(doc, y);
  }
}

function orderItemsOf(row: PickupTableRow): readonly OrderItem[] {
  const items: OrderItem[] = [];
  for (const line of row.lines) {
    items.push({
      text: `•  ${line.figure} ${line.productName}`,
      font: REGULAR,
      size: SIZE,
      indent: 0,
    });
    if (line.options !== "") {
      items.push({ text: line.options, font: REGULAR, size: SMALL, indent: 3 * MM });
    }
  }
  if (row.note !== null) {
    items.push({ text: row.note, font: ITALIC, size: SMALL, indent: 0 });
  }
  return items;
}

function itemHeight(doc: Doc, item: OrderItem): number {
  const width = ORDER_WIDTH - 2 * PAD - item.indent;
  return doc.font(item.font).fontSize(item.size).heightOfString(item.text, { width }) + LEADING;
}

function itemsHeight(doc: Doc, items: readonly OrderItem[]): number {
  return items.reduce((sum, item) => sum + itemHeight(doc, item), 0);
}

/** Combien d'articles tiennent dans `space` ; toujours un au moins, pour avancer. */
function itemsThatFit(doc: Doc, items: readonly OrderItem[], space: number): number {
  let used = 0;
  let count = 0;
  for (const item of items) {
    used += itemHeight(doc, item);
    if (used > space && count > 0) {
      break;
    }
    count += 1;
  }
  return count;
}

function drawItems(doc: Doc, items: readonly OrderItem[], top: number): number {
  let y = top;
  for (const item of items) {
    const width = ORDER_WIDTH - 2 * PAD - item.indent;
    doc
      .font(item.font)
      .fontSize(item.size)
      .text(item.text, xOf("order") + PAD + item.indent, y, { width });
    y += itemHeight(doc, item);
  }
  return y;
}

/** La hauteur des cases autres que « Commande ». */
function fixedCellsHeight(
  doc: Doc,
  siteLabel: string,
  row: PickupTableRow,
  continued: boolean,
): number {
  const cell = (text: string, width: number, font = REGULAR, size = SIZE): number =>
    text === ""
      ? 0
      : doc
          .font(font)
          .fontSize(size)
          .heightOfString(text, { width: width - 2 * PAD });
  return Math.max(
    cell(siteLabel, widthOf("site")),
    cell(row.time, widthOf("time"), BOLD),
    cell(clientName(row, continued), widthOf("client"), BOLD) +
      cell(row.reference, widthOf("client"), REGULAR, SMALL),
    cell(row.phone, widthOf("phone")),
    cell(row.settlement ?? "", widthOf("settlement")),
    BOX,
  );
}

function clientName(row: PickupTableRow, continued: boolean): string {
  return continued ? `${row.customerName} (suite)` : row.customerName;
}

function drawFixedCells(
  doc: Doc,
  siteLabel: string,
  row: PickupTableRow,
  top: number,
  continued: boolean,
): void {
  const cell = (key: ColumnKey, text: string, bold = false): void =>
    put(doc, text, xOf(key) + PAD, top, { size: SIZE, bold, width: widthOf(key) - 2 * PAD });
  cell("site", siteLabel);
  cell("time", row.time, true);
  const name = clientName(row, continued);
  cell("client", name, true);
  const nameHeight = doc
    .font(BOLD)
    .fontSize(SIZE)
    .heightOfString(name, { width: widthOf("client") - 2 * PAD });
  put(doc, row.reference, xOf("client") + PAD, top + nameHeight, {
    size: SMALL,
    width: widthOf("client") - 2 * PAD,
  });
  cell("phone", row.phone);
  cell("settlement", row.settlement ?? "");
  // La case à cocher au stylo, quand le client est passé.
  const boxX = xOf("collected") + (widthOf("collected") - BOX) / 2;
  doc.save().lineWidth(0.8).rect(boxX, top, BOX, BOX).stroke().restore();
}

/** « À préparer » : les produits du point, additionnés, sous la dernière ligne. */
function drawSummary(doc: Doc, summary: string, top: number, room: MakeRoom): void {
  if (summary === "") {
    return;
  }
  const height = doc.font(REGULAR).fontSize(10).heightOfString(summary, { width: WIDTH });
  const y = room(top, height + 7 * MM);
  putCaps(doc, "À PRÉPARER POUR CE POINT DE RETRAIT", LEFT, y);
  put(doc, summary, LEFT, y + 5 * MM, { size: 10, width: WIDTH });
}
