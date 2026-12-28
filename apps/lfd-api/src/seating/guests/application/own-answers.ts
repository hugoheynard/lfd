import { Injectable } from "@nestjs/common";

import { AllergenCatalogueReader } from "../../../allergens/channels/choices/allergen-catalogue.reader.js";
import { Clock } from "../../../platform/time/clock.js";
import {
  SeatingGuestAnswers,
  type GuestAnswer,
  type SeatingVisit,
} from "../../channels/guests/index.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import { proposedMenu } from "../../service/application/proposed-menu.js";
import { ServiceShelves } from "../../service/application/service-shelves.js";
import { CONSENT_VERSION } from "../../service/domain/consent.js";
import { GuestAllergies } from "../../service/domain/entities/guest-allergies.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import {
  ConsentTextChangedError,
  NoMealToPrepareError,
  NoTableForBookingError,
  OnlineAnswersClosedError,
} from "../domain/errors/guest-errors.js";
import { PublicAnswersPolicy } from "../domain/public-answers.js";
import { GuestPlans, withoutPlanWords } from "./guest-plans.js";

/** 🔴 La réponse qu'un convive donne lui-même. Rien ne la lui rend, pas même à lui : un lien se transfère. */
@Injectable()
export class OwnAnswers extends SeatingGuestAnswers {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly shelves: ServiceShelves,
    private readonly guests: GuestPlans,
    private readonly allergens: AllergenCatalogueReader,
    private readonly policy: PublicAnswersPolicy,
    private readonly clock: Clock,
  ) {
    super();
  }

  /**
   * @throws {NoMealToPrepareError}
   * @throws {ConsentTextChangedError}
   * @throws {InvalidAllergyAnswerError}
   * @throws {AllergyChoiceNotProposedError}
   */
  async record(visit: SeatingVisit, guestRef: string, answer: GuestAnswer): Promise<void> {
    if (!this.policy.open) {
      throw new OnlineAnswersClosedError();
    }
    const { subject: ref } = visit;
    await withoutPlanWords(
      this.shelves.keepAllergies(
        { ref, application: this.walls.forGuests(ref) },
        guestRef,
        async (plan) => {
          this.assertAsked(plan, visit, guestRef, answer);
          return GuestAllergies.record(
            ref,
            plan.roster.guest(guestRef),
            answer,
            proposedMenu(await this.allergens.catalogue()),
            this.clock.now(),
          );
        },
      ),
    );
  }

  erase(subject: SeatingRef, guestRef: string): Promise<void> {
    return this.shelves.eraseAllergies(subject, guestRef);
  }

  private assertAsked(
    plan: SeatingPlan,
    visit: SeatingVisit,
    guestRef: string,
    { consentVersion }: GuestAnswer,
  ): void {
    if (!plan.roster.hasGuest(guestRef)) {
      throw new NoTableForBookingError();
    }
    this.guests.assertInTime(plan, visit);
    if (!plan.toPersistence().servesMeal) {
      throw new NoMealToPrepareError();
    }
    if (consentVersion !== CONSENT_VERSION) {
      throw new ConsentTextChangedError();
    }
  }
}
