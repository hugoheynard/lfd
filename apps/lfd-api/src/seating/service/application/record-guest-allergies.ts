import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { AllergenCatalogueReader } from "../../../allergens/channels/choices/allergen-catalogue.reader.js";
import { Clock } from "../../../platform/time/clock.js";
import type { PlanTarget } from "../../plan/application/plan-desk.js";
import { GuestAllergies, type AllergyDeclaration } from "../domain/entities/guest-allergies.js";
import { NoMealServedError } from "../domain/errors/service-errors.js";
import { proposedMenu } from "./proposed-menu.js";
import { ServiceDesk } from "./service-desk.js";

export class RecordGuestAllergiesCommand {
  constructor(
    readonly target: PlanTarget,
    readonly guestRef: string,
    readonly declaration: AllergyDeclaration,
  ) {}
}

/** L'équipe enregistre ce que dit un convive à table, avec son accord. La même réponse ne s'écrit pas. */
@CommandHandler(RecordGuestAllergiesCommand)
export class RecordGuestAllergiesHandler implements ICommandHandler<
  RecordGuestAllergiesCommand,
  void
> {
  constructor(
    private readonly desk: ServiceDesk,
    private readonly allergens: AllergenCatalogueReader,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {GuestNotSeatedHereError} son billet est mort, ou son tarif n'est pas à table.
   * @throws {NoMealServedError}
   */
  execute({ target, guestRef, declaration }: RecordGuestAllergiesCommand): Promise<void> {
    return this.desk.keepAllergies(target, guestRef, async (plan) => {
      if (!plan.toPersistence().servesMeal) {
        throw new NoMealServedError();
      }
      return GuestAllergies.record(
        target.subject,
        plan.roster.guest(guestRef),
        declaration,
        proposedMenu(await this.allergens.catalogue()),
        this.clock.now(),
      );
    });
  }
}
