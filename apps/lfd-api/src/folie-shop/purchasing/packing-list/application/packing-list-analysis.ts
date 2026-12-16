import { Injectable } from "@nestjs/common";

import { decodeCsv, parseCsv } from "../../../../platform/csv/csv-table.js";
import {
  VariantClassificationReader,
  VariantSnapshotReader,
} from "../../../catalogue/channels/index.js";
import {
  ShippableItemsReader,
  type ShippableItem,
} from "../../shipment/domain/ports/shippable-items.js";
import { UnreadablePackingListError } from "../domain/errors/packing-list-errors.js";
import { PackingListLayouts } from "../domain/ports/packing-list-layouts.js";
import { ArticleIndex, type ArticleIdentity } from "../domain/services/article-index.js";
import {
  matchPackingList,
  type MatchedRow,
  type PackingListCorrection,
} from "../domain/services/match-packing-list.js";
import {
  reductionsOf,
  type PackingListReduction,
} from "../domain/services/packing-list-reductions.js";
import { packingListTable, readPackingList } from "../domain/services/read-packing-list.js";
import {
  PackingListLayout,
  type PackingListColumns,
} from "../domain/value-objects/packing-list-layout.js";

/** Un mégaoctet : des dizaines de milliers de lignes, loin au-dessus d'un conteneur. */
export const PACKING_LIST_MAX_BYTES = 1_048_576;

/** Le fichier déposé, son fournisseur, et ce que la personne a désigné et corrigé. */
export interface PackingListSubmission {
  readonly shipmentId: string;
  readonly supplierId: string;
  readonly fileName: string;
  readonly bytes: Buffer;
  /** `null` : les colonnes retenues pour ce fournisseur. */
  readonly columns: PackingListColumns | null;
  readonly corrections: readonly PackingListCorrection[];
  /**
   * Les articles de commande dont l'aperçu montrait le départ du conteneur ;
   * `null` : l'appelant ne le dit pas. Ne change rien à l'aperçu.
   */
  readonly seenRemovals: readonly string[] | null;
}

export interface PackingListAnalysis {
  readonly headers: readonly string[];
  /** `null` : jamais désignées, donc aucune ligne lue. */
  readonly layout: PackingListLayout | null;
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
    private readonly items: ShippableItemsReader,
    private readonly layouts: PackingListLayouts,
    private readonly classifications: VariantClassificationReader,
    private readonly snapshots: VariantSnapshotReader,
  ) {}

  async analyse(submission: PackingListSubmission): Promise<PackingListAnalysis> {
    const { columns, supplierId, shipmentId } = submission;
    const table = packingListTable(recordsOf(submission.bytes));
    const layout =
      columns === null ? await this.layouts.of(supplierId) : PackingListLayout.of(columns);
    if (layout === null) {
      return { headers: table.headers, layout, rows: [], reductions: [] };
    }
    const rows = readPackingList(table, layout);
    const items = await this.items.ofSupplier(supplierId, shipmentId);
    const articles = new ArticleIndex(await this.identitiesOf(items), items);
    const matched = matchPackingList(rows, articles, submission.corrections);
    const carried = items
      .filter(({ carriedHere }) => carriedHere > 0)
      .map((item) => ({ item, pieces: item.carriedHere }));
    return {
      ...{ headers: table.headers, layout, rows: matched },
      reductions: reductionsOf(
        carried,
        matched.flatMap(({ allocations }) => allocations),
      ),
    };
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

/** La tête d'une archive ZIP : un classeur XLSX en est une. */
const ZIP_HEAD = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

function recordsOf(bytes: Buffer) {
  if (bytes.length === 0 || bytes.length > PACKING_LIST_MAX_BYTES) {
    throw new UnreadablePackingListError("le fichier est vide ou dépasse 1 Mo.");
  }
  if (bytes.subarray(0, ZIP_HEAD.length).equals(ZIP_HEAD)) {
    throw new UnreadablePackingListError(
      "c'est un classeur Excel. Ouvrez-le et enregistrez sa feuille au format CSV, puis déposez ce fichier.",
    );
  }
  const { records, unterminated } = parseCsv(decodeCsv(bytes));
  if (unterminated) {
    throw new UnreadablePackingListError(
      "un guillemet ouvert ne se referme pas. Réenregistrez le fichier en CSV depuis un tableur.",
    );
  }
  return records;
}
