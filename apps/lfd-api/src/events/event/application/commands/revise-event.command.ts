import type { EventKind } from "../../domain/value-objects/event-purpose.js";

/** **Changer le nom, le type, l'organisateur ou les jours** d'un événement. */
export class ReviseEventCommand {
  constructor(
    readonly eventId: string,
    readonly name: string | null,
    /** Le premier jour, `AAAA-MM-JJ`, ou `null` pour le garder. */
    readonly date: string | null,
    /**
     * Le dernier jour, ou `null` : la durée est gardée quand le premier jour
     * change seul.
     */
    readonly endDate: string | null,
    /** Interne ou pour un client ; `null` : inchangé. */
    readonly kind: EventKind | null = null,
    /** L'entité qui organise ; `null` la retire, `undefined` : inchangée. */
    readonly organizerId?: string | null,
  ) {}
}
