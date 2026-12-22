import type { ProductionOrderSnapshot } from "../../../day/index.js";
import { dossierSheetHeadOf, type DossierSheetHead } from "../../../shared/print/index.js";
import { figureFontSize, lineFigure, piecesOfLines } from "../../../shared/print/index.js";
import { lineMentions } from "../../../shared/print/index.js";
import { drawRouting } from "../../../shared/print/index.js";
import {
  BOLD,
  LEFT,
  MM,
  RIGHT,
  ROW_GRAY,
  WIDTH,
  drawQr,
  put,
  putCaps,
  putRight,
  rule,
  weekdayShortDate,
  type Doc,
} from "../../../../platform/pdf/paper-pdf-kit.js";
import { putOnOneLine } from "../../../../platform/pdf/paper-one-line.js";
import type { DossierPrint, DossierStamp } from "./day-dossier-pdf.js";

/**
 * **Le bon d'une commande** dans le dossier du jour : l'en-tête du lot, qui
 * et par où, les lignes à préparer avec leur case, la note du client et le QR
 * de colisage. Le dossier entier et un tirage partiel le dessinent de la même
 * façon.
 */

const SCAN_SIZE = 26 * MM;

/** Où et comment dessiner un bon : son haut, son rang, le lot, la page à tourner. */
export interface SheetPlace {
  readonly top: number;
  readonly rank: string;
  readonly stamp: DossierStamp;
  readonly room: (at: number, needed: number) => number;
}

/** Le bon d'une commande, puis son QR de colisage s'il y en a un. */
export function drawOrder(
  doc: Doc,
  order: ProductionOrderSnapshot,
  place: SheetPlace,
  print: DossierPrint,
): void {
  const end = drawSheet(doc, order, place, {
    color: print.colors.get(order.orderId) ?? null,
    withProcedure: print.deliveryProcedure === true,
  });
  const url = print.colisageUrlOf(order.reference);
  if (url !== "") {
    drawScan(doc, url, order.reference, place.room(end, SCAN_SIZE + 4 * MM));
  }
}

function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count > 1 ? "s" : ""}`;
}

/** Ce que le bon prend du tirage : sa pastille, et s'il porte la procédure. */
interface SheetLook {
  readonly color: string | null;
  readonly withProcedure: boolean;
}

function drawSheet(
  doc: Doc,
  order: ProductionOrderSnapshot,
  place: SheetPlace,
  look: SheetLook,
): number {
  let y = place.top;
  putCaps(doc, `${lotBanner(place.stamp)} · ${place.rank.toUpperCase()}`, LEFT, y);
  const head = dossierSheetHeadOf(order);
  y = drawHead(doc, order, head, y + 6 * MM, look.color);
  rule(doc, y, 2);
  // Un article au poids compte pour une ligne dans ce total (P6).
  const pieces = piecesOfLines(order.lines);
  y += 5 * MM;
  putCaps(doc, `À PRÉPARER — ${plural(pieces, "pièce")}`, LEFT, y);
  putCaps(doc, "FAIT", RIGHT - 8 * MM, y);
  y += 6 * MM;
  for (const line of order.lines) {
    y = place.room(y, 10 * MM + lineMentions.height(line));
    put(doc, lineFigure(line), LEFT, y - 1.2 * MM, { size: figureFontSize(line, 18), bold: true });
    put(doc, line.productName, LEFT + 18 * MM, y, { size: 13, width: WIDTH - 70 * MM });
    putRight(doc, line.sku, RIGHT - 14 * MM, y + 1 * MM, 9);
    // Comme la fiche d'atelier : « SUR MESURE », puis les options.
    const below = lineMentions.draw(doc, line, { x: LEFT + 18 * MM, y, width: WIDTH - 70 * MM });
    // La case à cocher au stylo : on coche en remplissant le bac.
    doc
      .save()
      .lineWidth(0.8)
      .rect(RIGHT - 6 * MM, y - 0.5 * MM, 5 * MM, 5 * MM)
      .stroke()
      .restore();
    y += 6.4 * MM + below;
    rule(doc, y, 0.6, ROW_GRAY);
    y += 3 * MM;
  }
  return drawRemarks(doc, head, y + 4 * MM, {
    room: place.room,
    withProcedure: look.withProcedure,
  });
}

/**
 * Qui, et par où ça part (« Retrait Village · pro », derrière la pastille de
 * la commande) ; puis la référence et l'heure, la référence du client s'il
 * en a donné une, et les mentions. Rend le `y` du trait.
 */
function drawHead(
  doc: Doc,
  order: ProductionOrderSnapshot,
  head: DossierSheetHead,
  top: number,
  color: string | null,
): number {
  let y = top;
  const titleWidth = WIDTH * 0.55;
  put(doc, head.title, LEFT, y, { size: 16, bold: true, width: titleWidth });
  doc.font(BOLD).fontSize(16);
  // Un nom sur plusieurs lignes (« principal - sous-compte ») pousse la suite.
  const wrapped =
    doc.heightOfString(head.title, { width: titleWidth }) - doc.currentLineHeight(true);
  drawRouting(doc, order, color, { right: RIGHT, y: y + 1, size: 12 });
  y += 8 * MM + Math.max(0, wrapped);
  if (head.subtitle !== null) {
    // La raison sociale sous l'enseigne : elle lève l'ambiguïté entre deux
    // devantures voisines.
    put(doc, head.subtitle, LEFT, y - 1.5 * MM, { size: 11 });
    y += 5 * MM;
  }
  put(doc, order.reference, LEFT, y, { size: 12, bold: true });
  putRight(doc, head.when, RIGHT, y, 11);
  y += 5.5 * MM;
  if (head.externalOrderNumber !== null) {
    // Une ligne, jamais coupée : elle rapetisse plutôt que de passer la marge.
    putOnOneLine(doc, head.externalOrderNumber, LEFT, y, { size: 11, width: WIDTH });
    y += 5 * MM;
  }
  return drawMentions(doc, head, y) + 2.5 * MM;
}

/** Où, puis ce que le livreur doit savoir avant de sonner — une ligne par mention. */
function drawMentions(doc: Doc, head: DossierSheetHead, top: number): number {
  let y = top;
  const mentions = [...head.where, head.contact, head.signature, head.origin];
  for (const mention of mentions) {
    if (mention !== null) {
      put(doc, mention, LEFT, y, { size: 11, width: WIDTH });
      y += 5 * MM;
    }
  }
  return y;
}

/**
 * Sous les lignes : la note du client, comme sur la fiche de l'écran, puis
 * les consignes de l'adresse, toujours, et la procédure de livraison quand le
 * tirage la demande — chacune seulement si elle existe.
 */
function drawRemarks(
  doc: Doc,
  head: DossierSheetHead,
  top: number,
  options: { readonly room: Room; readonly withProcedure: boolean },
): number {
  const procedure = options.withProcedure ? head.procedure.join("\n") : "";
  let y = drawRemark(doc, "NOTE DU CLIENT", head.note ?? "", top, options.room);
  y = drawRemark(doc, "CONSIGNES DE L'ADRESSE", head.addressNote ?? "", y, options.room);
  return drawRemark(doc, "PROCÉDURE DE LIVRAISON", procedure, y, options.room);
}

type Room = (at: number, needed: number) => number;

/** Un texte libre sous son titre ; rien s'il est vide. */
function drawRemark(doc: Doc, title: string, text: string, top: number, room: Room): number {
  if (text === "") {
    return top;
  }
  const y = room(top, 16 * MM);
  putCaps(doc, title, LEFT, y);
  put(doc, text, LEFT, y + 5 * MM, { size: 11, width: WIDTH });
  return y + 5 * MM + doc.heightOfString(text, { width: WIDTH }) + 4 * MM;
}

/** Le QR de colisage, en bas du bon — il encode un NOM, déjà écrit en clair. */
function drawScan(doc: Doc, url: string, reference: string, y: number): void {
  const size = SCAN_SIZE;
  drawQr(doc, url, LEFT, y, size);
  put(doc, "Scanner pour signaler", LEFT + size + 6 * MM, y + 7 * MM, { size: 12, bold: true });
  put(doc, "que la commande est prête.", LEFT + size + 6 * MM, y + 12 * MM, { size: 12 });
  put(doc, reference, LEFT + size + 6 * MM, y + 18 * MM, { size: 10 });
}

/**
 * « LOT POUR LE MER. 7 OCT. » — le jour où la marchandise est attendue
 * (retrait ou livraison), pas celui où on la fabrique.
 */
export function lotBanner(stamp: DossierStamp): string {
  return `LOT POUR LE ${weekdayShortDate(stamp.serviceDay).toUpperCase()}`;
}
