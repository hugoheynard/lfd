import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { OpenSessions } from "../../../programme/channels/index.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { SeatReturn } from "../../seats/domain/seat-claim.js";
import { HolderTicketsReader } from "../domain/ports/holder-tickets.reader.js";
import { TicketRepository } from "../domain/ports/ticket.repository.js";
import { isHeldBy } from "../domain/ticket-holder.js";
import { TicketNotFoundError } from "../domain/ticket-errors.js";

export class ReturnTicketCommand {
  constructor(
    readonly accessToken: string | null,
    readonly ticketId: string,
  ) {}
}

/**
 * **Rendre un billet** (« je ne viens plus », `plan-e2.md`, § 5.1) : la place
 * revient à la vente. Refait, le geste ne fait rien ; refusé dès le début de
 * la séance, et refusé pour un billet entré, même entré pendant le geste. Un
 * jeton qui n'ouvre pas ce billet répond 404, comme un billet inconnu : on ne
 * devine pas un billet. Un billet payé ne se rend pas en ligne
 * (`plan-e4.md`, § 13, point 3) : le jeton de sa commande l'ouvre, et le
 * refus le dit. Le billet rendu, l'e-mail `folie-event.ticket-cancelled`
 * est demandé dans la même transaction (`fe.cancelled:<billet>`).
 *
 * L'ordre des verrous est celui de l'inscription : l'événement (en partage,
 * par `OpenSessions`), puis le billet, puis la jauge. Seule la ligne que cet
 * appel a réellement passée de `valid` à `cancelled` rend sa place, dans la
 * même transaction : le porteur, l'équipe et l'annulation de la soirée
 * peuvent se croiser, la place ne revient qu'une fois.
 */
@CommandHandler(ReturnTicketCommand)
export class ReturnTicketHandler implements ICommandHandler<ReturnTicketCommand, void> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly tickets: TicketRepository,
    private readonly sessions: OpenSessions,
    private readonly stock: SeatStock,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TicketNotFoundError} le jeton n'ouvre pas ce billet.
   * @throws {SessionStartedError} la séance a commencé.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   * @throws {PaidTicketNotReturnableError} un billet payé.
   */
  async execute({ accessToken, ticketId }: ReturnTicketCommand): Promise<void> {
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    if (holder === null) {
      throw new TicketNotFoundError();
    }
    const at = this.clock.now();
    await this.unitOfWork.run(async () => {
      const ticket = await this.tickets.load(ticketId);
      if (ticket === null || !isHeldBy(ticket.snapshot(), holder)) {
        throw new TicketNotFoundError();
      }
      const open = await this.sessions.of(ticket.sessionId);
      // Une séance retirée depuis garde l'heure copiée sur le billet.
      const startsAt = open?.session.startsAt ?? ticket.snapshot().print.startsAt;
      if (!ticket.returnByHolder(at, startsAt)) {
        return;
      }
      if (!(await this.tickets.saveCancellation(ticket))) {
        // Un autre geste l'a passé avant nous : entré à la porte, il le dit.
        (await this.tickets.load(ticketId))?.refuseIfUsed();
        return;
      }
      const { legalEntityId, sessionId, ticketTypeId } = ticket.snapshot();
      await this.stock.giveBack(
        SeatReturn.of({ legalEntityId, sessionId, lines: [{ ticketTypeId, count: 1 }] }),
      );
      const found = await this.holders.of(holder);
      if (found !== null) {
        await this.mails.ticketCancelled(found, ticket.snapshot(), "holder");
      }
    });
  }
}
