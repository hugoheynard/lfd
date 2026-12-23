import { DuplicateSeatingApplicationError } from "../../shared/domain/seating-errors.js";
import type { SeatingApplication } from "./seating-application.js";

/**
 * **Les applications branchées, une par type de sujet et de lieu** — le jeton
 * que `appBootstrap/` remplit ; le bloc le lit sans savoir qui l'a rempli.
 */
export abstract class SeatingApplications {
  /** `null` : aucune application n'en répond — l'appelant répond 404. */
  abstract forSubject(subjectType: string): SeatingApplication | null;

  abstract forPlace(placeType: string): SeatingApplication | null;
}

/** La forme que la racine instancie : refusée si deux applications servent le même type. */
export class RegisteredSeatingApplications extends SeatingApplications {
  readonly #subjects = new Map<string, SeatingApplication>();
  readonly #places = new Map<string, SeatingApplication>();

  /** @throws {DuplicateSeatingApplicationError} deux applications pour un type. */
  constructor(applications: readonly SeatingApplication[]) {
    super();
    for (const application of applications) {
      register(this.#subjects, application.subjectType, application);
      register(this.#places, application.placeType, application);
    }
  }

  forSubject(subjectType: string): SeatingApplication | null {
    return this.#subjects.get(subjectType) ?? null;
  }

  forPlace(placeType: string): SeatingApplication | null {
    return this.#places.get(placeType) ?? null;
  }
}

function register(
  registry: Map<string, SeatingApplication>,
  type: string,
  application: SeatingApplication,
): void {
  if (registry.has(type)) {
    throw new DuplicateSeatingApplicationError(type);
  }
  registry.set(type, application);
}
