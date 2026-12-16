import type {
  AverageEntryReason,
  ExitReason,
  MoveReason,
  StockMovementReason,
  ValuedEntryReason,
} from "./movement-reasons.js";
import type { StockUnit } from "./stock-item-ref.js";

/** Où une pièce est posée : un emplacement, et une adresse (la sienne, ou celle de l'entrepôt hôte). */
export interface StockPlace {
  readonly locationId: string;
  readonly binId: string;
}

interface LineCommon {
  readonly itemRef: string;
  /** `NO_LOT` par défaut. */
  readonly lotRef?: string | undefined;
  /** Dans l'unité de l'article, entier, au moins 1. */
  readonly quantity: number;
}

/** Une entrée dont l'appelant connaît la valeur (la ligne entière, en millicentimes). */
export interface ValuedEntryLine extends LineCommon {
  readonly kind: "entry";
  readonly reason: ValuedEntryReason;
  readonly place: StockPlace;
  readonly unit: StockUnit;
  readonly valueMillicents: bigint;
}

/** Une entrée valorisée au coût moyen du moment. */
export interface AverageEntryLine extends LineCommon {
  readonly kind: "entryAtAverage";
  readonly reason: AverageEntryReason;
  readonly place: StockPlace;
  readonly unit: StockUnit;
}

/** Une sortie, valorisée au coût moyen. */
export interface ExitLine extends LineCommon {
  readonly kind: "exit";
  readonly reason: ExitReason;
  readonly place: StockPlace;
}

/** Un déplacement d'un lieu à un autre : deux jambes de même valeur. */
export interface MoveLine extends LineCommon {
  readonly kind: "move";
  readonly reason: MoveReason;
  readonly from: StockPlace;
  readonly to: StockPlace;
}

/**
 * Une revalorisation (`plan-stock.md`, § 4.5, § 4.7) : un coût connu après la
 * réception. Aucune pièce ne bouge. `quantity` est ce que la réception a fait
 * entrer de l'article : la part de ces pièces qui peut encore être en stock
 * prend sa part du montant, le reste est un écart de coût.
 */
export interface RevaluationLine extends LineCommon {
  readonly kind: "revaluation";
  readonly reason: "revaluation";
  /** L'adresse de naissance de l'entrepôt de la réception. */
  readonly place: StockPlace;
  /** Signé, en millicentimes : une baisse de prix est négative. */
  readonly amountMillicents: bigint;
  /**
   * Ce que le stock en prend au plus, en valeur absolue ; absent : sans borne.
   * Une contre-passation ne lui reprend pas plus que l'original n'y avait mis.
   */
  readonly stockLimitMillicents?: bigint | undefined;
}

/** Une ligne d'écriture au stock, telle qu'un geste la demande. */
export type StockPostingLine =
  ValuedEntryLine | AverageEntryLine | ExitLine | MoveLine | RevaluationLine;

/** Ce qui a causé l'écriture : une réception, un transfert, un inventaire… (`sourceType`, `sourceId`). */
export interface StockPostingSource {
  readonly type: string;
  readonly id: string;
}

/** Un mouvement du registre, avant que l'adaptateur y ajoute l'instant et l'acteur. */
export interface StockMovement {
  readonly id: string;
  readonly locationId: string;
  readonly binId: string;
  readonly itemRef: string;
  readonly lotRef: string;
  /** Signé, dans l'unité de l'article ; nul pour une revalorisation. */
  readonly delta: number;
  /** Signé comme `delta`, en millicentimes ; d'un signe ou de l'autre pour une revalorisation. */
  readonly valueMillicents: bigint;
  readonly reason: StockMovementReason;
}

/**
 * Un **écart de coût** (`plan-stock.md`, § 9.3) : la part d'un coût que la
 * valeur du stock ne porte pas.
 *
 * 🔴 Le signe, pour toutes les sources : **positif, la période coûte plus ;
 * négatif, elle coûte moins.**
 *
 * - un frais tardif ou une hausse de prix, sur des pièces sorties : positif ;
 *   une baisse de prix, ou sa part qui ferait passer la valeur sous zéro :
 *   négatif ;
 * - une contre-passation : l'opposé du coût qu'elle annule, moins ce que le
 *   stock en rend ;
 * - un retour au fournisseur soldé (§ 4.8) : valeur sortie moins avoir.
 *   Positif si l'avoir rend moins, négatif s'il rend plus, toute la valeur
 *   sortie si le fournisseur refuse.
 */
export interface CostVariance {
  readonly id: string;
  /** `null` : aucun article ne pouvait porter ce coût. */
  readonly itemRef: string | null;
  /** Signé, jamais nul, en millicentimes. */
  readonly amountMillicents: bigint;
}
