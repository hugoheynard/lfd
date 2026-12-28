import type { ResaleSettings } from "../event/domain/value-objects/resale-settings.js";

/**
 * **Comment les billets d'un événement se revendent** (`plan-e6.md`, § 6.1) :
 * déclarée et tenue par le programme, lue par « mes billets » pour n'offrir le
 * geste que s'il existe. Sans verrou : mettre en vente relit la règle sous
 * celui de l'événement (`EventLocks`).
 */
export abstract class ResaleRules {
  /** `null` : l'événement n'existe pas. */
  abstract of(eventId: string): Promise<ResaleSettings | null>;
}
