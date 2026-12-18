import type { DurableEvent, DurableFact } from "../../../platform/outbox/durable-event.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import { shipmentRankOf } from "../../../production/channels/packing/index.js";
import {
  instantOf,
  recordOf,
  textOf,
} from "../../../production/channels/packing/payload-fields.js";

/** Nom stable du fait, clé de routage vers `@DurableHandler`. */
export const PACKING_SHORTFALL_REPORTED = "packing.shortfall_reported";

/** Combien des pièces manquantes portent ce choix (« 1 × tranché »). */
export interface MissingLineOption {
  readonly groupName: string;
  readonly choiceLabel: string;
  readonly quantity: number;
}

/** Une ligne de la commande au signalement : due, et réellement au bac. */
export interface ShortfallReportedLine {
  readonly sku: string;
  readonly due: number;
  readonly packed: number;
  /**
   * Les options des pièces manquantes, dites par le coliseur ; `[]` = aucune.
   * Absent : il n'en a rien dit (ou le fait est d'avant le champ).
   */
  readonly missingOptions?: readonly MissingLineOption[];
}

/**
 * **« Il manque » — signalé au colisage** (lot E6a,
 * plan E6 (`documentation/commandes/bon-de-livraison.md`) § 3). Le premier
 * fait que le colisage publie POUR le commerce, déclaré dans son canal.
 *
 * La charge : `{ orderId, rank, reference, reportedAt, reportedBy, lines }` —
 * les lignes portent toutes les quantités dues et au bac, complètes
 * comprises. `rank` (plan E7 reliquat, choix 15) dit quel envoi manque ; la
 * clé, qui porte l'instant, ne change pas. Un fait écrit avant le champ se
 * relit au rang 1.
 *
 * 🔴 **La clé porte l'instant** (`packing.shortfall_reported:<orderId>:<iso>`),
 * et non `shortfall:<orderId>` comme l'écrit le plan : la boîte d'envoi absorbe
 * une clé déjà écrite (`ON CONFLICT (key) DO NOTHING`), et un second
 * signalement, qui doit REMPLACER le premier, serait perdu. Rejouer le même
 * geste au même instant reste absorbé. C'est le commerce qui garde le plus
 * récent (`reportedAt` comparé) : l'ordre de livraison ne fait pas gagner un
 * signal plus ancien.
 */
export class PackingShortfallReportedEvent implements DurableEvent {
  constructor(
    readonly orderId: string,
    /** Le rang de l'envoi signalé — 1 = la commande. */
    readonly rank: number,
    readonly reference: string,
    readonly reportedAt: Date,
    /** La fiche staff qui a signalé. */
    readonly reportedBy: string,
    readonly lines: readonly ShortfallReportedLine[],
  ) {}

  durableFact(): DurableFact {
    return {
      type: PACKING_SHORTFALL_REPORTED,
      key: `${PACKING_SHORTFALL_REPORTED}:${this.orderId}:${this.reportedAt.toISOString()}`,
      payload: {
        orderId: this.orderId,
        rank: this.rank,
        reference: this.reference,
        reportedAt: this.reportedAt.toISOString(),
        reportedBy: this.reportedBy,
        lines: this.lines.map(reportedLineOf),
      },
    };
  }

  /**
   * Relit le contrat côté abonné.
   *
   * @throws {PackingShortfallPayloadError}
   */
  static fromPayload(payload: Readonly<Record<string, unknown>>): PackingShortfallReportedEvent {
    const orderId = textOf(payload["orderId"]);
    const rank = shipmentRankOf(payload["rank"]);
    const reference = textOf(payload["reference"]);
    const reportedAt = instantOf(payload["reportedAt"]);
    const reportedBy = textOf(payload["reportedBy"]);
    const lines = linesOf(payload["lines"]);
    if (
      orderId === null ||
      rank === null ||
      reference === null ||
      reportedAt === null ||
      reportedBy === null ||
      lines === null
    ) {
      throw new PackingShortfallPayloadError("signalé");
    }
    return new PackingShortfallReportedEvent(
      orderId,
      rank,
      reference,
      reportedAt,
      reportedBy,
      lines,
    );
  }
}

/** Une ligne réduite aux champs du fait ; sans options dites, le champ n'y est pas. */
export function reportedLineOf(line: ShortfallReportedLine): ShortfallReportedLine {
  return {
    sku: line.sku,
    due: line.due,
    packed: line.packed,
    ...(line.missingOptions === undefined
      ? {}
      : {
          missingOptions: line.missingOptions.map(({ groupName, choiceLabel, quantity }) => ({
            groupName,
            choiceLabel,
            quantity,
          })),
        }),
  };
}

function countOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function lineOf(value: unknown): ShortfallReportedLine | null {
  const record = recordOf(value);
  if (record === null) {
    return null;
  }
  const sku = textOf(record["sku"]);
  const due = countOf(record["due"]);
  const packed = countOf(record["packed"]);
  const raw = record["missingOptions"];
  const missingOptions = raw === undefined ? undefined : missingOptionsFrom(raw);
  if (sku === null || due === null || packed === null || missingOptions === null) {
    return null;
  }
  return { sku, due, packed, ...(missingOptions === undefined ? {} : { missingOptions }) };
}

/** Relit des options de pièces manquantes ; `null` : la forme n'est pas la bonne. */
export function missingOptionsFrom(value: unknown): readonly MissingLineOption[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const options = value.flatMap((item: unknown): MissingLineOption[] => {
    const record = recordOf(item);
    const groupName = textOf(record?.["groupName"]);
    const choiceLabel = textOf(record?.["choiceLabel"]);
    const quantity = countOf(record?.["quantity"]);
    return groupName === null || choiceLabel === null || quantity === null
      ? []
      : [{ groupName, choiceLabel, quantity }];
  });
  return options.length === value.length ? options : null;
}

function linesOf(value: unknown): readonly ShortfallReportedLine[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    return null;
  }
  const lines = value.map(lineOf);
  const valid = lines.filter((line): line is ShortfallReportedLine => line !== null);
  return valid.length === lines.length ? valid : null;
}

/** Un fait du manque reçu ne respecte pas son contrat. */
export class PackingShortfallPayloadError extends TechnicalError {
  constructor(what: "signalé" | "effacé") {
    super(
      "packing.shortfall.payload_invalid",
      `Le fait « manque ${what} » reçu du colisage est illisible (commande, rang, référence, instant, auteur ou lignes manquants) : ` +
        "la commande n'a pas été mise à jour. Le message reste dans la boîte d'envoi ; " +
        "corriger l'émetteur puis le rejouer depuis la carte de santé.",
    );
  }
}
