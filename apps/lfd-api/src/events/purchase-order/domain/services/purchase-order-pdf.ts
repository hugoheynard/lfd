import type { Buffer } from "node:buffer";

import type { EventPurchaseOrderChange } from "@lfd/backoffice-contracts";

import {
  MM,
  parisDateTime,
  render,
  weekdayShortDate,
} from "../../../../platform/pdf/paper-pdf-kit.js";
import { PaperPages } from "../../../../platform/pdf/paper-pages.js";
import type { PurchaseOrderState } from "../entities/purchase-order.js";
import { purchaseOrderFileName } from "../value-objects/purchase-order-number.js";
import { drawPurchaseOrderChanges } from "./purchase-order-pdf-changes.js";
import {
  drawPurchaseOrderParties,
  drawPurchaseOrderStanding,
  drawPurchaseOrderWhere,
  purchaseOrderStandingText,
} from "./purchase-order-pdf-head.js";
import { drawPurchaseOrderLines } from "./purchase-order-pdf-lines.js";
import { PurchaseOrderSheet } from "./purchase-order-pdf-sheet.js";

/** Au pied de chaque page : rien ici ne se paie. */
const NOT_AN_INVOICE = "Bon de commande — ne vaut pas facture";

export interface PurchaseOrderPdfInput {
  readonly order: PurchaseOrderState;
  readonly latestVersion: number;
  /** Contre la version précédente ; `null` pour la première. */
  readonly changes: readonly EventPurchaseOrderChange[] | null;
  /** `null` : l'annuaire ne connaît pas l'auteur, le papier ne dit alors que la date. */
  readonly issuedByName: string | null;
  /** En octets PNG ou JPEG ; `null` : le fournisseur n'est pas notre atelier. */
  readonly logo: Buffer | null;
}

/**
 * **Le bon de commande d'un fournisseur en PDF**, tiré du contenu figé. Aucun
 * prix : l'entrée n'en porte pas. Un bon remplacé ou annulé le dit en grand, il
 * a pu être imprimé avant.
 */
export function renderPurchaseOrderPdf(input: PurchaseOrderPdfInput): Promise<Buffer> {
  const { order, latestVersion, changes, logo } = input;
  const standing = purchaseOrderStandingText(order, latestVersion);
  const name = `${order.number} v${String(order.version)}`;
  return render(
    order.issuedAt,
    purchaseOrderFileName(order),
    (doc) => {
      const sheet = new PurchaseOrderSheet(doc, new PaperPages(doc), `BON DE COMMANDE ${name}`);
      drawPurchaseOrderStanding(sheet, standing);
      drawPurchaseOrderParties(sheet, order.content);
      drawPurchaseOrderWhere(sheet, order);
      if (changes !== null) {
        drawPurchaseOrderChanges(sheet, changes);
      }
      drawPurchaseOrderLines(sheet, order.content.lines);
      sheet.text(issuedText(input), { size: 9.5, gap: 2 * MM });
      sheet.pages.finish({
        logo,
        headerRight: `${weekdayShortDate(order.content.day)} · ${order.content.time}`,
        headerRightBold: true,
        // Une page séparée de la première doit dire aussi que le bon ne vaut plus.
        footerLeft: standing === null ? NOT_AN_INVOICE : `${standing} · ${NOT_AN_INVOICE}`,
      });
    },
    true,
  );
}

function issuedText({ order, issuedByName }: PurchaseOrderPdfInput): string {
  const by = issuedByName === null ? "" : ` par ${issuedByName}`;
  return `Émis${by} le ${parisDateTime(order.issuedAt)}.`;
}
