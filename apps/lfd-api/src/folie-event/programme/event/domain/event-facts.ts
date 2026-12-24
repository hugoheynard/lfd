import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Des valeurs écrites : elles gardent leur nom. */
export const EVENT_FACTS = {
  drafted: "folie_event_event.drafted",
  detailsChanged: "folie_event_event.details_changed",
  sessionsChanged: "folie_event_event.sessions_changed",
  sessionRescheduled: "folie_event_event.session_rescheduled",
  ticketTypesChanged: "folie_event_event.ticket_types_changed",
  published: "folie_event_event.published",
  withdrawn: "folie_event_event.withdrawn",
  paused: "folie_event_event.paused",
  resumed: "folie_event_event.resumed",
  cancelled: "folie_event_event.cancelled",
  archived: "folie_event_event.archived",
  restored: "folie_event_event.restored",
  offerQuotaChanged: "folie_event_event.offer_quota_changed",
  paymentChanged: "folie_event_event.payment_changed",
  buyerRefundChanged: "folie_event_event.buyer_refund_changed",
  transferChanged: "folie_event_event.transfer_changed",
  spacesChosen: "folie_event_event.spaces_chosen",
  resaleChanged: "folie_event_event.resale_changed",
  soldOutChanged: "folie_event_event.sold_out_changed",
  featuredChanged: "folie_event_event.featured_changed",
  sibilChanged: "folie_event_event.sibil_changed",
  partnerLogosChanged: "folie_event_event.partner_logos_changed",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const EVENT_SUBJECT = "folie_event_event";

/** Des valeurs écrites : elles gardent leur nom. */
export const TICKET_TYPE_FACTS = {
  priceChanged: "folie_event_ticket_type.price_changed",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const TICKET_TYPE_SUBJECT = "folie_event_ticket_type";
