import { SPECIMEN_MARK, SPECIMEN_URL, type MailSpecimens } from "./mail-specimen.types.js";

/** Le début de l'exemple : une date fixe, jamais comparée à l'horloge — elle s'écrit, c'est tout. */
const STARTS_AT = "2027-03-13T20:00:00.000Z";

const OCCASION = {
  eventTitle: `${SPECIMEN_MARK} — Nuit blanche`,
  startsAt: STARTS_AT,
  venueName: "La Folie Douce",
} as const;

const TICKETS_URL = `${SPECIMEN_URL}/billets#${SPECIMEN_MARK}`;

const TICKET = { code: "EXEMPLE1", ticketTypeName: "Entrée", qr: `${SPECIMEN_MARK}.qr` } as const;

/**
 * **Les exemples des e-mails de Folie Event** (`plan-e2.md`, § 6) : une
 * soirée, deux billets, le lien « mes billets » vers un domaine qui ne
 * répond jamais.
 */
export const FOLIE_EVENT_SPECIMENS: Pick<
  MailSpecimens,
  | "folie-event.tickets"
  | "folie-event.already-registered"
  | "folie-event.ticket-links"
  | "folie-event.reminder"
  | "folie-event.ticket-cancelled"
  | "folie-event.event-cancelled"
  | "folie-event.session-rescheduled"
  | "folie-event.offered"
  | "folie-event.transfer-offered"
  | "folie-event.transfer-accepted"
  | "folie-event.ticket-resold"
  | "folie-event.team-message"
> = {
  "folie-event.tickets": {
    family: "order",
    data: (locale) => ({
      ...OCCASION,
      organizer: "EXEMPLE SAS",
      tickets: [TICKET, { code: "EXEMPLE2", ticketTypeName: "Entrée", qr: `${SPECIMEN_MARK}.qr2` }],
      ticketsUrl: TICKETS_URL,
      paid: false,
      termsUrl: "https://exemple.invalid/textes/EXEMPLE",
      locale,
    }),
  },
  "folie-event.already-registered": {
    family: "order",
    data: (locale) => ({ ...OCCASION, ticketsUrl: TICKETS_URL, locale }),
  },
  "folie-event.ticket-links": {
    family: "order",
    data: (locale) => ({
      links: [{ eventTitle: OCCASION.eventTitle, startsAt: STARTS_AT, ticketsUrl: TICKETS_URL }],
      locale,
    }),
  },
  "folie-event.reminder": {
    family: "order",
    data: (locale) => ({ ...OCCASION, ticketsUrl: TICKETS_URL, locale }),
  },
  "folie-event.ticket-cancelled": {
    family: "order",
    data: (locale) => ({ ...OCCASION, code: TICKET.code, by: "holder", paid: false, locale }),
  },
  "folie-event.event-cancelled": {
    family: "order",
    data: (locale) => ({ ...OCCASION, paid: false, locale }),
  },
  "folie-event.session-rescheduled": {
    family: "order",
    data: (locale) => ({
      ...OCCASION,
      previousStartsAt: "2027-03-06T20:00:00.000Z",
      organizer: "EXEMPLE SAS",
      tickets: [TICKET],
      ticketsUrl: TICKETS_URL,
      refundUntil: null,
      locale,
    }),
  },
  "folie-event.offered": {
    family: "order",
    data: (locale) => ({
      ...OCCASION,
      organizer: "EXEMPLE SAS",
      ticket: TICKET,
      ticketsUrl: TICKETS_URL,
      locale,
    }),
  },
  "folie-event.transfer-offered": {
    family: "order",
    data: (locale) => ({
      ...OCCASION,
      giverName: `${SPECIMEN_MARK} — Jeanne Martin`,
      organizer: "EXEMPLE SAS",
      ticketTypeName: TICKET.ticketTypeName,
      acceptUrl: `${SPECIMEN_URL}/billet-donne#${SPECIMEN_MARK}`,
      paid: false,
      locale,
    }),
  },
  "folie-event.transfer-accepted": {
    family: "order",
    data: (locale) => ({
      ...OCCASION,
      recipientName: `${SPECIMEN_MARK} — Paul Durand`,
      code: TICKET.code,
      locale,
    }),
  },
  "folie-event.ticket-resold": {
    family: "order",
    data: (locale) => ({ ...OCCASION, code: TICKET.code, refundCents: 1800, locale }),
  },
  "folie-event.team-message": {
    family: "order",
    data: (locale) => ({
      ...OCCASION,
      title: "EXEMPLE — Les portes ouvrent à 20 h",
      message: "EXEMPLE — Les portes ouvrent une heure plus tôt que prévu.",
      ticketsUrl: "https://exemple.invalid/billets#EXEMPLE",
      locale,
    }),
  },
};
