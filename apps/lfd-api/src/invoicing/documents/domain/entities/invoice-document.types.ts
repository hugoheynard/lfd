import type { InvoiceUnitCode } from "../../../invoice/domain/value-objects/invoice-unit.js";
import type { InvoiceHead } from "../../../invoice/domain/entities/invoice.types.js";

/**
 * **Le corps v2 d'une pièce** (`documentation/comptabilite/facturation/plan-bloc-invoicing.md`,
 * § 5.2) : des lignes qui ne parlent plus de commande. Ce que le papier et le
 * Factur-X impriment y est écrit en toutes lettres par qui émet ; le rendu
 * n'y ajoute que les mots génériques d'EN 16931 (la remise de ligne).
 *
 * Ce format est **figé** par sa fixture (`infrastructure/__tests__/fixtures/invoice-v2/`) :
 * une pièce v2 rendue aujourd'hui l'est pour toujours (`keepOnce`), un champ
 * ajouté ou un rendu changé est un nouveau format, pas une retouche.
 */
export interface InvoiceDocumentLine {
  readonly label: string;
  /** BT-155 — la référence de l'article chez le vendeur ; absente, la ligne n'en cite pas. */
  readonly itemReference?: string;
  readonly unitCode: InvoiceUnitCode;
  /** En millièmes entiers d'unité (`InvoiceQuantity`) — 1 pièce = 1000. */
  readonly quantityThousandths: number;
  /** BT-146 — le prix unitaire HT net. */
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  /** BT-131 — le montant HT de la ligne. */
  readonly amountCents: number;
  /**
   * BT-148 — le prix unitaire HT brut d'une remise de ligne ; BT-147 en
   * découle (brut − net). Présent avec `allowanceReasons`, jamais seul.
   */
  readonly grossUnitPriceMillicents?: number;
  /** Les motifs de la remise de ligne, dans l'ordre ; jamais vide quand le brut est là. */
  readonly allowanceReasons?: readonly string[];
  /** BT-127 — la note de ligne écrite par qui émet, après celle de la remise. */
  readonly note?: string;
  /** Le groupe de lignes qui se suivent ; la mention s'imprime sous la dernière. */
  readonly group?: string;
  /** La phrase imprimée sous la dernière ligne du groupe (`group`). */
  readonly printedGroupMention?: string;
}

/** Ce que le rendu lit : la tête de la pièce et ses lignes v2. */
export interface InvoiceDocument extends InvoiceHead {
  readonly lines: readonly InvoiceDocumentLine[];
}
