import { EventOrganizerArchivedError } from "../errors/event-organizer-errors.js";

/** Une entité de la liste des fournisseurs, telle qu'elle est au moment du geste. */
export interface OrganizingEntity {
  readonly id: string;
  readonly name: string;
  readonly isArchived: boolean;
}

/**
 * **Qui organise l'événement** et commande aux fournisseurs. Une information :
 * aucun compte n'est exigé, et rien n'en part. Seul l'identifiant se garde, le nom
 * se lit dans la liste.
 *
 * Il retient si un geste l'a changé, seul cas où il s'écrit.
 */
export class EventOrganizer {
  private changed = false;

  constructor(private currentId: string | null) {}

  /** `null` tant que personne ne l'a dit. */
  get id(): string | null {
    return this.currentId;
  }

  get isChanged(): boolean {
    return this.changed;
  }

  /**
   * Choisit l'entité, ou la retire (`null`). Rend `false` quand c'était déjà elle :
   * archivée depuis, elle reste.
   *
   * @throws {EventOrganizerArchivedError} une entité archivée ne se choisit plus.
   */
  choose(entity: OrganizingEntity | null): boolean {
    const next = entity?.id ?? null;
    if (next === this.currentId) {
      return false;
    }
    if (entity?.isArchived === true) {
      throw new EventOrganizerArchivedError(entity.name);
    }
    this.currentId = next;
    this.changed = true;
    return true;
  }
}
