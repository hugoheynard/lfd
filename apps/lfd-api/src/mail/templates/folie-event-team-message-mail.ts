import { sanitiseSubject, type RenderedMail } from "@lfd/mailer";

import { fill, mailCopyOf } from "./copy/mail-copy.js";
import type { FolieEventTeamMessageMailData } from "./folie-event-mail-data.js";
import { ctaOf, occasionRows, type FolieEventShell } from "./folie-event-mails.js";

/**
 * **Un message de l'équipe** : ce qu'elle a écrit, tel quel, puis la soirée. La
 * coquille échappe le texte ; aucune balise n'y est lue.
 */
export function renderFolieEventTeamMessageMail(
  data: FolieEventTeamMessageMailData,
  shell: FolieEventShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["folie-event.team-message"];
  return {
    subject: sanitiseSubject(fill(copy.subject, { title: data.title, event: data.eventTitle })),
    ...shell({
      kicker: copy.kicker,
      title: fill(copy.title, { title: data.title }),
      body: `${fill(copy.message, { message: data.message })}\n\n${data.eventTitle}`,
      rows: occasionRows(data, copy, data.locale),
      ...ctaOf(data.ticketsUrl, copy.cta),
      footer: copy.footer,
    }),
  };
}
