/** Mettre son billet en vente (`documentation/folie-event/plan-e6.md`, § 6.2). */
export interface FolieEventListTicketPayload {
  /** Le prix demandé, en centimes ; `null` quand l'organisateur le fixe. */
  readonly askedCents: number | null;
  /** La version des CGU affichée à côté de la case ; absente tant qu'aucune n'est publiée. */
  readonly termsVersionId?: string | null | undefined;
}

/** À quelles conditions un billet se revend, et ce que son vendeur en reçoit. */
export interface FolieEventResaleTerms {
  /**
   * `current` : au prix du moment, qui peut changer jusqu'à la vente ; `paid` :
   * au prix payé ; `seller` : au prix que je fixe, sans dépasser celui-ci.
   */
  readonly price: "current" | "paid" | "seller";
  readonly paidCents: number;
  /** Gardé par l'organisateur sur la vente. */
  readonly feeCents: number;
  /**
   * Ce que je recevrais s'il partait maintenant ; zéro : à ce prix, il n'est pas
   * proposé. `null` : je n'ai pas encore fixé de prix.
   */
  readonly receivesCents: number | null;
  /** `sold_out` : proposé seulement quand son tarif n'a plus de place. */
  readonly opens: "sold_out" | "always";
  /** Après cet instant, il n'est plus en vente, et il est toujours à moi. */
  readonly closesAt: string;
}

/** Ce que « mes billets » dit de la revente d'un billet. */
export type FolieEventPublicResaleView =
  | { readonly state: "allowed"; readonly terms: FolieEventResaleTerms }
  /** En vente ; il est à moi, et valable, tant que personne ne l'a acheté. */
  | {
      readonly state: "listed";
      readonly askedCents: number | null;
      readonly terms: FolieEventResaleTerms;
    }
  /** Vendu : il n'entre plus. `refundCents` : ce que reçoit la carte qui l'a payé. */
  | { readonly state: "sold"; readonly refundCents: number };

/** Garder des billets en revente dans sa sélection : les premiers mis en vente partent les premiers. */
export interface FolieEventHoldResalePayload {
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly count: number;
}
