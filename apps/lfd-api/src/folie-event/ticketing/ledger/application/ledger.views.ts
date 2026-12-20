/**
 * Le journal des ventes de la billetterie, vu par l'équipe (les vues de la
 * route ; elles iront à `@lfd/backoffice-contracts` avec l'écran qui les lit), sous
 * `/folie-event/admin/ledger` et le droit `folie_event_fiscal`
 * (`documentation/folie-event/plan-e5.md`, § 12.7).
 */

/** Le compte d'un taux. */
export interface FolieEventLedgerRateAccount {
  /** En pourcentage tel qu'écrit sur la facture : `20`, `10`, `5.5`. */
  readonly ratePercent: number;
  readonly account: string;
}

/** Ce que l'équipe pose pour une société. */
export interface SetFolieEventLedgerSettingsPayload {
  readonly journalCode: string;
  readonly personAccount: string;
  readonly businessAccount: string;
  readonly salesAccounts: readonly FolieEventLedgerRateAccount[];
  readonly vatAccounts: readonly FolieEventLedgerRateAccount[];
}

/** Les réglages posés. `journalLocked` : un fichier existe, le journal ne change plus. */
export interface FolieEventLedgerSettings extends SetFolieEventLedgerSettingsPayload {
  readonly journalLocked: boolean;
  /** ISO. */
  readonly updatedAt: string;
}

/** Les réglages d'une société, ou leur absence (`null`). */
export interface FolieEventLedgerSettingsView {
  readonly legalEntityId: string;
  readonly settings: FolieEventLedgerSettings | null;
}

/** Une société facturée en tant que telle, et son compte individuel s'il y en a un. */
export interface FolieEventBusinessLedgerAccountView {
  readonly siren: string;
  /** La raison sociale de sa dernière pièce. */
  readonly name: string;
  readonly pieceCount: number;
  /** `null` : ses pièces partent au compte commun des sociétés. */
  readonly code: string | null;
}

/** Ouvre le compte individuel d'une société acheteuse. */
export interface OpenFolieEventBusinessLedgerAccountPayload {
  readonly code: string;
}

/** Une pièce qui attend le journal. */
export interface FolieEventLedgerPendingPieceView {
  readonly invoiceId: string;
  readonly number: string;
  readonly kind: "invoice" | "credit_note";
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly buyerName: string;
  readonly totalTtcCents: number;
}

/** Une pièce prête, et le compte client qu'elle prendrait. */
export interface FolieEventLedgerReadyPieceView extends FolieEventLedgerPendingPieceView {
  readonly account: string;
}

/** Une pièce retenue, et ce qu'il faut faire. */
export interface FolieEventLedgerBlockedPieceView extends FolieEventLedgerPendingPieceView {
  readonly reasons: readonly string[];
}

/** Un fichier gardé. */
export interface FolieEventLedgerExportFileView {
  readonly id: string;
  readonly reference: string;
  readonly fileName: string;
  /** ISO. */
  readonly createdAt: string;
  readonly pieceCount: number;
  /** Les avoirs comptent en négatif. */
  readonly netTtcCents: number;
  readonly firstNumber: string;
  readonly lastNumber: string;
}

/** Une société : ce qui est prêt, ce qui est retenu, ses fichiers. */
export interface FolieEventLedgerEntityView {
  readonly legalEntityId: string;
  readonly name: string;
  readonly ready: readonly FolieEventLedgerReadyPieceView[];
  readonly blocked: readonly FolieEventLedgerBlockedPieceView[];
  readonly exports: readonly FolieEventLedgerExportFileView[];
}

/** Génère le fichier d'une société. */
export interface GenerateFolieEventLedgerExportPayload {
  readonly legalEntityId: string;
}

export interface FolieEventLedgerExportCreatedView {
  readonly id: string;
}
