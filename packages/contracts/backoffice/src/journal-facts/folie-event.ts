import { z } from "zod";

import {
  cents,
  changes,
  clockTime,
  count,
  day,
  fact,
  instant,
  localizedText,
  minutes,
  payload,
  subjectLabel,
  type JournalFactFamily,
} from "./fact.js";

/**
 * **Folie Event** — la billetterie événementielle
 * (`documentation/folie-event/plan-e1.md`). Écrits par les handlers de
 * `folie-event/`, par `journal.append`, dans la transaction du geste.
 *
 * Le préfixe `folie_event_` range ces faits sous l'application.
 */

/**
 * Le sujet est la PERSONNE, citée par son nom ; la société par son identifiant
 * et sa raison sociale, figée à l'écriture. `null` : son nom n'est plus connu.
 */
const onAccess = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntityId: z.string().min(1),
      legalEntity: z.string().nullable(),
    }),
  );

/** Un geste sur une fiche de société : un lieu, un thème. Sa société l'accompagne. */
const onRecord = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntityId: z.string().min(1),
      legalEntity: z.string().nullable(),
      ...extra,
    }),
  );

/** Un code promo : l'événement par son repère, et les réglages du code après le geste. */
const onPromoCode = () =>
  onRecord({
    eventId: z.string().min(1),
    number: z.string().min(1),
    percentOff: z.number().int().nullable(),
    amountOffCents: cents().nullable(),
    ticketTypeIds: z.array(z.string().min(1)),
    maxUses: z.number().int().nullable(),
    validFrom: instant().nullable(),
    validUntil: instant().nullable(),
  });

/**
 * Un accès de téléphone de porte : son nom en sujet, la séance et le titre de
 * la soirée en détail. Jamais le code ni le secret.
 */
const onDoorAccess = () =>
  onRecord({
    eventId: z.string().min(1),
    sessionId: z.string().min(1),
    eventTitle: z.string().nullable(),
  });

/** Un geste sur un événement, son numéro compris. */
const onEvent = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  onRecord({ number: z.string().min(1), ...extra });

/** Une liste enregistrée : ce qui entre, ce qui change, ce qui sort, en mots. */
const onLines = () =>
  onEvent({
    added: z.array(z.string()),
    changed: z.array(z.string()),
    archived: z.array(z.string()),
  });

/**
 * Un jour d'un rendez-vous. `number` : sa date, si elle était déjà préparée. `startTime` :
 * l'heure de son créneau, absente des faits d'avant les créneaux.
 */
const onDay = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  onRecord({
    day: day(),
    startTime: clockTime().nullable().optional(),
    number: z.string().nullable(),
    ...extra,
  });

/**
 * Le motif d'un billet offert (`plan-e2.md`, § 5.5). Un geste de l'équipe sur
 * des billets ne nomme jamais qui les tient : ni nom ni e-mail dans la charge.
 * Offrir a pour sujet l'événement ; annuler, le billet, libellé du titre de sa
 * soirée et accompagné de l'identifiant de l'événement.
 */
const offerReason = () => z.enum(["artist", "press", "partner", "commercial", "other"]);

/** Une clé des billets, commune à toutes les sociétés : son usage ; son repère est le début de son numéro. */
const onKey = (extra: Readonly<Record<string, z.ZodType>>) =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      purpose: z.enum(["ticket_qr", "access_link"]),
      ...extra,
    }),
  );

export const FOLIE_EVENT_FACTS = {
  "folie_event_company_access.granted": onAccess(),
  "folie_event_company_access.revoked": onAccess(),
  "folie_event_venue.declared": onRecord(),
  "folie_event_venue.details_changed": onRecord({
    changes: changes({ name: z.string(), address: z.string(), maxAttendance: count() }),
  }),
  "folie_event_venue.archived": onRecord(),
  "folie_event_venue.restored": onRecord(),
  "folie_event_legal_text.written": onRecord({ articles: count() }),
  /** Une version publiée ne change plus. */
  "folie_event_legal_text.published": onRecord({ number: count() }),
  "folie_event_ticketing_key.rotated": onKey({ signsFrom: instant() }),
  /** `replaced` : il ne restait aucune clé utilisable, une neuve signe aussitôt. */
  "folie_event_ticketing_key.withdrawn": onKey({ replaced: z.boolean() }),
  "folie_event_theme.declared": onRecord(),
  "folie_event_theme.details_changed": onRecord({
    changes: changes({
      name: z.string(),
      posterUrl: z.string().nullable(),
      posterColor: z.string().nullable(),
      text: localizedText().nullable(),
    }),
  }),
  "folie_event_theme.archived": onRecord(),
  "folie_event_theme.restored": onRecord(),
  "folie_event_event.drafted": onEvent(),
  "folie_event_event.details_changed": onEvent({
    changes: changes({
      title: localizedText(),
      text: localizedText().nullable(),
      posterUrl: z.string().nullable(),
      posterColor: z.string().nullable(),
      slug: z.string(),
      opensAt: instant().nullable(),
      venue: z.string().nullable(),
      theme: z.string().nullable(),
      minimumAge: count().nullable(),
      entryConditions: localizedText().nullable(),
      needsSeatingPlan: z.boolean(),
      sellsAfterStart: z.boolean(),
    }),
  }),
  "folie_event_event.sessions_changed": onLines(),
  /**
   * Une séance reportée (`plan-e5.md`, § 6.3) : l'ancienne et la nouvelle, en
   * mots, le lieu de la nouvelle par son nom, et les billets réémis.
   */
  "folie_event_event.session_rescheduled": onEvent({
    from: z.string(),
    to: z.string(),
    venue: z.string().nullable(),
    tickets: count(),
  }),
  "folie_event_event.ticket_types_changed": onLines(),
  "folie_event_event.published": onEvent(),
  "folie_event_event.withdrawn": onEvent(),
  "folie_event_event.paused": onEvent(),
  "folie_event_event.resumed": onEvent(),
  "folie_event_event.cancelled": onEvent({ reason: z.string().min(1) }),
  "folie_event_event.archived": onEvent(),
  /** Où il se tient, par nom ; `null` : il suit son événement récurrent. */
  "folie_event_event.spaces_chosen": onEvent({ spaces: z.array(z.string()).nullable() }),
  "folie_event_event.restored": onEvent(),
  "folie_event_event.offer_quota_changed": onEvent({
    offerQuota: count().nullable(),
    offerQuotaPerStaff: count().nullable().optional(),
  }),
  /** Comment l'événement se paie (`plan-e4.md`, § 5.1), avant et après, en mots. */
  "folie_event_event.payment_changed": onEvent({ from: z.string(), to: z.string() }),
  /**
   * Jusqu'à combien d'heures avant sa séance l'acheteur peut demander un
   * remboursement (`plan-e5.md`, § 12.2 q3) ; `null` : il ne le peut pas.
   */
  "folie_event_event.buyer_refund_changed": onEvent({
    buyerRefundHoursBefore: count().nullable(),
  }),
  /** Quels billets se cèdent à quelqu'un d'autre (`plan-e6.md`, § 5), après le geste. */
  "folie_event_event.transfer_changed": onEvent({
    transferAllowed: z.boolean(),
    transferInvitations: z.boolean(),
  }),
  /** Comment les billets payés se revendent (`plan-e6.md`, § 6.1), après le geste. */
  "folie_event_event.resale_changed": onEvent({
    resalePrice: z.enum(["current", "paid", "seller"]).nullable(),
    resaleOpens: z.enum(["sold_out", "always"]),
    resaleClosesMinutesBefore: count(),
    resaleFeeCents: cents(),
  }),
  /**
   * L'événement relève, ou non, de SIBIL — la déclaration de billetterie au
   * ministère de la Culture (`plan-e5.md`, § 12.2 q14).
   */
  "folie_event_event.featured_changed": onEvent({ featured: z.boolean() }),
  "folie_event_event.sold_out_changed": onEvent({ soldOut: z.boolean() }),
  "folie_event_event.sibil_changed": onEvent({
    reportsToSibil: z.boolean(),
  }),
  /** Les partenaires affichés, avant et après, en mots. */
  /** Un message parti aux inscrits d'une séance : son objet, jamais à qui. */
  /** Un lien d'invitation : ce qu'il donne, jamais le lien lui-même. */
  "folie_event_event.offer_link_opened": onRecord({
    linkId: z.string().min(1),
    reason: offerReason(),
    maxClaims: count(),
    expiresOn: day(),
  }),
  "folie_event_event.offer_link_closed": onRecord({ linkId: z.string().min(1), claimed: count() }),
  "folie_event_event.message_sent": onRecord({
    messageId: z.string().min(1),
    subject: z.string().min(1),
    addresses: count(),
  }),
  "folie_event_event.partner_logos_changed": onEvent({
    from: z.array(z.string()),
    to: z.array(z.string()),
  }),
  /**
   * L'échelle de prix d'un tarif (`plan-e4.md`, § 5.5) : ses marches avant et
   * après, en mots. Le sujet est le tarif ; qui et quand sont ceux du fait.
   */
  "folie_event_ticket_type.price_changed": onRecord({
    eventId: z.string().min(1),
    number: z.string().min(1),
    from: z.array(z.string()),
    to: z.array(z.string()),
  }),
  "folie_event_recurring_event.declared": onRecord(),
  "folie_event_recurring_event.changed": onRecord({
    changes: changes({
      title: localizedText(),
      venue: z.string().nullable(),
      startsOn: day(),
      endsOn: day(),
      /** En mots : « du 2026-12-19 au 2027-01-03 ». */
      periods: z.string().nullable(),
      exceptions: z.string().nullable(),
      everyWeeks: count(),
      /** En mots : le nom, les jours, l'heure et la jauge de chacun. */
      slots: z.string().nullable(),
      /** Les textes propres aux créneaux. */
      slotTexts: z.string().nullable(),
      posterUrl: z.string().nullable(),
      text: localizedText().nullable(),
      /** Les quatre suivants : des faits d'avant les créneaux. */
      startTime: clockTime(),
      durationMinutes: minutes(),
      doorsMinutesBefore: minutes(),
      capacity: count(),
      opensMinutesBefore: minutes().nullable(),
      minimumAge: count().nullable(),
      entryConditions: localizedText().nullable(),
      needsSeatingPlan: z.boolean(),
      sellsAfterStart: z.boolean(),
      themes: z.string().nullable(),
      ticketTypes: z.string().nullable(),
      payment: z.string(),
    }),
    updatedDates: count(),
    setAsideDates: count(),
  }),
  "folie_event_recurring_event.prepared": onRecord({
    count: count(),
    firstDay: day(),
    lastDay: day(),
  }),
  "folie_event_recurring_event.spaces_chosen": onRecord({
    spaces: z.array(z.string()).nullable(),
  }),
  "folie_event_recurring_event.day_skipped": onDay(),
  "folie_event_recurring_event.day_resumed": onDay(),
  "folie_event_recurring_event.day_added": onRecord({
    day: day(),
    startTime: clockTime().nullable().optional(),
  }),
  "folie_event_recurring_event.day_theme_chosen": onDay({ theme: z.string().nullable() }),
  "folie_event_ticket.offered": onRecord({
    count: count(),
    reason: offerReason(),
    valueCents: cents(),
  }),
  /**
   * L'équipe a renvoyé l'e-mail des billets d'une inscription ou d'une
   * commande (`plan-e2.md`, § 8.2) : le sujet est l'événement ; le détenteur
   * par son genre et son identifiant, jamais son adresse.
   */
  "folie_event_ticket.resent": onRecord({
    holderType: z.enum(["registration", "purchase"]),
    holderId: z.string().min(1),
    count: count(),
  }),
  /** L'équipe, l'acheteur ou le convive a dit qui vient, ou l'a retiré (`attributed: false`) ; jamais le nom. */
  "folie_event_ticket.attributed": onRecord({
    eventId: z.string().min(1),
    code: z.string().min(1),
    attributed: z.boolean(),
  }),
  /** L'acheteur a refait le lien d'un convive : le précédent ne s'ouvre plus ; jamais le lien. */
  "folie_event_ticket.guest_link_renewed": onRecord({ eventId: z.string().min(1) }),
  "folie_event_ticket.cancelled": onRecord({
    eventId: z.string().min(1),
    code: z.string().min(1),
    reason: z.string().min(1),
    seatReturned: z.boolean(),
  }),
  /**
   * Une commande payée sans billets (`plan-e4.md`, § 5.3) : l'argent est
   * encaissé, à rembourser à la main. Écrit par l'encaissement, sans auteur ;
   * le sujet est la commande, citée par le repère de son événement.
   */
  "folie_event_purchase.unfulfilled": onRecord({
    eventId: z.string().min(1),
    totalCents: cents(),
    reason: z.enum(["no_seat", "event_cancelled", "session_removed", "resale_gone"]),
  }),
  /** L'équipe a remboursé la commande dans le tableau de bord du prestataire (§ 13, point 5). */
  "folie_event_purchase.refunded_by_hand": onRecord({
    eventId: z.string().min(1),
    totalCents: cents(),
  }),
  /**
   * L'équipe a remboursé (`plan-e5.md`, § 6.2) : des billets d'une commande,
   * ou une commande payée sans place ; `buyer_request` quand elle valide les
   * demandes de l'acheteur (§ 12.5), `rescheduled_refund` celles faites après
   * un report (§ 6.3) ; `event_cancelled` quand l'exécuteur
   * d'une soirée annulée rembourse une commande (§ 6.4). La décision écrite, sa portée et le
   * montant demandé à `payment` — `null` quand `payment` rend tout le reste.
   */
  "folie_event_purchase.refunded": onRecord({
    eventId: z.string().min(1),
    decisionId: z.string().min(1),
    reason: z.enum([
      "team_gesture",
      "paid_unfulfilled",
      "buyer_request",
      "resold",
      "event_cancelled",
      "rescheduled_refund",
    ]),
    scope: z.enum(["tickets", "whole_purchase"]),
    tickets: count(),
    amountCents: cents().nullable(),
  }),
  /**
   * L'équipe relance une commande que l'exécuteur d'une soirée annulée avait
   * mise de côté après trop d'échecs (`plan-e5.md`, § 12.6) : l'annulation, et
   * le nombre d'échecs remis à zéro.
   */
  "folie_event_purchase.cancellation_refund_retried": onRecord({
    eventId: z.string().min(1),
    eventCancellationId: z.string().min(1),
    failures: count(),
  }),
  /**
   * Un code promo d'un événement (`plan-e4.md`, § 5.6), cité par ses lettres :
   * sa remise (pourcentage OU centimes), ses tarifs visés, son maximum et sa
   * fenêtre, tels qu'ils sont après le geste.
   */
  "folie_event_promo_code.declared": onPromoCode(),
  "folie_event_promo_code.revised": onPromoCode(),
  "folie_event_promo_code.archived": onRecord({
    eventId: z.string().min(1),
    number: z.string().min(1),
  }),
  "folie_event_door_access.issued": onDoorAccess(),
  "folie_event_door_access.revoked": onDoorAccess(),
} as const satisfies JournalFactFamily;
