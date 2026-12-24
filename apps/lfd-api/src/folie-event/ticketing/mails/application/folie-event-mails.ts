import { Injectable } from "@nestjs/common";

import { Mail, type MailSubject } from "../../../../mail/channels/requests/mail.js";
import type { B2bMails } from "../../../../mail/channels/templates/b2b-mails.js";
import type { TicketHolder } from "../../keys/domain/access-tokens.js";
import { TicketSigner } from "../../keys/domain/ticket-signer.js";
import type { HolderTickets } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { holderOfTicket, isHeldBy, ticketTextIn } from "../../tickets/domain/ticket-holder.js";
import type { TicketSnapshot, TicketText } from "../../tickets/domain/ticket.js";
import type { TicketTransferSnapshot } from "../../transfer/domain/ticket-transfer.js";
import { TicketLinks } from "./ticket-links.js";

type Occasion = Pick<B2bMails["folie-event.tickets"], "eventTitle" | "startsAt" | "venueName">;

/** Ce que l'équipe a écrit, dans la langue de qui le reçoit. */
export interface TeamMessageText {
  readonly language: "fr" | "en";
  readonly subject: string;
  readonly body: string;
}

/** Le sujet d'un e-mail, du point de vue du suivi : ce pour quoi il part. */
function subjectOf(holder: TicketHolder, ticketId: string | null): MailSubject {
  if (holder.kind === "registration") {
    return { type: "folie_event_registration", id: holder.id };
  }
  if (holder.kind === "purchase") {
    return { type: "folie_event_order", id: holder.id };
  }
  return { type: "folie_event_ticket", id: ticketId ?? holder.id };
}

/** La soirée, telle que le billet l'a copiée, dans la langue de son détenteur. */
function occasionOf(ticket: TicketSnapshot, language: "fr" | "en"): Occasion {
  const { print } = ticket;
  return {
    eventTitle: ticketTextIn(print.eventTitle, language),
    startsAt: print.startsAt.toISOString(),
    venueName: print.venueName,
  };
}

/**
 * **Les e-mails des billets de Folie Event** (`documentation/folie-event/plan-e2.md`,
 * § 6), demandés par la porte `Mail` du bloc `mail` — TOUJOURS dans la
 * transaction du geste qu'ils accompagnent : ils partent après
 * l'enregistrement, par la boîte d'envoi, et une écriture annulée n'envoie
 * rien. Aucun appel réseau ici.
 *
 * La clé d'idempotence vient de l'appelant, déterministe (`fe.registration:<id>`,
 * `fe.cancelled:<billet>`…) : un geste rejoué ne double pas l'e-mail. Aucune
 * adresse n'entre dans une clé ; aucun e-mail d'achat ne porte de coordonnées
 * bancaires — le paiement est fait.
 */
@Injectable()
export class FolieEventMails {
  constructor(
    private readonly mail: Mail,
    private readonly signer: TicketSigner,
    private readonly links: TicketLinks,
  ) {}

  /**
   * **Vos billets** : un QR par billet encore valide. Rien ne part si aucun
   * billet n'est valide — il n'y aurait rien à montrer à l'entrée.
   *
   * @returns `false` : aucun billet valide, rien n'est demandé.
   */
  async tickets(found: HolderTickets, idempotencyKey: string): Promise<boolean> {
    const valid = found.tickets.filter((ticket) => ticket.state === "valid");
    const [first] = valid;
    if (first === undefined) {
      return false;
    }
    await this.mail.send({
      template: "folie-event.tickets",
      to: found.email,
      idempotencyKey,
      subjects: [subjectOf(found.holder, first.id)],
      data: {
        ...occasionOf(first, found.language),
        organizer: first.print.legalEntityName,
        tickets: valid.map((ticket) => ({
          code: ticket.code,
          ticketTypeName: ticketTextIn(ticket.print.ticketTypeName, found.language),
          qr: this.signer.sign(ticket.id),
        })),
        ticketsUrl: this.links.urlOf(found.holder),
        paid: found.holder.kind === "purchase",
        termsUrl: this.links.termsUrlOf(found.acceptedTermsVersionId),
        locale: found.language,
      },
    });
    return true;
  }

  /** **Un billet offert** : un e-mail par billet, à la personne invitée. */
  async offered(found: HolderTickets, idempotencyKey: string): Promise<void> {
    const [ticket] = found.tickets;
    if (ticket === undefined) {
      return;
    }
    await this.mail.send({
      template: "folie-event.offered",
      to: found.email,
      idempotencyKey,
      subjects: [subjectOf(found.holder, ticket.id)],
      data: {
        ...occasionOf(ticket, found.language),
        organizer: ticket.print.legalEntityName,
        ticket: {
          code: ticket.code,
          ticketTypeName: ticketTextIn(ticket.print.ticketTypeName, found.language),
          qr: this.signer.sign(ticket.id),
        },
        ticketsUrl: this.links.urlOf(found.holder),
        locale: found.language,
      },
    });
  }

  /** **Vous avez déjà vos billets** : le lien de l'inscription qui les tient. */
  async alreadyRegistered(found: HolderTickets, idempotencyKey: string): Promise<void> {
    const [ticket] = found.tickets;
    if (ticket === undefined) {
      return;
    }
    await this.mail.send({
      template: "folie-event.already-registered",
      to: found.email,
      idempotencyKey,
      subjects: [subjectOf(found.holder, ticket.id)],
      data: {
        ...occasionOf(ticket, found.language),
        ticketsUrl: this.links.urlOf(found.holder),
        locale: found.language,
      },
    });
  }

  /** **C'est demain** : la soirée et le lien des billets. */
  async reminder(found: HolderTickets, idempotencyKey: string): Promise<void> {
    const ticket = found.tickets.find((candidate) => candidate.state === "valid");
    if (ticket === undefined) {
      return;
    }
    await this.mail.send({
      template: "folie-event.reminder",
      to: found.email,
      idempotencyKey,
      subjects: [subjectOf(found.holder, ticket.id)],
      data: {
        ...occasionOf(ticket, found.language),
        ticketsUrl: this.links.urlOf(found.holder),
        locale: found.language,
      },
    });
  }

  /**
   * **Un billet annulé**, à l'adresse de `found` : son détenteur, ou qui l'a
   * payé avant de le donner. Annulé par l'équipe, l'e-mail ne dit que le
   * remboursement suit qu'à qui a payé — sans coordonnées. La clé porte à qui
   * l'on écrit : pour un billet donné, les deux le reçoivent.
   */
  async ticketCancelled(
    found: HolderTickets,
    ticket: TicketSnapshot,
    by: "holder" | "team",
  ): Promise<void> {
    const language = found.language;
    await this.mail.send({
      template: "folie-event.ticket-cancelled",
      to: found.email,
      idempotencyKey:
        ticket.transferId !== null && found.holder.kind === "purchase"
          ? `fe.cancelled:${ticket.id}:payer`
          : `fe.cancelled:${ticket.id}`,
      subjects: [{ type: "folie_event_ticket", id: ticket.id }],
      data: {
        ...occasionOf(ticket, language),
        code: ticket.code,
        by,
        paid: found.holder.kind === "purchase",
        locale: language,
      },
    });
  }

  /**
   * **Retrouver mes billets** : les liens des soirées à venir d'une adresse,
   * en un e-mail. La clé (`fe.links:<empreinte>:<heure>`) en fait un par
   * heure au plus ; aucune adresse n'y entre, seulement son empreinte.
   */
  async ticketLinks(
    to: string,
    language: "fr" | "en",
    found: readonly HolderTickets[],
    idempotencyKey: string,
  ): Promise<void> {
    const links = found.flatMap((holder) => {
      const [ticket] = holder.tickets;
      const ticketsUrl = this.links.urlOf(holder.holder);
      // Sans site configuré, un lien vide ne mène nulle part : rien à envoyer.
      return ticket === undefined || ticketsUrl === ""
        ? []
        : [
            {
              eventTitle: ticketTextIn(ticket.print.eventTitle, language),
              startsAt: ticket.print.startsAt.toISOString(),
              ticketsUrl,
            },
          ];
    });
    if (links.length === 0) {
      return;
    }
    await this.mail.send({
      template: "folie-event.ticket-links",
      to,
      idempotencyKey,
      subjects: found.map((holder) => subjectOf(holder.holder, holder.tickets[0]?.id ?? null)),
      data: { links, locale: language },
    });
  }

  /**
   * **La séance est reportée** (`plan-e5.md`, § 6.3) : un e-mail par
   * détenteur, ses billets neufs (un QR chacun : les anciens ne passent plus
   * la porte), la date d'avant et, payés, le dernier jour pour demander le
   * remboursement. La clé porte la séance neuve : un second report repart.
   *
   * Les seuls QR qui partent sont ceux des billets que `found` tient : à qui les
   * a payés puis donnés, l'e-mail ne dit que la date et son droit.
   */
  async sessionRescheduled(
    found: HolderTickets,
    reissued: readonly TicketSnapshot[],
    previousStartsAt: Date,
    refundUntil: string | null,
  ): Promise<void> {
    const [ticket] = reissued;
    if (ticket === undefined) {
      return;
    }
    const { holder } = found;
    const own = reissued.filter((one) => isHeldBy(one, holder));
    await this.mail.send({
      template: "folie-event.session-rescheduled",
      to: found.email,
      idempotencyKey: `fe.session-rescheduled:${holder.id}:${ticket.sessionId}${own.length === 0 ? ":given" : ""}`,
      subjects: [subjectOf(holder, ticket.id)],
      data: {
        ...occasionOf(ticket, found.language),
        previousStartsAt: previousStartsAt.toISOString(),
        organizer: ticket.print.legalEntityName,
        tickets: own.map((one) => ({
          code: one.code,
          ticketTypeName: ticketTextIn(one.print.ticketTypeName, found.language),
          qr: this.signer.sign(one.id),
        })),
        ticketsUrl: this.links.urlOf(holder),
        refundUntil,
        locale: found.language,
      },
    });
  }

  /** **La soirée est annulée** : un e-mail par détenteur. */
  async eventCancelled(found: HolderTickets, cancelled: readonly TicketSnapshot[]): Promise<void> {
    const [ticket] = cancelled;
    if (ticket === undefined) {
      return;
    }
    const { holder } = found;
    await this.mail.send({
      template: "folie-event.event-cancelled",
      to: found.email,
      idempotencyKey: `fe.event-cancelled:${holder.id}`,
      subjects: [subjectOf(holder, ticket.id)],
      data: {
        ...occasionOf(ticket, found.language),
        paid: holder.kind === "purchase",
        locale: found.language,
      },
    });
  }

  /**
   * **On vous donne un billet** (`plan-e6.md`, § 5), à une personne qui n'a rien
   * demandé : la soirée, qui le donne, et le lien pour l'accepter. Ni QR ni
   * code : le billet est encore au donneur.
   */
  async transferOffered(offer: TicketTransferSnapshot, ticket: TicketSnapshot): Promise<void> {
    if (offer.recipient === null) {
      return;
    }
    await this.mail.send({
      template: "folie-event.transfer-offered",
      to: offer.recipient.email,
      idempotencyKey: `fe.transfer-offered:${offer.id}`,
      subjects: [{ type: "folie_event_ticket", id: ticket.id }],
      data: {
        ...occasionOf(ticket, offer.language),
        giverName: ticket.holderName,
        organizer: ticket.print.legalEntityName,
        ticketTypeName: ticketTextIn(ticket.print.ticketTypeName, offer.language),
        acceptUrl: this.links.acceptUrlOf(offer.id),
        paid: ticket.print.mention === "paid",
        locale: offer.language,
      },
    });
  }

  /**
   * **Votre billet est vendu** (`plan-e6.md`, § 6.5) : le vendeur apprend que le
   * sien n'entre plus, et ce que sa carte reçoit. Jamais qui l'a acheté.
   */
  async ticketResold(
    seller: HolderTickets,
    ticket: TicketSnapshot,
    refundCents: number,
  ): Promise<void> {
    await this.mail.send({
      template: "folie-event.ticket-resold",
      to: seller.email,
      idempotencyKey: `fe.resold:${ticket.id}`,
      subjects: [{ type: "folie_event_ticket", id: ticket.id }],
      data: {
        ...occasionOf(ticket, seller.language),
        code: ticket.code,
        refundCents,
        locale: seller.language,
      },
    });
  }

  /**
   * **Un message de l'équipe** (`plan-outils-equipe.md`, § 7), à qui tient un
   * billet de la séance : son texte, la soirée, et le lien de ses billets.
   */
  async teamMessage(
    to: string,
    ticket: TicketSnapshot,
    text: TeamMessageText,
    idempotencyKey: string,
  ): Promise<void> {
    await this.mail.send({
      template: "folie-event.team-message",
      to,
      idempotencyKey,
      subjects: [subjectOf(holderOfTicket(ticket), ticket.id)],
      data: {
        ...occasionOf(ticket, text.language),
        title: text.subject,
        message: text.body,
        ticketsUrl: this.links.urlOf(holderOfTicket(ticket)),
        locale: text.language,
      },
    });
  }

  /** L'essai du même message, à qui l'écrit : sans billet, donc sans lien. */
  async testMessage(
    to: string,
    occasion: {
      readonly eventTitle: TicketText;
      readonly startsAt: Date;
      readonly venueName: string | null;
    },
    language: "fr" | "en",
    { subject, body }: Pick<TeamMessageText, "subject" | "body">,
    idempotencyKey: string,
  ): Promise<void> {
    await this.mail.send({
      template: "folie-event.team-message",
      to,
      idempotencyKey,
      subjects: [],
      data: {
        eventTitle: ticketTextIn(occasion.eventTitle, language),
        startsAt: occasion.startsAt.toISOString(),
        venueName: occasion.venueName,
        title: subject,
        message: body,
        ticketsUrl: "",
        locale: language,
      },
    });
  }

  /** **Votre billet est parti** : le donneur apprend que le sien n'entre plus. */
  async transferAccepted(
    giver: HolderTickets,
    before: TicketSnapshot,
    given: TicketSnapshot,
  ): Promise<void> {
    await this.mail.send({
      template: "folie-event.transfer-accepted",
      to: giver.email,
      idempotencyKey: `fe.transfer-accepted:${given.id}`,
      subjects: [{ type: "folie_event_ticket", id: before.id }],
      data: {
        ...occasionOf(before, giver.language),
        recipientName: given.holderName,
        code: before.code,
        locale: giver.language,
      },
    });
  }
}
