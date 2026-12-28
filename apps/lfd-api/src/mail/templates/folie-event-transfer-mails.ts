import { sanitiseSubject, type RenderedMail } from "@lfd/mailer";

import { fill, mailCopyOf } from "./copy/mail-copy.js";
import type {
  FolieEventTransferAcceptedMailData,
  FolieEventTransferOfferedMailData,
} from "./folie-event-mail-data.js";
import { ctaOf, occasionRows, type FolieEventShell } from "./folie-event-mails.js";

/**
 * **Un billet à accepter** : qui le donne, la soirée, le tarif, et le lien
 * d'acceptation. Aucun QR : le billet reste au donneur jusque-là.
 */
export function renderFolieEventTransferOfferedMail(
  data: FolieEventTransferOfferedMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.transfer-offered"];
  const giver = { giver: data.giverName };
  return {
    subject: sanitiseSubject(fill(copy.subject, { ...giver, event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: [
        fill(copy.intro, giver),
        ...(data.paid ? [fill(copy.refund, giver)] : []),
        data.eventTitle,
      ].join("\n\n"),
      rows: [
        ...occasionRows(data, copy, data.locale),
        { label: copy.tariffLabel, value: data.ticketTypeName },
        { label: copy.organizerLabel, value: data.organizer },
      ],
      ...ctaOf(data.acceptUrl, copy.cta),
      footer: copy.footer,
    }),
  };
}

/** **Le billet donné est parti** : l'ancien code n'entre plus, et qui a reçu le sien. */
export function renderFolieEventTransferAcceptedMail(
  data: FolieEventTransferAcceptedMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.transfer-accepted"];
  const recipient = { recipient: data.recipientName };
  return {
    subject: sanitiseSubject(fill(copy.subject, recipient)),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: `${fill(copy.intro, { ...recipient, code: data.code })}\n\n${data.eventTitle}`,
      rows: occasionRows(data, copy, data.locale),
      footer: copy.footer,
    }),
  };
}
