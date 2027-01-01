import type {
  FolieEventPublicResaleView,
  FolieEventPublicTicketView,
  FolieEventPublicTicketsView,
  FolieEventPublicTransferView,
} from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { EventNotices } from "../../../programme/channels/index.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { TicketSigner } from "../../keys/domain/ticket-signer.js";
import { TicketResaleViews } from "../../resale/application/ticket-resale-views.js";
import { TicketTransferViews } from "../../transfer/application/ticket-transfer-views.js";
import { HolderTicketsReader } from "../domain/ports/holder-tickets.reader.js";
import type { TicketSnapshot } from "../domain/ticket.js";
import { TicketNotFoundError } from "../domain/ticket-errors.js";

export class ListMyTicketsQuery {
  constructor(
    /** Le jeton du lien d'accès ; `null` : l'en-tête manque. */
    readonly accessToken: string | null,
  ) {}
}

/**
 * **Mes billets** (`plan-e2.md`, § 8.1) : les billets du détenteur que le
 * jeton ouvre — une inscription, une commande payée, un billet offert ou donné —,
 * annulés compris, chacun avec son QR signé ; un billet entré aussi, avec la
 * mention de son entrée. Un jeton absent, faux ou d'un détenteur disparu
 * répond 404, toujours le même.
 */
@QueryHandler(ListMyTicketsQuery)
export class ListMyTicketsHandler implements IQueryHandler<
  ListMyTicketsQuery,
  FolieEventPublicTicketsView
> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly signer: TicketSigner,
    private readonly holders: HolderTicketsReader,
    private readonly transfers: TicketTransferViews,
    private readonly resales: TicketResaleViews,
    private readonly notices: EventNotices,
    private readonly clock: Clock,
  ) {}

  /** @throws {TicketNotFoundError} le jeton n'ouvre rien. */
  async execute({ accessToken }: ListMyTicketsQuery): Promise<FolieEventPublicTicketsView> {
    this.signer.assertReady();
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    const found = holder === null ? null : await this.holders.of(holder);
    if (found === null) {
      throw new TicketNotFoundError();
    }
    const at = this.clock.now();
    const transfers = await this.transfers.of(found, at);
    const resales = await this.resales.of(found, at);
    // Un détenteur n'a de billets que d'une soirée.
    const [first] = found.tickets;
    const notice = first === undefined ? null : await this.notices.of(first.eventId);
    return {
      holderName: found.holderName,
      language: found.language,
      minimumAge: notice?.minimumAge ?? null,
      entryConditions: notice?.entryConditions ?? null,
      partners: notice?.partnerLogos ?? [],
      posterColor: notice?.posterColor ?? null,
      received: found.holder.kind === "transfer",
      tickets: found.tickets.map((ticket) =>
        this.viewOf(ticket, transfers.get(ticket.id) ?? null, resales.get(ticket.id) ?? null),
      ),
    };
  }

  private viewOf(
    ticket: TicketSnapshot,
    transfer: FolieEventPublicTransferView | null,
    resale: FolieEventPublicResaleView | null,
  ): FolieEventPublicTicketView {
    const { print } = ticket;
    return {
      id: ticket.id,
      code: ticket.code,
      state: ticket.state,
      eventTitle: print.eventTitle,
      startsAt: print.startsAt.toISOString(),
      venueName: print.venueName,
      ticketTypeName: print.ticketTypeName,
      priceCents: print.priceCents,
      mention: print.mention,
      organizer: print.legalEntityName,
      // Un billet entré garde son QR : on ressort et on revient avec lui.
      qr: ticket.state === "cancelled" ? null : this.signer.sign(ticket.id),
      cancelledAt: ticket.cancelledAt?.toISOString() ?? null,
      enteredAt: ticket.firstEntryAt?.toISOString() ?? null,
      // En vente, il ne se donne pas ; proposé à quelqu'un, il ne se vend pas.
      transfer: resale?.state === "listed" ? null : transfer,
      resale: transfer?.state === "offered" ? null : resale,
    };
  }
}
