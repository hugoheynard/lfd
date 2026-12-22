import type { Buffer } from "node:buffer";

import type { DossierPublicPickupLayout } from "@lfd/backoffice-contracts";
import { Inject, Injectable, Logger } from "@nestjs/common";

import { BrandLogoSource } from "../../../../platform/brand/brand-logo.source.js";
import {
  type DeliveryNoteDrawing,
  PlannedDeliveryNotesReader,
  type PlannedDeliveryNotesOptions,
} from "../../../channels/commerce/planned-delivery-notes.reader.js";
import { ResupplyPrintColorsReader } from "../../../channels/commerce/resupply-print-colors.reader.js";
import {
  type ProductionDay,
  type ProductionOrderSnapshot,
  type ProductionResupplySnapshot,
  ServiceDay,
} from "../../../day/index.js";
import {
  OrderSheetPaper,
  type OrderSheetMarks,
  type PaperDraft,
  ProductionDisplaySettings,
  ProductionDisplaySettingsReader,
  countColorSharesOf,
  countPaperRowsOf,
  renderProductionCountPdf,
} from "../../../shared/print/index.js";
import { dayDossierFrom } from "../../domain/services/day-dossier.js";
import {
  type CalendarPage,
  dossierCalendarOf,
} from "../../domain/services/day-dossier-calendar.js";
import { DossierDeadlinesReading } from "./dossier-deadlines-reading.service.js";
import { DossierFunctionSheetsReading } from "./dossier-function-sheets-reading.service.js";
import {
  type PreparedEventSheets,
  printedSheetIdsOf,
} from "../../domain/services/day-dossier-function-sheets-pdf.js";
import { GroupingSourceReading } from "../../../workstations/index.js";
import { type DossierStamp, renderDayDossierPdf } from "../../domain/services/day-dossier-pdf.js";
import type { ProvisionalStamp } from "../../domain/services/provisional-stamp.js";
import {
  type DossierPart,
  type DossierSelection,
  WHOLE_DOSSIER,
  layoutOf,
  partsOf,
  sheetOrderIdsOf,
  withHouseCopies,
  selectedOrders,
  selectionNotice,
} from "../../domain/services/day-dossier-selection.js";
import { type HouseSettings, housePartsFor, wholeFor } from "./dossier-house-settings.js";
import { closedSnapshotOf } from "./production-paper-slots.js";

import { DossierCopySettings } from "../../domain/entities/dossier-copy-settings.js";
import { DossierCopySettingsReader } from "../../domain/ports/dossier-copy-settings.reader.js";

export { dayDossierSlotOf, productionCountSlotOf } from "./production-paper-slots.js";

/** Ce que le dossier dessine : les commandes et réassorts d'un jour, figés ou en aperçu. */
export interface DossierContent {
  readonly serviceDay: string;
  readonly orders: readonly ProductionOrderSnapshot[];
  readonly resupplies: readonly ProductionResupplySnapshot[];
}

/** Ce que le dossier lit au tirage, chaque lecture faillible à `null`. */
interface DossierInputs {
  readonly grouping: Awaited<ReturnType<GroupingSourceReading["read"]>>;
  readonly marks: OrderSheetMarks;
  readonly resupplyColors: Awaited<ReturnType<ResupplyPrintColorsReader["colorsOf"]>>;
  readonly logo: Awaited<ReturnType<BrandLogoSource["load"]>>;
  readonly deliveryNotes: ReadonlyMap<string, DeliveryNoteDrawing> | null;
  /** Les commandes du papier sans BL vivant : un dossier qui en a n'est pas archivé. */
  readonly missingDeliveryNotes: number;
  /** `null` : illisibles ; vide quand les pages par tranche ne sont pas tirées. */
  readonly tranches: Awaited<ReturnType<DossierDeadlinesReading["read"]>>;
  /** `null` : illisibles ; vide quand la partie n'est pas cochée. */
  readonly functionSheets: readonly PreparedEventSheets[] | null;
}

/** Une impression provisoire : ses octets, et les fiches de fonction qu'elle porte. */
export interface ProvisionalPaper {
  readonly bytes: Buffer;
  readonly functionSheetIds: readonly string[];
}

/**
 * **Le rendu des papiers du fournil** : lire ce que chacun affiche et en
 * produire les octets. Il ne range rien — l'archive est à
 * `ProductionPaperArchive`. Le compte à produire se tire de ce que la
 * journée a figé, jamais de l'état d'aujourd'hui.
 */
@Injectable()
export class ProductionPaperRenderer {
  private readonly logger = new Logger(ProductionPaperRenderer.name);

  constructor(
    private readonly grouping: GroupingSourceReading,
    private readonly sheets: OrderSheetPaper,
    private readonly resupplyColors: ResupplyPrintColorsReader,
    private readonly logo: BrandLogoSource,
    private readonly deliveryNotes: PlannedDeliveryNotesReader,
    private readonly display: ProductionDisplaySettingsReader,
    // Le seul geste lu : `read`. Typé étroit pour qu'un test le double sans
    // la classe ; le jeton reste la classe, pour l'injection.
    @Inject(DossierDeadlinesReading)
    private readonly tranches: Pick<DossierDeadlinesReading, "read">,
    @Inject(DossierFunctionSheetsReading)
    private readonly functionSheets: Pick<DossierFunctionSheetsReading, "read">,
    private readonly copies: DossierCopySettingsReader,
  ) {}

  /** Ce tirage est-il le dossier de la maison, celui qu'on range ? */
  async isHouseDossier(selection: DossierSelection): Promise<boolean> {
    return wholeFor(selection, await this.house());
  }

  /** Les parties que la maison tire (Réglages › Production). */
  async houseParts(): Promise<ReadonlySet<DossierPart>> {
    return housePartsFor(await this.house());
  }

  /**
   * Les commandes dont ce tirage imprime le BL, donc qu'il attend du commerce :
   * toutes, sauf celles que le tableau des retraits particuliers range.
   */
  async noteOrderIdsOf(
    orders: readonly ProductionOrderSnapshot[],
    selection: DossierSelection = WHOLE_DOSSIER,
  ): Promise<readonly string[]> {
    const house = await this.house();
    return sheetOrderIdsOf(orders, layoutOf(selection, house.display.dossierPublicPickupLayout));
  }

  /** Les réglages en vigueur, défauts compris. */
  private async house(): Promise<HouseSettings> {
    const [copies, display] = await Promise.all([this.copies.current(), this.display.current()]);
    return {
      copies: (copies ?? DossierCopySettings.defaults()).copies,
      display: display ?? ProductionDisplaySettings.defaults(),
    };
  }

  /**
   * Le compte à produire d'une journée. Toujours archivable.
   *
   * @throws {ProductionDayNotClosedError} la journée n'est pas arrêtée.
   */
  async countOf(day: ProductionDay): Promise<PaperDraft> {
    const snapshot = closedSnapshotOf(day);
    const resupplies = snapshot.resupplies ?? [];
    const [{ colors }, resupplyColors, logo] = await Promise.all([
      this.sheets.marksOf(snapshot.orders.map((order) => order.orderId)),
      this.resupplyColors.colorsOf([...new Set(resupplies.map((resupply) => resupply.siteId))]),
      this.logo.load(),
    ]);
    const bytes = await renderProductionCountPdf(
      countPaperRowsOf(snapshot.counts, snapshot.orders),
      {
        serviceDay: snapshot.serviceDay,
        closedAt: snapshot.closedAt,
        logo,
        planVersion: day.planVersion,
      },
      countColorSharesOf(snapshot.orders, resupplies, colors, resupplyColors),
    );
    return { bytes, archivable: true };
  }

  /**
   * **Le dossier du jour** — récapitulatif par rayon (réassorts compris), puis
   * un bon par commande suivi de son BL de transport, et un bon par réassort,
   * lus dans ce que la journée a figé (les BL, eux, au tirage).
   *
   * ⚠️ Les rayons viennent du catalogue d'AUJOURD'HUI (comme l'écran) et sont
   * figés au premier tirage. Un commerce muet ne bloque pas le papier — tout va
   * en « Rayon inconnu » —, mais ce dossier dégradé n'est **pas archivable** :
   * le tirage suivant le refera avec ses rayons. Idem sans BL, sans tranches,
   * sans fiches de fonction, et en mode prod sans postes.
   *
   * Une **sélection** (`selection`) tire des parties, des rayons ou des
   * commandes du même dossier figé ; les commandes se filtrent avant le
   * montage, si bien que la couverture et les totaux comptent la sélection —
   * et l'en-tête le dit. Un tirage partiel n'est jamais archivable.
   *
   * @throws {ProductionDayNotClosedError} la journée n'est pas arrêtée.
   * @throws {DossierSelectionUnknownError} la sélection nomme une commande ou
   * un rayon que le dossier ne porte pas.
   */
  async dossierOf(
    day: ProductionDay,
    selection: DossierSelection = WHOLE_DOSSIER,
  ): Promise<PaperDraft> {
    const whole = closedSnapshotOf(day);
    const content = {
      serviceDay: whole.serviceDay,
      orders: whole.orders,
      resupplies: whole.resupplies ?? [],
    };
    const house = await this.house();
    const { bytes, inputs } = await this.drawn(
      content,
      {
        serviceDay: whole.serviceDay,
        closedAt: whole.closedAt,
        closedBy: whole.closedBy,
        retakenAt: whole.retaken?.at ?? null,
        retakenByName: whole.retakenByName,
        printRun: whole.retakeCount === undefined ? 1 : whole.retakeCount + 1,
      },
      selection,
      house,
    );
    const archivable = wholeFor(selection, house) && this.archivable(whole.serviceDay, inputs);
    return { bytes, archivable };
  }

  /**
   * **Une impression provisoire du dossier** — les mêmes dessins, tirés de ce
   * que l'arrêt figerait à cet instant (`content`), chaque page portant le
   * tampon « PROVISOIRE » (`provisional`). Jamais archivée ici : l'appelant
   * la range sous son numéro.
   *
   * @throws {DossierSelectionUnknownError} la sélection nomme une commande ou
   * un rayon que le contenu ne porte pas.
   */
  async provisionalOf(
    content: DossierContent,
    provisional: ProvisionalStamp,
    selection: DossierSelection,
  ): Promise<ProvisionalPaper> {
    const { bytes, inputs } = await this.drawn(
      content,
      {
        serviceDay: content.serviceDay,
        closedAt: provisional.printedAt,
        closedBy: null,
        retakenAt: null,
        retakenByName: null,
        printRun: provisional.run,
        provisional,
      },
      selection,
      await this.house(),
    );
    return { bytes, functionSheetIds: printedSheetIdsOf(inputs.functionSheets ?? []) };
  }

  /**
   * Monte et rend le dossier d'un contenu, les commandes choisies avant le
   * montage ; ce que le tirage n'a pas choisi vient des réglages de la maison.
   */
  private async drawn(
    content: DossierContent,
    stamp: DossierStamp,
    chosen: DossierSelection,
    house: HouseSettings,
  ): Promise<{ readonly bytes: Buffer; readonly inputs: DossierInputs }> {
    const parts = partsOf(chosen, housePartsFor(house));
    const selection = { ...withHouseCopies(chosen, house.copies), parts };
    const picked = { ...content, orders: selectedOrders(content.orders, selection) };
    const layout = layoutOf(chosen, house.display.dossierPublicPickupLayout);
    const inputs = await this.dossierInputsOf(picked, parts, house.display, layout);
    const dossier = dayDossierFrom(
      picked.orders,
      inputs.grouping.source,
      picked.resupplies,
      house.display.showSubcategories,
      house.display.dossierLineOrder,
      house.display.dossierSheetOrder,
      layout,
    );
    const calendar: readonly CalendarPage[] =
      inputs.tranches === null
        ? []
        : dossierCalendarOf(dossier.recap, inputs.tranches.bySku, inputs.tranches.labels);
    const bytes = await renderDayDossierPdf(
      dossier,
      stamp,
      {
        logo: inputs.logo,
        colisageUrlOf: inputs.marks.colisageUrlOf,
        colors: inputs.marks.colors,
        resupplyColors: inputs.resupplyColors,
        deliveryNotes: inputs.deliveryNotes ?? new Map(),
        functionSheets: inputs.functionSheets,
        deliveryProcedure: house.display.dossierDeliveryProcedure,
      },
      calendar,
      { selection, notice: selectionNotice(picked.orders.length, content.orders.length) },
    );
    return { bytes, inputs };
  }

  /** Un dossier dégradé n'est pas gardé : le tirage suivant le refera. Chaque refus est journalisé. */
  private archivable(serviceDay: string, inputs: DossierInputs): boolean {
    const causes = [
      inputs.grouping.shelvesKnown ? null : "rayons",
      inputs.deliveryNotes === null ? "bons de livraison" : null,
      inputs.missingDeliveryNotes > 0
        ? `${String(inputs.missingDeliveryNotes)} bon(s) de livraison pas encore né(s)`
        : null,
      inputs.tranches === null ? "tranches" : null,
      inputs.grouping.workstationsKnown ? null : "postes",
      inputs.functionSheets === null ? "fiches de fonction" : null,
    ].filter((cause): cause is string => cause !== null);
    if (causes.length === 0) {
      return true;
    }
    this.logger.warn(
      `Dossier du ${serviceDay} : tiré sans être archivé (incomplet : ${causes.join(", ")}) — le prochain tirage le refera.`,
    );
    return false;
  }

  private async dossierInputsOf(
    snapshot: DossierContent,
    parts: ReadonlySet<DossierPart>,
    settings: ProductionDisplaySettings,
    layout: DossierPublicPickupLayout,
  ): Promise<DossierInputs> {
    const { resupplies } = snapshot;
    const lines = [
      ...snapshot.orders.flatMap((order) => order.lines),
      ...resupplies.flatMap((resupply) => resupply.lines),
    ];
    const orderIds = snapshot.orders.map((order) => order.orderId);
    // Le BL d'une commande du tableau ne s'imprime pas : il n'est ni lu ni attendu.
    const noteIds = sheetOrderIdsOf(snapshot.orders, layout);
    const withSheets = parts.has("functionSheets");
    const withNotes = parts.has("deliveryNotes");
    const [marks, resupplyColors, logo, deliveryNotes, tranches, functionSheets] =
      await Promise.all([
        this.sheets.marksOf(orderIds),
        this.resupplyColors.colorsOf([...new Set(resupplies.map((resupply) => resupply.siteId))]),
        this.logo.load(),
        // Un dossier sans BL ne les lit pas, et ne les attend pas pour se ranger.
        withNotes
          ? this.deliveryNotesOrNull(snapshot.serviceDay, noteIds, {
              withDeliveryProcedure: settings.dossierDeliveryProcedure,
            })
          : Promise.resolve(new Map<string, DeliveryNoteDrawing>()),
        // Le calendrier par tranche : les tranches de la fiche d'atelier.
        // Illisibles, le dossier part sans calendrier et n'est pas archivé.
        parts.has("calendar")
          ? this.tranches.read(ServiceDay.of(snapshot.serviceDay))
          : Promise.resolve({ bySku: new Map(), labels: {} }),
        withSheets ? this.functionSheets.read(snapshot.serviceDay) : Promise.resolve([]),
      ]);
    // Le rangement (mode, sous-catégories, postes) est lu au tirage et figé
    // avec le papier archivé, comme les rayons.
    // Les SKU du jour — commandes ET réassorts, qui vont sur les mêmes fiches.
    const grouping = await this.grouping.read(
      lines.map((line) => line.sku),
      settings.grouping,
      `Dossier du ${snapshot.serviceDay}`,
    );
    return {
      grouping,
      marks,
      resupplyColors,
      logo,
      deliveryNotes,
      missingDeliveryNotes:
        deliveryNotes === null || !withNotes
          ? 0
          : noteIds.filter((orderId) => !deliveryNotes.has(orderId)).length,
      tranches,
      functionSheets,
    };
  }

  /**
   * Les BL de transport des commandes du jour, ou `null` : panne journalisée,
   * jamais tue. Le dossier part alors sans BL, et n'est **pas archivé** — le
   * tirage suivant le refera avec eux, comme pour les rayons.
   */
  private async deliveryNotesOrNull(
    serviceDay: string,
    orderIds: readonly string[],
    options: PlannedDeliveryNotesOptions,
  ): Promise<ReadonlyMap<string, DeliveryNoteDrawing> | null> {
    try {
      return await this.deliveryNotes.drawingsOf(orderIds, options);
    } catch (error) {
      this.logger.error(
        `Dossier du ${serviceDay} : bons de livraison illisibles, tiré sans eux et non archivé.`,
        error instanceof Error ? error.stack : String(error),
      );
      return null;
    }
  }
}
