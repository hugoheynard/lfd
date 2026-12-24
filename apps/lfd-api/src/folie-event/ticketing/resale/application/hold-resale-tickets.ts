import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  isResaleOffered,
  isResaleOver,
  OpenSessions,
  type OpenSession,
} from "../../../programme/channels/index.js";
import { TakenSeats, type SeatsTaken } from "../../channels/taken-seats.js";
import { funnelPassages } from "../../funnel/domain/funnel-step.js";
import { FunnelTally } from "../../funnel/domain/ports/funnel-tally.js";
import { RegistrationTargetNotFoundError } from "../../registration/domain/registration-errors.js";
import { assertResaleOpen } from "../../registration/domain/sale-opening.js";
import { PaidSeats } from "../../seats/domain/ports/paid-seats.js";
import { SeatClaim } from "../../seats/domain/seat-claim.js";
import { SelectionExpiry } from "../../selection/application/selection-expiry.js";
import { assertSecretOpens } from "../../selection/application/selection-support.js";
import { AddressSeats } from "../../selection/domain/ports/address-seats.js";
import { DueSelectionsReader } from "../../selection/domain/ports/due-selections.reader.js";
import { SelectionRepository } from "../../selection/domain/ports/selection.repository.js";
import { SelectionSecrets } from "../../selection/domain/ports/selection-secrets.js";
import type { PricedSeats } from "../../selection/domain/seat-hold.js";
import { SelectionAddressCapReached } from "../../selection/domain/selection-errors.js";
import { ResaleListingReader } from "../domain/ports/resale-listing.reader.js";
import { ResaleListingRepository } from "../domain/ports/resale-listing.repository.js";
import {
  ResaleClosedError,
  ResaleNotOfferedError,
  ResaleTicketsGoneError,
} from "../domain/resale-errors.js";
import type { ResaleListing } from "../domain/resale-listing.js";
import { sellablePriceOf } from "../domain/resale-terms.js";
import { typeOnSaleOf } from "./type-on-sale.js";

/** La règle de prix qu'une garde de revente porte : une valeur écrite. */
const RESALE_PRICE_RULE = "resale";

export class HoldResaleTicketsCommand {
  constructor(
    readonly selectionId: string,
    /** Le secret de la sélection ; `null` : l'en-tête manque. */
    readonly secret: string | null,
    readonly sessionId: string,
    readonly ticketTypeId: string,
    readonly count: number,
  ) {}
}

/**
 * **Garder des billets en revente** (`plan-e6.md`, § 6.3) dans sa sélection :
 * les plus anciennes annonces du tarif, une garde par billet, au prix figé ici.
 * L'acheteur ne choisit pas à qui il achète, et ne le sait pas.
 *
 * La garde prend une vraie place, au-delà de la capacité s'il le faut : la
 * rendre se fait alors comme pour toute autre garde. Au paiement, l'ancien
 * billet rend la sienne.
 *
 * L'ordre des verrous (`plan-e5.md`, § 6.0) : l'événement en partage, la
 * sélection, l'adresse, les annonces, la jauge, les gardes. Le plafond de
 * l'adresse se tait, comme pour nos places. Des annonces toutes tenues : les
 * sélections échues de la séance sont rendues, puis on réessaie une fois.
 *
 * @sans-journal Geste anonyme d'un acheteur : la trace est la garde.
 */
@CommandHandler(HoldResaleTicketsCommand)
export class HoldResaleTicketsHandler implements ICommandHandler<HoldResaleTicketsCommand, void> {
  constructor(
    private readonly sessions: OpenSessions,
    private readonly selections: SelectionRepository,
    private readonly secrets: SelectionSecrets,
    private readonly addresses: AddressSeats,
    private readonly reader: ResaleListingReader,
    private readonly listings: ResaleListingRepository,
    private readonly taken: TakenSeats,
    private readonly seats: PaidSeats,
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
   * @throws {RegistrationClosedError} la soirée n'est pas en vente.
   * @throws {ResaleClosedError} la revente est fermée.
   * @throws {ResaleNotOfferedError} il nous reste des places à ce tarif.
   * @throws {ResaleTicketsGoneError} pas assez de billets en revente, même après les échues.
   */
  async execute(command: HoldResaleTicketsCommand): Promise<void> {
    const at = this.clock.now();
    try {
      await this.attempt(command, at);
    } catch (error) {
      if (!(error instanceof ResaleTicketsGoneError)) {
        return capReachedOrThrow(error);
      }
      const due = await this.due.dueAtSession(command.sessionId, at);
      if ((await this.expiry.expireAll(due, at)) === 0) {
        throw error;
      }
      await this.attempt(command, at).catch(capReachedOrThrow);
    }
  }

  private attempt(command: HoldResaleTicketsCommand, at: Date): Promise<void> {
    const { selectionId, secret, sessionId, ticketTypeId, count } = command;
    return this.unitOfWork.run(async () => {
      const open = await this.sessions.of(sessionId);
      const selection = await this.selections.loadForUpdate(selectionId);
      const { id, email } = assertSecretOpens(this.secrets, selection?.snapshot() ?? null, secret);
      if (selection === null || open === null) {
        throw new RegistrationTargetNotFoundError();
      }
      selection.assertOpenAt(at);
      assertResaleOpen(open, { ticketTypeId, count }, at);
      const { legalEntityId, eventId } = open;
      const before = await this.taken.of([eventId], [legalEntityId]);
      assertOffered(open, ticketTypeId, before, at);
      const heldElsewhere = await this.addresses.heldElsewhereUnderLock({
        legalEntityId,
        sessionId,
        email,
        selectionId: id,
      });
      const listings = await this.take(open, ticketTypeId, count, before, at);
      await this.seats.takeBeyondCapacity([claimOf(open, ticketTypeId, count)]);
      // Relu sous le verrou de la jauge : le prix se fige au rang que personne ne bouge plus.
      const locked = await this.taken.of([eventId], [legalEntityId]);
      selection.hold({
        legalEntityId,
        eventId,
        sessionId,
        priced: pricedOf(open, ticketTypeId, listings, locked, at),
        maxPerAddress: new Map(open.ticketTypes.map((type) => [type.id, type.maxPerOrder])),
        heldElsewhere,
        at,
        nextId: () => this.ids.next(),
      });
      await this.selections.save(selection);
      await this.tally.count(funnelPassages({ legalEntityId, eventId }, [sessionId], "held", at));
    });
  }

  /** Les plus anciennes annonces qui se vendent à ce prix, verrouillées ; toutes, ou aucune. */
  private async take(
    open: OpenSession,
    ticketTypeId: string,
    count: number,
    taken: SeatsTaken,
    at: Date,
  ): Promise<readonly ResaleListing[]> {
    const { legalEntityId, eventId, session } = open;
    const type = typeOnSaleOf(open, ticketTypeId, reachedOf(taken, ticketTypeId), at);
    const free = await this.reader.freeOf({
      legalEntityId,
      eventId,
      sessionId: session.id,
      ticketTypeId,
    });
    const sellable = free.filter((row) => type !== null && sellablePriceOf(row, type) !== null);
    const listings = await this.listings.takeFree(
      sellable.map(({ id }) => id),
      count,
    );
    if (listings.length < count) {
      throw new ResaleTicketsGoneError();
    }
    return listings;
  }
}

function reachedOf(taken: SeatsTaken, ticketTypeId: string): number {
  return taken.rankByTicketType.get(ticketTypeId) ?? 0;
}

function assertOffered(open: OpenSession, ticketTypeId: string, taken: SeatsTaken, at: Date): void {
  if (isResaleOver(open.resale, open.session.doorsAt, at)) {
    throw new ResaleClosedError();
  }
  const quota = open.ticketTypes.find(({ id }) => id === ticketTypeId)?.quota ?? null;
  // Déclarée complète, elle l'est aussi pour la revente, qui s'ouvre alors.
  const sessionLeft = open.soldOut
    ? 0
    : open.session.capacity - (taken.bySession.get(open.session.id) ?? 0);
  const typeLeft = quota === null ? null : quota - (taken.byTicketType.get(ticketTypeId) ?? 0);
  if (!isResaleOffered(open.resale, sessionLeft, typeLeft)) {
    throw new ResaleNotOfferedError();
  }
}

function claimOf(open: OpenSession, ticketTypeId: string, count: number): SeatClaim {
  const { legalEntityId, eventId, session } = open;
  return SeatClaim.of({
    legalEntityId,
    eventId,
    sessionId: session.id,
    capacity: session.capacity,
    lines: [{ ticketTypeId, quota: null, count }],
  });
}

/** Une garde par annonce, à son prix. @throws {ResaleTicketsGoneError} le prix du moment vient de tomber. */
function pricedOf(
  open: OpenSession,
  ticketTypeId: string,
  listings: readonly ResaleListing[],
  taken: SeatsTaken,
  at: Date,
): readonly PricedSeats[] {
  const type = typeOnSaleOf(open, ticketTypeId, reachedOf(taken, ticketTypeId), at);
  return listings.map((listing) => {
    const unitPriceCents = type === null ? null : sellablePriceOf(listing.snapshot(), type);
    if (type === null || unitPriceCents === null) {
      throw new ResaleTicketsGoneError();
    }
    return {
      ticketTypeId,
      count: 1,
      unitPriceCents,
      vatRatePercent: type.vatRatePercent,
      priceRule: RESALE_PRICE_RULE,
      floorCents: null,
      resaleListingId: listing.id,
    };
  });
}

/** Le plafond de l'adresse se tait : la demande se termine comme une autre (202). */
function capReachedOrThrow(error: unknown): void {
  if (!(error instanceof SelectionAddressCapReached)) {
    throw error;
  }
}
