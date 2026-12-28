import { specimenCase, specimenOnly, variantCase, YES_NO, yesNo } from "./case-builders.js";
import type { MailCaseTables } from "./mail-specimen-case.types.js";

const BY = ["holder", "team"] as const;

/** Les cas des e-mails de Folie Event : un achat payé, qui annule un billet. */
export const FOLIE_EVENT_CASE_TABLES: Pick<
  MailCaseTables,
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
    cases: [
      specimenCase("folie-event.tickets", "Une inscription gratuite"),
      variantCase("folie-event.tickets", "paid", "Un achat payé", (data) => ({
        ...data,
        paid: true,
      })),
      variantCase("folie-event.tickets", "without-terms", "Aucune condition acceptée", (data) => ({
        ...data,
        termsUrl: "",
      })),
    ],
    axes: [
      { id: "paid", values: YES_NO, of: (data) => yesNo(data.paid) },
      { id: "terms", values: YES_NO, of: (data) => yesNo((data.termsUrl ?? "") !== "") },
    ],
  },
  "folie-event.already-registered": specimenOnly("folie-event.already-registered"),
  "folie-event.ticket-links": specimenOnly("folie-event.ticket-links"),
  "folie-event.reminder": specimenOnly("folie-event.reminder"),
  "folie-event.ticket-cancelled": {
    cases: [
      specimenCase("folie-event.ticket-cancelled", "Rendu par son porteur"),
      variantCase("folie-event.ticket-cancelled", "team", "Annulé par l'équipe", (data) => ({
        ...data,
        by: "team",
      })),
      variantCase(
        "folie-event.ticket-cancelled",
        "teamPaid",
        "Un billet payé annulé par l'équipe",
        (data) => ({ ...data, by: "team", paid: true }),
      ),
    ],
    axes: [
      { id: "by", values: BY, of: (data) => data.by },
      { id: "paid", values: YES_NO, of: (data) => yesNo(data.paid) },
    ],
  },
  "folie-event.event-cancelled": {
    cases: [
      specimenCase("folie-event.event-cancelled", "Des billets gratuits"),
      variantCase("folie-event.event-cancelled", "paid", "Des billets payés", (data) => ({
        ...data,
        paid: true,
      })),
    ],
    axes: [{ id: "paid", values: YES_NO, of: (data) => yesNo(data.paid) }],
  },
  "folie-event.session-rescheduled": {
    cases: [
      specimenCase("folie-event.session-rescheduled", "Des billets gratuits ou offerts"),
      variantCase("folie-event.session-rescheduled", "paid", "Des billets payés", (data) => ({
        ...data,
        refundUntil: "2027-03-12",
      })),
      variantCase("folie-event.session-rescheduled", "given", "Payés, puis donnés", (data) => ({
        ...data,
        tickets: [],
        refundUntil: "2027-03-12",
      })),
    ],
    axes: [{ id: "paid", values: YES_NO, of: (data) => yesNo(data.refundUntil !== null) }],
  },
  "folie-event.offered": specimenOnly("folie-event.offered"),
  "folie-event.transfer-offered": {
    cases: [
      specimenCase("folie-event.transfer-offered", "Un billet gratuit"),
      variantCase("folie-event.transfer-offered", "paid", "Un billet payé", (data) => ({
        ...data,
        paid: true,
      })),
    ],
    axes: [{ id: "paid", values: YES_NO, of: (data) => yesNo(data.paid) }],
  },
  "folie-event.transfer-accepted": specimenOnly("folie-event.transfer-accepted"),
  "folie-event.ticket-resold": specimenOnly("folie-event.ticket-resold"),
  "folie-event.team-message": specimenOnly("folie-event.team-message"),
};
