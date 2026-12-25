import type { OneOffGestureMode } from "./accounting-delivered-review-gestures.js";
import type { SubstitutionReadPricing } from "./accounting-substitution.js";
import type { OrderSaleUnit } from "./order.js";

/**
 * **Les rattrapages d'une commande, sur la fiche du back-office**
 * (`le-pointage-et-les-rattrapages.md`) — `AdminOrderView.adjustments`. Un
 * rattrapage (« Corriger le livré », « Un article en plus », « Un article
 * remplacé ») rectifie le bon de l'origine et, pour les deux derniers, crée
 * une commande de complément née livrée. Réservé au back-office : le motif
 * est un mot de l'équipe, et n'entre dans aucune vue client.
 */

/** Le geste qui a né un complément : un article en plus, un article remplacé, ou un geste commercial. */
export type AdminAdjustmentGesture = "supplement" | "substitution" | "gesture";

/** Qui a proposé, qui a validé — `null` si la proposition ne se retrouve pas. */
export interface AdminAdjustmentApproval {
  readonly proposedByName: string | null;
  /** ISO 8601. */
  readonly proposedAt: string;
  readonly approvedByName: string | null;
  /** ISO 8601. */
  readonly approvedAt: string;
}

/** Un article d'une paire, nommé comme sa commande le porte ; des grammes au poids. */
export interface AdminAdjustmentArticle {
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: OrderSaleUnit;
}

/** Une paire d'un remplacement : l'article remplacé sur l'origine, et son remplaçant. */
export interface AdminAdjustmentPair {
  readonly replaced: AdminAdjustmentArticle;
  readonly replacement: AdminAdjustmentArticle;
}

/** Une commande liée à la fiche, pour un lien. */
export interface AdminAdjustmentOrderRef {
  readonly orderId: string;
  readonly orderNumber: string;
}

/** **Cette commande est un complément** : de quelle origine, par quel geste, pourquoi. */
export interface AdminSupplementAdjustment {
  readonly role: "supplement";
  readonly origin: AdminAdjustmentOrderRef & {
    /** `AAAA-MM-JJ` : le jour de réception de l'origine, `null` sans remise. */
    readonly receivedOn: string | null;
  };
  readonly gesture: AdminAdjustmentGesture;
  /** ISO 8601 : l'écriture du complément, à la validation. */
  readonly recordedAt: string;
  /** Les paires d'un remplacement, dans l'ordre de la saisie ; absentes pour un article en plus. */
  readonly pairs?: readonly AdminAdjustmentPair[];
  /** Le prix choisi d'un remplacement ; absent pour un article en plus. */
  readonly pricing?: SubstitutionReadPricing;
  /** La remise de plafond du complément, HT en centimes ; absente sans remise. */
  readonly ceilingCents?: number;
  /** Le motif en toutes lettres, « Libellé — texte ». */
  readonly reason: string;
  readonly approval: AdminAdjustmentApproval | null;
  /**
   * Un geste commercial **ramené** sur le bon de son origine : cette commande
   * est annulée en doublon d'elle, et ses articles s'y facturent. Absent :
   * elle porte encore son complément.
   */
  readonly movedToNote?: true;
}

/** Un complément né de cette commande. */
export interface AdminOriginSupplement extends AdminAdjustmentOrderRef {
  readonly gesture: AdminAdjustmentGesture;
  /** ISO 8601. */
  readonly recordedAt: string;
}

/** Une correction du livré de cette commande — remplacées comprises. */
export interface AdminOriginCorrection {
  /** ISO 8601. */
  readonly recordedAt: string;
  /** Le motif en toutes lettres. */
  readonly reason: string;
  /** Elle vaut encore : aucune correction plus récente ne l'a remplacée. */
  readonly current: boolean;
  /** Le complément écrit avec elle (un remplacement d'article), `null` pour « Corriger le livré ». */
  readonly supplementOrderId: string | null;
  readonly approval: AdminAdjustmentApproval | null;
  /**
   * Ce qu'elle a changé, article par article : commandé, livré selon elle
   * (Hugo, 2026-12-07 — « une page commande doit avoir toutes les
   * informations de rattrapage »). Seuls les articles dont le livré diffère du
   * commandé, ou qui portent un geste commercial. Absent d'une réponse d'avant
   * ce champ.
   */
  readonly articles?: readonly AdminCorrectedArticle[];
}

/** Un article corrigé : commandé, livré. Des grammes pour un article au poids. */
export interface AdminCorrectedArticle {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: OrderSaleUnit;
  readonly ordered: number;
  /** Ce que le bon de CETTE commande dit livré. */
  readonly delivered: number;
  /**
   * Des articles qui ne manquent pas : partis sous un geste commercial, sur
   * une commande de complément. Absent : aucun.
   */
  readonly gestures?: readonly AdminCorrectedArticleGesture[];
  /**
   * Les gestes commerciaux que le bon porte lui-même, dans l'ordre de leurs
   * lignes : leurs articles sont comptés dans `delivered`. Absent : aucun.
   */
  readonly noteGestures?: readonly AdminCorrectedNoteGesture[];
  /** La part offerte par une offre cadeau : un article payé et offert a deux entrées. */
  readonly gift?: true;
}

/** Un geste posé sur une partie du livré d'un article ; des grammes au poids. */
export interface AdminCorrectedNoteGesture {
  readonly quantity: number;
  readonly mode: OneOffGestureMode;
  /** Points de base d'un `percent`, millicentimes HT d'un `unit_price` ; `null` pour `offered`. */
  readonly value: number | null;
  /** Le motif en toutes lettres, « Libellé — texte » : un mot de l'équipe. */
  readonly reason: string;
}

/** Ce qu'un complément « geste commercial » porte d'un article ; des grammes au poids. */
export interface AdminCorrectedArticleGesture extends AdminAdjustmentOrderRef {
  readonly quantity: number;
  /** Depuis, ce complément a été ramené sur le bon de CETTE commande ; absent sinon. */
  readonly movedToNote?: true;
}

/**
 * Un geste de rattrapage sur la commande, quel qu'il soit et où qu'il en soit
 * (`le-pointage-et-les-rattrapages.md`) :
 * - les gestes du registre (`accounting_adjustment`) : un retrait enregistré
 *   après coup, l'issue d'un arrêt constaté, une annulation constatée ;
 * - les propositions, de leur dépôt à leur issue (validée, refusée, retirée,
 *   échouée) ;
 * - un brouillon ouvert, pas encore proposé.
 */
export type AdminAdjustmentTrailKind =
  | "handover_recorded"
  | "stop_handed_over"
  | "stop_already_handed_over"
  | "stop_brought_back"
  | "stop_order_cancelled"
  | "observed_cancellation"
  | "delivered_correction"
  | "supplement"
  | "substitution"
  | "delivered_review";

/**
 * Où en est-il : `done` — fait (geste immédiat, ou proposition validée) ;
 * `pending` — proposé, attend sa validation ; `rejected`, `withdrawn`,
 * `failed` — proposé, sans suite ; `draft` — saisie commencée, pas proposée.
 */
export type AdminAdjustmentTrailState =
  "done" | "pending" | "rejected" | "withdrawn" | "failed" | "draft";

export interface AdminAdjustmentTrailEntry {
  readonly kind: AdminAdjustmentTrailKind;
  readonly state: AdminAdjustmentTrailState;
  /** ISO 8601 — le geste, la proposition, ou la dernière saisie du brouillon. */
  readonly at: string;
  /** Qui l'a fait, proposé ou saisi ; `null` si la fiche n'est plus. */
  readonly byName: string | null;
  /** Le motif en toutes lettres ; `null` pour un brouillon sans motif. */
  readonly reason: string | null;
  /** Décidée (validée, refusée, retirée, échouée) : par qui, quand ; `null` sinon. */
  readonly decidedByName: string | null;
  readonly decidedAt: string | null;
  /** La note d'un refus, ou le refus du propriétaire d'une proposition échouée. */
  readonly refusal: string | null;
}

/** **Cette commande a reçu des rattrapages** : ses compléments et ses corrections. */
export interface AdminOriginAdjustments {
  readonly role: "origin";
  readonly supplements: readonly AdminOriginSupplement[];
  readonly corrections: readonly AdminOriginCorrection[];
}

export type AdminOrderAdjustments = AdminSupplementAdjustment | AdminOriginAdjustments;
