import { sanitiseSubject, type RenderedMail } from "@lfd/mailer";

import { fill, mailCopyOf } from "./copy/mail-copy.js";
import type { FolieEventTicketResoldMailData } from "./folie-event-mail-data.js";
import { occasionRows, type FolieEventShell } from "./folie-event-mails.js";

/**
 * **Le billet mis en vente est vendu** : l'ancien code n'entre plus, et le
 * montant rendu sur la carte. Ni QR, ni nom d'acheteur : le vendeur n'a pas à
 * savoir qui tient la place. `money` est le format des montants du registre,
 * dans la langue du destinataire.
 */
export function renderFolieEventTicketResoldMail(
  data: FolieEventTicketResoldMailData,
  shell: FolieEventShell,
  money: (cents: number) => string,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.ticket-resold"];
  return {
    subject: sanitiseSubject(fill(copy.subject, { event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: copy.title,
      body: [
        fill(copy.intro, { code: data.code }),
        fill(copy.refund, { amount: money(data.refundCents) }),
        copy.others,
        data.eventTitle,
      ].join("\n\n"),
      rows: occasionRows(data, copy, data.locale),
      footer: copy.footer,
    }),
  };
}
