import type { Buffer } from "node:buffer";

import type { DeliveryNoteDrawing } from "../../../channels/commerce/planned-delivery-notes.reader.js";
import { type PlanSigner, signedVerb, staffSigner } from "../../../day/index.js";
import { todayOf } from "../../../day/index.js";
import type { DayDossier } from "./day-dossier.js";
import type { CalendarPage } from "./day-dossier-calendar.js";
import { drawCalendarPage } from "./day-dossier-calendar-pdf.js";
import { drawDossierCover } from "./day-dossier-cover-pdf.js";
import { drawOrder, lotBanner } from "./day-dossier-order-sheet-pdf.js";
import { drawRecapGroup } from "./day-dossier-recap-pdf.js";
import { drawPickupTable } from "./day-dossier-pickup-table-pdf.js";
import { drawResupplySheet } from "./day-dossier-resupplies-pdf.js";
import { cratePickupsOf } from "./day-dossier-crates.js";
import { drawCratePickups } from "./day-dossier-crates-pdf.js";
import {
  FUNCTION_SHEET_BAND,
  type PreparedEventSheets,
  drawFunctionSheets,
  functionSheetsFooter,
} from "./day-dossier-function-sheets-pdf.js";
import {
  type DossierPart,
  type DossierSelection,
  WHOLE_DOSSIER,
  copiesOf,
  partsOf,
  selectedRecap,
} from "./day-dossier-selection.js";
import {
  BLACK,
  BOLD,
  MARGIN_X,
  MM,
  PAGE_WIDTH,
  parisDateTime,
  render,
  weekdayShortDate,
  type Doc,
} from "../../../../platform/pdf/paper-pdf-kit.js";
import { contentRightOf, PaperPages } from "../../../../platform/pdf/paper-pages.js";
import { type PdfOverlay, overlaidPdf } from "../../../../platform/pdf/embedded-pdf.js";
import {
  PROVISIONAL_FOOTER,
  PROVISIONAL_STAMP_RED,
  type ProvisionalStamp,
  provisionalStampLines,
} from "./provisional-stamp.js";

/**
 * **Le dossier du jour, en PDF** — couverture, un rayon par page, un bon par
 * commande suivi de son BL, le tableau des retraits particuliers quand la
 * maison les y range — suivi de leurs BL si elle les veut —, un bon par réassort, puis les fiches de fonction
 * des événements du jour, en UN fichier
 * (`documentation/fournil/dossier-prod-du-jour.md`). Le lot est compté, chaque
 * bon numéroté, et aucun montant n'y figure. Déterministe : ses dates
 * viennent de la clôture et du retirage, jamais de l'horloge.
 */

/** Les instants qui datent le papier. */
export interface DossierStamp {
  readonly serviceDay: string;
  readonly closedAt: Date;
  /** Qui l'a arrêté — `null` : inconnu (journée arrêtée avant 2026-10-06). */
  readonly closedBy: PlanSigner | null;
  /** Le dernier retirage, `null` tant que la journée porte son tirage d'origine. */
  readonly retakenAt: Date | null;
  /** Qui a complété, nom figé au retirage ; `null` si inconnu. */
  readonly retakenByName: string | null;
  /** Le tirage : 1 à l'arrêt, plus un à chaque retirage. */
  readonly printRun: number;
  /**
   * Une impression **provisoire**, tirée avant l'arrêt : chaque page le dit par
   * un tampon rouge en tête (« PROVISOIRE · 26/11 · tiré à 11:15 · #4 ») et au pied. Absente ou `null` : le
   * papier arrêté.
   */
  readonly provisional?: ProvisionalStamp | null;
}

/**
 * Ce que le dossier pose à côté de la journée figée, lu au tirage.
 *
 * - `colisageUrlOf` rend l'URL du QR d'un bon, ou une chaîne vide — aucun code
 *   n'est alors imprimé, comme sur la feuille d'atelier.
 * - `colors` porte la pastille de chaque commande, par `orderId`, posée devant
 *   son acheminement ; une commande absente n'en a pas.
 * - `resupplyColors` porte, par `siteId`, la teinte de réassort du site.
 * - `deliveryNotes` porte, par `orderId`, le BL imprimé derrière le bon.
 * - `functionSheets` porte les fiches de fonction des événements du jour,
 *   jointes à la fin ; absent : aucune ; `null` : illisibles, le pied le dit.
 */
export interface DossierPrint {
  readonly logo: Buffer;
  readonly colisageUrlOf: (reference: string) => string;
  readonly colors: ReadonlyMap<string, string>;
  readonly resupplyColors: ReadonlyMap<string, string>;
  readonly deliveryNotes: ReadonlyMap<string, DeliveryNoteDrawing>;
  readonly functionSheets?: readonly PreparedEventSheets[] | null;
  /**
   * Les bons portent la procédure de livraison figée sur la commande — le
   * réglage `dossierDeliveryProcedure`. Absent : non. La note de l'adresse,
   * elle, est toujours imprimée.
   */
  readonly deliveryProcedure?: boolean;
}

/**
 * Les parties et rayons d'un tirage partiel (les commandes sont filtrées par
 * l'appelant, `selectedOrders`), et la mention d'en-tête qui le dit.
 */
export interface DossierExtract {
  readonly selection: DossierSelection;
  /** « sélection : 3 commandes sur 14 », `null` : toutes les commandes. */
  readonly notice: string | null;
}

/** Le dossier entier, sans mention : le papier de l'arrêt. */
export const WHOLE_EXTRACT: DossierExtract = { selection: WHOLE_DOSSIER, notice: null };

/**
 * Rend le dossier, ou les parties choisies. Le folio compte les pages du
 * fichier tiré, fiches de fonction comprises : une feuille manquante se voit
 * toujours.
 */
export async function renderDayDossierPdf(
  dossier: DayDossier,
  stamp: DossierStamp,
  print: DossierPrint,
  /** Le calendrier par tranche, une page paysage par catégorie — vide : aucune. */
  calendar: readonly CalendarPage[] = [],
  extract: DossierExtract = WHOLE_EXTRACT,
): Promise<Buffer> {
  const { selection } = extract;
  const parts = partsOf(selection);
  /** Les exemplaires d'une partie, 0 quand elle n'est pas cochée. */
  const copies = (part: DossierPart): number => (parts.has(part) ? copiesOf(selection, part) : 0);
  let overlays: readonly PdfOverlay[] = [];
  const paper = await render(
    stamp.retakenAt ?? stamp.closedAt,
    `Dossier du jour ${stamp.serviceDay}`,
    (doc) => {
      const pages = new PaperPages(doc);
      const room = (at: number, needed: number): number => pages.room(at, needed);
      const drawCover = (): void => {
        const top = pages.open("Dossier de production");
        drawDossierCover(doc, dossier, stamp.serviceDay, top, room, {
          orders: print.colors,
          resupplies: print.resupplyColors,
        });
      };
      for (let copy = 0; copy < copies("cover"); copy += 1) {
        drawCover();
      }
      drawRecapWithCalendars(
        doc,
        pages,
        selectedRecap(dossier.recap, extract.selection),
        calendar,
        { recap: copies("recap"), calendar: copies("calendar") },
      );
      drawOrders(doc, pages, dossier, {
        stamp,
        print,
        orders: copies("orders"),
        deliveryNotes: copies("deliveryNotes"),
      });
      drawPickupTable(doc, pages, dossier.pickupTable, {
        copies: copies("pickupTable"),
        banner: lotBanner(stamp),
      });
      drawPickupTableNotes(pages, dossier, print, copies("deliveryNotes"));
      drawResupplies(doc, pages, dossier, { stamp, print, copies: copies("resupplies") });
      if (parts.has("functionSheets")) {
        overlays = drawFunctionSheets(
          doc,
          pages,
          print.functionSheets ?? [],
          copies("functionSheets"),
        );
      }
      // La dernière partie : la récupération de contenant (Hugo, 2026-12-06).
      // Sans contenant à récupérer, aucune page : un lot ordinaire n'en a pas.
      const pickups = cratePickupsOf(stamp.serviceDay, dossier.sheets);
      const crateCopies = pickups.length === 0 ? 0 : copies("crates");
      for (let copy = 0; copy < crateCopies; copy += 1) {
        drawCratePickups(
          doc,
          pickups,
          pages.open("Récupération de contenant"),
          lotBanner(stamp),
          room,
        );
      }
      // Les parties tirées n'ont rien à dire ce jour-là (aucun contenant, aucun
      // événement) : la couverture, plutôt qu'un papier sans page.
      if (pages.empty) {
        drawCover();
      }
      // Une impression provisoire n'a pas de bandeau : son tampon le remplace.
      const header = (stamp.provisional ?? null) === null ? dossierHeader(stamp) : null;
      pages.finish({
        logo: print.logo,
        headerRight: [header, extract.notice].filter((text) => text !== null).join(" · "),
        headerRightBold: true,
        footerLeft: functionSheetsFooter(
          stampLine(stamp),
          parts.has("functionSheets") && print.functionSheets === null,
        ),
      });
      drawProvisionalStamps(doc, stamp.serviceDay, stamp.provisional ?? null);
    },
    true,
  );
  return overlaidPdf(paper, overlays, FUNCTION_SHEET_BAND);
}

const STAMP_WIDTH = 50 * MM;
const STAMP_HEIGHT = 14 * MM;
/** Le haut du tampon : dans la bande d'en-tête, à hauteur du logo. */
const STAMP_TOP = 8 * MM;
const STAMP_TILT_DEGREES = -4;

/**
 * **Le tampon d'une impression provisoire** (Hugo, 2026-11-28) : sur CHAQUE
 * page, BL compris, « PROVISOIRE » et l'heure du tirage en rouge, encadrés
 * et légèrement penchés comme un tampon encreur. Le bandeau d'en-tête le
 * disait déjà, en noir ; une feuille posée au fournil doit le crier — un
 * provisoire pris pour le dossier arrêté fait chercher des BL qui ne
 * naissent qu'à l'arrêt.
 */
function drawProvisionalStamps(
  doc: Doc,
  serviceDay: string,
  provisional: ProvisionalStamp | null,
): void {
  if (provisional === null) {
    return;
  }
  const [title, detail] = provisionalStampLines(serviceDay, provisional);
  const range = doc.bufferedPageRange();
  const x = PAGE_WIDTH - MARGIN_X - STAMP_WIDTH - 2 * MM;
  const y = STAMP_TOP;
  for (let page = range.start; page < range.start + range.count; page += 1) {
    doc.switchToPage(page);
    doc.save();
    doc.rotate(STAMP_TILT_DEGREES, { origin: [x + STAMP_WIDTH / 2, y + STAMP_HEIGHT / 2] });
    doc.opacity(0.85);
    doc
      .lineWidth(2)
      .strokeColor(PROVISIONAL_STAMP_RED)
      .rect(x, y, STAMP_WIDTH, STAMP_HEIGHT)
      .stroke();
    doc.fillColor(PROVISIONAL_STAMP_RED);
    doc
      .font(BOLD)
      .fontSize(16)
      .text(title, x, y + 1.8 * MM, {
        width: STAMP_WIDTH,
        align: "center",
        lineBreak: false,
      });
    doc
      .font(BOLD)
      .fontSize(9)
      .text(detail, x, y + 8.6 * MM, {
        width: STAMP_WIDTH,
        align: "center",
        lineBreak: false,
      });
    doc.restore();
  }
  doc.fillColor(BLACK).strokeColor(BLACK).opacity(1);
}

/**
 * Ce que la boucle des bons lit au-delà du dossier : les exemplaires de la
 * fiche et du BL, 0 pour une partie non cochée.
 */
interface OrdersPass {
  readonly stamp: DossierStamp;
  readonly print: DossierPrint;
  readonly orders: number;
  readonly deliveryNotes: number;
}

/**
 * Un bon par commande, chacun suivi de son BL — l'un, l'autre ou les deux.
 * Une commande du tableau des retraits particuliers n'a pas de bon ; son BL, quand
 * le format l'imprime, suit le tableau ({@link drawPickupTableNotes}).
 */
function drawOrders(doc: Doc, pages: PaperPages, dossier: DayDossier, pass: OrdersPass): void {
  const room = (at: number, needed: number): number => pages.room(at, needed);
  const tabled = new Set(
    dossier.pickupTable.flatMap((site) => site.rows.map((row) => row.orderId)),
  );
  const sheets = dossier.sheets.filter((order) => !tabled.has(order.orderId));
  sheets.forEach((order, index) => {
    const rank = `bon ${String(index + 1)}/${String(sheets.length)}`;
    for (let copy = 0; copy < pass.orders; copy += 1) {
      const top = pages.open(`${order.reference} — Fiche de commande`);
      drawOrder(doc, order, { top, rank, stamp: pass.stamp, room }, pass.print);
    }
    const note = pass.print.deliveryNotes.get(order.orderId);
    if (note !== undefined) {
      for (let copy = 0; copy < pass.deliveryNotes; copy += 1) {
        pages.foreign(note);
      }
    }
  });
}

/**
 * Les BL des commandes du tableau, derrière lui et dans son ordre : point par
 * point, de l'heure la plus tôt à la plus tardive.
 */
function drawPickupTableNotes(
  pages: PaperPages,
  dossier: DayDossier,
  print: DossierPrint,
  copies: number,
): void {
  if (dossier.pickupTableNotes !== true) {
    return;
  }
  for (const { orderId } of dossier.pickupTable.flatMap((site) => site.rows)) {
    const note = print.deliveryNotes.get(orderId);
    for (let copy = 0; note !== undefined && copy < copies; copy += 1) {
      pages.foreign(note);
    }
  }
}

/** Ce que la boucle des réassorts lit : les exemplaires, 0 pour une partie non cochée. */
interface ResuppliesPass {
  readonly stamp: DossierStamp;
  readonly print: DossierPrint;
  readonly copies: number;
}

/** Un bon par réassort, numérotés, chacun répété d'affilée. */
function drawResupplies(
  doc: Doc,
  pages: PaperPages,
  dossier: DayDossier,
  pass: ResuppliesPass,
): void {
  const room = (at: number, needed: number): number => pages.room(at, needed);
  dossier.resupplySheets.forEach((resupply, index) => {
    const rank = `réassort ${String(index + 1)}/${String(dossier.resupplySheets.length)}`;
    for (let copy = 0; copy < pass.copies; copy += 1) {
      const top = pages.open("Fiche de réassort");
      drawResupplySheet(
        doc,
        resupply,
        top,
        lotBanner(pass.stamp),
        rank,
        room,
        pass.print.resupplyColors.get(resupply.siteId) ?? null,
      );
    }
  });
}

/** Combien d'exemplaires de chaque page d'un rayon : son total, son calendrier (0 : aucune). */
export interface RecapPages {
  readonly recap: number;
  readonly calendar: number;
}

/**
 * Chaque rayon : son total du jour, puis son calendrier par tranche horaire
 * juste derrière (Hugo, 2026-11-02 : « pour respecter un ordre logique »).
 * La partie « un rayon et son calendrier » du dossier, que la simulation du
 * catalogue rend aussi.
 */
export function drawRecapWithCalendars(
  doc: Doc,
  pages: PaperPages,
  recap: DayDossier["recap"],
  calendar: readonly CalendarPage[],
  which: RecapPages = { recap: 1, calendar: 1 },
): void {
  const room = (at: number, needed: number): number => pages.room(at, needed);
  const calendarOf = new Map(calendar.map((page) => [page.label, page]));
  for (const group of recap) {
    for (let copy = 0; copy < which.recap; copy += 1) {
      drawRecapGroup(doc, group, pages.open(`${group.label} — total à produire`), room);
    }
    const page = calendarOf.get(group.label);
    if (page === undefined || page.rows.length === 0) {
      continue;
    }
    for (let copy = 0; copy < which.calendar; copy += 1) {
      const top = pages.openLandscape(`${page.label} — par tranche horaire`);
      drawCalendarPage(doc, page, top, room, contentRightOf("landscape"));
    }
  }
}

/**
 * La clé d'archive. **Une par version du plan** (`les-versions-du-plan.md`) : `<jour>/dossier-du-jour-<mise en page>-version-<n>.pdf`, `n` lu sur
 * la journée chargée — l'état et son numéro viennent de la même ligne, si bien
 * qu'un lecteur range toujours l'état `n` sous la clé `n`. Les dossiers sortis
 * restent rangés : ils sont la trace de ce que le fournil a reçu.
 *
 * Une journée sans numéro (arrêtée avant les versions) garde la clé **par
 * tirage** — l'instant de l'arrêt, puis celui du dernier retirage — : les
 * dossiers déjà rangés restent atteints.
 *
 * Toute mise en page qui change ce qu'un dossier déjà archivé dirait monte
 * cette version : changer la clé laisse l'ancien en place sans jamais le
 * resservir. ⚠️ Elle entre aussi dans la clé par tirage : la monter rend
 * inatteignables les dossiers rangés des journées sans version (§ 1.10). Une
 * impression provisoire n'est pas archivée ici : elle ne la fait pas monter.
 */
export const DOSSIER_LAYOUT_VERSION = "v19";

/** Le tirage dans le nom : l'arrêt, puis le dernier retirage s'il y en a un. */
function printRunStamp(closedAt: Date, retakenAt: Date | null): string {
  const closed = `arret-${closedAt.toISOString().replace(/[:.]/g, "-")}`;
  return retakenAt === null
    ? closed
    : `${closed}-retirage-${retakenAt.toISOString().replace(/[:.]/g, "-")}`;
}

export function dayDossierPdfKey(
  serviceDay: string,
  closedAt: Date,
  retakenAt: Date | null,
  planVersion: number | null = null,
): string {
  return planVersion === null
    ? `${serviceDay}/dossier-du-jour-${DOSSIER_LAYOUT_VERSION}-${printRunStamp(closedAt, retakenAt)}.pdf`
    : `${serviceDay}/dossier-du-jour-${DOSSIER_LAYOUT_VERSION}-version-${String(planVersion)}.pdf`;
}

/**
 * L'en-tête de chaque page, en gras (Hugo, 2026-11-18) : le jour du plan —
 * celui du dernier tirage, arrêt ou retirage, à l'heure de Paris —, le jour
 * du lot, et le tirage. Une fiche de poste qui traîne dit d'elle-même de
 * quand elle date, pour quel jour, et si elle est la dernière.
 */
export function dossierHeader(
  stamp: Pick<DossierStamp, "serviceDay" | "printRun" | "closedAt" | "retakenAt">,
): string {
  const planDay = todayOf(stamp.retakenAt ?? stamp.closedAt);
  return `Plan du ${weekdayShortDate(planDay)} pour le ${weekdayShortDate(stamp.serviceDay)} · v${String(stamp.printRun)}`;
}

/** Le pied : quand le tirage a été arrêté — et complété ; ou qu'il ne l'est pas. */
function stampLine(stamp: DossierStamp): string {
  if ((stamp.provisional ?? null) !== null) {
    return PROVISIONAL_FOOTER;
  }
  const arrested = `${signedVerb("Arrêté", stamp.closedBy)} ${parisDateTime(stamp.closedAt)}`;
  const completer = stamp.retakenByName === null ? null : staffSigner("", stamp.retakenByName);
  return stamp.retakenAt === null
    ? arrested
    : `${arrested} — ${signedVerb("complété", completer)} ${parisDateTime(stamp.retakenAt)}`;
}
