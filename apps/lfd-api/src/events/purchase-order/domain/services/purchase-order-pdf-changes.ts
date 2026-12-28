import type { EventPurchaseOrderChange } from "@lfd/backoffice-contracts";

import { LEFT, MM, WIDTH } from "../../../../platform/pdf/paper-pdf-kit.js";
import { strokeBox } from "../../../../platform/pdf/paper-pdf-shapes.js";
import type { PurchaseOrderSheet, SheetText } from "./purchase-order-pdf-sheet.js";

const PAD = 4 * MM;
const INNER = WIDTH - 2 * PAD;
const TITLE: SheetText = { size: 11.5, bold: true };
const ROW: SheetText = { size: 10.5 };
const ROW_GAP = 1.2 * MM;

/**
 * **L'encadré de ce qui change** depuis la version que le fournisseur a déjà. Il
 * se referme au bas d'une page et se rouvre sur la suivante.
 */
export function drawPurchaseOrderChanges(
  sheet: PurchaseOrderSheet,
  changes: readonly EventPurchaseOrderChange[],
): void {
  const rows = changes.length === 0 ? ["Aucun changement."] : changes.map(changeText);
  const title = "Changements depuis la version précédente";
  const titleHeight = sheet.heightOf(title, TITLE, INNER) + 2 * MM;
  const [first = ""] = rows;
  sheet.room(2 * PAD + titleHeight + sheet.heightOf(first, ROW, INNER) + ROW_GAP);
  let top = sheet.y;
  sheet.y += PAD;
  sheet.putAt(title, LEFT + PAD, sheet.y, TITLE, INNER);
  sheet.y += titleHeight;
  for (const row of rows) {
    const height = sheet.heightOf(row, ROW, INNER) + ROW_GAP;
    if (!sheet.fits(height + PAD)) {
      frame(sheet, top);
      sheet.room(height + PAD);
      top = sheet.y;
      sheet.y += PAD;
    }
    sheet.putAt(row, LEFT + PAD, sheet.y, ROW, INNER);
    sheet.y += height;
  }
  frame(sheet, top);
  sheet.y += PAD + 7 * MM;
}

function frame(sheet: PurchaseOrderSheet, top: number): void {
  const height = sheet.y - top + PAD - ROW_GAP;
  strokeBox(sheet.doc, { x: LEFT, y: top, width: WIDTH, height }, 1.2);
}

/** En toutes lettres : la flèche n'existe pas dans les polices du PDF. */
function changeText({ kind, label, from, to }: EventPurchaseOrderChange): string {
  if (kind === "added") {
    return `Ajouté : ${label}${to === null ? "" : `, ${to}`}`;
  }
  if (kind === "removed") {
    return `Retiré : ${label}${from === null ? "" : `, ${from}`}`;
  }
  if (from === null && to === null) {
    return label;
  }
  return `${label} : ${to ?? "retiré"}${from === null ? " (ajouté)" : ` au lieu de ${from}`}`;
}
