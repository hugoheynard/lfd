import { addDays, localToInstant } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { OpenSessions } from "../../../programme/channels/index.js";
import { OfferEventClosedError } from "../../offers/domain/offer-errors.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { InvalidOfferLinkError, OfferLinkNotFoundError } from "../domain/invitation-errors.js";
import { OfferLink } from "../domain/offer-link.js";
import { OfferLinkRepository } from "../domain/ports/offer-link.repository.js";

export interface OfferLinkPayload {
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly reason: string;
  readonly note: string;
  readonly maxClaims: number;
  /** Le dernier jour du lien, à Paris, compris. */
  readonly expiresOn: string;
}

export class OpenOfferLinkCommand {
  constructor(
    readonly eventId: string,
    readonly payload: OfferLinkPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

const LINK_OPENED = "folie_event_event.offer_link_opened";
export const EVENT_SUBJECT = "folie_event_event";

/**
 * **Ouvrir un lien d'invitation** (`plan-outils-equipe.md`, § 8), une fois par
 * intention. Aucune place n'est prise ici : les quotas se jugent à chaque prise.
 */
@CommandHandler(OpenOfferLinkCommand)
export class OpenOfferLinkHandler implements ICommandHandler<OpenOfferLinkCommand, string> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly sessions: OpenSessions,
    private readonly links: OfferLinkRepository,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  execute(command: OpenOfferLinkCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.offer-link.open",
        subject: intentSubject("folie-event-offer-link", command.eventId, command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.open(command, seal),
    );
  }

  /**
   * @throws {OfferLinkNotFoundError} l'événement, la séance ou le tarif n'est pas là, ou hors du mur.
   * @throws {OfferEventClosedError} l'événement n'est ni publié ni suspendu.
   */
  private async open(
    { eventId, payload, staffUserId }: OpenOfferLinkCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { sessionId, ticketTypeId, reason, note, maxClaims, expiresOn } = payload;
    const wall = await this.desk.scopeOf(staffUserId);
    const id = this.ids.next();
    await this.desk.write(async () => {
      const open = await this.sessions.of(sessionId);
      if (
        open?.eventId !== eventId ||
        !wall.includes(open.legalEntityId) ||
        !open.ticketTypes.some((type) => type.id === ticketTypeId)
      ) {
        throw new OfferLinkNotFoundError();
      }
      if (open.status === "closed") {
        throw new OfferEventClosedError(open.title.fr);
      }
      const link = OfferLink.open({
        id,
        legalEntityId: open.legalEntityId,
        eventId,
        sessionId,
        ticketTypeId,
        reason,
        note,
        maxClaims,
        expiresAt: endOfDay(expiresOn),
        createdBy: staffUserId,
        createdAt: this.clock.now(),
      });
      await this.links.add(link);
      await seal(id);
      return {
        type: LINK_OPENED,
        subjectType: EVENT_SUBJECT,
        subjectId: eventId,
        subjectLabel: open.title.fr,
        legalEntityId: open.legalEntityId,
        details: { linkId: id, reason: link.snapshot().reason, maxClaims, expiresOn },
      };
    });
    return id;
  }
}

/** Minuit à Paris à la fin de ce jour. */
function endOfDay(day: string): Date {
  const end = localToInstant(addDays(day, 1), "00:00");
  if (end === null) {
    throw new InvalidOfferLinkError(
      "Le dernier jour du lien ne se lit pas : choisissez-en un autre.",
    );
  }
  return end;
}
