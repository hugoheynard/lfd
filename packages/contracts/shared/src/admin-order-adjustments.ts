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

/** Le geste qui a né un complément : un article en plus, ou un article remplacé. */
export type AdminAdjustmentGesture = "supplement" | "substitution";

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
}

/** **Cette commande a reçu des rattrapages** : ses compléments et ses corrections. */
export interface AdminOriginAdjustments {
  readonly role: "origin";
  readonly supplements: readonly AdminOriginSupplement[];
  readonly corrections: readonly AdminOriginCorrection[];
}

export type AdminOrderAdjustments = AdminSupplementAdjustment | AdminOriginAdjustments;
