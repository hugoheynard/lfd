import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ShipmentNotFoundError } from "../../shipment/domain/errors/shipment-errors.js";
import { ShipmentReader } from "../../shipment/domain/ports/shipment.reader.js";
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

export interface PackingListPreview {
  readonly headers: readonly string[];
  /** `null` : les colonnes de ce fournisseur restent à désigner. */
  readonly columns: PackingListColumns | null;
  readonly rows: readonly PackingListPreviewRow[];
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
    const { headers, layout, rows } = await this.analyser.analyse(submission);
    return {
      headers,
      columns: layout?.columns ?? null,
      rows: rows.map(toPreviewRow),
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
