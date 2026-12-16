import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ShipmentNotFoundError } from "../../shipment/domain/errors/shipment-errors.js";
import { ShipmentReader } from "../../shipment/domain/ports/shipment.reader.js";
import type { HeaderLineChoice } from "../domain/services/header-line.js";
import type { MatchedRow, PackingListProblem } from "../domain/services/match-packing-list.js";
import type { PackingListColumns } from "../domain/value-objects/packing-list-layout.js";
import { PackingListAnalyser, type PackingListSubmission } from "./packing-list-analysis.js";

/** Une ligne de l'aperçu : ce que le fichier dit, et à quoi elle se rattache. */
export interface PackingListPreviewRow {
  readonly line: number;
  readonly carton: string;
  readonly code: string;
  readonly supplierReference: string;
  readonly size: string;
  readonly colour: string;
  readonly outcome: MatchedRow["outcome"];
  readonly sku: string | null;
  readonly pieces: number | null;
  readonly problem: PackingListProblem | null;
  readonly message: string | null;
  readonly orders: readonly { readonly reference: string; readonly pieces: number }[];
}

export interface PackingListPreviewReduction {
  readonly orderItemId: string;
  readonly orderReference: string;
  readonly orderClosed: boolean;
  readonly sku: string;
  readonly before: number;
  readonly after: number;
}

export interface PackingListPreview {
  /** Les feuilles remplies du classeur ; vide pour un CSV. */
  readonly sheets: readonly string[];
  /** Celle qui est lue ; `null` pour un CSV. */
  readonly sheet: string | null;
  /** La ligne lue comme en-têtes, et celles qu'on peut désigner à sa place. */
  readonly headerLine: number;
  readonly headerChoices: readonly HeaderLineChoice[];
  readonly headers: readonly string[];
  /** `null` : les colonnes de ce fournisseur restent à désigner. */
  readonly columns: PackingListColumns | null;
  /** Pourquoi celles qu'on avait désignées ne vont pas avec ces en-têtes ; `null` sinon. */
  readonly columnsProblem: string | null;
  readonly rows: readonly PackingListPreviewRow[];
  /**
   * Les lignes de ce fournisseur déjà dans le conteneur que l'import baisserait,
   * ou retirerait (`after` à zéro). Celles d'une commande soldée n'y
   * reviendraient plus.
   */
  readonly reductions: readonly PackingListPreviewReduction[];
  /** Aucune ligne en problème, et au moins une à charger : l'import peut se confirmer. */
  readonly confirmable: boolean;
}

/** L'aperçu d'une liste de colisage, ligne à ligne ; rien n'est écrit. */
export class PreviewPackingListQuery {
  constructor(readonly submission: PackingListSubmission) {}
}

@QueryHandler(PreviewPackingListQuery)
export class PreviewPackingListHandler implements IQueryHandler<
  PreviewPackingListQuery,
  PackingListPreview
> {
  constructor(
    private readonly shipments: ShipmentReader,
    private readonly analyser: PackingListAnalyser,
  ) {}

  async execute({ submission }: PreviewPackingListQuery): Promise<PackingListPreview> {
    if ((await this.shipments.one(submission.shipmentId)) === null) {
      throw new ShipmentNotFoundError(submission.shipmentId);
    }
    const { source, layout, misfit, rows, reductions } = await this.analyser.analyse(submission);
    return {
      ...{ sheets: source.sheets, sheet: source.sheet },
      ...{ headerLine: source.headerLine, headerChoices: source.headerChoices },
      headers: source.headers,
      columns: layout?.columns ?? null,
      columnsProblem: misfit?.message ?? null,
      rows: rows.map(toPreviewRow),
      reductions: reductions.map(({ item, before, after }) => ({
        ...{ orderItemId: item.orderItemId, orderReference: item.orderReference },
        ...{ orderClosed: item.orderStatus !== "placed", sku: item.sku, before, after },
      })),
      confirmable:
        rows.some((row) => row.outcome === "matched") &&
        rows.every((row) => row.outcome !== "problem"),
    };
  }
}

function toPreviewRow(matched: MatchedRow): PackingListPreviewRow {
  const { line, code, supplierReference, size, colour } = matched.row;
  return {
    line,
    carton: matched.carton,
    code,
    supplierReference,
    size,
    colour,
    outcome: matched.outcome,
    sku: matched.sku,
    pieces: matched.pieces,
    problem: matched.problem,
    message: matched.message,
    orders: matched.allocations.map(({ item, pieces }) => ({
      reference: item.orderReference,
      pieces,
    })),
  };
}
