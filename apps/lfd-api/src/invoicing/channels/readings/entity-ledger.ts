import type { InvoiceBuyerKind } from "../../invoice/domain/entities/invoice.types.js";

/** La part d'un taux sur une pièce, relue de sa ventilation figée. */
export interface LedgerVatShare {
  /** En pourcentage tel qu'écrit sur la pièce : `20`, `10`, `5.5`. */
  readonly rate: number;
  /** Marchandises − remises + frais (livraison comprise), en centimes. */
  readonly taxableBaseCents: number;
  readonly vatCents: number;
}

/** Une pièce émise, ce qu'il faut pour l'écrire au journal des ventes. */
export interface LedgerPiece {
  readonly id: string;
  readonly number: string;
  /** `380` facture, `381` avoir. */
  readonly type: "380" | "381";
  /** Jour d'émission, `AAAA-MM-JJ` (la colonne `DATE`, déjà un jour de Paris). */
  readonly issuedOn: string;
  /** Le payeur, dont l'application tire le compte client. */
  readonly payerCompanyId: string;
  /** La raison sociale de l'acheteur figée sur la pièce. */
  readonly buyerName: string;
  /**
   * La sorte d'acheteur figée sur la pièce : une application qui choisit le
   * compte client selon qu'elle a vendu à une personne ou à une société la lit
   * ici, jamais sur ses propres tables (l'avoir hérite de sa facture).
   */
  readonly buyerKind: InvoiceBuyerKind;
  /** Le SIREN de l'acheteur figé, `null` pour une personne ou un SIREN vide. */
  readonly buyerSiren: string | null;
  readonly totalHtCents: number;
  readonly totalVatCents: number;
  readonly totalTtcCents: number;
  readonly vatShares: readonly LedgerVatShare[];
}

/**
 * **Les pièces émises par une application, pour le journal des ventes** —
 * factures et avoirs, avec leur ventilation par taux relue par le bloc qui
 * l'écrit : l'export comptable ne relit pas le JSON de la pièce avec une
 * seconde définition. Une application ne reçoit que ses pièces : ses comptes de
 * ventes ne valent que pour elles.
 *
 * Deux lectures, parce que l'appelant sait ce qu'il a déjà exporté et ce bloc
 * non : les identifiants de tout, puis les seules pièces qu'il lui manque.
 */
export abstract class EntityLedger {
  /**
   * Les identifiants des pièces, par société, dans l'ordre des rangs. Une
   * société sans pièce est absente.
   *
   * `issuingApplication` : la valeur opaque que l'application pose sur ses
   * demandes (`lafoliecoffee`).
   */
  abstract idsByEntity(issuingApplication: string): Promise<ReadonlyMap<string, readonly string[]>>;

  /**
   * Ces pièces, dans l'ordre des rangs.
   *
   * @throws {UnreadableInvoiceError} une pièce dont la ventilation ou
   *   l'acheteur sort du schéma : tout le lot est refusé, jamais rendu à moitié.
   */
  abstract pieces(invoiceIds: readonly string[]): Promise<readonly LedgerPiece[]>;
}
