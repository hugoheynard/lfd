import type { Session } from "../event/domain/entities/session-list.js";
import type { TicketType } from "../event/domain/entities/ticket-type-list.js";
import type { EntryRules } from "../event/domain/value-objects/entry-rules.js";
import type { LateSales } from "../event/domain/value-objects/late-sales.js";
import type { PartnerLogo } from "../event/domain/value-objects/partner-logos.js";
import type { ResaleSettings } from "../event/domain/value-objects/resale-settings.js";
import type { VatRate } from "../event/domain/value-objects/vat-rate.js";
import type { LocalizedText } from "../shared/domain/localized-text.js";

/** Ce que le public voit de l'état : un brouillon et un archivé ne se voient pas. */
export type PublishedEventStatus = "published" | "paused" | "cancelled";

/** L'adresse du lieu, telle qu'elle s'affiche. */
export interface PublishedVenue {
  readonly name: string;
  readonly line1: string;
  readonly line2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
}

/**
 * Un événement visible du public. Il porte son identifiant et sa société pour
 * que le programme lise ses places prises ; ni l'un ni l'autre ne sort sur le
 * fil, pas plus que son numéro ni sa version.
 */
export interface PublishedEvent extends EntryRules, LateSales {
  readonly id: string;
  readonly legalEntityId: string;
  /** L'adresse courante, même lu par une ancienne. */
  readonly slug: string;
  readonly status: PublishedEventStatus;
  readonly title: LocalizedText;
  readonly text: LocalizedText | null;
  readonly posterUrl: string | null;
  /** La sienne, sinon celle de son thème ; `null` : aucune des deux. */
  readonly posterColor: string | null;
  readonly venue: PublishedVenue | null;
  readonly partnerLogos: readonly PartnerLogo[];
  readonly sessions: readonly Session[];
  readonly ticketTypes: readonly TicketType[];
  /** L'équipe l'a déclaré complet, même s'il reste des places. */
  readonly soldOut: boolean;
  /** Le taux de l'événement, que ses tarifs résolvent. */
  readonly vatRate: VatRate | null;
  /** Comment les billets payés se revendent (`plan-e6.md`, § 6.1). */
  readonly resale: ResaleSettings;
}

/**
 * **Les événements visibles du public** (`plan-e2.md`, § 5 et § 8.1) : rien de
 * personnel. Visible : publié, suspendu ou annulé, et sa page ouverte à `at`
 * (`opens_at` passé ou absent). Un brouillon, un archivé ou une page pas encore
 * ouverte n'existent pas pour le public.
 */
export abstract class PublishedEvents {
  /** Les publiés dont une séance se vend encore à `at`, commencée ou non, la plus proche d'abord. */
  abstract upcoming(at: Date): Promise<readonly PublishedEvent[]>;

  /** Par n'importe quelle adresse que l'événement a portée. `null` : rien à montrer. */
  abstract bySlug(slug: string, at: Date): Promise<PublishedEvent | null>;

  /** Les adresses que `bySlug` sait lire à `at`, anciennes comprises — jamais celle d'une page pas ouverte. */
  abstract addresses(at: Date): Promise<readonly string[]>;
}
