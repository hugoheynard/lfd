import type { FolieEventPublicText } from "./public-event.js";

/** Donner son billet à quelqu'un (`documentation/folie-event/plan-e6.md`, § 5). */
export interface FolieEventTransferPayload {
  readonly name: string;
  readonly email: string;
}

/** Accepter un billet qu'on me donne. */
export interface FolieEventAcceptTransferPayload {
  /** La version des CGU affichée à côté de la case ; absente tant qu'aucune n'est publiée. */
  readonly termsVersionId?: string | null | undefined;
}

/** Le billet qu'on me propose, avant de l'accepter : ni QR, ni code, ni adresse du donneur. */
export interface FolieEventTransferOfferView {
  /** `closed` : repris par le donneur, ou le billet a changé depuis. */
  readonly state: "offered" | "accepted" | "closed";
  readonly giverName: string;
  readonly eventTitle: FolieEventPublicText;
  readonly startsAt: string;
  readonly venueName: string | null;
  readonly ticketTypeName: FolieEventPublicText;
  /** Payé : une soirée annulée rembourse le donneur, pas le nouveau porteur. */
  readonly paid: boolean;
  readonly organizer: string;
}

/** Ce que « mes billets » dit de la cession d'un billet. */
export type FolieEventPublicTransferView =
  /** Il peut se donner. */
  | { readonly state: "allowed" }
  /** Proposé, pas encore accepté : il est toujours à moi, et peut se reprendre. */
  | { readonly state: "offered"; readonly recipientName: string }
  /**
   * Donné. `refundUntil` : la séance a été reportée depuis, et moi qui l'ai
   * payé peux demander son argent jusqu'à ce jour (`AAAA-MM-JJ`) inclus.
   */
  | {
      readonly state: "given";
      readonly recipientName: string;
      readonly refundUntil: string | null;
    };
