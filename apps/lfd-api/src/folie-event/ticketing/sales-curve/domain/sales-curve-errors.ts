import { ResourceNotFoundError } from "../../../../platform/shared/errors/app-error.js";

/** La courbe d'un événement inconnu, ou d'une société que la personne ne gère pas. */
export class SalesCurveEventNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.sales_curve.event_not_found",
      "Cet événement n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des événements.",
    );
  }
}
