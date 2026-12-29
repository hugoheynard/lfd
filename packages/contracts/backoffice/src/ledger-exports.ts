/**
 * **L'export comptable** (`admin/accounting/ledger-exports`) : un fichier par
 * geste et par société, gardé dans un historique. Une pièce, ou une
 * vente à un particulier, ne part qu'une fois.
 */

import { z } from "zod";

/** `POST admin/accounting/ledger-exports` */
export const generateLedgerExportPayloadSchema = z.object({
  legalEntityId: z.string().min(1),
  /** Le numéro de la dernière pièce du PREMIER fichier de la société ; absent ensuite. */
  upTo: z.string().min(1).optional(),
});
export type GenerateLedgerExportPayload = z.infer<typeof generateLedgerExportPayloadSchema>;

export interface LedgerExportCreatedView {
  readonly id: string;
}

/** Une pièce ou une vente qui ne peut pas partir, et le geste qui la débloque. */
export interface BlockedLedgerPieceView {
  /** Le numéro de la pièce, ou de la commande pour une vente à un particulier. */
  readonly number: string;
  /** Le code de la raison, `LEDGER_EXPORT_MISSING_CODES` par exemple. */
  readonly code: string;
  readonly message: string;
}

/** Une facture libre tenue hors circuits, ou un de ses avoirs : de quoi la transmettre à part. */
export interface OutsideLedgerPieceView {
  readonly number: string;
  readonly kind: "invoice" | "credit_note";
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly buyerName: string;
  readonly totalHtCents: number;
  readonly totalVatCents: number;
  readonly totalTtcCents: number;
}

/** Ce qui reste à exporter d'une société. */
export interface LedgerExportEntityView {
  readonly legalEntityId: string;
  readonly name: string;
  /** Pièces, ventes aux particuliers et leurs mouvements. */
  readonly readyCount: number;
  readonly blocked: readonly BlockedLedgerPieceView[];
  /**
   * Les numéros parmi lesquels choisir la fin du premier fichier, dans l'ordre ;
   * `null` quand la société a déjà un fichier.
   */
  readonly startChoices: readonly string[] | null;
  /**
   * Ses factures à des particuliers, et leurs avoirs, écartés de tous les
   * fichiers : leur vente y est déjà. Absent d'une API plus ancienne.
   */
  readonly retailInvoicesSetAside?: number;
  /**
   * Les factures libres tenues hors circuits par choix, et leurs avoirs :
   * jamais dans un fichier. Absent d'une API plus ancienne.
   */
  readonly outsideLedger?: readonly OutsideLedgerPieceView[];
}

/** Un fichier généré. */
export interface LedgerExportFileView {
  readonly id: string;
  readonly reference: string;
  readonly fileName: string;
  readonly entityName: string;
  readonly createdAt: string;
  /** `null` : la personne n'est plus dans l'annuaire. */
  readonly byName: string | null;
  /** Pièces, ventes aux particuliers et leurs mouvements. */
  readonly pieceCount: number;
  /** Factures et ventes, moins avoirs et remboursements. */
  readonly netTtcCents: number;
  readonly firstNumber: string;
  readonly lastNumber: string;
}

/** `GET admin/accounting/ledger-exports` — les fichiers, le plus récent d'abord. */
export interface LedgerExportsView {
  readonly entities: readonly LedgerExportEntityView[];
  readonly files: readonly LedgerExportFileView[];
}
