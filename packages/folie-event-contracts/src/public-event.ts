/**
 * Ce que `/folie-event/public` rend au site de Folie Event, sans compte
 * (`documentation/folie-event/plan-front.md`, § 9 bis), en **deux lectures qui
 * ne se mélangent pas** : la page, qui se garde et s'écrit dans le HTML, et la
 * vente en direct, qui ne se lit que dans le navigateur.
 *
 * Rien de personnel, ni numéro `EV-…`, ni identifiant de société, ni version.
 * Un tarif caché n'y est jamais. Les instants sont en ISO, l'argent en centimes.
 */

/** Le français fait foi ; une langue absente n'a pas été écrite. */
export interface FolieEventPublicText {
  readonly fr: string;
  readonly en?: string | undefined;
}

/** Un brouillon et un archivé n'existent pas pour le public. */
export type FolieEventPublicStatus = "published" | "paused" | "cancelled";

export interface FolieEventPublicVenueView {
  readonly name: string;
  readonly line1: string;
  readonly line2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
}

export interface FolieEventPublicSessionView {
  readonly id: string;
  readonly doorsAt: string;
  readonly startsAt: string;
  readonly endsAt: string;
}

/** Un tarif sur la page : **ni prix ni places**, qui changent sous une page gardée. */
export interface FolieEventPublicTicketTypeView {
  readonly id: string;
  readonly name: FolieEventPublicText;
  readonly maxPerOrder: number;
  /** `null` : en vente dès la publication. */
  readonly salesOpenAt: string | null;
  /** `null` : en vente jusqu'au début de la séance. */
  readonly salesCloseAt: string | null;
}

/** Un partenaire que la soirée affiche. */
export interface FolieEventPublicPartnerView {
  readonly name: string;
  /** `null` : le nom seul. */
  readonly logoUrl: string | null;
  /** En `https`. */
  readonly website: string | null;
}

/** La page d'une soirée. Lue par une ancienne adresse, elle donne la courante dans `slug`. */
export interface FolieEventPublicEventView {
  readonly slug: string;
  readonly status: FolieEventPublicStatus;
  readonly title: FolieEventPublicText;
  readonly text: FolieEventPublicText | null;
  readonly posterUrl: string | null;
  /** La couleur de l'affiche, `#rrggbb` ; `null` : celle du site. */
  readonly posterColor: string | null;
  /** L'âge annoncé à l'entrée ; `null` : aucun. */
  readonly minimumAge: number | null;
  readonly entryConditions: FolieEventPublicText | null;
  readonly partners: readonly FolieEventPublicPartnerView[];
  readonly venue: FolieEventPublicVenueView | null;
  readonly sessions: readonly FolieEventPublicSessionView[];
  readonly ticketTypes: readonly FolieEventPublicTicketTypeView[];
}

export interface FolieEventLiveSessionView {
  readonly id: string;
  readonly remaining: number;
  /** Faux : commencée, ou soirée suspendue ou annulée. */
  readonly open: boolean;
}

export interface FolieEventLiveTicketTypeView {
  readonly id: string;
  /** Le prix de la **prochaine** place, toutes taxes comprises ; zéro : gratuit. */
  readonly priceCents: number;
  /**
   * Combien de places partent encore à ce prix avant la marche suivante.
   * `null` : aucune marche au nombre de billets ne le changera. En prendre
   * plus coûte donc plus que `priceCents` fois le nombre : seul le geste qui
   * garde les places dit le total.
   */
  readonly leftAtPrice: number | null;
  /**
   * Le prix de la place d'après ces `leftAtPrice` ; `null` en même temps que lui.
   * Un prix qui changera à une date n'est pas annoncé.
   */
  readonly nextPriceCents: number | null;
  /** `null` : le tarif n'a pas de quota, seules les séances le limitent. */
  readonly remaining: number | null;
  /** Vrai dans sa fenêtre de vente, la soirée publiée. */
  readonly onSale: boolean;
}

/**
 * Des billets que leurs acheteurs remettent en vente, à une séance et à un tarif
 * (`plan-e6.md`, § 6.3). Jamais qui vend.
 */
export interface FolieEventLiveResaleView {
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly count: number;
  /** Le prix du premier à partir ; les suivants peuvent en avoir un autre. */
  readonly priceCents: number;
}

/** La vente à l'instant de la lecture. Une information, jamais une promesse. */
export interface FolieEventLiveSaleView {
  readonly status: FolieEventPublicStatus;
  readonly sessions: readonly FolieEventLiveSessionView[];
  readonly ticketTypes: readonly FolieEventLiveTicketTypeView[];
  readonly resales: readonly FolieEventLiveResaleView[];
}

/** Une soirée sur l'accueil : de quoi la montrer et y mener. **Ni prix ni places.** */
export interface FolieEventPublicEventSummaryView {
  /** L'adresse de sa page. */
  readonly slug: string;
  readonly title: FolieEventPublicText;
  readonly posterUrl: string | null;
  readonly posterColor: string | null;
  /** Le début de la prochaine séance où l'on peut encore venir. */
  readonly startsAt: string;
  readonly venue: { readonly name: string; readonly city: string } | null;
}

/**
 * La vente d'une soirée en deux mots, pour sa carte. `closed` : rien n'est en
 * vente, sans être complet. Une revente ne se dit que sur la page de la soirée.
 */
export interface FolieEventTeaserSaleView {
  readonly slug: string;
  readonly state: "open" | "sold_out" | "closed";
  /** Le tarif le moins cher qu'on peut prendre ; `null` quand ce n'est pas `open`. */
  readonly fromPriceCents: number | null;
  /** D'autres places coûtent plus cher : le prix se dit « à partir de ». */
  readonly mayCostMore: boolean;
}
