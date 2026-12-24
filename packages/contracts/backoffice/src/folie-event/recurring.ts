import type {
  PublishFolieEventLegalTextPayload,
  WriteFolieEventLegalTextPayload,
} from "./legal.js";
import type { ChooseFolieEventSpacesPayload } from "./spaces.js";
import type {
  CancelFolieEventEventPayload,
  CorrectFolieEventEventPayload,
  DraftFolieEventEventPayload,
  DuplicateFolieEventEventPayload,
  FolieEventEventStatus,
  PublishFolieEventEventsPayload,
  RescheduleFolieEventSessionPayload,
  SetFolieEventBuyerRefundPayload,
  SetFolieEventSessionsPayload,
  SetFolieEventSibilPayload,
  SetFolieEventPartnerLogosPayload,
  SetFolieEventTicketTypesPayload,
  SetFolieEventResalePayload,
  SetFolieEventTransferPayload,
} from "./event.js";
import type {
  CorrectFolieEventThemePayload,
  CorrectFolieEventVenuePayload,
  DeclareFolieEventThemePayload,
  DeclareFolieEventVenuePayload,
  DuplicateFolieEventThemePayload,
  FolieEventNamedChoice,
  FolieEventText,
  FolieEventTextInput,
  FolieEventTransitionPayload,
} from "./programme.js";
import type {
  AttributeFolieEventTicketPayload,
  CancelFolieEventTicketPayload,
  CancelPaidFolieEventEventPayload,
  OfferFolieEventTicketsPayload,
  OpenFolieEventOfferLinkPayload,
  RefundFolieEventPurchasePayload,
  SetFolieEventOfferQuotaPayload,
  ValidateFolieEventRefundWishesPayload,
} from "./ticketing.js";
import type { IssueFolieEventDoorAccessPayload } from "./door.js";
import type { WriteFolieEventMessagePayload } from "./messages.js";
import type {
  GenerateFolieEventLedgerExportPayload,
  OpenFolieEventBusinessLedgerAccountPayload,
  SetFolieEventLedgerSettingsPayload,
} from "./ledger.js";
import type {
  DeclareFolieEventPromoCodePayload,
  FolieEventPaymentSettings,
  ReviseFolieEventPromoCodePayload,
  SetFolieEventPaymentPayload,
  SetFolieEventPriceStepsPayload,
} from "./sales.js";

/** Les rendez-vous tels que `/folie-event/admin/recurring-events` les rend et les reçoit. */

/** Des jours qui se suivent, bornes comprises ; un seul jour quand elles sont égales. */
export interface FolieEventDayRange {
  readonly startsOn: string;
  readonly endsOn: string;
}

/** Quand il revient : ses périodes, sauf ses exceptions, et toutes les combien de semaines. */
export interface FolieEventRecurringPeriod {
  /** Une au moins, dans l'ordre, sans chevauchement. */
  readonly periods: readonly FolieEventDayRange[];
  /** Les jours où il ne revient pas, une fermeture par exemple. */
  readonly exceptions: readonly FolieEventDayRange[];
  /** De 1 à 4. */
  readonly everyWeeks: number;
  /** Quand la page de chaque date s'ouvre ; `null` : dès sa publication. */
  readonly opensMinutesBefore: number | null;
}

/**
 * Ce que le public voit d'une date. Un créneau peut avoir les siens, un cours par jour par
 * exemple ; `null` : ceux de l'événement récurrent. Un thème passe devant les deux.
 */
export interface FolieEventRecurringLook {
  readonly posterUrl: string | null;
  readonly text: FolieEventText | null;
}

export interface FolieEventRecurringLookInput {
  /** Absents, les deux gardent leur valeur ; `null` les efface. */
  readonly posterUrl?: string | null | undefined;
  readonly text?: FolieEventTextInput | null | undefined;
}

/** Un créneau : des jours de la semaine à une même heure (`plan-creneaux.md`). */
export interface FolieEventRecurringSlot {
  /** De 1, lundi, à 7, dimanche ; dans l'ordre. */
  readonly weekdays: readonly number[];
  /** `HH:MM`, à l'heure de Paris. */
  readonly startTime: string;
  readonly durationMinutes: number;
  readonly doorsMinutesBefore: number;
  readonly capacity: number;
}

export interface FolieEventRecurringSlotInput
  extends FolieEventRecurringSlot, FolieEventRecurringLookInput {
  /** Le titre de ses dates ; `null` : celui de l'événement récurrent ; absent : inchangé. */
  readonly title?: FolieEventTextInput | null | undefined;
  /** Le créneau en place ; absent : un créneau neuf. */
  readonly id?: string | undefined;
  /** La rotation ; vide, aucune de ses dates n'a de thème. */
  readonly themeIds: readonly string[];
}

export interface FolieEventRecurringSlotView
  extends FolieEventRecurringSlot, FolieEventRecurringLook {
  readonly id: string;
  /** `null` : celui de l'événement récurrent. */
  readonly title: FolieEventText | null;
  /** Dans l'ordre ; un seul thème vaut pour toute la période. */
  readonly rotation: readonly FolieEventNamedChoice[];
}

/** Un tarif modèle : ses bornes de vente se comptent en minutes **avant le début**. */
export interface FolieEventTicketTemplateInput {
  readonly name: FolieEventTextInput;
  readonly priceCents: number;
  readonly quota: number | null;
  readonly maxPerOrder: number;
  readonly salesOpenMinutesBefore: number | null;
  readonly salesCloseMinutesBefore: number | null;
  /** Le tarif modèle en place ; absent : un tarif neuf. */
  readonly id?: string | undefined;
  /** Absents de l'envoi, ces quatre réglages gardent leur valeur. */
  readonly vatRatePercent?: number | null | undefined;
  readonly floorCents?: number | null | undefined;
  readonly ceilingCents?: number | null | undefined;
  readonly hidden?: boolean | undefined;
}

export interface FolieEventTicketTemplateView extends Omit<
  FolieEventTicketTemplateInput,
  "id" | "name" | "vatRatePercent" | "floorCents" | "ceilingCents" | "hidden"
> {
  readonly id: string;
  readonly name: FolieEventText;
  /** L'exception du tarif, en pourcentage ; `null` : le taux du rendez-vous. */
  readonly vatRatePercent: number | null;
  readonly floorCents: number | null;
  readonly ceilingCents: number | null;
  readonly hidden: boolean;
}

export interface FolieEventRecurringEventSummaryView
  extends FolieEventRecurringPeriod, FolieEventDayRange {
  readonly id: string;
  readonly legalEntityId: string;
  readonly title: FolieEventText;
  readonly venue: FolieEventNamedChoice;
  /** Un au moins, dans l'ordre où l'équipe les a rangés. */
  readonly slots: readonly FolieEventRecurringSlotView[];
  readonly version: number;
}

export interface FolieEventRecurringEventView
  extends FolieEventRecurringEventSummaryView, FolieEventRecurringLook {
  readonly ticketTypes: readonly FolieEventTicketTemplateView[];
  /** L'âge annoncé à l'entrée ; `null` : aucun. */
  readonly minimumAge: number | null;
  readonly entryConditions: FolieEventText | null;
  /** On y place les convives à table : l'écran montre alors le plan de table. */
  readonly needsSeatingPlan: boolean;
  /** On peut encore prendre un billet une fois commencé, jusqu'à la fin. */
  readonly sellsAfterStart: boolean;
  /** Ce que chaque date recopie. */
  readonly payment: FolieEventPaymentSettings;
}

/** La date créée pour un jour, telle que le calendrier la montre. */
export interface FolieEventCalendarDateView {
  readonly id: string;
  readonly number: string;
  readonly status: FolieEventEventStatus;
  readonly version: number;
  /** Le rendez-vous ne la réécrit plus sans qu'on le demande. */
  readonly handEdited: boolean;
  readonly theme: FolieEventNamedChoice | null;
  /** Le jour de sa première séance, s'il n'est plus celui du calendrier. */
  readonly movedTo: string | null;
}

/** Un jour d'un créneau. Deux créneaux peuvent tenir le même jour, à deux heures. */
export interface FolieEventCalendarDayView {
  readonly slotId: string;
  readonly day: string;
  /** L'heure de son créneau. */
  readonly startTime: string;
  readonly added: boolean;
  readonly skipped: boolean;
  /** Aujourd'hui compris : le calendrier ne s'y change plus. */
  readonly past: boolean;
  /** Le thème prévu ; celui de la date peut différer si elle a été retouchée. */
  readonly theme: (FolieEventNamedChoice & { readonly chosenByHand: boolean }) | null;
  /** `false` : la nuit du passage à l'heure d'été. Ce jour est à sauter. */
  readonly startTimeExists: boolean;
  /** Le rendez-vous a changé depuis : ce jour n'y est plus, sa date reste visible. */
  readonly outOfPeriod: boolean;
  /** `null` : pas encore préparée, ou sortie puis revenue, et à préparer de nouveau. */
  readonly date: FolieEventCalendarDateView | null;
}

export interface FolieEventRecurringCalendarView {
  readonly version: number;
  readonly days: readonly FolieEventCalendarDayView[];
}

/** Pourquoi une date ne suit pas un changement, ou le bloque. */
export type FolieEventDateReason = "hand_edited" | "published" | "paused" | "cancelled";

export interface FolieEventPreviewedDateView {
  readonly id: string;
  readonly number: string;
  readonly day: string | null;
  /** L'heure du début, une fois le changement fait ; `null` sans séance. */
  readonly startTime: string | null;
  /** La version à renvoyer en validant. */
  readonly version: number;
  /** Pourquoi elle ne suit pas, ou bloque ; `null` si elle suit. */
  readonly reason: FolieEventDateReason | null;
}

/** Une date que rien de ce changement ne concerne n'y figure pas. */
export interface FolieEventRecurringPreviewView {
  readonly version: number;
  readonly updated: readonly FolieEventPreviewedDateView[];
  /** Sorties du calendrier : archivées, elles reviennent si leur jour revient. */
  readonly setAside: readonly FolieEventPreviewedDateView[];
  readonly kept: readonly FolieEventPreviewedDateView[];
  /** Tant qu'il y en a, le changement est refusé. */
  readonly blocking: readonly FolieEventPreviewedDateView[];
  /** Les jours qu'il faudra ensuite préparer. */
  readonly daysToPrepare: readonly { readonly day: string; readonly startTime: string }[];
}

/** Les réglages d'un rendez-vous, tels que l'écran les envoie. */
export interface FolieEventRecurringPlan
  extends FolieEventRecurringPeriod, FolieEventRecurringLookInput {
  readonly title: FolieEventTextInput;
  readonly venueId: string;
  readonly slots: readonly FolieEventRecurringSlotInput[];
  readonly ticketTypes: readonly FolieEventTicketTemplateInput[];
  /** Absents, les deux gardent leur valeur ; `null` les efface. */
  readonly minimumAge?: number | null | undefined;
  readonly entryConditions?: FolieEventTextInput | null | undefined;
  /** Absent : la valeur en place. */
  readonly needsSeatingPlan?: boolean | undefined;
  /** Absent : la valeur en place. */
  readonly sellsAfterStart?: boolean | undefined;
  /** Absent : le rendez-vous garde les siens. */
  readonly payment?: FolieEventPaymentSettings | undefined;
}

export interface DeclareFolieEventRecurringEventPayload extends FolieEventRecurringPlan {
  readonly legalEntityId: string;
}

export interface PreviewFolieEventRecurringChangePayload extends FolieEventRecurringPlan {
  readonly version: number;
}

export interface ChangeFolieEventRecurringEventPayload extends PreviewFolieEventRecurringChangePayload {
  /** Toutes les dates de l'aperçu, avec la version qu'il montrait. */
  readonly dates: readonly { readonly id: string; readonly version: number }[];
}

export interface SkipFolieEventDayPayload {
  readonly version: number;
  /** La personne a vu que la date était retouchée, et confirme. */
  readonly evenIfEdited?: boolean | undefined;
}

export interface ChooseFolieEventDayThemePayload extends SkipFolieEventDayPayload {
  /** `null` : le jour reprend le thème de la rotation. */
  readonly themeId: string | null;
}

/** Tout ce que les écrans envoient à `/folie-event/admin` : un corps sans contrat ne passe pas. */
export type FolieEventRequestBody =
  | WriteFolieEventLegalTextPayload
  | PublishFolieEventLegalTextPayload
  | FolieEventTransitionPayload
  | DeclareFolieEventVenuePayload
  | CorrectFolieEventVenuePayload
  | DeclareFolieEventThemePayload
  | CorrectFolieEventThemePayload
  | DuplicateFolieEventThemePayload
  | DraftFolieEventEventPayload
  | CorrectFolieEventEventPayload
  | SetFolieEventSessionsPayload
  | RescheduleFolieEventSessionPayload
  | SetFolieEventTicketTypesPayload
  | SetFolieEventPaymentPayload
  | SetFolieEventPriceStepsPayload
  | DeclareFolieEventPromoCodePayload
  | ReviseFolieEventPromoCodePayload
  | DuplicateFolieEventEventPayload
  | ChooseFolieEventSpacesPayload
  | PublishFolieEventEventsPayload
  | CancelFolieEventEventPayload
  | DeclareFolieEventRecurringEventPayload
  | PreviewFolieEventRecurringChangePayload
  | ChangeFolieEventRecurringEventPayload
  | SkipFolieEventDayPayload
  | ChooseFolieEventDayThemePayload
  | OfferFolieEventTicketsPayload
  | AttributeFolieEventTicketPayload
  | CancelFolieEventTicketPayload
  | RefundFolieEventPurchasePayload
  | ValidateFolieEventRefundWishesPayload
  | CancelPaidFolieEventEventPayload
  | SetFolieEventBuyerRefundPayload
  | SetFolieEventTransferPayload
  | SetFolieEventResalePayload
  | SetFolieEventSibilPayload
  | SetFolieEventPartnerLogosPayload
  | WriteFolieEventMessagePayload
  | OpenFolieEventOfferLinkPayload
  | SetFolieEventOfferQuotaPayload
  | IssueFolieEventDoorAccessPayload
  | SetFolieEventLedgerSettingsPayload
  | OpenFolieEventBusinessLedgerAccountPayload
  | GenerateFolieEventLedgerExportPayload
  /** Les poses d'accès, sans corps. */
  | Readonly<Record<string, never>>;
