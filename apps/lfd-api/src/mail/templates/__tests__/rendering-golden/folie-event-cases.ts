import type { MailCases } from "./mail-cases.type.js";

const OCCASION = {
  eventTitle: "Nuit blanche",
  startsAt: "2027-03-13T20:00:00.000Z",
  venueName: "La Folie Douce",
} as const;

const URL = "https://fe.test/billets#jeton";

const TICKET = { code: "ABCD2345", ticketTypeName: "Entrée", qr: "billet.signature" } as const;

/** Les cas des e-mails de Folie Event (`plan-e2.md`, § 6). */
export const FOLIE_EVENT_CASES: Pick<
  MailCases,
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
    registration: {
      ...OCCASION,
      organizer: "Folie SAS",
      tickets: [TICKET, { code: "EFGH6789", ticketTypeName: "Entrée", qr: "billet.deux" }],
      ticketsUrl: URL,
      paid: false,
      termsUrl: "https://exemple.invalid/textes/EXEMPLE",
      locale: "fr",
    },
    paidWithoutLink: {
      ...OCCASION,
      venueName: null,
      organizer: "Folie SAS",
      tickets: [TICKET],
      ticketsUrl: "",
      paid: true,
      locale: "en",
    },
  },
  "folie-event.already-registered": {
    only: { ...OCCASION, ticketsUrl: URL, locale: "fr" },
  },
  "folie-event.ticket-links": {
    two: {
      links: [
        { eventTitle: "Nuit blanche", startsAt: OCCASION.startsAt, ticketsUrl: URL },
        { eventTitle: "Bal masqué", startsAt: "2027-04-10T19:30:00.000Z", ticketsUrl: URL },
      ],
      locale: "fr",
    },
  },
  "folie-event.reminder": { only: { ...OCCASION, ticketsUrl: URL, locale: "fr" } },
  "folie-event.ticket-cancelled": {
    byHolder: { ...OCCASION, code: TICKET.code, by: "holder", paid: false, locale: "fr" },
    byTeamPaid: { ...OCCASION, code: TICKET.code, by: "team", paid: true, locale: "fr" },
  },
  "folie-event.event-cancelled": {
    free: { ...OCCASION, paid: false, locale: "fr" },
    paid: { ...OCCASION, paid: true, locale: "fr" },
  },
  "folie-event.session-rescheduled": {
    free: {
      ...OCCASION,
      previousStartsAt: "2027-03-06T20:00:00.000Z",
      organizer: "Folie SAS",
      tickets: [TICKET],
      ticketsUrl: URL,
      refundUntil: null,
      locale: "fr",
    },
    paid: {
      ...OCCASION,
      previousStartsAt: "2027-03-06T20:00:00.000Z",
      organizer: "Folie SAS",
      tickets: [TICKET],
      ticketsUrl: URL,
      refundUntil: "2027-03-12",
      locale: "fr",
    },
    given: {
      ...OCCASION,
      previousStartsAt: "2027-03-06T20:00:00.000Z",
      organizer: "Folie SAS",
      tickets: [],
      ticketsUrl: URL,
      refundUntil: "2027-03-12",
      locale: "fr",
    },
  },
  "folie-event.offered": {
    only: { ...OCCASION, organizer: "Folie SAS", ticket: TICKET, ticketsUrl: URL, locale: "fr" },
  },
  "folie-event.transfer-offered": {
    free: {
      ...OCCASION,
      giverName: "Jeanne Martin",
      organizer: "Folie SAS",
      ticketTypeName: TICKET.ticketTypeName,
      acceptUrl: "https://fe.test/billet-donne#secret",
      paid: false,
      locale: "fr",
    },
    paidWithoutLink: {
      ...OCCASION,
      venueName: null,
      giverName: "Jeanne Martin",
      organizer: "Folie SAS",
      ticketTypeName: TICKET.ticketTypeName,
      acceptUrl: "",
      paid: true,
      locale: "en",
    },
    paid: {
      ...OCCASION,
      giverName: "Jeanne Martin",
      organizer: "Folie SAS",
      ticketTypeName: TICKET.ticketTypeName,
      acceptUrl: "https://fe.test/billet-donne#secret",
      paid: true,
      locale: "fr",
    },
  },
  "folie-event.transfer-accepted": {
    only: { ...OCCASION, recipientName: "Paul Durand", code: TICKET.code, locale: "fr" },
  },
  "folie-event.ticket-resold": {
    only: { ...OCCASION, code: TICKET.code, refundCents: 1800, locale: "fr" },
    withoutVenue: {
      ...OCCASION,
      venueName: null,
      code: TICKET.code,
      refundCents: 1850,
      locale: "en",
    },
  },
  "folie-event.team-message": {
    only: {
      ...OCCASION,
      title: "Les portes ouvrent à 20 h",
      message: "Bonjour,\n\nLes portes ouvrent une heure plus tôt.\nÀ samedi !",
      ticketsUrl: "https://exemple.invalid/billets#EXEMPLE",
      locale: "fr",
    },
    textIsText: {
      ...OCCASION,
      venueName: null,
      title: "Doors <b>open</b> at 8 pm",
      message: "<script>alert(1)</script> {event} & more",
      ticketsUrl: "",
      locale: "en",
    },
  },
};
