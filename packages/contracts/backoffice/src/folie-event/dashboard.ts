import type { FolieEventEventStatus } from "./event.js";

/** La première page de Folie Event (`tableau-de-bord.md`), telle que `GET …/admin/dashboard` la rend. */

/**
 * Les espaces attribués face aux billets vendus. `short` : ils ne suffisent plus ;
 * `unassigned` : aucun, alors que le lieu en a ; `unknown` : une jauge manque, ou le lieu
 * n'a pas d'espace.
 */
export type FolieEventSpaceFit = "fits" | "short" | "unassigned" | "unknown";

/** Une soirée de la semaine, avec de quoi la reconnaître. */
export interface FolieEventWeekSessionView {
  readonly sessionId: string;
  readonly eventId: string;
  /** Le titre français. */
  readonly title: string;
  readonly posterUrl: string | null;
  readonly status: Exclude<FolieEventEventStatus, "archived">;
  /** Le jour où elle commence à Paris, `AAAA-MM-JJ`. */
  readonly day: string;
  /** ISO. */
  readonly startsAt: string;
  readonly endsAt: string;
  readonly venueName: string | null;
  /** Les espaces où elle se tient, par nom ; vide : pas encore dit. */
  readonly spaces: readonly string[];
  /** Une autre soirée se tient au même endroit à la même heure. */
  readonly clashes: boolean;
  readonly spaceFit: FolieEventSpaceFit;
  /** L'équipe l'a mise en avant : elle prend la grande affiche. */
  readonly featured: boolean;
  /** Déclarée complète par l'équipe, même s'il reste des places. */
  readonly soldOut: boolean;
  /** Les billets se prennent jusqu'à la fin ; sinon, ils s'arrêtent au début. */
  readonly sellsAfterStart: boolean;
  readonly capacity: number;
  /** Les places prises, celles gardées pendant un achat comprises. */
  readonly taken: number;
}

/** Ce qui s'est pris et payé pendant une période, pour n'importe quelle soirée. */
export interface FolieEventSalesView {
  /** Billets émis, annulés depuis compris, sans les réémis d'un report ou d'une cession. */
  readonly tickets: {
    readonly paid: number;
    readonly offered: number;
    readonly free: number;
    readonly all: number;
  };
  /** Commandes payées, avant remboursement, celles restées sans place comprises. */
  readonly collectedCents: number;
}

export interface FolieEventDashboardView {
  /** Le lundi, `AAAA-MM-JJ`. */
  readonly weekStartsOn: string;
  readonly today: string;
  readonly sessions: readonly FolieEventWeekSessionView[];
  /** Les soirées publiées ou suspendues de la semaine ; brouillons et annulées n'y sont pas. */
  readonly filling: { readonly taken: number; readonly capacity: number };
  /** `null` : la semaine n'a pas commencé. */
  readonly sales: {
    readonly current: FolieEventSalesView;
    readonly previous: FolieEventSalesView;
    /** La semaine court encore : les deux s'arrêtent à la même heure du même jour. */
    readonly sameHour: boolean;
  } | null;
}

/**
 * **Le total d'une société**, depuis toujours, sur le calcul du bilan. Une société, un
 * total : chacune a ses comptes, on ne les additionne pas.
 */
export interface FolieEventCompanyTotalView {
  readonly legalEntityId: string;
  readonly paidPurchases: number;
  readonly collectedCents: number;
  readonly refundedCents: number;
  /** Décidé et pas encore rendu : il est encore dans le net. */
  readonly toRefundCents: number;
  /** Encaissé moins rendu par `payment`. */
  readonly netCents: number;
  /** Remboursées à la main : le montant rendu n'est écrit nulle part, il n'est pas déduit. */
  readonly refundedByHand: { readonly purchases: number; readonly collectedCents: number };
}
