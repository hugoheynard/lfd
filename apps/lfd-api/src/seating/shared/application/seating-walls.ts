import { Injectable } from "@nestjs/common";

import {
  SeatingApplications,
  type SeatingApplication,
  type SeatingRef,
  type SeatingSubject,
} from "../../channels/subjects/index.js";
import {
  SeatingPlaceNotFoundError,
  SeatingSubjectNotFoundError,
} from "../domain/seating-errors.js";

/** Un sujet que la personne a le droit de voir, et l'application qui en répond. */
export interface GrantedSubject {
  readonly ref: SeatingRef;
  readonly subject: SeatingSubject;
  readonly application: SeatingApplication;
}

/**
 * **Le mur du bloc** : l'application dit qui voit quoi, le bloc ne fait que
 * refuser. Un type que personne ne sert, un identifiant inconnu et un sujet
 * d'une autre société donnent la même réponse.
 */
@Injectable()
export class SeatingWalls {
  constructor(private readonly applications: SeatingApplications) {}

  /** @throws {SeatingSubjectNotFoundError} */
  async subject(ref: SeatingRef, staffUserId: string): Promise<GrantedSubject> {
    const application = this.applications.forSubject(ref.type);
    const subject = (await application?.subject(ref.id, staffUserId)) ?? null;
    if (application === null || subject === null) {
      throw new SeatingSubjectNotFoundError();
    }
    return { ref, subject, application };
  }

  /**
   * 🔴 SANS le mur de l'équipe : l'application a déjà reconnu son client et dit
   * de quel sujet il s'agit. Réservé à `channels/guests/`.
   *
   * @throws {SeatingSubjectNotFoundError} aucune application ne sert ce type.
   */
  forGuests(ref: SeatingRef): SeatingApplication {
    const application = this.applications.forSubject(ref.type);
    if (application === null) {
      throw new SeatingSubjectNotFoundError();
    }
    return application;
  }

  async managesPlace(place: SeatingRef, staffUserId: string): Promise<boolean> {
    const application = this.applications.forPlace(place.type);
    return application !== null && (await application.managesPlace(place.id, staffUserId));
  }

  /** @throws {SeatingPlaceNotFoundError} */
  async assertPlace(place: SeatingRef, staffUserId: string): Promise<void> {
    if (!(await this.managesPlace(place, staffUserId))) {
      throw new SeatingPlaceNotFoundError();
    }
  }
}
