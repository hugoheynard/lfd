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

/** Une ligne d'écriture au stock, telle qu'un geste la demande. */
export type StockPostingLine = ValuedEntryLine | AverageEntryLine | ExitLine | MoveLine;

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
  /** Signé, dans l'unité de l'article. */
  readonly delta: number;
  /** Signé comme `delta`, en millicentimes. */
  readonly valueMillicents: bigint;
  readonly reason: StockMovementReason;
}
