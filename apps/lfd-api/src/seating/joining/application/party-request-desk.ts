import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import { Clock } from "../../../platform/time/clock.js";
import type { SeatingApplication, SeatingRef } from "../../channels/subjects/index.js";
import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { LockedPlans } from "../../plan/application/locked-plans.js";
import { PartyRequestNotFoundError } from "../domain/errors/joining-errors.js";
import { PartyRequestRepository } from "../domain/ports/party-request.repository.js";
import { stillMatters } from "../domain/services/join-parties.js";

/** Trancher une demande sous le verrou du plan : la réunion, l'issue et leur trace, ensemble. */
@Injectable()
export class PartyRequestDesk {
  constructor(
    private readonly locked: LockedPlans,
    private readonly requests: PartyRequestRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {PartyRequestNotFoundError} inconnue, ou sans objet.
   * @throws {PartyRequestAlreadyDecidedError} l'autre réponse est déjà donnée.
   */
  async decide(
    subject: SeatingRef,
    application: SeatingApplication,
    requestId: string,
    accepted: boolean,
  ): Promise<void> {
    await this.locked.change(subject, application, async (plan) => {
      const request = await this.requests.load(subject, requestId);
      if (request === null || (request.isPending && !stillMatters(plan, request))) {
        throw new PartyRequestNotFoundError();
      }
      if (!request.decide(accepted, this.clock.now())) {
        return null;
      }
      if (accepted) {
        const { bookingRef, targetBookingRef } = request.toPersistence();
        plan.formParty([targetBookingRef, bookingRef], this.ids.next());
      }
      return {
        fact: {
          type: accepted ? SEATING_FACTS.requestAccepted : SEATING_FACTS.requestDeclined,
          details: {},
        },
        save: (ticket) => this.requests.save(request, ticket),
      };
    });
  }
}
