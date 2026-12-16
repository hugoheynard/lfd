import { Injectable } from "@nestjs/common";

import {
  VariantClassificationReader,
  VariantSnapshotReader,
} from "../../../catalogue/channels/index.js";
import {
  ShippableItemsReader,
  type ShippableItem,
} from "../../shipment/domain/ports/shippable-items.js";
import type { InvalidPackingListLayoutError } from "../domain/errors/packing-list-errors.js";
import {
  PackingListDocumentReader,
  type PackingListDocument,
} from "../domain/ports/packing-list-document.reader.js";
import { PackingListLayouts } from "../domain/ports/packing-list-layouts.js";
import { ArticleIndex, type ArticleIdentity } from "../domain/services/article-index.js";
import { headerLineChoices, type HeaderLineChoice } from "../domain/services/header-line.js";
import {
  matchPackingList,
  type MatchedRow,
  type PackingListCorrection,
} from "../domain/services/match-packing-list.js";
import {
  reductionsOf,
  type PackingListReduction,
} from "../domain/services/packing-list-reductions.js";
import {
  layoutMisfit,
  packingListTable,
  readPackingList,
  type HeadedPackingListTable,
  type PackingListRow,
} from "../domain/services/read-packing-list.js";
import type { PackingListFormat } from "../domain/value-objects/packing-list-format.js";
import {
  PackingListLayout,
  type PackingListColumns,
} from "../domain/value-objects/packing-list-layout.js";

/** Le fichier déposé, son fournisseur, et ce que la personne a désigné et corrigé. */
export interface PackingListSubmission {
  readonly shipmentId: string;
  readonly supplierId: string;
  readonly fileName: string;
  readonly bytes: Buffer;
  /** La feuille d'un classeur ; `null` : la première remplie. */
  readonly sheet: string | null;
  /** La ligne qui porte les en-têtes ; `null` : celle qu'on propose. */
  readonly headerLine: number | null;
  /** `null` : les colonnes retenues pour ce fournisseur. */
  readonly columns: PackingListColumns | null;
  readonly corrections: readonly PackingListCorrection[];
  /**
   * Les articles de commande dont l'aperçu montrait le départ du conteneur ;
   * `null` : l'appelant ne le dit pas. Ne change rien à l'aperçu.
   */
  readonly seenRemovals: readonly string[] | null;
}

/** Où le fichier a été lu, et où il aurait pu l'être. */
export interface PackingListSource {
  readonly format: PackingListFormat;
  /** Les feuilles remplies ; vide pour un CSV. */
  readonly sheets: readonly string[];
  readonly sheet: string | null;
  readonly headerLine: number;
  readonly headerChoices: readonly HeaderLineChoice[];
  readonly headers: readonly string[];
}

export interface PackingListAnalysis {
  readonly source: PackingListSource;
  /** `null` : jamais désignées, ou étrangères à ce fichier ; aucune ligne n'est lue. */
  readonly layout: PackingListLayout | null;
  /** Pourquoi les colonnes, retenues ou désignées, ne vont pas avec ces en-têtes ; l'import le refuse. */
  readonly misfit: InvalidPackingListLayoutError | null;
  readonly rows: readonly MatchedRow[];
  /** Ce que la liste, en l'état, baisserait ou retirerait du conteneur. */
  readonly reductions: readonly PackingListReduction[];
}

/**
 * Lit une liste et la rattache aux commandes (`plan-stock.md`, § 4.4 bis),
 * sans rien écrire. L'aperçu et la confirmation passent tous deux par ici :
 * ce qu'on confirme est relu du fichier, jamais repris de l'écran.
 */
@Injectable()
export class PackingListAnalyser {
  constructor(
    private readonly documents: PackingListDocumentReader,
    private readonly items: ShippableItemsReader,
    private readonly layouts: PackingListLayouts,
    private readonly classifications: VariantClassificationReader,
    private readonly snapshots: VariantSnapshotReader,
  ) {}

  /** @throws {InvalidPackingListLayoutError} le choix des colonnes se contredit, ou elles sont vides. */
  async analyse(submission: PackingListSubmission): Promise<PackingListAnalysis> {
    const { columns, supplierId, headerLine } = submission;
    const document = await this.documents.read(submission.bytes, submission.sheet);
    const layout =
      columns === null ? await this.layouts.of(supplierId) : PackingListLayout.of(columns);
    const table = packingListTable(document.records, headerLine, layout);
    const source = sourceOf(document, table);
    const misfit = layout === null ? null : layoutMisfit(table.headers, layout);
    if (layout === null || misfit !== null) {
      return { source, layout: null, misfit, rows: [], reductions: [] };
    }
    const rows = readPackingList(table, layout);
    return { source, layout, misfit, ...(await this.matched(rows, submission)) };
  }

  private async matched(
    rows: readonly PackingListRow[],
    { supplierId, shipmentId, corrections }: PackingListSubmission,
  ): Promise<Pick<PackingListAnalysis, "rows" | "reductions">> {
    const items = await this.items.ofSupplier(supplierId, shipmentId);
    const articles = new ArticleIndex(await this.identitiesOf(items), items);
    const matched = matchPackingList(rows, articles, corrections);
    const carried = items
      .filter(({ carriedHere }) => carriedHere > 0)
      .map((item) => ({ item, pieces: item.carriedHere }));
    const allocations = matched.flatMap((row) => row.allocations);
    return { rows: matched, reductions: reductionsOf(carried, allocations) };
  }

  private async identitiesOf(items: readonly ShippableItem[]): Promise<readonly ArticleIdentity[]> {
    const skus = [...new Set(items.map((item) => item.sku))];
    const [classified, snapshots] = await Promise.all([
      this.classifications.classificationsOf(skus),
      this.snapshots.snapshotsOf(skus),
    ]);
    return skus.map((sku) => {
      const known = classified.get(sku);
      return {
        sku,
        gtin: snapshots.get(sku)?.gtin ?? null,
        supplierReference: known?.supplierReference ?? null,
        sizeCode: known?.sizeCode ?? null,
        colourNames: Object.values(known?.colourName ?? {}),
      };
    });
  }
}

function sourceOf(
  { format, sheets, sheet, records }: PackingListDocument,
  { headerLine, headers }: HeadedPackingListTable,
): PackingListSource {
  const headerChoices = headerLineChoices(records);
  return { format, sheets, sheet, headerLine, headerChoices, headers };
}
