import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Deux bascules de l'émission automatique se sont croisées sur la même
 * entité : la seconde a lu un état que la première venait de changer (version
 * dépassée, ou ligne créée entre la lecture et l'écriture). Écrire quand même
 * écraserait le geste de l'autre.
 */
export class AutoInvoicingChangedConcurrentlyError extends BusinessError {
  constructor(readonly legalEntityId: string) {
    super(
      "accounting.auto_invoicing.changed_concurrently",
      "Le réglage de la facturation automatique vient d'être changé par quelqu'un d'autre. " +
        "Rechargez la page pour voir son état, puis recommencez si besoin.",
    );
  }
}
