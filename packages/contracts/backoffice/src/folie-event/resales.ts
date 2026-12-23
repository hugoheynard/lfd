import type { FolieEventResaleSettings } from "./event.js";
import type { FolieEventText } from "./programme.js";

/**
 * Où en est une revente. `listed` : en vente ; `sold` : vendue ; `withdrawn` :
 * reprise par le vendeur ; `closed` : finie sans vente (l'heure, l'équipe, la
 * soirée annulée ou reportée). Des valeurs écrites : elles gardent leur nom.
 */
export type FolieEventResaleState = "listed" | "sold" | "withdrawn" | "closed";

/** La vente d'un billet remis en vente. */
export interface FolieEventResaleSaleView {
  readonly buyerName: string;
  /** Ce que l'acheteur a payé. */
  readonly soldCents: number;
  /** Ce qui est dû au vendeur, frais retirés. */
  readonly dueCents: number;
  /** Le remboursement du vendeur est demandé ; faux : il se relance depuis « À rembourser ». */
  readonly refunded: boolean;
}

/** Un billet remis en vente, vu par l'équipe (`plan-e6.md`, § 6.2 à § 6.5). */
export interface FolieEventResaleView {
  readonly id: string;
  readonly state: FolieEventResaleState;
  readonly sellerName: string;
  readonly sellerEmail: string;
  readonly ticketCode: string;
  readonly ticketTypeName: FolieEventText;
  /** Le début de la séance, ISO, tel que le billet l'imprime. */
  readonly startsAt: string;
  /** La règle promise au vendeur, même si l'équipe a changé la sienne depuis. */
  readonly price: NonNullable<FolieEventResaleSettings["price"]>;
  /** Le prix demandé par le vendeur ; `null` si l'organisateur le fixe. */
  readonly askedCents: number | null;
  readonly paidCents: number;
  readonly feeCents: number;
  readonly listedAt: string;
  /** `null` : encore en vente. */
  readonly settledAt: string | null;
  /** Un acheteur le tient, au plus tard jusqu'à cet instant ; `null` : personne. */
  readonly heldUntil: string | null;
  /** `null` : pas vendu. */
  readonly sale: FolieEventResaleSaleView | null;
}

/** Une page des reventes : celles en vente d'abord, puis les plus récentes. */
export interface FolieEventResalesPageView {
  readonly items: readonly FolieEventResaleView[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
}
