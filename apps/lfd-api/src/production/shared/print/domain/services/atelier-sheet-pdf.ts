import { Buffer } from "node:buffer";

import type { ProductionOrderSnapshot } from "../../../../day/index.js";
import {
  BOLD,
  LEFT,
  MM,
  REGULAR,
  RIGHT,
  ROW_GRAY,
  WIDTH,
  drawQr,
  longDate,
  parisDate,
  put,
  putCaps,
  putRight,
  render,
  rule,
  type Doc,
} from "../../../../../platform/pdf/paper-pdf-kit.js";
import { drawCountPie } from "./count-color-pie.js";
import { figureFontSize, lineFigure, piecesOfLines } from "./line-tally.js";
import type { CountColorShare } from "./count-color-shares.js";
import { drawLineMentions, lineMentionsHeight } from "./line-mentions-pdf.js";
import { type CountPaperRow, MADE_TO_ORDER_MENTION } from "./made-to-order.js";
import { drawRouting } from "./order-routing-pdf.js";
import { drawExternalOrderNumber } from "./external-order-number-pdf.js";
import { dossierSheetHeadOf, externalOrderNumberLine } from "./dossier-sheet-head.js";
import { PaperPages } from "../../../../../platform/pdf/paper-pages.js";

/**
 * **Les papiers du fournil** — la feuille d'une commande, et le compte du jour.
 *
 * ## Ce qu'ils ne portent PAS, et pourquoi c'est structurel
 *
 * **Aucun montant.** Le fournil fabrique, il ne facture pas. Ce n'est pas une
 * consigne appliquée au rendu : `ProductionOrderSnapshot` n'a pas de champ de
 * prix, donc il n'y a rien à laisser vide et rien à remplir par distraction.
 *
 * ## Le QR, lui, s'imprime — et c'est l'inverse du bon de commande
 *
 * 🔴 Les deux codes n'ont pas la même nature, et c'est toute la règle : celui du
 * comptoir encode un **secret** (le jeton de retrait), celui de l'atelier encode
 * un **nom** (`/colisage/{référence}`). Un secret sur un papier qui voyage dans
 * un carton se ferait scanner par le coursier ; une référence, non — elle est
 * déjà écrite en toutes lettres au-dessus.
 *
 * Scanner ce code ouvre l'écran qui déclare la commande prête. C'est le geste
 * que l'atelier faisait au stylo.
 *
 * ## Déterminisme
 *
 * Mêmes entrées, mêmes octets : les dates viennent de la journée et de la
 * clôture, jamais de l'horloge, et `Producer`/`Creator` sont posés en dur pour
 * qu'une montée de `pdfkit` ne change pas un document déjà archivé.
 */

/**
 * **La feuille d'une commande.** Ce qu'on prépare, pour qui, et où ça va.
 *
 * `colisageUrl` est vide quand l'origine du back-office n'est pas configurée :
 * on n'imprime alors AUCUN code, plutôt qu'un carré qui ne mènerait nulle part
 * une fois scanné devant un four.
 *
 * `color` est la pastille de la commande (§0 bis du plan de la planche des
 * documents v2, 2026-10-22), devant son acheminement depuis le 2026-10-25
 * (« Retrait Village · pro ») — `null` : aucune pastille.
 *
 * Titrée « ORD-0001 // Fiche de préparation » dans l'en-tête au logo de chaque
 * page, comme le dossier du jour (Hugo, 2026-10-25) ; une fiche qui déborde
 * porte « (1/2) », « (2/2) ».
 */
export function renderAtelierSheetPdf(
  order: ProductionOrderSnapshot,
  sheet: { readonly serviceDay: string; readonly closedAt: Date; readonly logo: Buffer },
  colisageUrl: string,
  color: string | null,
): Promise<Buffer> {
  return render(
    sheet.closedAt,
    `Fiche d'atelier ${order.reference}`,
    (doc) => {
      const pages = new PaperPages(doc);
      let y = pages.open(`${order.reference} // Fiche de préparation`);
      drawRouting(doc, order, color, { right: RIGHT, y, size: 12 });
      put(doc, order.reference, LEFT, y, { size: 13, bold: true });
      const external = externalOrderNumberLine(order.sheetDetails?.externalOrderNumber ?? null);
      y = drawExternalOrderNumber(doc, external, y + 7 * MM, 11);
      y = drawParties(doc, order, y);
      y = drawLines(doc, order, y, (at, needed) => pages.room(at, needed));
      if (colisageUrl !== "") {
        drawScan(doc, colisageUrl, order.reference, pages.room(y + 4 * MM, SCAN + 4 * MM));
      }
      pages.finish({
        logo: sheet.logo,
        headerRight: longDate(sheet.serviceDay),
        footerLeft: `Journée arrêtée le ${parisDate(sheet.closedAt)}`,
      });
    },
    true,
  );
}

const SCAN = 30 * MM;

/** Pour qui, et où ça va ; rend le `y` sous le trait. */
function drawParties(doc: Doc, order: ProductionOrderSnapshot, top: number): number {
  let y = top;
  rule(doc, y, 2);
  y += 5 * MM;
  putCaps(doc, "CLIENT", LEFT, y);
  const half = LEFT + WIDTH / 2;
  putCaps(doc, "DESTINATION", half, y);
  y += 5 * MM;
  // Le nom du bon figé, comme au dossier : un sous-compte y porte son principal.
  const name = dossierSheetHeadOf(order).title;
  const nameWidth = half - LEFT - 6 * MM;
  put(doc, name, LEFT, y, { size: 14, bold: true, width: nameWidth });
  const nameTall = doc.font(BOLD).fontSize(14).heightOfString(name, { width: nameWidth });
  put(doc, order.destination, half, y, { size: 12, width: RIGHT - half });
  // Une adresse longue passe sur deux lignes : le trait descend avec elle.
  const tall = doc
    .font(REGULAR)
    .fontSize(12)
    .heightOfString(order.destination, { width: RIGHT - half });
  y += Math.max(8 * MM, tall + 3 * MM, nameTall + 2 * MM);
  rule(doc, y, 1);
  return y;
}

/** Les lignes à préparer ; rend le `y` sous la dernière. */
function drawLines(
  doc: Doc,
  order: ProductionOrderSnapshot,
  top: number,
  room: (at: number, needed: number) => number,
): number {
  // Un article au poids compte pour une ligne dans ce total (P6).
  const pieces = piecesOfLines(order.lines);
  let y = top + 5 * MM;
  putCaps(doc, `À PRÉPARER — ${String(pieces)} pièces`, LEFT, y);
  y += 6 * MM;
  for (const line of order.lines) {
    y = room(y, 10 * MM + lineMentionsHeight(line));
    // La quantité en GROS, à gauche : c'est le seul chiffre qu'on lit à un
    // mètre, les mains prises. Le nom suit, le SKU ferme la ligne.
    put(doc, lineFigure(line), LEFT, y - 1.2 * MM, { size: figureFontSize(line, 18), bold: true });
    put(doc, line.productName, LEFT + 18 * MM, y, { size: 13, width: WIDTH - 60 * MM });
    putRight(doc, line.sku, RIGHT, y + 1 * MM, 9);
    // Sous le nom : « SUR MESURE », puis les options.
    y += drawLineMentions(doc, line, { x: LEFT + 18 * MM, y, width: WIDTH - 60 * MM });
    y += 6.4 * MM;
    rule(doc, y, 0.6, ROW_GRAY);
    y += 3 * MM;
  }
  return y;
}

/** Le QR de colisage. */
function drawScan(doc: Doc, url: string, reference: string, y: number): void {
  drawQr(doc, url, LEFT, y, SCAN);
  put(doc, "Scanner pour signaler", LEFT + SCAN + 6 * MM, y + 8 * MM, { size: 12, bold: true });
  put(doc, "que la commande est prête.", LEFT + SCAN + 6 * MM, y + 13 * MM, { size: 12 });
  // ⚠️ Ce code encode un NOM, pas un secret : la référence est déjà écrite
  // en toutes lettres au-dessus. C'est ce qui l'autorise sur un papier.
  put(doc, reference, LEFT + SCAN + 6 * MM, y + 20 * MM, { size: 10 });
}

/**
 * **Le compte à produire d'une journée** — combien de chaque article, tous
 * clients confondus.
 *
 * ⚠️ **Aucun nom de client n'y figure.** C'est un compte de matière, pas une
 * liste de commandes : le fournil s'en sert pour lancer des fournées, pas pour
 * préparer des sacs. La feuille par commande, elle, nomme le client — les deux
 * ne se remplacent pas.
 *
 * `shares` est la répartition du jour entre les couleurs de destination : UN
 * camembert en haut, à droite du total (Hugo, 2026-10-22), sans un mot. Vide :
 * aucun camembert.
 *
 * `items` : les lignes de `countPaperRowsOf` — la part sur mesure d'un article
 * y a sa propre ligne, marquée « SUR MESURE » (plan
 * `plan-sur-mesure-partout.md`, Q2). « N articles » compte des références,
 * pas des lignes.
 *
 * `sheet.planVersion` : la version du plan que le compte imprime, dite en
 * en-tête (« Version 3 », `les-versions-du-plan.md`) ; absente
 * ou `null` (journée arrêtée avant les versions, spécimen) : le jour seul.
 */
export function renderProductionCountPdf(
  items: readonly CountPaperRow[],
  sheet: {
    readonly serviceDay: string;
    readonly closedAt: Date;
    readonly logo: Buffer;
    readonly planVersion?: number | null;
  },
  shares: readonly CountColorShare[],
): Promise<Buffer> {
  return render(
    sheet.closedAt,
    `Compte à produire ${sheet.serviceDay}`,
    (doc) => {
      const pages = new PaperPages(doc);
      let y = pages.open("Compte à produire");
      const total = piecesOfLines(items);
      const articles = new Set(items.map((item) => item.sku)).size;
      putCaps(doc, `${String(articles)} articles, ${String(total)} pièces`, LEFT, y);
      if (shares.length > 0) {
        drawCountPie(doc, shares, { x: RIGHT - PIE, y: y + PIE - 1 * MM }, PIE);
        y += 2 * PIE - 2 * MM;
      }
      y += 7 * MM;
      for (const item of items) {
        y = pages.room(y, item.madeToOrder ? 15 * MM : 11 * MM);
        put(doc, lineFigure(item), LEFT, y - 1.5 * MM, {
          size: figureFontSize(item, 20),
          bold: true,
        });
        put(doc, item.productName, LEFT + 22 * MM, y, { size: 14, width: WIDTH - 64 * MM });
        putRight(doc, item.sku, RIGHT, y + 1.5 * MM, 9);
        if (item.madeToOrder) {
          putCaps(doc, MADE_TO_ORDER_MENTION, LEFT + 22 * MM, y + 6.5 * MM);
          y += 4 * MM;
        }
        y += 7 * MM;
        rule(doc, y, 0.6, ROW_GRAY);
        y += 3.5 * MM;
      }
      const version = sheet.planVersion ?? null;
      pages.finish({
        logo: sheet.logo,
        headerRight:
          version === null
            ? longDate(sheet.serviceDay)
            : `${longDate(sheet.serviceDay)} · Version ${String(version)}`,
        footerLeft: `Arrêté le ${parisDate(sheet.closedAt)} — il ne se recalcule pas.`,
      });
    },
    true,
  );
}

/**
 * `v2` (2026-10-25, Hugo) : en-tête au logo, « ORD-… // Fiche de
 * préparation », acheminement « Retrait <site> · pro » derrière la pastille,
 * numéro de page encadré. Sans version avant elle.
 */
export const ATELIER_LAYOUT_VERSION = "v2";

/**
 * La mise en page du compte à produire. `v3` : l'en-tête dit la version du
 * plan. Un compte archivé sous l'ancienne clé n'est jamais resservi.
 */
export const COUNT_LAYOUT_VERSION = "v3";

/**
 * La mise en page des comptes rangés par tirage, figée : ils ne portent pas
 * de version, leur en-tête n'a pas changé, et leur clé ne doit pas bouger.
 */
const RUN_KEYED_COUNT_LAYOUT = "v2";

/** Le rayon du camembert du jour. */
const PIE = 6 * MM;

/**
 * La clé du compte à produire. **Une par version du plan**
 * (`les-versions-du-plan.md`), `n` lu sur la journée chargée.
 * Une journée sans numéro (arrêtée avant les versions) garde la clé par
 * tirage — l'instant de l'arrêt, puis du dernier retirage — et la mise en page
 * {@link RUN_KEYED_COUNT_LAYOUT} : les comptes déjà rangés restent atteints.
 */
export function productionCountPdfKey(
  serviceDay: string,
  closedAt: Date,
  retakenAt: Date | null,
  planVersion: number | null = null,
): string {
  return planVersion === null
    ? `${serviceDay}/compte-a-produire-${RUN_KEYED_COUNT_LAYOUT}-${printRunStamp(closedAt, retakenAt)}.pdf`
    : `${serviceDay}/compte-a-produire-${COUNT_LAYOUT_VERSION}-version-${String(planVersion)}.pdf`;
}

/**
 * **Le tirage, dans un nom de fichier** : l'instant de l'arrêt, puis celui du
 * dernier retirage s'il y en a un. Deux tirages distincts d'une journée ont
 * toujours deux noms distincts.
 */
export function printRunStamp(closedAt: Date, retakenAt: Date | null): string {
  const closed = `arret-${fileSafe(closedAt)}`;
  return retakenAt === null ? closed : `${closed}-retirage-${fileSafe(retakenAt)}`;
}

function fileSafe(at: Date): string {
  return at.toISOString().replace(/[:.]/g, "-");
}

/**
 * La clé d'une feuille d'atelier.
 *
 * Le préfixe `orders/{orderId}/` est le MÊME que dans le bucket des pièces
 * client, et c'est voulu : les papiers d'une commande se retrouvent sous son
 * identifiant, où qu'ils vivent. Ce qui les sépare est le bucket — donc la
 * durée de vie et le jeton —, pas le chemin.
 *
 * La version de mise en page entre dans le nom, comme pour le dossier du jour :
 * une fiche archivée sous l'ancien papier n'est jamais resservie.
 */
export function atelierSheetPdfKey(orderId: string): string {
  return `orders/${orderId}/fiche-atelier-${ATELIER_LAYOUT_VERSION}.pdf`;
}
