import type { WorkshopLineRole } from "@lfd/backoffice-contracts";

import type { DayDossier, DossierRecapGroup } from "./day-dossier.js";
import type { MakeRoom } from "./day-dossier-resupplies-pdf.js";
import { methodSplitOf } from "./dossier-addressees.js";
import { figureFontSize, lineFigure } from "../../../shared/print/index.js";
import { optionPartsOf } from "./option-parts.js";
import {
  LEFT,
  MM,
  RIGHT,
  ROW_GRAY,
  WIDTH,
  put,
  putCaps,
  putRight,
  rule,
  type Doc,
} from "../../../../platform/pdf/paper-pdf-kit.js";

/**
 * **Le récapitulatif du dossier, en PDF** — les fiches de poste, une par
 * rayon (R3d-bis du réassort, Hugo 2026-10-21 : « comprendre le volume global
 * par produit »). Chaque produit dit d'abord son TOTAL, commandes + réassorts,
 * en gros ; la part de réassort vient en second, en petit (« dont 18
 * réassort »), jamais à part du total, et les options de même (« dont 12
 * tranché »).
 */

function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count > 1 ? "s" : ""}`;
}

/**
 * « dont 18 réassort » ou « dont 1,25 kg réassort » — le détail, jamais le
 * chiffre principal. Le rayon le dit en pièces (un réassort au poids pour
 * une), la ligne dans son unité : des grammes ne s'ajoutent pas à des pièces.
 */
function resupplyPart(figure: string): string {
  return `dont ${figure} réassort`;
}

/**
 * « N commandes (R en retrait, L en livraison) · M réassorts · P pièces dont
 * Q de réassort » — le lot compté, en une phrase. Une part à zéro ne s'écrit
 * pas : « 3 commandes (3 en retrait) · 12 pièces ».
 */
export function lotCount(dossier: DayDossier): string {
  const pickup = dossier.sheets.filter((order) => order.fulfillmentMethod === "pickup").length;
  const split = methodSplitOf(pickup, dossier.sheets.length - pickup);
  const orders = plural(dossier.sheets.length, "commande");
  const parts = [
    dossier.sheets.length === 0 ? "" : split === "" ? orders : `${orders} (${split})`,
    dossier.resupplySheets.length === 0 ? "" : plural(dossier.resupplySheets.length, "réassort"),
    plural(dossier.pieces, "pièce"),
  ].filter((part) => part !== "");
  const lot = parts.join(" · ");
  return dossier.resupplyPieces === 0
    ? lot
    : `${lot} dont ${String(dossier.resupplyPieces)} de réassort`;
}

/** Ce que la fiche écrit d'un rôle — les mots de l'écran. */
const ROLE_MENTIONS: Readonly<Record<WorkshopLineRole, string>> = {
  step: "étape",
  finishes: "finit",
};

/**
 * Le nom du produit, suivi de « · étape » ou « · finit » quand il est rangé
 * sous plusieurs postes ; seul, son poste le finit sans le dire.
 */
export function recapNameOf(productName: string, role: WorkshopLineRole | undefined): string {
  return role === undefined ? productName : `${productName} · ${ROLE_MENTIONS[role]}`;
}

/**
 * Une fiche de poste : son total, puis ses produits. Le rayon est le titre
 * de la page (« Viennoiserie — total à produire »), posé par le cadre. Rend le
 * `y` dessous.
 */
export function drawRecapGroup(
  doc: Doc,
  group: DossierRecapGroup,
  top: number,
  room: MakeRoom,
): number {
  let y = top;
  putCaps(
    doc,
    `TOTAL À PRODUIRE · ${plural(group.lines.length, "article").toUpperCase()}`,
    LEFT,
    y,
  );
  y += 5 * MM;
  put(doc, plural(group.quantity, "pièce"), LEFT, y, { size: 22, bold: true });
  if (group.resupplyQuantity > 0) {
    putRight(doc, resupplyPart(String(group.resupplyQuantity)), RIGHT, y + 3 * MM, 11);
  }
  y += 10 * MM;
  rule(doc, y, 1.5);
  y += 4 * MM;
  for (const line of group.lines) {
    const intertitle = group.intertitles?.get(line.sku);
    if (intertitle !== undefined) {
      // Une sous-catégorie, dans la page de sa racine (2026-10-30) : un
      // intertitre, jamais une page à elle.
      y = room(y, 18 * MM);
      putCaps(doc, intertitle.toUpperCase(), LEFT, y);
      y += 6 * MM;
    }
    const details = [
      ...optionPartsOf(line.saleUnit, line.options ?? []),
      ...(line.resupplyQuantity > 0
        ? [resupplyPart(lineFigure({ quantity: line.resupplyQuantity, saleUnit: line.saleUnit }))]
        : []),
    ];
    y = room(y, (10 + 5 * details.length) * MM);
    put(doc, lineFigure(line), LEFT, y - 1.2 * MM, { size: figureFontSize(line, 16), bold: true });
    put(doc, recapNameOf(line.productName, group.roles.get(line.sku)), LEFT + 20 * MM, y, {
      size: 12,
      width: WIDTH - 75 * MM,
    });
    putRight(doc, line.sku, RIGHT - 22 * MM, y + 1 * MM, 9);
    // Sur combien de commandes ça se répartit : 240 en 3 fois ne se prépare
    // pas comme 240 en 40.
    if (line.orderCount > 0) {
      putRight(
        doc,
        `${String(line.orderCount)} cde${line.orderCount > 1 ? "s" : ""}`,
        RIGHT,
        y,
        10,
      );
    }
    for (const detail of details) {
      y += 5 * MM;
      put(doc, detail, LEFT + 20 * MM, y, { size: 9 });
    }
    y += 6 * MM;
    rule(doc, y, 0.6, ROW_GRAY);
    y += 3 * MM;
  }
  return y + 4 * MM;
}
