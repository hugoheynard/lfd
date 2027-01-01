import type {
  FolieEventMoment,
  FolieEventNamedChoice,
  FolieEventText,
  FolieEventTextInput,
} from "./programme.js";
import type { FolieEventPaymentSettings, FolieEventPriceStepView } from "./sales.js";

/** Les événements tels que `/folie-event/admin/events` les rend et les reçoit. */

export type FolieEventEventStatus = "draft" | "published" | "paused" | "cancelled" | "archived";

/** Le rendez-vous et le jour qui ont créé cette date. */
export interface FolieEventOriginView {
  readonly recurringEventId: string;
  readonly day: string;
  /** Modifiée à la main : le rendez-vous ne la réécrit plus sans qu'on le demande. */
  readonly handEdited: boolean;
}

export interface FolieEventEventSummaryView {
  readonly id: string;
  /** `EV-2026-0042`. */
  readonly number: string;
  readonly legalEntityId: string;
  readonly title: FolieEventText;
  readonly posterUrl: string | null;
  readonly status: FolieEventEventStatus;
  readonly version: number;
  readonly venue: FolieEventNamedChoice | null;
  readonly theme: FolieEventNamedChoice | null;
  /** Le début de la première séance, ISO ; `null` sans séance. */
  readonly startsAt: string | null;
  readonly sessionCount: number;
  readonly capacity: number;
  /** `null` : un événement isolé. */
  readonly origin: FolieEventOriginView | null;
}

/** Un événement dans la liste, avec de quoi dire où il en est. */
export interface FolieEventEventRowView extends FolieEventEventSummaryView {
  /** Ses séances, la première d'abord ; les archivées n'y sont pas. */
  readonly sessions: readonly FolieEventEventRowSessionView[];
  /** Les espaces où il se tient, par nom ; vide : pas encore dit. */
  readonly spaces: readonly string[];
  readonly featured: boolean;
  readonly soldOut: boolean;
  readonly sellsAfterStart: boolean;
}

/**
 * Ce que la liste montre : `upcoming`, tout ce qui n'est pas fini, sans date compris ;
 * `published` et `paused`, la même chose dans cet état ; `past`, les finis. Archivés à part.
 */
export type FolieEventEventListView =
  "upcoming" | "draft" | "published" | "paused" | "past" | "cancelled" | "archived";

/** Une page de la liste ; `nextCursor` rend la suite, `null` à la fin. */
export interface FolieEventEventPageView {
  readonly items: readonly FolieEventEventRowView[];
  readonly nextCursor: string | null;
}

export interface FolieEventEventRowSessionView {
  readonly id: string;
  /** ISO. */
  readonly startsAt: string;
  readonly endsAt: string;
  readonly capacity: number;
  /** Les places prises, celles gardées pendant un achat comprises. */
  readonly taken: number;
}

/** Une séance, dans les mots de la saisie, avec ses instants. */
export interface FolieEventSessionView {
  readonly id: string;
  readonly day: string;
  readonly startTime: string;
  readonly durationMinutes: number;
  readonly doorsMinutesBefore: number;
  readonly capacity: number;
  readonly startsAt: string;
  readonly endsAt: string;
  /** Plus de places que le lieu n'admet de présents : permis, à signaler. */
  readonly exceedsVenue: boolean;
}

export interface FolieEventTicketTypeView {
  readonly id: string;
  readonly name: FolieEventText;
  /** Toutes taxes comprises ; zéro pour un billet gratuit. */
  readonly priceCents: number;
  /** `null` : seules les places des séances limitent la vente. */
  readonly quota: number | null;
  readonly maxPerOrder: number;
  readonly salesOpenAt: FolieEventMoment | null;
  readonly salesCloseAt: FolieEventMoment | null;
  /** L'exception du tarif, en pourcentage ; `null` : le taux de l'événement. */
  readonly vatRatePercent: number | null;
  /** Le taux qui s'applique : l'exception, sinon celui de l'événement ; `null` : aucun. */
  readonly resolvedVatRatePercent: number | null;
  /** Ni une marche ni un code promo ne descend sous ce prix. */
  readonly floorCents: number | null;
  readonly ceilingCents: number | null;
  /** Absent de la page publique : un code promo l'ouvre. */
  readonly hidden: boolean;
  /** L'échelle de prix, dans son ordre de lecture : la dernière marche atteinte l'emporte. */
  readonly steps: readonly FolieEventPriceStepView[];
}

export interface FolieEventEventView extends FolieEventEventSummaryView {
  /** La sienne, `#rrggbb` ; `null` : celle de son thème. */
  readonly posterColor: string | null;
  readonly text: FolieEventText | null;
  /** L'âge annoncé à l'entrée ; `null` : aucun. */
  readonly minimumAge: number | null;
  readonly entryConditions: FolieEventText | null;
  /** On y place les convives à table : l'écran montre alors le plan de table. */
  readonly needsSeatingPlan: boolean;
  /** On peut encore prendre un billet une fois commencé, jusqu'à la fin. */
  readonly sellsAfterStart: boolean;
  readonly slug: string;
  /** Le motif, si l'événement est annulé. */
  readonly cancellationReason: string | null;
  /** Quand la page devient visible, une fois publiée ; `null` : dès la publication. */
  readonly opensAt: FolieEventMoment | null;
  readonly sessions: readonly FolieEventSessionView[];
  readonly ticketTypes: readonly FolieEventTicketTypeView[];
  readonly payment: FolieEventPaymentSettings;
  /** Le nombre de billets que l'équipe peut offrir ; `null` : sans quota. */
  readonly offerQuota: number | null;
  /** Le nombre de billets que chaque personne de l'équipe peut offrir ; `null` : sans limite. */
  readonly offerQuotaPerStaff: number | null;
  /**
   * Jusqu'à combien d'heures avant sa séance l'acheteur peut demander le
   * remboursement d'un billet payé ; `null` : il ne le peut pas.
   */
  readonly buyerRefundHoursBefore: number | null;
  /** Les billets payés et gratuits se cèdent à quelqu'un d'autre. */
  readonly transferAllowed: boolean;
  /** Les invitations aussi ; jamais vrai quand rien ne se cède. */
  readonly transferInvitations: boolean;
  /** Comment les billets payés se revendent. */
  readonly resale: FolieEventResaleSettings;
  /**
   * L'événement relève de SIBIL, la déclaration trimestrielle de billetterie au
   * ministère de la Culture (spectacle vivant sous licence).
   */
  readonly reportsToSibil: boolean;
  /** Il prend la grande affiche de « La semaine », devant de plus grandes soirées. */
  readonly featured: boolean;
  /** Déclaré complet : le public ne prend plus rien, même s'il reste des places. */
  readonly soldOut: boolean;
  /** Dans l'ordre où ils s'affichent. */
  readonly partnerLogos: readonly FolieEventPartnerLogo[];
}

/** Un partenaire que la soirée affiche. */
export interface FolieEventPartnerLogo {
  readonly name: string;
  /** `null` : le nom seul. */
  readonly logoUrl: string | null;
  /** En `https`. */
  readonly website: string | null;
}

/** Les partenaires affichés, d'un bloc : douze au plus. */
export interface SetFolieEventPartnerLogosPayload {
  readonly version: number;
  readonly partnerLogos: readonly FolieEventPartnerLogo[];
}

/** Le délai de remboursement par l'acheteur (`plan-e5.md`, § 12.2 q3) ; `null` : pas permis. */
export interface SetFolieEventBuyerRefundPayload {
  readonly version: number;
  readonly buyerRefundHoursBefore: number | null;
}

/**
 * Quels billets se cèdent (`plan-e6.md`, § 5) : les payés et gratuits, et les
 * invitations en plus. Les invitations seules sont refusées.
 */
export interface SetFolieEventTransferPayload {
  readonly version: number;
  readonly transferAllowed: boolean;
  readonly transferInvitations: boolean;
}

/** La revente des billets payés d'un événement (`plan-e6.md`, § 6.1). */
export interface FolieEventResaleSettings {
  /**
   * `current` : au prix du moment ; `paid` : au prix que le vendeur a payé ;
   * `seller` : au prix qu'il choisit, sans dépasser celui-ci ; `null` : fermée.
   */
  readonly price: "current" | "paid" | "seller" | null;
  /** `sold_out` : proposé quand le tarif n'a plus de place ; `always` : toujours. */
  readonly opens: "sold_out" | "always";
  /** Elle ferme tant de minutes avant l'ouverture des portes : 60 au moins. */
  readonly closesMinutesBefore: number;
  /** Gardé sur chaque billet revendu, en centimes. */
  readonly feeCents: number;
}

export interface SetFolieEventResalePayload extends FolieEventResaleSettings {
  readonly version: number;
}

/** L'événement relève-t-il de SIBIL (`plan-e5.md`, § 12.2 q14) ? */
export interface SetFolieEventSibilPayload {
  readonly version: number;
  readonly reportsToSibil: boolean;
}

export interface SetFolieEventFeaturedPayload {
  readonly version: number;
  readonly featured: boolean;
}

export interface SetFolieEventSoldOutPayload {
  readonly version: number;
  readonly soldOut: boolean;
}

/**
 * Reporter une séance (`plan-e5.md`, § 6.3 et § 12.2 q7) : sa nouvelle date,
 * sa jauge et le lieu de la nouvelle séance (celui de l'événement : il ne
 * change que si la séance est la seule). L'événement doit être suspendu.
 */
export interface RescheduleFolieEventSessionPayload {
  readonly version: number;
  readonly session: Omit<FolieEventSessionInput, "id">;
  readonly venueId: string | null;
}

export interface DraftFolieEventEventPayload {
  readonly legalEntityId: string;
  readonly title: FolieEventTextInput;
  readonly venueId: string | null;
  /** Son affiche et son texte sont copiés. */
  readonly themeId: string | null;
}

export interface CorrectFolieEventEventPayload {
  readonly version: number;
  readonly title: FolieEventTextInput;
  readonly text: FolieEventTextInput | null;
  readonly posterUrl: string | null;
  /** Absente : celle en place ; `null` : celle du thème. */
  readonly posterColor?: string | null | undefined;
  readonly slug: string;
  readonly opensAt: FolieEventMoment | null;
  readonly venueId: string | null;
  readonly themeId: string | null;
  /** Absents, les deux gardent leur valeur ; `null` les efface. */
  readonly minimumAge?: number | null | undefined;
  readonly entryConditions?: FolieEventTextInput | null | undefined;
  /** Absent : la valeur en place. */
  readonly needsSeatingPlan?: boolean | undefined;
  /** Absent : la valeur en place. */
  readonly sellsAfterStart?: boolean | undefined;
}

export interface FolieEventSessionInput {
  /** Absent : une séance neuve. */
  readonly id?: string | undefined;
  readonly day: string;
  readonly startTime: string;
  readonly durationMinutes: number;
  readonly doorsMinutesBefore: number;
  readonly capacity: number;
}

/** Toute la liste : une séance qui n'y est plus est archivée. */
export interface SetFolieEventSessionsPayload {
  readonly version: number;
  readonly sessions: readonly FolieEventSessionInput[];
}

export interface FolieEventTicketTypeInput {
  readonly id?: string | undefined;
  readonly name: FolieEventTextInput;
  readonly priceCents: number;
  readonly quota: number | null;
  readonly maxPerOrder: number;
  readonly salesOpenAt: FolieEventMoment | null;
  readonly salesCloseAt: FolieEventMoment | null;
  /** Absents de l'envoi, ces quatre réglages gardent leur valeur. */
  readonly vatRatePercent?: number | null | undefined;
  readonly floorCents?: number | null | undefined;
  readonly ceilingCents?: number | null | undefined;
  readonly hidden?: boolean | undefined;
}

/** Toute la liste, dans l'ordre de la page. */
export interface SetFolieEventTicketTypesPayload {
  readonly version: number;
  readonly ticketTypes: readonly FolieEventTicketTypeInput[];
}

export interface DuplicateFolieEventEventPayload {
  readonly legalEntityId: string;
  /** Obligatoire s'il y a des séances : la première tombera ce jour. */
  readonly day: string | null;
  readonly venueId: string | null;
}

/** Tout ou rien. */
export interface PublishFolieEventEventsPayload {
  readonly events: readonly { readonly id: string; readonly version: number }[];
}

export interface CancelFolieEventEventPayload {
  readonly version: number;
  readonly reason: string;
}
