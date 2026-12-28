import type { FolieEventMailsCopy } from "../model/folie-event-mails.model.js";

/** La famille « Folie Event », en anglais. */
export const FOLIE_EVENT_MAILS_EN: FolieEventMailsCopy = {
  "folie-event.tickets": {
    kicker: "Your tickets",
    subject: "{event}: your tickets",
    title: "Your tickets are ready.",
    intro:
      "Hello,\n\nHere are your tickets: one QR code per seat, to show at the door on your phone or printed.",
    introPaid:
      "Hello,\n\nThank you for your purchase. Here are your tickets: one QR code per seat, to show at the door on your phone or printed.",
    acceptedTerms: "The terms you accepted: {link}",
    whenLabel: "When",
    whereLabel: "Where",
    organizerLabel: "Organiser",
    qrAlt: "Ticket {code}",
    qrCaption: "{tariff}\n{code}",
    cta: "See my tickets",
    footer: "This link opens your tickets: only share it with the people coming with you.",
  },
  "folie-event.already-registered": {
    kicker: "Your tickets",
    subject: "{event}: you already have your tickets",
    title: "You already have your tickets.",
    intro:
      "Hello,\n\nThis address already holds the number of tickets allowed for this evening. Your tickets are still valid: find them through the link below.",
    whenLabel: "When",
    whereLabel: "Where",
    cta: "See my tickets",
    footer: "You did not ask for anything? You can ignore this e-mail.",
  },
  "folie-event.ticket-links": {
    kicker: "Your tickets",
    subject: "The links to your tickets",
    title: "Find your tickets.",
    intro: "Hello,\n\nHere are the links to your tickets for the upcoming evenings:",
    line: "{event} — {starts}\n{link}",
    footer: "You did not ask for anything? You can ignore this e-mail.",
  },
  "folie-event.reminder": {
    kicker: "It's tomorrow",
    subject: "{event}: it's tomorrow",
    title: "See you tomorrow.",
    intro: "Hello,\n\nA quick reminder: your evening is coming up. Keep your tickets at hand.",
    whenLabel: "When",
    whereLabel: "Where",
    cta: "See my tickets",
    footer:
      "Not coming any more? Return your ticket from the link: the seat will go to someone else.",
  },
  "folie-event.ticket-cancelled": {
    kicker: "Ticket cancelled",
    subject: "{event}: a ticket cancelled",
    title: "A ticket is cancelled.",
    introByHolder: "Hello,\n\nYou returned this ticket: its seat is back on sale.",
    introByTeam: "Hello,\n\nThe evening's team cancelled this ticket: it no longer lets anyone in.",
    refund:
      "This ticket was paid for: we will get back to you about its refund. There is nothing for you to do.",
    whenLabel: "When",
    whereLabel: "Where",
    codeLabel: "Ticket",
    footer: "A question? Simply reply to this e-mail.",
  },
  "folie-event.event-cancelled": {
    kicker: "Evening cancelled",
    subject: "{event}: the evening is cancelled",
    title: "The evening is cancelled.",
    intro: "Hello,\n\nWe are sorry: this evening will not take place. Your tickets are cancelled.",
    refund: "Your tickets were paid for: their refund will follow. There is nothing for you to do.",
    whenLabel: "Planned for",
    whereLabel: "Where",
    footer: "A question? Simply reply to this e-mail.",
  },
  "folie-event.session-rescheduled": {
    kicker: "New date",
    subject: "{event}: the session has been rescheduled",
    title: "The session has been rescheduled.",
    intro:
      "Hello,\n\nThe session planned for {formerly} has been rescheduled. Your seats follow: here are your new tickets. The old ones no longer let you in.",
    introGiven:
      "Hello,\n\nThe session planned for {formerly} has been rescheduled. You gave your ticket away: the person who has it received their new ticket, and there is nothing you need to do.",
    refund:
      "The new date doesn't suit you? Ask for a refund of your tickets from the link below, until {until} included.",
    whenLabel: "New date",
    whereLabel: "Where",
    organizerLabel: "Organiser",
    qrAlt: "Ticket {code}",
    qrCaption: "{tariff}\n{code}",
    cta: "See my tickets",
    footer: "A question? Simply reply to this email.",
  },
  "folie-event.offered": {
    kicker: "Invitation",
    subject: "{event}: your invitation",
    title: "You are invited.",
    intro:
      "Hello,\n\nThe evening's team offers you this ticket. Show its QR code at the door, on your phone or printed.",
    whenLabel: "When",
    whereLabel: "Where",
    organizerLabel: "Organiser",
    qrAlt: "Ticket {code}",
    qrCaption: "{tariff}\n{code}",
    cta: "See my ticket",
    footer: "This link opens your ticket: do not share it.",
  },
  "folie-event.transfer-offered": {
    kicker: "A ticket for you",
    subject: "{giver} is giving you a ticket for {event}",
    title: "You are being given a ticket.",
    intro:
      "Hello,\n\n{giver} is giving you a ticket. Accept it to receive your QR code. Until you accept it, the ticket still belongs to {giver}.",
    refund: "If the evening is cancelled, the refund will go to {giver}, who paid for this ticket.",
    whenLabel: "When",
    whereLabel: "Where",
    tariffLabel: "Ticket type",
    organizerLabel: "Organiser",
    cta: "Get my ticket",
    footer: "Weren't expecting anything? Ignore this e-mail.",
  },
  "folie-event.transfer-accepted": {
    kicker: "Ticket given",
    subject: "{recipient} accepted your ticket",
    title: "Your ticket has been accepted.",
    intro:
      "Hello,\n\nYour ticket {code} no longer lets anyone in: {recipient} has received their own.",
    whenLabel: "When",
    whereLabel: "Where",
    footer: "A question? Simply reply to this e-mail.",
  },
  "folie-event.ticket-resold": {
    kicker: "Ticket sold",
    subject: "Your ticket has been sold — {event}",
    title: "Your ticket has been sold.",
    intro: "Hello,\n\nSomeone else has bought your ticket {code}: it no longer lets anyone in.",
    refund:
      "We are refunding {amount} to the card that paid for it. Depending on your bank, the amount appears within a few days.",
    others: "If you have other tickets, they remain valid.",
    whenLabel: "When",
    whereLabel: "Where",
    footer: "A question? Simply reply to this e-mail.",
  },
  "folie-event.team-message": {
    kicker: "A message from the organiser",
    subject: "{title} — {event}",
    title: "{title}",
    message: "{message}",
    cta: "See my tickets",
    whenLabel: "When",
    whereLabel: "Where",
    footer:
      "You are receiving this e-mail because you have a ticket for this evening. A question? Simply reply to this e-mail.",
  },
};
