import { sanitiseSubject, type RenderedMail } from "@lfd/mailer";

import { DEFAULT_MAIL_LOCALE, fill, fillNamed, mailCopyOf } from "./copy/mail-copy.js";
import type { CustomerShell } from "./delivery-en-route-mail.js";

/**
 * Les données de l'avis **« La détention de votre espace a changé »** —
 * destinataire : l'ancien détenteur, à l'adresse de son compte.
 */
export interface HolderTransferredMailData {
  readonly firstName: string;
  readonly companyName: string;
  /** L'adresse du nouveau détenteur, nommée pour qu'il reconnaisse (ou non) le geste. */
  readonly newHolderEmail: string;
}

/**
 * Le rendu. Aucun lien ni bouton : l'ancien détenteur reste gestionnaire et
 * entre comme avant. Ce qu'il doit apprendre, c'est que la détention est
 * partie, à quelle adresse, et quoi faire si ce n'est pas voulu — l'équipe a
 * pu agir sur un appel qui ne venait pas de lui.
 */
export function renderHolderTransferredMail(
  data: HolderTransferredMailData,
  shell: CustomerShell,
): RenderedMail {
  const copy = mailCopyOf(DEFAULT_MAIL_LOCALE)["customer.holder-transferred"];
  const company = { company: data.companyName };
  const transferred = fill(copy.transferred, { ...company, email: data.newHolderEmail });
  return {
    subject: sanitiseSubject(fill(copy.subject, company)),
    ...shell({
      kicker: copy.kicker,
      title: fillNamed(copy.title, copy.titleWithoutName, data.firstName),
      body: `${transferred}\n\n${copy.stillManager}`,
      footer: copy.footer,
    }),
  };
}
