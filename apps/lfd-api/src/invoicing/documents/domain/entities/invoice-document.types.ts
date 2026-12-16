import type { InvoiceUnitCode } from "../../../invoice/domain/value-objects/invoice-unit.js";
import type { InvoiceHead } from "../../../invoice/domain/entities/invoice.types.js";

/**
 * **Le corps v2 d'une pièce** (`documentation/comptabilite/facturation/le-bloc-invoicing.md`,
 * § 5.2) : des lignes qui ne parlent plus de commande. Ce que le papier et le
 * Factur-X impriment y est écrit en toutes lettres par qui émet ; le rendu
 * n'y ajoute que les mots génériques d'EN 16931 (la remise de ligne).
 *
 * Ce format est **figé** par sa fixture (`infrastructure/__tests__/fixtures/invoice-v2/`) :
 * une pièce v2 rendue l'est pour toujours (`keepOnce`). Un champ ne s'y ajoute
 * que facultatif, et son absence doit garder son sens aux pièces déjà émises.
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
  /**
   * L'arrondi des bons : `amountCents` − arrondi(quantité × prix), en centimes
   * entiers, jamais zéro. Négatif, le Factur-X l'écrit en remise de ligne
   * (BG-27) ; positif, en frais de ligne (BG-28). Absent : la ligne ne
   * regroupe pas des bons dont les arrondis s'écartent.
   */
  readonly roundingCents?: number;
}

/**
 * BG-27 — **la remise de ligne en montant** (BT-136, motif BT-139), propre
 * au corps v3 (`plan-facture-libre.md`, § 2.9) : la part d'une remise de
 * groupe portée par une ligne. Elle s'ajoute au rabais unitaire BT-147 : une
 * part en centimes divisée par une quantité en millièmes ne tombe pas juste
 * en prix net, d'où un montant. `amountCents` de la ligne (BT-131) est déjà
 * net de cette remise.
 */
export interface InvoiceLineAllowance {
  /** BT-136, en centimes entiers strictement positifs. */
  readonly amountCents: number;
  /** BT-139 — le motif, jamais vide (« Remise du groupe … »). */
  readonly reason: string;
}

/**
 * **Une ligne du corps v3** : la ligne v2 et ce que la facture libre y ajoute
 * — son groupe titré et sa remise de ligne en montant. Le Factur-X ignore le
 * groupe : chaque ligne y reste une ligne.
 */
export interface InvoiceDocumentLineV3 extends InvoiceDocumentLine {
  /**
   * L'intitulé du groupe de lignes : les lignes d'un groupe se suivent, et
   * leur sous-total HT (Σ BT-131) s'imprime sous la dernière.
   */
  readonly heading?: string;
  readonly lineAllowance?: InvoiceLineAllowance;
}

/**
 * Le motif d'une remise (BG-20, BT-97) ou d'un frais (BG-21, BT-104) de
 * document, par la clé de sa part dans la ventilation : la ventilation ne
 * porte pas de libellé de frais, et une remise ou un frais saisi à la main
 * n'a pas de clé que le rendu saurait nommer.
 */
export interface InvoiceAllowanceChargeReason {
  readonly isCharge: boolean;
  readonly key: string;
  readonly reason: string;
}

/**
 * Ce que le rendu lit : la tête de la pièce et ses lignes. Une pièce v2 n'a
 * ni groupe titré, ni remise de ligne en montant, ni motif de document : son
 * rendu ne change pas.
 */
export interface InvoiceDocument extends InvoiceHead {
  readonly lines: readonly InvoiceDocumentLineV3[];
  /** Les motifs des remises et frais de document ; absent sur une pièce v2. */
  readonly allowanceChargeReasons?: readonly InvoiceAllowanceChargeReason[];
  /** La date ou la période de livraison d'une pièce sans bon ; absente sur une pièce v2. */
  readonly deliveryPeriod?: InvoiceDeliveryPeriod;
  /** Le motif d'un avoir au corps v3 ; absent ailleurs. */
  readonly creditReason?: string;
}

/**
 * **La date ou la période de livraison** d'une pièce sans bon
 * (`plan-facture-libre.md`, § 2.6 quater) : mention obligatoire quand elle
 * diffère de la date de facture (CGI, art. 242 nonies A). Un seul jour
 * (`start = end`) s'écrit BT-72 ; une période, BG-14 (BT-73, BT-74).
 */
export interface InvoiceDeliveryPeriod {
  /** `AAAA-MM-JJ`. */
  readonly start: string;
  /** `AAAA-MM-JJ`, au plus tôt `start`. */
  readonly end: string;
}
