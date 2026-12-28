import { KICKER, SUBJECT, texts, variants, type MailLayouts } from "./mail-layout.types.js";

const TICKETS_CTA =
  "la page « mes billets » du site de Folie Events, le jeton dans l'adresse ; absent quand l'adresse du site n'est pas configurée";

const ACCEPT_CTA =
  "la page du site de Folie Events où le billet s'accepte, le secret de l'offre dans l'adresse ; absent quand l'adresse du site n'est pas configurée";

const OCCASION = texts("whenLabel", "whereLabel");

/**
 * **Les e-mails de Folie Event** (`documentation/folie-event/plan-e2.md`, § 6) :
 * le public d'un événement, dans l'espace `folie_event`. Le titre de la
 * soirée et le nom des tarifs sont des données, copiées du billet.
 */
export const FOLIE_EVENT_MAIL_LAYOUTS: Readonly<
  Pick<
    MailLayouts,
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
  >
> = {
  "folie-event.tickets": {
    ctaDestination: TICKETS_CTA,
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      {
        id: "body",
        texts: [
          ...texts("intro"),
          ...variants({ introPaid: "Un achat payé", acceptedTerms: "Des conditions acceptées" }),
        ],
      },
      { id: "summary", texts: [...OCCASION, ...texts("organizerLabel")] },
      { id: "image", label: "Un QR par billet", texts: texts("qrAlt", "qrCaption") },
      { id: "cta", texts: texts("cta") },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.already-registered": {
    ctaDestination: TICKETS_CTA,
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      { id: "body", texts: texts("intro") },
      { id: "summary", texts: OCCASION },
      { id: "cta", texts: texts("cta") },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.ticket-links": {
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      { id: "body", texts: texts("intro", "line") },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.reminder": {
    ctaDestination: TICKETS_CTA,
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      { id: "body", texts: texts("intro") },
      { id: "summary", texts: OCCASION },
      { id: "cta", texts: texts("cta") },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.ticket-cancelled": {
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      {
        id: "body",
        texts: variants({
          introByHolder: "Rendu par son porteur",
          introByTeam: "Annulé par l'équipe",
          refund: "Un billet payé",
        }),
      },
      { id: "summary", texts: [...OCCASION, ...texts("codeLabel")] },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.event-cancelled": {
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      { id: "body", texts: [...texts("intro"), ...variants({ refund: "Des billets payés" })] },
      { id: "summary", texts: OCCASION },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.session-rescheduled": {
    ctaDestination: TICKETS_CTA,
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      {
        id: "body",
        texts: [
          ...texts("intro"),
          ...variants({
            introGiven: "Des billets donnés à quelqu'un",
            refund: "Des billets payés",
          }),
        ],
      },
      { id: "summary", texts: [...OCCASION, ...texts("organizerLabel")] },
      { id: "image", label: "Un QR par billet réémis", texts: texts("qrAlt", "qrCaption") },
      { id: "cta", texts: texts("cta") },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.offered": {
    ctaDestination: TICKETS_CTA,
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      { id: "body", texts: texts("intro") },
      { id: "summary", texts: [...OCCASION, ...texts("organizerLabel")] },
      { id: "image", label: "Le QR du billet", texts: texts("qrAlt", "qrCaption") },
      { id: "cta", texts: texts("cta") },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.transfer-offered": {
    ctaDestination: ACCEPT_CTA,
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      { id: "body", texts: [...texts("intro"), ...variants({ refund: "Un billet payé" })] },
      { id: "summary", texts: [...OCCASION, ...texts("tariffLabel", "organizerLabel")] },
      { id: "cta", texts: texts("cta") },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.transfer-accepted": {
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      { id: "body", texts: texts("intro") },
      { id: "summary", texts: OCCASION },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.ticket-resold": {
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      { id: "body", texts: texts("intro", "refund", "others") },
      { id: "summary", texts: OCCASION },
      { id: "footer", texts: texts("footer") },
    ],
  },
  "folie-event.team-message": {
    ctaDestination: TICKETS_CTA,
    subject: SUBJECT,
    header: KICKER,
    sections: [
      { id: "title", texts: texts("title") },
      { id: "body", texts: texts("message") },
      { id: "summary", texts: OCCASION },
      { id: "cta", texts: texts("cta") },
      { id: "footer", texts: texts("footer") },
    ],
  },
};
