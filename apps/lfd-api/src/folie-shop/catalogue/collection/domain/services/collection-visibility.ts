import type { ReferenceStatus } from "../../../shared/domain/reference-status.js";

/** Ce qu'il faut savoir d'une collection pour dire si la boutique la montre. */
export interface CollectionShowing {
  readonly status: ReferenceStatus;
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
}

/**
 * **La boutique montre-t-elle cette collection maintenant ?**
 * (`plan-catalogue.md`, § 5.11, § 6) En service, et `now` dans sa fenêtre :
 * le début compris, la fin exclue ; un bord absent est ouvert.
 *
 * Il n'y a pas de geste « publier » sur une collection (décidé par Hugo le
 * 2026-12-14) : sa visibilité se DÉDUIT du statut et de la fenêtre, lus au
 * `Clock` par la lecture publiée. Aucun fait ne dit donc qu'elle « paraît »
 * à l'instant de son début — il faudrait un planificateur pour l'écrire.
 */
export function isCollectionOnShow(collection: CollectionShowing, now: Date): boolean {
  if (collection.status !== "active") {
    return false;
  }
  const at = now.getTime();
  const started = collection.startsAt === null || collection.startsAt.getTime() <= at;
  const notEnded = collection.endsAt === null || at < collection.endsAt.getTime();
  return started && notEnded;
}
