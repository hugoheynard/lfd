import { RecordingMail } from "../../../../../mail/channels/requests/__tests__/recording-mail.js";
import type { AccessTokens, TicketHolder } from "../../../keys/domain/access-tokens.js";
import type { TicketSigner } from "../../../keys/domain/ticket-signer.js";
import {
  SessionHolderOfAddress,
  UpcomingHoldersOfAddress,
} from "../../../tickets/domain/ports/address-holders.js";
import {
  HolderTicketsReader,
  type HolderTickets,
} from "../../../tickets/domain/ports/holder-tickets.reader.js";
import { holderOfTicket } from "../../../tickets/domain/ticket-holder.js";
import type { Ticket } from "../../../tickets/domain/ticket.js";
import { FolieEventSite } from "../../domain/folie-event-site.js";
import { FolieEventMails } from "../folie-event-mails.js";
import { TicketLinks } from "../ticket-links.js";

/** Le site de Folie Event des tests : une origine fixe, ou aucune. */
export class Site extends FolieEventSite {
  constructor(private readonly at: string | null = "https://fe.test") {
    super();
  }
  origin(): string | null {
    return this.at;
  }
}

/**
 * Les billets d'un détenteur, lus dans les billets d'un double : le contrat du
 * port (ses billets, l'adresse du premier, la langue donnée), sans base.
 */
export class HoldersFromTickets extends HolderTicketsReader {
  readonly languages = new Map<string, "fr" | "en">();
  constructor(private readonly tickets: { readonly rows: readonly Ticket[] }) {
    super();
  }
  of(holder: TicketHolder): Promise<HolderTickets | null> {
    const own = this.tickets.rows
      .map((ticket) => ticket.snapshot())
      .filter((ticket) => {
        const of = holderOfTicket(ticket);
        return of.kind === holder.kind && of.id === holder.id;
      });
    const [first] = own;
    if (first === undefined) {
      return Promise.resolve(null);
    }
    return Promise.resolve({
      holder,
      legalEntityId: first.legalEntityId,
      eventId: first.eventId,
      holderName: first.holderName,
      email: first.holderEmail,
      language: this.languages.get(holder.id) ?? "fr",
      acceptedTermsVersionId: null,
      tickets: own,
    });
  }
}

/** Le dernier détenteur d'un billet valide de l'adresse pour la séance, lu dans les billets. */
export class SessionHoldersFromTickets extends SessionHolderOfAddress {
  constructor(private readonly tickets: { readonly rows: readonly Ticket[] }) {
    super();
  }
  of(legalEntityId: string, sessionId: string, email: string): Promise<TicketHolder | null> {
    const found = [...this.tickets.rows]
      .reverse()
      .map((ticket) => ticket.snapshot())
      .find(
        (ticket) =>
          ticket.state === "valid" &&
          ticket.legalEntityId === legalEntityId &&
          ticket.sessionId === sessionId &&
          ticket.holderEmail === email,
      );
    return Promise.resolve(found === undefined ? null : holderOfTicket(found));
  }
}

/** Les détenteurs d'un billet valide de l'adresse, à venir après l'instant, lus dans les billets. */
export class UpcomingHoldersFromTickets extends UpcomingHoldersOfAddress {
  constructor(private readonly tickets: { readonly rows: readonly Ticket[] }) {
    super();
  }
  of(email: string, at: Date): Promise<readonly TicketHolder[]> {
    const holders = new Map<string, TicketHolder>();
    for (const ticket of this.tickets.rows.map((row) => row.snapshot())) {
      if (
        ticket.state === "valid" &&
        ticket.holderEmail === email &&
        ticket.print.startsAt.getTime() > at.getTime()
      ) {
        const holder = holderOfTicket(ticket);
        holders.set(`${holder.kind}:${holder.id}`, holder);
      }
    }
    return Promise.resolve([...holders.values()]);
  }
}

/** Les vrais e-mails de Folie Event, sur la porte `Mail` doublée. */
export function folieEventMails(
  tokens: AccessTokens,
  signer: TicketSigner,
  mail = new RecordingMail(),
  site: FolieEventSite = new Site(),
): { readonly mails: FolieEventMails; readonly mail: RecordingMail } {
  return { mails: new FolieEventMails(mail, signer, new TicketLinks(site, tokens)), mail };
}
