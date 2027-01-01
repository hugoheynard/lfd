import type { FolieEventPublicPartnerView, FolieEventPublicText } from "./public-event.js";
import type { FolieEventPublicResaleView } from "./resale.js";
import type { FolieEventPublicTransferView } from "./transfer.js";

/**
 * Ce que « mes billets » rend à qui tient le lien
 * (`documentation/folie-event/plan-e2.md`, § 8.1) : ce que le jeton ouvre, et
 * rien d'autre — ni l'adresse e-mail, ni la société, ni l'événement par son
 * identifiant. Les instants sont en ISO.
 */
export interface FolieEventPublicTicketView {
  readonly id: string;
  readonly code: string;
  readonly state: "valid" | "used" | "cancelled";
  readonly eventTitle: FolieEventPublicText;
  readonly startsAt: string;
  readonly venueName: string | null;
  readonly ticketTypeName: FolieEventPublicText;
  readonly priceCents: number;
  /** Un billet `paid` se rembourse sur demande ; les deux autres se rendent en ligne. */
  readonly mention: "free" | "invitation" | "paid";
  readonly organizer: string;
  /** Le jeton signé du QR ; `null` pour un billet annulé, qui n'entre plus. Un billet entré le garde. */
  readonly qr: string | null;
  readonly cancelledAt: string | null;
  /**
   * L'heure de sa première entrée (`state` vaut alors `used`, « entré ») ;
   * `null` sinon, ou tant que la porte ne l'a pas écrite.
   */
  readonly enteredAt: string | null;
  /** Donner ce billet ; `null` : le geste n'existe pas pour lui. */
  readonly transfer: FolieEventPublicTransferView | null;
  /** Le mettre en vente ; `null` : le geste n'existe pas pour lui. */
  readonly resale: FolieEventPublicResaleView | null;
}

export interface FolieEventPublicTicketsView {
  readonly holderName: string;
  readonly language: FolieEventLanguage;
  /** Quelqu'un m'a donné ces billets : la facture et l'argent sont à qui les a payés. */
  readonly received: boolean;
  /** L'âge annoncé à l'entrée ; `null` : aucun. */
  readonly minimumAge: number | null;
  readonly entryConditions: FolieEventPublicText | null;
  readonly partners: readonly FolieEventPublicPartnerView[];
  /** La couleur de l'affiche, celle d'aujourd'hui ; `null` : celle du site. */
  readonly posterColor: string | null;
  readonly tickets: readonly FolieEventPublicTicketView[];
}

export type FolieEventLanguage = "fr" | "en";

/**
 * L'en-tête du jeton d'accès. Le lien le porte dans son fragment
 * (`…/billets#<jeton>`), que le navigateur n'envoie jamais : l'écran le lit et
 * le pose ici. Jamais dans l'adresse, donc jamais dans un journal.
 *
 * 🔴 Le nom de tout en-tête secret contient `token` : c'est à ce mot que les
 * journaux de Cloudflare reconnaissent une valeur à masquer.
 */
export const FOLIE_EVENT_ACCESS_HEADER = "x-folie-event-access-token";

/** S'inscrire à une soirée gratuite (`plan-e2.md`, § 5.2). */
export interface FolieEventRegistrationPayload {
  /** Tiré par l'écran, un par demande : renvoyé tel quel, il n'inscrit pas deux fois. */
  readonly requestId: string;
  readonly sessionId: string;
  readonly email: string;
  readonly name: string;
  readonly language: FolieEventLanguage;
  readonly lines: readonly { readonly ticketTypeId: string; readonly count: number }[];
  /** La version des CGU affichée à côté de la case ; absente tant qu'aucune n'est publiée. */
  readonly termsVersionId?: string | null | undefined;
}

/** « Retrouver mes billets » : la réponse est la même que l'adresse ait des billets ou non. */
export interface FolieEventTicketLinksPayload {
  readonly email: string;
  readonly language: FolieEventLanguage;
}
