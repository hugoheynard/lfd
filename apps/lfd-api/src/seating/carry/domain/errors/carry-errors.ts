import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/** Inconnu, d'une autre société, sans plan, ou sans rapport avec cette soirée : la même réponse. */
export class PlanToCarryNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.plan.source_not_found",
      "Ce plan ne peut pas être repris ici : rechargez la page, puis choisissez-en un dans la liste.",
    );
  }
}
