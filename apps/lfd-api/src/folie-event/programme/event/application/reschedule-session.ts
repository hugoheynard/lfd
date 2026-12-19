import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TicketsOfRescheduledSession } from "../../channels/tickets-of-rescheduled-session.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { saySession, type SessionInput } from "../domain/entities/session-list.js";
import { EventNotFoundError } from "../domain/errors/event-errors.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { choiceOf, EventChoiceReader } from "./event-choices.js";
import { eventFact } from "./event-support.js";

export class RescheduleSessionCommand {
  constructor(
    readonly eventId: string,
    readonly sessionId: string,
    readonly to: Omit<SessionInput, "id">,
    readonly venueId: string | null,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Reporter une séance** (`plan-e5.md`, § 6.3 et § 12.2 q7), l'événement
 * verrouillé en exclusif : l'ancienne séance est archivée et la nouvelle
 * écrite, PUIS la billetterie réémet les billets sur la nouvelle — ils la
 * désignent. Un refus de la billetterie (paiement en cours, billet entré,
 * jauge trop petite) défait tout le report.
 *
 * Rejoué sur une séance déjà reportée, il ne refait rien.
 */
@CommandHandler(RescheduleSessionCommand)
export class RescheduleSessionHandler implements ICommandHandler<RescheduleSessionCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly choices: EventChoiceReader,
    private readonly tickets: TicketsOfRescheduledSession,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {EventNotFoundError} l'événement n'existe pas, ou est hors du mur.
   * @throws {VenueNotFoundError} le lieu est inconnu, ou hors du mur.
   */
  async execute(command: RescheduleSessionCommand): Promise<void> {
    const scope = await this.desk.scopeOf(command.staffUserId);
    const at = this.clock.now();
    await this.desk.write(async () => {
      const event = await this.events.load(command.eventId, scope);
      if (event === null) {
        throw new EventNotFoundError();
      }
      const venue = await this.choices.venue(command.venueId, scope);
      const move = event.rescheduleSession(
        { sessionId: command.sessionId, to: command.to, venue: choiceOf(venue) },
        () => this.ids.next(),
        command.version,
        at,
      );
      if (move === null) {
        return null;
      }
      await this.events.save(event, scope, at);
      const { id: eventId, legalEntityId } = event;
      const reissued = await this.tickets.reissue({
        eventId,
        legalEntityId,
        fromSessionId: move.from.id,
        to: { sessionId: move.to.id, startsAt: move.to.startsAt, capacity: move.to.capacity },
        venueName: venue?.name ?? null,
        at,
      });
      return eventFact(event, EVENT_FACTS.sessionRescheduled, {
        from: saySession(move.from),
        to: saySession(move.to),
        venue: venue?.name ?? null,
        tickets: reissued,
      });
    });
  }
}
