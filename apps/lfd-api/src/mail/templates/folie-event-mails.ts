import type { ContentLocale } from "@lfd/contracts";
import {
  sanitiseSubject,
  type LayoutImage,
  type LayoutInput,
  type LayoutRow,
  type MailAttachment,
  type RenderedMail,
} from "@lfd/mailer";

import { fill, mailCopyOf } from "./copy/mail-copy.js";
import type {
  FolieEventAlreadyRegisteredMailData,
  FolieEventEventCancelledMailData,
  FolieEventMailTicket,
  FolieEventOccasion,
  FolieEventOfferedMailData,
  FolieEventReminderMailData,
  FolieEventSessionRescheduledMailData,
  FolieEventTicketCancelledMailData,
  FolieEventTicketLinksMailData,
  FolieEventTicketsMailData,
} from "./folie-event-mail-data.js";
import type { MailBody } from "./mail-logo.js";
import { qrPng } from "./qr-image.js";

/** La coquille de Folie Event, prêtée par le registre : l'enseigne y est posée. */
export type FolieEventShell = (input: Omit<LayoutInput, "brand" | "supportEmail">) => MailBody;

/** Le côté du QR d'un billet, en pixels : celui du QR de retrait. */
const QR_SIZE_PX = 180;

/** Une soirée a lieu à Paris : l'heure s'écrit à l'heure de Paris, jamais en UTC. */
const PARIS = "Europe/Paris";

/** « samedi 13 mars à 21:00 », dans la langue du destinataire. */
export function folieEventWhen(startsAt: string, locale: ContentLocale): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: PARIS,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(startsAt));
}

/** Les lignes « quand » et « où » d'une soirée ; « où » manque sans lieu. */
export function occasionRows(
  occasion: FolieEventOccasion,
  labels: { readonly whenLabel: string; readonly whereLabel: string },
  locale: ContentLocale,
): readonly LayoutRow[] {
  return [
    { label: labels.whenLabel, value: folieEventWhen(occasion.startsAt, locale) },
    ...(occasion.venueName === null
      ? []
      : [{ label: labels.whereLabel, value: occasion.venueName }]),
  ];
}

/** Le bouton de l'e-mail ; une adresse vide n'en pose pas. */
export function ctaOf(url: string, label: string): Pick<LayoutInput, "cta"> {
  return url === "" ? {} : { cta: { label, url } };
}

/** L'identifiant d'une image en ligne : le code du billet, unique dans l'e-mail. */
function contentIdOf(ticket: FolieEventMailTicket): string {
  return `billet-${ticket.code}`;
}

/** Un QR par billet, et sa pièce jointe en ligne. */
function ticketImages(
  tickets: readonly FolieEventMailTicket[],
  copy: { readonly qrAlt: string; readonly qrCaption: string },
): { readonly images: readonly LayoutImage[]; readonly attachments: readonly MailAttachment[] } {
  return {
    images: tickets.map((ticket) => ({
      contentId: contentIdOf(ticket),
      alt: fill(copy.qrAlt, { code: ticket.code }),
      sizePx: QR_SIZE_PX,
      caption: fill(copy.qrCaption, { tariff: ticket.ticketTypeName, code: ticket.code }),
    })),
    attachments: tickets.map((ticket) => ({
      filename: `billet-${ticket.code}.png`,
      contentBase64: qrPng(ticket.qr).toString("base64"),
      contentId: contentIdOf(ticket),
      contentType: "image/png",
    })),
  };
}

/** **Vos billets** : un QR par billet, la soirée, et le lien « mes billets ». */
export function renderFolieEventTicketsMail(
  data: FolieEventTicketsMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.tickets"];
  const { images, attachments } = ticketImages(data.tickets, copy);
  const terms = data.termsUrl ?? "";
  return {
    subject: sanitiseSubject(fill(copy.subject, { event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: [
        data.paid ? copy.introPaid : copy.intro,
        data.eventTitle,
        ...(terms === "" ? [] : [fill(copy.acceptedTerms, { link: terms })]),
      ].join("\n\n"),
      rows: [
        ...occasionRows(data, copy, data.locale),
        { label: copy.organizerLabel, value: data.organizer },
      ],
      images,
      ...ctaOf(data.ticketsUrl, copy.cta),
      footer: copy.footer,
    }),
    ...(attachments.length === 0 ? {} : { attachments }),
  };
}

/** **Vous avez déjà vos billets** : rien n'est pris, le lien des billets tenus. */
export function renderFolieEventAlreadyRegisteredMail(
  data: FolieEventAlreadyRegisteredMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.already-registered"];
  return {
    subject: sanitiseSubject(fill(copy.subject, { event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: `${copy.intro}\n\n${data.eventTitle}`,
      rows: occasionRows(data, copy, data.locale),
      ...ctaOf(data.ticketsUrl, copy.cta),
      footer: copy.footer,
    }),
  };
}

/** **Retrouver mes billets** : une ligne par soirée à venir, avec son lien. */
export function renderFolieEventTicketLinksMail(
  data: FolieEventTicketLinksMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.ticket-links"];
  const lines = data.links.map((link) =>
    fill(copy.line, {
      event: link.eventTitle,
      starts: folieEventWhen(link.startsAt, data.locale),
      link: link.ticketsUrl,
    }),
  );
  return {
    subject: sanitiseSubject(copy.subject),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: [copy.intro, ...lines].join("\n\n"),
      footer: copy.footer,
    }),
  };
}

/** **C'est demain** : la soirée, et le lien de ses billets. */
export function renderFolieEventReminderMail(
  data: FolieEventReminderMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.reminder"];
  return {
    subject: sanitiseSubject(fill(copy.subject, { event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: `${copy.intro}\n\n${data.eventTitle}`,
      rows: occasionRows(data, copy, data.locale),
      ...ctaOf(data.ticketsUrl, copy.cta),
      footer: copy.footer,
    }),
  };
}

/** **Un billet annulé** : par qui, et, payé, que le remboursement suit. */
export function renderFolieEventTicketCancelledMail(
  data: FolieEventTicketCancelledMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.ticket-cancelled"];
  const intro = data.by === "holder" ? copy.introByHolder : copy.introByTeam;
  return {
    subject: sanitiseSubject(fill(copy.subject, { event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: [intro, ...(data.paid ? [copy.refund] : []), data.eventTitle].join("\n\n"),
      rows: [...occasionRows(data, copy, data.locale), { label: copy.codeLabel, value: data.code }],
      footer: copy.footer,
    }),
  };
}

/** **La soirée est annulée** : payée, le remboursement suit. */
export function renderFolieEventEventCancelledMail(
  data: FolieEventEventCancelledMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.event-cancelled"];
  return {
    subject: sanitiseSubject(fill(copy.subject, { event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: [copy.intro, ...(data.paid ? [copy.refund] : []), data.eventTitle].join("\n\n"),
      rows: occasionRows(data, copy, data.locale),
      footer: copy.footer,
    }),
  };
}

/** « samedi 13 mars », un jour du calendrier de Paris, dans la langue du destinataire. */
function folieEventDay(day: string, locale: ContentLocale): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(`${day}T00:00:00Z`));
}

/** **La séance est reportée** : la date d'avant, la nouvelle, les billets neufs ; payés, le remboursement. */
export function renderFolieEventSessionRescheduledMail(
  data: FolieEventSessionRescheduledMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.session-rescheduled"];
  const { images, attachments } = ticketImages(data.tickets, copy);
  const text = data.tickets.length === 0 ? copy.introGiven : copy.intro;
  const intro = fill(text, { formerly: folieEventWhen(data.previousStartsAt, data.locale) });
  const refund =
    data.refundUntil === null
      ? []
      : [fill(copy.refund, { until: folieEventDay(data.refundUntil, data.locale) })];
  return {
    subject: sanitiseSubject(fill(copy.subject, { event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: [intro, ...refund, data.eventTitle].join("\n\n"),
      rows: [
        ...occasionRows(data, copy, data.locale),
        { label: copy.organizerLabel, value: data.organizer },
      ],
      images,
      ...ctaOf(data.ticketsUrl, copy.cta),
      footer: copy.footer,
    }),
    ...(attachments.length === 0 ? {} : { attachments }),
  };
}

/** **Un billet offert** : son QR, la soirée, et le lien de ce billet. */
export function renderFolieEventOfferedMail(
  data: FolieEventOfferedMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.offered"];
  const { images, attachments } = ticketImages([data.ticket], copy);
  return {
    subject: sanitiseSubject(fill(copy.subject, { event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: `${copy.intro}\n\n${data.eventTitle}`,
      rows: [
        ...occasionRows(data, copy, data.locale),
        { label: copy.organizerLabel, value: data.organizer },
      ],
      images,
      ...ctaOf(data.ticketsUrl, copy.cta),
      footer: copy.footer,
    }),
    ...(attachments.length === 0 ? {} : { attachments }),
  };
}
