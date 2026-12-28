import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import { Clock } from "../../../platform/time/clock.js";
import {
  SeatingInvitations,
  type PartyJoined,
  type SeatingVisit,
} from "../../channels/guests/index.js";
import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { BookingCode } from "../../joining/domain/entities/booking-code.js";
import { PartyRequest } from "../../joining/domain/entities/party-request.js";
import { UnknownPartyCodeError } from "../../joining/domain/errors/joining-errors.js";
import { BookingCodeRepository } from "../../joining/domain/ports/booking-code.repository.js";
import { PartyCodes } from "../../joining/domain/ports/party-codes.js";
import { PartyRequestRepository } from "../../joining/domain/ports/party-request.repository.js";
import { joinParties, partySizeOf } from "../../joining/domain/services/join-parties.js";
import { readPartyCode } from "../../joining/domain/value-objects/party-code.js";
import { LockedPlans, type PlanGesture } from "../../plan/application/locked-plans.js";
import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { GuestPlans, withoutPlanWords } from "./guest-plans.js";

/**
 * Le code et la demande d'un ami, sous le verrou du plan : deux amis qui
 * rejoignent en même temps se suivent, et le second voit la tablée du premier.
 */
@Injectable()
export class CodedInvitations extends SeatingInvitations {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly locked: LockedPlans,
    private readonly guests: GuestPlans,
    private readonly codes: BookingCodeRepository,
    private readonly requests: PartyRequestRepository,
    private readonly draw: PartyCodes,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {
    super();
  }

  async codeFor(visit: SeatingVisit, bookingRef: string): Promise<string> {
    let code = "";
    await this.change(visit, async (plan) => {
      this.guests.assertBookingMayChange(plan, visit, bookingRef);
      const known = await this.codes.load(visit.subject, bookingRef);
      const kept = known ?? BookingCode.of(visit.subject, bookingRef, this.draw.next());
      code = kept.code;
      return known === null
        ? {
            fact: { type: SEATING_FACTS.codeCreated, details: {} },
            save: (ticket) => this.codes.add([kept], ticket),
          }
        : null;
    });
    return code;
  }

  async join(visit: SeatingVisit, bookingRef: string, typed: string): Promise<PartyJoined> {
    let joined: PartyJoined = { outcome: "joined", partySize: null };
    await this.change(visit, async (plan) => {
      this.guests.assertBookingMayChange(plan, visit, bookingRef);
      const target = await this.targetOf(plan, visit, typed);
      const outcome = joinParties(plan, bookingRef, target, this.ids.next());
      joined = {
        outcome: outcome === "waits" ? "pending" : "joined",
        partySize: partySizeOf(plan, bookingRef),
      };
      if (outcome === "waits") {
        return this.ask(visit, bookingRef, target);
      }
      const bookingCount = plan.partyOf(bookingRef)?.bookingRefs.length ?? 1;
      return outcome === "merged"
        ? { fact: { type: SEATING_FACTS.partyJoined, details: { bookingCount } } }
        : null;
    });
    return joined;
  }

  /** Une seule demande attend par réservation : un autre code la fait changer de cible. */
  private async ask(
    { subject }: SeatingVisit,
    bookingRef: string,
    targetBookingRef: string,
  ): Promise<PlanGesture | null> {
    const at = this.clock.now();
    const waiting = await this.requests.pendingOf(subject, bookingRef);
    if (waiting?.retarget(targetBookingRef, at) === false) {
      return null;
    }
    const request =
      waiting ??
      PartyRequest.ask({
        id: this.ids.next(),
        subject,
        bookingRef,
        targetBookingRef,
        requestedAt: at,
      });
    return {
      fact: { type: SEATING_FACTS.partyRequested, details: {} },
      save: (ticket) => this.requests.save(request, ticket),
    };
  }

  /** @throws {UnknownPartyCodeError} illisible, inconnu, d'ailleurs, ou d'une réservation partie. */
  private async targetOf(
    plan: SeatingPlan,
    { subject }: SeatingVisit,
    typed: string,
  ): Promise<string> {
    const code = readPartyCode(typed);
    const found = code === null ? null : await this.codes.byCode(subject, code);
    if (found === null || !plan.roster.hasBooking(found.bookingRef)) {
      throw new UnknownPartyCodeError();
    }
    return found.bookingRef;
  }

  private change(
    { subject }: SeatingVisit,
    work: (plan: SeatingPlan) => Promise<PlanGesture | null>,
  ): Promise<void> {
    return withoutPlanWords(this.locked.change(subject, this.walls.forGuests(subject), work));
  }
}
