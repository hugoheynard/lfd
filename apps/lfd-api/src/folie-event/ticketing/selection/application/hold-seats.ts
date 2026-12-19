import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { OpenSessions } from "../../../programme/channels/index.js";
import { RegistrationTargetNotFoundError } from "../../registration/domain/registration-errors.js";
import { sellableLines, type RequestedLine } from "../../registration/domain/sale-opening.js";
import { RankedSeatStock } from "../../seats/domain/ports/ranked-seat-stock.js";
import { SeatClaim } from "../../seats/domain/seat-claim.js";
import { SessionFullError, TicketTypeSoldOutError } from "../../seats/domain/seat-errors.js";
import { funnelPassages } from "../../funnel/domain/funnel-step.js";
import { FunnelTally } from "../../funnel/domain/ports/funnel-tally.js";
import { pricedSeatsOf } from "../domain/hold-pricing.js";
import { AddressSeats } from "../domain/ports/address-seats.js";
import { DueSelectionsReader } from "../domain/ports/due-selections.reader.js";
import { SelectionRepository } from "../domain/ports/selection.repository.js";
import { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import { SelectionAddressCapReached } from "../domain/selection-errors.js";
import { SelectionExpiry } from "./selection-expiry.js";
import { assertSecretOpens } from "./selection-support.js";

export class HoldSeatsCommand {
  constructor(
    readonly selectionId: string,
    /** Le secret de la sélection ; `null` : l'en-tête manque. */
    readonly secret: string | null,
    readonly sessionId: string,
    readonly lines: readonly RequestedLine[],
  ) {}
}

/**
 * **Garder des places dans sa sélection** (`plan-e4.md`, § 5.2) : à une
 * séance, à un ou plusieurs tarifs, gratuits ou payants. Garder, c'est prendre
 * dans la jauge, par la même écriture conditionnelle que l'inscription : la
 * place gardée EST dans `taken`. Le prix de chaque place se fige au rang lu
 * sur la ligne verrouillée du tarif.
 *
 * Dans une transaction, l'ordre unique des verrous (`plan-e5.md`, § 6.0) :
 * l'événement en partage, la sélection, l'adresse, la jauge, les gardes.
 * « Fermé » et « complet » se disent à tous pareil ; le plafond de l'adresse
 * se juge en dernier et rend 202 sans rien garder, comme l'inscription.
 *
 * Un tarif caché ne se garde que si le code posé sur la sélection le vise
 * (`plan-e4.md`, § 5.6).
 *
 * Une prise refusée « complet » rend d'abord les sélections échues qui gardent
 * des places à la même séance, puis réessaie une fois : un panier abandonné
 * ne ferme pas la vente en attendant le balayage.
 *
 * Une garde réussie compte l'étape `held` du parcours (§ 5.7), dans la même
 * transaction.
 */
@CommandHandler(HoldSeatsCommand)
export class HoldSeatsHandler implements ICommandHandler<HoldSeatsCommand, void> {
  constructor(
    private readonly sessions: OpenSessions,
    private readonly selections: SelectionRepository,
    private readonly addresses: AddressSeats,
    private readonly stock: RankedSeatStock,
    private readonly secrets: SelectionSecrets,
    private readonly due: DueSelectionsReader,
    private readonly expiry: SelectionExpiry,
    private readonly tally: FunnelTally,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {SelectionNotFoundError} le secret n'ouvre pas la sélection.
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {RegistrationClosedError} la séance ou un tarif est fermé.
   * @throws {SessionFullError} la séance n'a plus assez de places, même après les échues.
   * @throws {TicketTypeSoldOutError} un tarif a atteint son quota, même après les échues.
   */
  async execute(command: HoldSeatsCommand): Promise<void> {
    const at = this.clock.now();
    try {
      await this.attempt(command, at);
    } catch (error) {
      if (!(error instanceof SessionFullError || error instanceof TicketTypeSoldOutError)) {
        return capReachedOrThrow(error);
      }
      const due = await this.due.dueAtSession(command.sessionId, at);
      if ((await this.expiry.expireAll(due, at)) === 0) {
        throw error;
      }
      await this.attempt(command, at).catch(capReachedOrThrow);
    }
  }

  private attempt(command: HoldSeatsCommand, at: Date): Promise<void> {
    return this.unitOfWork.run(async () => {
      const open = await this.sessions.of(command.sessionId);
      const selection = await this.selections.loadForUpdate(command.selectionId);
      const snapshot = assertSecretOpens(
        this.secrets,
        selection?.snapshot() ?? null,
        command.secret,
      );
      if (selection === null || open === null) {
        throw new RegistrationTargetNotFoundError();
      }
      selection.assertOpenAt(at);
      const lines = sellableLines(open, command.lines, at, selection.openedTicketTypeIds);
      const { legalEntityId, eventId, session } = open;
      const heldElsewhere = await this.addresses.heldElsewhereUnderLock({
        legalEntityId,
        sessionId: session.id,
        email: snapshot.email,
        selectionId: snapshot.id,
      });
      const claim = SeatClaim.of({
        legalEntityId,
        eventId,
        sessionId: session.id,
        capacity: session.capacity,
        lines,
      });
      const ranks = await this.stock.take(claim);
      selection.hold({
        legalEntityId,
        eventId,
        sessionId: session.id,
        priced: pricedSeatsOf(open, lines, ranks, at),
        maxPerAddress: new Map(lines.map((line) => [line.ticketTypeId, line.maxPerOrder])),
        heldElsewhere,
        at,
        nextId: () => this.ids.next(),
      });
      await this.selections.save(selection);
      await this.tally.count(funnelPassages({ legalEntityId, eventId }, [session.id], "held", at));
    });
  }
}

/** Le plafond de l'adresse se tait : la demande se termine comme une autre (202). */
function capReachedOrThrow(error: unknown): void {
  if (!(error instanceof SelectionAddressCapReached)) {
    throw error;
  }
}
