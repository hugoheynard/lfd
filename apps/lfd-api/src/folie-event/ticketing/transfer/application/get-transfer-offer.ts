import type { FolieEventTransferOfferView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { TicketTransferReader } from "../domain/ports/ticket-transfer.reader.js";
import { TransferOfferNotFoundError } from "../domain/transfer-errors.js";

export class GetTransferOfferQuery {
  constructor(readonly accessToken: string | null) {}
}

/**
 * **Le billet qu'on me propose** (`plan-e6.md`, § 5), avant de l'accepter : la
 * soirée, le tarif, qui le donne. Ni le QR, ni le code, ni l'adresse du donneur.
 */
@QueryHandler(GetTransferOfferQuery)
export class GetTransferOfferHandler implements IQueryHandler<
  GetTransferOfferQuery,
  FolieEventTransferOfferView
> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly transfers: TicketTransferReader,
    private readonly tickets: TicketRepository,
  ) {}

  /** @throws {TransferOfferNotFoundError} le jeton n'ouvre aucune offre. */
  async execute({ accessToken }: GetTransferOfferQuery): Promise<FolieEventTransferOfferView> {
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    const transfer = holder?.kind === "transfer" ? await this.transfers.byId(holder.id) : null;
    const ticket = transfer === null ? null : await this.tickets.load(transfer.ticketId);
    if (transfer === null || ticket === null) {
      throw new TransferOfferNotFoundError();
    }
    const { print, holderName } = ticket.snapshot();
    return {
      state: stateOf(transfer.state, ticket.isValid),
      giverName: holderName,
      eventTitle: print.eventTitle,
      startsAt: print.startsAt.toISOString(),
      venueName: print.venueName,
      ticketTypeName: print.ticketTypeName,
      paid: print.mention === "paid",
      organizer: print.legalEntityName,
    };
  }
}

/** Une offre dont le billet est annulé, entré ou reporté n'est plus à prendre. */
function stateOf(state: string, valid: boolean): FolieEventTransferOfferView["state"] {
  if (state === "accepted") {
    return "accepted";
  }
  return state === "offered" && valid ? "offered" : "closed";
}
