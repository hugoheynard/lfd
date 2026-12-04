import { z } from "zod";

/**
 * **La conversion des factures v1, depuis le back-office**
 * (`documentation/comptabilite/facturation/plan-conversion-au-back-office.md`,
 * § 4). Ce que l'écran lit : l'état, le rapport de l'essai, le journal.
 */

/** Le niveau de preuve d'une pièce, tel que l'essai le conclut. */
export const v1PieceLevelSchema = z.enum(["sha", "contenu", "sans_document", "non_prouvee"]);
export type V1PieceLevel = z.infer<typeof v1PieceLevelSchema>;

/**
 * **Une pièce du rapport de l'essai** : son niveau, et, non prouvée, sa
 * première différence et si son logo a changé (la page propose alors le logo
 * d'origine, ressorti du PDF archivé).
 */
export const v1PieceReportSchema = z.strictObject({
  invoiceId: z.string().min(1),
  number: z.string().min(1),
  level: v1PieceLevelSchema,
  logoChanged: z.boolean(),
  firstDifference: z.string().nullable(),
  differingImages: z.number().int().min(0),
});
export type V1PieceReport = z.infer<typeof v1PieceReportSchema>;

/** Le rapport d'un essai : une ligne par pièce v1, dans l'ordre d'émission. */
export const v1ConversionReportSchema = z.array(v1PieceReportSchema);

/** Le dernier essai à sec, fait par le serveur. */
export interface V1DryRunView {
  readonly at: string;
  /** Aucune pièce non prouvée : la conversion est permise (si ouverte et hors émission). */
  readonly clean: boolean;
  /** Le nombre de pièces v1 relues — la conversion refuse s'il a changé depuis. */
  readonly pieces: number;
  /** La durée de l'essai, en millisecondes : c'est elle qui confirme le plafond. */
  readonly durationMs: number;
  readonly report: readonly V1PieceReport[];
}

/**
 * Le calendrier des émissions : `open` (la conversion est permise),
 * `forbidden` jusqu'à `until`, ou `unreachable` — le commerce n'a pas répondu,
 * et la conversion est refusée.
 */
export type V1ConversionCalendarView =
  | { readonly status: "open" }
  | { readonly status: "forbidden"; readonly until: string }
  | { readonly status: "unreachable" };

/** **L'état de la conversion** : `GET admin/accounting/v1-conversion`. */
export interface V1ConversionStateView {
  /** Les pièces au corps v1 qui restent à convertir. */
  readonly remainingPieces: number;
  /** Le plafond d'un essai : au-delà, il refuse. */
  readonly maxPieces: number;
  /** L'interrupteur : ouvert jusqu'à cet instant, ou `null` (fermé). */
  readonly openUntil: string | null;
  readonly calendar: V1ConversionCalendarView;
  readonly lastDryRun: V1DryRunView | null;
}

/** Une ligne du journal des conversions (`invoice_body_conversion`). */
export interface V1ConversionJournalEntryView {
  readonly invoiceId: string;
  readonly number: string;
  readonly proofLevel: "sha" | "contenu" | "sans_document";
  readonly archivedSha256: string | null;
  readonly renderedSha256: string | null;
  readonly differingImages: number;
  readonly convertedAt: string;
}

/** La taille de page la plus grande du journal ; au-delà, un refus. */
export const V1_CONVERSION_JOURNAL_MAX_PAGE_SIZE = 100;

/** `GET admin/accounting/v1-conversion/journal?page=&pageSize=`. */
export const v1ConversionJournalQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(V1_CONVERSION_JOURNAL_MAX_PAGE_SIZE).default(50),
});
export type V1ConversionJournalQuery = z.infer<typeof v1ConversionJournalQuerySchema>;

/** Une page du journal, la plus récente d'abord ; `total` compte tout le journal. */
export interface V1ConversionJournalPageView {
  readonly entries: readonly V1ConversionJournalEntryView[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}
