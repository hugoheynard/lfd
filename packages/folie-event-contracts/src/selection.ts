import type { FolieEventPublicText } from "./public-event.js";
import type { FolieEventLanguage } from "./tickets.js";

/**
 * **L'achat, tel que le site le lit et l'envoie**
 * (`documentation/folie-event/plan-front.md`, § 9 quater). L'argent est en
 * centimes, toutes taxes comprises ; les instants sont en ISO. L'écran
 * n'additionne rien : prix, remise, total et échéances viennent d'ici.
 */

/** L'en-tête du secret de la sélection : jamais dans l'adresse, donc jamais dans un journal. */
export const FOLIE_EVENT_SELECTION_HEADER = "x-folie-event-selection-token";

/** Ouvrir une sélection. */
export interface FolieEventOpenSelectionPayload {
  readonly eventSlug: string;
  readonly email: string;
  readonly name: string;
  readonly language: FolieEventLanguage;
  /**
   * Tiré par l'écran : 32 octets au hasard, en base 64 pour adresses (43
   * caractères). Renvoyé après une réponse perdue, il rend la même sélection.
   */
  readonly secret: string;
}

export interface FolieEventSelectionOpenedView {
  readonly id: string;
  /** Celui de la demande, rendu tel quel. */
  readonly secret: string;
  readonly expiresAt: string;
}

/** ⚠️ Pas rejouable : chaque envoi garde de nouvelles places. Relire la sélection avant de renvoyer. */
export interface FolieEventHoldSeatsPayload {
  readonly sessionId: string;
  readonly lines: readonly { readonly ticketTypeId: string; readonly count: number }[];
}

/** Poser un code promo, les lettres telles que tapées. */
export interface FolieEventPromoCodePayload {
  readonly code: string;
}

export interface FolieEventBillingPayload {
  readonly line1: string;
  readonly line2?: string | null | undefined;
  readonly postalCode: string;
  readonly city: string;
  /** ISO 3166-1 alpha-2 (`FR`). */
  readonly countryCode: string;
  readonly companyName?: string | null | undefined;
  readonly siren?: string | null | undefined;
  readonly vatNumber?: string | null | undefined;
}

export interface FolieEventBillingView {
  readonly line1: string;
  readonly line2: string | null;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
  readonly companyName: string | null;
  readonly siren: string | null;
  readonly vatNumber: string | null;
}

/** Ce que l'acheteur accepte avant de payer. */
export interface FolieEventTermsToAcceptView {
  /** Les CGV du vendeur, à lire sous `/textes/<versionId>`. */
  readonly versionId: string;
  /** Ce que la soirée impose à l'entrée. */
  readonly minimumAge: number | null;
  readonly entryConditions: FolieEventPublicText | null;
  /** L'empreinte des deux lignes ci-dessus : à renvoyer telle quelle. */
  readonly entryPrint: string;
}

/** La case cochée, sur ce que l'écran montrait. Autre chose est en vigueur : 409, relire la sélection. */
export interface FolieEventAcceptTermsPayload {
  readonly versionId: string;
  readonly entryPrint: string;
}

/** Une ligne de la sélection : des places gardées, à leur prix figé. */
export interface FolieEventSelectionLineView {
  readonly id: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly count: number;
  readonly unitPriceCents: number;
  /** Le prix d'une place après la remise du code ; égal au prix figé sans code qui vise ce tarif. */
  readonly paidUnitPriceCents: number;
  /** Le taux de TVA figé avec le prix (`5.5`) ; `null` : un tarif gratuit sans taux. */
  readonly vatRatePercent: number | null;
  /** Un billet qu'un autre client revend, et non une de nos places. */
  readonly resale: boolean;
}

/** Le code posé sur une sélection, tel que l'acheteur le relit. */
export interface FolieEventSelectionPromoView {
  readonly code: string;
  readonly ticketTypeIds: readonly string[];
}

/**
 * **L'argent de la sélection**, à lire AVANT son état : une sélection `expired`
 * peut avoir été payée, trop tard ou pour une soirée annulée entre-temps.
 *
 * - `none` : rien n'a été débité, on peut recommencer ;
 * - `engaged` : un paiement est en cours, la banque n'a pas répondu ;
 * - `paid` : payé, les billets sont émis ;
 * - `without_tickets` : payé, mais sans place à donner — à rembourser ;
 * - `refunded` : tout a été rendu.
 */
export type FolieEventSelectionPayment =
  "none" | "engaged" | "paid" | "without_tickets" | "refunded";

export interface FolieEventSelectionView {
  readonly id: string;
  /** `expired` dès l'échéance passée, même avant que le balayage ne rende ses places. */
  readonly state: "open" | "paying" | "paid" | "expired";
  readonly payment: FolieEventSelectionPayment;
  /** L'heure de la lecture : le compte à rebours part d'elle, pas de l'horloge du téléphone. */
  readonly readAt: string;
  readonly expiresAt: string;
  /** Jusqu'à quand payer, une fois le paiement engagé ; `null` avant. */
  readonly payingUntil: string | null;
  readonly lines: readonly FolieEventSelectionLineView[];
  /** Sur les prix payés des lignes : la remise du code est déduite. */
  readonly totalCents: number;
  /** Ce que le code retire du total ; zéro sans code. */
  readonly discountCents: number;
  /** Le code posé ; `null` : aucun. Ses tarifs visés, cachés compris, sont ouverts à la sélection. */
  readonly promo: FolieEventSelectionPromoView | null;
  /** L'adresse de facturation donnée ; `null` : pas encore, ou la sélection n'est plus ouverte. */
  readonly billing: FolieEventBillingView | null;
  /** Ce qu'il faut accepter avant de payer ; `null` : la sélection n'est plus ouverte, ou le vendeur n'a pas de CGV. */
  readonly terms: FolieEventTermsToAcceptView | null;
}

/**
 * Comment collecter la carte : le formulaire du prestataire dans la page, avec
 * sa clé publique et le jeton de ce paiement, ou une redirection. Le résultat
 * n'arrive jamais par là : « payé » se lit sur la sélection.
 */
export type FolieEventCardCollection =
  | {
      readonly kind: "embedded";
      readonly provider: string;
      readonly publishableKey: string;
      readonly token: string;
    }
  | { readonly kind: "redirect"; readonly provider: string; readonly url: string };

/** Ce que l'acheteur reçoit en payant : sa commande, le montant débité, et la collecte. */
export interface FolieEventPaymentStartView {
  readonly purchaseId: string;
  readonly amountCents: number;
  readonly collection: FolieEventCardCollection;
}

/** Ce que l'écran a vu, compté sans rien de la personne. */
export interface FolieEventFunnelPayload {
  readonly steps: readonly {
    readonly sessionId: string;
    readonly step: "viewed" | "selected";
  }[];
}
